import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  LifeBuoy,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Utensils,
  X,
  Zap,
} from "lucide-react";
import type { CookingStep, DishConcept, TierData } from "@/lib/moodbite/types";
import type { PreSosSnapshot } from "@/hooks/cooking/useCookingSafetyAndRecovery";
import { normalizeAppliance, synthesizeRescueHooks } from "@/lib/moodbite/postRecoveryEngine";
import {
  parseTimerDurationSeconds,
  renderFormattedInstruction,
  stripMarkdown,
} from "@/lib/moodbite/formatText";
import {
  getLocalizedConservativeAlternative,
  getLocalizedSafetyCheckRule,
  getLocalizedSafetyPrompt,
  getLocalizedSafetyRuleTitle,
  translateIngredientPhrase,
  useTranslation,
} from "@/lib/i18n";
import {
  formatTime,
  getEquipmentTrackLabel,
  getProbeGuidanceText,
  getSensoryClassification,
} from "@/components/moodbite/cookingModeHelpers";

export interface CookingStepCardProps {
  step: CookingStep;
  stepIndex: number;
  totalSteps: number;
  activeTierData: TierData;
  dish?: DishConcept | null | undefined;
  phaseKicker: string | null;
  cleanInstructionText: string;
  stepIngredients: string[];
  stepTimers: string[];
  preSosSnapshot: PreSosSnapshot | null;
  onUndoRescue: () => void;
  remaining: number;
  running: boolean;
  onInlineTimerClick: (secs: number) => void;
  onTogglePrimaryTimer: () => void;
  onAddOneMinute: () => void;
  onResetTimer: () => void;
  checkedWaitingTasks: Record<string, boolean>;
  onToggleWaitingTask: (id: string) => void;
  sensoryDismissed: boolean;
  sensoryExpanded: boolean;
  onToggleSensoryExpanded: () => void;
  onDismissSensory: () => void;
  onRestoreSensory: () => void;
  onOpenSosDrawer: () => void;
  safetyVerification?: "thermometer" | "conservative" | undefined;
  safetyGateShaking: boolean;
  safetyGateErrorInline: boolean;
  onVerifySafetyGate: (via: "thermometer" | "conservative") => void;
}

/**
 * Centered editorial cooking step card containing instruction prose, inline/action timers,
 * dead-time parallel checklist, collapsible sensory cues, proactive rescue hooks, and
 * USDA biological safety gates.
 */
