/**
 * "Cook Once, Morph Twice" Rollover Architecture Engine (Phase 2 Culinary Moat)
 *
 * Unlike generic leftover scaling ("eat the exact same soggy curry twice"), this engine:
 * 1. Detects batchable neutral proteins & grains/starches (strictly excluding delicate seafood).
 * 2. Doubles ONLY the base ingredient on Night 1 and injects an explicit `isRolloverReserve` step
 *    strictly BEFORE saucing, glazing, or deglazing—reserving a clean, un-sauced cooked base.
 * 3. Warns against pan-crowding (steaming instead of Maillard browning) when doubled protein > 600g.
 * 4. Enforces USDA 72-hour leftover refrigerator safety limits (`expiresAt`) and mandatory
 *    74°C (165°F) reheating safety gates (`REHEAT_SAFETY_GATE`) across ALL 3 tiers (Lazy, Basic, Chef).
 * 5. Synthesizes an 8–10 minute contrasting flavor-profile Morph Dish for tomorrow night.
 */

import {
  type CookingStep,
  type DishConcept,
  type FlavorProfile,
  type PantryItem,
  type RolloverStagingMeta,
  type TierData,
  type TierId,
  type VerifiedIngredient,
} from "./types";
import type { PlannedNight, ThreeNightPlan } from "./fridgePlanTypes";
import { REHEAT_SAFETY_CHECK, REHEAT_SAFETY_GATE } from "./dinnerRescueEngine";
import { isRolloverExpired, ROLLOVER_EXPIRY_HOURS } from "./perishabilityEngine";
import { estimateIngredientGrams } from "./wasteLedgerEngine";
import { resolveEnglishCanonicalIngredient } from "@/lib/i18n/culinaryDictionary";
import {
  isColdEmulsionOrDipSauce,
  isFreshSaladOrCoolItem,
  isMeltingOrSoftCheese,
} from "./engine/cookingDag";
import { isIngredientMatch } from "./ingredientMatcher";
import { stepsToStepNodes } from "./postRecoveryEngine";
import { calculateTierNutrition } from "./nutritionCalculator";

export interface RolloverCandidate {
  rawIngredientName: string;
  originalAmount: string;
  doubledAmount: string;
  reservedCookedName: string;
  reservedAmount: string;
  baseCategory: "protein" | "grain_starch";
  doubledGrams: number;
  panCrowdingBatched: boolean;
  targetMorphHeadline: string;
}

export interface RolloverSafetyResult {
  safe: boolean;
  hoursElapsed: number;
  hoursRemaining: number;
  reason?: string | undefined;
}

const SEAFOOD_EXCLUSION_PATTERNS =
  /\b(salmon|fish|cod|tilapia|halibut|trout|tuna|shrimp|prawn|prawns|scallop|scallops|mussel|clam|crab|lobster|seafood)\b/i;

const BATCHABLE_PROTEIN_PATTERNS =
  /\b(chicken|turkey|beef|steak|sirloin|chuck|pork|tenderloin|sausage|tofu|tempeh|chickpea|chickpeas|beans|black beans|white beans|lentils)\b/i;

const BATCHABLE_GRAIN_STARCH_PATTERNS =
  /\b(rice|jasmine rice|basmati rice|brown rice|quinoa|farro|couscous|barley|potato|potatoes|sweet potato|sweet potatoes|pasta|penne|rigatoni|fusilli|noodles)\b/i;

const SAUCE_OR_FINISH_STEP_PATTERNS =
  /\b(sauce|glaze|deglaze|simmer in|pour in|stir in.*(?:cream|soy|sauce|vinegar|lemon|lime|pesto|cheese|parmesan|butter|tomato)|toss with|coat|finish with|garnish|plate|serve)\b/i;

const SEAR_OR_COOK_BASE_PATTERNS =
  /\b(sear|brown|saute|sauté|cook|fry|roast|bake|boil|simmer|steam)\b/i;

function canonicalizeName(raw: string): string {
  const resolved = resolveEnglishCanonicalIngredient(raw);
  return (resolved || raw).trim();
}

/**
 * Scales a human-readable amount string by `multiplier` (e.g. "250g" -> "500g", "1 cup" -> "2 cups").
 */
