import type {
  DishConcept,
  IngredientStatus,
  MissingAccent,
  PantryItem,
  PreflightStatus,
  StrictnessLevel,
  TierId,
  VerifiedIngredient,
} from "./types";
import { auditIngredientsForAllergens } from "./allergenSafety";
import { annotateTierWithSafety, identifyRequiredSafetyChecks } from "./foodSafety";
import { getFallbackSubstitutes } from "./ingredientSubstitutes";
import { calculateTierNutrition } from "./nutritionCalculator";
import { isRolloverExpired } from "./perishabilityEngine";
import { stepsToStepNodes } from "./postRecoveryEngine";
import { isIngredientMatch } from "./multiDayPlanner";
import {
  DEFAULT_STAPLES,
  cleanName,
  matchesPantry,
  matchesStaples,
  normalizeIngredient,
  stemIngredient,
} from "./preflightClassifier";

export interface ReadinessScoreResult {
  score: number; // 0 to 100 percentage
  matchedCount: number;
  totalCount: number;
  missingCritical: number;
  missingAccents: number;
  assumedBasics: number;
  status: "READY" | "REPAIRABLE" | "BLOCKED";
  readinessLabel: string;
}

export interface CategorizedPreflightChecklist {
  have: VerifiedIngredient[];
  assumedStaples: VerifiedIngredient[];
  missingRequired: VerifiedIngredient[];
  optionalAccents: VerifiedIngredient[];
  status: PreflightStatus;
  reasons: string[];
  readiness?: ReadinessScoreResult;
}

export interface SubstituteSuggestion {
  name: string;
  isInPantry: boolean;
  rationale: string;
}

const SUBSTITUTE_RATIONALES: Record<string, string> = {
  vinegar:
    "Vinegar delivers crisp acetic acidity to deglaze pan fond, balance rich fats, and brighten flavors without needing fresh citrus.",
  "lemon juice":
    "Lemon juice provides bright citric acid to cut through dense fats and emulsify pan sauces.",
  "olive oil":
    "Olive oil provides healthy mono-unsaturated fats with high smoke tolerance, creating a smooth cooking medium.",
  butter:
    "Butter introduces milk solids that gently brown into nutty maillard flavors and create glossy emulsions.",
  shallot:
    "Shallot provides delicate allium sweetness and aroma with less aggressive sulfur bite than yellow onion.",
  onion: "Onion develops sweet caramelized allium sugars when sweated in fond.",
  "garlic powder":
    "Garlic powder distributes savory allium aroma evenly throughout sauces without burning.",
  "pecorino romano":
    "Pecorino Romano provides identical sharp, salty umami crystals that melt smoothly into starchy liquids.",
  parmesan: "Parmesan gives concentrated glutamates and savory structure to finish pan sauces.",
  "greek yogurt":
    "Greek yogurt provides creamy lactic richness and pleasant acidity off-flame without excessive fat.",
  broth: "Broth infuses savory depth and dissolves pan drippings into a rich pan sauce.",
  "chicken broth": "Chicken broth adds clean poultry gelatin and rich umami to loosen fond.",
  "vegetable broth": "Vegetable broth provides neutral savory base for sauces and grains.",
};

/**
 * Generates intelligent substitute suggestions with culinary rationales for a missing ingredient.
 */
export function getSubstituteSuggestions(
  ingredientName: string,
  pantry: PantryItem[],
): SubstituteSuggestion[] {
  const clean = cleanName(ingredientName);
  const cleanStem = stemIngredient(clean);
  const fallbacks = getFallbackSubstitutes(ingredientName);
  const results: SubstituteSuggestion[] = [];

  for (const sub of fallbacks) {
    const subClean = cleanName(sub);
    const subStem = stemIngredient(subClean);

    // Filter out any suggestion that is identical to the target ingredient
    if (subClean === clean || subStem === cleanStem || isIngredientMatch(sub, ingredientName)) {
      continue;
    }

    const inPantry = matchesPantry(sub, pantry);

    // Look for matching rationale
    let rationale = SUBSTITUTE_RATIONALES[subClean];
    if (!rationale) {
      for (const [k, r] of Object.entries(SUBSTITUTE_RATIONALES)) {
        if (subClean.includes(k) || k.includes(subClean)) {
          rationale = r;
          break;
        }
      }
    }
    if (!rationale) {
      rationale = `Direct culinary equivalent for ${ingredientName}; preserves moisture balance and savory profile.`;
    }

    results.push({
      name: sub,
      isInPantry: inPantry,
      rationale,
    });
  }

  // Prioritize pantry matches first
  results.sort((a, b) => (b.isInPantry ? 1 : 0) - (a.isInPantry ? 1 : 0));
  return results;
}

