import {
  type DishConcept,
  type PantryItem,
  type StrictnessLevel,
  type IngredientStatus,
  type PreflightReport,
  type PreflightStatus,
  type TierData,
  type TierId,
  type VerifiedIngredient,
  type PracticalSafetyCheck,
  type MissingAccent,
  type AccentRole,
} from "./types";
import { auditIngredientsForAllergens } from "./allergenSafety";
import { identifyRequiredSafetyChecks, annotateTierWithSafety } from "./foodSafety";
import { auditTierFeasibility } from "./feasibilityAudit";
import { getFallbackSubstitutes } from "./ingredientSubstitutes";
import { calculateTierNutrition } from "./nutritionCalculator";
import { stepsToStepNodes } from "./postRecoveryEngine";
import { isInedibleOrBizarre } from "./ingredientNormalizer";
import { isIngredientMatch } from "./multiDayPlanner";
import { isRolloverExpired } from "./perishabilityEngine";
import {
  calculatePantryFlavorVector,
  calculateFlavorDeficits,
  verifyStructuralBinding,
  generateCulinaryBlueprint,
  matchCulinaryNode,
  CULINARY_GRAPH,
  PAIRING_ADJACENCY_MATRIX,
  getPairingAffinity,
  calculatePantryPairingCoherence,
  findCulinaryBridge,
  type FlavorVector,
  type FlavorDeficits,
  type StructuralBindingReport,
  type CulinaryBlueprint,
  type FunctionalRole,
  type CulinaryNode,
} from "./culinaryGraph";

export {
  calculatePantryFlavorVector,
  calculateFlavorDeficits,
  verifyStructuralBinding,
  generateCulinaryBlueprint,
  matchCulinaryNode,
  CULINARY_GRAPH,
  PAIRING_ADJACENCY_MATRIX,
  getPairingAffinity,
  calculatePantryPairingCoherence,
  findCulinaryBridge,
  type FlavorVector,
  type FlavorDeficits,
  type StructuralBindingReport,
  type CulinaryBlueprint,
  type FunctionalRole,
  type CulinaryNode,
};
import {
  DEFAULT_STAPLES,
  cleanName,
  matchesPantry,
  matchesStaples,
  normalizeIngredient,
  normalizeMissingAccent,
} from "./preflightClassifier";

export * from "./preflightClassifier";
export * from "./preflightSubstitutions";

