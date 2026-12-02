import { Capacitor } from "@capacitor/core";
import { SpeechRecognition as NativeSpeech } from "@capacitor-community/speech-recognition";
import { getSpeechLocale, getTranslations } from "@/lib/i18n";

export interface SpeechSessionCallbacks {
  onResult: (transcript: string, isFinal: boolean) => void;
  onError?: (error: string) => void;
  onStart?: () => void;
  onEnd?: () => void;
}

export interface StopSpeechHandle {
  stop: () => Promise<void>;
  abort: () => Promise<void>;
}

interface WebSpeechAlternative {
  transcript: string;
}

interface WebSpeechResult {
  isFinal: boolean;
  0: WebSpeechAlternative;
}

interface WebSpeechResultEvent {
  results: ArrayLike<WebSpeechResult>;
}

interface WebSpeechErrorEvent {
  error?: string;
}

interface WebSpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: WebSpeechResultEvent) => void) | null;
  onerror: ((event: WebSpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type WebSpeechRecognitionConstructor = new () => WebSpeechRecognitionInstance;

type SpeechWindow = Window & {
  SpeechRecognition?: WebSpeechRecognitionConstructor;
  webkitSpeechRecognition?: WebSpeechRecognitionConstructor;
};

/**
 * Checks if speech recognition is available on the current platform
 * (either through native Android SpeechRecognizer or browser Web Speech API).
 */
export async function isSpeechRecognitionAvailable(): Promise<boolean> {
  if (typeof window === "undefined") return false;

  if (Capacitor.isNativePlatform()) {
    try {
      const res = await NativeSpeech.available();
      return Boolean(res?.available);
    } catch {
      return false;
    }
  }

  const win = window as SpeechWindow;
  return Boolean(win.SpeechRecognition || win.webkitSpeechRecognition);
}

/**
 * Requests speech / microphone permissions across native Android and web.
 */
export async function requestSpeechPermission(): Promise<boolean> {
  if (typeof window === "undefined") return false;

  if (Capacitor.isNativePlatform()) {
    try {
      const status = await NativeSpeech.checkPermissions();
      if (status.speechRecognition === "granted") return true;
      const req = await NativeSpeech.requestPermissions();
      return req.speechRecognition === "granted";
    } catch (err) {
      console.warn("[Speech] Native permission check failed:", err);
      return false;
    }
  }

  // Web permission check via navigator.mediaDevices
  if (navigator.mediaDevices?.getUserMedia) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      return true;
    } catch {
      return false;
    }
  }

  return true;
}

/**
 * Starts a speech recognition session across native Android or web.
 */
export async function startSpeechRecognitionSession(
  callbacks: SpeechSessionCallbacks,
  options?: { language?: string; maxResults?: number; continuous?: boolean; prompt?: string },
): Promise<StopSpeechHandle> {
  const language = options?.language || getSpeechLocale();

  // Native Android Platform
  if (Capacitor.isNativePlatform()) {
    const hasPermission = await requestSpeechPermission();
    if (!hasPermission) {
      callbacks.onError?.("not-allowed");
      callbacks.onEnd?.();
      return { stop: async () => {}, abort: async () => {} };
    }

    let isListening = true;
    let partialHandle: { remove: () => Promise<void> } | null = null;
    let stateHandle: { remove: () => Promise<void> } | null = null;

    const cleanupListeners = async () => {
      if (partialHandle) {
        const h = partialHandle;
        partialHandle = null;
        await h.remove().catch(() => {});
      }
      if (stateHandle) {
        const h = stateHandle;
        stateHandle = null;
        await h.remove().catch(() => {});
      }
    };

    try {
      partialHandle = await NativeSpeech.addListener(
        "partialResults",
        (data: { matches: string[] }) => {
          if (!isListening) return;
          const matches = data.matches || [];
          const topMatch = matches[0] || "";
          if (topMatch.trim()) {
            callbacks.onResult(topMatch.trim(), false);
          }
        },
      );

      stateHandle = await NativeSpeech.addListener(
        "listeningState",
        (data: { status: "started" | "stopped" }) => {
          if (data.status === "stopped" && isListening) {
            isListening = false;
            void cleanupListeners();
            callbacks.onEnd?.();
          }
        },
      );

      callbacks.onStart?.();

      const promptText = options?.prompt || getTranslations().voice.speakIngredientsPrompt;
      await NativeSpeech.start({
        language,
        maxResults: options?.maxResults || 5,
        prompt: promptText,
        popup: false,
        partialResults: true,
      });

      const stop = async () => {
        if (!isListening) {
          await cleanupListeners();
          return;
        }
        isListening = false;
        try {
          await NativeSpeech.stop();
        } catch {
          // safe ignore
        }
        await cleanupListeners();
        callbacks.onEnd?.();
      };

      return {
        stop,
        abort: stop,
      };
    } catch (err: unknown) {
      isListening = false;
      await cleanupListeners();
      const errMsg =
        err instanceof Error ? err.message : "Failed to start native speech recognition";
      callbacks.onError?.(errMsg);
      callbacks.onEnd?.();
      return { stop: async () => {}, abort: async () => {} };
    }
  }

  // Web Browser Platform Fallback
  const win = window as SpeechWindow;
  const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

  if (!SpeechRec) {
    callbacks.onError?.("speech-not-supported");
    callbacks.onEnd?.();
    return { stop: async () => {}, abort: async () => {} };
  }

  const recognition = new SpeechRec();
  recognition.continuous = options?.continuous ?? true;
  recognition.interimResults = true;
  recognition.lang = language;
  recognition.maxAlternatives = 1;

  recognition.onstart = () => {
    callbacks.onStart?.();
  };

  recognition.onresult = (event: WebSpeechResultEvent) => {
    let finalTranscript = "";
    let interimTranscript = "";

    for (let i = 0; i < event.results.length; i++) {
      const item = event.results[i];
      if (!item) continue;
      if (item.isFinal) {
        finalTranscript += item[0].transcript + " ";
      } else {
        interimTranscript += item[0].transcript;
      }
    }

    const combined = (finalTranscript + interimTranscript).trim();
    if (combined) {
      callbacks.onResult(combined, Boolean(finalTranscript.trim()));
    }
  };

  recognition.onerror = (event: WebSpeechErrorEvent) => {
    callbacks.onError?.(event.error || "error");
  };

  recognition.onend = () => {
    callbacks.onEnd?.();
  };

  try {
    recognition.start();
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : "Failed to start web recognition";
    callbacks.onError?.(errMsg);
  }

  return {
    stop: async () => {
      try {
        recognition.stop();
      } catch {
        // safe ignore
      }
    },
    abort: async () => {
      try {
        recognition.abort();
      } catch {
        // safe ignore
      }
    },
  };
}
