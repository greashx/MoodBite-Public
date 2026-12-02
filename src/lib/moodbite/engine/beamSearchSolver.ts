import type {
  DishArchetype,
  FlavorProfile,
  PantryItem,
  UserPreferences,
  VibeAttributes,
} from "../types";
import { assessItemPerishability } from "../perishabilityEngine";
import {
  isHashTuberOrRoot,
  isOatPorridgeStarch,
  isReadyOrFlatbreadStarch,
  isSweetFruitItem,
  requiresWetSimmerOrBoil,
  type PantrySlotItem,
} from "./cookingDag";
import type { FlavorVector12D } from "./culinaryCategories";
import { resolveCulinaryItem } from "./culinaryRegistry";
import { matchCulinaryMotifs, type CulinaryMotif } from "./culinaryMotifs";
import { aggregatePantryVector12D } from "./flavorVector12D";
import type { ApplianceRealizationMode } from "./astTextRealizer";

/**
 * MoodBite Engine 4.0 — Wave 4.2:
 * Multi-Objective Beam Search & Vibe Vector Solver
 *
 * Operates over lightweight structural candidates (K <= 24) in <2ms without running
 * full AST/step realization in the inner loop, then picks diverse sets via Max-Min
 * pairwise distance across (archetype, flavorProfile, anchorProtein, primaryStarch, motif).
 */

export interface VibeTargetMapping {
  deltaVector12D: Partial<FlavorVector12D>;
  archetypeBoosts: Partial<Record<DishArchetype, number>>;
  requestedKeywords: string[];
}

export interface BeamScoreBreakdown {
  flavorBalance12D: number;
  vibeMatch: number;
  urgency: number;
  tasteMemory: number;
  motifCoherence: number;
}

export interface BeamCandidate {
  id: string;
  archetype: DishArchetype;
  motif: CulinaryMotif | null;
  flavorProfile: FlavorProfile;
  anchorProtein: string;
  primaryStarch: string;
  score: number;
  breakdown: BeamScoreBreakdown;
}

export const ALL_DISH_ARCHETYPES: DishArchetype[] = [
  "pan-sear",
  "toss",
  "braise",
  "hash",
  "broth",
  "frittata",
  "skillet-omelet",
  "composed-bowl",
  "handheld-wrap",
  "baked-gratin",
];

function addBoost(
  map: Partial<Record<DishArchetype, number>>,
  archetype: DishArchetype,
  val: number,
) {
  map[archetype] = (map[archetype] ?? 0) + val;
}

function addVecDelta(vec: Partial<FlavorVector12D>, key: keyof FlavorVector12D, val: number) {
  vec[key] = (vec[key] ?? 0) + val;
}

/**
 * Translates structured `VibeAttributes` + free-text `vibeText` into explicit
 * 12D sensory target shifts and culinary archetype affinity weights.
 */
