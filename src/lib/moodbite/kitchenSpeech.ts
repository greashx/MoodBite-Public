/**
 * Kitchen Speech Narration Engine
 * Hybrid studio-grade culinary speech system combining:
 * 1. Google Cloud Text-to-Speech (Journey & Neural2 voices) with SSML culinary scripting
 * 2. Lookahead audio caching engine (in-memory LRU + CacheStorage)
 * 3. Graceful fallback to client-side Web Speech API (window.speechSynthesis)
 */
import type { CookingStep } from "./types";
import { fetchProtectedApi, resolveApiUrl } from "@/lib/apiConfig";
import { Capacitor } from "@capacitor/core";
import { getActiveLanguage, getSpeechLocale, type AppLanguage } from "@/lib/i18n";
import {
  DEFAULT_VOICE_SETTINGS,
  getLocalizedVoiceConfig,
  getVoiceSettings,
  saveVoiceSettings,
  VOICE_PERSONAS,
  type KitchenVoiceSettings,
  type SpeechEnginePreference,
  type VoicePersona,
  type VoicePersonaId,
} from "./kitchenSpeechConfig";
import {
  cleanTextForSpeech,
  formatStepScript,
  formatStepSsml,
  getSpokenCueLabel,
  stripSsml,
} from "./kitchenSpeechSsml";
import {
  AudioLruCache,
  clearPersistentTtsCache,
  computeTtsCacheKey,
  globalAudioCache,
  prunePersistentTtsCache,
  TTS_CACHE_STORAGE_NAME,
} from "./kitchenSpeechCache";

export {
  VOICE_PERSONAS,
  DEFAULT_VOICE_SETTINGS,
  getLocalizedVoiceConfig,
  getVoiceSettings,
  saveVoiceSettings,
  cleanTextForSpeech,
  getSpokenCueLabel,
  formatStepSsml,
  stripSsml,
  formatStepScript,
  AudioLruCache,
  globalAudioCache,
  computeTtsCacheKey,
  TTS_CACHE_STORAGE_NAME,
  prunePersistentTtsCache,
  clearPersistentTtsCache,
  type VoicePersonaId,
  type VoicePersona,
  type SpeechEnginePreference,
  type KitchenVoiceSettings,
};

const inFlightTtsRequests = new Map<string, Promise<{ blob: Blob; objectUrl: string }>>();
const CLOUD_TTS_UNAVAILABLE_COOLDOWN_MS = 5 * 60 * 1000;
let cloudTtsUnavailableUntil = 0;

export function resetCloudTtsCooldownForTests(): void {
  cloudTtsUnavailableUntil = 0;
}

export interface FetchStudioTtsOptions {
  voiceName?: string;
  languageCode?: string;
  speakingRate?: number;
  ssmlGender?: "FEMALE" | "MALE" | "NEUTRAL";
  signal?: AbortSignal;
}

/**
 * Fetches synthesized speech audio from the /api/tts proxy endpoint.
 * Checks in-memory LRU and CacheStorage first, and deduplicates concurrent in-flight requests.
 */