/**
 * Extracts and categorizes ingredients into 4 auditable preflight groups:
 * 1. Have
 * 2. Staples Assumed
 * 3. Missing Required
 * 4. Optional Accents
 */
export function getPreflightChecklist(
  dish: DishConcept,
  tierId: TierId = "lazy",
  pantry?: PantryItem[],
): CategorizedPreflightChecklist {
  const tier = dish.tiers?.[tierId] || dish.tiers?.basic || dish.tiers?.lazy;
  const rawIngredients: unknown[] = (tier?.ingredients as unknown[]) || [];

  const have: VerifiedIngredient[] = [];
  const assumedStaples: VerifiedIngredient[] = [];
  const missingRequired: VerifiedIngredient[] = [];
  const optionalAccents: VerifiedIngredient[] = [];

  const seen = new Set<string>();

  for (const rawIng of rawIngredients) {
    if (!rawIng) continue;
    const rawObj =
      typeof rawIng === "object" && rawIng !== null ? (rawIng as Record<string, unknown>) : null;
    let explicitStatus: IngredientStatus | undefined =
      rawObj && typeof rawObj["status"] === "string"
        ? (rawObj["status"] as IngredientStatus)
        : undefined;

    // Defensively check if rawIng.status is missing/undefined; don't blindly default to MISSING if the item matches pantry holdings
    if (!explicitStatus) {
      const ingName = rawObj
        ? String(rawObj["name"] || rawObj["item"] || rawObj["ingredient"] || "")
        : String(rawIng || "");
      if (pantry && pantry.length > 0 && matchesPantry(ingName, pantry)) {
        explicitStatus = "HAVE";
      } else if (matchesStaples(ingName, DEFAULT_STAPLES)) {
        explicitStatus = "ASSUMED_STAPLE";
      } else {
        explicitStatus = "MISSING";
      }
    }

    const ing: VerifiedIngredient = normalizeIngredient(rawIng, explicitStatus);

    const nameKey = cleanName(ing.name);
    if (!nameKey || seen.has(nameKey)) continue;
    seen.add(nameKey);

    switch (ing.status) {
      case "HAVE":
        have.push(ing);
        break;
      case "ASSUMED_STAPLE":
        assumedStaples.push(ing);
        break;
      case "OPTIONAL_ACCENT":
        optionalAccents.push(ing);
        break;
      case "MISSING":
      default:
        missingRequired.push(ing);
        break;
    }
  }

  const checklistResult: CategorizedPreflightChecklist = {
    have,
    assumedStaples,
    missingRequired,
    optionalAccents,
    status: dish.preflight?.status || "PASS",
    reasons: dish.preflight?.reasons || [],
  };

  return checklistResult;
}

export type HardGateStatus = "READY" | "CONDITIONAL" | "BLOCKED";

export interface HardGateResult {
  gate: HardGateStatus;
  badgeText: string;
  headline: string;
  detail: string;
  hasInPantrySubstitutes: boolean;
  missingItemsWithPantrySubs: {
    missingName: string;
    substitute: SubstituteSuggestion;
  }[];
  isAllergenHazard?: boolean;
  offendingIngredients?: string[];
  allergenViolations?: string[];
}

