/**
 * MoodBite CookSession State Machine & Event-Sourced Reducer
 *
 * Implements deterministic session state tracking, event sourcing,
 * timer state, safety gates, and pantry depletion confirmation.
 */

import type { ThreeNightPlan, PlannedNight } from "./fridgePlanTypes";
import type { DishConcept } from "./types";
import { isIngredientMatch } from "./multiDayPlanner";
import { transformTierGraph } from "./postRecoveryEngine";

export type CookSessionDishSnapshot = DishConcept;

export type CookSessionState =
  | "INTAKE"
  | "AUDIT_REVIEW"
  | "PLAN_SELECTED"
  | "PREP"
  | "COOKING"
  | "PAUSED"
  | "ADAPTING"
  | "RECOVERY"
  | "SAFETY_CHECK"
  | "COMPLETE"
  | "DEPLETION_REVIEW";

export interface ActiveTimerState {
  id: string;
  label: string;
  durationSeconds: number;
  remainingSeconds: number;
  isRunning: boolean;
  startedAt?: string;
}

export interface StructuredIntervention {
  id: string;
  protocol: "SCORCH" | "BROKEN_EMULSION" | "OVER_SALTED" | "UNDERCOOKED" | string;
  at: string;
  remedyApplied: string;
  resolved: boolean;
}

export interface ActiveSubstitution {
  originalIngredient: string;
  substitutedWith: string;
  appliedAt: string;
}

export interface SafetyGateVerification {
  gateId: string;
  stepId: string;
  verifiedVia: "thermometer" | "visual" | "timer";
  verifiedAt: string;
}

export type CookEvent =
  | { type: "SESSION_INITIALIZED"; session: Partial<CookSession>; at: string }
  | { type: "STATE_TRANSITIONED"; toState: CookSessionState; reason?: string; at: string }
  | { type: "STEP_ADVANCED"; fromStepId: string; toStepId: string; at: string }
  | { type: "STEP_COMPLETED"; stepId: string; at: string }
  | { type: "TIMER_STARTED"; timerId: string; seconds: number; label: string; at?: string }
  | { type: "TIMER_PAUSED"; timerId: string; at?: string }
  | { type: "TIMER_RESUMED"; timerId: string; at?: string }
  | { type: "TIMER_TICK"; timerId: string; remainingSeconds: number; at?: string }
  | { type: "TIMER_EXPIRED"; timerId: string; at: string }
  | {
      type: "TIER_CHANGED";
      from: "chef" | "basic" | "lazy";
      to: "chef" | "basic" | "lazy";
      reason: string;
      at?: string;
    }
  | {
      type: "SOS_STARTED";
      protocol: "SCORCH" | "BROKEN_EMULSION" | "OVER_SALTED" | "UNDERCOOKED" | "UNDERCOOKED_CENTER";
      at?: string;
    }
  | { type: "SOS_RESOLVED"; protocol: string; remedyApplied: string; at?: string }
  | { type: "SOS_UNDONE"; protocol: string; at?: string }
  | {
      type: "SAFETY_GATE_CONFIRMED";
      gateId: string;
      verifiedVia: "thermometer" | "visual" | "timer";
      at?: string;
    }
  | {
      type: "SUBSTITUTION_APPLIED";
      originalIngredient: string;
      substitutedWith: string;
      at?: string;
    }
  | {
      type: "INGREDIENT_CONFIRMED_USED";
      ingredientId: string;
      status: "all" | "half" | "still_have" | "unsure";
      at?: string;
    }
  | {
      type: "SESSION_COMPLETE";
      usedIngredients?: string[];
      depletions?: Record<string, "all" | "half" | "still_have" | "unsure">;
      at?: string;
    }
  | { type: "NIGHT_COMPLETED"; nightNumber: 1 | 2 | 3; usedIngredients?: string[]; at?: string };

