/**
 * MoodBite Multi-Day Fridge Depletion Planner ("Cook Down the Fridge")
 *
 * Implements deterministic multi-night planning, sequential pantry depletion,
 * and next-night recipe alignment. Ensures perishables are systematically
 * exhausted without leftover waste.
 */

import type { PantryItem, DishConcept } from "./types";
import type { ThreeNightPlan, PlannedNight } from "./fridgePlanTypes";
import { generateOfflineFallbackWithFlag as generatePantryAwareFallback } from "./engine";
import {
  BOTANICAL_DISTINCT_PAIRS,
  cleanName,
  COMPOSITE_EXCLUSIONS,
  deductPantryInventory,
  INGREDIENT_FORM_TRANSFORMERS,
  isIngredientMatch,
} from "./ingredientMatcher";
import type { CookSession } from "./cookSessionEngine";

export {
  BOTANICAL_DISTINCT_PAIRS,
  COMPOSITE_EXCLUSIONS,
  deductPantryInventory,
  INGREDIENT_FORM_TRANSFORMERS,
  isIngredientMatch,
};

export interface SequentialDepletionStep {
  nightNumber: 1 | 2 | 3;
  dishTitle: string;
  depletedIngredients: string[];
  remainingIngredients: string[];
  completedAt: string;
}

const ASSUMED_STAPLES = new Set([
  "salt",
  "pepper",
  "black pepper",
  "oil",
  "olive oil",
  "vegetable oil",
  "cooking oil",
  "water",
  "tap water",
]);

/**
 * Generates or derives the next night's meal options based on the newly depleted pantry inventory.
 */
export function getNextNightMealOptions(
  plan: ThreeNightPlan,
  depletedPantry: PantryItem[],
  servings = 2,
  equipment: string[] = ["Stovetop"],
): DishConcept {
  const nextNight = plan.nights[plan.activeNightIndex];
  if (!nextNight) {
    return generatePantryAwareFallback(
      depletedPantry,
      servings,
      equipment,
      "staples",
      "Any / Auto",
      [],
    );
  }

  // Check if current planned dish ingredients are still supported by depleted pantry
  const dishIngredients = (
    nextNight.dish.tiers?.basic?.ingredients ||
    nextNight.dish.tiers?.lazy?.ingredients ||
    nextNight.dish.tiers?.chef?.ingredients ||
    []
  ).map((i) => cleanName(i.name));

  // Filter out standard assumed staples so their absence in depletedPantry does not invalidate the plan
  const nonStapleRequired = dishIngredients.filter(
    (req) => !ASSUMED_STAPLES.has(req) && !Array.from(ASSUMED_STAPLES).some((s) => req.includes(s)),
  );

  const hasRequired =
    nonStapleRequired.length === 0 ||
    nonStapleRequired.every((req) => depletedPantry.some((p) => isIngredientMatch(p.name, req)));

  if (hasRequired && nextNight.dish) {
    return nextNight.dish;
  }

  // If newly depleted pantry lacks ingredients for previously projected dish, dynamically regenerate
  const completedNights = plan.nights.filter((n) => n.isCompleted);
  const previousTitles = completedNights.map((n) => n.dish.title);
  const previousFlavors = completedNights.map((n) => n.dish.flavorProfile || "").filter(Boolean);
  const previousArchetypes = completedNights
    .map((n) => n.archetype || n.dish.archetype || "")
    .filter(Boolean);
  const updatedDish = generatePantryAwareFallback(
    depletedPantry.length > 0 ? depletedPantry : plan.pantryItemsSnapshot,
    servings,
    equipment,
    "staples",
    "Any / Auto",
    previousTitles,
    previousFlavors,
    plan.vibe || "Balanced & Zero-Waste",
    [],
    [],
    previousArchetypes,
  );

  return updatedDish;
}

/**
 * Marks a specific night completed in the multi-night plan arc, computes
 * sequential pantry inventory depletion, and advances the active night pointer.
 */