export function scaleAmountString(amount: string | undefined, multiplier: number): string {
  const trimmed = (amount || "").trim();
  if (!trimmed || /^(to taste|some|as needed|required|по вкусу|nach geschmack)$/i.test(trimmed)) {
    return `${multiplier}x`;
  }

  const numMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*(.*)$/);
  if (numMatch && numMatch[1]) {
    const baseVal = parseFloat(numMatch[1]);
    const rawUnit = (numMatch[2] || "").trim();
    if (Number.isFinite(baseVal) && baseVal > 0) {
      const scaled = Math.round(baseVal * multiplier * 100) / 100;
      if (!rawUnit) return String(scaled);
      // Pluralize singular unit if needed (e.g. "1 cup" -> "2 cups")
      if (scaled > 1 && /^(cup|piece|fillet|breast|thigh|can|clove|potato)$/i.test(rawUnit)) {
        const plural = /potato$/i.test(rawUnit) ? `${rawUnit}es` : `${rawUnit}s`;
        return `${scaled} ${plural}`;
      }
      const needsSpace = !/^(g|kg|ml|l|oz|lb)$/i.test(rawUnit);
      return needsSpace ? `${scaled} ${rawUnit}` : `${scaled}${rawUnit}`;
    }
  }

  return `${multiplier}x (${trimmed})`;
}

