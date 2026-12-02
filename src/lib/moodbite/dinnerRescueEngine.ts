/**
 * Dinner Rescue Engine
 *
 * High-speed rescue wedge taking an exhausted cook from fridge uncertainty to cooking in under 60 seconds
 * across three core high-frequency rescue scenarios:
 * - Scenario A: "Random protein plus vegetables" (Curated quick-tap proteins & veg, pan-sear / quick-toss, safety gates, 15–25 min)
 * - Scenario B: "Cooked leftover plus one fresh item" (Curated leftovers & fresh, skillet reheat-toss, warm-through protocol, 15 min)
 * - Scenario C: "Food, but nothing forms a meal" (Curated pantry odds/staples, one-pan synthesis, BLOCKED on condiments-only)
 *
 * Provides:
 * - Single best-fit recipe recommendation strictly bounded to 15–25 min
 * - Preflight Trust Contract evaluation (🟢 READY, 🟡 CONDITIONAL, 🔴 BLOCKED)
 * - 1-tap substitute resolution helper (applyRescueSubstitution)
 * - Post-cook inventory depletion reconciliation (reconcileRescueDepletion) with "still_have" retention
 * - Uncertainty tolerance for speech transcripts and unmeasured quantities
 */

import {
  type CookingStep,
  type DishConcept,
  type FlavorProfile,
  type NutritionFacts,
  type PantryItem,
  type PracticalSafetyCheck,
  type SafetyGate,
  type StepNode,
  type TierData,
  type TierId,
  type VerifiedIngredient,
} from "./types";
import {
  cleanName,
  getHardGateStatus,
  getPreflightChecklist,
  getSubstituteSuggestions,
  isQuantityUncertain,
  parseEmbeddedSubstituteAmount,
  resolveSubstituteInDish,
  type HardGateResult,
  type HardGateStatus,
} from "./pantryPreflightEngine";
import {
  annotateTierWithSafety,
  identifyRequiredSafetyChecks,
  STANDARD_SAFETY_GATES,
  STANDARD_SAFETY_RULES,
} from "./foodSafety";
import { stepsToStepNodes } from "./postRecoveryEngine";
import { deductPantryInventory } from "./multiDayPlanner";
import { parseVoiceTranscriptLocally, type IntakeItemReview } from "@/services/pantryIntakeService";
import { reconcileDishWithPantry } from "@/services/recipeService";
import { resolveRecipePortion } from "@/utils/quantityDeduction";
import { calculateTierNutrition } from "./nutritionCalculator";
import { getFallbackSubstitutes } from "./ingredientSubstitutes";
import { generateCulinaryBlueprint } from "./culinaryGraph";
import { solveCosineBridges } from "./engine/flavorVector12D";

// Re-export key contract functions and types for caller convenience
export {
  getHardGateStatus,
  resolveSubstituteInDish,
  isQuantityUncertain,
  parseVoiceTranscriptLocally,
  type HardGateResult,
  type HardGateStatus,
};

import {
  ANIMAL_HAZARDS,
  CARB_REGEX,
  PROTEIN_REGEX,
  REHEAT_SAFETY_CHECK,
  REHEAT_SAFETY_GATE,
  RESCUE_SCENARIOS,
  VEG_REGEX,
  isCondiment,
  isMealBase,
  parseRescueIntake,
  sanitizeDisplayName,
  synthesizeScenarioADish,
  synthesizeScenarioBDish,
  synthesizeScenarioCDish,
  type DinnerRescueRequest,
  type DinnerRescueResult,
  type RescueScenarioId,
} from "./dinnerRescuePlaybooks";

export * from "./dinnerRescuePlaybooks";

// =============================================================================
// Core Dinner Rescue Generation Engine
// =============================================================================

/**
 * Generates exactly ONE best-fit dinner recommendation bounded to 15–25 minutes,
 * along with the auditable Preflight Trust Contract (🟢 READY, 🟡 CONDITIONAL, 🔴 BLOCKED).
 */
