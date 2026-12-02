import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type {
  CanonicalTier,
  CookProblem,
  CookingStep,
  DishConcept,
  TierData,
  TierId,
  TierTransitionPlan,
  TransitionReason,
} from "@/lib/moodbite/types";
import {
  applyTransitionPlan,
  calculateTierTransition,
  fromCanonicalTier,
  initCookState,
  toCanonicalTier,
  updateCookState,
} from "@/lib/moodbite/adaptiveEngine";
import { transformTierGraph } from "@/lib/moodbite/postRecoveryEngine";
import { recordTierTransitionEvent } from "@/lib/moodbite/telemetry";
import { LocalRepository } from "@/services/localRepository";
import { reconstructRemainingStepsWithAI } from "@/services/recipeService";
import { triggerMediumHaptic } from "@/lib/native/haptics";
import { getTranslations } from "@/lib/i18n";

const THERMAL_STEP_REGEX =
  /\b(?:cook|sear|saute|saut[eé]|brown|roast|bake|simmer|boil|fry|grill|reheat|poach|steam|internal|temp|thermometer)\b|обжар|варит|тушит|запек|довед|температур|brat|gar|koch|back|dünst|kern/i;

const PLATING_STEP_REGEX =
  /\b(?:plate|serve|garnish|transfer to bowl)\b|подавайте|сервир|украс|anrichten|servier|garnier/i;

/**
 * Re-attaches uncompleted biological safety gates from `uncompletedOriginalSteps`
 * onto reconstructed thermal steps without re-injecting already completed gates.
 */