function buildCookedRolloverLabel(rawName: string, _category: "protein" | "grain_starch"): string {
  const clean = rawName
    .replace(/\b(raw|fresh|uncooked|dry|dried|boneless|skinless)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  const titleCased = clean.replace(/\b\w/g, (ch) => ch.toUpperCase());
  if (/^cooked\b/i.test(titleCased)) {
    return titleCased;
  }
  return `Cooked ${titleCased}`;
}

function pickContrastingMorphIdea(
  dishFlavor: FlavorProfile | undefined,
  dishTitle: string,
  cookedBaseName: string,
): { profile: FlavorProfile; headline: string; styleLabel: string } {
  const lowerTitle = dishTitle.toLowerCase();
  const inferredCurrent: FlavorProfile =
    dishFlavor ||
    (/soy|ginger|teriyaki|sesame|stir[\s-]?fry|asian/i.test(lowerTitle)
      ? "soy-ginger"
      : /taco|fajita|chipotle|lime|mexican|cumin|smoky/i.test(lowerTitle)
        ? "smoky-citrus"
        : /tomato|marinara|pomodoro|arrabbiata/i.test(lowerTitle)
          ? "tomato-acidic"
          : /curry|masala|turmeric|garam/i.test(lowerTitle)
            ? "spiced-curry"
            : "herb-garlic");

  switch (inferredCurrent) {
    case "herb-garlic":
    case "tomato-acidic":
      return {
        profile: "soy-ginger",
        headline: `8-Min Crispy Soy-Ginger ${cookedBaseName} Toss`,
        styleLabel: "High-heat glossy soy-garlic-scallion skillet contrast",
      };
    case "soy-ginger":
      return {
        profile: "smoky-citrus",
        headline: `8-Min Smoky Citrus-Garlic ${cookedBaseName} Skillet`,
        styleLabel: "Charred skillet finish with bright citrus & toasted spice",
      };
    case "smoky-citrus":
    case "spiced-curry":
    default:
      return {
        profile: "herb-garlic",
        headline: `8-Min Lemon-Herb Garlic ${cookedBaseName} Skillet`,
        styleLabel: "Bright Mediterranean pan-toss with crisp garlic & acid",
      };
  }
}

/**
 * Inspects a dish and active pantry to identify whether tonight's base can be safely
 * batch-cooked 2x to stage an 8-minute rollover morph for tomorrow.
 * Strictly excludes delicate seafood and already-cooked rollover leftovers.
 */
export function detectBatchableRolloverCandidate(
  dish: DishConcept | null | undefined,
  pantry: PantryItem[] = [],
): RolloverCandidate | null {
  if (!dish || !dish.tiers) return null;

  const refTier = dish.tiers.basic || dish.tiers.lazy || dish.tiers.chef;
  if (!refTier || !Array.isArray(refTier.ingredients) || refTier.ingredients.length === 0) {
    return null;
  }

  // Do not offer 2x batching on a dish that is ALREADY a leftover/rollover morph!
  if (/morph|leftover|reheat/i.test(dish.title)) {
    return null;
  }

  // Pass 1: Look for batchable non-seafood proteins first (highest culinary ROI)
  // Pass 2: Look for batchable grains/starches
  const passes: Array<{ pattern: RegExp; category: "protein" | "grain_starch" }> = [
    { pattern: BATCHABLE_PROTEIN_PATTERNS, category: "protein" },
    { pattern: BATCHABLE_GRAIN_STARCH_PATTERNS, category: "grain_starch" },
  ];

  for (const pass of passes) {
    for (const ing of refTier.ingredients) {
      const canonical = canonicalizeName(ing.name);
      if (SEAFOOD_EXCLUSION_PATTERNS.test(canonical) || SEAFOOD_EXCLUSION_PATTERNS.test(ing.name)) {
        continue;
      }

      // Skip if matched pantry item is already a cooked rollover
      const matchedPantry = pantry.find((p) => isIngredientMatch(p.name, ing.name));
      if (matchedPantry?.itemState === "cooked_rollover") {
        continue;
      }

      if (pass.pattern.test(canonical) || pass.pattern.test(ing.name)) {
        const originalAmount = ing.amount || (pass.category === "protein" ? "250g" : "180g");
        const doubledAmount = scaleAmountString(originalAmount, 2);
        const singleGrams = estimateIngredientGrams(ing.name, originalAmount);
        const doubledGrams = singleGrams * 2;

        // If pantry has an explicit measurable quantity that is clearly smaller than 1.6x recipe amount,
        // still allow the user to toggle if pantry amount is unspecified or sufficient.
        if (matchedPantry?.amount) {
          const pantryGrams = estimateIngredientGrams(matchedPantry.name, matchedPantry.amount);
          if (pantryGrams > 0 && singleGrams > 0 && pantryGrams < singleGrams * 1.5) {
            continue;
          }
        }

        const reservedCookedName = buildCookedRolloverLabel(canonical || ing.name, pass.category);
        const panCrowdingBatched = pass.category === "protein" && doubledGrams > 600;
        const morph = pickContrastingMorphIdea(dish.flavorProfile, dish.title, reservedCookedName);

        return {
          rawIngredientName: ing.name,
          originalAmount,
          doubledAmount,
          reservedCookedName,
          reservedAmount: originalAmount,
          baseCategory: pass.category,
          doubledGrams,
          panCrowdingBatched,
          targetMorphHeadline: morph.headline,
        };
      }
    }
  }

  return null;
}

function injectRolloverStepIntoTier(tier: TierData, candidate: RolloverCandidate): TierData {
  const updatedIngredients: VerifiedIngredient[] = (tier.ingredients || []).map((ing) => {
    if (isIngredientMatch(ing.name, candidate.rawIngredientName)) {
      const baseAmt = ing.amount || candidate.originalAmount;
      return {
        ...ing,
        amount: scaleAmountString(baseAmt, 2),
      };
    }
    return { ...ing };
  });

  // Remove any previously injected rollover reserve step before re-injecting idempotently
  const cleanSteps = (tier.steps || []).filter((s) => !s.isRolloverReserve).map((s) => ({ ...s }));

  if (cleanSteps.length === 0) {
    return {
      ...tier,
      ingredients: updatedIngredients,
    };
  }

  // Find where base cooking happens and where finishing sauce/glaze/deglaze begins
  let baseCookIdx = -1;
  for (let i = 0; i < cleanSteps.length; i++) {
    const step = cleanSteps[i];
    if (!step) continue;
    if (SEAR_OR_COOK_BASE_PATTERNS.test(step.instruction)) {
      baseCookIdx = i;
      break;
    }
  }
  if (baseCookIdx === -1) baseCookIdx = 0;

  // Apply pan-crowding batch sear protection to the base sear step if protein > 600g
  if (candidate.panCrowdingBatched && cleanSteps[baseCookIdx]) {
    const targetStep = cleanSteps[baseCookIdx]!;
    if (!/2 batches|two batches/i.test(targetStep.instruction)) {
      cleanSteps[baseCookIdx] = {
        ...targetStep,
        instruction: `${targetStep.instruction} (Rollover Batch Physics: Sear the ${candidate.doubledAmount} ${candidate.rawIngredientName} in 2 quick batches so it browns crisp instead of steaming.)`,
      };
    }
  }

  let insertIdx = cleanSteps.length - 1;
  for (let i = baseCookIdx + 1; i < cleanSteps.length; i++) {
    const step = cleanSteps[i];
    if (step && SAUCE_OR_FINISH_STEP_PATTERNS.test(step.instruction)) {
      insertIdx = i;
      break;
    }
  }
  if (insertIdx <= baseCookIdx) {
    insertIdx = Math.min(cleanSteps.length, baseCookIdx + 1);
  }

  const reserveInstruction =
    candidate.baseCategory === "protein"
      ? `Rollover Reserve (Before Saucing): Transfer half of the cooked ${candidate.rawIngredientName} (${candidate.reservedAmount}) into a clean container to cool for tomorrow's 8-min morph. Keep the remaining half in the hot pan for tonight's sauce.`
      : `Rollover Reserve (Before Dressing): Scoop half of the cooked ${candidate.rawIngredientName} (${candidate.reservedAmount}) into an airtight container for tomorrow's 8-min skillet morph before tossing tonight's portion with sauce.`;

  const reserveStep: CookingStep = {
    stepNumber: insertIdx + 1,
    instruction: reserveInstruction,
    phase: "main",
    timerSeconds: 30,
    track: "assembly",
    trackLabel: "Rollover Staging",
    isRolloverReserve: true,
    sensoryCue: {
      type: "sight",
      cueText:
        "Reserved base looks cooked through, un-sauced, and neutral so tomorrow's morph stays crisp.",
    },
  };

  const mergedSteps = [
    ...cleanSteps.slice(0, insertIdx),
    reserveStep,
    ...cleanSteps.slice(insertIdx),
  ].map((s, idx) => ({
    ...s,
    stepNumber: idx + 1,
  }));

  const extraMins = candidate.panCrowdingBatched ? 4 : 2;
  const nextTimeMinutes = (tier.timeMinutes || 20) + extraMins;

  return {
    ...tier,
    timeMinutes: nextTimeMinutes,
    timeEstimate: `${nextTimeMinutes}m`,
    ingredients: updatedIngredients,
    steps: mergedSteps,
    stepNodes: stepsToStepNodes(mergedSteps, updatedIngredients, tier.equipment),
    nutrition: calculateTierNutrition(updatedIngredients, 2),
  };
}

/**
 * Applies "Cook Once, Morph Twice" 2x neutral base staging across all tiers of a dish.
 */
export function applyDoubleBaseRolloverToDish(
  dish: DishConcept,
  pantry: PantryItem[] = [],
): DishConcept {
  if (dish.rolloverStaging) {
    return dish;
  }

  const candidate = detectBatchableRolloverCandidate(dish, pantry);
  if (!candidate) {
    return dish;
  }

  const staging: RolloverStagingMeta = {
    rawIngredientName: candidate.rawIngredientName,
    originalAmount: candidate.originalAmount,
    doubledAmount: candidate.doubledAmount,
    reservedCookedName: candidate.reservedCookedName,
    reservedAmount: candidate.reservedAmount,
    baseCategory: candidate.baseCategory,
    panCrowdingBatched: candidate.panCrowdingBatched,
  };

  return {
    ...dish,
    rolloverStaging: staging,
    tiers: {
      lazy: injectRolloverStepIntoTier(dish.tiers.lazy, candidate),
      basic: injectRolloverStepIntoTier(dish.tiers.basic, candidate),
      chef: injectRolloverStepIntoTier(dish.tiers.chef, candidate),
    },
  };
}

/**
 * Cleanly reverts 2x base staging back to the 1x tonight-only recipe.
 */
export function removeDoubleBaseRolloverFromDish(dish: DishConcept): DishConcept {
  const staging = dish.rolloverStaging;
  if (!staging) return dish;

  const revertTier = (tier: TierData): TierData => {
    const revertedIngredients = (tier.ingredients || []).map((ing) => {
      if (isIngredientMatch(ing.name, staging.rawIngredientName)) {
        return {
          ...ing,
          amount: staging.originalAmount,
        };
      }
      return { ...ing };
    });

    const revertedSteps = (tier.steps || [])
      .filter((s) => !s.isRolloverReserve)
      .map((s, idx) => ({
        ...s,
        stepNumber: idx + 1,
        instruction: s.instruction.replace(/\s*\(Rollover Batch Physics:[^)]*\)/gi, ""),
      }));

    const extraMins = staging.panCrowdingBatched ? 4 : 2;
    const nextTimeMinutes = Math.max(8, (tier.timeMinutes || 20) - extraMins);

    return {
      ...tier,
      timeMinutes: nextTimeMinutes,
      timeEstimate: `${nextTimeMinutes}m`,
      ingredients: revertedIngredients,
      steps: revertedSteps,
      stepNodes: stepsToStepNodes(revertedSteps, revertedIngredients, tier.equipment),
      nutrition: calculateTierNutrition(revertedIngredients, dish.servings || 2),
    };
  };

  const nextDish: DishConcept = {
    ...dish,
    tiers: {
      lazy: revertTier(dish.tiers.lazy),
      basic: revertTier(dish.tiers.basic),
      chef: revertTier(dish.tiers.chef),
    },
  };
  delete nextDish.rolloverStaging;
  return nextDish;
}

