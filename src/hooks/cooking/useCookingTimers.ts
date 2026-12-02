import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { CookingStep, DishConcept, TierData, TierId } from "@/lib/moodbite/types";
import type { CookSession } from "@/lib/moodbite/cookSessionEngine";
import { playTimerAlarmChime } from "@/lib/moodbite/kitchenAudio";
import { LocalRepository } from "@/services/localRepository";
import { triggerLightHaptic, triggerTimerAlarmHaptics } from "@/lib/native/haptics";
import { calculateWallClockRemaining, formatTime } from "@/components/moodbite/cookingModeHelpers";
import { getTranslations } from "@/lib/i18n";

export interface BackgroundTimer {
  id: string;
  stepIndex: number;
  label: string;
  durationSeconds: number;
  remainingSeconds: number;
  targetEndTimeMs: number | null;
  isRunning: boolean;
}

export interface UseCookingTimersOptions {
  dish?: DishConcept | null | undefined;
  activeTierData: TierData;
  steps: CookingStep[];
  stepIndex: number;
  doneSteps: boolean[];
  activeSessionSosTriggers?: string[];
  onSwitchTier?: ((targetId: TierId) => void) | undefined;
  isRestoringSessionRef: React.MutableRefObject<boolean>;
}

/**
 * Manages primary step countdown timers, background docked timers across steps,
 * wall-clock reconciliation on visibility/focus changes, and CookSession persistence.
 */