export function getHardGateStatus(
  dish: DishConcept,
  tierId: TierId = "lazy",
  pantry: PantryItem[] = [],
  strictness: StrictnessLevel = "staples",
  userAllergens: string[] = [],
): HardGateResult {
  const allergenAudit = auditAllergensInDish(dish, userAllergens);
  if (!allergenAudit.safe) {
    return {
      gate: "BLOCKED",
      badgeText: "🔴 BLOCKED",
      headline: "Allergen Advisory Hard Block",
      detail: allergenAudit.violations.join(". "),
      hasInPantrySubstitutes: false,
      missingItemsWithPantrySubs: [],
      isAllergenHazard: true,
      offendingIngredients: allergenAudit.offendingIngredients || [],
      allergenViolations: allergenAudit.violations,
    };
  }

  // Check for expired >72h cooked rollover item used in this tier
  const activeTier = dish.tiers?.[tierId] || dish.tiers?.basic || dish.tiers?.lazy;
  const expiredRolloverInTier = (activeTier?.ingredients || []).find((ing) =>
    pantry.some(
      (p) =>
        p &&
        p.itemState === "cooked_rollover" &&
        isRolloverExpired(p) &&
        isIngredientMatch(p.name, ing.name),
    ),
  );
  if (
    expiredRolloverInTier ||
    dish.preflight?.reasons?.some((r) => /72-Hour|EXPIRED ROLLOVER/i.test(r))
  ) {
    return {
      gate: "BLOCKED",
      badgeText: "🔴 BLOCKED",
      headline: "Expired Cooked Rollover (>72h)",
      detail:
        "USDA food safety limit: cooked rollover items older than 72 hours must be discarded rather than reheated.",
      hasInPantrySubstitutes: false,
      missingItemsWithPantrySubs: [],
    };
  }

  const checklist = getPreflightChecklist(dish, tierId, pantry);

  const missingItemsWithPantrySubs: { missingName: string; substitute: SubstituteSuggestion }[] =
    [];
  for (const req of checklist.missingRequired) {
    const subs = getSubstituteSuggestions(req.name, pantry);
    const pantrySub = subs.find((s) => s.isInPantry);
    if (pantrySub) {
      missingItemsWithPantrySubs.push({
        missingName: req.name,
        substitute: pantrySub,
      });
    }
  }

  const hasInPantrySubstitutes = missingItemsWithPantrySubs.length > 0;
  const allMissingHaveSubstitutes =
    checklist.missingRequired.length > 0 &&
    missingItemsWithPantrySubs.length === checklist.missingRequired.length;

  // Strict mode: any missing required is BLOCKED
  if (strictness === "strict" && checklist.missingRequired.length > 0) {
    return {
      gate: "BLOCKED",
      badgeText: "🔴 BLOCKED",
      headline: "Missing Required Items (Strict Mode)",
      detail: `Strict mode requires all base ingredients confirmed in pantry. ${checklist.missingRequired.length} essential item(s) missing.`,
      hasInPantrySubstitutes,
      missingItemsWithPantrySubs,
    };
  }

  if (checklist.missingRequired.length > 0) {
    if (allMissingHaveSubstitutes) {
      return {
        gate: "CONDITIONAL",
        badgeText: "🟡 CONDITIONAL",
        headline: "Safe In-Pantry Substitutes Available",
        detail:
          "All missing ingredients have confirmed substitutes ready in your pantry. Review and apply swaps below.",
        hasInPantrySubstitutes: true,
        missingItemsWithPantrySubs,
      };
    }

    return {
      gate: "BLOCKED",
      badgeText: "🔴 BLOCKED",
      headline: "Missing Required Ingredients",
      detail: `${checklist.missingRequired.length} essential ingredient(s) missing without sufficient in-pantry substitutes.`,
      hasInPantrySubstitutes,
      missingItemsWithPantrySubs,
    };
  }

  if (checklist.optionalAccents.length > 0) {
    return {
      gate: "CONDITIONAL",
      badgeText: "🟡 CONDITIONAL",
      headline: "Optional Accents Missing",
      detail: `${checklist.optionalAccents.length} non-critical garnish or accent ingredient(s) missing. You can safely cook without them or drop them.`,
      hasInPantrySubstitutes: false,
      missingItemsWithPantrySubs: [],
    };
  }

  return {
    gate: "READY",
    badgeText: "🟢 READY",
    headline: "All Ingredients Confirmed",
    detail:
      "All required structural ingredients and proteins are verified in your kitchen. Pan is ready to heat!",
    hasInPantrySubstitutes: false,
    missingItemsWithPantrySubs: [],
  };
}

