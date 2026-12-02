import type {
  DishArchetype,
  DishConcept,
  GenerationRequestParams,
  PantryItem,
  SavedRecipeRecord,
  TierData,
  TierId,
} from "@/lib/moodbite/types";
import {
  findAndRemixHistoryCandidate,
  generateDiverseOfflineDishes,
  generateOfflineFallbackWithFlag as generatePantryAwareFallback,
  getHydrationFallbackForDish,
} from "@/lib/moodbite/engine";
import { getCookingHistory, getPreferences } from "./storageService";
import { calculateTierNutrition } from "@/lib/moodbite/nutritionCalculator";
import { scaleTier } from "@/lib/moodbite/culinaryScaling";
import { annotateTierWithSafety } from "@/lib/moodbite/foodSafety";
import { stepsToStepNodes } from "@/lib/moodbite/postRecoveryEngine";
import { generateCulinaryBlueprint } from "@/lib/moodbite/culinaryGraph";
import { isInedibleOrBizarre } from "@/lib/moodbite/ingredientNormalizer";
import { reconcileDishWithPantry } from "./recipeReconciler";

export function createStubTier(id: TierId): TierData {
  return {
    id,
    title: id === "lazy" ? "Lazy Tier" : id === "basic" ? "Basic Tier" : "Chef Tier",
    badge: id === "lazy" ? "1-Vessel" : id === "basic" ? "Balanced" : "Elevated",
    description: "",
    timeMinutes: id === "lazy" ? 10 : id === "basic" ? 20 : 35,
    timeEstimate: id === "lazy" ? "10 min" : id === "basic" ? "20 min" : "35 min",
    equipment: id === "lazy" ? ["1 Pan"] : id === "basic" ? ["1 Pot", "1 Skillet"] : ["2 Pans"],
    keyTechnique: "",
    ingredients: [],
    steps: [],
  };
}

/**
 * Generates two offline alternates that contrast with `primaryTitle` in archetype and flavor profile.
 */
