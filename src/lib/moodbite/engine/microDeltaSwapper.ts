import type {
  CookingStep,
  DishConcept,
  MicroDeltaRequest,
  MicroDeltaResponse,
  TierId,
  VerifiedIngredient,
} from "../types";
import {
  cleanStr,
  classifyCarbPhysics,
  isCarbItem,
  isRawProtein,
  isWholeSliceableProtein,
} from "../culinaryClassifiers";
import { matchCulinaryNode } from "../culinaryGraph";
import { annotateTierWithSafety } from "../foodSafety";
import { getFallbackSubstitutes } from "../ingredientSubstitutes";
import { calculateTierNutrition } from "../nutritionCalculator";
import { parseEmbeddedSubstituteAmount } from "../pantryPreflightEngine";
import { stepsToStepNodes } from "../postRecoveryEngine";
import { applyDagMicroDeltaSwap } from "./vectorDagGenerator";

function scaleAmountByRatio(amountStr: string, ratio: number): string {
  if (!amountStr || ratio === 1 || isNaN(ratio) || ratio <= 0) return amountStr;
  return amountStr.replace(/^(\d+(?:\.\d+)?)\s*(.*)$/, (_, numStr, unitPart) => {
    const rawVal = parseFloat(numStr);
    if (isNaN(rawVal) || rawVal <= 0) return amountStr;
    const scaled = rawVal * ratio;
    const rounded = scaled >= 10 ? Math.round(scaled / 5) * 5 : Number(scaled.toFixed(1));
    return unitPart
      ? `${rounded}${unitPart.startsWith(" ") ? "" : unitPart.match(/^(g|kg|ml|l|oz)$/i) ? "" : " "}${unitPart}`
      : `${rounded}`;
  });
}

function adaptCarbStepPhysics(step: CookingStep, carbName: string): CookingStep {
  const carbPhysics = classifyCarbPhysics(carbName);
  if (carbPhysics === "grain_absorption") {
    return {
      ...step,
      instruction: step.instruction
        .replace(/al dente/gi, "tender and all liquid is absorbed")
        .replace(/drain and reserve[^.,;]*/gi, "cover and steam 3 minutes"),
    };
  }
  if (carbPhysics === "tuber_root") {
    return {
      ...step,
      instruction: step.instruction
        .replace(/al dente/gi, "fork-tender")
        .replace(/boil vigorously/gi, "simmer gently until fork-tender"),
    };
  }
  return step;
}

/**
 * Deterministically swaps an ingredient in a specific tier (or across the dish),
 * adapting step instructions, culinary conversion ratios, procedural cooking physics,
 * USDA safety gates, executable stepNodes, and dynamic macronutrients.
 */