export async function fetchStudioTtsAudio(
  ssml: string,
  options?: FetchStudioTtsOptions,
): Promise<{ blob: Blob; objectUrl: string }> {
  const voiceName = options?.voiceName || "en-US-Journey-F";
  const languageCode = options?.languageCode || getSpeechLocale();
  const rate = options?.speakingRate ?? 1.0;
  const cacheKey = computeTtsCacheKey(ssml, voiceName, rate);

  // 1. Check in-memory LRU cache
  const memoryHit = globalAudioCache.get(cacheKey);
  if (memoryHit) {
    return memoryHit;
  }

  // 2. Check browser CacheStorage API if available
  if (typeof window !== "undefined" && "caches" in window) {
    try {
      const cache = await window.caches.open(TTS_CACHE_STORAGE_NAME);
      const cacheUrl = `/api/tts?key=${encodeURIComponent(cacheKey)}`;
      const cachedResponse = await cache.match(cacheUrl);
      if (cachedResponse) {
        const blob = await cachedResponse.blob();
        const objectUrl = URL.createObjectURL(blob);
        globalAudioCache.set(cacheKey, blob, objectUrl);
        return { blob, objectUrl };
      }
    } catch {
      // Continue to network fetch if CacheStorage is disabled
    }
  }

  // 3. Check if an identical request is already in-flight (deduplicate lookahead & immediate playback)
  const existingInFlight = inFlightTtsRequests.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  if (Date.now() < cloudTtsUnavailableUntil) {
    throw new Error("Cloud TTS temporarily unavailable (cooldown active)");
  }

  // 4. Network fetch to server proxy with fast fallback timeout (4 seconds)
  const fetchPromise = (async () => {
    const timeoutController = new AbortController();
    const timeoutId = setTimeout(
      () => timeoutController.abort(new Error("TTS network request timed out")),
      4000,
    );
    const onParentAbort = () => timeoutController.abort(options?.signal?.reason);
    if (options?.signal) {
      if (options.signal.aborted) {
        clearTimeout(timeoutId);
        timeoutController.abort(options.signal.reason);
      } else {
        options.signal.addEventListener("abort", onParentAbort, { once: true });
      }
    }

    try {
      const res = await fetchProtectedApi(resolveApiUrl("/api/tts"), {
        method: "POST",
        signal: timeoutController.signal,
        body: JSON.stringify({
          ssml,
          voiceName,
          languageCode,
          speakingRate: rate,
          ssmlGender: options?.ssmlGender || "FEMALE",
        }),
      });

      if (!res.ok) {
        if (res.status === 503) {
          cloudTtsUnavailableUntil = Date.now() + CLOUD_TTS_UNAVAILABLE_COOLDOWN_MS;
        }
        throw new Error(`TTS server responded with HTTP ${res.status}`);
      }

      const data = await res.json();
      if (!data?.audioContent) {
        throw new Error("TTS server response missing audioContent");
      }

      // Convert base64 to Blob
      const binaryString = atob(data.audioContent);
      const len = binaryString.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: data.contentType || "audio/mp3" });
      const objectUrl = URL.createObjectURL(blob);

      // Store into in-memory LRU cache
      globalAudioCache.set(cacheKey, blob, objectUrl);

      // Asynchronously store into CacheStorage with bounded entry pruning
      if (typeof window !== "undefined" && "caches" in window) {
        try {
          const cache = await window.caches.open(TTS_CACHE_STORAGE_NAME);
          const cacheUrl = `/api/tts?key=${encodeURIComponent(cacheKey)}`;
          const cacheRes = new Response(blob, {
            headers: {
              "Content-Type": "audio/mp3",
              "Cache-Control": "public, max-age=86400",
            },
          });
          await cache.put(cacheUrl, cacheRes);
          void prunePersistentTtsCache(cache);
        } catch {
          // Ignore CacheStorage failure
        }
      }

      return { blob, objectUrl };
    } finally {
      clearTimeout(timeoutId);
      options?.signal?.removeEventListener("abort", onParentAbort);
      inFlightTtsRequests.delete(cacheKey);
    }
  })();

  inFlightTtsRequests.set(cacheKey, fetchPromise);
  return fetchPromise;
}

/**
 * Lookahead prefetch: Synthesizes and caches audio for an upcoming step
 * in the background so step transitions play with zero latency.
 */
