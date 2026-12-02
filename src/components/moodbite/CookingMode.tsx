import { useEffect, useRef, useState } from "react";
import { Zap } from "lucide-react";
import { toast } from "sonner";
import type { DishConcept, ExecutionMetrics, TierData, TierId } from "@/lib/moodbite/types";
import { parseStepInstruction } from "@/lib/moodbite/formatText";
import { LocalRepository } from "@/services/localRepository";
import { toCanonicalTier } from "@/lib/moodbite/adaptiveEngine";
import { recordCookingComplete, recordCookingStart } from "@/lib/moodbite/telemetry";
import { triggerLightHaptic, triggerMediumHaptic } from "@/lib/native/haptics";
import { clearLiveCookNotification } from "@/lib/native/liveCookNotification";
import { useTranslation } from "@/lib/i18n";
import { InteractiveMeasurement } from "@/components/moodbite/InteractiveMeasurement";
import { VoiceSettingsDialog } from "@/components/moodbite/VoiceSettingsDialog";
import { CookingTopBar } from "@/components/moodbite/cooking/CookingTopBar";
import { CookingStepCard } from "@/components/moodbite/cooking/CookingStepCard";
import { CookingHandsFreeBar } from "@/components/moodbite/cooking/CookingHandsFreeBar";
import { SosRecoveryDrawer } from "@/components/moodbite/cooking/SosRecoveryDrawer";
import { TierSwitchSheet } from "@/components/moodbite/cooking/TierSwitchSheet";
import { CookingPantryDrawer } from "@/components/moodbite/cooking/CookingPantryDrawer";
import { CookingExitConfirmModal } from "@/components/moodbite/cooking/CookingExitConfirmModal";
import { useCookingTimers } from "@/hooks/cooking/useCookingTimers";
import { useCookingSafetyAndRecovery } from "@/hooks/cooking/useCookingSafetyAndRecovery";
import { useCookingTierTransition } from "@/hooks/cooking/useCookingTierTransition";
import { useCookingVoiceAndHardware } from "@/hooks/cooking/useCookingVoiceAndHardware";
import {
  calculateWallClockRemaining,
  getEquipmentTrackLabel,
  getProbeGuidanceText,
  resolveCookingSteps,
} from "./cookingModeHelpers";

interface CookingModeProps {
  tier: TierData;
  dish?: DishConcept | null;
  onComplete: (metrics?: ExecutionMetrics) => void;
  onExit: () => void;
  onSwitchTier?: (targetId: TierId, updatedTier?: TierData) => void;
}