export interface CulinaryMetadata {
  function: string;
  safeSubstitute: string;
  isInPantrySubstitute: boolean;
  culinaryEffect: string;
  feasibilityImpact: "CRITICAL" | "HIGH" | "MODERATE" | "LOW";
  feasibilityNote: string;
  allSuggestions: SubstituteSuggestion[];
}

export function getCulinaryMetadata(
  ingredientName: string,
  pantry: PantryItem[] = [],
): CulinaryMetadata {
  const clean = cleanName(ingredientName);
  const allSuggestions = getSubstituteSuggestions(ingredientName, pantry);
  const bestSub = allSuggestions[0];
  const safeSubstitute = bestSub ? bestSub.name : "Standard kitchen alternative";
  const isInPantrySubstitute = Boolean(bestSub?.isInPantry);

  if (
    /(chicken|beef|steak|pork|turkey|lamb|salmon|tuna|fish|cod|shrimp|prawn|scallop|tofu|tempeh|egg|eggs|seitan|meatball|sausage|bacon|pancetta|prosciutto|ham)/i.test(
      clean,
    )
  ) {
    return {
      function:
        "Structural Protein: Core savory anchor providing protein structure, amino acids, and Maillard fond.",
      safeSubstitute,
      isInPantrySubstitute,
      culinaryEffect:
        "Without protein, the dish lacks core savory body, chew, and caloric satiety.",
      feasibilityImpact: "CRITICAL",
      feasibilityNote:
        "Cooking times and heat management depend on protein mass; swap with alternative protein or legumes.",
      allSuggestions,
    };
  }

  if (
    /(pasta|spaghetti|penne|rigatoni|orzo|macaroni|noodles|ramen|soba|rice|grain|quinoa|couscous|farro|potato|potatoes|sweet potato|gnocchi|polenta|bread|tortilla|wrap)/i.test(
      clean,
    )
  ) {
    return {
      function: "Structural Base & Sauce Vehicle: Absorbs pan juices and provides carbohydrates.",
      safeSubstitute,
      isInPantrySubstitute,
      culinaryEffect:
        "Without base starch, the dish becomes a skillet topping without a meal anchor.",
      feasibilityImpact: "CRITICAL",
      feasibilityNote:
        "Liquid absorption calculations depend on starch volume; adjusting base shifts reduction times.",
      allSuggestions,
    };
  }

  if (/(garlic|onion|shallot|leek|scallion|ginger|allium)/i.test(clean)) {
    return {
      function:
        "Aromatic Foundation: Sweated alliums build complex caramelized background sweetness and fond.",
      safeSubstitute,
      isInPantrySubstitute,
      culinaryEffect: "Dish tastes flat, one-dimensional, and lacks foundational savory aroma.",
      feasibilityImpact: "HIGH",
      feasibilityNote:
        "Pan fond builds slower without allium sugars; compensate with careful heat control.",
      allSuggestions,
    };
  }

  if (/(oil|olive oil|butter|ghee|cream|heavy cream|fat|lard)/i.test(clean)) {
    return {
      function:
        "Heat Transfer Medium & Emulsifier: Extracts fat-soluble aroma and creates glossy emulsions.",
      safeSubstitute,
      isInPantrySubstitute,
      culinaryEffect: "High risk of pan scorching, sticking, and a thin, un-emulsified sauce.",
      feasibilityImpact: "HIGH",
      feasibilityNote: "Required for pan lubricity and safe surface temperature regulation.",
      allSuggestions,
    };
  }

  if (/(lemon|lime|vinegar|wine|cider|citrus|tomato paste|canned tomato|tomatoes)/i.test(clean)) {
    return {
      function:
        "Acidic Brightness & Deglazing: Dissolves pan fond, balances rich fats, and elevates flavor.",
      safeSubstitute,
      isInPantrySubstitute,
      culinaryEffect: "Sauce feels greasy, heavy, and dull without acid balance.",
      feasibilityImpact: "MODERATE",
      feasibilityNote: "Fond will require stock or water to lift off pan base.",
      allSuggestions,
    };
  }

  if (
    /(broccoli|cauliflower|carrot|carrots|pepper|bell pepper|zucchini|spinach|kale|mushroom|mushrooms|celery|cabbage|peas|asparagus|snap pea|green bean|eggplant)/i.test(
      clean,
    )
  ) {
    return {
      function:
        "Textural Contrast & Moisture: Releases vegetable moisture and provides crunch against soft bases.",
      safeSubstitute,
      isInPantrySubstitute,
      culinaryEffect: "Loss of fiber, vegetable crunch, and visual color vibrancy.",
      feasibilityImpact: "MODERATE",
      feasibilityNote:
        "Less moisture released into pan; lower heat slightly to prevent premature drying.",
      allSuggestions,
    };
  }

  if (
    /(cheese|parmesan|pecorino|cheddar|feta|ricotta|mozzarella|yogurt|sour cream|soy sauce|miso|broth|stock|nutritional yeast)/i.test(
      clean,
    )
  ) {
    return {
      function:
        "Umami Structure & Emulsion: Concentrated glutamates that tie flavors and liquids together.",
      safeSubstitute,
      isInPantrySubstitute,
      culinaryEffect: "Less savory punch and less unctuous sauce consistency.",
      feasibilityImpact: "MODERATE",
      feasibilityNote: "Seasoning will need supplemental salt and fat adjustment.",
      allSuggestions,
    };
  }

  if (/(parsley|basil|cilantro|rosemary|thyme|oregano|dill|mint|sage|chives)/i.test(clean)) {
    return {
      function:
        "Top-Note Aromatics: Volatile herbal oils that deliver fresh aromatics on presentation.",
      safeSubstitute,
      isInPantrySubstitute,
      culinaryEffect:
        "Muted fresh herbal aroma on finish; foundational recipe mechanics remain intact.",
      feasibilityImpact: "LOW",
      feasibilityNote: "Non-critical accent; safe to drop or replace with dried herb equivalent.",
      allSuggestions,
    };
  }

  return {
    function:
      "Recipe Flavor & Texture Component: Contributes essential flavor, moisture, and structure.",
    safeSubstitute,
    isInPantrySubstitute,
    culinaryEffect: "Omission shifts targeted flavor profile and texture.",
    feasibilityImpact: "HIGH",
    feasibilityNote: "Verify in-pantry substitute to guarantee recipe balance.",
    allSuggestions,
  };
}

