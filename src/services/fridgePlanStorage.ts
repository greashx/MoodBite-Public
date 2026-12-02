/**
 * Pass-through façade delegating 3-night plan persistence and feasibility checks
 * to `LocalRepository` so UI/storage modules share one canonical repository.
 */
import type { PantryItem } from "@/lib/moodbite/types";
import type { ThreeNightPlan } from "@/lib/moodbite/fridgePlanTypes";
import {
  ACTIVE_PLAN_STORAGE_KEY,
  LocalRepository,
  PLAN_HISTORY_STORAGE_KEY,
} from "./localRepository";

export const ACTIVE_PLAN_KEY = ACTIVE_PLAN_STORAGE_KEY;
export const PLAN_HISTORY_KEY = PLAN_HISTORY_STORAGE_KEY;

export const fridgePlanStorage = {
  getActivePlan(): ThreeNightPlan | null {
    return LocalRepository.getActivePlanSync();
  },

  saveActivePlan(plan: ThreeNightPlan): void {
    LocalRepository.saveActivePlanSync(plan);
  },

  getPlanHistory(): ThreeNightPlan[] {
    return LocalRepository.getPlanHistorySync();
  },

  savePlanToHistory(plan: ThreeNightPlan): void {
    LocalRepository.savePlanToHistorySync(plan);
  },

  archiveActivePlan(): ThreeNightPlan | null {
    return LocalRepository.archiveActivePlanSync();
  },

  restorePlanFromHistory(planId: string): ThreeNightPlan | null {
    return LocalRepository.restorePlanFromHistorySync(planId);
  },

  deletePlanFromHistory(planId: string): void {
    LocalRepository.deletePlanFromHistorySync(planId);
  },

  markNightCompleted(nightNumber: 1 | 2 | 3): ThreeNightPlan | null {
    return LocalRepository.markPlanNightCompletedSync(nightNumber);
  },

  auditPlanFeasibility(plan: ThreeNightPlan, currentPantry: PantryItem[]): ThreeNightPlan {
    return LocalRepository.auditPlanFeasibilitySync(plan, currentPantry);
  },

  clearActivePlan(): void {
    LocalRepository.clearActivePlanSync();
  },
};