export interface CookSession {
  id: string;
  recipeVersion: string;
  pantrySnapshotId: string;
  currentState: CookSessionState;
  currentStepId: string;
  completedStepIds: string[];
  activeTier: "chef" | "basic" | "lazy";
  timers: ActiveTimerState[];
  interventions: StructuredIntervention[];
  substitutions: ActiveSubstitution[];
  safetyGates: SafetyGateVerification[];
  lastKnownStateAt: string;
  offlineGenerated: boolean;
  eventLog: CookEvent[];
  pantryDepletions?: Record<string, "all" | "half" | "still_have" | "unsure">;
  dishSnapshot?: CookSessionDishSnapshot | undefined;
  activePlan?: ThreeNightPlan | null;
  activeNightIndex?: number;
  activeNightNumber?: 1 | 2 | 3 | undefined;
  sequentialDepletion?: Array<{
    nightNumber: 1 | 2 | 3;
    dishTitle: string;
    depletedIngredients: string[];
    remainingIngredients: string[];
    completedAt: string;
  }>;
}

export const VALID_SESSION_TRANSITIONS: Record<CookSessionState, CookSessionState[]> = {
  INTAKE: ["AUDIT_REVIEW"],
  AUDIT_REVIEW: ["PLAN_SELECTED", "INTAKE"],
  PLAN_SELECTED: ["PREP", "COOKING", "INTAKE"],
  PREP: ["COOKING", "PAUSED", "PLAN_SELECTED"],
  COOKING: [
    "PAUSED",
    "ADAPTING",
    "RECOVERY",
    "SAFETY_CHECK",
    "COMPLETE",
    "PREP",
    "DEPLETION_REVIEW",
  ],
  PAUSED: ["COOKING", "PREP"],
  ADAPTING: ["COOKING"],
  RECOVERY: ["COOKING"],
  SAFETY_CHECK: ["COOKING", "COMPLETE"],
  COMPLETE: ["DEPLETION_REVIEW", "INTAKE"],
  DEPLETION_REVIEW: ["COMPLETE", "INTAKE"],
};

export function isValidSessionTransition(from: CookSessionState, to: CookSessionState): boolean {
  if (from === to) return true;
  const allowed = VALID_SESSION_TRANSITIONS[from];
  return Boolean(allowed && allowed.includes(to));
}

