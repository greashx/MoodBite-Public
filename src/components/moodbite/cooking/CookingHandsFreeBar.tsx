import { ChevronLeft, ChevronRight, Mic, ShieldAlert, Volume2 } from "lucide-react";
import { useTranslation } from "@/lib/i18n";

export interface CookingHandsFreeBarProps {
  stepIndex: number;
  isLast: boolean;
  stepDone: boolean;
  isSafetyGateBlocking: boolean;
  isSpeaking: boolean;
  voiceSupported: boolean;
  isPushToTalkActive: boolean;
  noiseNotice: string | null;
  onPrev: () => void;
  onNext: () => void;
  onRepeatSpeech: () => void;
  onStartPushToTalk: () => void;
  onStopPushToTalk: () => void;
}

/**
 * 38.2% sticky thumb navigation dock with safe-area padding, push-to-talk trigger,
 * repeat-aloud control, and primary step advance / finish CTA.
 */
export function CookingHandsFreeBar({
  stepIndex,
  isLast,
  stepDone,
  isSafetyGateBlocking,
  isSpeaking,
  voiceSupported,
  isPushToTalkActive,
  noiseNotice,
  onPrev,
  onNext,
  onRepeatSpeech,
  onStartPushToTalk,
  onStopPushToTalk,
}: CookingHandsFreeBarProps) {
  const { t } = useTranslation();

  return (
    <div className="phi-secondary-dock glass-dock flex-shrink-0 pt-2.5 border-t border-border/50 p-4 pb-[max(1.25rem,calc(env(safe-area-inset-bottom,16px)+0.75rem))] safe-bottom space-y-2 z-20">
      {noiseNotice && (
        <div className="text-xs text-amber-700 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-2 rounded-xl text-center">
          {noiseNotice}
        </div>
      )}
      <div className="flex items-center gap-2">
        {stepIndex > 0 && (
          <button
            type="button"
            aria-label={t.cooking.previousStepAria || "Previous step"}
            onClick={onPrev}
            className="h-14 w-14 flex-none flex items-center justify-center rounded-2xl bg-card border border-border/80 text-foreground hover:bg-secondary active:scale-95 transition-all shadow-2xs cursor-pointer"
          >
            <ChevronLeft size={22} />
          </button>
        )}

        <button
          type="button"
          aria-label={t.cooking.repeatStepAria || "Repeat instructions aloud"}
          onClick={onRepeatSpeech}
          className="h-14 w-14 flex-none flex items-center justify-center rounded-2xl bg-card border border-border/80 text-foreground hover:bg-secondary active:scale-95 transition-all shadow-2xs cursor-pointer"
          title={t.cooking.repeatStepTitle || "Read step instructions aloud"}
        >
          <Volume2 size={20} className={isSpeaking ? "text-primary animate-pulse" : ""} />
        </button>

        {voiceSupported && (
          <button
            type="button"
            onPointerDown={onStartPushToTalk}
            onPointerUp={onStopPushToTalk}
            onPointerLeave={onStopPushToTalk}
            onPointerCancel={onStopPushToTalk}
            onContextMenu={(e) => e.preventDefault()}
            style={{ touchAction: "none" }}
            className={`h-14 px-3.5 flex-none flex items-center justify-center gap-1.5 rounded-2xl border font-bold text-xs transition-all active:scale-95 shadow-2xs select-none cursor-pointer ${
              isPushToTalkActive
                ? "bg-primary text-primary-foreground border-primary animate-pulse ring-2 ring-primary/50"
                : "bg-card text-muted-foreground hover:text-foreground border-border/80"
            }`}
            title={t.cooking.pushToTalkTitle || "Hold to speak (Push to Talk)"}
          >
            <Mic size={18} />
            <span className="hidden sm:inline">
              {isPushToTalkActive
                ? t.cooking.voiceListening
                : t.cooking.holdToTalk || "Hold to Talk"}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={onNext}
          className={`flex flex-1 items-center justify-center gap-2 rounded-2xl h-14 font-display text-base font-bold transition-all active:scale-[0.98] cursor-pointer ${
            isSafetyGateBlocking
              ? "bg-amber-600 text-white hover:bg-amber-700 shadow-md"
              : stepDone
                ? "editorial-button-primary hover:opacity-95"
                : "editorial-button-primary hover:opacity-100"
          }`}
        >
          {isSafetyGateBlocking && <ShieldAlert size={20} />}
          {isLast ? t.cooking.finishCooking : t.cooking.nextStep}
          {!isLast && !isSafetyGateBlocking && <ChevronRight size={20} />}
        </button>
      </div>
    </div>
  );
}