export function reconcileReconstructedSafetyGates(
  uncompletedOriginalSteps: CookingStep[],
  reconstructedSteps: CookingStep[],
): CookingStep[] {
  const seenKeys = new Set<string>();
  const pendingGates = uncompletedOriginalSteps
    .map((s) => s.safetyGate)
    .filter((gate): gate is NonNullable<CookingStep["safetyGate"]> => {
      if (!gate) return false;
      const key = `${gate.hazard}|${gate.ruleTitle}`;
      if (seenKeys.has(key)) return false;
      seenKeys.add(key);
      return true;
    });

  const existingKeys = new Set(
    reconstructedSteps
      .map((s) => s.safetyGate)
      .filter((g): g is NonNullable<CookingStep["safetyGate"]> => Boolean(g))
      .map((g) => `${g.hazard}|${g.ruleTitle}`),
  );

  const missingGates = pendingGates.filter((g) => !existingKeys.has(`${g.hazard}|${g.ruleTitle}`));
  const result = reconstructedSteps.map((s) => ({ ...s }));
  if (missingGates.length === 0 || result.length === 0) return result;

  const scoreCandidate = (step: CookingStep): number => {
    if (step.safetyGate) return -1000;
    let score = 0;
    if (step.phase === "main") score += 40;
    if (step.phase === "base") score += 15;
    if ((step.timerSeconds ?? 0) > 0) score += 25;
    if (THERMAL_STEP_REGEX.test(step.instruction || "")) score += 30;
    if (step.phase === "finish" || PLATING_STEP_REGEX.test(step.instruction || "")) score -= 50;
    return score;
  };

  for (const gate of missingGates) {
    let bestIdx = -1;
    let bestScore = -1000;
    for (let i = 0; i < result.length; i++) {
      const score = scoreCandidate(result[i]!);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    if (bestIdx !== -1) {
      result[bestIdx]!.safetyGate = gate;
    } else if (result[0]) {
      result[0].safetyGate = gate;
    }
  }

  return result;
}

export interface UseCookingTierTransitionOptions {
  dish?: DishConcept | null | undefined;
  activeTierData: TierData;
  setActiveTierData: React.Dispatch<React.SetStateAction<TierData>>;
  steps: CookingStep[];
  stepIndex: number;
  setStepIndex: React.Dispatch<React.SetStateAction<number>>;
  setDoneSteps: React.Dispatch<React.SetStateAction<boolean[]>>;
  setTransitionDirection: React.Dispatch<React.SetStateAction<"next" | "prev">>;
  switchingRef: React.MutableRefObject<boolean>;
  sessionIdRef: React.MutableRefObject<string>;
  applyTimerSnapshot: (
    seconds: number,
    shouldRun: boolean,
    explicitTargetEndMs?: number | null,
  ) => void;
  onSwitchTier?: ((targetId: TierId, updatedTier?: TierData) => void) | undefined;
}

/**
 * Manages live effort-tier switching during cooking: deterministic graph transformation,
 * adaptive step-delta transition plans, and AI remaining-step reconstruction.
 */
export function useCookingTierTransition({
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
  applyTimerSnapshot,
  onSwitchTier,
}: UseCookingTierTransitionOptions) {
  const [tierDowngraded, setTierDowngraded] = useState<boolean>(false);
  const [activeTransitionPlan, setActiveTransitionPlan] = useState<TierTransitionPlan | null>(null);
  const [pendingTierSwitch, setPendingTierSwitch] = useState<TierId | null>(null);
  const [isReconstructing, setIsReconstructing] = useState<boolean>(false);

  const currentDishIdentity = dish?.generationId || dish?.id || dish?.title || "";
  const isMountedRef = useRef(true);
  const reconstructionSeqRef = useRef(0);
  const dishIdentityRef = useRef(currentDishIdentity);

  useEffect(() => {
    if (dishIdentityRef.current !== currentDishIdentity) {
      dishIdentityRef.current = currentDishIdentity;
      reconstructionSeqRef.current += 1;
      setPendingTierSwitch(null);
      setIsReconstructing(false);
    }
  }, [currentDishIdentity]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      reconstructionSeqRef.current += 1;
    };
  }, []);

  const handlePerformAdaptiveTransition = useCallback(
    (targetTier: CanonicalTier, reason: TransitionReason, problem?: CookProblem) => {
      if (!dish) return;
      const currentCanonical = toCanonicalTier(activeTierData.id);
      const completedInstructions = steps.slice(0, stepIndex).map((s) => s.instruction);

      const cookState = initCookState(
        dish,
        currentCanonical,
        (activeTierData.ingredients || []).map((i) => i.name),
        problem,
      );
      const updatedState = updateCookState(cookState, {
        completedSteps: completedInstructions,
        detectedProblem: problem,
      });

      const plan = calculateTierTransition(updatedState, targetTier, reason, dish);
      const { updatedTier, nextStepIndex } = applyTransitionPlan(activeTierData, plan, stepIndex);

      switchingRef.current = true;
      setActiveTierData(updatedTier);
      setTransitionDirection(nextStepIndex >= stepIndex ? "next" : "prev");
      setStepIndex(nextStepIndex);
      setActiveTransitionPlan(plan);
      setTierDowngraded(true);

      const newDone = updatedTier.steps.map((_, i) => i < nextStepIndex);
      setDoneSteps(newDone);
      applyTimerSnapshot(updatedTier.steps[nextStepIndex]?.timerSeconds ?? 0, false, null);

      recordTierTransitionEvent(
        {
          dishId: dish.id || dish.title,
          fromTier: currentCanonical,
          toTier: targetTier,
          reason,
          timeSavedSeconds: (plan.estimatedTimeSavedMinutes || 0) * 60,
          escalatedFromSos: Boolean(problem),
        },
        sessionIdRef.current,
      );

      if (onSwitchTier) {
        onSwitchTier(fromCanonicalTier(targetTier));
      }
    },
    [
      dish,
      activeTierData,
      steps,
      stepIndex,
      switchingRef,
      setActiveTierData,
      setTransitionDirection,
      setStepIndex,
      setDoneSteps,
      applyTimerSnapshot,
      sessionIdRef,
      onSwitchTier,
    ],
  );

  const switchTierDirectly = useCallback(
    (targetTierId: TierId) => {
      if (targetTierId === activeTierData.id) return;
      if (!dish || !dish.tiers) {
        if (onSwitchTier) onSwitchTier(targetTierId);
        return;
      }

      const { transformedTier, tradeOffs } = transformTierGraph(
        activeTierData,
        targetTierId,
        dish.tiers,
      );

      const newSteps = transformedTier.steps || [];
      const clampedIndex = Math.min(stepIndex, Math.max(0, newSteps.length - 1));

      switchingRef.current = true;
      setActiveTierData(transformedTier);
      setStepIndex(clampedIndex);
      setDoneSteps(newSteps.map((_, i) => i < clampedIndex));
      applyTimerSnapshot(newSteps[clampedIndex]?.timerSeconds ?? 0, false, null);
      setTierDowngraded(
        targetTierId === "lazy" || (targetTierId === "basic" && activeTierData.id === "chef"),
      );

      void LocalRepository.getActiveCookSession().then((session) => {
        if (session) {
          void LocalRepository.appendCookEvent(session.id, {
            type: "TIER_CHANGED",
            from: activeTierData.id,
            to: targetTierId,
            reason: "direct_tier_toggle",
            at: new Date().toISOString(),
          });
        }
      });

      const t = getTranslations();
      toast.success(
        t.cooking.switchedTierToastTitle.replace("{tier}", targetTierId.toUpperCase()),
        {
          description:
            tradeOffs.safetyGatesRetained > 0
              ? t.cooking.retainedSafetyGatesDesc.replace(
                  "{count}",
                  String(tradeOffs.safetyGatesRetained),
                )
              : t.cooking.cookingGraphUpdatedDesc.replace("{mins}", String(tradeOffs.minutesSaved)),
        },
      );

      if (onSwitchTier) {
        onSwitchTier(targetTierId);
      }
    },
    [
      activeTierData,
      dish,
      stepIndex,
      switchingRef,
      setActiveTierData,
      setStepIndex,
      setDoneSteps,
      applyTimerSnapshot,
      onSwitchTier,
    ],
  );

  const handleConfirmTierReconstruction = useCallback(
    async (targetTierId: TierId) => {
      if (!dish || isReconstructing) return;
      const reqSeq = ++reconstructionSeqRef.current;
      const reqDishIdentity = dishIdentityRef.current;
      setIsReconstructing(true);
      void triggerMediumHaptic();

      try {
        const t = getTranslations();
        const currentSteps = activeTierData.steps || [];
        const safeIdx = Math.max(0, Math.min(stepIndex, currentSteps.length - 1));
        const completedSteps = currentSteps.slice(0, safeIdx);
        const currentStep = currentSteps[safeIdx] || {
          stepNumber: safeIdx + 1,
          instruction: t.cooking.fallbackCookStepInstruction,
          timerSeconds: 0,
        };
        const remainingSteps = currentSteps.slice(safeIdx + 1);

        const result = await reconstructRemainingStepsWithAI({
          dish,
          activeTier: activeTierData,
          targetTier: targetTierId,
          currentStepIndex: safeIdx,
          completedSteps,
          currentStep,
          remainingSteps,
        });

        if (
          !isMountedRef.current ||
          reqSeq !== reconstructionSeqRef.current ||
          dishIdentityRef.current !== reqDishIdentity
        ) {
          return;
        }

        const rawNewSteps =
          result.reconstructedSteps && result.reconstructedSteps.length > 0
            ? result.reconstructedSteps
            : remainingSteps;

        const uncompletedOriginalSteps = currentSteps.slice(safeIdx);
        const finalReconstructed = reconcileReconstructedSafetyGates(
          uncompletedOriginalSteps,
          rawNewSteps,
        );

        const allNewSteps = [...completedSteps, ...finalReconstructed].map((s, idx) => ({
          ...s,
          stepNumber: idx + 1,
        }));

        const updatedTimeMinutes = Math.max(
          5,
          (activeTierData.timeMinutes || 20) + (result.timeAdjustmentMinutes || 0),
        );

        const adaptedBadge =
          targetTierId === "lazy"
            ? t.cooking.adaptedTierBadgeLazy
            : targetTierId === "chef"
              ? t.cooking.adaptedTierBadgeChef
              : t.cooking.adaptedTierBadgeBasic;

        const updatedTier: TierData = {
          ...activeTierData,
          id: targetTierId,
          title:
            dish.tiers?.[targetTierId]?.title || `${dish.title} (${targetTierId.toUpperCase()})`,
          badge: adaptedBadge,
          timeMinutes: updatedTimeMinutes,
          steps: allNewSteps,
        };

        switchingRef.current = true;
        setActiveTierData(updatedTier);
        setStepIndex(safeIdx);
        setDoneSteps(allNewSteps.map((_, i) => i < safeIdx));
        applyTimerSnapshot(allNewSteps[safeIdx]?.timerSeconds ?? 0, false, null);
        setTierDowngraded(
          targetTierId === "lazy" || (targetTierId === "basic" && activeTierData.id === "chef"),
        );

        void LocalRepository.getActiveCookSession().then((session) => {
          if (session) {
            void LocalRepository.appendCookEvent(session.id, {
              type: "TIER_CHANGED",
              from: activeTierData.id,
              to: targetTierId,
              reason: "ai_step_reconstruction",
              at: new Date().toISOString(),
            });
          }
        });

        toast.success(
          t.cooking.reconstructedStepsToastTitle.replace("{tier}", targetTierId.toUpperCase()),
          {
            description:
              result.summary ||
              t.cooking.reconstructedStepsAdaptedNotice
                .replace("{step}", String(safeIdx + 1))
                .replace("{tier}", targetTierId.toUpperCase()),
          },
        );

        if (onSwitchTier) {
          onSwitchTier(targetTierId, updatedTier);
        }

        setPendingTierSwitch(null);
      } catch (err) {
        if (
          !isMountedRef.current ||
          reqSeq !== reconstructionSeqRef.current ||
          dishIdentityRef.current !== reqDishIdentity
        ) {
          return;
        }
        console.error("AI step reconstruction error:", err);
        switchTierDirectly(targetTierId);
        setPendingTierSwitch(null);
      } finally {
        if (isMountedRef.current && reqSeq === reconstructionSeqRef.current) {
          setIsReconstructing(false);
        }
      }
    },
    [
      dish,
      isReconstructing,
      activeTierData,
      stepIndex,
      switchingRef,
      setActiveTierData,
      setStepIndex,
      setDoneSteps,
      applyTimerSnapshot,
      onSwitchTier,
      switchTierDirectly,
    ],
  );

  return {
    tierDowngraded,
    activeTransitionPlan,
    pendingTierSwitch,
    setPendingTierSwitch,
    isReconstructing,
    handlePerformAdaptiveTransition,
    switchTierDirectly,
    handleConfirmTierReconstruction,
  };
}