export function createInitialCookSession(params: Partial<CookSession> = {}): CookSession {
  const now = new Date().toISOString();
  return {
    id: params.id || `cook_session_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    recipeVersion: params.recipeVersion || "v0.8",
    pantrySnapshotId: params.pantrySnapshotId || `pantry_${Date.now()}`,
    currentState: params.currentState || "INTAKE",
    currentStepId: params.currentStepId || "step_1",
    completedStepIds: params.completedStepIds ? [...params.completedStepIds] : [],
    activeTier: params.activeTier || "lazy",
    timers: params.timers ? [...params.timers] : [],
    interventions: params.interventions ? [...params.interventions] : [],
    substitutions: params.substitutions ? [...params.substitutions] : [],
    safetyGates: params.safetyGates ? [...params.safetyGates] : [],
    lastKnownStateAt: params.lastKnownStateAt || now,
    offlineGenerated: params.offlineGenerated ?? false,
    eventLog: params.eventLog ? [...params.eventLog] : [],
    pantryDepletions: params.pantryDepletions ? { ...params.pantryDepletions } : {},
    dishSnapshot: params.dishSnapshot,
    activePlan: params.activePlan ?? null,
    activeNightIndex: params.activeNightIndex ?? params.activePlan?.activeNightIndex ?? 0,
    activeNightNumber:
      params.activeNightNumber ??
      (params.activeNightIndex !== undefined
        ? ((params.activeNightIndex + 1) as 1 | 2 | 3)
        : undefined),
    sequentialDepletion: params.sequentialDepletion ? [...params.sequentialDepletion] : [],
  };
}

export function cookSessionReducer(session: CookSession, event: CookEvent): CookSession {
  const now = "at" in event && event.at ? event.at : new Date().toISOString();
  const nextLog = [...session.eventLog, event];

  switch (event.type) {
    case "SESSION_INITIALIZED": {
      return {
        ...session,
        ...event.session,
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
    }

    case "STATE_TRANSITIONED": {
      return {
        ...session,
        currentState: event.toState,
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
    }

    case "STEP_ADVANCED": {
      return {
        ...session,
        currentStepId: event.toStepId,
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
    }

    case "STEP_COMPLETED": {
      const alreadyCompleted = session.completedStepIds.includes(event.stepId);
      return {
        ...session,
        completedStepIds: alreadyCompleted
          ? session.completedStepIds
          : [...session.completedStepIds, event.stepId],
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
    }

    case "TIMER_STARTED": {
      const existingIdx = session.timers.findIndex((t) => t.id === event.timerId);
      const newTimer: ActiveTimerState = {
        id: event.timerId,
        label: event.label,
        durationSeconds: event.seconds,
        remainingSeconds: event.seconds,
        isRunning: true,
        startedAt: now,
      };
      const timers =
        existingIdx >= 0
          ? session.timers.map((t, idx) => (idx === existingIdx ? newTimer : t))
          : [...session.timers, newTimer];

      return {
        ...session,
        timers,
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
    }

    case "TIMER_PAUSED": {
      const timers = session.timers.map((t) =>
        t.id === event.timerId ? { ...t, isRunning: false } : t,
      );
      return {
        ...session,
        timers,
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
    }

    case "TIMER_RESUMED": {
      const timers = session.timers.map((t) =>
        t.id === event.timerId ? { ...t, isRunning: true } : t,
      );
      return {
        ...session,
        timers,
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
    }

    case "TIMER_TICK": {
      const timers = session.timers.map((t) =>
        t.id === event.timerId
          ? { ...t, remainingSeconds: Math.max(0, event.remainingSeconds) }
          : t,
      );
      return {
        ...session,
        timers,
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
    }

    case "TIMER_EXPIRED": {
      const timers = session.timers.map((t) =>
        t.id === event.timerId ? { ...t, remainingSeconds: 0, isRunning: false } : t,
      );
      return {
        ...session,
        timers,
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
    }

    case "TIER_CHANGED": {
      let updatedDishSnapshot = session.dishSnapshot;
      if (updatedDishSnapshot?.tiers) {
        const currentTierData =
          updatedDishSnapshot.tiers[event.from] || updatedDishSnapshot.tiers[session.activeTier];
        if (currentTierData) {
          const { transformedTier } = transformTierGraph(
            currentTierData,
            event.to,
            updatedDishSnapshot.tiers,
            updatedDishSnapshot.servings || 2,
          );
          updatedDishSnapshot = {
            ...updatedDishSnapshot,
            tiers: {
              ...updatedDishSnapshot.tiers,
              [event.to]: transformedTier,
            },
          };
        }
      }
      return {
        ...session,
        activeTier: event.to,
        dishSnapshot: updatedDishSnapshot,
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
    }

    case "SOS_STARTED": {
      const intervention: StructuredIntervention = {
        id: `sos_${Date.now()}`,
        protocol: event.protocol,
        at: now,
        remedyApplied: "",
        resolved: false,
      };
      return {
        ...session,
        currentState: "RECOVERY",
        interventions: [...session.interventions, intervention],
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
    }

    case "SOS_RESOLVED": {
      const interventions = session.interventions.map((inv) =>
        !inv.resolved && (inv.protocol === event.protocol || !event.protocol)
          ? { ...inv, resolved: true, remedyApplied: event.remedyApplied }
          : inv,
      );
      return {
        ...session,
        currentState: "COOKING",
        interventions,
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
    }

    case "SOS_UNDONE": {
      const interventions = event.protocol
        ? session.interventions.filter((inv) => inv.protocol !== event.protocol)
        : session.interventions.slice(0, -1);
      return {
        ...session,
        currentState: "COOKING",
        interventions,
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
    }

    case "SAFETY_GATE_CONFIRMED": {
      const verification: SafetyGateVerification = {
        gateId: event.gateId,
        stepId: session.currentStepId,
        verifiedVia: event.verifiedVia,
        verifiedAt: now,
      };
      return {
        ...session,
        safetyGates: [...session.safetyGates, verification],
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
    }

    case "SUBSTITUTION_APPLIED": {
      const sub: ActiveSubstitution = {
        originalIngredient: event.originalIngredient,
        substitutedWith: event.substitutedWith,
        appliedAt: now,
      };
      return {
        ...session,
        substitutions: [...session.substitutions, sub],
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
    }

    case "INGREDIENT_CONFIRMED_USED": {
      return {
        ...session,
        pantryDepletions: {
          ...session.pantryDepletions,
          [event.ingredientId]: event.status,
        },
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
    }

    case "NIGHT_COMPLETED": {
      let updatedPlan = session.activePlan ? { ...session.activePlan } : null;
      let activeNightIndex = session.activeNightIndex ?? updatedPlan?.activeNightIndex ?? 0;
      const sequentialDepletion = session.sequentialDepletion
        ? [...session.sequentialDepletion]
        : [];

      if (updatedPlan && Array.isArray(updatedPlan.nights) && updatedPlan.nights.length > 0) {
        const targetNight = updatedPlan.nights.find((n) => n.nightNumber === event.nightNumber);
        if (targetNight) {
          const usedList = event.usedIngredients || targetNight.ingredientsUsed || [];
          const updatedNights = updatedPlan.nights.map((n) =>
            n.nightNumber === event.nightNumber
              ? {
                  ...n,
                  isCompleted: true,
                  completedAt: now,
                  ingredientsUsed: usedList.length > 0 ? usedList : n.ingredientsUsed,
                }
              : n,
          );
          const nextUncompletedIdx = updatedNights.findIndex((n) => !n.isCompleted);
          const isPlanFinished = nextUncompletedIdx === -1;
          const nextIdx = isPlanFinished ? updatedNights.length - 1 : nextUncompletedIdx;

          const snapshotItems = updatedPlan.pantryItemsSnapshot || [];
          const allDepletedSoFar = [
            ...sequentialDepletion.flatMap((d) => d.depletedIngredients),
            ...usedList,
          ];
          const remainingNames = snapshotItems
            .filter((item) => !allDepletedSoFar.some((dep) => isIngredientMatch(item.name, dep)))
            .map((item) => item.name);

          sequentialDepletion.push({
            nightNumber: event.nightNumber,
            dishTitle: targetNight.dish?.title || `Night ${event.nightNumber}`,
            depletedIngredients: usedList,
            remainingIngredients: remainingNames,
            completedAt: now,
          });

          const completedCount = updatedNights.filter((n) => n.isCompleted).length;
          updatedPlan = {
            ...updatedPlan,
            nights: updatedNights,
            activeNightIndex: nextIdx,
            status: isPlanFinished ? "completed" : "in_progress",
            depletionPercent: Math.round((completedCount / updatedNights.length) * 100),
          };
          activeNightIndex = nextIdx;

          return {
            ...session,
            activePlan: updatedPlan,
            activeNightIndex: nextIdx,
            activeNightNumber: (nextIdx + 1) as 1 | 2 | 3,
            sequentialDepletion,
            lastKnownStateAt: now,
            eventLog: nextLog,
          };
        }
      }
      return {
        ...session,
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
    }

    case "SESSION_COMPLETE": {
      const depletions = {
        ...session.pantryDepletions,
        ...(event.depletions || {}),
      };

      let updatedPlan = session.activePlan ? { ...session.activePlan } : null;
      let activeNightIndex = session.activeNightIndex ?? updatedPlan?.activeNightIndex ?? 0;
      const sequentialDepletion = session.sequentialDepletion
        ? [...session.sequentialDepletion]
        : [];

      if (updatedPlan && Array.isArray(updatedPlan.nights) && updatedPlan.nights.length > 0) {
        // Multi-tier cascade to accurately resolve which night was cooked:
        let currentNight: PlannedNight | undefined;

        // 1. Check explicit activeNightNumber if specified in session
        if (session.activeNightNumber) {
          currentNight = updatedPlan.nights.find(
            (n) => n.nightNumber === session.activeNightNumber && !n.isCompleted,
          );
        }

        // 2. Match by cooked dish title or dish ID
        if (!currentNight && session.dishSnapshot) {
          const cookedTitle = String(session.dishSnapshot.title || "")
            .toLowerCase()
            .trim();
          const baseCooked = cookedTitle
            .replace(/\s*\((?:quick|elevated|basic|remix|.*?)\)/gi, "")
            .trim();
          currentNight = updatedPlan.nights.find((n) => {
            if (n.isCompleted) return false;
            const nightTitle = String(n.dish?.title || "")
              .toLowerCase()
              .trim();
            const baseNight = nightTitle
              .replace(/\s*\((?:quick|elevated|basic|remix|.*?)\)/gi, "")
              .trim();
            return (
              (n.dish?.id && session.dishSnapshot?.id && n.dish.id === session.dishSnapshot.id) ||
              nightTitle === cookedTitle ||
              (baseCooked.length > 0 && (nightTitle === baseCooked || baseNight === baseCooked))
            );
          });
        }

        // 3. Check activeNightIndex if that specific night is still uncompleted
        if (
          !currentNight &&
          activeNightIndex >= 0 &&
          activeNightIndex < updatedPlan.nights.length
        ) {
          const candidate = updatedPlan.nights[activeNightIndex];
          if (candidate && !candidate.isCompleted) {
            currentNight = candidate;
          }
        }

        // 4. Fallback to the earliest uncompleted night in sequence
        if (!currentNight) {
          currentNight = updatedPlan.nights.find((n) => !n.isCompleted);
        }

        if (currentNight && !currentNight.isCompleted) {
          const usedList =
            event.usedIngredients && event.usedIngredients.length > 0
              ? event.usedIngredients
              : Object.entries(depletions)
                  .filter(([_, status]) => status === "all")
                  .map(([id]) => id);

          const finalUsedList =
            usedList.length > 0
              ? usedList
              : (
                  session.dishSnapshot?.tiers?.[session.activeTier]?.ingredients ||
                  session.dishSnapshot?.tiers?.basic?.ingredients ||
                  session.dishSnapshot?.tiers?.lazy?.ingredients ||
                  []
                ).map((i) => i.name);

          const updatedNights = updatedPlan.nights.map((n) =>
            n.nightNumber === currentNight.nightNumber
              ? {
                  ...n,
                  isCompleted: true,
                  completedAt: now,
                  ingredientsUsed: finalUsedList.length > 0 ? finalUsedList : n.ingredientsUsed,
                }
              : n,
          );
          const nextUncompletedIdx = updatedNights.findIndex((n) => !n.isCompleted);
          const isPlanFinished = nextUncompletedIdx === -1;
          const nextIdx = isPlanFinished ? updatedNights.length - 1 : nextUncompletedIdx;

          const snapshotItems = updatedPlan.pantryItemsSnapshot || [];
          const allDepletedSoFar = [
            ...sequentialDepletion.flatMap((d) => d.depletedIngredients),
            ...finalUsedList,
          ];
          const remainingNames = snapshotItems
            .filter((item) => !allDepletedSoFar.some((dep) => isIngredientMatch(item.name, dep)))
            .map((item) => item.name);

          sequentialDepletion.push({
            nightNumber: currentNight.nightNumber,
            dishTitle:
              currentNight.dish?.title ||
              session.dishSnapshot?.title ||
              `Night ${currentNight.nightNumber}`,
            depletedIngredients: finalUsedList,
            remainingIngredients: remainingNames,
            completedAt: now,
          });

          const completedCount = updatedNights.filter((n) => n.isCompleted).length;
          updatedPlan = {
            ...updatedPlan,
            nights: updatedNights,
            activeNightIndex: nextIdx,
            status: isPlanFinished ? "completed" : "in_progress",
            depletionPercent: Math.round((completedCount / updatedNights.length) * 100),
          };
          activeNightIndex = nextIdx;
        }
      }

      return {
        ...session,
        currentState: "COMPLETE",
        pantryDepletions: depletions,
        activePlan: updatedPlan,
        activeNightIndex,
        sequentialDepletion,
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
    }

    default:
      return {
        ...session,
        lastKnownStateAt: now,
        eventLog: nextLog,
      };
  }
}

export function replayCookEvents(initialSession: CookSession, events: CookEvent[]): CookSession {
  return events.reduce((acc, evt) => cookSessionReducer(acc, evt), initialSession);
}