export function generateDinnerRescue(request: DinnerRescueRequest): DinnerRescueResult {
  const { declaredItems, combinedPantry, isCondimentsOnly } = parseRescueIntake(request);
  const servings = request.servings || 2;

  // 1. Hard Block: Condiment-only intake in Scenario C (or empty pantry)
  if (isCondimentsOnly || declaredItems.length === 0) {
    const isTotallyEmpty = declaredItems.length === 0 && combinedPantry.length === 0;
    const headline = isTotallyEmpty ? "No Ingredients Entered" : "Missing Meal Base";
    const detail = isTotallyEmpty
      ? "Please select or speak at least one protein, vegetable, or pantry staple to begin."
      : "Missing essential protein or grain base to form a balanced meal. Add eggs, bread, or canned beans to unblock.";

    const blockedGate: HardGateResult = {
      gate: "BLOCKED",
      badgeText: "🔴 BLOCKED",
      headline,
      detail,
      hasInPantrySubstitutes: false,
      missingItemsWithPantrySubs: [],
    };

    // Synthesize placeholder blocked dish
    const dummyDish = synthesizeScenarioCDish(declaredItems, combinedPantry, servings);
    dummyDish.title = isTotallyEmpty ? "Enter Ingredients to Rescue Dinner" : "Meal Base Required";
    dummyDish.subtitle = detail;

    // Attach blocked preflight report
    dummyDish.preflight = {
      status: "BLOCKED",
      reasons: [detail],
      ingredientTaxonomy: {},
      unverifiedMissing: isTotallyEmpty ? ["Base Ingredients"] : ["Protein or Grain Base"],
      allergenAlerts: [],
      safetyChecks: [],
      tierFeasibility: {
        lazy: { valid: false, issues: [detail] },
        basic: { valid: false, issues: [detail] },
        chef: { valid: false, issues: [detail] },
      },
    };

    return {
      recipe: dummyDish,
      recommendedTierId: "lazy",
      timeMinutes: 15,
      preflightGate: blockedGate,
      scenario: request.scenario,
    };
  }

  // 2. Synthesize scenario-specific dish
  let dish: DishConcept;
  let recommendedTierId: "lazy" | "basic";

  switch (request.scenario) {
    case "scenario_a": {
      dish = synthesizeScenarioADish(declaredItems, combinedPantry, servings);
      // For Scenario A raw protein, basic (20m) or lazy (15m)
      recommendedTierId = "basic";
      break;
    }
    case "scenario_b": {
      dish = synthesizeScenarioBDish(declaredItems, combinedPantry, servings);
      recommendedTierId = "lazy";
      break;
    }
    case "scenario_c":
    default: {
      dish = synthesizeScenarioCDish(declaredItems, combinedPantry, servings);
      recommendedTierId = "lazy";
      break;
    }
  }

  // 3. Guarantee 15–25 minute bounding across tiers, appliance adaptation, dynamic nutrition, and safety
  const reqEquipment =
    Array.isArray(request.equipment) && request.equipment.length > 0
      ? request.equipment
      : undefined;
  const isAirFryerOnly = Boolean(
    reqEquipment && reqEquipment.length === 1 && /air\s*fryer/i.test(reqEquipment[0] || ""),
  );
  const isOvenOnly = Boolean(
    reqEquipment && reqEquipment.length === 1 && /oven|sheet\s*pan/i.test(reqEquipment[0] || ""),
  );

  const adaptRescueStepForAppliance = (inst: string): string => {
    if (isAirFryerOnly) {
      return inst
        .replace(
          /Heat (?:a )?(?:large |wide )?(?:skillet|pan|pot) over (?:medium-high|high|medium) heat[^.]*\./gi,
          "Preheat the air fryer to 200°C (400°F) and lightly oil the basket.",
        )
        .replace(
          /\bIn a (?:large |wide )?(?:skillet|pan)\b/gi,
          "In the air fryer basket at 200°C (400°F)",
        )
        .replace(/\bsear\b/gi, "air-fry")
        .replace(/\bsauté\b/gi, "roast")
        .replace(/\bin the (?:skillet|pan|pot)\b/gi, "in the air fryer basket")
        .replace(/\bto the (?:skillet|pan|pot)\b/gi, "to the air fryer basket")
        .replace(/\bacross the whole skillet\b/gi, "throughout the air fryer basket");
    }
    if (isOvenOnly) {
      return inst
        .replace(
          /Heat (?:a )?(?:large |wide )?(?:skillet|pan|pot) over (?:medium-high|high|medium) heat[^.]*\./gi,
          "Preheat oven to 220°C (425°F) and lightly oil a sheet pan.",
        )
        .replace(/\bIn a (?:large |wide )?(?:skillet|pan)\b/gi, "On the sheet pan at 220°C (425°F)")
        .replace(/\bsear\b/gi, "roast")
        .replace(/\bsauté\b/gi, "roast")
        .replace(/\bin the (?:skillet|pan|pot)\b/gi, "on the sheet pan")
        .replace(/\bto the (?:skillet|pan|pot)\b/gi, "to the sheet pan")
        .replace(/\bacross the whole skillet\b/gi, "across the sheet pan");
    }
    return inst;
  };

  if (isAirFryerOnly && !dish.title.toLowerCase().includes("air fryer")) {
    dish.title = `Air Fryer ${dish.title.replace(/^Skillet\s+/i, "")}`;
  } else if (isOvenOnly && !/sheet-pan|oven/i.test(dish.title)) {
    dish.title = `Sheet-Pan ${dish.title.replace(/^Skillet\s+/i, "")}`;
  }

  (["lazy", "basic", "chef"] as const).forEach((tierKey) => {
    const tier = dish.tiers[tierKey];
    if (!tier) return;

    // Strictly clamp timeMinutes within 15–25 min
    tier.timeMinutes = Math.min(25, Math.max(15, tier.timeMinutes));
    tier.timeEstimate = `${tier.timeMinutes} min`;

    if (isAirFryerOnly) {
      tier.equipment = ["Air Fryer"];
      tier.steps = tier.steps.map((s) => ({
        ...s,
        instruction: adaptRescueStepForAppliance(s.instruction),
      }));
    } else if (isOvenOnly && reqEquipment) {
      tier.equipment = [reqEquipment[0]!];
      tier.steps = tier.steps.map((s) => ({
        ...s,
        instruction: adaptRescueStepForAppliance(s.instruction),
      }));
    }
  });

  // 4. Reconcile with pantry using staples strictness
  const reconciledDish = reconcileDishWithPantry(dish, combinedPantry, "staples", reqEquipment);

  // Attach Culinary Graph flavor vector, pairing coherence & structural binding (cap items for sub-10ms O(N^2) coherence on 150+ pill stress inputs)
  const activeItemsForGraph = (combinedPantry.length > 0 ? combinedPantry : declaredItems).slice(
    0,
    10,
  );
  const blueprint = generateCulinaryBlueprint(
    activeItemsForGraph,
    "staples",
    reconciledDish.archetype || "pan-sear",
  );
  const bridgeAnalysis = solveCosineBridges(activeItemsForGraph, {
    archetype: reconciledDish.archetype || "pan-sear",
    strictness: "staples",
    maxBridges: 3,
  });
  reconciledDish.flavorVector = blueprint.flavorVector;
  reconciledDish.pairingCoherence = blueprint.pairingCoherence;
  reconciledDish.bindingReport = blueprint.structuralBinding;
  reconciledDish.keyFlavorAnchor =
    bridgeAnalysis.primaryAnchorSummary || blueprint.flavorDeficitTriage;
  if (!reconciledDish.missingAccents || reconciledDish.missingAccents.length === 0) {
    reconciledDish.missingAccents = bridgeAnalysis.recommendedAccents;
  }

  // Re-verify safety gates and regenerate stepNodes post-reconciliation
  (["lazy", "basic", "chef"] as const).forEach((tierKey) => {
    const tier = reconciledDish.tiers?.[tierKey];
    if (!tier || !Array.isArray(tier.steps)) return;

    if (request.scenario === "scenario_b") {
      const reheatStep = tier.steps.find(
        (s) =>
          s.safetyGate?.hazard === "reheating" ||
          /74\s*°?\s*C|165\s*°?\s*F|piping hot|steaming/i.test(s.instruction) ||
          s.stepNumber === (tierKey === "lazy" ? 2 : 3),
      );
      if (reheatStep) {
        reheatStep.safetyGate = REHEAT_SAFETY_GATE;
        reheatStep.safetyCheck = REHEAT_SAFETY_CHECK;
      }
      // Scrub any spurious animal hazard gates from non-reheat steps
      tier.steps.forEach((step) => {
        if (step !== reheatStep) {
          if (step.safetyGate && ANIMAL_HAZARDS.has(step.safetyGate.hazard)) {
            delete step.safetyGate;
          }
          if (
            step.safetyCheck &&
            step.safetyCheck.appliesTo !== "reheating" &&
            step.safetyCheck.appliesTo !== "egg"
          ) {
            delete step.safetyCheck;
          }
        }
      });
    }

    tier.nutrition = calculateTierNutrition(tier.ingredients || [], servings, tierKey);
    tier.stepNodes = stepsToStepNodes(tier.steps, tier.ingredients);
  });

  // Enforce Preflight Trust Contract safety checks for Scenario B
  if (request.scenario === "scenario_b" && reconciledDish.preflight) {
    reconciledDish.preflight.safetyChecks = [REHEAT_SAFETY_CHECK];
  }

  // 5. Evaluate the Preflight Trust Contract
  const preflightGate = getHardGateStatus(
    reconciledDish,
    recommendedTierId,
    combinedPantry,
    "staples",
  );

  // Recommended tier cooking time bounded within 15–25 min
  const rawMinutes = reconciledDish.tiers?.[recommendedTierId]?.timeMinutes || 15;
  const timeMinutes = Math.min(25, Math.max(15, rawMinutes));

  // Store metadata on dish for downstream components
  reconciledDish.recommendedTierId = recommendedTierId;
  reconciledDish.scenario = request.scenario;
  if (reqEquipment) {
    reconciledDish.equipment = reqEquipment;
  }

  return {
    recipe: reconciledDish,
    recommendedTierId,
    timeMinutes,
    preflightGate,
    scenario: request.scenario,
  };
}

