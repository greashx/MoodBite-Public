import {
  AlertTriangle,
  ChevronDown,
  ClipboardList,
  Clock,
  Mic,
  MicOff,
  Pause,
  Play,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type { CookingStep, TierData } from "@/lib/moodbite/types";
import type { RecognizedCommandEvent } from "@/lib/moodbite/useKitchenVoiceCommands";
import type { BackgroundTimer } from "@/hooks/cooking/useCookingTimers";
import { useTranslation, translateBadgeName } from "@/lib/i18n";
import { formatTime } from "@/components/moodbite/cookingModeHelpers";

export interface CookingTopBarProps {
  liveRef: React.RefObject<HTMLParagraphElement | null>;
  step: CookingStep;
  stepIndex: number;
  totalSteps: number;
  activeTierData: TierData;
  isMuted: boolean;
  onToggleMute: () => void;
  onOpenVoiceSettings: () => void;
  handsFreeEnabled: boolean;
  onToggleHandsFree: () => void;
  isSpeaking: boolean;
  isEchoDebouncing: boolean;
  transcript: string;
  lastCommand: RecognizedCommandEvent | null;
  onOpenExitConfirm: () => void;
  onOpenTierSelector: () => void;
  onOpenPantry: () => void;
  onOpenSos: () => void;
  remaining: number;
  running: boolean;
  isTimerActive: boolean;
  onTogglePrimaryTimer: () => void;
  onAddOneMinute: () => void;
  backgroundTimers: BackgroundTimer[];
  onJumpToBackgroundStep: (targetStepIdx: number) => void;
  onToggleBackgroundTimer: (id: string) => void;
  onDismissBackgroundTimer: (id: string) => void;
}

/**
 * Sticky cooking header with step progress bar, voice/audio controls, tier/pantry/SOS triggers,
 * collapsible active timer pill, and docked concurrent multi-timer bar.
 */
export function CookingTopBar({
  liveRef,
  step,
  stepIndex,
  totalSteps,
  activeTierData,
  isMuted,
  onToggleMute,
  onOpenVoiceSettings,
  handsFreeEnabled,
  onToggleHandsFree,
  isSpeaking,
  isEchoDebouncing,
  transcript,
  lastCommand,
  onOpenExitConfirm,
  onOpenTierSelector,
  onOpenPantry,
  onOpenSos,
  remaining,
  running,
  isTimerActive,
  onTogglePrimaryTimer,
  onAddOneMinute,
  backgroundTimers,
  onJumpToBackgroundStep,
  onToggleBackgroundTimer,
  onDismissBackgroundTimer,
}: CookingTopBarProps) {
  const { lang, t } = useTranslation();

  return (
    <div className="flex-shrink-0 px-4 safe-top pb-2 border-b border-border/50 bg-background/92 backdrop-blur-xl shadow-2xs relative z-20">
      {/* Top Nav Row */}
      <div className="mb-1.5 grid grid-cols-[auto_1fr_auto] items-center gap-2 min-w-0">
        <div className="flex items-center justify-start">
          <button
            type="button"
            onClick={onOpenExitConfirm}
            aria-label={t.cooking.exitCookingAria || "Exit cooking mode"}
            className="-ml-1 h-9 w-9 flex items-center justify-center text-muted-foreground transition-all hover:text-foreground rounded-full bg-card border border-border/70 shadow-2xs hover:bg-secondary active:scale-90 cursor-pointer shrink-0"
          >
            <X size={18} />
          </button>
        </div>
        <div className="w-full min-w-0 px-1 text-center">
          <div className="h-1.5 overflow-hidden rounded-full bg-secondary border border-border/40">
            <div
              className="h-full bg-primary transition-all duration-500 ease-out rounded-full"
              style={{ width: `${((stepIndex + 1) / totalSteps) * 100}%` }}
            />
          </div>
          <p
            ref={liveRef}
            aria-live="polite"
            className="mt-1 text-center text-[11px] font-bold uppercase tracking-widest text-muted-foreground truncate"
          >
            {t.cooking.stepXOfY
              .replace("{current}", String(stepIndex + 1))
              .replace("{total}", String(totalSteps))}{" "}
            •{" "}
            <span className="text-primary font-semibold">
              {translateBadgeName(activeTierData.badge || activeTierData.id, lang)}
            </span>
          </p>
        </div>
        <div className="flex items-center justify-end gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            className="p-1.5 text-muted-foreground transition-all hover:text-foreground rounded-full hover:bg-secondary active:scale-90 cursor-pointer"
            aria-label={
              isMuted
                ? t.cooking.unmuteVoiceAria || "Unmute voice narration"
                : t.cooking.muteVoiceAria || "Mute voice narration"
            }
            title={
              isMuted
                ? t.cooking.unmuteVoiceAria || "Unmute voice narration"
                : t.cooking.muteVoiceAria || "Mute voice narration"
            }
          >
            {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <button
            type="button"
            onClick={onOpenVoiceSettings}
            className="p-1.5 text-muted-foreground transition-all hover:text-foreground rounded-full hover:bg-secondary active:scale-90 cursor-pointer"
            aria-label={t.cooking.voiceSettingsAria || "Kitchen voice settings"}
            title={t.cooking.voiceSettingsAria || "Kitchen Voice Settings"}
          >
            <SlidersHorizontal size={15} />
          </button>
          <button
            type="button"
            onClick={onToggleHandsFree}
            className={`flex items-center gap-1 rounded-full p-1.5 xs:px-2.5 xs:py-1 text-xs font-semibold transition-all active:scale-95 cursor-pointer border ${
              handsFreeEnabled
                ? "bg-primary text-primary-foreground border-primary shadow-xs ring-1 ring-primary/40"
                : "bg-card border-border/70 text-muted-foreground hover:text-foreground shadow-2xs"
            }`}
            title={
              handsFreeEnabled
                ? t.cooking.handsFreeActiveTitle || "Hands-Free Active (Mic Listening)"
                : t.cooking.enableHandsFreeTitle || "Enable Hands-Free Voice Mode"
            }
          >
            {handsFreeEnabled ? (
              <>
                <Mic size={13} className="animate-pulse text-primary-foreground" />
                <span className="hidden xs:inline text-[10px]">{t.cooking.handsFree}</span>
              </>
            ) : (
              <>
                <MicOff size={13} />
                <span className="hidden xs:inline text-[10px]">{t.cooking.handsFree}</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Compact Utility Row */}
      <div className="flex items-center justify-between gap-1.5 py-0.5 text-xs flex-wrap md:flex-nowrap min-w-0">
        <div className="flex items-center gap-1 sm:gap-1.5 py-0.5 min-w-0 flex-nowrap">
          <button
            type="button"
            onClick={onOpenTierSelector}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-card hover:bg-secondary text-[11px] font-bold text-foreground border border-border/80 shadow-2xs transition-all min-w-0 shrink max-w-[115px] xs:max-w-[125px] md:max-w-none active:scale-95 cursor-pointer"
            title={t.cooking.switchTierTitle || "Switch Effort & Technique Tier"}
          >
            <span className="truncate">
              {translateBadgeName(
                activeTierData.badge ||
                  (activeTierData.id === "lazy"
                    ? "Lazy"
                    : activeTierData.id === "basic"
                      ? "Basic"
                      : "Chef"),
                lang,
              )}
            </span>
            <ChevronDown size={11} className="text-muted-foreground shrink-0" />
          </button>

          <button
            type="button"
            onClick={onOpenPantry}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-card hover:bg-secondary text-[11px] font-semibold text-muted-foreground hover:text-foreground border border-border/80 shadow-2xs transition-all min-w-0 shrink max-w-[125px] xs:max-w-[135px] md:max-w-none active:scale-95 cursor-pointer"
            aria-label={t.cooking.openPantryRefAria || "Open pantry reference"}
            title={t.wizard.backToPantry || "Pantry Reference"}
          >
            <ClipboardList size={11} className="shrink-0" />
            <span className="truncate">{t.wizard.backToPantry}</span>
            <span className="text-[10px] text-muted-foreground/75 shrink-0">
              ({(activeTierData.ingredients || []).length})
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSos}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary/10 hover:bg-primary/15 text-primary text-[11px] font-bold border border-primary/25 transition-all shrink-0 active:scale-95 cursor-pointer"
            title={t.cooking.openSosDrawerTitle || "Open 1-Tap Emergency SOS Recovery Drawer"}
          >
            <AlertTriangle size={11} className="shrink-0" />
            <span>{t.cooking.sosButton}</span>
          </button>
        </div>

        {/* Collapsible Persistent Active Timer Pill */}
        {step?.timerSeconds ? (
          <div
            className={`shrink-0 transition-all duration-200 ml-auto md:ml-0 ${
              isTimerActive ? "flex" : "hidden sm:flex"
            }`}
          >
            <div
              className={`inline-flex items-center gap-1.5 py-0.5 px-2.5 rounded-full border text-[11px] font-bold tabular-nums shadow-2xs ${
                remaining === 0 && !running
                  ? "bg-destructive/15 border-destructive text-destructive animate-pulse"
                  : running
                    ? "bg-primary/10 border-primary/30 text-primary"
                    : "bg-card border-border/80 text-foreground"
              }`}
            >
              <Clock
                size={11}
                className={running ? "animate-spin text-primary" : "text-muted-foreground"}
              />
              <span>
                {t.cooking.timerLabel}: {formatTime(remaining)}
              </span>
              <button
                type="button"
                onClick={onTogglePrimaryTimer}
                className="ml-0.5 px-1.5 py-0.2 rounded bg-primary text-primary-foreground text-[10px] font-bold active:scale-95 transition-transform"
              >
                {running ? t.cooking.pauseShort : t.cooking.startShort}
              </button>
              <button
                type="button"
                onClick={onAddOneMinute}
                className="px-1 py-0.2 rounded bg-secondary text-foreground text-[10px] font-bold hover:bg-muted active:scale-95 transition-transform"
                title={t.cooking.addOneMinTitle || "Add 1 minute"}
              >
                +1m
              </button>
            </div>
          </div>
        ) : null}
      </div>

      {/* Hands-Free Live Listening Pill */}
      {handsFreeEnabled && (
        <div
          className={`mt-1 flex items-center justify-between rounded-xl border px-2.5 py-1 text-xs shadow-xs animate-in fade-in duration-150 ${
            isSpeaking
              ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
              : isEchoDebouncing
                ? "border-primary/20 bg-primary/5 text-primary/80"
                : "border-primary/30 bg-primary/10 text-primary"
          }`}
        >
          <div className="flex items-center gap-1.5 overflow-hidden">
            <span className="relative flex h-2 w-2 shrink-0">
              <span
                className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${
                  isSpeaking
                    ? "animate-pulse bg-amber-500"
                    : isEchoDebouncing
                      ? "bg-primary/50"
                      : "animate-ping bg-primary"
                }`}
              />
              <span
                className={`relative inline-flex h-2 w-2 rounded-full ${
                  isSpeaking ? "bg-amber-500" : "bg-primary"
                }`}
              />
            </span>
            <span className="font-semibold shrink-0 text-[11px]">
              {isSpeaking
                ? t.cooking.narratingStatus
                : isEchoDebouncing
                  ? t.cooking.resumingStatus
                  : t.cooking.listeningLabel}
            </span>
            <span className="truncate text-[10px] text-muted-foreground">
              {isSpeaking
                ? t.cooking.micPausedPlayback
                : isEchoDebouncing
                  ? t.cooking.clearingEcho
                  : transcript
                    ? `"${transcript}"`
                    : t.cooking.voiceCommandHints}
            </span>
          </div>
          {lastCommand && !isSpeaking && !isEchoDebouncing && (
            <span className="shrink-0 rounded-full bg-primary/20 px-1.5 py-0.2 text-[9px] font-bold uppercase tracking-wider text-primary">
              {lastCommand.command}
            </span>
          )}
        </div>
      )}

      {/* Docked Concurrent Multi-Timer Bar */}
      {backgroundTimers.length > 0 && (
        <div
          data-testid="docked-multi-timer-bar"
          className="mt-1.5 flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none"
        >
          {backgroundTimers.map((bt) => (
            <div
              key={bt.id}
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold tabular-nums shrink-0 shadow-2xs transition-colors ${
                bt.remainingSeconds === 0 && !bt.isRunning
                  ? "bg-destructive/15 border-destructive text-destructive animate-pulse"
                  : bt.isRunning
                    ? "bg-emerald-500/12 border-emerald-500/35 text-emerald-800 dark:text-emerald-200"
                    : "bg-card border-border/80 text-muted-foreground"
              }`}
            >
              <button
                type="button"
                onClick={() => onJumpToBackgroundStep(bt.stepIndex)}
                className="inline-flex items-center gap-1 cursor-pointer hover:underline"
                title={t.cooking.jumpToTimerTitle.replace("{label}", bt.label)}
              >
                <Clock
                  size={11}
                  className={
                    bt.isRunning ? "animate-spin text-emerald-600 dark:text-emerald-400" : ""
                  }
                />
                <span>
                  {bt.label}: {formatTime(bt.remainingSeconds)}
                </span>
              </button>
              {bt.remainingSeconds > 0 && (
                <button
                  type="button"
                  onClick={() => onToggleBackgroundTimer(bt.id)}
                  className="rounded p-0.5 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                  aria-label={(bt.isRunning
                    ? t.cooking.pauseBgTimerAria
                    : t.cooking.resumeBgTimerAria
                  ).replace("{label}", bt.label)}
                >
                  {bt.isRunning ? <Pause size={10} /> : <Play size={10} className="fill-current" />}
                </button>
              )}
              <button
                type="button"
                onClick={() => onDismissBackgroundTimer(bt.id)}
                className="rounded p-0.5 hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                aria-label={t.cooking.dismissBgTimerAria.replace("{label}", bt.label)}
              >
                <X size={11} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