/**
 * Creates the staged `cooked_rollover` PantryItem with strict 72-hour USDA expiration metadata.
 */
export function createRolloverPantryItem(
  staging: RolloverStagingMeta,
  sourceDishTitle: string,
  nowMs: number = Date.now(),
): PantryItem {
  const cookedIso = new Date(nowMs).toISOString();
  const expiresIso = new Date(nowMs + ROLLOVER_EXPIRY_HOURS * 3_600_000).toISOString();
  return {
    name: staging.reservedCookedName,
    amount: staging.reservedAmount,
    itemState: "cooked_rollover",
    addedAt: cookedIso,
    cookedAt: cookedIso,
    expiresAt: expiresIso,
    sourceDishTitle,
  };
}

/**
 * Validates USDA 72-hour refrigerator safety window for any `cooked_rollover` pantry item.
 */
export function validateRolloverItemSafety(
  item: PantryItem,
  nowMs: number = Date.now(),
): RolloverSafetyResult {
  if (item.itemState !== "cooked_rollover") {
    return {
      safe: true,
      hoursElapsed: 0,
      hoursRemaining: ROLLOVER_EXPIRY_HOURS,
    };
  }

  const parsedCooked = item.cookedAt
    ? Date.parse(item.cookedAt)
    : item.addedAt
      ? Date.parse(item.addedAt)
      : NaN;
  const cookedAtMs = Number.isNaN(parsedCooked) ? nowMs : parsedCooked;
  const parsedExpires = item.expiresAt ? Date.parse(item.expiresAt) : NaN;
  const expiresAtMs = Number.isNaN(parsedExpires)
    ? cookedAtMs + ROLLOVER_EXPIRY_HOURS * 3_600_000
    : parsedExpires;
  const hoursElapsed = Math.max(0, (nowMs - cookedAtMs) / 3_600_000);
  const hoursRemaining = Math.max(0, (expiresAtMs - nowMs) / 3_600_000);

  if (isRolloverExpired(item, nowMs)) {
    return {
      safe: false,
      hoursElapsed: Math.round(hoursElapsed * 10) / 10,
      hoursRemaining: 0,
      reason: `USDA 72-Hour Leftover Safety Block: "${item.name}" was cooked ${Math.round(hoursElapsed)}h ago (limit ${ROLLOVER_EXPIRY_HOURS}h). Discard instead of reheating.`,
    };
  }

  return {
    safe: true,
    hoursElapsed: Math.round(hoursElapsed * 10) / 10,
    hoursRemaining: Math.round(hoursRemaining * 10) / 10,
  };
}

