import { TierData, DishConcept, VerifiedIngredient, CookingStep } from "./types";
import { parseQuantityNumber } from "./feasibilityAudit";
import { calculateTierNutrition } from "./nutritionCalculator";

export type CulinaryScalingCategory = "linear" | "spice" | "salt" | "leavening";

const SPICE_KEYWORDS = [
  "chili",
  "cayenne",
  "cumin",
  "paprika",
  "curry",
  "cinnamon",
  "nutmeg",
  "clove",
  "cloves",
  "ginger",
  "black pepper",
  "white pepper",
  "crushed red pepper",
  "pepper flakes",
  "turmeric",
  "cardamom",
  "coriander",
  "fennel seed",
  "allspice",
  "garam masala",
  "star anise",
  "szechuan",
  "garlic powder",
  "onion powder",
  "oregano",
  "thyme",
  "rosemary",
];

const SALT_KEYWORDS = [
  "salt",
  "sea salt",
  "kosher salt",
  "table salt",
  "soy sauce",
  "fish sauce",
  "tamari",
  "anchovy",
];

const LEAVENING_KEYWORDS = [
  "baking powder",
  "baking soda",
  "active dry yeast",
  "instant yeast",
  "yeast",
  "cream of tartar",
];

/**
 * Classifies an ingredient into its physical culinary scaling category.
 */
export function classifyIngredientScaling(name: string): CulinaryScalingCategory {
  if (!name || typeof name !== "string") return "linear";
  const lower = name.toLowerCase().trim();

  // Salt & salty liquid seasonings
  if (SALT_KEYWORDS.some((s) => lower === s || lower.includes(s))) {
    return "salt";
  }

  // Leavening agents
  if (LEAVENING_KEYWORDS.some((l) => lower === l || lower.includes(l))) {
    return "leavening";
  }

  // Guard: Sweet and bell peppers are vegetables (linear), not pungent spices
  if (lower.includes("bell pepper") || lower.includes("sweet pepper")) {
    return "linear";
  }

  // Pungent spices & aromatics
  if (
    lower === "pepper" ||
    lower.includes("ground pepper") ||
    SPICE_KEYWORDS.some((sp) => lower === sp || lower.includes(sp))
  ) {
    return "spice";
  }

  return "linear";
}

/**
 * Computes the scaling factor for an ingredient category.
 * Sub-linear physics scaling:
 * - Spices: 0.75-0.85x of linear scaling for >2x batches
 * - Salt: 0.75-0.9x of linear scaling for >2x batches
 * - Leavening: 0.8-0.9x of linear scaling for >2x batches
 * - Linear: 1.0x (proteins, carbs, vegetables, liquids)
 */
export function getCulinaryScalingFactor(
  factor: number,
  category: CulinaryScalingCategory,
): number {
  if (factor <= 1) {
    return factor;
  }

  // Continuous monotonic power curve for all factor > 1 (no piecewise jump at factor = 2)
  switch (category) {
    case "spice":
      return Math.pow(factor, 0.8);
    case "salt":
    case "leavening":
      return Math.pow(factor, 0.86);
    case "linear":
    default:
      return factor;
  }
}

/**
 * Detects if a step instruction is an immersion boiling / blanching technique.
 * In immersion boiling (e.g. pasta, noodles, rice, boiling eggs, blanching),
 * cook times are invariant (1.0x factor) because water temperature remains constant at 100°C.
 */
export function isImmersionBoilingStep(text: string): boolean {
  if (!text || typeof text !== "string") return false;
  const lower = text.toLowerCase();
  const hasBoil = /\b(?:boil|boiling|blanch|blanching)\b/i.test(lower);
  const hasStarchOrEgg =
    /\b(?:pasta|spaghetti|penne|rigatoni|fettuccine|linguine|macaroni|noodle|noodles|ramen|rice|egg|eggs)\b/i.test(
      lower,
    );
  return hasBoil || (/\b(?:simmer)\b/i.test(lower) && hasStarchOrEgg);
}

/**
 * Scales cook time sub-linearly based on pan thermal mass and surface area transfer.
 * For immersion boiling (pasta, noodles, rice, eggs, blanching), cook time is invariant (1.0x).
 */