export function getContrastingAlternates(
  params: (Partial<GenerationRequestParams> & { pantry: PantryItem[] }) & {
    pastDishTitles?: string[];
    primaryArchetype?: string;
    primaryFlavorProfile?: string;
    userPreferences?: Partial<import("@/lib/moodbite/types").UserPreferences>;
  },
  primaryTitle: string,
  generationId?: string,
): [DishConcept, DishConcept] {
  const {
    pantry,
    servings,
    equipment,
    strictness,
    cuisineFilter,
    allergens,
    customDietaryBlocks,
    pastDishTitles = [],
    vibeText = "",
    vibeAttributes,
    language,
    alwaysAssumeStaples,
  } = params;
  const prefs = params.userPreferences ?? getPreferences();
  const effectivePrefs = alwaysAssumeStaples ? { ...prefs, alwaysAssumeStaples } : prefs;
  const cleanPantry = (pantry || []).filter((p) => !p.isInedible && !isInedibleOrBizarre(p.name));

  let primaryArchetype = params.primaryArchetype;
  let primaryFlavor = params.primaryFlavorProfile;

  const lowerPrimary = primaryTitle.toLowerCase();
  if (!primaryArchetype) {
    if (
      lowerPrimary.includes("braise") ||
      lowerPrimary.includes("curry") ||
      lowerPrimary.includes("stew")
    ) {
      primaryArchetype = "braise";
    } else if (
      lowerPrimary.includes("sear") ||
      lowerPrimary.includes("skillet") ||
      lowerPrimary.includes("roast")
    ) {
      primaryArchetype = "pan-sear";
    } else if (
      lowerPrimary.includes("toss") ||
      lowerPrimary.includes("stir-fry") ||
      lowerPrimary.includes("pasta")
    ) {
      primaryArchetype = "toss";
    } else if (lowerPrimary.includes("hash")) {
      primaryArchetype = "hash";
    } else if (lowerPrimary.includes("broth") || lowerPrimary.includes("soup")) {
      primaryArchetype = "broth";
    } else if (lowerPrimary.includes("omelet")) {
      primaryArchetype = "skillet-omelet";
    } else if (lowerPrimary.includes("frittata")) {
      primaryArchetype = "frittata";
    }
  }
  if (!primaryFlavor) {
    if (/soy|ginger|sesame|miso|stir-fry|asian/i.test(lowerPrimary)) primaryFlavor = "soy-ginger";
    else if (/curry|masala|spiced|cumin|indian/i.test(lowerPrimary)) primaryFlavor = "spiced-curry";
    else if (/lime|citrus|smoky|mexican|chipotle|chili/i.test(lowerPrimary))
      primaryFlavor = "smoky-citrus";
    else if (/tomato|marinara|shakshuka/i.test(lowerPrimary)) primaryFlavor = "tomato-acidic";
    else if (/garlic|herb|lemon|mediterranean|italian|french/i.test(lowerPrimary)) {
      primaryFlavor = "herb-garlic";
    }
  }

  const [alt1Raw, alt2Raw] = generateDiverseOfflineDishes(
    {
      pantry: cleanPantry,
      servings,
      equipment,
      strictness,
      cuisineFilter: cuisineFilter || "Any / Auto",
      excludeTitles: [primaryTitle, ...pastDishTitles],
      recentFlavorProfiles: primaryFlavor ? [primaryFlavor] : [],
      vibeText,
      vibeAttributes,
      allergens: allergens || [],
      customDietaryBlocks: customDietaryBlocks || [],
      excludeArchetypes: primaryArchetype ? [primaryArchetype] : [],
      userPreferences: effectivePrefs,
      language: language ?? "en",
    },
    2,
  );
  const alt1 =
    alt1Raw ??
    generatePantryAwareFallback(
      cleanPantry,
      servings,
      equipment,
      strictness,
      cuisineFilter || "Any / Auto",
      [primaryTitle, ...pastDishTitles],
      primaryFlavor ? [primaryFlavor] : [],
      vibeText,
      allergens || [],
      customDietaryBlocks || [],
      primaryArchetype ? [primaryArchetype] : [],
      effectivePrefs,
      vibeAttributes,
      language,
    );
  if (generationId) alt1.generationId = generationId;

  const alt2 =
    alt2Raw ??
    generatePantryAwareFallback(
      cleanPantry,
      servings,
      equipment,
      strictness,
      cuisineFilter || "Any / Auto",
      [primaryTitle, alt1.title, ...pastDishTitles],
      [
        ...(primaryFlavor ? [primaryFlavor] : []),
        ...(alt1.flavorProfile ? [alt1.flavorProfile] : []),
      ],
      vibeText,
      allergens || [],
      customDietaryBlocks || [],
      [...(primaryArchetype ? [primaryArchetype] : []), alt1.archetype],
      effectivePrefs,
      vibeAttributes,
      language,
    );
  if (generationId) alt2.generationId = generationId;

  return [alt1, alt2];
}

export function getFallbackAlternates(
  params: GenerationRequestParams,
  primaryTitle: string,
): DishConcept[] {
  const [alt1, alt2] = getContrastingAlternates(params, primaryTitle);
  const cleanPantry = (params.pantry || []).filter(
    (p) => !p.isInedible && !isInedibleOrBizarre(p.name),
  );
  return [
    reconcileDishWithPantry(
      alt1,
      cleanPantry,
      params.strictness,
      params.equipment,
      params.allergens,
      params.customDietaryBlocks,
      params.energyLevel,
    ),
    reconcileDishWithPantry(
      alt2,
      cleanPantry,
      params.strictness,
      params.equipment,
      params.allergens,
      params.customDietaryBlocks,
      params.energyLevel,
    ),
  ];
}