export function applyOfflineMicroDeltaSwap(
  dish: DishConcept,
  tierId: TierId,
  ingredientIndexOrOldName: number | string,
  rawNewName: string,
): DishConcept {
  if (!dish || !dish.tiers || !dish.tiers[tierId] || !rawNewName) return dish;

  // Parse embedded amount if rawNewName came from a substitute pill like "Firm Tofu (300g)"
  const { cleanSubName, parsedSubAmount } = parseEmbeddedSubstituteAmount(rawNewName);
  const cleanNewName = cleanStr(cleanSubName);
  const explicitAmount = parsedSubAmount ? cleanStr(parsedSubAmount) : null;
  if (!cleanNewName) return dish;

  const newDish: DishConcept = JSON.parse(JSON.stringify(dish));
  const tier = newDish.tiers[tierId];
  const ingredients = [...(tier.ingredients || [])];

  const targetIdx =
    typeof ingredientIndexOrOldName === "number"
      ? ingredientIndexOrOldName
      : ingredients.findIndex(
          (i) =>
            (i.name || "").toLowerCase().trim() ===
            String(ingredientIndexOrOldName).toLowerCase().trim(),
        );

  const oldIngredient = ingredients[targetIdx];
  if (!oldIngredient) return dish;

  const oldName = oldIngredient.name;
  const oldAmount = oldIngredient.amount || "to taste";

  // Check Culinary Graph for conversionRatio & prepDelta between old and new ingredient
  let resolvedNewAmount = explicitAmount || oldAmount;
  let graphPrepDelta: string | undefined;
  const oldNode = matchCulinaryNode(oldName);
  const newNode = matchCulinaryNode(cleanNewName);
  if (oldNode && newNode && !explicitAmount) {
    const subSpec = oldNode.substitutes.find((s) => s.id === newNode.id);
    if (subSpec) {
      if (subSpec.conversionRatio && subSpec.conversionRatio !== 1.0) {
        resolvedNewAmount = scaleAmountByRatio(oldAmount, subSpec.conversionRatio);
      }
      graphPrepDelta = subSpec.prepDelta;
    }
  }

  // For Engine 3.0 DAG dishes, re-compile the CSP thermal schedule and AST steps for the new ingredient physics
  if (dish.vibeTags?.includes("DAG Verified") || dish.id?.startsWith("dag_")) {
    return applyDagMicroDeltaSwap(dish, tierId, targetIdx, cleanNewName, resolvedNewAmount);
  }

  const escapedOldName = oldName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const oldNameRegex = new RegExp(escapedOldName, "gi");
  const escapedOldAmount = oldAmount.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const oldAmountAndNameRegex = new RegExp(
    `\\*\\*${escapedOldAmount}\\s+${escapedOldName}\\*\\*`,
    "gi",
  );

  const wasAnimalProtein = isRawProtein(oldName) && !/(tofu|tempeh)/i.test(oldName);
  const isNowPlantItem =
    /(tofu|tempeh|bean|lentil|chickpea|mushroom|eggplant|aubergine|cauliflower|zucchini)/i.test(
      cleanNewName,
    ) && !isRawProtein(cleanNewName.replace(/tofu|tempeh/gi, ""));

  const steps: CookingStep[] = (tier.steps || []).map((step, idx) => {
    let inst = step.instruction || "";
    inst = inst.replace(oldAmountAndNameRegex, `**${resolvedNewAmount} ${cleanNewName}**`);
    inst = inst.replace(oldNameRegex, cleanNewName);

    if (wasAnimalProtein && isNowPlantItem) {
      inst = inst
        .replace(
          /until (?:meat )?juices run (?:completely )?clear/gi,
          "until golden-brown and tender",
        )
        .replace(/with no pink inside/gi, "until heated through and crisp at the edges")
        .replace(
          /before slicing against the grain to retain savory juices/gi,
          "before serving warm",
        );

      if (/(tofu|tempeh)/i.test(cleanNewName) && idx === 0 && !/press|undisturbed/i.test(inst)) {
        inst = `${graphPrepDelta || `Press surface moisture from **${cleanNewName}** and cube`}. ${inst}`;
      }
    } else if (
      graphPrepDelta &&
      idx === 0 &&
      !inst.toLowerCase().includes(graphPrepDelta.toLowerCase())
    ) {
      inst = `${inst} (${graphPrepDelta}).`;
    }

    const updatedStep: CookingStep = {
      ...step,
      instruction: inst,
    };

    if (wasAnimalProtein && isNowPlantItem) {
      delete updatedStep.safetyCheck;
      delete updatedStep.safetyGate;
    }

    if (isCarbItem(cleanNewName)) {
      return adaptCarbStepPhysics(updatedStep, cleanNewName);
    }
    if (!isWholeSliceableProtein(cleanNewName)) {
      updatedStep.instruction = updatedStep.instruction
        .replace(/\bSlice\s+rested\s+/gi, "Return ")
        .replace(/\bslicing\s+resting\s+/gi, "returning ");
    }

    return updatedStep;
  });

  const freshSubstitutes = getFallbackSubstitutes(cleanNewName).filter(
    (s) => !s.toLowerCase().startsWith(cleanNewName.toLowerCase()),
  );
  const swapBackLabel = `${oldName} (${oldAmount})`;
  if (!freshSubstitutes.some((s) => s.toLowerCase().startsWith(oldName.toLowerCase()))) {
    freshSubstitutes.unshift(swapBackLabel);
  }

  ingredients[targetIdx] = {
    ...oldIngredient,
    name: cleanNewName,
    amount: resolvedNewAmount,
    substitutes: freshSubstitutes,
  };

  tier.ingredients = ingredients;
  tier.steps = steps;
  if (tier.title && oldNameRegex.test(tier.title)) {
    tier.title = tier.title.replace(new RegExp(escapedOldName, "gi"), cleanNewName);
  }
  if (newDish.title && new RegExp(escapedOldName, "i").test(newDish.title)) {
    newDish.title = newDish.title.replace(new RegExp(escapedOldName, "gi"), cleanNewName);
  }

  newDish.provenance = "user_modified";

  const annotatedTier = annotateTierWithSafety(tier);
  annotatedTier.nutrition = calculateTierNutrition(
    annotatedTier.ingredients,
    newDish.servings || 2,
    tierId,
  );
  annotatedTier.stepNodes = stepsToStepNodes(annotatedTier.steps, annotatedTier.ingredients);
  newDish.tiers[tierId] = annotatedTier;

  return newDish;
}

/**
 * Computes a standalone MicroDeltaResponse for micro-delta swapper requests.
 */
export function computeOfflineMicroDelta(request: MicroDeltaRequest): MicroDeltaResponse {
  const targetTier: TierId = request.targetTier || "basic";
  if (request.baseDish) {
    const swappedDish = applyOfflineMicroDeltaSwap(
      request.baseDish,
      targetTier,
      request.from,
      request.to,
    );
    const updatedTier = swappedDish.tiers[targetTier];
    return {
      patchedStepNodes:
        updatedTier.stepNodes || stepsToStepNodes(updatedTier.steps, updatedTier.ingredients),
      patchedIngredients: updatedTier.ingredients,
      deltaSummary: `Swapped ${request.from} → ${request.to} with updated culinary physics and nutrition.`,
    };
  }

  const rawSteps: CookingStep[] = (request.currentSteps || []).map((s, idx) => ({
    ...s,
    stepNumber: s.stepNumber || idx + 1,
    instruction: (s.instruction || "").replace(
      new RegExp(request.from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"),
      request.to,
    ),
  }));
  const patchedIngredients: VerifiedIngredient[] = [
    {
      name: request.to,
      amount: "300g",
      status: "HAVE",
      substitutes: getFallbackSubstitutes(request.to),
    },
  ];
  return {
    patchedStepNodes: stepsToStepNodes(rawSteps, patchedIngredients),
    patchedIngredients,
    deltaSummary: `Swapped ${request.from} → ${request.to}.`,
  };
}