export function calculateReadinessScore(
  dish: DishConcept,
  tierId: TierId = "lazy",
  pantry: PantryItem[] = [],
): ReadinessScoreResult {
  const checklist = getPreflightChecklist(dish, tierId, pantry);
  const matchedCount = checklist.have.length;
  const assumedBasics = checklist.assumedStaples.length;
  const missingCritical = checklist.missingRequired.length;
  const missingAccents = checklist.optionalAccents.length;
  const totalCount = matchedCount + assumedBasics + missingCritical + missingAccents;

  if (totalCount === 0) {
    return {
      score: 100,
      matchedCount: 0,
      totalCount: 0,
      missingCritical: 0,
      missingAccents: 0,
      assumedBasics: 0,
      status: "READY",
      readinessLabel: "100% Ready to Cook",
    };
  }

  // Weighting formula:
  // Verified in kitchen: 1.0
  // Assumed basic staples: 0.9
  // Missing optional accents: 0.4
  // Missing critical essentials: 0.0
  let score: number;
  if (missingCritical === 0 && missingAccents === 0) {
    score = 100;
  } else {
    const weightedPoints = matchedCount * 1.0 + assumedBasics * 0.9 + missingAccents * 0.4;
    const rawScore = Math.round((weightedPoints / totalCount) * 100);
    score = Math.max(0, Math.min(100, rawScore));
  }

  let status: "READY" | "REPAIRABLE" | "BLOCKED" = "READY";
  let readinessLabel = `${score}% Ready to Cook`;

  if (missingCritical > 0) {
    // Check if substitutes available in pantry
    const allHaveSub = checklist.missingRequired.every((req) => {
      const subs = getSubstituteSuggestions(req.name, pantry);
      return subs.some((s) => s.isInPantry);
    });

    if (allHaveSub) {
      status = "REPAIRABLE";
      readinessLabel = `${score}% Match · Swaps Available`;
    } else {
      status = "BLOCKED";
      readinessLabel = `${score}% Match · Missing Essentials`;
    }
  } else if (missingAccents > 0) {
    status = "READY";
    readinessLabel = `${score}% Match · Optional Accents Missing`;
  }

  return {
    score,
    matchedCount,
    totalCount,
    missingCritical,
    missingAccents,
    assumedBasics,
    status,
    readinessLabel,
  };
}