export function getFallbackRoulette(
  params: GenerationRequestParams & {
    pastDishTitles?: string[];
    userPreferences?: Partial<import("@/lib/moodbite/types").UserPreferences>;
  },
): DishConcept[] {
  const {
    pantry,
    servings,
    equipment,
    strictness,
    cuisineFilter,
    allergens,
    customDietaryBlocks,
    vibeText = "",
    vibeAttributes,
    energyLevel,
    language,
    alwaysAssumeStaples,
    pastDishTitles = [],
  } = params;
  const prefs = params.userPreferences ?? getPreferences();
  const effectivePrefs = alwaysAssumeStaples ? { ...prefs, alwaysAssumeStaples } : prefs;
  const cleanPantry = (pantry || []).filter((p) => !p.isInedible && !isInedibleOrBizarre(p.name));
  const [r1, r2, r3] = generateDiverseOfflineDishes(
    {
      pantry: cleanPantry,
      servings,
      equipment,
      strictness,
      cuisineFilter: cuisineFilter || "Any / Auto",
      excludeTitles: pastDishTitles,
      recentFlavorProfiles: [],
      vibeText,
      vibeAttributes,
      allergens: allergens || [],
      customDietaryBlocks: customDietaryBlocks || [],
      excludeArchetypes: [],
      userPreferences: effectivePrefs,
      language: language ?? "en",
    },
    3,
  );
  const dish1 =
    r1 ??
    generatePantryAwareFallback(
      cleanPantry,
      servings,
      equipment,
      strictness,
      cuisineFilter || "Any / Auto",
      pastDishTitles,
      [],
      vibeText,
      allergens || [],
      customDietaryBlocks || [],
      [],
      effectivePrefs,
      vibeAttributes,
      language,
    );
  const dish2 =
    r2 ??
    generatePantryAwareFallback(
      cleanPantry,
      servings,
      equipment,
      strictness,
      cuisineFilter || "Any / Auto",
      [...pastDishTitles, dish1.title],
      dish1.flavorProfile ? [dish1.flavorProfile] : [],
      vibeText,
      allergens || [],
      customDietaryBlocks || [],
      [dish1.archetype],
      effectivePrefs,
      vibeAttributes,
      language,
    );
  const remixedSlot3 = findAndRemixHistoryCandidate({
    pantry: cleanPantry,
    history: getCookingHistory(),
    excludeTitles: [...pastDishTitles, dish1.title, dish2.title],
    allergens: allergens || [],
    customDietaryBlocks: customDietaryBlocks || [],
    servings,
    equipment,
    language: language ?? "en",
    resurrector: resurrectSavedRecipeToDish,
  });

  const dish3 =
    remixedSlot3 ??
    r3 ??
    generatePantryAwareFallback(
      cleanPantry,
      servings,
      equipment,
      strictness,
      cuisineFilter || "Any / Auto",
      [...pastDishTitles, dish1.title, dish2.title],
      [
        ...(dish1.flavorProfile ? [dish1.flavorProfile] : []),
        ...(dish2.flavorProfile ? [dish2.flavorProfile] : []),
      ],
      vibeText,
      allergens || [],
      customDietaryBlocks || [],
      [dish1.archetype, dish2.archetype],
      effectivePrefs,
      vibeAttributes,
      language,
    );

  dish1.id = "concept-1";
  dish1.shortDescription = dish1.subtitle || "A flavorful, comforting classic.";
  dish1.keyFlavorAnchor = dish1.keyFlavorAnchor || "Balanced pantry savoriness";
  dish1.isHydrated = true;

  dish2.id = "concept-2";
  dish2.shortDescription = dish2.subtitle || "Deep seared aromatics and reduced sauce.";
  dish2.keyFlavorAnchor = dish2.keyFlavorAnchor || "Deep fond & spices";
  dish2.isHydrated = true;

  dish3.id = "concept-3";
  dish3.shortDescription = dish3.subtitle || "A vibrant, fast-cooking third option.";
  dish3.keyFlavorAnchor = dish3.keyFlavorAnchor || "Crisp finish & aroma";
  dish3.isHydrated = true;

  return [
    reconcileDishWithPantry(
      dish1,
      cleanPantry,
      strictness,
      equipment,
      allergens,
      customDietaryBlocks,
      energyLevel,
    ),
    reconcileDishWithPantry(
      dish2,
      cleanPantry,
      strictness,
      equipment,
      allergens,
      customDietaryBlocks,
      energyLevel,
    ),
    reconcileDishWithPantry(
      dish3,
      cleanPantry,
      strictness,
      equipment,
      allergens,
      customDietaryBlocks,
      energyLevel,
    ),
  ];
}

/**
 * Resurrects a SavedRecipeRecord into a full DishConcept with hydrated sibling tiers,
 * preserved archetype/cuisineTag, culinary graph flavor vector, safety gates, and optional serving scaling.
 */
