import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import type { DishConcept, TierData } from "@/lib/moodbite/types";
import {
  executeRecoveryTransformation,
  stepNodesToSteps,
  stepsToStepNodes,
  type RecoveryProtocol,
} from "@/lib/moodbite/postRecoveryEngine";
import { stripMarkdown } from "@/lib/moodbite/formatText";
import { LocalRepository } from "@/services/localRepository";
import { triggerLightHaptic, triggerMediumHaptic } from "@/lib/native/haptics";
import { getEquipmentTrackLabel } from "@/components/moodbite/cookingModeHelpers";
import { getTranslations } from "@/lib/i18n";

export interface PreSosSnapshot {
  dishIdentity?: string | undefined;
  tierData: TierData;
  stepIndex: number;
  doneSteps: boolean[];
  remaining: number;
  running: boolean;
  sosProtocol: RecoveryProtocol;
  activeSessionSosTriggers: string[];
}

export interface UseCookingSafetyAndRecoveryOptions {
  dish?: DishConcept | null | undefined;
  activeTierData: TierData;
  setActiveTierData: React.Dispatch<React.SetStateAction<TierData>>;
  stepIndex: number;
  setStepIndex: React.Dispatch<React.SetStateAction<number>>;
  doneSteps: boolean[];
  setDoneSteps: React.Dispatch<React.SetStateAction<boolean[]>>;
  switchingRef: React.MutableRefObject<boolean>;
  getTimerSnapshot: () => { remaining: number; running: boolean };
  applyTimerSnapshot: (
    seconds: number,
    shouldRun: boolean,
    explicitTargetEndMs?: number | null,
  ) => void;
  onCloseSosDrawer: () => void;
}

/**
 * Coordinates USDA biological safety-gate verification, dead-time task checklists,
 * and 1-Tap SOS Recovery protocol graph injection/undo.
 */