export function useCookingTimers({
  dish,
  activeTierData,
  steps,
  stepIndex,
  doneSteps,
  isRestoringSessionRef,
}: UseCookingTimersOptions) {
  const [remaining, setRemaining] = useState(steps[0]?.timerSeconds ?? 0);
  const [running, setRunning] = useState(false);
  const [timerOverruns, setTimerOverruns] = useState<number>(0);
  const [backgroundTimers, setBackgroundTimers] = useState<BackgroundTimer[]>([]);

  const backgroundTimersRef = useRef(backgroundTimers);
  backgroundTimersRef.current = backgroundTimers;
  const overrunsSetRef = useRef<Set<number>>(new Set());
  const remainingRef = useRef(remaining);
  remainingRef.current = remaining;
  const runningRef = useRef(running);
  runningRef.current = running;
  const targetEndTimeRef = useRef<number | null>(null);

  const applyTimerSnapshot = useCallback(
    (seconds: number, shouldRun: boolean, explicitTargetEndMs: number | null = null) => {
      setRemaining(seconds);
      if (shouldRun && seconds > 0) {
        targetEndTimeRef.current = explicitTargetEndMs ?? Date.now() + seconds * 1000;
        setRunning(true);
      } else {
        targetEndTimeRef.current = explicitTargetEndMs;
        setRunning(false);
      }
    },
    [],
  );

  const persistSessionTimers = useCallback(
    (currentRemaining: number, isRunning: boolean, stepIdx?: number) => {
      if (!dish) return;
      const sIdx = typeof stepIdx === "number" ? stepIdx : stepIndex;

      void LocalRepository.getActiveCookSession().then((session) => {
        if (session) {
          const stepObj = steps[sIdx];
          const timerDuration = stepObj?.timerSeconds || currentRemaining;
          const primaryTimers =
            timerDuration > 0 || currentRemaining > 0
              ? [
                  {
                    id: `timer_step_${sIdx + 1}`,
                    label: `Step ${sIdx + 1} timer`,
                    durationSeconds: timerDuration,
                    remainingSeconds: currentRemaining,
                    isRunning,
                    ...(isRunning && targetEndTimeRef.current
                      ? {
                          startedAt: new Date(
                            targetEndTimeRef.current - currentRemaining * 1000,
                          ).toISOString(),
                        }
                      : {}),
                  },
                ]
              : [];
          const secondaryTimers = backgroundTimersRef.current
            .filter(
              (bt) => bt.stepIndex !== sIdx && (bt.durationSeconds > 0 || bt.remainingSeconds > 0),
            )
            .map((bt) => {
              const liveRemaining =
                bt.isRunning && bt.targetEndTimeMs
                  ? calculateWallClockRemaining(bt.targetEndTimeMs, Date.now())
                  : bt.remainingSeconds;
              return {
                id: bt.id,
                label: bt.label,
                durationSeconds: bt.durationSeconds,
                remainingSeconds: liveRemaining,
                isRunning: bt.isRunning && liveRemaining > 0,
                ...(bt.isRunning && bt.targetEndTimeMs
                  ? {
                      startedAt: new Date(
                        bt.targetEndTimeMs - bt.remainingSeconds * 1000,
                      ).toISOString(),
                    }
                  : {}),
              };
            });
          const timerList = [...primaryTimers, ...secondaryTimers];
          const anyRunning = isRunning || secondaryTimers.some((t) => t.isRunning);
          const updated: CookSession = {
            ...session,
            currentState: anyRunning ? "COOKING" : "PAUSED",
            currentStepId: `step_${sIdx + 1}`,
            completedStepIds: steps
              .map((_, i) => (doneSteps[i] ? `step_${i + 1}` : null))
              .filter((id): id is string => Boolean(id)),
            timers: timerList,
            lastKnownStateAt: new Date().toISOString(),
          };
          void LocalRepository.saveCookSession(updated);
        }
      });
    },
    [dish, stepIndex, steps, doneSteps],
  );

  const handleTimerFinish = useCallback(
    (targetStepIdx?: number, isBackgroundTimer?: boolean) => {
      const sIdx = typeof targetStepIdx === "number" ? targetStepIdx : stepIndex;
      if (!isBackgroundTimer) {
        setRunning(false);
        runningRef.current = false;
        targetEndTimeRef.current = null;
        setRemaining(0);
        remainingRef.current = 0;
      }
      if (!overrunsSetRef.current.has(sIdx)) {
        overrunsSetRef.current.add(sIdx);
        setTimerOverruns((prev) => prev + 1);
      }
      if (!isBackgroundTimer) {
        persistSessionTimers(0, false, sIdx);
      } else {
        const currentRem =
          runningRef.current && targetEndTimeRef.current
            ? calculateWallClockRemaining(targetEndTimeRef.current, Date.now())
            : remainingRef.current;
        persistSessionTimers(currentRem, runningRef.current);
      }
      void triggerTimerAlarmHaptics();
      playTimerAlarmChime();
      const t = getTranslations();
      toast.error(t.cooking.stepTimerFinishedTitle.replace("{step}", String(sIdx + 1)), {
        description: t.cooking.stepTimerFinishedDesc,
        duration: 6000,
      });
    },
    [stepIndex, persistSessionTimers],
  );

  const dockCurrentTimerIfRunning = useCallback(
    (leavingStepIdx: number) => {
      if (!running || remainingRef.current <= 0) return;
      const now = Date.now();
      const targetMs = targetEndTimeRef.current || now + remainingRef.current * 1000;
      const remSec = Math.max(1, Math.ceil((targetMs - now) / 1000));
      const leavingStep = steps[leavingStepIdx];
      setBackgroundTimers((prev) => {
        const filtered = prev.filter((bt) => bt.stepIndex !== leavingStepIdx);
        return [
          ...filtered,
          {
            id: `timer_step_${leavingStepIdx + 1}`,
            stepIndex: leavingStepIdx,
            label: `Step ${leavingStepIdx + 1}`,
            durationSeconds: leavingStep?.timerSeconds || remSec,
            remainingSeconds: remSec,
            targetEndTimeMs: targetMs,
            isRunning: true,
          },
        ];
      });
    },
    [running, steps],
  );

  const startTimerDuration = useCallback(
    (secs: number, showToast = false) => {
      void triggerLightHaptic();
      targetEndTimeRef.current = Date.now() + secs * 1000;
      setRemaining(secs);
      setRunning(true);
      persistSessionTimers(secs, true);
      if (showToast) {
        const t = getTranslations();
        toast.success(t.cooking.timerSetToastTitle.replace("{time}", formatTime(secs)), {
          description: t.cooking.timerSetToastDesc,
        });
      }
    },
    [persistSessionTimers],
  );

  const togglePrimaryTimer = useCallback(
    (fallbackSeconds = 0) => {
      void triggerLightHaptic();
      if (!running) {
        const dur = remaining > 0 ? remaining : fallbackSeconds;
        if (dur > 0) {
          targetEndTimeRef.current = Date.now() + dur * 1000;
          setRemaining(dur);
          setRunning(true);
          persistSessionTimers(dur, true);
        }
      } else {
        targetEndTimeRef.current = null;
        setRunning(false);
        persistSessionTimers(remaining, false);
      }
    },
    [running, remaining, persistSessionTimers],
  );

  const addOneMinuteToPrimaryTimer = useCallback(() => {
    void triggerLightHaptic();
    const newTarget =
      running && targetEndTimeRef.current && targetEndTimeRef.current > Date.now()
        ? targetEndTimeRef.current + 60000
        : Date.now() + (remaining + 60) * 1000;
    const nextSec = Math.max(0, Math.ceil((newTarget - Date.now()) / 1000));
    setRemaining(nextSec);
    targetEndTimeRef.current = newTarget;
    if (running || remaining === 0) {
      setRunning(true);
      persistSessionTimers(nextSec, true);
    } else {
      persistSessionTimers(nextSec, false);
    }
  }, [running, remaining, persistSessionTimers]);

  const resetPrimaryTimer = useCallback(
    (stepTimerSeconds?: number | null) => {
      void triggerLightHaptic();
      targetEndTimeRef.current = null;
      const resetSec = stepTimerSeconds ?? 0;
      setRemaining(resetSec);
      setRunning(false);
      persistSessionTimers(resetSec, false);
    },
    [persistSessionTimers],
  );

  const toggleBackgroundTimer = useCallback((id: string) => {
    void triggerLightHaptic();
    setBackgroundTimers((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item;
        if (item.isRunning) {
          return { ...item, isRunning: false, targetEndTimeMs: null };
        }
        return {
          ...item,
          isRunning: true,
          targetEndTimeMs: Date.now() + item.remainingSeconds * 1000,
        };
      }),
    );
  }, []);

  const dismissBackgroundTimer = useCallback((id: string) => {
    void triggerLightHaptic();
    setBackgroundTimers((prev) => prev.filter((item) => item.id !== id));
  }, []);

  // Persist active cook state whenever session fields change
  const hasDish = Boolean(dish);

  useEffect(() => {
    if (!hasDish) return;
    const currentRemaining =
      running && targetEndTimeRef.current
        ? calculateWallClockRemaining(targetEndTimeRef.current, Date.now())
        : remainingRef.current;
    persistSessionTimers(currentRemaining, running);
  }, [hasDish, running, persistSessionTimers]);

  // Dock/restore step timer when navigating between steps
  useEffect(() => {
    if (isRestoringSessionRef.current) return;
    const currentSteps = activeTierData.steps || [];
    const existingDocked = backgroundTimersRef.current.find((bt) => bt.stepIndex === stepIndex);
    if (existingDocked) {
      const now = Date.now();
      const nextRem =
        existingDocked.isRunning && existingDocked.targetEndTimeMs
          ? Math.max(0, Math.ceil((existingDocked.targetEndTimeMs - now) / 1000))
          : existingDocked.remainingSeconds;
      setRemaining(nextRem);
      targetEndTimeRef.current =
        existingDocked.isRunning && nextRem > 0 ? existingDocked.targetEndTimeMs : null;
      setRunning(existingDocked.isRunning && nextRem > 0);
      setBackgroundTimers((prev) => prev.filter((bt) => bt.stepIndex !== stepIndex));
    } else {
      setRemaining(currentSteps[stepIndex]?.timerSeconds ?? 0);
      targetEndTimeRef.current = null;
      setRunning(false);
    }
  }, [stepIndex, activeTierData, isRestoringSessionRef]);

  const hasRunningBg = backgroundTimers.some((bt) => bt.isRunning);

  const reconcileBackgroundTimers = useCallback(() => {
    const currentBg = backgroundTimersRef.current;
    if (!currentBg.some((bt) => bt.isRunning)) return;
    const now = Date.now();
    const finishedIndices: number[] = [];
    let changed = false;
    const nextBg = currentBg.map((bt) => {
      if (!bt.isRunning || !bt.targetEndTimeMs) return bt;
      changed = true;
      if (now >= bt.targetEndTimeMs) {
        finishedIndices.push(bt.stepIndex);
        return {
          ...bt,
          remainingSeconds: 0,
          targetEndTimeMs: null,
          isRunning: false,
        };
      }
      return {
        ...bt,
        remainingSeconds: Math.max(0, Math.ceil((bt.targetEndTimeMs - now) / 1000)),
      };
    });
    if (changed) {
      backgroundTimersRef.current = nextBg;
      setBackgroundTimers(nextBg);
    }
    for (const finishedIdx of finishedIndices) {
      handleTimerFinish(finishedIdx, true);
    }
  }, [handleTimerFinish]);

  // Reconcile concurrent background docked timers every second without recreating interval per tick
  useEffect(() => {
    if (!hasRunningBg) return;
    const interval = setInterval(reconcileBackgroundTimers, 1000);
    return () => clearInterval(interval);
  }, [hasRunningBg, reconcileBackgroundTimers]);

  // Reconcile active primary step timer every second when running
  useEffect(() => {
    if (!running) return;

    if (!targetEndTimeRef.current) {
      targetEndTimeRef.current = Date.now() + remainingRef.current * 1000;
    }

    const reconcilePrimary = () => {
      if (!targetEndTimeRef.current) return;
      const now = Date.now();
      if (now >= targetEndTimeRef.current) {
        handleTimerFinish();
      } else {
        const nextRemaining = Math.max(0, Math.ceil((targetEndTimeRef.current - now) / 1000));
        setRemaining(nextRemaining);
      }
    };

    reconcilePrimary();
    const interval = setInterval(reconcilePrimary, 1000);
    return () => clearInterval(interval);
  }, [running, handleTimerFinish]);

  // Reconcile both primary and docked background timers on visibility/focus resume
  useEffect(() => {
    if (!running && !hasRunningBg) return;

    const onFocus = () => {
      if (running && targetEndTimeRef.current) {
        const now = Date.now();
        if (now >= targetEndTimeRef.current) {
          handleTimerFinish();
        } else {
          setRemaining(Math.max(0, Math.ceil((targetEndTimeRef.current - now) / 1000)));
        }
      }
      if (hasRunningBg) {
        reconcileBackgroundTimers();
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        onFocus();
      } else if (document.visibilityState === "hidden") {
        const currentRem =
          running && targetEndTimeRef.current
            ? calculateWallClockRemaining(targetEndTimeRef.current, Date.now())
            : remainingRef.current;
        persistSessionTimers(currentRem, running);
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", onFocus);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", onFocus);
    };
  }, [running, hasRunningBg, handleTimerFinish, persistSessionTimers, reconcileBackgroundTimers]);

  return {
    remaining,
    running,
    timerOverruns,
    backgroundTimers,
    remainingRef,
    targetEndTimeRef,
    applyTimerSnapshot,
    persistSessionTimers,
    handleTimerFinish,
    dockCurrentTimerIfRunning,
    startTimerDuration,
    togglePrimaryTimer,
    addOneMinuteToPrimaryTimer,
    resetPrimaryTimer,
    toggleBackgroundTimer,
    dismissBackgroundTimer,
  };
}
