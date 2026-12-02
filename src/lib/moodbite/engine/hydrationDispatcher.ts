import type { CookingStep, PantryItem, TierData, TierId, VerifiedIngredient } from "../types";
import { getPreferences } from "@/services/storageService";
import { annotateTierWithSafety } from "../foodSafety";
import { stepsToStepNodes } from "../postRecoveryEngine";
import { resolveEnglishCanonicalIngredient } from "../../i18n/culinaryDictionary";
import { getFallbackSubstitutes } from "../ingredientSubstitutes";
import { calculateTierNutrition } from "../nutritionCalculator";
import { isRawAbsorptionGrain } from "./cookingDag";
import { generateVectorDagDish } from "./vectorDagGenerator";

/**
 * Hydrates a stubbed concept or saved recipe into full 3-tier execution specs
 * (ingredients, safety gates, nutrition, stepNodes) using Engine 3.0.
 */
export function getHydrationFallbackForDish(
  stubTitle: string,
  pantry: PantryItem[],
  nightPortions?: Array<{ name: string; amount: string }>,
  servings = 2,
  equipment: string[] = ["Stovetop"],
): Record<string, TierData> {
  const portions =
    nightPortions && nightPortions.length > 0
      ? nightPortions
      : (pantry || []).slice(0, 5).map((p) => {
          let amt = p.amount;
          if (!amt || amt === "to taste" || amt === "по вкусу") {
            const c = (resolveEnglishCanonicalIngredient(p.name) || p.name).toLowerCase();
            if (
              /chicken|beef|pork|fish|salmon|meat|poultry|turkey|tofu|shrimp|lamb|bacon/i.test(c)
            ) {
              amt = "300g";
            } else if (/pasta|noodle|spaghetti|macaroni|rice|potato|grain|quinoa|bread/i.test(c)) {
              amt = "200g";
            } else if (/oil|butter|ghee/i.test(c)) {
              amt = "1 tbsp";
            } else if (/garlic|shallot|onion/i.test(c)) {
              amt = "2 cloves";
            } else {
              amt = "150g";
            }
          }
          return { name: p.name, amount: amt };
        });

  const hasFat = portions.some((p) => {
    const c = (resolveEnglishCanonicalIngredient(p.name) || p.name).toLowerCase();
    return /oil|butter|ghee|fat/i.test(c);
  });
  if (!hasFat) {
    portions.push({ name: "Cooking Oil", amount: "1 tbsp" });
  }

  const normalizedEq = Array.isArray(equipment) && equipment.length > 0 ? equipment : ["Stovetop"];
  const titleLower = (stubTitle || "Dinner").toLowerCase();
  const hasDedicatedPieMeat = portions.some((p) =>
    /\b(beef|chicken|pork|lamb|turkey|fish|salmon|shrimp|sausage|meat)\b/i.test(
      (resolveEnglishCanonicalIngredient(p.name) || p.name).toLowerCase(),
    ),
  );
  const hasPieCarb = portions.some((p) =>
    /\b(potato|potatoes|sweet potato|pasta|rice|macaroni)\b/i.test(
      (resolveEnglishCanonicalIngredient(p.name) || p.name).toLowerCase(),
    ),
  );
  const isPieOrCasserole = /pie|casserole/i.test(titleLower) && hasDedicatedPieMeat && hasPieCarb;

  // Route all hydrated pantry dishes (including pie / casserole -> baked-gratin) through Engine 4.0 Vector DAG + CSP compiler
  if (portions.some((p) => !/\b(oil|butter|ghee)\b/i.test(p.name))) {
    const prefs = getPreferences();
    const effectiveVibe = isPieOrCasserole ? `${stubTitle} baked gratin casserole` : stubTitle;
    const dagDish = generateVectorDagDish(
      portions.map((p) => ({ name: p.name, amount: p.amount })),
      servings,
      normalizedEq,
      "strict",
      "Any / Auto",
      [],
      [],
      effectiveVibe,
      prefs.excludedAllergens || [],
      prefs.customDietaryBlocks || [],
    );

    const exactIngredients: VerifiedIngredient[] = portions.map((p) => ({
      name: p.name,
      amount: p.amount,
      status: "HAVE" as const,
      substitutes: getFallbackSubstitutes(p.name),
    }));

    const adaptDagTier = (t: TierData, customTitle: string): TierData => {
      const merged: TierData = {
        ...t,
        title: customTitle,
        ingredients: exactIngredients.map((i) => ({ ...i, substitutes: [...i.substitutes] })),
        nutrition: calculateTierNutrition(exactIngredients, servings, t.id),
      };
      const annotated = annotateTierWithSafety(merged);
      annotated.stepNodes = stepsToStepNodes(annotated.steps, annotated.ingredients);
      return annotated;
    };

    return {
      lazy: adaptDagTier(dagDish.tiers.lazy, `${stubTitle} (Quick)`),
      basic: adaptDagTier(dagDish.tiers.basic, stubTitle),
      chef: adaptDagTier(dagDish.tiers.chef, `${stubTitle} (Elevated)`),
    };
  }

  // Dedicated layered pie / casserole / bake hydration path
  const protein =
    portions.find((p) => {
      const c = (resolveEnglishCanonicalIngredient(p.name) || p.name).toLowerCase();
      return /beef|chicken|pork|lamb|turkey|fish|salmon|shrimp|tofu|sausage|meat/i.test(c);
    }) || portions[0];
  const carb = portions.find((p) => {
    if (p === protein) return false;
    const c = (resolveEnglishCanonicalIngredient(p.name) || p.name).toLowerCase();
    return /potato|rice|pasta|noodle|bread|grain|bean|corn|quinoa/i.test(c);
  });
  const produce = portions.filter((p) => p !== protein && p !== carb);

  const proteinName = protein?.name || "Main Protein";
  const proteinAmount = protein?.amount || "300g";
  const carbName = carb?.name || (produce[0]?.name ?? "vegetables");
  const carbAmount = carb?.amount || "250g";
  const vegNames = produce.map((p) => p.name).join(" and ") || "aromatics";

  const isAirFryerOnly = normalizedEq.length === 1 && /air\s*fryer/i.test(normalizedEq[0] || "");
  const isOvenOnly = normalizedEq.length === 1 && /oven|sheet\s*pan/i.test(normalizedEq[0] || "");

  const adaptStepForAppliance = (inst: string): string => {
    if (isAirFryerOnly) {
      return inst
        .replace(
          /Heat (?:skillet|pot|pan) over medium-high heat(?:\s+with cooking oil)?\./gi,
          "Preheat the air fryer to 200°C (400°F) and lightly oil the basket.",
        )
        .replace(/\bsear\b/gi, "air-fry")
        .replace(/\bsauté\b/gi, "roast")
        .replace(/\bin the (?:skillet|pan|pot)\b/gi, "in the air fryer basket");
    }
    if (isOvenOnly) {
      return inst
        .replace(
          /Heat (?:skillet|pot|pan) over medium-high heat(?:\s+with cooking oil)?\./gi,
          "Preheat oven to 220°C (425°F) and oil a sheet pan.",
        )
        .replace(/\bsear\b/gi, "roast")
        .replace(/\bsauté\b/gi, "roast")
        .replace(/\bin the (?:skillet|pan|pot)\b/gi, "on the sheet pan");
    }
    return inst;
  };

  const basicSteps = [
    {
      stepNumber: 1,
      instruction: isRawAbsorptionGrain(carbName)
        ? `Prep ${carbName}: simmer **${carbAmount} ${carbName}** covered in salted water (2:1 liquid-to-grain ratio) until tender and fluffy, then layer with a touch of butter or salt.`
        : `Prep ${carbName}: cook **${carbAmount} ${carbName}** until tender, then mash or layer with a touch of butter or salt.`,
      timerSeconds: isRawAbsorptionGrain(carbName) ? 900 : 480,
      sensoryCue: isRawAbsorptionGrain(carbName)
        ? {
            type: "touch" as const,
            cueText: "Grains are tender and fluffy with all liquid absorbed.",
          }
        : { type: "touch" as const, cueText: "Fork-tender and smooth when mashed." },
    },
    {
      stepNumber: 2,
      instruction: `Heat skillet over medium-high heat. Add **${proteinAmount} ${proteinName}** and **${vegNames}**, breaking it up until deeply browned and fragrant.`,
      timerSeconds: 360,
      sensoryCue: {
        type: "sight" as const,
        cueText: "Meat should be thoroughly browned with savory fond on the pan.",
      },
    },
    {
      stepNumber: 3,
      instruction: `Spread the prepared ${carbName} over the seasoned ${proteinName} filling in the skillet. Cover and let steam/heat through until bubbling hot.`,
      timerSeconds: 240,
      sensoryCue: {
        type: "sound" as const,
        cueText: "Listen for gentle bubbling around the edges.",
      },
    },
    {
      stepNumber: 4,
      instruction: `Garnish with cheese or herbs if on hand, rest for 2 minutes, and spoon generous portions onto plates.`,
    },
  ].map((s) => ({ ...s, instruction: adaptStepForAppliance(s.instruction) }));

  const lazySteps = basicSteps.slice(0, 3).map((s, idx) => ({ ...s, stepNumber: idx + 1 }));
  const chefSteps = [
    {
      stepNumber: 1,
      instruction: `Mise en place: finely dice ${vegNames} and prepare **${proteinAmount} ${proteinName}** and **${carbAmount} ${carbName}**.`,
      timerSeconds: 180,
    },
    ...basicSteps.map((s) => ({ ...s, stepNumber: s.stepNumber + 1 })),
  ];

  const ingredientsList: VerifiedIngredient[] = portions.map((p) => ({
    name: p.name,
    amount: p.amount,
    status: "HAVE" as const,
    substitutes: getFallbackSubstitutes(p.name),
  }));

  const lazyEquipment = isAirFryerOnly ? ["Air Fryer"] : isOvenOnly ? ["Sheet Pan"] : ["1 Skillet"];
  const basicEquipment = isAirFryerOnly
    ? ["Air Fryer"]
    : isOvenOnly
      ? ["Sheet Pan"]
      : normalizedEq.length === 1
        ? ["1 Skillet"]
        : ["1 Pot", "1 Skillet"];
  const chefEquipment = isAirFryerOnly
    ? ["Air Fryer"]
    : isOvenOnly
      ? ["Sheet Pan"]
      : normalizedEq.length === 1
        ? ["1 Skillet"]
        : ["2 Skillets"];

  const buildHydratedTier = (
    tierId: TierId,
    title: string,
    badge: string,
    description: string,
    timeMinutes: number,
    eq: string[],
    keyTechnique: string,
    steps: CookingStep[],
  ): TierData => {
    const rawTier: TierData = {
      id: tierId,
      title,
      badge,
      description,
      timeMinutes,
      timeEstimate: `${timeMinutes} min`,
      equipment: eq,
      keyTechnique,
      ingredients: ingredientsList.map((i) => ({ ...i, substitutes: [...i.substitutes] })),
      steps: steps.map((s) => ({ ...s })),
      nutrition: calculateTierNutrition(ingredientsList, servings, tierId),
    };
    const annotated = annotateTierWithSafety(rawTier);
    annotated.stepNodes = stepsToStepNodes(annotated.steps, annotated.ingredients);
    return annotated;
  };

  return {
    lazy: buildHydratedTier(
      "lazy",
      `${stubTitle} (Quick)`,
      isAirFryerOnly ? "Air Fryer Lazy" : isOvenOnly ? "Sheet-Pan Lazy" : "1-Vessel",
      `Fast 1-vessel variation of ${stubTitle}.`,
      15,
      lazyEquipment,
      isAirFryerOnly
        ? "Convection air-fry"
        : isOvenOnly
          ? "Sheet-pan roast"
          : "Skillet sear & simmer",
      lazySteps,
    ),
    basic: buildHydratedTier(
      "basic",
      stubTitle,
      isAirFryerOnly
        ? "Air Fryer Basic"
        : isOvenOnly
          ? "Sheet-Pan Basic"
          : basicEquipment.length > 1
            ? "2-Pan Basic"
            : "1-Pan Basic",
      `Classic weeknight preparation of ${stubTitle}.`,
      22,
      basicEquipment,
      isAirFryerOnly
        ? "Staged basket roast"
        : isOvenOnly
          ? "Zoned sheet-pan roast"
          : "Balanced multi-stage cooking",
      basicSteps,
    ),
    chef: buildHydratedTier(
      "chef",
      `${stubTitle} (Elevated)`,
      "Layered Chef",
      `Gourmet elevated presentation of ${stubTitle}.`,
      32,
      chefEquipment,
      "Fond extraction & layered reduction",
      chefSteps,
    ),
  };
}