export function CookingStepCard({
  step,
  stepIndex,
  totalSteps,
  activeTierData,
  dish,
  phaseKicker,
  cleanInstructionText,
  stepIngredients,
  stepTimers,
  preSosSnapshot,
  onUndoRescue,
  remaining,
  running,
  onInlineTimerClick,
  onTogglePrimaryTimer,
  onAddOneMinute,
  onResetTimer,
  checkedWaitingTasks,
  onToggleWaitingTask,
  sensoryDismissed,
  sensoryExpanded,
  onToggleSensoryExpanded,
  onDismissSensory,
  onRestoreSensory,
  onOpenSosDrawer,
  safetyVerification,
  safetyGateShaking,
  safetyGateErrorInline,
  onVerifySafetyGate,
}: CookingStepCardProps) {
  const { lang, t } = useTranslation();

  const currentAppliance = normalizeAppliance(
    getEquipmentTrackLabel(step, activeTierData, dish),
    step,
    activeTierData.equipment,
  );
  const hooksToDisplay = (() => {
    if (step?.rescueHooks && step.rescueHooks.length > 0) {
      const hasStovetopOnly = step.rescueHooks.some((h) =>
        /skillet|burner|pan_smoking/i.test(h.trigger + " " + h.action),
      );
      if ((currentAppliance === "air_fryer" || currentAppliance === "oven") && hasStovetopOnly) {
        return synthesizeRescueHooks(step, undefined, undefined, currentAppliance);
      }
      return step.rescueHooks;
    }
    return synthesizeRescueHooks(step, undefined, undefined, currentAppliance);
  })();

  return (
    <>
      <div className="phi-primary-deck w-full max-w-sm md:max-w-lg mx-auto flex flex-col items-stretch py-2 min-w-0">
        <div className="editorial-card w-full rounded-3xl p-5 sm:p-6 text-left flex flex-col gap-3.5 min-w-0 mb-3.5">
          {/* Card Header */}
          <div className="flex items-center justify-between gap-2 flex-wrap min-w-0 pb-1 border-b border-border/40">
            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-secondary/90 text-foreground border border-border/70 shrink-0">
                <span className="h-2 w-2 rounded-full bg-primary animate-pulse" />
                {getEquipmentTrackLabel(step, activeTierData, dish, lang)}
              </span>
              {step.parallelWith && step.parallelWith.length > 0 && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary/10 text-primary border border-primary/20 shrink-0">
                  <Clock size={10} className="shrink-0" />
                  <span>
                    {t.cooking.concurrentWith
                      ? t.cooking.concurrentWith.replace("{steps}", step.parallelWith.join(", "))
                      : `Concurrent with ${step.parallelWith.join(", ")}`}
                  </span>
                </span>
              )}
            </div>
            <span className="editorial-kicker shrink-0">
              {t.cooking.stepXOfY
                .replace("{current}", String(stepIndex + 1))
                .replace("{total}", String(totalSteps))}
            </span>
          </div>

          {/* Emergency SOS Remedy Banner */}
          {step?.isSosRemedy && (
            <div className="w-full rounded-2xl border-2 border-red-500/40 bg-red-500/10 dark:bg-red-950/30 p-3 flex flex-col gap-2 animate-in fade-in">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-600 text-white text-[11px] font-bold tracking-wider uppercase shadow-2xs">
                  <AlertTriangle size={12} className="shrink-0" />
                  <span>
                    {t.cooking.remedyIntervention
                      ? t.cooking.remedyIntervention.replace(
                          "{protocol}",
                          String(step.sosProtocol || "EMERGENCY").replace(/_/g, " "),
                        )
                      : `KITCHEN SOS: ${String(step.sosProtocol || "EMERGENCY").replace(/_/g, " ")} INTERVENTION`}
                  </span>
                </span>
                {preSosSnapshot && (
                  <button
                    type="button"
                    onClick={onUndoRescue}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-background border border-red-500/40 hover:bg-red-500/15 text-xs font-bold text-red-600 dark:text-red-400 transition-all active:scale-95 cursor-pointer shadow-2xs"
                    title={
                      t.cooking.undoRescueTitle ||
                      "Undo this rescue and restore pre-SOS step sequence"
                    }
                  >
                    <RotateCcw size={12} />
                    <span>{t.cooking.undoRescue || "Undo Rescue"}</span>
                  </button>
                )}
              </div>
              <p className="text-xs text-foreground/90 font-medium leading-relaxed">
                {step.sosExplanation ||
                  t.cooking.remedyDefaultExplanation ||
                  "Emergency recovery step injected to protect your dish. Downstream temperatures and seasoning have been automatically calibrated."}
              </p>
            </div>
          )}

          {/* Phase Kicker */}
          {phaseKicker && (
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-primary break-words">
              <Sparkles size={13} className="text-primary shrink-0" />
              <span>{phaseKicker}</span>
            </div>
          )}

          {/* Current Step Instruction */}
          <div className="w-full text-left min-w-0">
            <h2 className="font-display text-lg sm:text-xl font-medium leading-golden leading-[1.618] break-words text-foreground tracking-normal">
              {renderFormattedInstruction(cleanInstructionText || step?.instruction || "", {
                showKicker: false,
                onSelectTimer: onInlineTimerClick,
                ingredients: activeTierData.ingredients,
              })}
            </h2>
          </div>

          {/* Step Ingredients Bar */}
          {stepIngredients.length > 0 && (
            <div className="pt-2.5 border-t border-border/50 flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mr-0.5 flex items-center gap-1 shrink-0">
                <Utensils size={10} className="text-primary/80 shrink-0" /> {t.cooking.inThisStep}
              </span>
              {stepIngredients.map((item, idx) => (
                <span
                  key={idx}
                  className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-secondary/90 text-[11px] font-medium text-foreground border border-border/60"
                >
                  {translateIngredientPhrase(item, lang)}
                </span>
              ))}
            </div>
          )}

          {/* Zero-Scroll Timer Strip */}
          {step?.timerSeconds || remaining > 0 ? (
            <div className="editorial-well w-full flex flex-wrap items-center justify-between gap-1.5 p-1.5 rounded-2xl min-w-0">
              <div
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-mono text-sm sm:text-base font-bold tabular-nums transition-colors shrink-0 ${
                  remaining === 0 && !running
                    ? "bg-destructive/15 text-destructive animate-pulse"
                    : running
                      ? "bg-primary/12 text-primary border border-primary/25"
                      : "bg-card text-foreground border border-border/60 shadow-2xs"
                }`}
              >
                <Clock
                  size={15}
                  className={running ? "animate-spin text-primary" : "text-muted-foreground"}
                />
                <span>{formatTime(remaining)}</span>
              </div>

              <div className="flex flex-wrap items-center gap-1 min-w-0">
                <button
                  type="button"
                  onClick={onTogglePrimaryTimer}
                  disabled={remaining === 0 && !running}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all active:scale-95 cursor-pointer ${
                    remaining === 0 && !running
                      ? "bg-muted text-muted-foreground cursor-not-allowed"
                      : running
                        ? "bg-card text-foreground hover:bg-secondary/80 border border-border/70 shadow-2xs"
                        : "bg-primary text-primary-foreground shadow-xs hover:opacity-95"
                  }`}
                >
                  {running ? (
                    <>
                      <Pause size={12} className="inline mr-1" />
                      <span>{t.cooking.pauseTimer}</span>
                    </>
                  ) : (
                    <>
                      <Play size={12} className="inline mr-1 fill-current" />
                      <span>{t.cooking.startTimer}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={onAddOneMinute}
                  className="px-2.5 py-1.5 rounded-xl bg-card border border-border/70 text-foreground text-xs font-bold hover:bg-secondary/80 active:scale-95 transition-all cursor-pointer shadow-2xs"
                  title={t.cooking.addOneMinTitle || "Add 1 minute"}
                >
                  +1m
                </button>

                <button
                  type="button"
                  onClick={onResetTimer}
                  className="px-2.5 py-1.5 rounded-xl bg-card border border-border/70 text-muted-foreground hover:text-foreground text-xs font-bold hover:bg-secondary/80 active:scale-95 transition-all cursor-pointer flex items-center gap-1 shadow-2xs"
                  title={t.cooking.resetTimer}
                >
                  ↺ {t.cooking.resetTimer}
                </button>
              </div>
            </div>
          ) : stepTimers.length > 0 ? (
            <div className="editorial-well w-full flex items-center justify-between gap-1.5 p-1.5 rounded-2xl flex-wrap">
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl font-mono text-xs text-muted-foreground shrink-0">
                <Clock size={13} className="text-muted-foreground/70" />
                <span>{t.cooking.timers}</span>
              </div>
              <div className="flex items-center gap-1 flex-wrap justify-end">
                {stepTimers.map((timerStr, tIdx) => {
                  const secs = parseTimerDurationSeconds(timerStr);
                  return (
                    <button
                      key={tIdx}
                      type="button"
                      onClick={() => onInlineTimerClick(secs)}
                      className="px-2.5 py-1 rounded-xl bg-card border border-primary/30 text-primary text-xs font-bold hover:bg-primary/10 active:scale-95 transition-all cursor-pointer flex items-center gap-1 shadow-2xs"
                      title={t.cooking.startDurationTimerTitle.replace("{duration}", timerStr)}
                    >
                      <Play size={10} className="fill-current" />
                      <span>{timerStr}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => onInlineTimerClick(60)}
                  className="px-2 py-1 rounded-xl bg-card border border-border/70 text-foreground text-xs font-semibold hover:bg-secondary/80 active:scale-95 transition-all cursor-pointer shadow-2xs"
                  title={t.cooking.startQuickTimerTitle || "Start 1 minute quick timer"}
                >
                  +1m
                </button>
              </div>
            </div>
          ) : (
            <div className="editorial-well w-full flex items-center justify-between gap-1.5 p-1.5 rounded-2xl">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-mono text-xs text-muted-foreground">
                <Clock size={14} className="text-muted-foreground/70" />
                <span>{t.cooking.noStepTimer}</span>
              </div>
              <button
                type="button"
                onClick={() => onInlineTimerClick(60)}
                className="px-3 py-1.5 rounded-xl bg-card border border-border/70 text-foreground text-xs font-bold hover:bg-secondary/80 active:scale-95 transition-all cursor-pointer flex items-center gap-1 shadow-2xs"
                title={t.cooking.startQuickTimerTitle || "Start 1 minute quick timer"}
              >
                <span>{t.cooking.quickTimerBtn || "+1m Quick Timer"}</span>
              </button>
            </div>
          )}

          {/* While Timer Runs Checklist */}
          {step?.whileWaitingTasks && step.whileWaitingTasks.length > 0 && (
            <div
              data-testid="while-waiting-checklist"
              className="w-full rounded-2xl border border-emerald-500/25 bg-emerald-500/8 p-3 text-left space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  <Zap size={12} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{t.cooking.whileTimerRunsTitle}</span>
                </span>
                <span className="text-[10px] font-semibold text-emerald-700/80 dark:text-emerald-300/80">
                  {step.whileWaitingTasks.filter((wt) => checkedWaitingTasks[wt.id]).length}/
                  {step.whileWaitingTasks.length}
                </span>
              </div>
              <div className="space-y-1.5">
                {step.whileWaitingTasks.map((wt) => {
                  const isChecked = Boolean(checkedWaitingTasks[wt.id]);
                  return (
                    <button
                      key={wt.id}
                      type="button"
                      onClick={() => onToggleWaitingTask(wt.id)}
                      className={`w-full flex items-start gap-2 rounded-xl border p-2.5 text-left text-xs transition-all cursor-pointer ${
                        isChecked
                          ? "border-emerald-500/40 bg-emerald-500/15 text-muted-foreground line-through"
                          : "border-border/60 bg-background/85 text-foreground hover:bg-secondary/50"
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-md border ${
                          isChecked
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : "border-muted-foreground/40 bg-card"
                        }`}
                      >
                        {isChecked && <Check size={11} strokeWidth={3} />}
                      </span>
                      <span className="flex-1 leading-snug font-medium">
                        {stripMarkdown(wt.instruction)}
                      </span>
                      {wt.estimatedSeconds ? (
                        <span className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300 no-underline">
                          ~{wt.estimatedSeconds}s
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Collapsible Sensory Cue Micro-Chip */}
          {((step.sensoryAnchors && step.sensoryAnchors.length > 0) || step.sensoryCue?.cueText) &&
          !sensoryDismissed ? (
            <div className="w-full">
              {(() => {
                const primaryAnchor = step.sensoryAnchors?.[0];
                const rawText = primaryAnchor?.anchorText || step.sensoryCue?.cueText || "";
                const classification = getSensoryClassification(
                  primaryAnchor?.type || step.sensoryCue?.type,
                  rawText,
                  lang,
                );
                const extraAnchorCount =
                  (step.sensoryAnchors?.length || 0) > 1 ? step.sensoryAnchors!.length - 1 : 0;
                return (
                  <div
                    className={`w-full rounded-2xl border border-amber-600/20 bg-amber-500/8 text-xs text-amber-950 dark:text-amber-200 shadow-2xs transition-all duration-200 overflow-hidden text-left ${
                      sensoryExpanded ? "bg-amber-500/12" : "hover:bg-amber-500/12"
                    }`}
                  >
                    <div
                      className={`w-full flex items-center justify-between gap-1.5 px-3 py-1.5 select-none ${
                        sensoryExpanded ? "border-b border-amber-500/20 pb-2" : ""
                      }`}
                    >
                      <button
                        type="button"
                        onClick={onToggleSensoryExpanded}
                        aria-expanded={sensoryExpanded}
                        aria-label={
                          sensoryExpanded
                            ? t.cooking.collapseSensoryAria || "Collapse sensory cue"
                            : t.cooking.expandSensoryAria || "Expand sensory cue"
                        }
                        className="flex items-center justify-between gap-2 min-w-0 flex-1 text-left cursor-pointer transition-opacity hover:opacity-90 active:scale-[0.99]"
                      >
                        <div className="flex items-center gap-1.5 min-w-0 flex-1 truncate text-left">
                          <span className="text-sm shrink-0">{classification.icon}</span>
                          <span className="font-bold text-[11px] shrink-0 text-amber-900 dark:text-amber-300">
                            {classification.label}:
                          </span>
                          <span className="truncate text-[11px] text-amber-800/90 dark:text-amber-200/90 font-medium">
                            {rawText}
                          </span>
                          {extraAnchorCount > 0 && !sensoryExpanded && (
                            <span className="text-[10px] shrink-0 font-bold bg-amber-500/20 text-amber-900 dark:text-amber-300 px-1.5 py-0.2 rounded-full">
                              +{extraAnchorCount}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center shrink-0">
                          {sensoryExpanded ? (
                            <ChevronUp
                              size={14}
                              className="text-amber-700 dark:text-amber-300 shrink-0"
                            />
                          ) : (
                            <ChevronDown
                              size={14}
                              className="text-amber-700 dark:text-amber-300 shrink-0"
                            />
                          )}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={onDismissSensory}
                        className="min-w-[44px] min-h-[44px] flex items-center justify-center p-2.5 rounded-md hover:bg-amber-500/20 text-amber-700/70 hover:text-amber-900 dark:text-amber-400/70 dark:hover:text-amber-200 transition-colors cursor-pointer shrink-0 ml-0.5"
                        aria-label={t.cooking.dismissSensoryAria || "Dismiss sensory cue"}
                        title={
                          t.cooking.dismissSensoryTitle || "Dismiss sensory cue for this session"
                        }
                      >
                        <X size={15} />
                      </button>
                    </div>

                    {sensoryExpanded && (
                      <div className="p-3 pt-2 text-left text-xs space-y-2.5 animate-in fade-in duration-150">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                            <Sparkles size={11} className="text-amber-500" />{" "}
                            {t.cooking.sensoryAnchors}
                          </span>
                        </div>
                        {step.sensoryAnchors && step.sensoryAnchors.length > 0 ? (
                          step.sensoryAnchors.map((anchor, aIdx) => {
                            const aClass = getSensoryClassification(anchor.type, anchor.anchorText);
                            return (
                              <div
                                key={aIdx}
                                className="space-y-0.5 border-b border-amber-500/10 pb-2 last:border-0 last:pb-0"
                              >
                                <div className="flex items-center gap-1 text-[11px] font-bold text-amber-900 dark:text-amber-300">
                                  <span>{aClass.icon}</span>
                                  <span>{aClass.label}</span>
                                </div>
                                <p className="text-xs text-foreground/90 leading-relaxed">
                                  {anchor.anchorText}
                                </p>
                                {anchor.targetBenchmark && (
                                  <span className="inline-block mt-1 text-[10px] font-semibold text-amber-800 dark:text-amber-300 bg-amber-100/70 dark:bg-amber-900/40 px-2 py-0.5 rounded-md">
                                    {t.cooking.targetBenchmark} {anchor.targetBenchmark}
                                  </span>
                                )}
                              </div>
                            );
                          })
                        ) : (
                          <p className="text-xs text-foreground/90 leading-relaxed">{rawText}</p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          ) : null}

          {sensoryDismissed &&
            ((step?.sensoryAnchors && step.sensoryAnchors.length > 0) ||
              step?.sensoryCue?.cueText) && (
              <div className="w-full flex justify-end">
                <button
                  type="button"
                  onClick={onRestoreSensory}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/20 hover:bg-amber-500/20 transition-all cursor-pointer"
                  aria-label={t.cooking.restoreSensoryAria || "Restore sensory cues"}
                  title={t.cooking.restoreSensoryAria || "Restore sensory cues"}
                >
                  <Sparkles size={11} className="text-amber-500" />
                  <span>{t.cooking.showSensoryCues}</span>
                </button>
              </div>
            )}
        </div>

        {/* Proactive Inline Rescue Hooks */}
        {hooksToDisplay && hooksToDisplay.length > 0 && (
          <div className="editorial-card mb-5 w-full rounded-2xl p-3.5 text-left space-y-2">
            <div className="flex items-center justify-between gap-1.5">
              <span className="editorial-kicker text-primary flex items-center gap-1.5">
                <LifeBuoy size={12} className="text-primary" />
                <span>{t.cooking.proactiveRescueTitle}</span>
              </span>
              <button
                type="button"
                onClick={onOpenSosDrawer}
                className="text-[10px] font-semibold text-primary hover:underline cursor-pointer"
              >
                {t.cooking.oneTapFix} →
              </button>
            </div>
            <div className="space-y-1.5">
              {hooksToDisplay.map((hook, hIdx) => {
                const triggerLabel = hook.trigger.replace(/_/g, " ");
                const actionText = hook.action || "";
                const cleanAction = actionText.replace(
                  /^(sticking|white smoke|oven smoking|pan smoking):?\s*/i,
                  "",
                );
                return (
                  <div
                    key={hIdx}
                    className="text-xs bg-secondary/45 rounded-xl p-2.5 border border-border/50 leading-snug"
                  >
                    <span className="font-bold text-primary capitalize">{triggerLabel}:</span>{" "}
                    <span className="text-foreground/90">{cleanAction}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Chef's Safety Note (Biological Safety Gate) */}
        {step?.safetyGate ? (
          <div
            id="safety-gate-card"
            className={`mb-6 w-full rounded-2xl border p-4 text-left relative overflow-hidden transition-all ${
              safetyGateShaking
                ? "animate-shake ring-2 ring-red-500 ring-offset-2 ring-offset-background"
                : ""
            } ${
              safetyVerification
                ? "border-emerald-500/40 bg-emerald-500/5 dark:bg-emerald-950/20"
                : safetyGateErrorInline
                  ? "border-red-600 bg-red-100/90 dark:bg-red-950/50 shadow-md ring-1 ring-red-500"
                  : "editorial-card"
            }`}
          >
            <div
              className={`absolute top-0 left-0 w-1 h-full ${
                safetyVerification ? "bg-emerald-600" : "bg-primary"
              }`}
            />
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2 min-w-0">
              <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-foreground min-w-0 flex-1 break-words">
                <ShieldAlert
                  size={15}
                  className={
                    safetyVerification ? "text-emerald-600 shrink-0" : "text-primary shrink-0"
                  }
                />
                <span>
                  {t.cooking.chefsSafetyNote}:{" "}
                  {getLocalizedSafetyRuleTitle(step.safetyGate, lang).replace(
                    /^Food Safety Gate:\s*/i,
                    "",
                  )}
                </span>
              </span>
              {safetyVerification ? (
                <span className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/15 px-2.5 py-0.5 rounded-full flex items-center gap-1 shrink-0">
                  <Check size={12} strokeWidth={2.5} /> {t.cooking.verifiedSafe}
                </span>
              ) : (
                <span className="text-[10px] font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-full uppercase tracking-wider shrink-0">
                  {t.cooking.requiredGate}
                </span>
              )}
            </div>

            <p className="text-xs text-foreground/90 font-medium mb-3 leading-relaxed">
              {getLocalizedSafetyPrompt(step.safetyGate, lang)}
            </p>

            {safetyGateErrorInline && !safetyVerification && (
              <div className="mb-3 p-2.5 rounded-xl bg-red-500/15 border border-red-500/30 text-xs font-bold text-red-700 dark:text-red-300 flex items-center gap-2 animate-in fade-in duration-200">
                <AlertCircle size={15} className="shrink-0 text-red-600 dark:text-red-400" />
                <span>{t.cooking.safetyGateAdvancePrompt}</span>
              </div>
            )}

            <div className="space-y-2 mt-2 pt-3 border-t border-border/60">
              {step.safetyGate.targetCelsius ? (
                <label
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition-colors cursor-pointer select-none ${
                    safetyVerification === "thermometer"
                      ? "border-green-500 bg-green-100/60 dark:bg-green-950/40"
                      : "border-border/80 bg-background hover:bg-secondary/40"
                  }`}
                >
                  <input
                    type="radio"
                    name={`safety-${stepIndex}`}
                    checked={safetyVerification === "thermometer"}
                    onChange={() => onVerifySafetyGate("thermometer")}
                    className="mt-0.5 accent-primary"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-foreground">
                      {t.cooking.thermometerCheck
                        .replace("{celsius}", String(step.safetyGate.targetCelsius))
                        .replace(
                          "{fahrenheit}",
                          String(
                            step.safetyGate.targetFahrenheit ||
                              Math.round(step.safetyGate.targetCelsius * 1.8 + 32),
                          ),
                        )}
                    </span>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {getProbeGuidanceText(step.safetyGate.ruleTitle, lang)}
                    </p>
                  </div>
                </label>
              ) : null}

              {step.safetyGate.conservativeAlternative ? (
                <label
                  className={`flex items-start gap-2.5 p-2.5 rounded-xl border transition-colors cursor-pointer select-none ${
                    safetyVerification === "conservative"
                      ? "border-amber-500 bg-amber-100/60 dark:bg-amber-950/40"
                      : "border-border/80 bg-background hover:bg-secondary/40"
                  }`}
                >
                  <input
                    type="radio"
                    name={`safety-${stepIndex}`}
                    checked={safetyVerification === "conservative"}
                    onChange={() => onVerifySafetyGate("conservative")}
                    className="mt-0.5 accent-amber-600"
                  />
                  <div className="text-xs">
                    <span className="font-bold text-amber-900 dark:text-amber-200">
                      {step.safetyGate.targetCelsius
                        ? t.cooking.noThermometerConservative ||
                          "No Thermometer: Conservative Breakdown Check"
                        : t.cooking.sanitationConfirmed ||
                          "Sanitation Confirmed: Clean Utensils & Surfaces"}
                    </span>
                    <p className="text-[11px] text-amber-950/80 dark:text-amber-300/80 mt-0.5 leading-relaxed">
                      {getLocalizedConservativeAlternative(step.safetyGate, lang)}
                    </p>
                    {step.safetyGate.targetCelsius ? (
                      <p className="text-[10px] font-semibold text-destructive mt-1 italic flex items-center gap-1">
                        <AlertTriangle size={11} className="shrink-0 text-destructive" />
                        <span>
                          {t.cooking.pathogenWarning ||
                            "Notice: Pathogen reduction cannot be 100% certified without a calibrated probe thermometer."}
                        </span>
                      </p>
                    ) : null}
                  </div>
                </label>
              ) : null}
            </div>
          </div>
        ) : step?.safetyCheck ? (
          <div className="mb-6 w-full rounded-xl border-2 border-red-500/20 bg-red-50/50 p-3 text-sm font-medium text-red-900 shadow-sm text-left relative overflow-hidden dark:bg-red-950/20 dark:text-red-200">
            <div className="absolute top-0 left-0 w-1 h-full bg-red-500" />
            <ShieldCheck size={16} className="inline mr-2 text-red-600 shrink-0" />
            <strong className="mr-1 text-red-700 dark:text-red-300">
              {t.cooking.safetyCheckHeading || "Safety Check:"}
            </strong>
            {getLocalizedSafetyCheckRule(step.safetyCheck.rule, lang)}
          </div>
        ) : null}
      </div>
    </>
  );
}