/**
 * Finds all valid (unexpired) `cooked_rollover` items in the active pantry.
 */
export function getReadyRolloverItems(
  pantry: PantryItem[],
  nowMs: number = Date.now(),
): PantryItem[] {
  return (pantry || []).filter(
    (item) =>
      !item.isInedible &&
      item.itemState === "cooked_rollover" &&
      validateRolloverItemSafety(item, nowMs).safe,
  );
}

/**
 * Generates an instant 8–10 minute contrasting flavor-profile Morph Dish around a staged
 * `cooked_rollover` base. Enforces `REHEAT_SAFETY_GATE` (74°C / 165°F) across ALL 3 tiers.
 */
export function generateEightMinuteMorphDish(
  rolloverItem: PantryItem,
  pantry: PantryItem[] = [],
  servings: number = 2,
  equipment: string[] = ["Stovetop"],
  nowMs: number = Date.now(),
): DishConcept {
  const safety = validateRolloverItemSafety(rolloverItem, nowMs);
  const sourceTitle = rolloverItem.sourceDishTitle || "Yesterday's Dinner";
  const morphMeta = pickContrastingMorphIdea(undefined, sourceTitle, rolloverItem.name);

  // Pick up to 2 crisp/fresh companions from pantry (excluding the rollover item itself and expired items)
  const freshCompanions = pantry
    .filter(
      (p) =>
        !p.isInedible &&
        p.itemState !== "cooked_rollover" &&
        !isIngredientMatch(p.name, rolloverItem.name) &&
        !SEAFOOD_EXCLUSION_PATTERNS.test(p.name),
    )
    .slice(0, 2);

  const baseIng: VerifiedIngredient = {
    name: rolloverItem.name,
    amount: rolloverItem.amount || "250g",
    status: "HAVE",
    substitutes: [],
    portionConfirmed: true,
  };

  const companionIngs: VerifiedIngredient[] = freshCompanions.map((c) => ({
    name: c.name,
    amount: c.amount || "1 cup",
    status: "HAVE",
    substitutes: [],
  }));

  const stapleIngs: VerifiedIngredient[] = [
    { name: "Cooking Oil", amount: "1 tbsp", status: "ASSUMED_STAPLE", substitutes: ["Butter"] },
    { name: "Salt", amount: "to taste", status: "ASSUMED_STAPLE", substitutes: [] },
    { name: "Black Pepper", amount: "to taste", status: "ASSUMED_STAPLE", substitutes: [] },
  ];

  const allIngredients: VerifiedIngredient[] = [baseIng, ...companionIngs, ...stapleIngs];
  const isOffHeatCompanion = (name: string): boolean => {
    const canonName = (resolveEnglishCanonicalIngredient(name) || name).toLowerCase();
    return (
      isMeltingOrSoftCheese(canonName) ||
      isColdEmulsionOrDipSauce(canonName) ||
      isFreshSaladOrCoolItem(canonName) ||
      /\bsalsa\b/i.test(canonName)
    );
  };
  const heatCompanions = companionIngs.filter((c) => !isOffHeatCompanion(c.name));
  const offHeatCompanions = companionIngs.filter((c) => isOffHeatCompanion(c.name));
  const companionText =
    heatCompanions.length > 0
      ? heatCompanions.map((c) => c.name).join(" and ")
      : "crisp cracked pepper and pan aromatics";
  const offHeatFinishSuffix =
    offHeatCompanions.length > 0
      ? `, then fold in **${offHeatCompanions.map((c) => c.name).join(" and ")}** off the heat`
      : "";

  const primaryVessel = equipment.includes("Stovetop") ? "Skillet" : equipment[0] || "Skillet";

  const makeMorphTier = (tierId: TierId): TierData => {
    const timeMinutes = tierId === "lazy" ? 8 : tierId === "basic" ? 9 : 10;
    const steps: CookingStep[] =
      tierId === "lazy"
        ? [
            {
              stepNumber: 1,
              phase: "base",
              instruction: `Heat 1 tbsp oil in a wide ${primaryVessel.toLowerCase()} over medium-high heat until shimmering. Toss in ${companionText} for 90 seconds so edges blister while staying vibrant.`,
              timerSeconds: 90,
              track: "burner_1",
              sensoryCue: {
                type: "sound",
                cueText: "Brisk, lively sizzle as soon as ingredients hit the hot oil.",
              },
            },
            {
              stepNumber: 2,
              phase: "main",
              instruction: `Add ${baseIng.name} (${baseIng.amount}) in an even single layer. Sear and toss vigorously for 3–4 minutes until piping hot and steaming throughout (74°C / 165°F).`,
              timerSeconds: 210,
              track: "burner_1",
              safetyCheck: REHEAT_SAFETY_CHECK,
              safetyGate: REHEAT_SAFETY_GATE,
              sensoryCue: {
                type: "sight",
                cueText:
                  "Edges turn golden-crisp and vigorous steam rises across the entire skillet.",
              },
            },
            {
              stepNumber: 3,
              phase: "finish",
              instruction: `Kill the heat, season boldly with salt and black pepper (${morphMeta.styleLabel.toLowerCase()}), toss 30 seconds to glaze${offHeatFinishSuffix}, and serve immediately.`,
              timerSeconds: 30,
              track: "assembly",
            },
          ]
        : tierId === "basic"
          ? [
              {
                stepNumber: 1,
                phase: "prep",
                instruction: `${heatCompanions.length > 0 ? `Quickly slice or prep ${companionText}` : "Prepare seasoning"} and break up any clumps in ${baseIng.name} so it crisps evenly.`,
                timerSeconds: 60,
                track: "prep",
              },
              {
                stepNumber: 2,
                phase: "base",
                instruction: `Warm 1 tbsp oil in your ${primaryVessel.toLowerCase()} over medium-high heat. Sear ${companionText} for 2 minutes until fragrant and lightly charred at the edges.`,
                timerSeconds: 120,
                track: "burner_1",
                sensoryCue: {
                  type: "smell",
                  cueText: "Toasty savory aroma lifts from the skillet without dark smoke.",
                },
              },
              {
                stepNumber: 3,
                phase: "main",
                instruction: `Fold in ${baseIng.name} (${baseIng.amount}) with a splash of water to create flash steam, then sear undisturbed 2 minutes and toss 2 minutes until internal temp hits 74°C (165°F).`,
                timerSeconds: 240,
                track: "burner_1",
                safetyCheck: REHEAT_SAFETY_CHECK,
                safetyGate: REHEAT_SAFETY_GATE,
                sensoryCue: {
                  type: "touch",
                  cueText:
                    "Center of thickest piece feels piping hot and steams immediately when split.",
                },
              },
              {
                stepNumber: 4,
                phase: "finish",
                instruction: `Pull off burner, season with salt and freshly cracked pepper for ${morphMeta.styleLabel.toLowerCase()}${offHeatFinishSuffix}, and plate hot.`,
                timerSeconds: 30,
                track: "assembly",
              },
            ]
          : [
              {
                stepNumber: 1,
                phase: "prep",
                instruction: `Mise en place: ${heatCompanions.length > 0 ? `cut ${companionText} evenly for crisp searing` : "measure seasonings"} and let ${baseIng.name} sit out briefly while heating the pan.`,
                timerSeconds: 60,
                track: "prep",
              },
              {
                stepNumber: 2,
                phase: "base",
                instruction: `Heat 1 tbsp oil in a heavy ${primaryVessel.toLowerCase()} over high heat until shimmering. Hard-sear ${companionText} for 2 minutes, then push to the perimeter of the pan.`,
                timerSeconds: 120,
                track: "burner_1",
                sensoryCue: {
                  type: "sight",
                  cueText: "Spotty Maillard blistering on the aromatics while keeping crisp snap.",
                },
              },
              {
                stepNumber: 3,
                phase: "main",
                instruction: `Press ${baseIng.name} (${baseIng.amount}) directly onto the bare hot center of the skillet to build a fresh crust, then toss together for 3–4 minutes until 74°C (165°F) throughout.`,
                timerSeconds: 240,
                track: "burner_1",
                safetyCheck: REHEAT_SAFETY_CHECK,
                safetyGate: REHEAT_SAFETY_GATE,
                sensoryCue: {
                  type: "sound",
                  cueText: "Dry, crisp crackle transitions to steady steam across the whole pan.",
                },
              },
              {
                stepNumber: 4,
                phase: "finish",
                instruction: `Deglaze with 1 tbsp water off-heat to emulsify the pan drippings into a glossy coating, season with salt & black pepper${offHeatFinishSuffix}, and plate.`,
                timerSeconds: 60,
                track: "assembly",
              },
            ];

    return {
      id: tierId,
      title:
        tierId === "lazy"
          ? "8-Min Express Skillet Morph"
          : tierId === "basic"
            ? "Crisp Contrasting Morph"
            : "Hard-Seared Glazed Morph",
      badge: tierId === "lazy" ? "8-MIN MORPH" : tierId.toUpperCase(),
      description: `${morphMeta.styleLabel} — transforms ${rolloverItem.name} from "${sourceTitle}" with zero leftover fatigue.`,
      timeMinutes,
      timeEstimate: `${timeMinutes}m`,
      equipment: [primaryVessel],
      keyTechnique: "High-heat dry-skillet re-crisping + 74°C (165°F) steam-through finish",
      cleanupRating: "low",
      ingredients: allIngredients.map((i) => ({ ...i })),
      steps,
      stepNodes: stepsToStepNodes(steps, allIngredients, [primaryVessel]),
      nutrition: calculateTierNutrition(allIngredients, servings),
    };
  };

  const preflightStatus = safety.safe ? "PASS" : "BLOCKED";
  const preflightReasons = safety.safe
    ? []
    : [safety.reason || "Expired cooked rollover base (>72h)."];

  return {
    id: `morph_${Date.now()}`,
    title: morphMeta.headline,
    subtitle: `Cooked once in "${sourceTitle}", morphed into a fresh 8-minute skillet dinner.`,
    flavorProfile: morphMeta.profile,
    vibeTags: ["8-Min Morph", "Zero Leftover Fatigue", "1-Pan"],
    cuisineTag:
      morphMeta.profile === "soy-ginger"
        ? "Asian-Inspired"
        : morphMeta.profile === "smoky-citrus"
          ? "Tex-Mex / Smoky"
          : "Mediterranean",
    archetype: "toss",
    servings,
    estimatedBaseMinutes: 8,
    source: "offline_template",
    provenance: "offline_archetype",
    isHydrated: true,
    hydratedTiers: ["lazy", "basic", "chef"],
    preflight: {
      status: preflightStatus,
      reasons: preflightReasons,
      ingredientTaxonomy: Object.fromEntries(allIngredients.map((i) => [i.name, i.status])),
      unverifiedMissing: [],
      allergenAlerts: [],
      safetyChecks: [REHEAT_SAFETY_CHECK],
      tierFeasibility: {
        lazy: { valid: safety.safe, issues: preflightReasons },
        basic: { valid: safety.safe, issues: preflightReasons },
        chef: { valid: safety.safe, issues: preflightReasons },
      },
    },
    tiers: {
      lazy: makeMorphTier("lazy"),
      basic: makeMorphTier("basic"),
      chef: makeMorphTier("chef"),
    },
  };
}