export async function prefetchStepAudio(
  step: CookingStep,
  stepIndex: number,
  totalSteps: number,
  settings?: Partial<KitchenVoiceSettings>,
): Promise<void> {
  const currentSettings = { ...getVoiceSettings(), ...settings };
  if (currentSettings.engine === "device") return;
  if (typeof navigator !== "undefined" && !navigator.onLine) return;
  if (Date.now() < cloudTtsUnavailableUntil) return;

  const voiceCfg = getLocalizedVoiceConfig(currentSettings.persona);
  const ssml = formatStepSsml(step, stepIndex, totalSteps, {
    narrateSensoryCues: currentSettings.narrateSensoryCues ?? false,
  });
  const cacheKey = computeTtsCacheKey(ssml, voiceCfg.voiceName, currentSettings.rate);

  if (globalAudioCache.has(cacheKey)) return;

  try {
    await fetchStudioTtsAudio(ssml, {
      voiceName: voiceCfg.voiceName,
      languageCode: voiceCfg.languageCode,
      speakingRate: currentSettings.rate,
      ssmlGender: voiceCfg.ssmlGender,
    });
  } catch {
    // Silent prefetch failure: regular playback will gracefully fall back
  }
}

// -----------------------------------------------------------------------------
// Playback Engine & Native Web Speech Fallback
// -----------------------------------------------------------------------------

export function isSpeechSynthesisSupported(): boolean {
  if (typeof window === "undefined") return false;
  if (Capacitor.isNativePlatform()) return true;
  return "speechSynthesis" in window;
}

// Global active references to allow cancellation across engines and prevent GC collection
let cachedVoices: SpeechSynthesisVoice[] = [];
let activeUtterance: SpeechSynthesisUtterance | null = null;
let activeAudioElement: HTMLAudioElement | null = null;
let activeAudioContext: AudioContext | null = null;
let activeSourceNode: AudioBufferSourceNode | null = null;
let pendingSpeakTimer: ReturnType<typeof setTimeout> | null = null;
let currentPlaybackSessionId = 0;
let activeAbortController: AbortController | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const win = window as Window & { webkitAudioContext?: typeof AudioContext };
  const AudioCtx = window.AudioContext || win.webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    if (!activeAudioContext || activeAudioContext.state === "closed") {
      activeAudioContext = new AudioCtx();
    }
    return activeAudioContext;
  } catch {
    return null;
  }
}

if (typeof window !== "undefined" && "speechSynthesis" in window) {
  const refreshVoices = () => {
    try {
      const v = window.speechSynthesis.getVoices();
      if (v && v.length > 0) {
        cachedVoices = v;
      }
    } catch {
      // Ignore
    }
  };

  refreshVoices();
  if (window.speechSynthesis.onvoiceschanged !== undefined) {
    window.speechSynthesis.onvoiceschanged = refreshVoices;
  }
}

/**
 * Halts any active speech playback across Web Audio, Studio HTMLAudio, Capacitor Native TTS, and Web Speech API.
 * Cancels any in-flight cloud TTS requests to prevent race condition ghost audio.
 */
export function stopSpeaking(): void {
  // Invalidate any in-flight playback sessions
  currentPlaybackSessionId++;

  // Abort any active in-flight network request
  if (activeAbortController) {
    try {
      activeAbortController.abort();
    } catch {
      // ignore abort errors
    }
    activeAbortController = null;
  }

  if (pendingSpeakTimer) {
    clearTimeout(pendingSpeakTimer);
    pendingSpeakTimer = null;
  }

  // Stop Web Audio source node
  if (activeSourceNode) {
    try {
      activeSourceNode.stop();
      activeSourceNode.disconnect();
    } catch {
      // ignore already-stopped audio node errors
    }
    activeSourceNode = null;
  }

  // Stop Studio HTMLAudio element if playing
  if (activeAudioElement) {
    try {
      activeAudioElement.pause();
      activeAudioElement.currentTime = 0;
    } catch {
      // ignore HTMLAudio cleanup errors
    }
    activeAudioElement = null;
  }

  // Stop Capacitor Native TextToSpeech on mobile
  if (typeof window !== "undefined" && Capacitor.isNativePlatform()) {
    try {
      void import("@capacitor-community/text-to-speech").then(({ TextToSpeech }) => {
        TextToSpeech.stop().catch(() => {});
      });
    } catch {
      // ignore native TTS stop errors
    }
  }

  // Stop Native Web Speech synthesis
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
      activeUtterance = null;
      (
        window as Window & { __moodbite_speech_utterance?: SpeechSynthesisUtterance | null }
      ).__moodbite_speech_utterance = null;
    } catch (err) {
      console.warn("SpeechSynthesis cancel error:", err);
    }
  }
}

