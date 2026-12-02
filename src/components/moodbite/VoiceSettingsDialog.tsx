import React, { useState, useEffect } from "react";
import {
  Sparkles,
  Volume2,
  X,
  Play,
  Square,
  Check,
  Headphones,
  SlidersHorizontal,
} from "lucide-react";
import {
  VOICE_PERSONAS,
  type VoicePersonaId,
  type SpeechEnginePreference,
  type KitchenVoiceSettings,
  getVoiceSettings,
  saveVoiceSettings,
  speakStep,
  stopSpeaking,
} from "@/lib/moodbite/kitchenSpeech";
import { toast } from "sonner";
import { useTranslation } from "@/lib/i18n";
import type { CookingStep } from "@/lib/moodbite/types";

interface VoiceSettingsDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSettingsChange?: (settings: KitchenVoiceSettings) => void;
  onUnhideSensory?: () => void;
}

const PREVIEW_STEP: CookingStep = {
  stepNumber: 1,
  instruction:
    "Heat 2 tablespoons olive oil in a skillet until shimmering, then gently add the garlic.",
  sensoryCue: {
    type: "sound",
    cueText: "You should hear a gentle, rhythmic sizzle without smoke.",
  },
  timerSeconds: 90,
};

export const VoiceSettingsDialog: React.FC<VoiceSettingsDialogProps> = ({
  isOpen,
  onClose,
  onSettingsChange,
  onUnhideSensory,
}) => {
  const { t, lang } = useTranslation();
  const [settings, setSettings] = useState<KitchenVoiceSettings>(() => getVoiceSettings());
  const [isPreviewPlaying, setIsPreviewPlaying] = useState<boolean>(false);
  const [sensoryHidden, setSensoryHidden] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      setSettings(getVoiceSettings());
      if (typeof window !== "undefined" && window.localStorage) {
        setSensoryHidden(window.localStorage.getItem("moodbite_sensory_hidden") === "true");
      }
    } else {
      setIsPreviewPlaying(false);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      stopSpeaking();
    };
  }, []);

  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      stopSpeaking();
      setIsPreviewPlaying(false);
      onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleUpdate = (partial: Partial<KitchenVoiceSettings>) => {
    const updated = saveVoiceSettings(partial);
    setSettings(updated);
    onSettingsChange?.(updated);
  };

  const handleEngineChange = (engine: SpeechEnginePreference) => {
    handleUpdate({ engine });
  };

  const handlePersonaChange = (persona: VoicePersonaId) => {
    handleUpdate({ persona });
  };

  const handleRateChange = (rate: number) => {
    handleUpdate({ rate });
  };

  const getPersonaLabel = (id: VoicePersonaId, fallback: string) => {
    switch (id) {
      case "warm-sous-chef":
        return t.voice.warmSousChef || fallback;
      case "direct-instructor":
        return t.voice.directInstructor || fallback;
      case "calm-assistant":
        return t.voice.calmAssistant || fallback;
      default:
        return fallback;
    }
  };

  const getPersonaDesc = (id: VoicePersonaId, fallback: string) => {
    switch (id) {
      case "warm-sous-chef":
        return t.voice.warmSousChefDesc || fallback;
      case "direct-instructor":
        return t.voice.directInstructorDesc || fallback;
      case "calm-assistant":
        return t.voice.calmAssistantDesc || fallback;
      default:
        return fallback;
    }
  };

  const handleTogglePreview = () => {
    if (isPreviewPlaying) {
      stopSpeaking();
      setIsPreviewPlaying(false);
    } else {
      setIsPreviewPlaying(true);
      const previewStepLocalized: CookingStep =
        lang === "ru"
          ? {
              stepNumber: 1,
              instruction:
                "Разогрейте 2 столовые ложки оливкового масла в сковороде, затем аккуратно добавьте чеснок.",
              sensoryCue: {
                type: "sound",
                cueText: "Вы должны услышать мягкое, ритмичное шипение без дыма.",
              },
              timerSeconds: 90,
            }
          : lang === "de"
            ? {
                stepNumber: 1,
                instruction:
                  "Erhitzen Sie 2 Esslöffel Olivenöl in einer Pfanne und geben Sie dann vorsichtig den Knoblauch hinzu.",
                sensoryCue: {
                  type: "sound",
                  cueText: "Sie sollten ein sanftes, gleichmäßiges Brutzeln ohne Rauch hören.",
                },
                timerSeconds: 90,
              }
            : PREVIEW_STEP;

      speakStep(previewStepLocalized, 0, 1, {
        settings,
        onStart: () => setIsPreviewPlaying(true),
        onEnd: () => setIsPreviewPlaying(false),
        onFallback: () => {
          toast.info(t.voice.studioPreviewFallbackToast);
        },
        onError: (err) => {
          console.warn("TTS preview error:", err);
          setIsPreviewPlaying(false);
          toast.error(t.voice.voicePreviewErrorToast);
        },
      });
    }
  };

  const handleClose = () => {
    if (isPreviewPlaying) {
      stopSpeaking();
      setIsPreviewPlaying(false);
    }
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-settings-title"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-200"
    >
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-2xl animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/10 text-primary shrink-0">
              <Headphones className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="voice-settings-title"
                className="font-display text-base sm:text-lg font-bold text-foreground"
              >
                {t.voice.voiceSettingsTitle}
              </h2>
              <span className="text-[11px] font-semibold text-muted-foreground">
                {t.voice.voiceSettingsDesc}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="rounded-full p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors cursor-pointer"
            aria-label={t.voice.closeVoiceSettingsAria}
          >
            <X size={18} />
          </button>
        </div>

        {/* Engine Preference Toggle */}
        <div className="mb-5 space-y-2">
          <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {t.voice.engineStudio} / {t.voice.engineDevice}
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleEngineChange("studio")}
              className={`flex flex-col items-start p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                settings.engine === "studio"
                  ? "border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary/40"
                  : "border-border/80 bg-secondary/40 text-muted-foreground hover:text-foreground hover:bg-secondary/70"
              }`}
            >
              <div className="flex items-center justify-between w-full mb-1">
                <span className="flex items-center gap-1 font-bold text-xs">
                  <Sparkles size={13} className="text-primary" />
                  {t.voice.engineStudio}
                </span>
                {settings.engine === "studio" && <Check size={14} className="text-primary" />}
              </div>
              <p className="text-[11px] leading-snug opacity-90">{t.voice.engineStudioDesc}</p>
            </button>

            <button
              type="button"
              onClick={() => handleEngineChange("device")}
              className={`flex flex-col items-start p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                settings.engine === "device"
                  ? "border-primary bg-primary/10 text-primary shadow-xs ring-1 ring-primary/40"
                  : "border-border/80 bg-secondary/40 text-muted-foreground hover:text-foreground hover:bg-secondary/70"
              }`}
            >
              <div className="flex items-center justify-between w-full mb-1">
                <span className="flex items-center gap-1 font-bold text-xs">
                  <Volume2 size={13} />
                  {t.voice.engineDevice}
                </span>
                {settings.engine === "device" && <Check size={14} className="text-primary" />}
              </div>
              <p className="text-[11px] leading-snug opacity-90">{t.voice.engineDeviceDesc}</p>
            </button>
          </div>
        </div>

        {/* Voice Persona Selection (When Studio HD is selected) */}
        {settings.engine === "studio" && (
          <div className="mb-5 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                {t.voice.voicePersonaLabel || "Voice Persona"}
              </label>
              <span className="text-[11px] font-semibold text-primary">
                {t.voice.googleCloudNeural}
              </span>
            </div>

            <div className="space-y-2">
              {(Object.keys(VOICE_PERSONAS) as VoicePersonaId[]).map((pId) => {
                const persona = VOICE_PERSONAS[pId];
                const isSelected = settings.persona === pId;
                return (
                  <button
                    key={pId}
                    type="button"
                    onClick={() => handlePersonaChange(pId)}
                    className={`flex items-start justify-between w-full p-3 rounded-2xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? "border-primary/80 bg-primary/5 shadow-xs"
                        : "border-border/60 bg-secondary/20 hover:bg-secondary/40"
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-foreground">
                          {getPersonaLabel(pId, persona.label)}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.2 rounded-md bg-muted text-muted-foreground font-mono">
                          {persona.voiceName}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground leading-snug">
                        {getPersonaDesc(pId, persona.description)}
                      </p>
                    </div>
                    {isSelected && (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary text-primary-foreground shrink-0 mt-0.5 ml-2">
                        <Check size={12} />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Playback Rate Slider */}
        <div className="mb-5 space-y-2">
          <div className="flex items-center justify-between">
            <label
              htmlFor="voice-speed-slider"
              className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5"
            >
              <SlidersHorizontal size={12} />
              {t.voice.narrationSpeed}
            </label>
            <span className="text-xs font-bold font-mono text-primary">
              {settings.rate.toFixed(2)}x
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[11px] font-medium text-muted-foreground">0.75x</span>
            <input
              id="voice-speed-slider"
              type="range"
              min="0.75"
              max="1.50"
              step="0.05"
              value={settings.rate}
              onChange={(e) => handleRateChange(parseFloat(e.target.value))}
              className="flex-1 accent-primary cursor-pointer"
            />
            <span className="text-[11px] font-medium text-muted-foreground">1.50x</span>
          </div>
        </div>

        {/* Narrate Sensory Cues Toggle */}
        <div className="mb-5 flex items-center justify-between p-3.5 rounded-2xl border border-border/80 bg-secondary/30">
          <div className="space-y-0.5 pr-3">
            <label
              htmlFor="narrate-sensory-toggle"
              className="text-xs font-bold text-foreground flex items-center gap-1.5 cursor-pointer"
            >
              <span>👃</span>
              <span>{t.voice.readSensoryAloud}</span>
            </label>
            <p className="text-[11px] text-muted-foreground leading-snug">
              {t.voice.readSensoryDesc}
            </p>
          </div>
          <button
            id="narrate-sensory-toggle"
            type="button"
            role="switch"
            aria-checked={settings.narrateSensoryCues ?? false}
            onClick={() =>
              handleUpdate({ narrateSensoryCues: !(settings.narrateSensoryCues ?? false) })
            }
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              settings.narrateSensoryCues ? "bg-primary" : "bg-muted-foreground/30"
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
                settings.narrateSensoryCues ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        {/* Hidden Sensory Cues Reset */}
        {sensoryHidden && (
          <div className="mb-5 flex items-center justify-between p-3 rounded-2xl border border-amber-500/20 bg-amber-500/10">
            <div className="text-[11px] text-amber-900 dark:text-amber-200">
              <span className="font-bold">{t.voice.sensoryHiddenNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                if (typeof window !== "undefined" && window.localStorage) {
                  window.localStorage.removeItem("moodbite_sensory_hidden");
                  window.dispatchEvent(new Event("storage"));
                  window.dispatchEvent(new CustomEvent("moodbite_sensory_change"));
                }
                setSensoryHidden(false);
                onUnhideSensory?.();
              }}
              className="text-xs font-bold px-2.5 py-1 rounded-xl bg-amber-600 text-white hover:bg-amber-700 transition-colors cursor-pointer"
            >
              {t.voice.unhide}
            </button>
          </div>
        )}

        {/* Preview Voice Button */}
        <div className="pt-2 border-t border-border/60 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleTogglePreview}
            className={`flex-1 flex items-center justify-center gap-2 rounded-2xl py-2.5 px-4 text-xs font-bold border transition-all cursor-pointer ${
              isPreviewPlaying
                ? "bg-destructive text-destructive-foreground border-destructive animate-pulse"
                : "bg-secondary text-secondary-foreground hover:bg-secondary/80 border-border/80"
            }`}
          >
            {isPreviewPlaying ? (
              <>
                <Square size={14} />
                <span>{t.voice.stopPreview}</span>
              </>
            ) : (
              <>
                <Play size={14} />
                <span>{t.voice.previewVoice}</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleClose}
            className="flex-1 rounded-2xl bg-primary py-2.5 px-4 text-xs font-bold text-primary-foreground hover:opacity-90 shadow-sm transition-all cursor-pointer text-center"
          >
            {t.common.done}
          </button>
        </div>
      </div>
    </div>
  );
};
