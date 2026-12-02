/**
 * 3-Night Fridge Depletion Arc Data Models
 */
import type { DishConcept, PantryItem, TierId } from "./types";

export interface PlannedNight {
  nightNumber: 1 | 2 | 3;
  dish: DishConcept;
  timeMinutes: number;
  archetype: string;
  rolloverNote: string;
  ingredientsUsed: string[];
  portionDetails?: Array<{ name: string; amount: string }> | undefined;
  isCompleted: boolean;
  completedAt?: string | undefined;
  feasibilityStatus?: "ready" | "depleted_early" | undefined;
  missingIngredients?: string[] | undefined;
  producesRollover?:
    | {
        rawIngredientName: string;
        reservedCookedName: string;
        reservedAmount: string;
        targetNight: 2 | 3;
      }
    | undefined;
  consumesRollover?:
    | {
        cookedName: string;
        amount: string;
        fromNight: 1 | 2;
      }
    | undefined;
}

export interface ThreeNightPlan {
  id: string;
  source?: "gemini" | "openrouter" | "groq" | "offline_template" | string | undefined;
  createdAt: string;
  pantryItemsSnapshot: PantryItem[];
  vibe: string;
  energyLevel?: TierId | undefined;
  equipment?: string[] | undefined;
  rolloverMorphEnabled?: boolean | undefined;
  nights: PlannedNight[];
  perishablesExhausted: string[];
  depletionPercent: number; // e.g. 100
  activeNightIndex: number; // 0, 1, or 2
  status: "in_progress" | "completed" | "abandoned" | "archived";
  archivedAt?: string | undefined;
}
