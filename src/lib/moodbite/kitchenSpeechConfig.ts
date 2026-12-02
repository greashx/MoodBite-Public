/**
 * Voice Personas & User Settings for Kitchen Speech Narration
 */
import { getActiveLanguage, type AppLanguage } from "@/lib/i18n";

export type VoicePersonaId = "warm-sous-chef" | "direct-instructor" | "calm-assistant";

export interface VoicePersona {
  id: VoicePersonaId;
  label: string;
  voiceName: string;
  ssmlGender: "FEMALE" | "MALE" | "NEUTRAL";
  description: string;
}

export const VOICE_PERSONAS: Record<VoicePersonaId, VoicePersona> = {
  "warm-sous-chef": {
    id: "warm-sous-chef",
    label: "Warm Sous-Chef",
    voiceName: "en-US-Neural2-F",
    ssmlGender: "FEMALE",
    description: "Encouraging, natural pacing with culinary warmth and full SSML expression",
  },
  "direct-instructor": {
    id: "direct-instructor",
    label: "Direct Instructor",
    voiceName: "en-US-Neural2-D",
    ssmlGender: "MALE",
    description: "Crisp, authoritative culinary directions ideal for technical precision",
  },
  "calm-assistant": {
    id: "calm-assistant",
    label: "Calm Assistant",
    voiceName: "en-US-Neural2-C",
    ssmlGender: "FEMALE",
    description: "Gentle, measured cadence to keep cooking stress low in noisy kitchens",
  },
};

export function getLocalizedVoiceConfig(
  personaId: VoicePersonaId,
  lang?: AppLanguage,
): { voiceName: string; languageCode: string; ssmlGender: "FEMALE" | "MALE" | "NEUTRAL" } {
  const activeLang = lang || getActiveLanguage();
  const basePersona = VOICE_PERSONAS[personaId] || VOICE_PERSONAS["warm-sous-chef"];
  if (activeLang === "ru") {
    const ruVoices: Record<VoicePersonaId, { voiceName: string; ssmlGender: "FEMALE" | "MALE" }> = {
      "warm-sous-chef": { voiceName: "ru-RU-Wavenet-A", ssmlGender: "FEMALE" },
      "direct-instructor": { voiceName: "ru-RU-Wavenet-B", ssmlGender: "MALE" },
      "calm-assistant": { voiceName: "ru-RU-Wavenet-C", ssmlGender: "FEMALE" },
    };
    const v = ruVoices[personaId] || ruVoices["warm-sous-chef"];
    return { ...v, languageCode: "ru-RU" };
  }
  if (activeLang === "de") {
    const deVoices: Record<VoicePersonaId, { voiceName: string; ssmlGender: "FEMALE" | "MALE" }> = {
      "warm-sous-chef": { voiceName: "de-DE-Neural2-F", ssmlGender: "FEMALE" },
      "direct-instructor": { voiceName: "de-DE-Neural2-B", ssmlGender: "MALE" },
      "calm-assistant": { voiceName: "de-DE-Neural2-C", ssmlGender: "FEMALE" },
    };
    const v = deVoices[personaId] || deVoices["warm-sous-chef"];
    return { ...v, languageCode: "de-DE" };
  }
  return {
    voiceName: basePersona.voiceName,
    languageCode: "en-US",
    ssmlGender: basePersona.ssmlGender,
  };
}

export type SpeechEnginePreference = "studio" | "device";

export interface KitchenVoiceSettings {
  engine: SpeechEnginePreference;
  persona: VoicePersonaId;
  rate: number; // 0.75 - 1.5, default 1.0
  narrateSensoryCues?: boolean; // default false
}

export const DEFAULT_VOICE_SETTINGS: KitchenVoiceSettings = {
  engine: "studio",
  persona: "warm-sous-chef",
  rate: 1.0,
  narrateSensoryCues: false,
};

const VOICE_SETTINGS_STORAGE_KEY = "moodbite_tts_voice_settings";

export function getVoiceSettings(): KitchenVoiceSettings {
  if (typeof window === "undefined" || !window.localStorage) {
    return { ...DEFAULT_VOICE_SETTINGS };
  }
  try {
    const raw = window.localStorage.getItem(VOICE_SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_VOICE_SETTINGS };
    const parsed = JSON.parse(raw);
    const validEngine: SpeechEnginePreference = parsed.engine === "device" ? "device" : "studio";
    const validPersona: VoicePersonaId = VOICE_PERSONAS[parsed.persona as VoicePersonaId]
      ? (parsed.persona as VoicePersonaId)
      : "warm-sous-chef";
    const validRate =
      typeof parsed.rate === "number" && parsed.rate >= 0.5 && parsed.rate <= 2.0
        ? parsed.rate
        : 1.0;
    const validNarrateSensory =
      typeof parsed.narrateSensoryCues === "boolean" ? parsed.narrateSensoryCues : false;

    return {
      engine: validEngine,
      persona: validPersona,
      rate: validRate,
      narrateSensoryCues: validNarrateSensory,
    };
  } catch {
    return { ...DEFAULT_VOICE_SETTINGS };
  }
}

export function saveVoiceSettings(partial: Partial<KitchenVoiceSettings>): KitchenVoiceSettings {
  const current = getVoiceSettings();
  const updated: KitchenVoiceSettings = {
    ...current,
    ...partial,
  };
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(VOICE_SETTINGS_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore write errors
    }
  }
  return updated;
}