export function completePlanNight(
  plan: ThreeNightPlan,
  nightNumber: 1 | 2 | 3,
  usedIngredients?: string[],
  currentPantry?: PantryItem[],
): {
  updatedPlan: ThreeNightPlan;
  depletedPantry: PantryItem[];
  nextNightDish: DishConcept | null;
  depletionRecord: SequentialDepletionStep;
} {
  const targetNight = plan.nights.find((n) => n.nightNumber === nightNumber);
  const now = new Date().toISOString();

  const ingredientsUsedThisNight =
    usedIngredients && usedIngredients.length > 0
      ? usedIngredients
      : targetNight?.ingredientsUsed || [];

  const basePantry =
    currentPantry ||
    deductPantryInventory(
      plan.pantryItemsSnapshot,
      plan.nights
        .filter((n) => n.isCompleted && n.nightNumber !== nightNumber)
        .flatMap((n) => n.ingredientsUsed || []),
    );
  const depletedPantry = deductPantryInventory(basePantry, ingredientsUsedThisNight);

  const updatedNights: PlannedNight[] = plan.nights.map((n) => {
    if (n.nightNumber === nightNumber) {
      return {
        ...n,
        isCompleted: true,
        completedAt: now,
        ingredientsUsed: ingredientsUsedThisNight,
      };
    }
    return n;
  });

  const nextUncompletedIdx = updatedNights.findIndex((n) => !n.isCompleted);
  const isFinished = nextUncompletedIdx === -1;
  const activeNightIndex = isFinished ? updatedNights.length - 1 : nextUncompletedIdx;
  const completedCount = updatedNights.filter((n) => n.isCompleted).length;

  const updatedPlan: ThreeNightPlan = {
    ...plan,
    nights: updatedNights,
    activeNightIndex,
    status: isFinished ? "completed" : "in_progress",
    depletionPercent: Math.round((completedCount / updatedNights.length) * 100),
  };

  const remainingNames = depletedPantry.map((p) => p.name);
  const depletionRecord: SequentialDepletionStep = {
    nightNumber,
    dishTitle: targetNight?.dish.title || `Night ${nightNumber}`,
    depletedIngredients: ingredientsUsedThisNight,
    remainingIngredients: remainingNames,
    completedAt: now,
  };

  const nextNightDish = isFinished ? null : getNextNightMealOptions(updatedPlan, depletedPantry);

  return {
    updatedPlan,
    depletedPantry,
    nextNightDish,
    depletionRecord,
  };
}

/**
 * Handles end-to-end multi-night depletion when a CookSession completes (SESSION_COMPLETE).
 * Automatically extracts used items, deducts them from active pantry inventory, and
 * updates multi-night plan progress and sequential depletion records.
 */
export function handleSessionCompletionDepletion(
  session: CookSession,
  activePantry: PantryItem[],
  usedIngredientsOverride?: string[],
): {
  updatedSession: CookSession;
  updatedPantry: PantryItem[];
  updatedPlan: ThreeNightPlan | null;
} {
  const now = new Date().toISOString();

  // 1. Determine used ingredients
  let used: string[] = [];
  if (usedIngredientsOverride && usedIngredientsOverride.length > 0) {
    used = usedIngredientsOverride;
  } else if (session.pantryDepletions && Object.keys(session.pantryDepletions).length > 0) {
    used = Object.entries(session.pantryDepletions)
      .filter(([_, status]) => status === "all")
      .map(([id]) => id);
  }

  // Fallback to active dish ingredients if depletions not explicitly marked
  if (used.length === 0 && session.dishSnapshot) {
    const tier =
      session.dishSnapshot.tiers?.[session.activeTier] ||
      session.dishSnapshot.tiers?.basic ||
      session.dishSnapshot.tiers?.lazy;
    if (tier?.ingredients) {
      used = tier.ingredients.map((i: { name: string }) => i.name);
    }
  }

  // 2. Deduct from active pantry inventory
  const updatedPantry = deductPantryInventory(activePantry, used);

  // 3. Update multi-night plan if arc is active
  let updatedPlan: ThreeNightPlan | null = session.activePlan || null;
  const sequentialDepletion = session.sequentialDepletion ? [...session.sequentialDepletion] : [];
  let nextNightIndex = session.activeNightIndex ?? updatedPlan?.activeNightIndex ?? 0;

  if (
    updatedPlan &&
    (updatedPlan.status === "in_progress" || updatedPlan.nights.some((n) => !n.isCompleted))
  ) {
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

    // 3. Check nextNightIndex if that specific night is still uncompleted
    if (!currentNight && nextNightIndex >= 0 && nextNightIndex < updatedPlan.nights.length) {
      const candidate = updatedPlan.nights[nextNightIndex];
      if (candidate && !candidate.isCompleted) {
        currentNight = candidate;
      }
    }

    // 4. Fallback to the earliest uncompleted night in sequence
    if (!currentNight) {
      currentNight = updatedPlan.nights.find((n) => !n.isCompleted);
    }

    if (currentNight && !currentNight.isCompleted) {
      const completion = completePlanNight(
        updatedPlan,
        currentNight.nightNumber,
        used,
        activePantry,
      );
      updatedPlan = completion.updatedPlan;
      nextNightIndex = updatedPlan.activeNightIndex;
      sequentialDepletion.push(completion.depletionRecord);
    }
  }

  const updatedSession: CookSession = {
    ...session,
    currentState: "COMPLETE",
    activePlan: updatedPlan,
    activeNightIndex: nextNightIndex,
    sequentialDepletion,
    lastKnownStateAt: now,
  };

  return {
    updatedSession,
    updatedPantry,
    updatedPlan,
  };
}