export function scaleCookTime(baseSeconds: number, factor: number, isBoiling = false): number {
  if (!baseSeconds || baseSeconds <= 0 || factor === 1 || isBoiling) return baseSeconds;
  // Cook times scale sub-linearly with power ~0.35
  const scaled = Math.round(baseSeconds * Math.pow(factor, 0.35));
  // Round to nearest 15 or 30 seconds for culinary practicality
  return Math.max(15, Math.round(scaled / 15) * 15);
}

/**
 * Scales cook time in minutes sub-linearly.
 * For immersion boiling (pasta, noodles, rice, eggs, blanching), cook time is invariant (1.0x).
 */
export function scaleCookTimeMinutes(
  baseMinutes: number,
  factor: number,
  isBoiling = false,
): number {
  if (!baseMinutes || baseMinutes <= 0 || factor === 1 || isBoiling) return baseMinutes;
  const scaled = Math.round(baseMinutes * Math.pow(factor, 0.35));
  return Math.max(1, scaled);
}

/**
 * Parses numeric amount and scales according to category physics.
 */
export function scaleIngredientAmount(
  amountStr: string,
  factor: number,
  category: CulinaryScalingCategory = "linear",
): string {
  if (!amountStr || factor === 1) return amountStr;
  const trimmed = amountStr.trim();
  if (trimmed.toLowerCase() === "to taste" || trimmed.toLowerCase() === "a pinch") {
    return amountStr;
  }

  // Match mixed fractions, simple fractions, decimals with trailing unit
  const match = trimmed.match(/^([\d\s.,/]+?)\s*([a-zA-Z]+.*)?$/);
  if (!match || !match[1]) return amountStr;

  const originalValue = parseQuantityNumber(match[1]);
  if (originalValue === null || isNaN(originalValue) || originalValue <= 0) return amountStr;

  const effectiveFactor = getCulinaryScalingFactor(factor, category);
  const scaledValue = originalValue * effectiveFactor;
  const unit = (match[2] || "").trim();

  // Format nicely
  let formattedNumber: string;
  if (scaledValue >= 100) {
    formattedNumber = String(Math.round(scaledValue));
  } else if (scaledValue >= 10) {
    formattedNumber = String(Math.round(scaledValue * 10) / 10);
  } else {
    formattedNumber = String(Math.round(scaledValue * 100) / 100);
  }

  return unit ? `${formattedNumber} ${unit}`.trim() : formattedNumber;
}

/**
 * Scales step instruction text numbers that match bold ingredient syntax.
 */
export function scaleStepInstruction(
  instruction: string,
  factor: number,
  ingredients: VerifiedIngredient[],
  isBoiling = false,
): string {
  if (!instruction || factor === 1) return instruction;

  return instruction.replace(/\*\*([^*]+)\*\*/g, (fullMatch, innerText) => {
    // 1. Check if innerText is a pure time measurement: e.g. "8 minutes", "30 seconds", "1 hr"
    const timeMatch = innerText.match(
      /^([\d\s.,/]+?)\s*(min|mins|minutes?|sec|secs|seconds?|hours?|hrs?)\b$/i,
    );
    if (timeMatch && timeMatch[1] && timeMatch[2]) {
      if (isBoiling) {
        // Immersion boiling cook time is invariant
        return fullMatch;
      }
      const numVal = parseQuantityNumber(timeMatch[1]);
      if (numVal !== null) {
        const unit = timeMatch[2];
        const unitLower = unit.toLowerCase();
        const scaledTime = unitLower.startsWith("s")
          ? scaleCookTime(numVal, factor, false)
          : scaleCookTimeMinutes(numVal, factor, false);
        return `**${scaledTime} ${unit}**`;
      }
      return fullMatch;
    }

    // 2. Check if innerText contains amount and ingredient name: e.g. "300g chicken" or "1 1/2 cups flour" or "1 tbsp cooking oil"
    const splitMatch = innerText.match(
      /^([\d\s.,/]+(?:\s*(?:oz|g|kg|ml|l|tbsp|tsp|cup|cups|cloves?|slices?|pinch|pinches|can|cans|pieces?|pcs))?)\s+(.*)/i,
    );
    if (splitMatch && splitMatch[1] && splitMatch[2]) {
      const amountPart = splitMatch[1].trim();
      const namePart = splitMatch[2].trim();
      // Guard against time units being treated as ingredient names
      if (!/^(?:min|mins|minutes?|sec|secs|seconds?|hours?|hrs?)$/i.test(namePart)) {
        const category = classifyIngredientScaling(namePart);
        const scaledAmount = scaleIngredientAmount(amountPart, factor, category);
        return `**${scaledAmount} ${namePart}**`;
      }
    }

    // 3. Check if innerText is pure measurement (e.g. "300g", "1 1/2 cups")
    const numMatch = innerText.match(/^([\d\s.,/]+?)\s*([a-zA-Z]+.*)?$/);
    if (numMatch && numMatch[1]) {
      const numVal = parseQuantityNumber(numMatch[1]);
      if (numVal !== null) {
        const scaledAmount = scaleIngredientAmount(innerText, factor, "linear");
        return `**${scaledAmount}**`;
      }
    }

    return fullMatch;
  });
}