/**
 * Audits all recipe ingredients against excluded allergens and returns clear violation rules.
 */
export function auditAllergensInDish(
  dish: DishConcept,
  excludedAllergens: string[] = [],
  customDietaryBlocks: string[] = [],
): {
  safe: boolean;
  violations: string[];
  offendingIngredients: string[];
  details: import("./allergenSafety").AllergenViolation[];
} {
  if (
    (!excludedAllergens || excludedAllergens.length === 0) &&
    (!customDietaryBlocks || customDietaryBlocks.length === 0)
  ) {
    return { safe: true, violations: [], offendingIngredients: [], details: [] };
  }
  const allTiers = [dish.tiers?.lazy, dish.tiers?.basic, dish.tiers?.chef].filter(Boolean);
  const allIngredients = allTiers.flatMap((t) => t?.ingredients || []);
  const combinedBlocks = Array.from(new Set([...customDietaryBlocks, ...excludedAllergens]));
  const result = auditIngredientsForAllergens(allIngredients, excludedAllergens, combinedBlocks);
  const offendingIngredients = Array.from(
    new Set(result.violations.map((v) => v.ingredient).filter(Boolean)),
  );
  return {
    safe: result.safe,
    violations: result.violations.map((v) => v.rule),
    offendingIngredients,
    details: result.violations,
  };
}

const EMBEDDED_AMOUNT_VALUE_RE =
  /^(?:\d+(?:[.,/]\d+)?\s*(?:g|kg|ml|l|oz|lb|lbs|cups?|tbsp|tsp|cloves?|pieces?|pcs|slices?|cans?|blocks?|bunche?s?|heads?|pinch(?:es)?|handfuls?|jars?|packs?|tins?|fillets?|breasts?|thighs?|eggs?)?|(?:a|an|one|half)\s+(?:cup|can|block|bunch|head|clove|pinch|handful|jar|pack|tin))$/i;

export function parseEmbeddedSubstituteAmount(rawName: string): {
  cleanSubName: string;
  parsedSubAmount: string;
} {
  const trimmed = (rawName || "").trim();
  const amountMatch = trimmed.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  if (amountMatch && amountMatch[1] && amountMatch[2]) {
    const candidateAmount = amountMatch[2].trim();
    if (EMBEDDED_AMOUNT_VALUE_RE.test(candidateAmount)) {
      return {
        cleanSubName: amountMatch[1].trim(),
        parsedSubAmount: candidateAmount,
      };
    }
  }
  return {
    cleanSubName: trimmed,
    parsedSubAmount: "",
  };
}

/**
 * Resolves a missing ingredient by swapping it with a substitute across all tiers and instructions,
 * recalculating dynamic nutrition, USDA safety gates, and executable stepNodes.
 */