const cachedResolvedTtsLangByAppLang = new Map<AppLanguage, string>();

export function clearResolvedNativeTtsLangCacheForTests(): void {
  cachedResolvedTtsLangByAppLang.clear();
}

export async function resolveBestNativeTtsLang(
  tts: {
    getSupportedLanguages: () => Promise<{ languages: string[] }>;
    isLanguageSupported?: (options: { lang: string }) => Promise<{ supported: boolean }>;
  },
  appLang: AppLanguage = getActiveLanguage(),
): Promise<string> {
  const cached = cachedResolvedTtsLangByAppLang.get(appLang);
  if (cached) {
    return cached;
  }

  const targetLocale = getSpeechLocale(appLang);
  const langPrefix = appLang.toLowerCase();

  try {
    const candidates = Array.from(
      new Set(
        [
          targetLocale,
          langPrefix,
          appLang === "en" && typeof navigator !== "undefined" ? navigator.language : null,
          "en-US",
          "en-GB",
          "en",
        ].filter(Boolean) as string[],
      ),
    );

    for (const cand of candidates) {
      try {
        const res = await tts.isLanguageSupported?.({ lang: cand });
        if (res && res.supported) {
          cachedResolvedTtsLangByAppLang.set(appLang, cand);
          return cand;
        }
      } catch {
        // continue
      }
    }

    const { languages } = await tts
      .getSupportedLanguages()
      .catch(() => ({ languages: [] as string[] }));
    if (Array.isArray(languages) && languages.length > 0) {
      const exactOrPrefixMatch =
        languages.find(
          (l: string) =>
            typeof l === "string" &&
            (l.toLowerCase() === targetLocale.toLowerCase() ||
              l.toLowerCase().startsWith(`${langPrefix}-`) ||
              l.toLowerCase() === langPrefix),
        ) ||
        languages.find((l: string) => typeof l === "string" && l.toLowerCase().startsWith("en"));
      const chosen = exactOrPrefixMatch || languages[0];
      if (typeof chosen === "string") {
        cachedResolvedTtsLangByAppLang.set(appLang, chosen);
        return chosen;
      }
    }
  } catch {
    // ignore
  }

  return targetLocale || "en-US";
}

/**
 * Speaker using native device TTS:
 * - On native mobile (Capacitor Android/iOS): delegates to @capacitor-community/text-to-speech.
 * - On web browsers: uses window.speechSynthesis synchronously within active user activation.
 */
