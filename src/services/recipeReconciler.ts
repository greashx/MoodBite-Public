import type {
  CookingStep,
  DishConcept,
  PantryItem,
  SensoryCue,
  StrictnessLevel,
  TierId,
} from "@/lib/moodbite/types";
import { getPreferences } from "./storageService";
import { getFallbackSubstitutes } from "@/lib/moodbite/ingredientSubstitutes";
import { calculateTierNutrition, isValidNutrition } from "@/lib/moodbite/nutritionCalculator";
import {
  auditAndReconcileDish,
  normalizeIngredient,
  normalizeMissingAccent,
} from "@/lib/moodbite/pantryPreflightEngine";
import { isInedibleOrBizarre } from "@/lib/moodbite/ingredientNormalizer";
import { enrichDishWithParallelismAndSinkLoad } from "@/lib/moodbite/parallelTimelineEngine";
import { validateSingleVesselCompliance } from "./singleVesselValidator";

interface RawIncomingStep {
  stepNumber?: number | undefined;
  number?: number | undefined;
  id?: number | undefined;
  instruction?: string | undefined;
  step?: string | undefined;
  text?: string | undefined;
  desc?: string | undefined;
  description?: string | undefined;
  timerSeconds?: number | null | undefined;
  sensoryCue?: { type?: string | undefined; cueText?: string | undefined } | SensoryCue | undefined;
  visualCue?: string | undefined;
  safetyCheck?: CookingStep["safetyCheck"] | undefined;
  safetyGate?: CookingStep["safetyGate"] | undefined;
  phase?: CookingStep["phase"] | undefined;
}

export function normalizeStep(raw: RawIncomingStep | string | null | undefined, idx: number) {
  if (!raw) {
    return {
      stepNumber: idx + 1,
      instruction: "Cook ingredients according to recipe directions.",
      timerSeconds: 0,
    };
  }
  if (typeof raw === "string") {
    const timerMatch = raw.match(/(\d+)(?:-(\d+))?\s*(?:minutes|mins|minute|min)/i);
    let timerSeconds = 0;
    if (timerMatch && (timerMatch[2] || timerMatch[1])) {
      const minNum = parseInt((timerMatch[2] || timerMatch[1]) as string, 10);
      if (!isNaN(minNum)) timerSeconds = minNum * 60;
    }
    return { stepNumber: idx + 1, instruction: raw, timerSeconds };
  }
  let instruction = raw.instruction || raw.step || raw.text || raw.desc || raw.description;
  if (typeof instruction !== "string" || !instruction || instruction === "[object Object]") {
    instruction = "Cook ingredients according to recipe directions.";
  }
  const rawTimerNum = Number(raw.timerSeconds);
  let timerSeconds = Number.isFinite(rawTimerNum) && rawTimerNum > 0 ? Math.round(rawTimerNum) : 0;
  if (!timerSeconds && typeof instruction === "string") {
    const timerMatch = instruction.match(/(\d+)(?:-(\d+))?\s*(?:minutes|mins|minute|min)/i);
    if (timerMatch && (timerMatch[2] || timerMatch[1])) {
      const minNum = parseInt((timerMatch[2] || timerMatch[1]) as string, 10);
      if (!isNaN(minNum)) timerSeconds = minNum * 60;
    }
  }

  let sensoryCue = raw.sensoryCue;
  if (!sensoryCue && raw.visualCue && typeof raw.visualCue === "string" && raw.visualCue.trim()) {
    sensoryCue = { type: "sight", cueText: raw.visualCue.trim() };
  }
  if (
    sensoryCue &&
    (!sensoryCue.cueText || typeof sensoryCue.cueText !== "string" || !sensoryCue.cueText.trim())
  ) {
    sensoryCue = undefined;
  }

  return {
    stepNumber: raw.stepNumber || raw.number || raw.id || idx + 1,
    instruction,
    timerSeconds,
    sensoryCue: sensoryCue as SensoryCue | undefined,
    safetyCheck: raw.safetyCheck,
    safetyGate: raw.safetyGate,
    phase: raw.phase,
  };
}