/**
 * Applies "2x Base Night 1 -> 8m Night 2 Morph" rollover chaining to a 3-Night Plan.
 */
export function applyRolloverMorphToPlan(
  plan: ThreeNightPlan,
  pantry: PantryItem[] = [],
): ThreeNightPlan {
  if (!plan.nights || plan.nights.length < 2) return plan;
  const night1 = plan.nights[0];
  const night2 = plan.nights[1];
  if (!night1 || !night2) return plan;

  const candidate = detectBatchableRolloverCandidate(night1.dish, pantry);
  if (!candidate) return plan;

  const stagedNight1Dish = applyDoubleBaseRolloverToDish(night1.dish, pantry);
  const staging = stagedNight1Dish.rolloverStaging;
  if (!staging) return plan;

  const virtualRolloverItem = createRolloverPantryItem(staging, night1.dish.title);
  const morphNight2Dish = generateEightMinuteMorphDish(
    virtualRolloverItem,
    pantry,
    night2.dish.servings || 2,
    plan.equipment || ["Stovetop"],
  );

  const updatedNight1: PlannedNight = {
    ...night1,
    dish: stagedNight1Dish,
    timeMinutes: stagedNight1Dish.tiers.basic.timeMinutes,
    producesRollover: {
      rawIngredientName: staging.rawIngredientName,
      reservedCookedName: staging.reservedCookedName,
      reservedAmount: staging.reservedAmount,
      targetNight: 2,
    },
    rolloverNote: `Cook 2x ${staging.rawIngredientName} (${staging.doubledAmount}) tonight and reserve ${staging.reservedAmount} un-sauced ${staging.reservedCookedName} before glazing -> unlocks an 8-min Night 2 Morph!`,
    portionDetails: (night1.portionDetails || []).map((p) =>
      isIngredientMatch(p.name, staging.rawIngredientName)
        ? { ...p, amount: staging.doubledAmount }
        : p,
    ),
  };

  const updatedNight2: PlannedNight = {
    ...night2,
    dish: morphNight2Dish,
    timeMinutes: 8,
    archetype: "8-Min Rollover Morph",
    consumesRollover: {
      cookedName: staging.reservedCookedName,
      amount: staging.reservedAmount,
      fromNight: 1,
    },
    rolloverNote: `Consumes ${staging.reservedAmount} ${staging.reservedCookedName} staged from Night 1 in a high-heat contrasting skillet (reheated to 74°C / 165°F).`,
    ingredientsUsed: morphNight2Dish.tiers.basic.ingredients
      .filter((i) => i.status === "HAVE")
      .map((i) => i.name),
    portionDetails: morphNight2Dish.tiers.basic.ingredients
      .filter((i) => i.status === "HAVE")
      .map((i) => ({ name: i.name, amount: i.amount })),
  };

  return {
    ...plan,
    rolloverMorphEnabled: true,
    nights: [updatedNight1, updatedNight2, ...plan.nights.slice(2)],
  };
}