export function resolveSubstituteInDish(
  dish: DishConcept,
  oldIngredientName: string,
  newSubstituteName: string,
): DishConcept {
  const newDish: DishConcept = JSON.parse(JSON.stringify(dish));

  // Parse optional embedded amount in substitute pill (e.g. "Firm Tofu (250g)"),
  // preserving descriptive parentheticals like "Tofu (Firm / [Organic])".
  const { cleanSubName, parsedSubAmount } = parseEmbeddedSubstituteAmount(newSubstituteName);

  const escapedOld = oldIngredientName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const targetClean = cleanName(oldIngredientName);

  const wasAnimalProtein =
    /(chicken|turkey|duck|poultry|beef|steak|pork|lamb|salmon|tuna|cod|fish|shrimp|prawn|seafood|mince|ground)/i.test(
      oldIngredientName,
    );
  const isNowPlantProtein =
    /(tofu|tempeh|bean|chickpea|lentil|mushroom|eggplant|paneer|halloumi|edamame)/i.test(
      cleanSubName,
    );

  const tierKeys: (keyof DishConcept["tiers"])[] = ["lazy", "basic", "chef"];
  for (const k of tierKeys) {
    const tier = newDish.tiers?.[k];
    if (!tier) continue;

    let oldAmountForTier = "";
    let resolvedAmountForTier = parsedSubAmount;

    // Update ingredients array
    for (const ing of tier.ingredients || []) {
      if (!ing) continue;
      const ingName = typeof ing === "string" ? ing : ing.name;
      if (cleanName(ingName) === targetClean) {
        if (typeof ing === "object") {
          oldAmountForTier = ing.amount || "";
          if (!resolvedAmountForTier) {
            resolvedAmountForTier = ing.amount || "200g";
          }
          ing.name = cleanSubName;
          if (parsedSubAmount) {
            ing.amount = parsedSubAmount;
          }
          ing.status = "HAVE"; // marked satisfied
          const fallbackSubs = getFallbackSubstitutes(cleanSubName).filter(
            (s) => !s.toLowerCase().startsWith(cleanSubName.toLowerCase()),
          );
          const mergedSubs = Array.from(
            new Set([...(ing.substitutes || []), ...fallbackSubs]),
          ).filter((s) => cleanName(s.replace(/\s*\([^)]*\)\s*$/, "")) !== cleanName(cleanSubName));
          if (
            !mergedSubs.some((s) => cleanName(s.replace(/\s*\([^)]*\)\s*$/, "")) === targetClean)
          ) {
            mergedSubs.push(oldIngredientName);
          }
          ing.substitutes = mergedSubs;
        }
      }
    }

    // Update steps & adapt cooking physics
    for (const step of tier.steps || []) {
      if (!step) continue;
      if (typeof step.instruction === "string") {
        if (oldAmountForTier && parsedSubAmount && oldAmountForTier !== parsedSubAmount) {
          const escapedOldAmt = oldAmountForTier.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          step.instruction = step.instruction.replace(
            new RegExp(`${escapedOldAmt}\\s+${escapedOld}`, "gi"),
            `${parsedSubAmount} ${cleanSubName}`,
          );
        }
        step.instruction = step.instruction.replace(new RegExp(escapedOld, "gi"), cleanSubName);
        if (wasAnimalProtein && isNowPlantProtein) {
          step.instruction = step.instruction
            .replace(/until juices run (?:100% )?clear/gi, "until golden and crisp on the edges")
            .replace(
              /internal temp(?:erature)? reaches \d+°C\s*\(\d+°F\)/gi,
              "heated through and golden",
            )
            .replace(/no pink remains in the center/gi, "golden brown on the exterior");
        }
      }
      if (step.sensoryCue?.cueText) {
        step.sensoryCue.cueText = step.sensoryCue.cueText.replace(
          new RegExp(escapedOld, "gi"),
          cleanSubName,
        );
      }
      // Clear stale animal safety checks/gates so annotateTierWithSafety can cleanly re-evaluate
      if (wasAnimalProtein) {
        if (
          step.safetyGate &&
          step.safetyGate.hazard !== "reheating" &&
          step.safetyGate.hazard !== "egg"
        ) {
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
    }

    // Re-evaluate USDA safety gates, dynamic nutrition, and executable stepNodes
    const annotated = annotateTierWithSafety(tier);
    tier.steps = annotated.steps;
    tier.nutrition = calculateTierNutrition(tier.ingredients || [], newDish.servings || 2, k);
    tier.stepNodes = stepsToStepNodes(tier.steps || [], tier.ingredients || []);
  }

  // Update preflight taxonomy, safetyChecks & missing list
  if (newDish.preflight) {
    newDish.preflight.ingredientTaxonomy[cleanSubName] = "HAVE";
    delete newDish.preflight.ingredientTaxonomy[oldIngredientName];
    newDish.preflight.unverifiedMissing = newDish.preflight.unverifiedMissing.filter(
      (m) => cleanName(m) !== targetClean,
    );
    const refIngredients =
      newDish.tiers?.basic?.ingredients ||
      newDish.tiers?.lazy?.ingredients ||
      newDish.tiers?.chef?.ingredients ||
      [];
    newDish.preflight.safetyChecks = identifyRequiredSafetyChecks(refIngredients);
    if (
      newDish.preflight.unverifiedMissing.length === 0 &&
      (newDish.preflight.allergenAlerts || []).length === 0
    ) {
      newDish.preflight.status = "PASS";
      newDish.preflight.reasons = [];
    }
  }

  return newDish;
}