function speakWithDevice(
  step: CookingStep,
  stepIndex: number,
  totalSteps: number,
  onEnd?: () => void,
  onStart?: (engine: "studio" | "device") => void,
  rate = 1.0,
  sessionId?: number,
  narrateSensoryCues = false,
  onError?: (err: unknown) => void,
): void {
  const currentSession = sessionId ?? currentPlaybackSessionId;

  // 1. Native mobile platform (Android System WebView doesn't support window.speechSynthesis)
  if (typeof window !== "undefined" && Capacitor.isNativePlatform()) {
    const script = formatStepScript(step, stepIndex, totalSteps, { narrateSensoryCues });
    if (!script.trim()) {
      onEnd?.();
      return;
    }

    if (currentSession !== currentPlaybackSessionId) {
      return;
    }

    const activeLangCode = getActiveLanguage();
    const targetLocale = getSpeechLocale(activeLangCode);
    onStart?.("device");
    void import("@capacitor-community/text-to-speech")
      .then(async ({ TextToSpeech }) => {
        const lang: string = await resolveBestNativeTtsLang(TextToSpeech, activeLangCode);
        try {
          await TextToSpeech.speak({
            text: script,
            lang: lang || targetLocale || "en-US",
            rate: Math.max(0.6, Math.min(rate, 1.6)),
            pitch: 1.0,
            volume: 1.0,
            category: "playback",
          });
        } catch (firstErr: unknown) {
          // If language was rejected, clear cache for active language and retry with matching device language
          const firstMsg = firstErr instanceof Error ? firstErr.message : String(firstErr || "");
          if (firstMsg.includes("language is not supported")) {
            cachedResolvedTtsLangByAppLang.delete(activeLangCode);
            const { languages } = await TextToSpeech.getSupportedLanguages().catch(() => ({
              languages: [] as string[],
            }));
            if (Array.isArray(languages) && languages.length > 0) {
              const langPrefix = activeLangCode.toLowerCase();
              const fallbackLang =
                languages.find(
                  (l: string) => typeof l === "string" && l.toLowerCase().startsWith(langPrefix),
                ) ||
                languages.find(
                  (l: string) => typeof l === "string" && l.toLowerCase().startsWith("en"),
                ) ||
                languages[0];
              if (typeof fallbackLang === "string") {
                await TextToSpeech.speak({
                  text: script,
                  lang: fallbackLang,
                  rate: Math.max(0.6, Math.min(rate, 1.6)),
                  pitch: 1.0,
                  volume: 1.0,
                  category: "playback",
                });
                cachedResolvedTtsLangByAppLang.set(activeLangCode, fallbackLang);
                return;
              }
            }
          }
          throw firstErr;
        }
      })
      .then(() => {
        if (currentSession === currentPlaybackSessionId) {
          onEnd?.();
        }
      })
      .catch((err) => {
        console.warn("Capacitor TextToSpeech speak error:", err);
        if (currentSession === currentPlaybackSessionId) {
          onError?.(err);
          onEnd?.();
        }
      });
    return;
  }

  // 2. Web browser platform
  if (!isSpeechSynthesisSupported()) {
    onError?.(new Error("Device speech synthesis is not supported in this browser"));
    onEnd?.();
    return;
  }

  try {
    window.speechSynthesis.cancel();
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }

    const script = formatStepScript(step, stepIndex, totalSteps, { narrateSensoryCues });
    if (!script.trim()) {
      onEnd?.();
      return;
    }

    const activeLangCode = getActiveLanguage();
    const activeLocale = getSpeechLocale(activeLangCode);
    const utterance = new SpeechSynthesisUtterance(script);
    utterance.lang = activeLocale;
    utterance.rate = Math.max(0.6, Math.min(rate * 0.96, 1.6));
    utterance.pitch = 1.0;
    utterance.volume = 1.0;

    // Pick best matching language voice if available
    const voices = cachedVoices.length > 0 ? cachedVoices : window.speechSynthesis.getVoices();
    if (voices && voices.length > 0) {
      const preferredVoice =
        voices.find(
          (v) =>
            v.lang.toLowerCase().startsWith(activeLangCode) &&
            (v.name.includes("Natural") ||
              v.name.includes("Google") ||
              v.name.includes("Samantha") ||
              v.name.includes("Jenny") ||
              v.default),
        ) || voices.find((v) => v.lang.toLowerCase().startsWith(activeLangCode));

      if (preferredVoice) {
        utterance.voice = preferredVoice;
      }
    }

    const cleanup = () => {
      if (activeUtterance === utterance) {
        activeUtterance = null;
      }
      if (typeof window !== "undefined") {
        (
          window as Window & { __moodbite_speech_utterance?: SpeechSynthesisUtterance | null }
        ).__moodbite_speech_utterance = null;
      }
      onEnd?.();
    };

    utterance.onend = () => {
      if (currentSession === currentPlaybackSessionId) {
        cleanup();
      }
    };

    utterance.onerror = (e) => {
      console.warn("SpeechSynthesis utterance error:", e);
      if (currentSession === currentPlaybackSessionId) {
        onError?.(e);
      }
      cleanup();
    };

    activeUtterance = utterance;
    if (typeof window !== "undefined") {
      (
        window as Window & { __moodbite_speech_utterance?: SpeechSynthesisUtterance | null }
      ).__moodbite_speech_utterance = utterance;
    }

    if (currentSession !== currentPlaybackSessionId) {
      return;
    }

    // Call window.speechSynthesis.speak synchronously without setTimeout delay
    // so Chromium user activation token does not expire
    try {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
      onStart?.("device");
      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.warn("SpeechSynthesis speak call failed:", err);
      onError?.(err);
      cleanup();
    }
  } catch (err) {
    console.warn("SpeechSynthesis speak error:", err);
    onError?.(err);
    onEnd?.();
  }
}

