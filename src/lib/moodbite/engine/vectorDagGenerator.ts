import type {
  CookingStep,
  DishConcept,
  FlavorProfile,
  PantryItem,
  SerializedTierAstSnapshot,
  StrictnessLevel,
  TierData,
  TierId,
  UserPreferences,
  VerifiedIngredient,
  VibeAttributes,
} from "../types";
import { parseQuantity } from "@/utils/quantityDeduction";
import { resolveEnglishCanonicalIngredient } from "../../i18n/culinaryDictionary";
import { translateCanonicalTerm } from "../../i18n/morphology";
import { CUISINE_TRANSLATIONS } from "../../i18n/dictionaryEquipmentAndVibes";
import type { CulinaryMotif } from "./culinaryMotifs";
import {
  compileScheduleToAST,
  realizeASTToCookingSteps,
  resolveApplianceMode,
  toSerializedAstNodes,
  type ApplianceRealizationMode,
} from "./astTextRealizer";
import {
  enforceChefFiveStepContractLocale,
  localizeSynthesizedTitleForLocale,
  realizeAstStepsForLocale,
  realizeTierMetadataLocale,
} from "./realizers";
import {
  auditIngredientsForAllergens,
  getSmartAllergenSubstitute,
  isIngredientDietaryBlocked,
} from "../allergenSafety";
import { detectSodiumHeavySource } from "../culinaryClassifiers";
import { scaleDishConcept } from "../culinaryScaling";
import { verifyStructuralBinding } from "../culinaryGraph";
import { annotateTierWithSafety } from "../foodSafety";
import { applySafeTypoCorrection, isInedibleOrBizarre } from "../ingredientNormalizer";
import { getFallbackSubstitutes } from "../ingredientSubstitutes";
import { calculateTierNutrition } from "../nutritionCalculator";
import { stepsToStepNodes } from "../postRecoveryEngine";
import { solveCosineBridges, type FlavorSpaceAnalysis12D } from "./flavorVector12D";
import {
  buildMasterArchetypeDag,
  getIngredientPhysics,
  isHashTuberOrRoot,
  isOatPorridgeStarch,
  isReadyOrFlatbreadStarch,
  isSweetFruitItem,
  pruneDagForTier,
  requiresWetSimmerOrBoil,
  resolveConcentrationAwareAmount,
  selectCohesivePantrySubgraph,
  type PantrySlotItem,
} from "./cookingDag";
import { solveDagScheduleCSP } from "./cspScheduler";
import { applyTierTechniqueTransforms } from "./tierTechniqueCompiler";
import {
  generateCandidateBeam,
  selectDiverseBeamSet,
  type BeamCandidate,
} from "./beamSearchSolver";

/**
 * MoodBite Engine 3.0 — Phase 1.3 & 1.4:
 * End-to-End Deterministic Vector Flavor Graph + Cooking DAG Recipe Compiler
 */

function cleanDisplayStr(val: string): string {
  return (val || "")
    .replace(/[*_]/g, "")
    .replace(/[\n\r]+/g, " ")
    .replace(/\{\{[^}]*\}\}/g, "")
    .trim();
}

function sanitizeAndFilterPantry(
  rawPantry: PantryItem[],
  allergens: string[],
  customDietaryBlocks: string[],
): PantryItem[] {
  const result: PantryItem[] = [];
  for (const item of rawPantry || []) {
    if (!item || typeof item.name !== "string") continue;
    let name = cleanDisplayStr(item.name);
    if (!name || item.isInedible || isInedibleOrBizarre(name)) continue;

    name = applySafeTypoCorrection(name);

    if (allergens.length > 0) {
      const audit = auditIngredientsForAllergens([{ name }], allergens);
      if (!audit.safe) {
        // Smart Allergen Adaptation: instead of dropping vital anchors (pasta/soy/dairy),
        // transform them into their verified allergen-safe culinary counterpart!
        const smartSub = getSmartAllergenSubstitute(name, allergens, customDietaryBlocks);
        if (smartSub && !result.some((r) => r.name.toLowerCase() === smartSub.name.toLowerCase())) {
          result.push({
            name: smartSub.name,
            amount: cleanDisplayStr(item.amount || "") || undefined,
          });
        }
        continue;
      }
    }
    if (
      customDietaryBlocks.length > 0 &&
      isIngredientDietaryBlocked(name, [], customDietaryBlocks)
    ) {
      const smartSub = getSmartAllergenSubstitute(name, allergens, customDietaryBlocks);
      if (smartSub && !result.some((r) => r.name.toLowerCase() === smartSub.name.toLowerCase())) {
        result.push({
          name: smartSub.name,
          amount: cleanDisplayStr(item.amount || "") || undefined,
        });
      }
      continue;
    }

    result.push({
      ...item,
      name,
      amount: cleanDisplayStr(item.amount || "") || undefined,
    });
  }
  return result;
}

function defaultAmountForRole(role: PantrySlotItem["physics"]["role"]): string {
  switch (role) {
    case "protein":
      return "300g";
    case "egg":
      return "4";
    case "starch_boil":
    case "starch_simmer":
    case "starch_roast":
      return "200g";
    case "veg_dense":
    case "veg_medium":
      return "180g";
    case "veg_leafy":
      return "100g";
    case "aromatic_hardy":
      return "1 medium";
    case "aromatic_delicate":
      return "2 cloves";
    case "fat_cooking":
    case "fat_mount":
      return "1 tbsp";
    case "acid":
      return "1 tbsp";
    case "liquid_sauce":
      return "80ml";
    case "herb_finish":
    case "crunch_finish":
      return "1 tbsp";
    default:
      return "To taste";
  }
}

function detectSweetBreakfastPantry(foodSlots: PantrySlotItem[]): boolean {
  const hasOatsOrSweetBread =
    foodSlots.some((s) => isOatPorridgeStarch(s.name)) ||
    (foodSlots.some((s) => isReadyOrFlatbreadStarch(s.name)) &&
      foodSlots.some((s) => isSweetFruitItem(s.name)));
  if (!hasOatsOrSweetBread) return false;
  const hasSweetCompanion = foodSlots.some(
    (s) =>
      isSweetFruitItem(s.name) ||
      /\b(honey|maple|syrup|jam|jelly|cinnamon|vanilla|peanut butter|almond butter|nut butter)\b/i.test(
        s.name,
      ),
  );
  const hasSavoryAnchor = foodSlots.some(
    (s) =>
      s.physics.role === "protein" ||
      s.physics.role === "egg" ||
      s.physics.role === "aromatic_hardy" ||
      s.physics.role === "aromatic_delicate" ||
      /\b(tomato|soy|fish sauce|salsa|broth|stock|pesto|cheese|parmesan|feta|cheddar|mozzarella)\b/i.test(
        s.name,
      ),
  );
  return hasSweetCompanion && !hasSavoryAnchor;
}

/**
 * Selects the optimal culinary archetype from physical pantry composition, cuisine, vibe, and exclusions.
 */