/**
 * Ensures every ingredient across all tiers has a non-empty `substitutes` array.
 */
function ensureSubstitutes(dish: DishConcept): void {
  (["lazy", "basic", "chef"] as const).forEach((tierKey) => {
    const tier = dish?.tiers?.[tierKey];
    if (tier && Array.isArray(tier.ingredients)) {
      tier.ingredients.forEach((ing) => {
        if (!ing.substitutes || !Array.isArray(ing.substitutes) || ing.substitutes.length === 0) {
          const name = typeof ing.name === "string" ? ing.name : "";
          ing.substitutes = getFallbackSubstitutes(name);
        }
      });
    }
  });
}

/**
 * Normalizes missing accents, ingredients, steps, single-vessel boundaries, macronutrients,
 * substitutes, pantry preflight reconciliation, and parallel timeline/sink-load metadata.
 */
export function reconcileDishWithPantry(
  dish: DishConcept,
  pantry: PantryItem[],
  strictness: StrictnessLevel = "staples",
  equipment: string[] = ["Stovetop"],
  allergens: string[] = [],
  customDietaryBlocks: string[] = [],
  energyLevel?: string | TierId,
): DishConcept {
  const rawAccents: unknown = dish.missingAccents;
  if (typeof rawAccents === "boolean") {
    dish.missingAccents = [];
  } else if (typeof rawAccents === "string") {
    const trimmed = rawAccents.trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          dish.missingAccents = parsed;
        }
      } catch {
        // keep as string
      }
    }
  }

  if (Array.isArray(dish.missingAccents)) {
    dish.missingAccents = dish.missingAccents.filter(Boolean).map((a) => normalizeMissingAccent(a));
  } else if (dish.missingAccents) {
    dish.missingAccents = [normalizeMissingAccent(dish.missingAccents)];
  } else {
    dish.missingAccents = [];
  }

  (["lazy", "basic", "chef"] as const).forEach((tierKey) => {
    const tier = dish?.tiers?.[tierKey];
    if (tier) {
      if (Array.isArray(tier.ingredients)) {
        tier.ingredients = tier.ingredients.map((ing) => normalizeIngredient(ing));
      } else {
        tier.ingredients = [];
      }
      if (Array.isArray(tier.steps)) {
        tier.steps = tier.steps.map((step, idx) => normalizeStep(step, idx));
      } else {
        tier.steps = [];
      }

      const singleVesselCheck = validateSingleVesselCompliance(
        tier,
        equipment,
        tierKey === "lazy" ? "lazy" : energyLevel,
      );
      dish.tiers[tierKey] = singleVesselCheck.adaptedTier;

      const currentTier = dish.tiers[tierKey]!;
      if (!isValidNutrition(currentTier.nutrition)) {
        currentTier.nutrition = calculateTierNutrition(
          currentTier.ingredients,
          dish.servings || 2,
          tierKey,
        );
      } else {
        currentTier.nutrition = {
          calories: Math.round(Number(currentTier.nutrition.calories)),
          proteinG: Math.round(Number(currentTier.nutrition.proteinG)),
          carbsG: Math.round(Number(currentTier.nutrition.carbsG)),
          fatG: Math.round(Number(currentTier.nutrition.fatG)),
        };
      }
    }
  });

  ensureSubstitutes(dish);

  const cleanPantry = (pantry || []).filter((p) => !p.isInedible && !isInedibleOrBizarre(p.name));

  const { dish: reconciledDish, preflight } = auditAndReconcileDish(
    dish,
    cleanPantry,
    strictness,
    equipment,
    allergens,
    undefined,
    customDietaryBlocks,
  );

  reconciledDish.preflight = preflight;
  const shearsOnlyMode = Boolean(getPreferences()?.shearsOnlyMode);
  return enrichDishWithParallelismAndSinkLoad(reconciledDish, { shearsOnlyMode });
}