export function vibeAttributesToTargets(
  vibeAttributes?: VibeAttributes,
  vibeText: string = "",
): VibeTargetMapping {
  const deltaVector12D: Partial<FlavorVector12D> = {};
  const archetypeBoosts: Partial<Record<DishArchetype, number>> = {};
  const requestedKeywords: string[] = [];

  const tokens = [
    vibeText,
    vibeAttributes?.texture,
    vibeAttributes?.flavor,
    vibeAttributes?.heatLevel,
    vibeAttributes?.heaviness,
    vibeAttributes?.dishFormat,
    vibeAttributes?.style,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (/\b(crisp|crispy|crunchy|crunch|charred|blistered)\b/.test(tokens)) {
    addVecDelta(deltaVector12D, "crunch", 0.55);
    addBoost(archetypeBoosts, "hash", 36);
    addBoost(archetypeBoosts, "pan-sear", 26);
    addBoost(archetypeBoosts, "handheld-wrap", 30);
    requestedKeywords.push("crispy");
  }
  if (/\b(creamy|velvety|rich|decadent|comfort|cozy)\b/.test(tokens)) {
    addVecDelta(deltaVector12D, "fat", 0.45);
    addVecDelta(deltaVector12D, "moisture", 0.35);
    addBoost(archetypeBoosts, "braise", 34);
    addBoost(archetypeBoosts, "baked-gratin", 34);
    addBoost(archetypeBoosts, "toss", 18);
    requestedKeywords.push("creamy");
  }
  if (/\b(brothy|soupy|soup|broth|saucy|stew)\b/.test(tokens)) {
    addVecDelta(deltaVector12D, "moisture", 0.65);
    addBoost(archetypeBoosts, "broth", 58);
    addBoost(archetypeBoosts, "braise", 32);
    requestedKeywords.push("brothy");
  }
  if (/\b(chewy|al dente|noodle|pasta|wok|stir[\s-]?fry)\b/.test(tokens)) {
    addVecDelta(deltaVector12D, "umami", 0.3);
    addBoost(archetypeBoosts, "toss", 42);
    requestedKeywords.push("chewy");
  }
  if (/\b(light|fresh|clean|salad|bowl|cold|no[\s-]?cook)\b/.test(tokens)) {
    addVecDelta(deltaVector12D, "sour", 0.35);
    addVecDelta(deltaVector12D, "herbaceous", 0.45);
    addVecDelta(deltaVector12D, "crunch", 0.25);
    addBoost(archetypeBoosts, "composed-bowl", 58);
    addBoost(archetypeBoosts, "broth", 28);
    addBoost(archetypeBoosts, "braise", -15);
    addBoost(archetypeBoosts, "baked-gratin", -20);
    requestedKeywords.push("light");
  }
  if (/\b(bright|acidic|citrus|zesty|tangy|vinegar)\b/.test(tokens)) {
    addVecDelta(deltaVector12D, "sour", 0.55);
    addVecDelta(deltaVector12D, "herbaceous", 0.3);
    addBoost(archetypeBoosts, "composed-bowl", 26);
    addBoost(archetypeBoosts, "pan-sear", 14);
  }
  if (/\b(umami|savory|deep umami|soy|miso)\b/.test(tokens)) {
    addVecDelta(deltaVector12D, "umami", 0.6);
    addVecDelta(deltaVector12D, "salty", 0.25);
  }
  if (/\b(spicy|fiery|hot|chili|kick)\b/.test(tokens)) {
    addVecDelta(deltaVector12D, "heat", 0.6);
    addBoost(archetypeBoosts, "toss", 14);
    addBoost(archetypeBoosts, "braise", 14);
  }
  if (/\b(zero heat|gentle|mild)\b/.test(tokens)) {
    addVecDelta(deltaVector12D, "heat", -0.5);
  }
  if (/\b(handheld|wrap|taco|quesadilla|melt|sandwich|toast|casual bites)\b/.test(tokens)) {
    addBoost(archetypeBoosts, "handheld-wrap", 62);
    requestedKeywords.push("handheld");
  }
  if (/\b(gratin|casserole|bake|baked|oven)\b/.test(tokens)) {
    addBoost(archetypeBoosts, "baked-gratin", 64);
    requestedKeywords.push("gratin");
  }

  return { deltaVector12D, archetypeBoosts, requestedKeywords };
}

function inferProfileForCandidate(
  archetype: DishArchetype,
  cuisineFilter: string,
  slots: PantrySlotItem[],
  motif: CulinaryMotif | null,
): FlavorProfile {
  if (motif) return motif.flavorProfile;
  const cLower = (cuisineFilter || "").toLowerCase();
  const names = slots.map((s) => s.name.toLowerCase()).join(" ");
  if (cLower.includes("asian") || /soy|ginger|sesame|miso/i.test(names)) return "soy-ginger";
  if (cLower.includes("indian") || /curry|cumin|turmeric/i.test(names)) return "spiced-curry";
  if (
    cLower.includes("mexican") ||
    archetype === "handheld-wrap" ||
    /lime|cilantro|chili|jalapeno/i.test(names)
  ) {
    return "smoky-citrus";
  }
  if (/tomato|passata/i.test(names)) return "tomato-acidic";
  if (
    cLower.includes("mediterranean") ||
    cLower.includes("italian") ||
    cLower.includes("french") ||
    archetype === "composed-bowl" ||
    /garlic|herb|lemon|parsley|basil|thyme/i.test(names)
  ) {
    return "herb-garlic";
  }
  return "homestyle-savory";
}

function archetypeStructuralAffinity(
  archetype: DishArchetype,
  foodSlots: PantrySlotItem[],
  cuisineFilter: string,
  applianceMode: ApplianceRealizationMode,
): number {
  const roles = foodSlots.map((s) => s.physics.role);
  const hasEgg = roles.includes("egg");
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
  const hasFreshSaladItem = foodSlots.some((s) =>
    /\b(cucumber|avocado|lettuce|romaine|feta|canned tuna|canned salmon)\b/i.test(s.name),
  );
  const hasColdDressingItem = foodSlots.some((s) =>
    /\b(tahini|yogurt|lemon|lime|vinegar|olive oil|mustard)\b/i.test(s.name),
  );
  const hasCheeseItem = foodSlots.some((s) =>
    /\b(cheese|cheddar|mozzarella|parmesan|gruyere|feta)\b/i.test(s.name),
  );
  const hasBrothItem = foodSlots.some((s) => /broth|stock|bouillon/i.test(s.name));
  const cLower = (cuisineFilter || "").toLowerCase();

  let score = 20;
  switch (archetype) {
    case "pan-sear":
      score = 45;
      if (hasRawSearingProtein) score += 26;
      if (
        hasBreadOrFlatbread &&
        !hasSimmerStarch &&
        !hasBoilStarch &&
        !hasRawSearingProtein &&
        !hasCheeseItem
      ) {
        score += 18;
      }
      if (hasEgg && !hasProtein) score -= 45;
      if (applianceMode === "air_fryer" || applianceMode === "sheet_pan") score += 22;
      if (cLower.includes("french") || cLower.includes("mediterranean")) score += 12;
      break;
    case "toss":
      score = 42;
      if (hasBoilStarch) score += 36;
      if (hasWarmLegume) score += 18;
      if (hasEgg && !hasProtein && (hasBoilStarch || hasSimmerStarch)) score += 25;
      if (cLower.includes("asian") || cLower.includes("italian")) score += 24;
      if (hasProtein && (hasDenseVeg || hasMediumVeg) && cLower.includes("asian")) score += 18;
      break;
    case "braise":
      score = 40;
      if (hasSimmerStarch) score += 28;
      if (hasWarmLegume) score += 22;
      if (hasEgg && !hasProtein && !hasLiquidSauce) score -= 35;
      if (hasLiquidSauce) score += 22;
      if (cLower.includes("indian")) score += 20;
      if (
        foodSlots.some((s) => isOatPorridgeStarch(s.name)) &&
        foodSlots.some((s) => isSweetFruitItem(s.name))
      ) {
        score += 36;
      }
      break;
    case "hash":
      score = 36;
      if (hasHashTuber && !hasBoilStarch && !hasRawSimmerStarch) score += 32;
      else if (hasDenseVeg && !hasBoilStarch && !hasRawSimmerStarch) score += 8;
      if (hasRawSimmerStarch || hasBoilStarch) score -= 22;
      break;
    case "broth":
      score = 26;
      if (hasBrothItem) score += 48;
      break;
    case "composed-bowl":
      score = 24;
      if (
        hasFreshSaladItem &&
        (hasWarmLegume || hasColdDressingItem || hasSimmerStarch) &&
        !hasBoilStarch
      ) {
        score += 48;
      }
      if (cLower.includes("mediterranean") && hasFreshSaladItem && !hasBoilStarch) score += 16;
      if (hasBoilStarch) score -= 32;
      break;
    case "handheld-wrap":
      score = 22;
      if (hasBreadOrFlatbread && !hasBoilStarch && !hasRawSimmerStarch) {
        score += 52;
        if (hasCheeseItem || hasWarmLegume || hasProtein) score += 18;
      }
      if (!hasBreadOrFlatbread) score -= 30;
      break;
    case "baked-gratin":
      score = 20;
      if (applianceMode === "sheet_pan" && hasHashTuber && hasCheeseItem) score += 36;
      if (
        (hasHashTuber || hasBoilStarch) &&
        hasCheeseItem &&
        (hasLiquidSauce || roles.includes("liquid_sauce"))
      ) {
        score += 24;
      }
      break;
    case "frittata":
      score = hasEgg ? 44 : -50;
      if (hasEgg && !hasProtein && !hasBoilStarch && !hasSimmerStarch) score += 38;
      if (!hasEgg) score = -100;
      break;
    case "skillet-omelet":
      score = hasEgg ? 40 : -50;
      if (hasEgg && !hasProtein && !hasBoilStarch && !hasSimmerStarch) score += 32;
      if (!hasEgg) score = -100;
      break;
  }
  return score;
}

/**
 * Generates and scores up to K <= 24 lightweight recipe configuration candidates
 * balancing 12D flavor equilibrium, VibeAttributes alignment, ingredient perishability,
 * user Taste Memory affinities, and Named Culinary Classics coherence.
 */
export function generateCandidateBeam(
  foodSlots: PantrySlotItem[],
  pantry: PantryItem[],
  options: {
    cuisineFilter: string;
    vibeText: string;
    vibeAttributes?: VibeAttributes | undefined;
    applianceMode: ApplianceRealizationMode;
    excludeArchetypes?: string[] | undefined;
    excludeTitles?: string[] | undefined;
    recentFlavorProfiles?: string[] | undefined;
    userPreferences?: Partial<UserPreferences> | undefined;
    maxCandidates?: number | undefined;
  },
): BeamCandidate[] {
  const {
    cuisineFilter,
    vibeText,
    vibeAttributes,
    applianceMode,
    excludeArchetypes = [],
    excludeTitles = [],
    recentFlavorProfiles = [],
    userPreferences,
    maxCandidates = 24,
  } = options;

  const excludedSet = new Set(excludeArchetypes.map((a) => a.toLowerCase()));
  const recentSet = new Set(recentFlavorProfiles.map((f) => f.toLowerCase()));

  const roles = foodSlots.map((s) => s.physics.role);
  const hasEgg = roles.includes("egg");
  const hasNonEggFood = foodSlots.some((s) => s.physics.role !== "egg" && !s.isStaple);
  const hasProtein = roles.includes("protein");
  const hasAnyStarchOrVeg = foodSlots.some((s) =>
    [
      "starch_boil",
      "starch_simmer",
      "starch_roast",
      "veg_dense",
      "veg_medium",
      "veg_leafy",
    ].includes(s.physics.role),
  );
  const hasLiquidSauce = roles.includes("liquid_sauce");
  const requestsSoupOrBraise = /soup|broth|ramen|stew|braise|curry/i.test(vibeText);

  const matchedMotifs = matchCulinaryMotifs(foodSlots, {
    excludeTitles,
    cuisineFilter,
  });

  const hasSaladOrCheeseAccent = foodSlots.some(
    (s) =>
      !s.isStaple &&
      (s.physics.role === "herb_finish" ||
        s.physics.role === "fat_mount" ||
        s.physics.role === "acid"),
  );

  // Preserve strict sparse-pantry physical guards while unlocking matched multi-ingredient motifs
  let allowedArchetypes: DishArchetype[] = [...ALL_DISH_ARCHETYPES];
  if (hasEgg && !hasNonEggFood) {
    allowedArchetypes = ["frittata", "skillet-omelet"];
  } else if (
    hasEgg &&
    !hasProtein &&
    !roles.includes("starch_boil") &&
    !roles.includes("starch_simmer") &&
    !roles.includes("veg_dense")
  ) {
    allowedArchetypes = Array.from(
      new Set<DishArchetype>([
        "frittata",
        "skillet-omelet",
        "handheld-wrap",
        ...matchedMotifs.map((m) => m.motif.preferredArchetype),
      ]),
    );
  } else if (
    hasProtein &&
    !hasAnyStarchOrVeg &&
    !hasSaladOrCheeseAccent &&
    !hasEgg &&
    !hasLiquidSauce &&
    !requestsSoupOrBraise
  ) {
    // Solo-protein carb-free guard: Pan-Sear dominates unless excluded
    allowedArchetypes = !excludedSet.has("pan-sear") ? ["pan-sear"] : ["braise", "hash"];
  } else if (matchedMotifs.length > 0 && hasAnyStarchOrVeg === false && hasSaladOrCheeseAccent) {
    allowedArchetypes = Array.from(
      new Set<DishArchetype>([
        ...allowedArchetypes,
        ...matchedMotifs.map((m) => m.motif.preferredArchetype),
      ]),
    );
  }

  const vibeTargets = vibeAttributesToTargets(vibeAttributes, vibeText);
  const pantryVec12D = aggregatePantryVector12D(
    pantry.map((p) => ({ name: p.name, amount: p.amount })),
  );

  // Perishability urgency bonus across active food items
  let urgencyScore = 0;
  for (const p of pantry) {
    const assess = assessItemPerishability(p);
    if (assess.badgeType === "use_tonight" || assess.urgencyScore >= 0.75) {
      urgencyScore += 18;
    } else if (assess.urgencyScore >= 0.45) {
      urgencyScore += 8;
    }
  }
  urgencyScore = Math.min(35, urgencyScore);

  const anchorProtein =
    foodSlots.find((s) => s.physics.role === "protein" || s.physics.role === "egg")?.name ||
    foodSlots[0]?.name ||
    "pantry";
  const primaryStarch =
    foodSlots.find(
      (s) =>
        s.physics.role === "starch_boil" ||
        s.physics.role === "starch_simmer" ||
        s.physics.role === "veg_dense",
    )?.name || "none";

  const tasteMemoryActive = userPreferences?.pantryMemoryEnabled !== false;
  const archetypeAffinity = tasteMemoryActive ? userPreferences?.archetypeAffinity : undefined;
  const cuisineAffinity = tasteMemoryActive ? userPreferences?.cuisineAffinity : undefined;

  const candidates: BeamCandidate[] = [];

  for (const archetype of allowedArchetypes) {
    // Only generate non-egg archetypes when egg isn't the sole ingredient (or egg fits frittata/omelet)
    if (!hasEgg && (archetype === "frittata" || archetype === "skillet-omelet")) {
      continue;
    }

    const baseAffinity = archetypeStructuralAffinity(
      archetype,
      foodSlots,
      cuisineFilter,
      applianceMode,
    );
    if (baseAffinity <= -60) continue;

    // 12D Flavor Balance alignment with target archetype vibe shifts
    let flavorBalance12D = 20;
    for (const [axis, boost] of Object.entries(vibeTargets.deltaVector12D) as Array<
      [keyof FlavorVector12D, number]
    >) {
      const actualVal = pantryVec12D[axis] ?? 0;
      if (boost > 0) {
        flavorBalance12D += Math.min(18, actualVal * boost * 25);
      } else if (boost < 0 && actualVal > 0.4) {
        flavorBalance12D -= 12;
      }
    }

    const vibeBoost = vibeTargets.archetypeBoosts[archetype] ?? 0;
    let tasteMem = 0;
    if (archetypeAffinity && typeof archetypeAffinity[archetype] === "number") {
      tasteMem += Math.min(28, archetypeAffinity[archetype]! * 4);
    }

    const matchingMotif =
      matchedMotifs.find((m) => m.motif.preferredArchetype === archetype) ?? null;
    // Scale motif bonus down if an explicit contrasting vibe is pulling toward another texture/format
    const hasActiveVibePull = vibeTargets.requestedKeywords.length > 0;
    const motifAlignmentFactor = !hasActiveVibePull || vibeBoost > 0 ? 1.0 : 0.25;
    const motifBonus = matchingMotif ? Math.round(matchingMotif.score * motifAlignmentFactor) : 0;

    if (matchingMotif && cuisineAffinity) {
      for (const [tag, affVal] of Object.entries(cuisineAffinity)) {
        if (
          typeof affVal === "number" &&
          matchingMotif.motif.cuisineTag.toLowerCase().includes(tag.toLowerCase())
        ) {
          tasteMem += Math.min(20, affVal * 3);
        }
      }
    }

    const flavorProfile = inferProfileForCandidate(
      archetype,
      cuisineFilter,
      foodSlots,
      matchingMotif?.motif ?? null,
    );

    let penalty = 0;
    if (excludedSet.has(archetype)) penalty += 140;
    if (recentSet.has(flavorProfile.toLowerCase())) penalty += 28;
    if (hasActiveVibePull && vibeBoost <= 0) {
      if (vibeTargets.requestedKeywords.includes("crispy") && archetype === "broth") penalty += 38;
      if (vibeTargets.requestedKeywords.includes("brothy") && archetype === "hash") penalty += 25;
      if (
        vibeTargets.requestedKeywords.includes("light") &&
        (archetype === "braise" || archetype === "baked-gratin")
      ) {
        penalty += 32;
      }
    }
    if (excludeTitles.length > 0) {
      const excludedTitleHit = excludeTitles.some((t) => {
        const tl = t.toLowerCase();
        if (archetype === "pan-sear" && /pan-sear|skillet sear/i.test(tl)) return true;
        if (archetype === "toss" && /toss|stir-fry|pasta/i.test(tl)) return true;
        if (archetype === "braise" && /brais|curry|stew/i.test(tl)) return true;
        if (archetype === "hash" && /hash/i.test(tl)) return true;
        if (archetype === "broth" && /broth|soup/i.test(tl)) return true;
        if (archetype === "composed-bowl" && /bowl|salad/i.test(tl)) return true;
        if (archetype === "handheld-wrap" && /wrap|quesadilla|taco|melt/i.test(tl)) return true;
        if (archetype === "baked-gratin" && /gratin|casserole|bake/i.test(tl)) return true;
        return false;
      });
      if (excludedTitleHit) penalty += 36;
    }

    const totalScore =
      baseAffinity +
      flavorBalance12D * 0.35 +
      vibeBoost * 1.4 +
      urgencyScore * 0.25 +
      tasteMem +
      motifBonus -
      penalty;

    const primaryCat =
      resolveCulinaryItem(anchorProtein)?.categoryId ?? anchorProtein.toLowerCase();
    const starchCat =
      primaryStarch === "none"
        ? "none"
        : (resolveCulinaryItem(primaryStarch)?.categoryId ?? primaryStarch.toLowerCase());

    candidates.push({
      id: `${archetype}:${matchingMotif?.motif.id ?? "dag"}:${flavorProfile}`,
      archetype,
      motif: matchingMotif?.motif ?? null,
      flavorProfile,
      anchorProtein: String(primaryCat),
      primaryStarch: String(starchCat),
      score: totalScore,
      breakdown: {
        flavorBalance12D,
        vibeMatch: vibeBoost,
        urgency: urgencyScore,
        tasteMemory: tasteMem,
        motifCoherence: motifBonus,
      },
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, maxCandidates);
}

function candidatePairwiseDistance(a: BeamCandidate, b: BeamCandidate): number {
  let dist = 0;
  if (a.archetype !== b.archetype) dist += 0.4;
  if (a.flavorProfile !== b.flavorProfile) dist += 0.25;
  if ((a.motif?.id ?? null) !== (b.motif?.id ?? null)) dist += 0.15;
  if (a.anchorProtein !== b.anchorProtein) dist += 0.1;
  if (a.primaryStarch !== b.primaryStarch) dist += 0.1;
  return dist;
}

/**
 * Picks `count` diverse, high-scoring candidates from a beam using Max-Min Diversity.
 */
export function selectDiverseBeamSet(beam: BeamCandidate[], count: number): BeamCandidate[] {
  if (beam.length === 0 || count <= 0) return [];
  const picked: BeamCandidate[] = [beam[0]!];
  const remaining = beam.slice(1);

  const maxScore = Math.max(...beam.map((b) => Math.abs(b.score)), 1);

  while (picked.length < count && remaining.length > 0) {
    let bestIdx = 0;
    let bestCombined = -Infinity;

    for (let i = 0; i < remaining.length; i++) {
      const cand = remaining[i]!;
      const normScore = cand.score / maxScore;
      const minDist = Math.min(...picked.map((p) => candidatePairwiseDistance(cand, p)));
      const combined = 0.45 * normScore + 0.55 * minDist;
      if (combined > bestCombined) {
        bestCombined = combined;
        bestIdx = i;
      }
    }

    picked.push(remaining.splice(bestIdx, 1)[0]!);
  }

  return picked;
}