export function CookingMode({ tier, dish, onComplete, onExit, onSwitchTier }: CookingModeProps) {
  const { lang, t, ti } = useTranslation();
  const [activeTierData, setActiveTierData] = useState<TierData>(
    () => resolveCookingSteps(tier, dish).tier,
  );
  const steps =
    activeTierData.steps && activeTierData.steps.length > 0
      ? activeTierData.steps
      : resolveCookingSteps(activeTierData, dish).steps;

  const [stepIndex, setStepIndex] = useState(0);
  const [doneSteps, setDoneSteps] = useState<boolean[]>(() => steps.map(() => false));
  const [pantryOpen, setPantryOpen] = useState(false);
  const [sosDrawerOpen, setSosDrawerOpen] = useState(false);
  const [tierSelectorOpen, setTierSelectorOpen] = useState(false);
  const [voiceSettingsOpen, setVoiceSettingsOpen] = useState(false);
  const [showExitConfirm, setShowExitConfirm] = useState(false);
  const [sensoryExpanded, setSensoryExpanded] = useState(false);
  const [sensoryDismissed, setSensoryDismissed] = useState<boolean>(() => {
    if (typeof window === "undefined" || !window.localStorage) return false;
    try {
      return window.localStorage.getItem("moodbite_sensory_hidden") === "true";
    } catch {
      return false;
    }
  });

  const [transitionDirection, setTransitionDirection] = useState<"next" | "prev">("next");
  const touchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const switchingRef = useRef(false);
  const isRestoringSessionRef = useRef<boolean>(true);
  const hasActiveSosRef = useRef(false);
  const liveRef = useRef<HTMLParagraphElement>(null);
  const sessionIdRef = useRef<string>(
    `session_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
  );
  const sessionStartTimeRef = useRef<number>(Date.now());

  const applyTimerSnapshotRef = useRef<
    (seconds: number, shouldRun: boolean, explicitTargetEndMs?: number | null) => void
  >(() => {});
  const timerSnapshotRef = useRef<{ remaining: number; running: boolean }>({
    remaining: 0,
    running: false,
  });

  const safety = useCookingSafetyAndRecovery({
    dish,
    activeTierData,
    setActiveTierData,
    stepIndex,
    setStepIndex,
    doneSteps,
    setDoneSteps,
    switchingRef,
    getTimerSnapshot: () => timerSnapshotRef.current,
    applyTimerSnapshot: (sec, run, targetMs) => applyTimerSnapshotRef.current(sec, run, targetMs),
    onCloseSosDrawer: () => setSosDrawerOpen(false),
  });
  hasActiveSosRef.current = Boolean(safety.preSosSnapshot);

  const timers = useCookingTimers({
    dish,
    activeTierData,
    steps,
    stepIndex,
    doneSteps,
    activeSessionSosTriggers: safety.activeSessionSosTriggers,
    onSwitchTier,
    isRestoringSessionRef,
  });

  applyTimerSnapshotRef.current = timers.applyTimerSnapshot;
  timerSnapshotRef.current = { remaining: timers.remaining, running: timers.running };

  const tierTransition = useCookingTierTransition({
    dish,
    activeTierData,
    setActiveTierData,
    steps,
    stepIndex,
    setStepIndex,
    setDoneSteps,
    setTransitionDirection,
    switchingRef,
    sessionIdRef,
    applyTimerSnapshot: timers.applyTimerSnapshot,
    onSwitchTier,
  });

  // Sync sensory hidden preference across Storage / VoiceSettingsDialog
  useEffect(() => {
    const onStorage = () => {
      try {
        setSensoryDismissed(window.localStorage.getItem("moodbite_sensory_hidden") === "true");
      } catch {
        /* ignore storage quota errors */
      }
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("moodbite_sensory_change", onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("moodbite_sensory_change", onStorage);
    };
  }, []);

  const hasRecordedStartRef = useRef(false);

  // Record start telemetry once on mount
  useEffect(() => {
    if (hasRecordedStartRef.current || !dish) return;
    hasRecordedStartRef.current = true;
    recordCookingStart({
      id: sessionIdRef.current,
      dishId: dish.id || dish.title,
      generationId: dish.generationId,
      initialTier: toCanonicalTier(tier.id),
      finalTier: toCanonicalTier(tier.id),
    });
  }, [dish, tier.id]);

  const restoreDepsRef = useRef({
    dish,
    activeTierData,
    onSwitchTier,
    steps,
    timers,
    safety,
  });
  restoreDepsRef.current = {
    dish,
    activeTierData,
    onSwitchTier,
    steps,
    timers,
    safety,
  };

  // Restore active cook session if returning from mid-cook interruption
  useEffect(() => {
    const restoreSession = async () => {
      const {
        dish: currentDish,
        activeTierData: currentTierData,
        onSwitchTier: switchTier,
        steps: currentSteps,
        timers: currentTimers,
        safety: currentSafety,
      } = restoreDepsRef.current;

      try {
        let session = LocalRepository.getActiveCookSessionSync();
        if (!session) {
          session = await LocalRepository.getActiveCookSession();
        }

        if (
          session &&
          currentDish &&
          (!session.dishSnapshot ||
            session.dishSnapshot.title === currentDish.title ||
            session.dishSnapshot.generationId === currentDish.generationId ||
            session.dishSnapshot.id === currentDish.id)
        ) {
          const candidateRestored =
            session.activeTier && currentDish.tiers?.[session.activeTier]
              ? currentDish.tiers[session.activeTier]
              : null;
          const restoredTier =
            candidateRestored && (candidateRestored.steps?.length || 0) > 0
              ? candidateRestored
              : (currentTierData.steps?.length || 0) > 0
                ? currentTierData
                : resolveCookingSteps(currentTierData, currentDish).tier;
          const restoredSteps = restoredTier?.steps || [];

          if (
            session.activeTier &&
            session.activeTier !== currentTierData.id &&
            restoredTier &&
            (restoredTier.steps?.length || 0) > 0
          ) {
            setActiveTierData(restoredTier);
            switchTier?.(session.activeTier);
          }
          if (session.completedStepIds && session.completedStepIds.length > 0) {
            setDoneSteps(
              restoredSteps.map((_, i) => session.completedStepIds.includes(`step_${i + 1}`)),
            );
          }
          let restoredStepIdx = 0;
          if (session.currentStepId) {
            const stepNum = parseInt(session.currentStepId.replace(/\D/g, ""), 10);
            if (!isNaN(stepNum) && stepNum >= 1 && stepNum <= restoredSteps.length) {
              restoredStepIdx = stepNum - 1;
              setStepIndex(restoredStepIdx);
            }
          }
          if (session.timers && session.timers.length > 0) {
            const activeTimer = session.timers.find((t) => t.isRunning);
            if (activeTimer && activeTimer.startedAt) {
              const startTimeMs = new Date(activeTimer.startedAt).getTime();
              const elapsedSec = !isNaN(startTimeMs)
                ? Math.floor((Date.now() - startTimeMs) / 1000)
                : 0;
              const remainingSec = Math.max(0, activeTimer.remainingSeconds - elapsedSec);
              if (remainingSec > 0) {
                currentTimers.applyTimerSnapshot(
                  remainingSec,
                  true,
                  Date.now() + remainingSec * 1000,
                );
              } else {
                currentTimers.applyTimerSnapshot(0, false, null);
                currentTimers.handleTimerFinish(restoredStepIdx);
              }
            } else if (session.timers[0]) {
              currentTimers.applyTimerSnapshot(session.timers[0].remainingSeconds, false, null);
            }
          }
          if (session.interventions && session.interventions.length > 0) {
            currentSafety.setActiveSessionSosTriggers(
              session.interventions.map((inv) => inv.protocol),
            );
          }
          if (session.safetyGates && session.safetyGates.length > 0) {
            const verifs: Record<number, "thermometer" | "conservative"> = {};
            session.safetyGates.forEach((sg) => {
              const sNum = parseInt(sg.stepId.replace(/\D/g, ""), 10);
              if (!isNaN(sNum)) {
                verifs[sNum - 1] =
                  sg.verifiedVia === "thermometer" ? "thermometer" : "conservative";
              }
            });
            currentSafety.setSafetyVerifications(verifs);
          }
          return;
        }
      } finally {
        isRestoringSessionRef.current = false;
      }
    };

    void restoreSession();
  }, []);

  // Respond to external tier/language updates without clobbering active mid-cook SOS recovery steps
  useEffect(() => {
    if (switchingRef.current) {
      switchingRef.current = false;
      return;
    }
    if (hasActiveSosRef.current) {
      return;
    }
    const resolved = resolveCookingSteps(tier, dish);
    setActiveTierData(resolved.tier);
    const currentSteps = resolved.steps || [];
    setStepIndex((prev) => Math.min(prev, Math.max(0, currentSteps.length - 1)));
    setDoneSteps((prev) => {
      const newDone = currentSteps.map(() => false);
      for (let i = 0; i < Math.min(prev.length, newDone.length); i++) {
        newDone[i] = !!prev[i];
      }
      return newDone;
    });
  }, [tier, dish, lang]);

  const { setSafetyGateErrorInline, setSafetyGateShaking } = safety;

  // Reset scroll and safety warning shake when step changes
  useEffect(() => {
    setSensoryExpanded(false);
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "instant" });
    setSafetyGateErrorInline(false);
    setSafetyGateShaking(false);
  }, [stepIndex, setSafetyGateErrorInline, setSafetyGateShaking]);

  const totalSteps = steps.length || 1;
  const currentRawStep = steps[stepIndex] || steps[0];
  const rawStepObj =
    typeof currentRawStep === "object" && currentRawStep !== null
      ? (currentRawStep as unknown as Record<string, unknown>)
      : null;
  const step =
    typeof currentRawStep === "object" && currentRawStep !== null
      ? {
          ...currentRawStep,
          instruction:
            currentRawStep.instruction ||
            (typeof rawStepObj?.["text"] === "string" ? rawStepObj["text"] : "") ||
            (typeof rawStepObj?.["step"] === "string" ? rawStepObj["step"] : "") ||
            (typeof rawStepObj?.["desc"] === "string" ? rawStepObj["desc"] : "") ||
            (typeof rawStepObj?.["description"] === "string" ? rawStepObj["description"] : "") ||
            (dish?.title
              ? `Prepare and cook ${dish.title} using ${activeTierData.equipment?.[0] || "your pan"} over medium heat.`
              : "Prepare and cook ingredients according to recipe directions."),
        }
      : {
          stepNumber: stepIndex + 1,
          instruction:
            typeof (currentRawStep as unknown) === "string" &&
            (currentRawStep as unknown as string).trim()
              ? (currentRawStep as unknown as string)
              : dish?.title
                ? `Prepare and cook ${dish.title} using ${activeTierData.equipment?.[0] || "your pan"} over medium heat.`
                : "Prepare and cook ingredients according to recipe directions.",
        };

  const isLast = stepIndex === totalSteps - 1;
  const stepDone = Boolean(doneSteps[stepIndex]);
  const isTimerActive =
    timers.running ||
    (step?.timerSeconds != null && step.timerSeconds > 0 && timers.remaining !== step.timerSeconds);

  const {
    phaseKicker,
    body: cleanInstructionText,
    stepIngredients,
    stepTimers,
  } = parseStepInstruction(step?.instruction || "", activeTierData.ingredients);

  const currentStep = steps[stepIndex];
  const isSafetyGateBlocking = Boolean(
    currentStep?.safetyGate?.blocking && !safety.safetyVerifications[stepIndex],
  );

  const handlePrev = () => {
    if (stepIndex > 0) {
      void triggerLightHaptic();
      timers.dockCurrentTimerIfRunning(stepIndex);
      setTransitionDirection("prev");
      const nextIdx = stepIndex - 1;
      setStepIndex(nextIdx);
      void LocalRepository.getActiveCookSession().then((session) => {
        if (session) {
          void LocalRepository.appendCookEvent(session.id, {
            type: "STEP_ADVANCED",
            fromStepId: `step_${stepIndex + 1}`,
            toStepId: `step_${nextIdx + 1}`,
            at: new Date().toISOString(),
          });
        }
      });
    }
  };

  const handleNext = () => {
    if (isSafetyGateBlocking) {
      safety.triggerSafetyGateWarning(
        t.cooking.safetyGateAdvancePrompt ||
          "Food Safety Gate: Verify internal temperature or conservative visual check before advancing.",
      );
      return;
    }
    if (isLast) {
      void triggerMediumHaptic();
      void clearLiveCookNotification();
      try {
        if (typeof window !== "undefined" && window.sessionStorage) {
          window.sessionStorage.removeItem("moodbite_pre_sos_snapshot");
        }
      } catch {
        /* ignore storage quota errors */
      }
      void LocalRepository.getActiveCookSession().then((session) => {
        if (session) {
          void LocalRepository.appendCookEvents(session.id, [
            {
              type: "STEP_COMPLETED",
              stepId: `step_${stepIndex + 1}`,
              at: new Date().toISOString(),
            },
            {
              type: "STATE_TRANSITIONED",
              toState: "DEPLETION_REVIEW",
              reason: "All recipe steps completed, transitioning to pantry depletion review",
              at: new Date().toISOString(),
            },
          ]);
        }
      });
      const sessionDurationSeconds = Math.max(
        1,
        Math.round((Date.now() - sessionStartTimeRef.current) / 1000),
      );
      const computedRescueScore = Math.max(
        0,
        100 -
          safety.activeSessionSosTriggers.length * 15 -
          timers.timerOverruns * 5 -
          (tierTransition.tierDowngraded ? 10 : 0),
      );
      const metrics: ExecutionMetrics = {
        sosTriggers: safety.activeSessionSosTriggers,
        timerOverruns: timers.timerOverruns,
        tierDowngraded: tierTransition.tierDowngraded,
        rescueScore: computedRescueScore,
        sessionDurationSeconds,
        completedStepsCount: steps.length,
        totalStepsCount: steps.length,
      };
      recordCookingComplete(
        sessionIdRef.current,
        toCanonicalTier(activeTierData.id),
        (tierTransition.activeTransitionPlan?.estimatedTimeSavedMinutes || 0) * 60,
      );
      onComplete(metrics);
      return;
    }

    void triggerLightHaptic();
    timers.dockCurrentTimerIfRunning(stepIndex);
    setTransitionDirection("next");
    const nextIdx = stepIndex + 1;
    setStepIndex(nextIdx);
    void LocalRepository.getActiveCookSession().then((session) => {
      if (session) {
        const nowIso = new Date().toISOString();
        void LocalRepository.appendCookEvents(session.id, [
          {
            type: "STEP_COMPLETED",
            stepId: `step_${stepIndex + 1}`,
            at: nowIso,
          },
          {
            type: "STEP_ADVANCED",
            fromStepId: `step_${stepIndex + 1}`,
            toStepId: `step_${nextIdx + 1}`,
            at: nowIso,
          },
        ]);
      }
    });
  };

  const handleExitCooking = () => {
    timers.applyTimerSnapshot(timers.remaining, false, null);
    void clearLiveCookNotification();
    try {
      if (typeof window !== "undefined" && window.sessionStorage) {
        window.sessionStorage.removeItem("moodbite_pre_sos_snapshot");
      }
    } catch {
      /* ignore storage quota errors */
    }
    timers.persistSessionTimers(timers.remaining, false);
    onExit();
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) {
      touchStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target?.closest("input, textarea, select, [data-no-swipe], .overflow-x-auto")) {
      touchStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now() };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const touch = e.changedTouches[0];
    if (!touch) {
      touchStartRef.current = null;
      return;
    }
    const deltaX = touch.clientX - touchStartRef.current.x;
    const deltaY = touch.clientY - touchStartRef.current.y;
    const duration = Date.now() - touchStartRef.current.time;
    touchStartRef.current = null;

    if (duration < 450 && Math.abs(deltaX) > 70 && Math.abs(deltaX) > Math.abs(deltaY) * 2.0) {
      if (deltaX < 0 && !isLast) handleNext();
      else if (deltaX > 0 && stepIndex > 0) handlePrev();
    }
  };

  const voice = useCookingVoiceAndHardware({
    dish,
    activeTierData,
    steps,
    step,
    stepIndex,
    totalSteps,
    cleanInstructionText,
    remaining: timers.remaining,
    running: timers.running,
    remainingRef: timers.remainingRef,
    targetEndTimeRef: timers.targetEndTimeRef,
    applyTimerSnapshot: timers.applyTimerSnapshot,
    persistSessionTimers: timers.persistSessionTimers,
    onPrev: handlePrev,
    onNext: handleNext,
    onOpenSos: () => setSosDrawerOpen(true),
    onTriggerBurningSymptom: () => safety.handleTriggerSymptom("BURNING"),
    modalState: {
      pendingTierSwitch: tierTransition.pendingTierSwitch,
      isReconstructing: tierTransition.isReconstructing,
      setPendingTierSwitch: tierTransition.setPendingTierSwitch,
      sosDrawerOpen,
      setSosDrawerOpen,
      pantryOpen,
      setPantryOpen,
      voiceSettingsOpen,
      setVoiceSettingsOpen,
      tierSelectorOpen,
      setTierSelectorOpen,
      showExitConfirm,
      setShowExitConfirm,
    },
  });

  const dismissSensory = () => {
    setSensoryDismissed(true);
    if (typeof window !== "undefined" && window.localStorage) {
      try {
        window.localStorage.setItem("moodbite_sensory_hidden", "true");
        window.dispatchEvent(new Event("storage"));
        window.dispatchEvent(new CustomEvent("moodbite_sensory_change"));
      } catch {
        /* ignore quota errors */
      }
    }
    toast.info(
      t.cooking.sensoryHiddenToast ||
        "Sensory cues hidden. You can turn them back on anytime in App Settings or Kitchen Voice Settings.",
    );
  };

  const restoreSensory = () => {
    setSensoryDismissed(false);
    if (typeof window !== "undefined" && window.localStorage) {
      try {
        window.localStorage.removeItem("moodbite_sensory_hidden");
        window.dispatchEvent(new Event("storage"));
        window.dispatchEvent(new CustomEvent("moodbite_sensory_change"));
      } catch {
        /* ignore quota errors */
      }
    }
  };

  return (
    <div className="flex h-full flex-col bg-background relative">
      <CookingTopBar
        liveRef={liveRef}
        step={step}
        stepIndex={stepIndex}
        totalSteps={totalSteps}
        activeTierData={activeTierData}
        isMuted={voice.isMuted}
        onToggleMute={voice.toggleMute}
        onOpenVoiceSettings={() => setVoiceSettingsOpen(true)}
        handsFreeEnabled={voice.handsFreeEnabled}
        onToggleHandsFree={voice.toggleHandsFree}
        isSpeaking={voice.isSpeaking}
        isEchoDebouncing={voice.isEchoDebouncing}
        transcript={voice.transcript}
        lastCommand={voice.lastCommand}
        onOpenExitConfirm={() => setShowExitConfirm(true)}
        onOpenTierSelector={() => setTierSelectorOpen(true)}
        onOpenPantry={() => setPantryOpen(true)}
        onOpenSos={() => setSosDrawerOpen(true)}
        remaining={timers.remaining}
        running={timers.running}
        isTimerActive={isTimerActive}
        onTogglePrimaryTimer={() => timers.togglePrimaryTimer()}
        onAddOneMinute={timers.addOneMinuteToPrimaryTimer}
        backgroundTimers={timers.backgroundTimers}
        onJumpToBackgroundStep={(targetIdx) => {
          void triggerLightHaptic();
          timers.dockCurrentTimerIfRunning(stepIndex);
          setTransitionDirection(targetIdx < stepIndex ? "prev" : "next");
          setStepIndex(targetIdx);
        }}
        onToggleBackgroundTimer={timers.toggleBackgroundTimer}
        onDismissBackgroundTimer={timers.dismissBackgroundTimer}
      />

      <div className="flex-1 min-h-0 flex flex-row overflow-hidden">
        <div
          ref={scrollContainerRef}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-4 pb-28"
        >
          <div className="flex flex-col min-h-full py-2">
            {tierTransition.activeTransitionPlan && (
              <div className="editorial-card mx-auto mb-4 w-full max-w-sm md:max-w-lg rounded-2xl border-amber-500/30 p-4 animate-in fade-in flex-shrink-0">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="font-bold text-amber-900 dark:text-amber-200 flex items-center gap-1.5 text-xs uppercase tracking-wider">
                    <Zap size={13} className="shrink-0 text-amber-600 dark:text-amber-400" />
                    <span>
                      {t.cooking.liveStepDeltaActive.replace(
                        "{reason}",
                        tierTransition.activeTransitionPlan.reason,
                      )}
                    </span>
                  </span>
                  {tierTransition.activeTransitionPlan.estimatedTimeSavedMinutes ? (
                    <span className="text-[10px] font-bold bg-amber-500/15 text-amber-900 dark:text-amber-200 px-2 py-0.5 rounded-full">
                      {t.cooking.savedApproxMin.replace(
                        "{mins}",
                        String(tierTransition.activeTransitionPlan.estimatedTimeSavedMinutes),
                      )}
                    </span>
                  ) : null}
                </div>
                <p className="text-xs text-foreground/90 font-medium leading-relaxed mb-2">
                  {tierTransition.activeTransitionPlan.stoveActionAdvice}
                </p>
                {tierTransition.activeTransitionPlan.preservedElements.length > 0 && (
                  <div className="pt-2 border-t border-border/50 flex items-center gap-1 text-[11px] text-muted-foreground">
                    <span className="font-bold text-foreground">{t.cooking.preservedLabel}</span>
                    <span className="truncate">
                      {tierTransition.activeTransitionPlan.preservedElements.join(" • ")}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div
              key={stepIndex}
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
              style={{ touchAction: "pan-y" }}
              className={`py-2 flex flex-col items-center w-full ${
                transitionDirection === "next" ? "step-transition-next" : "step-transition-prev"
              }`}
            >
              <CookingStepCard
                step={step}
                stepIndex={stepIndex}
                totalSteps={totalSteps}
                activeTierData={activeTierData}
                dish={dish}
                phaseKicker={phaseKicker}
                cleanInstructionText={cleanInstructionText}
                stepIngredients={stepIngredients}
                stepTimers={stepTimers}
                preSosSnapshot={safety.preSosSnapshot}
                onUndoRescue={safety.handleUndoRescue}
                remaining={timers.remaining}
                running={timers.running}
                onInlineTimerClick={(secs) => timers.startTimerDuration(secs, true)}
                onTogglePrimaryTimer={() => timers.togglePrimaryTimer()}
                onAddOneMinute={timers.addOneMinuteToPrimaryTimer}
                onResetTimer={() => timers.resetPrimaryTimer(step?.timerSeconds)}
                checkedWaitingTasks={safety.checkedWaitingTasks}
                onToggleWaitingTask={safety.toggleWaitingTask}
                sensoryDismissed={sensoryDismissed}
                sensoryExpanded={sensoryExpanded}
                onToggleSensoryExpanded={() => setSensoryExpanded((p) => !p)}
                onDismissSensory={dismissSensory}
                onRestoreSensory={restoreSensory}
                onOpenSosDrawer={() => setSosDrawerOpen(true)}
                safetyVerification={safety.safetyVerifications[stepIndex]}
                safetyGateShaking={safety.safetyGateShaking}
                safetyGateErrorInline={safety.safetyGateErrorInline}
                onVerifySafetyGate={(via) =>
                  safety.verifySafetyGate(stepIndex, via, step.safetyGate?.ruleTitle)
                }
              />
            </div>
          </div>
        </div>

        <aside
          data-testid="cooking-counter-ingredients-rail"
          aria-label={t.cooking.pantryRefTitle}
          className="hidden lg:flex lg:w-72 xl:w-80 shrink-0 flex-col border-l border-border/60 bg-card/40 p-4 pb-28 overflow-y-auto"
        >
          <div className="pb-3 mb-3 border-b border-border/60">
            <h3 className="font-display text-sm font-bold text-foreground">
              {t.cooking.pantryRefTitle}
            </h3>
            <p className="text-[11px] text-muted-foreground">{t.cooking.pantryRefSubtitle}</p>
          </div>
          <ul className="space-y-2 text-xs">
            {(activeTierData.ingredients || []).map((rawIng, idx) => {
              const ing =
                typeof rawIng === "object" && rawIng !== null
                  ? rawIng
                  : { name: String(rawIng), amount: "To taste" };
              const ingName = ing.name || "Ingredient";
              const isToTaste =
                !ing.amount ||
                ing.amount.toLowerCase() === "to taste" ||
                /по вкусу|nach geschmack/i.test(ing.amount);
              const lowerName = ingName.toLowerCase();
              const isHighlighted = stepIngredients.some((si) => {
                const lowerSi = si.toLowerCase();
                return (
                  lowerName === lowerSi ||
                  lowerName.includes(lowerSi) ||
                  lowerSi.includes(lowerName)
                );
              });
              return (
                <li
                  key={ing.name || idx}
                  className={`flex justify-between items-center gap-2 rounded-xl border px-2.5 py-2 transition-colors ${
                    isHighlighted
                      ? "bg-primary/10 border-primary/35 ring-1 ring-primary/20"
                      : "border-border/50 bg-background/60"
                  }`}
                >
                  <span className="font-medium text-foreground truncate">{ti(ingName)}</span>
                  {isToTaste ? (
                    <span className="text-[11px] text-muted-foreground italic px-2 py-0.5 bg-secondary/60 rounded-full font-medium shrink-0">
                      {t.common.toTaste}
                    </span>
                  ) : (
                    <InteractiveMeasurement
                      text={ing.amount}
                      className="font-semibold text-[11px] text-primary bg-primary/10 px-2 py-0.5 rounded-full shrink-0"
                    />
                  )}
                </li>
              );
            })}
          </ul>
        </aside>
      </div>

      <CookingHandsFreeBar
        stepIndex={stepIndex}
        isLast={isLast}
        stepDone={stepDone}
        isSafetyGateBlocking={isSafetyGateBlocking}
        isSpeaking={voice.isSpeaking}
        voiceSupported={voice.voiceSupported}
        isPushToTalkActive={voice.isPushToTalkActive}
        noiseNotice={voice.noiseNotice}
        onPrev={handlePrev}
        onNext={handleNext}
        onRepeatSpeech={voice.speakCurrentStep}
        onStartPushToTalk={voice.startPushToTalk}
        onStopPushToTalk={voice.stopPushToTalk}
      />

      <TierSwitchSheet
        tierSelectorOpen={tierSelectorOpen}
        onCloseTierSelector={() => setTierSelectorOpen(false)}
        activeTierId={activeTierData.id}
        pendingTierSwitch={tierTransition.pendingTierSwitch}
        onSelectPendingTier={tierTransition.setPendingTierSwitch}
        isReconstructing={tierTransition.isReconstructing}
        onConfirmReconstruction={tierTransition.handleConfirmTierReconstruction}
        stepIndex={stepIndex}
        totalSteps={totalSteps}
      />

      <CookingPantryDrawer
        open={pantryOpen}
        ingredients={activeTierData.ingredients}
        onClose={() => setPantryOpen(false)}
      />

      <SosRecoveryDrawer
        open={sosDrawerOpen}
        activeTierData={activeTierData}
        dish={dish}
        stepIndex={stepIndex}
        onClose={() => setSosDrawerOpen(false)}
        onApplyProtocol={safety.handleApplySOSProtocol}
      />

      <CookingExitConfirmModal
        open={showExitConfirm}
        onCancel={() => setShowExitConfirm(false)}
        onConfirmExit={() => {
          setShowExitConfirm(false);
          handleExitCooking();
        }}
      />

      <VoiceSettingsDialog
        isOpen={voiceSettingsOpen}
        onClose={() => setVoiceSettingsOpen(false)}
        onSettingsChange={(newSettings) => voice.setActiveSpeechEngine(newSettings.engine)}
        onUnhideSensory={() => setSensoryDismissed(false)}
      />
    </div>
  );
}