export function useCookingSafetyAndRecovery({
  dish,
  activeTierData,
  setActiveTierData,
  stepIndex,
  setStepIndex,
  doneSteps,
  setDoneSteps,
  switchingRef,
  getTimerSnapshot,
  applyTimerSnapshot,
  onCloseSosDrawer,
}: UseCookingSafetyAndRecoveryOptions) {
  const [activeSessionSosTriggers, setActiveSessionSosTriggers] = useState<string[]>([]);
  const [safetyVerifications, setSafetyVerifications] = useState<
    Record<number, "thermometer" | "conservative">
  >({});
  const [checkedWaitingTasks, setCheckedWaitingTasks] = useState<Record<string, boolean>>({});
  const [safetyGateShaking, setSafetyGateShaking] = useState(false);
  const [safetyGateErrorInline, setSafetyGateErrorInline] = useState(false);

  const currentDishIdentity = dish?.generationId || dish?.title || "";

  const [preSosSnapshot, setPreSosSnapshot] = useState<PreSosSnapshot | null>(() => {
    if (typeof window === "undefined" || !window.sessionStorage) return null;
    try {
      const raw = window.sessionStorage.getItem("moodbite_pre_sos_snapshot");
      if (!raw) return null;
      const parsed = JSON.parse(raw) as PreSosSnapshot;
      if (
        !parsed ||
        !parsed.dishIdentity ||
        (currentDishIdentity && parsed.dishIdentity !== currentDishIdentity)
      ) {
        window.sessionStorage.removeItem("moodbite_pre_sos_snapshot");
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!currentDishIdentity) return;
    setPreSosSnapshot((prev) => {
      if (prev && prev.dishIdentity !== currentDishIdentity) {
        try {
          if (typeof window !== "undefined" && window.sessionStorage) {
            window.sessionStorage.removeItem("moodbite_pre_sos_snapshot");
          }
        } catch {
          /* ignore */
        }
        return null;
      }
      return prev;
    });
  }, [currentDishIdentity]);

  const handleTriggerSymptom = useCallback((label: string) => {
    setActiveSessionSosTriggers((prev) => (prev.includes(label) ? prev : [...prev, label]));
  }, []);

  const triggerSafetyGateWarning = useCallback((message: string) => {
    setSafetyGateShaking(true);
    setSafetyGateErrorInline(true);
    setTimeout(() => setSafetyGateShaking(false), 820);
    const gateEl = document.getElementById("safety-gate-card");
    if (gateEl) {
      gateEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    toast.error(message);
    void triggerMediumHaptic();
  }, []);

  const verifySafetyGate = useCallback(
    (targetStepIdx: number, via: "thermometer" | "conservative", gateRuleTitle?: string) => {
      setSafetyGateErrorInline(false);
      setSafetyGateShaking(false);
      setSafetyVerifications((prev) => ({ ...prev, [targetStepIdx]: via }));
      void triggerLightHaptic();
      void LocalRepository.getActiveCookSession().then((session) => {
        if (session) {
          void LocalRepository.appendCookEvent(session.id, {
            type: "SAFETY_GATE_CONFIRMED",
            gateId: gateRuleTitle || `gate_step_${targetStepIdx + 1}`,
            verifiedVia: via === "thermometer" ? "thermometer" : "visual",
            at: new Date().toISOString(),
          });
        }
      });
    },
    [],
  );

  const toggleWaitingTask = useCallback((taskId: string) => {
    void triggerLightHaptic();
    setCheckedWaitingTasks((prev) => ({
      ...prev,
      [taskId]: !prev[taskId],
    }));
  }, []);

  const handleApplySOSProtocol = useCallback(
    (protocol: RecoveryProtocol) => {
      const currentTriggers = [...activeSessionSosTriggers];
      handleTriggerSymptom(protocol);
      const { remaining, running } = getTimerSnapshot();

      const snapTier: TierData = {
        ...activeTierData,
        steps: (activeTierData.steps || []).map((s) => ({ ...s })),
      };
      if (activeTierData.stepNodes) {
        snapTier.stepNodes = activeTierData.stepNodes.map((n) => ({ ...n }));
      }
      const snapshotObj: PreSosSnapshot = {
        dishIdentity: currentDishIdentity,
        tierData: snapTier,
        stepIndex,
        doneSteps: [...doneSteps],
        remaining,
        running,
        sosProtocol: protocol,
        activeSessionSosTriggers: currentTriggers,
      };
      setPreSosSnapshot(snapshotObj);
      try {
        if (typeof window !== "undefined" && window.sessionStorage) {
          window.sessionStorage.setItem("moodbite_pre_sos_snapshot", JSON.stringify(snapshotObj));
        }
      } catch {
        /* ignore storage quota/security errors */
      }

      const currentNodes = stepsToStepNodes(
        activeTierData.steps || [],
        activeTierData.ingredients || [],
        activeTierData.equipment,
      );
      const currentStep = (activeTierData.steps || [])[stepIndex];
      const currentAppliance = getEquipmentTrackLabel(currentStep, activeTierData, dish);
      const result = executeRecoveryTransformation(
        protocol,
        stepIndex,
        currentNodes,
        currentAppliance,
      );

      const prefixNodes = currentNodes.slice(0, stepIndex + 1);
      const combinedNodes = [
        ...prefixNodes,
        result.remedyStep,
        ...result.transformedDownstreamNodes,
      ];
      const updatedSteps = stepNodesToSteps(combinedNodes);

      const updatedTier: TierData = {
        ...activeTierData,
        steps: updatedSteps,
        stepNodes: combinedNodes,
      };

      const remedyIndex = stepIndex + 1;
      switchingRef.current = true;
      setActiveTierData(updatedTier);
      setStepIndex(remedyIndex);
      setDoneSteps(updatedSteps.map((_, i) => i < remedyIndex));
      applyTimerSnapshot(result.remedyStep.timeSeconds || 120, false, null);
      onCloseSosDrawer();

      void LocalRepository.getActiveCookSession().then((session) => {
        if (session) {
          void LocalRepository.appendCookEvents(session.id, [
            {
              type: "SOS_STARTED",
              protocol,
              at: new Date().toISOString(),
            },
            {
              type: "SOS_RESOLVED",
              protocol,
              remedyApplied: result.explanation,
              at: new Date().toISOString(),
            },
          ]);
        }
      });

      const t = getTranslations();
      toast.error(
        t.cooking.sosActivatedToastTitle.replace("{protocol}", protocol.replace(/_/g, " ")),
        {
          description: stripMarkdown(result.explanation),
          duration: 6000,
        },
      );
    },
    [
      currentDishIdentity,
      activeSessionSosTriggers,
      handleTriggerSymptom,
      getTimerSnapshot,
      activeTierData,
      stepIndex,
      doneSteps,
      dish,
      switchingRef,
      setActiveTierData,
      setStepIndex,
      setDoneSteps,
      applyTimerSnapshot,
      onCloseSosDrawer,
    ],
  );

  const handleUndoRescue = useCallback(() => {
    if (!preSosSnapshot) return;
    switchingRef.current = true;
    setActiveTierData(preSosSnapshot.tierData);
    setStepIndex(preSosSnapshot.stepIndex);
    setDoneSteps(preSosSnapshot.doneSteps);
    applyTimerSnapshot(preSosSnapshot.remaining, preSosSnapshot.running, null);
    const undoneProtocol = preSosSnapshot.sosProtocol;
    if (preSosSnapshot.activeSessionSosTriggers) {
      setActiveSessionSosTriggers(preSosSnapshot.activeSessionSosTriggers);
    } else {
      setActiveSessionSosTriggers((prev) => prev.filter((p) => p !== undoneProtocol));
    }
    setPreSosSnapshot(null);
    try {
      if (typeof window !== "undefined" && window.sessionStorage) {
        window.sessionStorage.removeItem("moodbite_pre_sos_snapshot");
      }
    } catch {
      /* ignore storage quota/security errors */
    }

    void LocalRepository.getActiveCookSession().then((session) => {
      if (session) {
        void LocalRepository.appendCookEvents(session.id, [
          {
            type: "SOS_UNDONE",
            protocol: undoneProtocol,
            at: new Date().toISOString(),
          },
        ]);
      }
    });

    const t = getTranslations();
    toast.info(t.cooking.sosUndoneToastTitle, {
      description: t.cooking.sosUndoneToastDesc,
    });
  }, [
    preSosSnapshot,
    switchingRef,
    setActiveTierData,
    setStepIndex,
    setDoneSteps,
    applyTimerSnapshot,
  ]);

  return {
    activeSessionSosTriggers,
    setActiveSessionSosTriggers,
    safetyVerifications,
    setSafetyVerifications,
    checkedWaitingTasks,
    safetyGateShaking,
    setSafetyGateShaking,
    safetyGateErrorInline,
    setSafetyGateErrorInline,
    preSosSnapshot,
    triggerSafetyGateWarning,
    verifySafetyGate,
    toggleWaitingTask,
    handleTriggerSymptom,
    handleApplySOSProtocol,
    handleUndoRescue,
  };
}