export interface SpeakStepOptions {
  onStart?: ((engine: "studio" | "device") => void) | undefined;
  onEnd?: (() => void) | undefined;
  onError?: ((error: unknown) => void) | undefined;
  onFallback?: ((error: unknown) => void) | undefined;
  nextStep?: CookingStep | undefined;
  nextStepIndex?: number | undefined;
  totalSteps?: number | undefined;
  settings?: Partial<KitchenVoiceSettings> | undefined;
}

/**
 * Speaks a cooking step aloud.
 * Employs a hybrid architecture:
 * 1. Checks user settings (Studio HD vs Device).
 * 2. If Studio HD is selected and online, synthesizes via Google Cloud TTS with SSML.
 * 3. Lookahead prefetches step N+1 in the background.
 * 4. Automatically and gracefully falls back to native Web Speech if offline or if API fails.
 */
export function speakStep(
  step: CookingStep,
  stepIndex: number,
  totalSteps: number,
  onEndOrOptions?: (() => void) | SpeakStepOptions,
  maybeOptions?: SpeakStepOptions,
): void {
  // Normalize parameters for 100% backward compatibility
  let onEnd: (() => void) | undefined;
  let options: SpeakStepOptions = {};

  if (typeof onEndOrOptions === "function") {
    onEnd = onEndOrOptions;
    if (maybeOptions) options = maybeOptions;
  } else if (onEndOrOptions) {
    options = onEndOrOptions;
    onEnd = options.onEnd;
  }

  stopSpeaking();
  const sessionId = currentPlaybackSessionId;
  const abortController = new AbortController();
  activeAbortController = abortController;

  const currentSettings: KitchenVoiceSettings = {
    ...getVoiceSettings(),
    ...(options.settings || {}),
  };

  const isOnline = typeof navigator === "undefined" || navigator.onLine !== false;
  const narrateSensoryCues = currentSettings.narrateSensoryCues ?? false;

  // Pre-warm / unlock Web Audio AudioContext synchronously within active user gesture
  const audioCtx = getAudioContext();
  if (audioCtx && audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => {});
  }

  // If user selected Device voice or is currently offline, speak directly with native device
  if (currentSettings.engine === "device" || !isOnline) {
    speakWithDevice(
      step,
      stepIndex,
      totalSteps,
      onEnd,
      options.onStart,
      currentSettings.rate,
      sessionId,
      narrateSensoryCues,
      options.onError,
    );
    return;
  }

  // Attempt Studio HD synthesis
  const voiceCfg = getLocalizedVoiceConfig(currentSettings.persona);
  const ssml = formatStepSsml(step, stepIndex, totalSteps, { narrateSensoryCues });

  // Trigger lookahead prefetch for next step in background
  if (options.nextStep) {
    const nextIdx =
      typeof options.nextStepIndex === "number" ? options.nextStepIndex : stepIndex + 1;
    void prefetchStepAudio(options.nextStep, nextIdx, totalSteps, currentSettings);
  }

  fetchStudioTtsAudio(ssml, {
    voiceName: voiceCfg.voiceName,
    languageCode: voiceCfg.languageCode,
    speakingRate: currentSettings.rate,
    ssmlGender: voiceCfg.ssmlGender,
    signal: abortController.signal,
  })
    .then(async ({ blob, objectUrl }) => {
      // Discard resolved audio if playback was cancelled or superseded while in-flight
      if (sessionId !== currentPlaybackSessionId) {
        return;
      }

      // Try Web Audio API first for low-latency, glitch-free audio playback
      const ctx = getAudioContext();
      if (ctx) {
        try {
          if (ctx.state === "suspended") {
            await ctx.resume();
          }
          if (ctx.state === "running") {
            const arrayBuffer = await blob.arrayBuffer();
            const audioBuffer = await ctx.decodeAudioData(arrayBuffer);

            if (sessionId !== currentPlaybackSessionId) {
              return;
            }

            const source = ctx.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(ctx.destination);
            activeSourceNode = source;

            source.onended = () => {
              if (activeSourceNode === source) {
                activeSourceNode = null;
              }
              if (sessionId === currentPlaybackSessionId) {
                onEnd?.();
              }
            };

            source.start(0);
            options.onStart?.("studio");
            return;
          }
        } catch (audioCtxErr) {
          console.warn(
            "Web Audio API decode/playback failed, falling back to HTMLAudioElement:",
            audioCtxErr,
          );
          if (activeSourceNode) {
            try {
              activeSourceNode.disconnect();
            } catch {
              // ignore disconnect errors
            }
            activeSourceNode = null;
          }
        }
      }

      // Fallback: HTMLAudioElement playback
      if (typeof Audio === "undefined") {
        throw new Error("Audio element not supported in current environment");
      }

      const audio = new Audio(objectUrl);
      activeAudioElement = audio;

      audio.onended = () => {
        if (activeAudioElement === audio) {
          activeAudioElement = null;
        }
        if (sessionId === currentPlaybackSessionId) {
          onEnd?.();
        }
      };

      audio.onerror = (e) => {
        console.warn("Studio audio playback error, falling back to device speech:", e);
        if (activeAudioElement === audio) {
          activeAudioElement = null;
        }
        if (sessionId === currentPlaybackSessionId) {
          options.onFallback?.(e);
          speakWithDevice(
            step,
            stepIndex,
            totalSteps,
            onEnd,
            options.onStart,
            currentSettings.rate,
            sessionId,
            narrateSensoryCues,
            options.onError,
          );
        }
      };

      options.onStart?.("studio");
      return audio.play().catch((playErr) => {
        if (sessionId !== currentPlaybackSessionId) {
          return;
        }
        console.warn("Studio audio play() rejected, falling back to device speech:", playErr);
        if (activeAudioElement === audio) {
          activeAudioElement = null;
        }
        options.onFallback?.(playErr);
        speakWithDevice(
          step,
          stepIndex,
          totalSteps,
          onEnd,
          options.onStart,
          currentSettings.rate,
          sessionId,
          narrateSensoryCues,
          options.onError,
        );
      });
    })
    .catch((fetchErr) => {
      // If playback was cancelled or aborted, do not trigger device fallback speech
      if (sessionId !== currentPlaybackSessionId || fetchErr?.name === "AbortError") {
        return;
      }
      console.warn(
        "Studio TTS request failed, gracefully falling back to device speech:",
        fetchErr,
      );
      options.onFallback?.(fetchErr);
      speakWithDevice(
        step,
        stepIndex,
        totalSteps,
        onEnd,
        options.onStart,
        currentSettings.rate,
        sessionId,
        narrateSensoryCues,
        options.onError,
      );
    });
}