function selectOptimalDagArchetype(
  foodSlots: PantrySlotItem[],
  cuisineFilter: string,
  vibeText: string,
  excludeArchetypes: string[],
  applianceMode: ApplianceRealizationMode,
  excludeTitles: string[] = [],
  archetypeAffinity?: Record<string, number>,
): DishConcept["archetype"] {
  const roles = foodSlots.map((s) => s.physics.role);
  const hasEgg = roles.includes("egg");
  const hasNonEggFood = foodSlots.some((s) => s.physics.role !== "egg" && !s.isStaple);
  const hasProtein = roles.includes("protein");
  const hasRawSearingProtein = foodSlots.some(
    (s) =>
      s.physics.role === "protein" &&
      s.physics.proceduralHint !== "warm_legume" &&
      s.physics.proceduralHint !== "warm_cooked_protein",
  );
  const hasWarmLegume = foodSlots.some(
    (s) => s.physics.role === "protein" && s.physics.proceduralHint === "warm_legume",
  );
  const hasBoilStarch = roles.includes("starch_boil");
  const hasSimmerStarch = foodSlots.some(
    (s) => s.physics.role === "starch_simmer" && !isReadyOrFlatbreadStarch(s.name),
  );
  const hasBreadOrFlatbread = foodSlots.some((s) => isReadyOrFlatbreadStarch(s.name));
  const hasRawSimmerStarch = foodSlots.some(
    (s) => s.physics.role === "starch_simmer" && requiresWetSimmerOrBoil(s),
  );
  const hasDenseVeg = roles.includes("veg_dense");
  const hasHashTuber = foodSlots.some((s) => isHashTuberOrRoot(s.name));
  const hasMediumVeg = roles.includes("veg_medium") || roles.includes("veg_leafy");
  const hasLiquidSauce = roles.includes("liquid_sauce");
  const hasAnyStarchOrVeg =
    hasBoilStarch || hasSimmerStarch || hasBreadOrFlatbread || hasDenseVeg || hasMediumVeg;

  const excluded = new Set((excludeArchetypes || []).map((a) => a.toLowerCase()));
  const cLower = (cuisineFilter || "").toLowerCase();
  const vLower = (vibeText || "").toLowerCase();

  // 1. Hard Egg-Only Guard: never route pure egg pantry to toss/braise/al-dente!
  if (hasEgg && !hasNonEggFood) {
    if (!excluded.has("frittata")) return "frittata";
    return "skillet-omelet";
  }

  // 2. Egg + Veg (without pasta/rice/meat) -> Frittata / Skillet-Omelet
  if (hasEgg && !hasProtein && !hasBoilStarch && !hasSimmerStarch) {
    if (!excluded.has("frittata")) return "frittata";
    if (!excluded.has("skillet-omelet")) return "skillet-omelet";
  }

  // 3. Single-Protein or Multi-Protein Carb-Free / Veg-Free / Broth-Free Guard -> Pan-Sear!
  const requestsSoupOrBraise = /soup|broth|ramen|stew|braise|curry/i.test(vLower);
  if (hasProtein && !hasAnyStarchOrVeg && !hasEgg && !hasLiquidSauce && !requestsSoupOrBraise) {
    if (!excluded.has("pan-sear")) return "pan-sear";
    if (!excluded.has("braise")) return "braise";
    return "hash";
  }

  const hasFreshSaladItem = foodSlots.some((s) =>
    /\b(cucumber|avocado|lettuce|romaine|feta|canned tuna|canned salmon)\b/i.test(s.name),
  );
  const hasColdDressingItem = foodSlots.some((s) =>
    /\b(tahini|yogurt|lemon|lime|vinegar|olive oil|mustard)\b/i.test(s.name),
  );
  const hasCheeseItem = foodSlots.some((s) =>
    /\b(cheese|cheddar|mozzarella|parmesan|gruyere|feta)\b/i.test(s.name),
  );

  // Score candidate non-egg archetypes
  const candidates: Array<{ archetype: DishConcept["archetype"]; score: number }> = [
    { archetype: "pan-sear", score: 50 },
    { archetype: "toss", score: 48 },
    { archetype: "braise", score: 45 },
    { archetype: "hash", score: 42 },
    { archetype: "broth", score: 30 },
    { archetype: "composed-bowl", score: 26 },
    { archetype: "handheld-wrap", score: 24 },
    { archetype: "baked-gratin", score: 22 },
  ];

  for (const c of candidates) {
    if (c.archetype === "pan-sear") {
      if (hasRawSearingProtein) c.score += 25;
      if (
        hasBreadOrFlatbread &&
        !hasSimmerStarch &&
        !hasBoilStarch &&
        !hasRawSearingProtein &&
        !hasCheeseItem
      ) {
        c.score += 18;
      }
      if (hasEgg && !hasProtein) c.score -= 40;
      if (applianceMode === "air_fryer" || applianceMode === "sheet_pan") c.score += 22;
      if (cLower.includes("french") || cLower.includes("mediterranean")) c.score += 12;
      if (/\bpan[\s-]?sear|\bseared\b/i.test(vLower)) c.score += 22;
    }
    if (c.archetype === "toss") {
      if (hasBoilStarch) c.score += 35;
      if (hasWarmLegume) c.score += 18;
      if (hasEgg && !hasProtein && (hasBoilStarch || hasSimmerStarch)) c.score += 25;
      if (cLower.includes("asian") || cLower.includes("italian")) c.score += 24;
      if (hasProtein && (hasDenseVeg || hasMediumVeg) && cLower.includes("asian")) c.score += 18;
      if (/quick|fast|stir[\s-]?fry|toss/i.test(vLower)) c.score += 15;
    }
    if (c.archetype === "braise") {
      if (hasSimmerStarch) c.score += 28;
      if (hasWarmLegume) c.score += 20;
      if (hasEgg && !hasProtein) c.score -= 35;
      if (hasLiquidSauce) c.score += 20;
      if (/cozy|braise|curry|stew|comfort/i.test(vLower)) c.score += 22;
      if (cLower.includes("indian")) c.score += 20;
    }
    if (c.archetype === "hash") {
      if (hasHashTuber && !hasBoilStarch && !hasRawSimmerStarch) c.score += 30;
      else if (hasDenseVeg && !hasBoilStarch && !hasRawSimmerStarch) c.score += 8;
      if (
        /\bcrispy\b|\bhash\b/i.test(vLower) ||
        (/\bskillet\b/i.test(vLower) &&
          !/\b(pan[\s-]?sear|seared|brais|stir[\s-]?fry|omelet|frittata|gratin|casserole)\b/i.test(
            vLower,
          ) &&
          !hasRawSimmerStarch &&
          !hasBoilStarch)
      ) {
        c.score += 18;
      }
      if ((hasRawSimmerStarch || hasBoilStarch) && !/\bhash\b/i.test(vLower)) {
        c.score -= 20;
      }
    }
    if (c.archetype === "broth") {
      const requestsBrothVibe = /soup|broth|ramen|bouillon|pho|light/i.test(vLower);
      const hasBrothItem = foodSlots.some((s) =>
        /broth|stock|bouillon/i.test(resolveEnglishCanonicalIngredient(s.name) || s.name),
      );
      if (requestsBrothVibe) c.score += 55;
      if (hasBrothItem) c.score += 45;
      if (requestsBrothVibe && hasBrothItem) c.score += 25;
    }
    if (c.archetype === "composed-bowl") {
      const requestsBowlVibe =
        /\b(bowl|salad|cold|no[\s-]?cook|fresh|mediterranean\s*bowl|buddha)\b/i.test(vLower);
      if (
        hasFreshSaladItem &&
        (hasWarmLegume || hasColdDressingItem || hasSimmerStarch) &&
        !hasBoilStarch
      ) {
        c.score += 48;
      }
      if (requestsBowlVibe) c.score += 52;
      if (cLower.includes("mediterranean") && hasFreshSaladItem && !hasBoilStarch) c.score += 16;
      if (hasBoilStarch && !requestsBowlVibe) c.score -= 35;
    }
    if (c.archetype === "handheld-wrap") {
      const requestsWrapVibe =
        /\b(wrap|taco|quesadilla|melt|toast|tartine|pita|flatbread|burrito)\b/i.test(vLower);
      if (hasBreadOrFlatbread && !hasBoilStarch && !hasRawSimmerStarch) {
        c.score += 52;
        if (hasCheeseItem || hasWarmLegume || hasProtein) c.score += 18;
      }
      if (requestsWrapVibe) c.score += 55;
    }
    if (c.archetype === "baked-gratin") {
      const requestsBakedVibe = /\b(gratin|casserole|baked|bake|shepherd|pot\s*pie|pie)\b/i.test(
        vLower,
      );
      if (requestsBakedVibe) c.score += 75;
      if (applianceMode === "sheet_pan" && hasHashTuber && hasCheeseItem) c.score += 36;
    }

    if (excluded.has(c.archetype)) {
      c.score -= 100;
    }

    if (archetypeAffinity && typeof archetypeAffinity[c.archetype] === "number") {
      c.score += Math.min(25, archetypeAffinity[c.archetype]! * 4);
    }

    if (excludeTitles.length > 0) {
      const titleMatches = excludeTitles.filter((t) => {
        const tLower = t.toLowerCase();
        if (c.archetype === "pan-sear" && /pan-sear|skillet sear/i.test(tLower)) return true;
        if (c.archetype === "toss" && /toss|stir-fry/i.test(tLower)) return true;
        if (c.archetype === "braise" && /brais|curry|stew/i.test(tLower)) return true;
        if (c.archetype === "hash" && /hash/i.test(tLower)) return true;
        if (c.archetype === "broth" && /broth|soup|caldo/i.test(tLower)) return true;
        if (c.archetype === "composed-bowl" && /\bbowl\b|salad/i.test(tLower)) return true;
        if (c.archetype === "handheld-wrap" && /wrap|quesadilla|taco|melt/i.test(tLower))
          return true;
        if (c.archetype === "baked-gratin" && /gratin|casserole|bake|pie/i.test(tLower))
          return true;
        return false;
      }).length;
      c.score -= titleMatches * 35;
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]!.archetype;
}

function inferFlavorProfile(
  cuisineFilter: string,
  slots: PantrySlotItem[],
  recentFlavorProfiles: string[] = [],
): FlavorProfile {
  const cLower = (cuisineFilter || "").toLowerCase();
  const names = slots.map((s) => s.name.toLowerCase()).join(" ");
  const candidates: FlavorProfile[] = [];

  if (cLower.includes("asian") || /soy|ginger|sesame|miso/i.test(names))
    candidates.push("soy-ginger");
  if (cLower.includes("indian") || /curry|cumin|turmeric/i.test(names))
    candidates.push("spiced-curry");
  if (cLower.includes("mexican") || /lime|cilantro|chili|jalapeno/i.test(names))
    candidates.push("smoky-citrus");
  if (/tomato|passata/i.test(names)) candidates.push("tomato-acidic");
  if (
    cLower.includes("mediterranean") ||
    cLower.includes("italian") ||
    cLower.includes("french") ||
    /garlic|herb|lemon|parsley|basil|thyme/i.test(names)
  ) {
    candidates.push("herb-garlic");
  }

  const fallbackOrder: FlavorProfile[] = [
    "homestyle-savory",
    "herb-garlic",
    "smoky-citrus",
    "soy-ginger",
    "tomato-acidic",
    "spiced-curry",
  ];
  for (const fb of fallbackOrder) {
    if (!candidates.includes(fb)) candidates.push(fb);
  }

  const recentSet = new Set((recentFlavorProfiles || []).map((f) => f.toLowerCase().trim()));
  const unvisited = candidates.find((c) => !recentSet.has(c.toLowerCase()));
  return unvisited || candidates[0] || "homestyle-savory";
}

function synthesizeDishTitle(
  archetype: DishConcept["archetype"],
  foodSlots: PantrySlotItem[],
  cuisineFilter: string,
  applianceMode: ApplianceRealizationMode,
  excludeTitles: string[],
): string {
  const primary =
    foodSlots.find((s) => s.physics.role === "protein" || s.physics.role === "egg") ||
    foodSlots.find((s) => s.physics.role === "starch_boil" || s.physics.role === "starch_simmer") ||
    foodSlots[0];

  const secondary = foodSlots.find(
    (s) =>
      s !== primary &&
      !s.isStaple &&
      ["veg_dense", "veg_medium", "veg_leafy", "starch_boil", "starch_simmer", "protein"].includes(
        s.physics.role,
      ) &&
      s.name.toLowerCase() !== primary?.name.toLowerCase(),
  );

  const cleanTitleNoun = (n: string) =>
    n.replace(/^(?:canned|jarred|packaged|boxed|frozen|fresh|raw|organic)\s+/i, "").trim();

  const pName = cleanTitleNoun(primary?.name || "Pantry");
  const sName = secondary ? cleanTitleNoun(secondary.name) : undefined;
  const pairLabel = sName ? `${pName} & ${sName}` : pName;

  const hasCustomCuisine = Boolean(
    cuisineFilter && cuisineFilter !== "Any / Auto" && cuisineFilter.toLowerCase() !== "homestyle",
  );
  const cuisinePrefix = hasCustomCuisine ? `${cuisineFilter} ` : "";

  const isSweetBreakfast = detectSweetBreakfastPantry(foodSlots);
  const hasCheeseSlot = foodSlots.some((s) =>
    /\b(cheese|cheddar|mozzarella|feta|gruyere|parmesan|pecorino|provolone)\b/i.test(s.name),
  );

  let baseTitle = "";
  if (isSweetBreakfast && foodSlots.some((s) => isOatPorridgeStarch(s.name))) {
    baseTitle = `${cuisinePrefix}Creamy Stovetop ${pairLabel} Porridge`.trim();
  } else if (
    archetype === "handheld-wrap" ||
    (primary && isReadyOrFlatbreadStarch(primary.name) && hasCheeseSlot)
  ) {
    baseTitle = hasCheeseSlot
      ? `${cuisinePrefix}Golden ${pairLabel} Skillet Melt`.trim()
      : `${cuisinePrefix}Spiced ${pairLabel} Wrap`.trim();
  } else if (archetype === "composed-bowl") {
    baseTitle = `${cuisinePrefix}Vibrant ${pairLabel} Power Bowl`.trim();
  } else if (archetype === "baked-gratin") {
    baseTitle = `${cuisinePrefix}Bubbling Baked ${pairLabel} Gratin`.trim();
  } else if (archetype === "frittata") {
    baseTitle = `${cuisinePrefix}Skillet ${pairLabel} Frittata`.trim();
  } else if (archetype === "skillet-omelet") {
    baseTitle = `${cuisinePrefix}Folded ${pairLabel} Skillet Omelet`.trim();
  } else if (applianceMode === "air_fryer") {
    baseTitle = `${cuisinePrefix}Crisp Air-Fryer ${pairLabel}`.trim();
  } else if (applianceMode === "sheet_pan") {
    baseTitle = `${cuisinePrefix}Roasted Sheet-Pan ${pairLabel}`.trim();
  } else if (applianceMode === "microwave") {
    baseTitle = `${cuisinePrefix}Quick Steamed ${pairLabel} Bowl`.trim();
  } else if (applianceMode === "instant_pot") {
    baseTitle = `${cuisinePrefix}Pressure-Braised ${pairLabel}`.trim();
  } else if (archetype === "toss") {
    const suffix = /asian/i.test(cuisineFilter) ? "Stir-Fry" : "Skillet Toss";
    baseTitle = `${cuisinePrefix}${pairLabel} ${suffix}`.trim();
  } else if (archetype === "braise") {
    baseTitle = `${cuisinePrefix}One-Pan Braised ${pairLabel}`.trim();
  } else if (archetype === "broth") {
    baseTitle = `${cuisinePrefix}Aromatic ${pairLabel} Broth Bowl`.trim();
  } else if (archetype === "hash") {
    baseTitle = `${cuisinePrefix}Crispy ${pairLabel} Skillet Hash`.trim();
  } else if (
    primary?.physics.proceduralHint === "warm_legume" ||
    primary?.physics.proceduralHint === "warm_cooked_protein"
  ) {
    baseTitle = `${cuisinePrefix}Savory ${pairLabel} Skillet`.trim();
  } else {
    baseTitle = `${cuisinePrefix}Pan-Seared ${pairLabel} Skillet`.trim();
  }

  // Ensure uniqueness against excludeTitles
  const excludedLower = new Set((excludeTitles || []).map((t) => t.toLowerCase().trim()));
  const titlePrefixes = ["", "Chef's ", "Rustic ", "Artisan ", "Homestyle ", "Golden "];
  for (const prefix of titlePrefixes) {
    const candidate = `${prefix}${baseTitle}`.trim();
    if (!excludedLower.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return `Chef's ${baseTitle}`;
}

function resolvePrimaryVesselLabel(
  userEquipment: string[],
  archetype: DishConcept["archetype"],
): "pot" | "skillet" {
  const hasPot = userEquipment.some((e) => /\bpot\b/i.test(e));
  const hasPan = userEquipment.some(
    (e) => /\b(pan|skillet|wok)\b/i.test(e) && !/sheet\s*pan/i.test(e),
  );
  if (hasPot && (!hasPan || archetype === "broth" || archetype === "braise")) {
    return "pot";
  }
  return "skillet";
}

function resolveTierEquipment(
  tier: TierId,
  userEquipment: string[],
  applianceMode: ApplianceRealizationMode,
  usedSecondaryVessel: boolean,
  archetype: DishConcept["archetype"],
): string[] {
  if (applianceMode === "air_fryer") return ["Air Fryer"];
  if (applianceMode === "sheet_pan") return ["Sheet Pan"];
  if (applianceMode === "microwave") return ["Microwave"];
  if (applianceMode === "instant_pot") return ["Instant Pot"];

  if (tier === "lazy" || !usedSecondaryVessel) {
    return [resolvePrimaryVesselLabel(userEquipment, archetype) === "pot" ? "1 Pot" : "1 Pan"];
  }

  return ["1 Pan", "1 Pot"];
}

/**
 * Generates a full 3-Tier `DishConcept` using the 12D Vector Flavor Space,
 * Topological Cooking DAG, CSP Thermal Scheduler, and AST Micro-NLG Realizer.
 */
function resolveTasteMemoryCuisine(
  cuisineFilter: string,
  userPreferences?: Partial<UserPreferences>,
): string {
  if (cuisineFilter && cuisineFilter !== "Any / Auto" && cuisineFilter.toLowerCase() !== "auto") {
    return cuisineFilter;
  }
  if (!userPreferences || userPreferences.pantryMemoryEnabled === false) {
    return cuisineFilter;
  }
  const affinity = userPreferences.cuisineAffinity || {};
  let bestCuisine = "";
  let bestScore = 0;
  for (const [tag, score] of Object.entries(affinity)) {
    if (typeof score === "number" && score > bestScore) {
      bestScore = score;
      bestCuisine = tag;
    }
  }
  return bestScore > 0 && bestCuisine ? bestCuisine : cuisineFilter;
}

/**
 * Enforces the Formalized 5-Phase Chef Contract (>= 5 steps) even on minimal 1-2 item pantries.
 * Always inserts vessel preheat BEFORE the first heated cooking step (never after searing).
 */
function enforceChefFiveStepContract(
  rawSteps: CookingStep[],
  applianceMode: ApplianceRealizationMode,
  primaryVesselLabel: string,
  hasMeatProtein: boolean = true,
  language: "en" | "ru" | "de" = "en",
): CookingStep[] {
  return enforceChefFiveStepContractLocale(
    rawSteps,
    applianceMode,
    primaryVesselLabel,
    hasMeatProtein,
    language,
  );
}

export function generateVectorDagDish(
  pantry: PantryItem[],
  servings: number = 2,
  equipment: string[] = ["1 Pan"],
  strictness: StrictnessLevel = "staples",
  cuisineFilter: string = "Any / Auto",
  excludeTitles: string[] = [],
  recentFlavorProfiles: string[] = [],
  vibeText: string = "",
  allergens: string[] = [],
  customDietaryBlocks: string[] = [],
  excludeArchetypes: string[] = [],
  userPreferences?: Partial<UserPreferences>,
  vibeAttributes?: VibeAttributes,
  language: "en" | "ru" | "de" = "en",
  forcedBeamCandidate?: BeamCandidate,
): DishConcept {
  const effectiveBlocks =
    userPreferences?.pantryMemoryEnabled !== false &&
    Array.isArray(userPreferences?.dislikedIngredients) &&
    userPreferences.dislikedIngredients.length > 0
      ? [...customDietaryBlocks, ...userPreferences.dislikedIngredients]
      : customDietaryBlocks;

  const vibeAttrTokens = vibeAttributes
    ? [
        vibeAttributes.texture,
        vibeAttributes.flavor,
        vibeAttributes.heatLevel,
        vibeAttributes.heaviness,
        vibeAttributes.dishFormat || vibeAttributes.style,
      ]
        .map((v) => (v || "").trim())
        .filter(Boolean)
    : [];
  const effectiveVibeText =
    vibeAttrTokens.length > 0
      ? [vibeText.trim(), ...vibeAttrTokens].filter(Boolean).join(" • ")
      : vibeText;

  const resolvedInputCuisine = resolveTasteMemoryCuisine(cuisineFilter, userPreferences);
  const safePantry = sanitizeAndFilterPantry(pantry, allergens, effectiveBlocks);
  const effectiveEquipment =
    Array.isArray(equipment) && equipment.length > 0 ? equipment : ["1 Pan"];
  const applianceMode = resolveApplianceMode(effectiveEquipment);

  // Select cohesive pantry subgraph (prevents conflicting multi-protein / multi-starch skillets & rotates unused proteins on alternates)
  const foodSlots: PantrySlotItem[] = selectCohesivePantrySubgraph(safePantry, {
    excludeTitles,
    cuisineFilter: resolvedInputCuisine,
    vibeText: effectiveVibeText,
  });

  // Determine permitted baseline staples (Olive Oil, Salt, Black Pepper) if safe under dietary/allergen blocks & user preferences
  const hasExplicitStaplesPref = Array.isArray(userPreferences?.alwaysAssumeStaples);
  const allowedStaplesLower = hasExplicitStaplesPref
    ? userPreferences!.alwaysAssumeStaples!.map((s) => s.toLowerCase().trim())
    : null;
  const isStapleAllowed = (candidates: string[]): boolean => {
    if (!allowedStaplesLower) return true;
    if (allowedStaplesLower.length === 0) return false;
    return allowedStaplesLower.some((s) => candidates.some((c) => s.includes(c) || c.includes(s)));
  };

  const isSweetBreakfast = detectSweetBreakfastPantry(foodSlots);
  const hasMeatProtein = foodSlots.some(
    (s) =>
      s.physics.role === "protein" &&
      s.physics.proceduralHint !== "warm_legume" &&
      s.physics.proceduralHint !== "undisturbed_tofu_crust" &&
      s.physics.proceduralHint !== "warm_cooked_protein",
  );

  const canUseOliveOil =
    !isSweetBreakfast &&
    isStapleAllowed(["oil", "olive oil", "cooking oil"]) &&
    !isIngredientDietaryBlocked("Olive Oil", effectiveBlocks) &&
    (allergens.length === 0 ||
      auditIngredientsForAllergens([{ name: "Olive Oil" }], allergens).safe);
  const hasPantryCookingFat = foodSlots.some((s) => s.physics.role === "fat_cooking");

  const stapleSlots: PantrySlotItem[] = [];
  if (!hasPantryCookingFat && canUseOliveOil) {
    stapleSlots.push({
      name: "Olive Oil",
      amount: "1 tbsp",
      isFromPantry: false,
      isStaple: true,
      physics: getIngredientPhysics("Olive Oil"),
    });
  }

  const seasoningStaples: { salt?: string | undefined; pepper?: string | undefined } = {
    salt:
      isStapleAllowed(["salt"]) && !isIngredientDietaryBlocked("Salt", effectiveBlocks)
        ? "Salt"
        : undefined,
    pepper:
      !isSweetBreakfast &&
      isStapleAllowed(["pepper", "black pepper"]) &&
      !isIngredientDietaryBlocked("Black Pepper", effectiveBlocks)
        ? "Black Pepper"
        : undefined,
  };

  // Select optimal DAG archetype & Named Culinary Classic motif via multi-objective Beam Search
  const beamCandidates = forcedBeamCandidate
    ? [forcedBeamCandidate]
    : generateCandidateBeam(foodSlots, safePantry, {
        cuisineFilter: resolvedInputCuisine,
        vibeText: effectiveVibeText,
        vibeAttributes,
        applianceMode,
        excludeArchetypes,
        excludeTitles,
        recentFlavorProfiles,
        userPreferences,
      });

  const bestBeam = beamCandidates[0];
  const archetype =
    bestBeam?.archetype ??
    selectOptimalDagArchetype(
      foodSlots,
      resolvedInputCuisine,
      effectiveVibeText,
      excludeArchetypes,
      applianceMode,
      excludeTitles,
      userPreferences?.pantryMemoryEnabled !== false
        ? userPreferences?.archetypeAffinity
        : undefined,
    );

  const cInputLower = (resolvedInputCuisine || "").toLowerCase().trim();
  const hasExplicitCuisine = Boolean(
    cInputLower &&
    cInputLower !== "any / auto" &&
    cInputLower !== "auto" &&
    cInputLower !== "homestyle",
  );
  const candidateMotif: CulinaryMotif | null = bestBeam?.motif ?? null;
  const activeMotif: CulinaryMotif | null =
    candidateMotif &&
    (!hasExplicitCuisine ||
      candidateMotif.cuisineTag.toLowerCase().includes(cInputLower) ||
      (cInputLower.includes("greek") && candidateMotif.cuisineTag === "Mediterranean"))
      ? candidateMotif
      : null;

  const selectedPantryItems: PantryItem[] = foodSlots.map((s) => ({
    name: s.name,
    amount: s.amount,
  }));

  // Run Phase 1.1: 12D Sensory Vector & Cosine Similarity Bridge Solver
  const flavorAnalysis: FlavorSpaceAnalysis12D = solveCosineBridges(selectedPantryItems, {
    cuisineFilter: resolvedInputCuisine,
    archetype,
    vibeText: effectiveVibeText,
    strictness,
    allergens,
    customDietaryBlocks: effectiveBlocks,
    maxBridges: 3,
  });

  const inferredProfile = inferFlavorProfile(resolvedInputCuisine, foodSlots, recentFlavorProfiles);
  const recentSetLower = new Set((recentFlavorProfiles || []).map((f) => f.toLowerCase().trim()));
  const flavorProfile =
    bestBeam?.flavorProfile && !recentSetLower.has(bestBeam.flavorProfile.toLowerCase())
      ? bestBeam.flavorProfile
      : inferredProfile;
  const bindingReport = verifyStructuralBinding(selectedPantryItems, archetype);
  const masterDag = buildMasterArchetypeDag(archetype);

  // Allow secondary pot ONLY if user explicitly listed >= 2 vessels (e.g., ["1 Pan", "1 Pot"])
  const userAllowsMultiVessel =
    applianceMode === "stovetop" &&
    effectiveEquipment.length > 1 &&
    effectiveEquipment.some((e) => /pot/i.test(e));

  const primaryVesselLabel = resolvePrimaryVesselLabel(effectiveEquipment, archetype);

  const excludedTitlesSet = new Set((excludeTitles || []).map((t) => t.toLowerCase().trim()));
  const localizedMotifTitle = activeMotif
    ? activeMotif.titles[language] || activeMotif.titles.en
    : "";
  const primaryTitleSlot =
    foodSlots.find((s) => s.physics.role === "protein" || s.physics.role === "egg") ||
    foodSlots.find((s) => s.physics.role === "starch_boil" || s.physics.role === "starch_simmer") ||
    foodSlots[0];
  const secondaryTitleSlot = foodSlots.find(
    (s) =>
      s !== primaryTitleSlot &&
      !s.isStaple &&
      ["veg_dense", "veg_medium", "veg_leafy", "starch_boil", "starch_simmer", "protein"].includes(
        s.physics.role,
      ) &&
      s.name.toLowerCase() !== primaryTitleSlot?.name.toLowerCase(),
  );
  const cleanTitleNounLocal = (n: string) =>
    n.replace(/^(?:canned|jarred|packaged|boxed|frozen|fresh|raw|organic)\s+/i, "").trim();
  const hasCheeseSlot = foodSlots.some((s) =>
    /\b(cheese|cheddar|mozzarella|feta|gruyere|parmesan|pecorino|provolone)\b/i.test(s.name),
  );

  const title =
    activeMotif && localizedMotifTitle && !excludedTitlesSet.has(localizedMotifTitle.toLowerCase())
      ? localizedMotifTitle
      : language === "en"
        ? synthesizeDishTitle(
            archetype,
            foodSlots,
            resolvedInputCuisine,
            applianceMode,
            excludeTitles,
          )
        : localizeSynthesizedTitleForLocale({
            archetype,
            primaryName: cleanTitleNounLocal(primaryTitleSlot?.name || "Pantry"),
            secondaryName: secondaryTitleSlot
              ? cleanTitleNounLocal(secondaryTitleSlot.name)
              : undefined,
            cuisineFilter: resolvedInputCuisine,
            applianceMode,
            isSweetBreakfast:
              isSweetBreakfast && foodSlots.some((s) => isOatPorridgeStarch(s.name)),
            hasCheeseWrap: Boolean(
              primaryTitleSlot && isReadyOrFlatbreadStarch(primaryTitleSlot.name) && hasCheeseSlot,
            ),
            lang: language,
          });

  const sodiumBaseSource = detectSodiumHeavySource(selectedPantryItems);
  const resolvedCuisine =
    resolvedInputCuisine && resolvedInputCuisine !== "Any / Auto"
      ? resolvedInputCuisine
      : "Chef Contemporary";

  const subCache = new Map<string, string[]>();
  const getCachedSubs = (name: string): string[] => {
    const k = name.toLowerCase();
    const hit = subCache.get(k);
    if (hit) return [...hit];
    const subs = getFallbackSubstitutes(name, allergens, effectiveBlocks);
    subCache.set(k, subs);
    return [...subs];
  };

  // Compile each of the 3 tiers from the unified Master DAG
  const compileTier = (tierId: TierId): TierData => {
    const tierSlots: PantrySlotItem[] = [...foodSlots, ...stapleSlots];

    // In "inspire" mode, incorporate top cosine bridge as an OPTIONAL_ACCENT across tiers
    if (strictness === "inspire" && flavorAnalysis.bridges.length > 0) {
      const topBridge = flavorAnalysis.bridges[0]!;
      const topBridgePhysics = getIngredientPhysics(topBridge.name);
      const includeInTier =
        tierId === "chef" ||
        tierId === "basic" ||
        (tierId === "lazy" &&
          (topBridgePhysics.role === "acid" ||
            topBridgePhysics.role === "herb_finish" ||
            topBridgePhysics.role === "crunch_finish" ||
            topBridgePhysics.role === "liquid_sauce"));
      if (
        includeInTier &&
        !tierSlots.some((s) => s.name.toLowerCase() === topBridge.name.toLowerCase())
      ) {
        tierSlots.push({
          name: topBridge.name,
          amount: topBridge.amount,
          isFromPantry: false,
          isStaple: false,
          isOptionalAccent: true,
          physics: topBridgePhysics,
        });
      }
    }

    const allowMulti = tierId !== "lazy" && userAllowsMultiVessel;
    const prunedNodes = pruneDagForTier(masterDag, tierId, tierSlots, allowMulti);
    const techniqueCompiled = applyTierTechniqueTransforms(
      tierId,
      prunedNodes,
      tierSlots,
      applianceMode,
      strictness,
      effectiveEquipment,
      userPreferences,
    );
    const schedule = solveDagScheduleCSP(techniqueCompiled.nodes, techniqueCompiled.slots);
    const astNodes = compileScheduleToAST(schedule, tierId, applianceMode, primaryVesselLabel, {
      cuisineFilter: resolvedCuisine,
      archetype,
      bindingReport,
      sodiumBaseSource,
      emulsifyCue: techniqueCompiled.emulsifyCue,
      useMicrowaveParSteam: techniqueCompiled.useMicrowaveParSteam,
      shearsFriendlyPrep: techniqueCompiled.shearsFriendlyPrep,
    });
    const serializedNodes = toSerializedAstNodes(astNodes);
    let rawSteps =
      language === "en"
        ? realizeASTToCookingSteps(astNodes, seasoningStaples, "en")
        : realizeAstStepsForLocale(serializedNodes, seasoningStaples, language);

    // Enforce the Formalized 5-Phase Chef Contract (>= 5 steps) even on minimal 1-2 item pantries
    if (tierId === "chef") {
      rawSteps = enforceChefFiveStepContract(
        rawSteps,
        applianceMode,
        primaryVesselLabel,
        hasMeatProtein,
        language,
      );
    }

    const usedSecondary = schedule.stages.some((s) => Boolean(s.stage.usesSecondaryVessel));
    const tierEquipment = resolveTierEquipment(
      tierId,
      effectiveEquipment,
      applianceMode,
      usedSecondary,
      archetype,
    );

    // Assemble VerifiedIngredient[] list in canonical English first for nutrition/safety accuracy
    const verifiedIngredients: VerifiedIngredient[] = [];
    for (const slot of tierSlots) {
      verifiedIngredients.push({
        name: slot.name,
        amount: slot.amount,
        status: slot.isFromPantry
          ? "HAVE"
          : slot.isOptionalAccent
            ? "OPTIONAL_ACCENT"
            : "ASSUMED_STAPLE",
        substitutes: getCachedSubs(slot.name),
      });
    }
    if (
      seasoningStaples.salt &&
      !verifiedIngredients.some((i) => i.name.toLowerCase() === "salt")
    ) {
      verifiedIngredients.push({
        name: seasoningStaples.salt,
        amount: "To taste",
        status: "ASSUMED_STAPLE",
        substitutes: getCachedSubs("Salt"),
      });
    }
    if (
      seasoningStaples.pepper &&
      !verifiedIngredients.some((i) => i.name.toLowerCase() === "black pepper")
    ) {
      verifiedIngredients.push({
        name: seasoningStaples.pepper,
        amount: "To taste",
        status: "ASSUMED_STAPLE",
        substitutes: getCachedSubs("Black Pepper"),
      });
    }

    const realizedTimerSec = rawSteps.reduce((sum, s) => sum + (s.timerSeconds ?? 45), 0);
    const effectiveWallClockSec =
      applianceMode !== "stovetop"
        ? Math.min(schedule.totalWallClockSec, realizedTimerSec)
        : schedule.totalWallClockSec;
    const rawWallMin = Math.max(8, Math.round(effectiveWallClockSec / 60));
    const wallMin = tierId === "lazy" ? Math.min(20, rawWallMin) : rawWallMin;
    const handsMin = Math.max(5, Math.min(wallMin, Math.round(schedule.activeHandsOnSec / 60)));

    const enMeta = realizeTierMetadataLocale({
      tierId,
      archetype,
      equipment: tierEquipment,
      timeMinutes: wallMin,
      shearsFriendlyPrep: techniqueCompiled.shearsFriendlyPrep,
      emulsifyCue: techniqueCompiled.emulsifyCue,
      lang: "en",
    });

    const baseTier: TierData = {
      id: tierId,
      title: enMeta.title,
      badge: enMeta.badge,
      description: enMeta.description,
      timeMinutes: wallMin,
      timeEstimate: enMeta.timeEstimate,
      wallClockMinutes: wallMin,
      activeHandsOnMinutes: handsMin,
      equipment: tierEquipment,
      keyTechnique: enMeta.keyTechnique,
      cleanupRating: tierId === "lazy" ? "low" : usedSecondary ? "medium" : "low",
      ingredients: verifiedIngredients,
      steps: rawSteps,
      nutrition: calculateTierNutrition(verifiedIngredients, 2, tierId),
    };

    const safetyAnnotated = annotateTierWithSafety(baseTier);

    const astSnapshot: SerializedTierAstSnapshot = {
      nodes: serializedNodes,
      seasoningStaples: {
        ...(seasoningStaples.salt ? { salt: seasoningStaples.salt } : {}),
        ...(seasoningStaples.pepper ? { pepper: seasoningStaples.pepper } : {}),
      },
      archetype,
      applianceMode,
      cuisineFilter: resolvedCuisine,
      tierId,
      emulsifyCue: techniqueCompiled.emulsifyCue,
      shearsFriendlyPrep: techniqueCompiled.shearsFriendlyPrep,
      primaryVesselLabel,
      hasMeatProtein,
      usedSecondaryVessel: usedSecondary,
    };
    safetyAnnotated.astSnapshot = astSnapshot;

    if (language !== "en") {
      const locMeta = realizeTierMetadataLocale({
        tierId,
        archetype,
        equipment: tierEquipment,
        timeMinutes: wallMin,
        shearsFriendlyPrep: techniqueCompiled.shearsFriendlyPrep,
        emulsifyCue: techniqueCompiled.emulsifyCue,
        lang: language,
      });
      const toTasteLoc = language === "ru" ? "по вкусу" : "nach Geschmack";
      safetyAnnotated.title = locMeta.title;
      safetyAnnotated.badge = locMeta.badge;
      safetyAnnotated.description = locMeta.description;
      safetyAnnotated.keyTechnique = locMeta.keyTechnique;
      safetyAnnotated.equipment = locMeta.equipment;
      safetyAnnotated.timeEstimate = locMeta.timeEstimate;
      safetyAnnotated.ingredients = safetyAnnotated.ingredients.map((ing) => ({
        ...ing,
        name: translateCanonicalTerm(ing.name, language),
        amount:
          ing.amount && /to taste|по вкусу|nach geschmack/i.test(ing.amount)
            ? toTasteLoc
            : ing.amount,
        substitutes: (ing.substitutes || []).map((s) => translateCanonicalTerm(s, language)),
      }));
    }

    safetyAnnotated.stepNodes = stepsToStepNodes(
      safetyAnnotated.steps,
      safetyAnnotated.ingredients,
    );
    return safetyAnnotated;
  };

  const vibeTags: string[] = [
    archetype === "frittata" || archetype === "skillet-omelet"
      ? "Custardy"
      : archetype === "braise" || archetype === "broth"
        ? "Comforting"
        : "Crisp & Balanced",
    "DAG Verified",
  ];
  if (recentFlavorProfiles.length === 0 && flavorProfile) {
    vibeTags.push(flavorProfile);
  }

  const anchorLocaleMap: Record<FlavorProfile, { ru: string; de: string }> = {
    "herb-garlic": {
      ru: "Ароматный чеснок, зелень и сбалансированная основа",
      de: "Würziger Knoblauch, frische Kräuter & feine Balance",
    },
    "soy-ginger": {
      ru: "Насыщенный умами соевого соуса и тёплая пряность",
      de: "Tiefes Soja-Umami & wärmende Ingwernote",
    },
    "spiced-curry": {
      ru: "Тёплые специи, сливочная глубина и ароматный соус",
      de: "Warme Gewürze, samtige Tiefe & duftender Sud",
    },
    "smoky-citrus": {
      ru: "Пикантный дымный акцент и яркая цитрусовая свежесть",
      de: "Rauchige Würze & frische Zitrusnote",
    },
    "tomato-acidic": {
      ru: "Спелая томатная кислинка и насыщенная поджаристая основа",
      de: "Fruchtige Tomatenfrische & kräftige Röstbasis",
    },
    "homestyle-savory": {
      ru: "Классический уютный вкус и сбалансированная сочность",
      de: "Herzhafte Hausmannskost & ausgewogene Sättigung",
    },
  };

  const anchorSummary =
    activeMotif?.flavorAnchors[language] ||
    (language === "en"
      ? flavorAnalysis.primaryAnchorSummary
      : anchorLocaleMap[flavorProfile]?.[language] || flavorAnalysis.primaryAnchorSummary);
  const baseSubtitleText = activeMotif?.subtitles[language] || anchorSummary;
  const subtitleText =
    vibeText && vibeText.trim().length > 0
      ? language === "ru"
        ? `${baseSubtitleText} — акцент: ${vibeText.trim()}`
        : language === "de"
          ? `${baseSubtitleText} — abgestimmt auf ${vibeText.trim()}`
          : `${baseSubtitleText} — Tailored for ${vibeText.trim()}`
      : baseSubtitleText;
  const effectiveCuisineEn =
    !hasExplicitCuisine && activeMotif ? activeMotif.cuisineTag : resolvedCuisine;
  const localizedCuisineTag =
    language === "en"
      ? effectiveCuisineEn
      : CUISINE_TRANSLATIONS[effectiveCuisineEn]?.[language] || effectiveCuisineEn;

  const rawMissingAccents =
    strictness === "strict" ? [] : flavorAnalysis.recommendedAccents.slice(0, 2);
  const cappedMissingAccents =
    language === "en"
      ? rawMissingAccents
      : rawMissingAccents.map((acc) => ({
          ...acc,
          name: translateCanonicalTerm(acc.name, language),
        }));

  const baseDish: DishConcept = {
    id: `dag_${Date.now().toString(36)}`,
    title,
    subtitle: subtitleText,
    shortDescription: baseSubtitleText,
    keyFlavorAnchor: anchorSummary,
    flavorProfile,
    vibeTags,
    cuisineTag: localizedCuisineTag,
    archetype,
    ...(activeMotif ? { motifId: activeMotif.id } : {}),
    localizedAtSource: language,
    servings: 2,
    estimatedBaseMinutes: 20,
    missingAccents: cappedMissingAccents,
    source: "offline_template",
    provenance: "offline_archetype",
    isHydrated: true,
    hydratedTiers: ["lazy", "basic", "chef"],
    flavorVector: flavorAnalysis.legacy5D,
    pairingCoherence: flavorAnalysis.overallBalanceScore,
    bindingReport,
    tiers: {
      lazy: compileTier("lazy"),
      basic: compileTier("basic"),
      chef: compileTier("chef"),
    },
  };

  baseDish.estimatedBaseMinutes = baseDish.tiers.basic.timeMinutes;

  if (servings && servings > 0 && servings !== 2) {
    const scaledDish = scaleDishConcept(baseDish, servings);
    if (strictness === "strict") {
      for (const tierKey of ["lazy", "basic", "chef"] as const) {
        const tier = scaledDish.tiers?.[tierKey];
        if (!tier || !Array.isArray(tier.ingredients)) continue;
        let clampedAny = false;
        for (const ing of tier.ingredients) {
          if (ing.status !== "HAVE") continue;
          const pantryMatch = safePantry.find(
            (p) => p.name.toLowerCase().trim() === ing.name.toLowerCase().trim(),
          );
          if (!pantryMatch?.amount || !ing.amount) continue;
          const scaledParsed = parseQuantity(ing.amount);
          const pantryParsed = parseQuantity(pantryMatch.amount);
          if (
            scaledParsed &&
            pantryParsed &&
            scaledParsed.dimension === pantryParsed.dimension &&
            scaledParsed.normalizedValue > pantryParsed.normalizedValue
          ) {
            ing.amount = pantryMatch.amount;
            clampedAny = true;
          }
        }
        if (clampedAny) {
          tier.nutrition = calculateTierNutrition(tier.ingredients, servings, tierKey);
        }
      }
    }
    return scaledDish;
  }

  return baseDish;
}

/**
 * Re-compiles a DAG-verified dish tier when an ingredient is swapped (e.g. Chicken Breast -> Firm Tofu,
 * or Broccoli -> Potatoes), re-running the CSP Thermal Scheduler and AST Realizer so cook times,
 * procedural cues (e.g. undisturbed tofu crust vs poultry slice), burn guards, and USDA safety checks
 * dynamically adapt to the new ingredient's physical profile.
 */
export function applyDagMicroDeltaSwap(
  dish: DishConcept,
  tierId: TierId,
  targetIdx: number,
  cleanNewName: string,
  resolvedNewAmount: string,
): DishConcept {
  const newDish: DishConcept = JSON.parse(JSON.stringify(dish));
  const tier = newDish.tiers[tierId];
  if (!tier || !tier.ingredients[targetIdx]) return dish;

  const oldIngredient = tier.ingredients[targetIdx]!;
  const oldName = oldIngredient.name;
  const oldAmount = oldIngredient.amount || "to taste";

  const freshSubstitutes = getFallbackSubstitutes(cleanNewName).filter(
    (s) => !s.toLowerCase().startsWith(cleanNewName.toLowerCase()),
  );
  const swapBackLabel = `${oldName} (${oldAmount})`;
  if (!freshSubstitutes.some((s) => s.toLowerCase().startsWith(oldName.toLowerCase()))) {
    freshSubstitutes.unshift(swapBackLabel);
  }

  const newPhysics = getIngredientPhysics(cleanNewName);
  const finalAmount =
    resolvedNewAmount || resolveConcentrationAwareAmount(cleanNewName, undefined, newPhysics.role);

  tier.ingredients[targetIdx] = {
    ...oldIngredient,
    name: cleanNewName,
    amount: finalAmount,
    substitutes: freshSubstitutes,
  };

  // Convert updated tier ingredients into PantrySlotItem[] (excluding pure salt/pepper seasoning rows)
  const seasoningStaples: { salt?: string | undefined; pepper?: string | undefined } = {};
  const tierSlots: PantrySlotItem[] = [];

  for (const ing of tier.ingredients) {
    const low = ing.name.toLowerCase().trim();
    if (low === "salt" || low === "sea salt" || low === "kosher salt") {
      seasoningStaples.salt = ing.name;
      continue;
    }
    if (low === "black pepper" || low === "pepper") {
      seasoningStaples.pepper = ing.name;
      continue;
    }
    const physics = getIngredientPhysics(ing.name);
    tierSlots.push({
      name: ing.name,
      amount: ing.amount || defaultAmountForRole(physics.role),
      isFromPantry: ing.status === "HAVE",
      isStaple: ing.status === "ASSUMED_STAPLE",
      isOptionalAccent: ing.status === "OPTIONAL_ACCENT",
      physics,
    });
  }

  const archetype = newDish.archetype || "pan-sear";
  const masterDag = buildMasterArchetypeDag(archetype);
  const applianceMode = resolveApplianceMode(tier.equipment || ["1 Pan"]);
  const allowMulti = tierId !== "lazy" && (tier.equipment || []).length > 1;
  const primaryVesselLabel = resolvePrimaryVesselLabel(tier.equipment || ["1 Pan"], archetype);

  const bindingReport = verifyStructuralBinding(
    tierSlots.map((s) => ({ name: s.name, amount: s.amount })),
    archetype,
  );
  newDish.bindingReport = bindingReport;

  const sodiumBaseSource = detectSodiumHeavySource(
    tierSlots.map((s) => ({ name: s.name, amount: s.amount })),
  );

  const prunedNodes = pruneDagForTier(masterDag, tierId, tierSlots, allowMulti);
  const schedule = solveDagScheduleCSP(prunedNodes, tierSlots);
  const astNodes = compileScheduleToAST(schedule, tierId, applianceMode, primaryVesselLabel, {
    cuisineFilter: newDish.cuisineTag,
    archetype,
    bindingReport,
    sodiumBaseSource,
  });
  let rawSteps = realizeASTToCookingSteps(astNodes, seasoningStaples);
  if (tierId === "chef") {
    rawSteps = enforceChefFiveStepContract(rawSteps, applianceMode, primaryVesselLabel);
  }

  const wallMin = Math.max(8, Math.round(schedule.totalWallClockSec / 60));
  const handsMin = Math.max(5, Math.min(wallMin, Math.round(schedule.activeHandsOnSec / 60)));

  tier.steps = rawSteps;
  tier.timeMinutes = wallMin;
  tier.timeEstimate = `${wallMin} min`;
  tier.wallClockMinutes = wallMin;
  tier.activeHandsOnMinutes = handsMin;
  if (tier.astSnapshot) {
    tier.astSnapshot = {
      ...tier.astSnapshot,
      nodes: toSerializedAstNodes(astNodes),
      seasoningStaples: {
        ...(seasoningStaples.salt ? { salt: seasoningStaples.salt } : {}),
        ...(seasoningStaples.pepper ? { pepper: seasoningStaples.pepper } : {}),
      },
      archetype,
      applianceMode,
      primaryVesselLabel: primaryVesselLabel === "pot" ? "pot" : "skillet",
      usedSecondaryVessel: allowMulti,
    };
  }

  const escapedOldName = oldName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const oldNameRegex = new RegExp(escapedOldName, "gi");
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

export interface OfflineRecipeOptions {
  pantry: PantryItem[];
  servings?: number | undefined;
  equipment?: string[] | undefined;
  strictness?: StrictnessLevel | undefined;
  cuisineFilter?: string | undefined;
  excludeTitles?: string[] | undefined;
  vibeText?: string | undefined;
  vibeAttributes?: VibeAttributes | undefined;
  allergens?: string[] | undefined;
  customDietaryBlocks?: string[] | undefined;
  excludeArchetypes?: string[] | undefined;
  recentFlavorProfiles?: string[] | undefined;
  userPreferences?: Partial<UserPreferences> | undefined;
  language?: "en" | "ru" | "de" | undefined;
}

/**
 * Unified Engine 3.0 / 4.0 offline recipe entry point with optional taste-memory preferences.
 */
export function getOfflineRecipe(options: OfflineRecipeOptions): DishConcept {
  return generateVectorDagDish(
    options.pantry,
    options.servings ?? 2,
    options.equipment ?? ["1 Pan"],
    options.strictness ?? "strict",
    options.cuisineFilter ?? "Any / Auto",
    options.excludeTitles ?? [],
    options.recentFlavorProfiles ?? [],
    options.vibeText ?? "",
    options.allergens ?? [],
    options.customDietaryBlocks ?? [],
    options.excludeArchetypes ?? [],
    options.userPreferences,
    options.vibeAttributes,
    options.language ?? "en",
  );
}

/**
 * Asynchronous variant of `generateVectorDagDish`:
 * Returns the deterministic Vector DAG synthesized dish.
 */
export async function generateVectorDagDishAsync(
  pantry: PantryItem[],
  servings: number = 2,
  equipment: string[] = ["1 Pan"],
  strictness: StrictnessLevel = "staples",
  cuisineFilter: string = "Any / Auto",
  excludeTitles: string[] = [],
  recentFlavorProfiles: string[] = [],
  vibeText: string = "",
  allergens: string[] = [],
  customDietaryBlocks: string[] = [],
  excludeArchetypes: string[] = [],
  userPreferences?: Partial<UserPreferences>,
  vibeAttributes?: VibeAttributes,
  language: "en" | "ru" | "de" = "en",
): Promise<DishConcept> {
  return generateVectorDagDish(
    pantry,
    servings,
    equipment,
    strictness,
    cuisineFilter,
    excludeTitles,
    recentFlavorProfiles,
    vibeText,
    allergens,
    customDietaryBlocks,
    excludeArchetypes,
    userPreferences,
    vibeAttributes,
    language,
  );
}

/**
 * Generates `count` diverse, high-scoring DishConcepts in a single beam-search pass
 * using Max-Min pairwise diversity across archetype, motif, flavor profile, and macros.
 */
export function generateDiverseOfflineDishes(
  options: OfflineRecipeOptions,
  count: number = 3,
): DishConcept[] {
  const {
    pantry,
    servings = 2,
    equipment = ["1 Pan"],
    strictness = "staples",
    cuisineFilter = "Any / Auto",
    excludeTitles = [],
    vibeText = "",
    vibeAttributes,
    allergens = [],
    customDietaryBlocks = [],
    excludeArchetypes = [],
    recentFlavorProfiles = [],
    userPreferences,
    language = "en",
  } = options;

  const effectiveBlocks =
    userPreferences?.pantryMemoryEnabled !== false &&
    Array.isArray(userPreferences?.dislikedIngredients) &&
    userPreferences.dislikedIngredients.length > 0
      ? [...customDietaryBlocks, ...userPreferences.dislikedIngredients]
      : customDietaryBlocks;
  const resolvedInputCuisine = resolveTasteMemoryCuisine(cuisineFilter, userPreferences);
  const safePantry = sanitizeAndFilterPantry(pantry, allergens, effectiveBlocks);
  const effectiveEquipment =
    Array.isArray(equipment) && equipment.length > 0 ? equipment : ["1 Pan"];
  const applianceMode = resolveApplianceMode(effectiveEquipment);
  const vibeAttrTokens = vibeAttributes
    ? [
        vibeAttributes.texture,
        vibeAttributes.flavor,
        vibeAttributes.heatLevel,
        vibeAttributes.heaviness,
        vibeAttributes.dishFormat || vibeAttributes.style,
      ]
        .map((v) => (v || "").trim())
        .filter(Boolean)
    : [];
  const effectiveVibeText =
    vibeAttrTokens.length > 0
      ? [vibeText.trim(), ...vibeAttrTokens].filter(Boolean).join(" • ")
      : vibeText;

  const foodSlots = selectCohesivePantrySubgraph(safePantry, {
    excludeTitles,
    cuisineFilter: resolvedInputCuisine,
    vibeText: effectiveVibeText,
  });

  const beam = generateCandidateBeam(foodSlots, safePantry, {
    cuisineFilter: resolvedInputCuisine,
    vibeText: effectiveVibeText,
    vibeAttributes,
    applianceMode,
    excludeArchetypes,
    excludeTitles,
    recentFlavorProfiles,
    userPreferences,
  });

  const picked = selectDiverseBeamSet(beam, count);
  const usedTitles = [...excludeTitles];
  const usedProfiles = [...recentFlavorProfiles];
  const usedArchetypes = [...excludeArchetypes];
  const dishes: DishConcept[] = [];

  for (let i = 0; i < count; i++) {
    const candidate = picked[i];
    const forced =
      candidate &&
      !usedArchetypes.includes(candidate.archetype) &&
      (!candidate.motif ||
        !usedTitles.includes(candidate.motif.titles[language] || candidate.motif.titles.en))
        ? candidate
        : undefined;
    const dish = generateVectorDagDish(
      pantry,
      servings,
      equipment,
      strictness,
      cuisineFilter,
      usedTitles,
      usedProfiles,
      vibeText,
      allergens,
      customDietaryBlocks,
      usedArchetypes,
      userPreferences,
      vibeAttributes,
      language,
      forced,
    );
    dishes.push(dish);
    usedTitles.push(dish.title);
    if (dish.flavorProfile) usedProfiles.push(dish.flavorProfile);
    usedArchetypes.push(dish.archetype);
  }

  return dishes;
}