// =============================================================================
// 1-Tap Substitute Resolution Helper
// =============================================================================

/**
 * Resolves an in-pantry substitute in 1 tap, updating ingredient lists, cooking steps,
 * dynamic nutrition, culinary graph metadata, and re-evaluating the Preflight Trust Contract
 * (transitioning CONDITIONAL -> READY).
 */
export function applyRescueSubstitution(
  dish: DishConcept,
  oldName: string,
  newName: string,
  pantry: PantryItem[] = [],
): DinnerRescueResult {
  // Parse optional embedded amount in substitute pill (e.g. "Firm Tofu (250g)"),
  // preserving descriptive parentheticals like "Tofu (Firm / [Organic])".
  const { cleanSubName, parsedSubAmount: rawParsedAmount } = parseEmbeddedSubstituteAmount(newName);
  const parsedSubAmount = rawParsedAmount || undefined;

  // 1. Resolve substitute in dish across all tiers and instructions
  const updatedDish = resolveSubstituteInDish(dish, oldName, newName);

  // 2. Ensure substitute is present in the pantry view if not already
  const cleanNew = cleanName(cleanSubName);
  const updatedPantry = pantry.some((p) => cleanName(p.name) === cleanNew)
    ? pantry
    : [...pantry, { name: cleanSubName, ...(parsedSubAmount ? { amount: parsedSubAmount } : {}) }];

  // 3. Reconcile dish with updated pantry
  const savedEquipment: string[] | undefined = dish.equipment;
  const reconciledDish = reconcileDishWithPantry(
    updatedDish,
    updatedPantry,
    "staples",
    savedEquipment,
  );

  // Update dish title and descriptions if oldName is present
  const escapedOld = oldName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const oldRegex = new RegExp(escapedOld, "gi");
  if (reconciledDish.title) {
    reconciledDish.title = reconciledDish.title.replace(oldRegex, cleanSubName);
  }
  if (reconciledDish.subtitle) {
    reconciledDish.subtitle = reconciledDish.subtitle.replace(oldRegex, cleanSubName);
  }
  if (reconciledDish.shortDescription) {
    reconciledDish.shortDescription = reconciledDish.shortDescription.replace(
      oldRegex,
      cleanSubName,
    );
  }

  // Update Culinary Graph metadata for the substituted dish
  const blueprint = generateCulinaryBlueprint(
    updatedPantry.slice(0, 10),
    "staples",
    reconciledDish.archetype || "pan-sear",
  );
  const bridgeAnalysis = solveCosineBridges(updatedPantry.slice(0, 10), {
    archetype: reconciledDish.archetype || "pan-sear",
    strictness: "staples",
    maxBridges: 3,
  });
  reconciledDish.flavorVector = blueprint.flavorVector;
  reconciledDish.pairingCoherence = blueprint.pairingCoherence;
  reconciledDish.bindingReport = blueprint.structuralBinding;
  reconciledDish.keyFlavorAnchor =
    bridgeAnalysis.primaryAnchorSummary || blueprint.flavorDeficitTriage;
  reconciledDish.missingAccents = bridgeAnalysis.recommendedAccents;

  // 4. Retrieve recommended tier ID and scenario from dish metadata or fallback
  const recommendedTierId: "lazy" | "basic" =
    dish.recommendedTierId === "basic" || dish.recommendedTierId === "lazy"
      ? dish.recommendedTierId
      : "lazy";
  const scenario: RescueScenarioId =
    (dish.scenario as RescueScenarioId | undefined) || "scenario_a";

  // Regenerate stepNodes & nutrition across all tiers and clear stale animal safety gates on plant substitutions
  (["lazy", "basic", "chef"] as const).forEach((tierKey) => {
    const tier = reconciledDish.tiers?.[tierKey];
    if (!tier) return;

    const requiredSafety = identifyRequiredSafetyChecks(tier.ingredients || []);
    const hasAnimalSafety = requiredSafety.some(
      (c) =>
        c.appliesTo === "poultry" ||
        c.appliesTo === "mince" ||
        c.appliesTo === "seafood" ||
        c.appliesTo === "pork" ||
        c.appliesTo === "red_meat",
    );

    if (!hasAnimalSafety) {
      // Non-meat protein (e.g. Tofu, Beans): clear stale animal safety gates
      tier.steps.forEach((step) => {
        if (step.safetyGate && ANIMAL_HAZARDS.has(step.safetyGate.hazard)) {
          delete step.safetyGate;
        }
        if (
          step.safetyCheck &&
          step.safetyCheck.appliesTo !== "reheating" &&
          step.safetyCheck.appliesTo !== "egg"
        ) {
          delete step.safetyCheck;
        }
      });
    } else {
      // Animal protein substituted with another animal protein: re-annotate
      tier.steps.forEach((step) => {
        if (step.safetyGate && ANIMAL_HAZARDS.has(step.safetyGate.hazard)) {
          delete step.safetyGate;
        }
        if (
          step.safetyCheck &&
          step.safetyCheck.appliesTo !== "reheating" &&
          step.safetyCheck.appliesTo !== "egg"
        ) {
          delete step.safetyCheck;
        }
      });
      const reannotated = annotateTierWithSafety(tier);
      tier.steps = reannotated.steps;
    }

    if (scenario === "scenario_b") {
      const reheatStep = tier.steps.find(
        (s) =>
          s.safetyGate?.hazard === "reheating" ||
          /74\s*°?\s*C|165\s*°?\s*F|piping hot|steaming/i.test(s.instruction) ||
          s.stepNumber === (tierKey === "lazy" ? 2 : 3),
      );
      if (reheatStep) {
        reheatStep.safetyGate = REHEAT_SAFETY_GATE;
        reheatStep.safetyCheck = REHEAT_SAFETY_CHECK;
      }
      // Scrub any spurious animal hazard gates from non-reheat steps
      tier.steps.forEach((step) => {
        if (step !== reheatStep) {
          if (step.safetyGate && ANIMAL_HAZARDS.has(step.safetyGate.hazard)) {
            delete step.safetyGate;
          }
          if (
            step.safetyCheck &&
            step.safetyCheck.appliesTo !== "reheating" &&
            step.safetyCheck.appliesTo !== "egg"
          ) {
            delete step.safetyCheck;
          }
        }
      });
    }

    tier.nutrition = calculateTierNutrition(
      tier.ingredients || [],
      reconciledDish.servings || 2,
      tierKey,
    );
    tier.stepNodes = stepsToStepNodes(tier.steps || [], tier.ingredients || []);
  });

  // Enforce Preflight Trust Contract safety checks for Scenario B
  if (scenario === "scenario_b" && reconciledDish.preflight) {
    reconciledDish.preflight.safetyChecks = [REHEAT_SAFETY_CHECK];
  }

  // 5. Evaluate hard gate status (transitions CONDITIONAL -> READY when resolved)
  const preflightGate = getHardGateStatus(
    reconciledDish,
    recommendedTierId,
    updatedPantry,
    "staples",
  );

  // 6. Enforce 15-25m bounding
  const rawMinutes = reconciledDish.tiers?.[recommendedTierId]?.timeMinutes || 15;
  const timeMinutes = Math.min(25, Math.max(15, rawMinutes));

  reconciledDish.recommendedTierId = recommendedTierId;
  reconciledDish.scenario = scenario;

  return {
    recipe: reconciledDish,
    recommendedTierId,
    timeMinutes,
    preflightGate,
    scenario,
  };
}

// =============================================================================
// Post-Cook Depletion Reconciliation Helper
// =============================================================================

/**
 * Reconciles inventory after meal completion:
 * - Items marked "all" are fully deducted from active pantry.
 * - Items marked "still_have" or "unsure" are strictly preserved in active pantry.
 */
export function reconcileRescueDepletion(
  currentPantry: PantryItem[],
  depletions: Record<string, "all" | "still_have" | "unsure">,
): PantryItem[] {
  return deductPantryInventory(currentPantry, depletions);
}