/**
 * Resolves an optional accent or non-critical item by dropping it cleanly from dish and preflight,
 * recalculating dynamic nutrition and rebuilding stepNodes across all tiers.
 */
export function dropNonCriticalAccentInDish(dish: DishConcept, accentName: string): DishConcept {
  const newDish: DishConcept = JSON.parse(JSON.stringify(dish));
  const cName = cleanName(accentName);

  const tierKeys: (keyof DishConcept["tiers"])[] = ["lazy", "basic", "chef"];
  for (const k of tierKeys) {
    const tier = newDish.tiers?.[k];
    if (!tier) continue;

    if (tier.ingredients && Array.isArray(tier.ingredients)) {
      tier.ingredients = tier.ingredients.filter((ing: VerifiedIngredient | string) => {
        if (!ing) return false;
        const obj =
          typeof ing === "object" && ing !== null
            ? (ing as unknown as Record<string, unknown>)
            : null;
        const ingName =
          typeof ing === "string" ? ing : obj?.["name"] || obj?.["item"] || obj?.["title"];
        return cleanName(ingName) !== cName;
      });
    }

    // Clean up accent reference from step instructions
    const escapedAccent = accentName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    for (const step of tier.steps || []) {
      if (!step || typeof step.instruction !== "string") continue;
      step.instruction = step.instruction
        .replace(
          new RegExp(
            `(?:,\\s*)?(?:and\\s+)?(?:garnish|finish|top|serve)\\s+with\\s+\\*{0,2}(?:\\d+(?:\\.\\d+)?\\s*(?:g|kg|ml|l|tbsp|tsp|cup|cups|oz|lb|cloves?|pcs|pieces?)\\s+)?${escapedAccent}\\*{0,2}\\.?`,
            "gi",
          ),
          ".",
        )
        .replace(
          new RegExp(
            `\\*{0,2}(?:\\d+(?:\\.\\d+)?\\s*(?:g|kg|ml|l|tbsp|tsp|cup|cups|oz|lb|cloves?|pcs|pieces?)\\s+)?${escapedAccent}\\*{0,2}`,
            "gi",
          ),
          "",
        )
        .replace(/\s{2,}/g, " ")
        .replace(/\s+\./g, ".")
        .replace(/\.\.+/g, ".")
        .trim();
    }

    // Recalculate dynamic nutrition & rebuild stepNodes without dropped accent
    tier.nutrition = calculateTierNutrition(tier.ingredients || [], newDish.servings || 2, k);
    tier.stepNodes = stepsToStepNodes(tier.steps || [], tier.ingredients || []);
  }

  if (newDish.missingAccents && Array.isArray(newDish.missingAccents)) {
    newDish.missingAccents = newDish.missingAccents.filter((a: MissingAccent | string) => {
      if (!a) return false;
      const obj =
        typeof a === "object" && a !== null ? (a as unknown as Record<string, unknown>) : null;
      const aName =
        typeof a === "string" ? a : obj?.["name"] || obj?.["item"] || obj?.["ingredient"] || "";
      return cleanName(aName) !== cName;
    });
  }

  if (newDish.preflight) {
    delete newDish.preflight.ingredientTaxonomy[accentName];
    newDish.preflight.unverifiedMissing = newDish.preflight.unverifiedMissing.filter(
      (m) => cleanName(m) !== cName,
    );
    if (
      newDish.preflight.unverifiedMissing.length === 0 &&
      (newDish.preflight.allergenAlerts || []).length === 0
    ) {
      newDish.preflight.status = "PASS";
      newDish.preflight.reasons = [];
    }
  }

  return newDish;
}