export function resurrectSavedRecipeToDish(
  recipe: SavedRecipeRecord,
  targetServings?: number,
  equipment?: string[],
): DishConcept {
  const baseServings = recipe.servings && recipe.servings > 0 ? recipe.servings : 2;
  const effectiveServings = targetServings && targetServings > 0 ? targetServings : baseServings;
  const selectedTierId: TierId = recipe.selectedTier || "basic";

  const scaledSavedTier = scaleTier(recipe.tierData, effectiveServings, baseServings);
  const annotatedSavedTier = annotateTierWithSafety({
    ...scaledSavedTier,
    id: selectedTierId,
    nutrition:
      scaledSavedTier.nutrition ||
      calculateTierNutrition(scaledSavedTier.ingredients || [], effectiveServings, selectedTierId),
  });
  annotatedSavedTier.stepNodes = stepsToStepNodes(annotatedSavedTier.steps || []);

  const portions = (annotatedSavedTier.ingredients || []).map((ing) => ({
    name: ing.name,
    amount: ing.amount,
  }));
  const fallbackPantry: PantryItem[] = portions.map((p) => ({
    name: p.name,
    amount: p.amount,
  }));
  const effectiveEquipment =
    Array.isArray(equipment) && equipment.length > 0
      ? equipment
      : Array.isArray(annotatedSavedTier.equipment) && annotatedSavedTier.equipment.length > 0
        ? annotatedSavedTier.equipment
        : ["Stovetop"];

  const hydratedSiblingTiers = getHydrationFallbackForDish(
    recipe.dishTitle,
    fallbackPantry,
    portions,
    effectiveServings,
    effectiveEquipment,
  ) as Record<TierId, TierData>;

  const tiers: Record<TierId, TierData> = {
    lazy: hydratedSiblingTiers.lazy,
    basic: hydratedSiblingTiers.basic,
    chef: hydratedSiblingTiers.chef,
  };
  tiers[selectedTierId] = annotatedSavedTier;

  const validArchetypes: DishArchetype[] = [
    "hash",
    "braise",
    "pan-sear",
    "toss",
    "broth",
    "frittata",
    "skillet-omelet",
    "composed-bowl",
    "handheld-wrap",
    "baked-gratin",
  ];
  let inferredArchetype: DishArchetype = validArchetypes.includes(recipe.archetype as DishArchetype)
    ? (recipe.archetype as DishArchetype)
    : "toss";
  if (!recipe.archetype || !validArchetypes.includes(recipe.archetype as DishArchetype)) {
    const lowerTitle = (recipe.dishTitle || "").toLowerCase();
    if (/broth|soup/i.test(lowerTitle)) inferredArchetype = "broth";
    else if (/gratin|casserole|pie|bake/i.test(lowerTitle)) inferredArchetype = "baked-gratin";
    else if (/taco|quesadilla|wrap|melt|panini|sandwich/i.test(lowerTitle))
      inferredArchetype = "handheld-wrap";
    else if (/salad|poke|bowl/i.test(lowerTitle)) inferredArchetype = "composed-bowl";
    else if (/stew|curry|braise/i.test(lowerTitle)) inferredArchetype = "braise";
    else if (/roast|sheet pan|air-fryer|air fryer|sear/i.test(lowerTitle)) {
      inferredArchetype = "pan-sear";
    } else if (/hash|skillet/i.test(lowerTitle)) inferredArchetype = "hash";
    else if (/frittata|omelet|scramble/i.test(lowerTitle)) inferredArchetype = "frittata";
    else inferredArchetype = "toss";
  }

  const blueprint = generateCulinaryBlueprint(
    fallbackPantry.slice(0, 10),
    "staples",
    inferredArchetype,
  );

  return {
    id: recipe.id,
    title: recipe.dishTitle,
    subtitle:
      annotatedSavedTier.description ||
      `Resurrected from ${new Date(recipe.dateCooked).toLocaleDateString()}`,
    vibeTags: Array.isArray(recipe.vibeTags) ? [...recipe.vibeTags] : [],
    cuisineTag: recipe.cuisineTag,
    archetype: inferredArchetype,
    servings: effectiveServings,
    keyFlavorAnchor: blueprint.flavorDeficitTriage || fallbackPantry[0]?.name,
    flavorVector: blueprint.flavorVector,
    pairingCoherence: blueprint.pairingCoherence,
    bindingReport: blueprint.structuralBinding,
    tiers,
  };
}