export function auditAndReconcileDish(
  dish: DishConcept,
  pantry: PantryItem[],
  strictness: StrictnessLevel = "staples",
  equipment: string[] = ["Stovetop"],
  excludedAllergens: string[] = [],
  customStaples: string[] = DEFAULT_STAPLES,
  customDietaryBlocks: string[] = [],
): { dish: DishConcept; preflight: PreflightReport } {
  const reasons: string[] = [];
  const unverifiedMissing = new Set<string>();
  const allergenAlerts: string[] = [];
  const ingredientTaxonomy: Record<string, IngredientStatus> = {};
  let overallStatus: PreflightStatus = "PASS";

  const allTiers: TierData[] = [dish.tiers?.lazy, dish.tiers?.basic, dish.tiers?.chef].filter(
    Boolean,
  );

  const rawAccents: unknown = dish.missingAccents;
  if (typeof rawAccents === "boolean") {
    dish.missingAccents = [];
  } else if (typeof rawAccents === "string") {
    const trimmed = rawAccents.trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          dish.missingAccents = parsed as MissingAccent[];
        }
      } catch {
        // keep as string
      }
    }
  }

  if (Array.isArray(dish.missingAccents)) {
    dish.missingAccents = dish.missingAccents
      .filter(Boolean)
      .map((a: unknown) => normalizeMissingAccent(a));
  } else if (dish.missingAccents) {
    dish.missingAccents = [normalizeMissingAccent(dish.missingAccents)];
  } else {
    dish.missingAccents = [];
  }

  // Deterministically enforce up to 2 external hero accents in Inspire mode
  if (strictness === "inspire" && dish.missingAccents.length > 2) {
    const excess = dish.missingAccents.slice(2);
    dish.missingAccents = dish.missingAccents.slice(0, 2);
    for (const ex of excess) {
      unverifiedMissing.add(ex.name);
    }
    reasons.push(
      `INSPIRE MODE LIMIT: Maximum 2 external hero accents permitted. Excess accent(s) ${excess.map((e) => e.name).join(", ")} treated as unverified missing.`,
    );
    overallStatus = "REPAIRABLE";
  }

  const accents = dish.missingAccents.map((a) => cleanName(a.name)).filter(Boolean);

  // Normalize tier ingredients defensively before taxonomy analysis
  for (const tier of allTiers) {
    if (!tier.ingredients || !Array.isArray(tier.ingredients)) {
      tier.ingredients = [];
      continue;
    }
    tier.ingredients = tier.ingredients.filter(Boolean).map((ing: unknown) => {
      const obj =
        typeof ing === "object" && ing !== null ? (ing as { status?: IngredientStatus }) : null;
      return normalizeIngredient(ing, obj?.status || "HAVE");
    });
  }

  // 1. Ingredient Taxonomy Categorization across all tiers
  for (const tier of allTiers) {
    if (!tier.ingredients) continue;
    for (const ing of tier.ingredients) {
      const name = ing.name;
      const cName = cleanName(name);

      let status: IngredientStatus;
      if (matchesPantry(name, pantry)) {
        status = "HAVE";
      } else if (matchesStaples(name, customStaples)) {
        status = "ASSUMED_STAPLE";
      } else if (
        strictness === "inspire" &&
        (accents.includes(cName) || accents.some((a) => cName.includes(a) || a.includes(cName)))
      ) {
        status = "OPTIONAL_ACCENT";
      } else {
        status = "MISSING";
        unverifiedMissing.add(name);
      }

      ing.status = status;
      ingredientTaxonomy[name] = status;
    }
  }

  // 2. Allergen & Dietary Hard Block Audit
  const allIngredients = allTiers.flatMap((t) => t.ingredients || []);
  const allergenResult = auditIngredientsForAllergens(
    allIngredients,
    excludedAllergens,
    customDietaryBlocks,
  );
  if (!allergenResult.safe) {
    overallStatus = "BLOCKED";
    for (const v of allergenResult.violations) {
      allergenAlerts.push(v.rule);
      reasons.push(`ALLERGEN / DIETARY HARD BLOCK: ${v.rule}`);
    }
  }

  // 2b. Expired Cooked Rollover (>72h USDA Leftover Window) Hard Block Audit
  for (const ing of allIngredients) {
    const matchedExpiredRollover = pantry.find(
      (p) =>
        p &&
        p.itemState === "cooked_rollover" &&
        isRolloverExpired(p) &&
        isIngredientMatch(p.name, ing.name),
    );
    if (matchedExpiredRollover) {
      overallStatus = "BLOCKED";
      reasons.push(
        `EXPIRED ROLLOVER HARD BLOCK: "${matchedExpiredRollover.name}" exceeded the 72-hour USDA refrigerator leftover limit and cannot be used safely.`,
      );
    }
  }

  // 3. Strictness & Missing Ingredients Rule Enforcement
  if (strictness === "strict") {
    // In strict mode: empty pantry or any unverified missing ingredient triggers immediate BLOCKED
    if (pantry.length === 0) {
      overallStatus = "BLOCKED";
      reasons.push(
        "STRICT MODE HARD BLOCK: Empty pantry contains zero declared ingredients; strict mode forbids unverified cooking.",
      );
    }
    if (unverifiedMissing.size > 0) {
      overallStatus = "BLOCKED";
      reasons.push(
        `STRICT MODE HARD BLOCK: Recipe requires ${unverifiedMissing.size} unverified missing ingredient(s): ${Array.from(unverifiedMissing).join(", ")}. Strict mode forbids any grocery shopping.`,
      );
    }
    // Also in strict mode, missing accents are prohibited
    if ((dish.missingAccents || []).length > 0) {
      dish.missingAccents = [];
    }
  } else if (strictness === "staples") {
    if (unverifiedMissing.size > 0) {
      // In staples mode: if missing items have substitutes present in pantry, it is REPAIRABLE, else BLOCKED
      let allHavePantrySubstitute = true;
      for (const missingName of Array.from(unverifiedMissing)) {
        const ing = allIngredients.find((i) => i.name === missingName);
        const hasSubInPantry = (ing?.substitutes || []).some((sub) => matchesPantry(sub, pantry));
        if (!hasSubInPantry) {
          allHavePantrySubstitute = false;
        }
      }

      if (allHavePantrySubstitute && overallStatus !== "BLOCKED") {
        overallStatus = "REPAIRABLE";
        reasons.push(
          `REPAIRABLE: Missing ingredient(s) ${Array.from(unverifiedMissing).join(", ")} have direct pantry substitutes available.`,
        );
      } else {
        overallStatus = "BLOCKED";
        reasons.push(
          `STAPLES MODE HARD BLOCK: Missing ingredient(s) ${Array.from(unverifiedMissing).join(", ")} have no substitutes in your pantry.`,
        );
      }
    }
  } else if (strictness === "inspire") {
    // Inspire mode allows up to 2 high-ROI optional accents
    const nonAccentMissing = Array.from(unverifiedMissing).filter(
      (m) => !accents.some((a) => cleanName(m).includes(a) || a.includes(cleanName(m))),
    );

    if (nonAccentMissing.length > 0) {
      if (overallStatus !== "BLOCKED") {
        overallStatus = "REPAIRABLE";
      }
      reasons.push(
        `INSPIRE MODE: ${nonAccentMissing.length} bulk ingredient(s) missing outside allowed accents: ${nonAccentMissing.join(", ")}.`,
      );
    }
  }

  // 4. Feasibility & Mechanical Divergence Audit
  const lazyAudit = auditTierFeasibility(dish.tiers?.lazy, equipment, pantry);
  const basicAudit = auditTierFeasibility(dish.tiers?.basic, equipment, pantry);
  const chefAudit = auditTierFeasibility(dish.tiers?.chef, equipment, pantry);

  const allFeasibilityIssues = [...lazyAudit.issues, ...basicAudit.issues, ...chefAudit.issues];

  const hasPantryHoldingDeficit =
    !lazyAudit.pantryQuantityValid ||
    !basicAudit.pantryQuantityValid ||
    !chefAudit.pantryQuantityValid;

  if (!lazyAudit.hardwareValid || !basicAudit.hardwareValid || !chefAudit.hardwareValid) {
    overallStatus = "BLOCKED";
    reasons.push(...allFeasibilityIssues);
  } else if (strictness === "strict" && hasPantryHoldingDeficit) {
    overallStatus = "BLOCKED";
    reasons.push(...allFeasibilityIssues);
  } else if (
    !lazyAudit.lazySingleVesselValid ||
    !lazyAudit.valid ||
    !basicAudit.valid ||
    !chefAudit.valid
  ) {
    // In strict mode, undeclared ingredients in steps trigger BLOCKED
    if (
      strictness === "strict" &&
      (!lazyAudit.ingredientReferencesValid ||
        !basicAudit.ingredientReferencesValid ||
        !chefAudit.ingredientReferencesValid)
    ) {
      overallStatus = "BLOCKED";
    } else if (overallStatus === "PASS") {
      overallStatus = "REPAIRABLE";
    }
    reasons.push(...allFeasibilityIssues);
  }

  // 5. Food Safety Annotations across all tiers
  const existingSafetyChecks = dish.preflight?.safetyChecks || [];
  const computedChecks = identifyRequiredSafetyChecks(allIngredients);
  const safetyChecks = [
    ...computedChecks,
    ...existingSafetyChecks.filter(
      (ec) => !computedChecks.some((cc) => cc.appliesTo === ec.appliesTo),
    ),
  ];
  if (dish.tiers?.lazy) dish.tiers.lazy = annotateTierWithSafety(dish.tiers.lazy);
  if (dish.tiers?.basic) dish.tiers.basic = annotateTierWithSafety(dish.tiers.basic);
  if (dish.tiers?.chef) dish.tiers.chef = annotateTierWithSafety(dish.tiers.chef);

  // 6. Culinary Graph Flavor Vector & Structural Binding Pre-Gating
  // Preserve Engine 3.0's 12D flavor/binding/pairing analysis when already computed on DAG-verified dishes;
  // otherwise evaluate the dish's selected non-staple ingredients rather than arbitrary pantry slicing.
  const isDagDish = Boolean(dish.vibeTags?.includes("DAG Verified") || dish.id?.startsWith("dag_"));
  const selectedDishIngredients = Array.from(
    new Map(
      (["basic", "lazy", "chef"] as const)
        .flatMap((tierKey) => dish.tiers?.[tierKey]?.ingredients || [])
        .filter((ing) => ing?.name && ing.status !== "ASSUMED_STAPLE")
        .map((ing) => {
          const pantryMatch = pantry.find((p) => p?.name && isIngredientMatch(p.name, ing.name));
          const item: PantryItem = pantryMatch || { name: ing.name, amount: ing.amount || "" };
          return [ing.name.toLowerCase(), item] as const;
        }),
    ).values(),
  ).slice(0, 25);
  const graphPantry =
    selectedDishIngredients.length > 0
      ? selectedDishIngredients
      : pantry.length > 25
        ? pantry.slice(0, 25)
        : pantry;

  const flavorVector =
    isDagDish && dish.flavorVector ? dish.flavorVector : calculatePantryFlavorVector(graphPantry);
  const pairingCoherence =
    isDagDish && typeof dish.pairingCoherence === "number"
      ? dish.pairingCoherence
      : calculatePantryPairingCoherence(graphPantry);
  const bindingReport =
    isDagDish && dish.bindingReport
      ? dish.bindingReport
      : verifyStructuralBinding(graphPantry, dish.archetype);
  if (!bindingReport.passes && bindingReport.requiredMechanism) {
    reasons.push(`STRUCTURAL BINDING MECHANISM: ${bindingReport.requiredMechanism}`);
  }

  const preflight: PreflightReport = {
    status: overallStatus,
    reasons,
    ingredientTaxonomy,
    unverifiedMissing: Array.from(unverifiedMissing),
    allergenAlerts,
    safetyChecks,
    tierFeasibility: {
      lazy: { valid: lazyAudit.valid, issues: lazyAudit.issues },
      basic: { valid: basicAudit.valid, issues: basicAudit.issues },
      chef: { valid: chefAudit.valid, issues: chefAudit.issues },
    },
    flavorVector,
    pairingCoherence,
    bindingReport,
  };

  dish.preflight = preflight;
  dish.flavorVector = flavorVector;
  dish.pairingCoherence = pairingCoherence;
  dish.bindingReport = bindingReport;

  return { dish, preflight };
}