/**
 * Scales a tier's ingredients, cook times, and steps according to target servings.
 */
export function scaleTier(tier: TierData, targetServings: number, baseServings = 2): TierData {
  if (!tier || targetServings <= 0 || baseServings <= 0) return tier;
  const factor = targetServings / baseServings;
  if (factor === 1) return tier;

  const scaledIngredients = (tier.ingredients || []).map((ing) => {
    const category = classifyIngredientScaling(ing.name);
    const scaledAmount = scaleIngredientAmount(ing.amount, factor, category);
    return {
      ...ing,
      amount: scaledAmount,
    };
  });

  let allStepsBoiling = (tier.steps?.length || 0) > 0;
  const scaledSteps = (tier.steps || []).map((step) => {
    const isBoiling = isImmersionBoilingStep(step.instruction);
    if (!isBoiling) allStepsBoiling = false;
    const scaledSeconds: number | null = step.timerSeconds
      ? scaleCookTime(step.timerSeconds, factor, isBoiling)
      : (step.timerSeconds ?? null);
    const scaledText = scaleStepInstruction(step.instruction, factor, scaledIngredients, isBoiling);
    return {
      ...step,
      instruction: scaledText,
      timerSeconds: scaledSeconds,
    };
  });

  const scaledMinutes = scaleCookTimeMinutes(tier.timeMinutes || 20, factor, allStepsBoiling);
  const scaledNutrition = calculateTierNutrition(scaledIngredients, targetServings, tier.id);

  return {
    ...tier,
    timeMinutes: scaledMinutes,
    timeEstimate: `${scaledMinutes} min`,
    ingredients: scaledIngredients,
    steps: scaledSteps,
    nutrition: scaledNutrition,
  };
}

/**
 * Scales a full DishConcept and all its tiers to the desired servings.
 */
export function scaleDishConcept(
  dish: DishConcept,
  targetServings: number,
  baseServings = 2,
): DishConcept {
  if (!dish || targetServings <= 0) return dish;
  const actualBase = dish.servings || baseServings || 2;
  const factor = targetServings / actualBase;
  if (factor === 1 && dish.servings === targetServings) return dish;

  const newDish: DishConcept = JSON.parse(JSON.stringify(dish));
  newDish.servings = targetServings;

  if (newDish.tiers) {
    if (newDish.tiers.lazy) {
      newDish.tiers.lazy = scaleTier(newDish.tiers.lazy, targetServings, actualBase);
    }
    if (newDish.tiers.basic) {
      newDish.tiers.basic = scaleTier(newDish.tiers.basic, targetServings, actualBase);
    }
    if (newDish.tiers.chef) {
      newDish.tiers.chef = scaleTier(newDish.tiers.chef, targetServings, actualBase);
    }
  }

  // Scale missingAccents amounts if present
  if (Array.isArray(newDish.missingAccents)) {
    newDish.missingAccents = newDish.missingAccents.map((acc) => {
      const category = classifyIngredientScaling(acc.name);
      return {
        ...acc,
        amount: scaleIngredientAmount(acc.amount, factor, category),
      };
    });
  }

  return newDish;
}
