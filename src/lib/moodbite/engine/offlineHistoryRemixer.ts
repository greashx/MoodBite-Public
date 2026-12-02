import { resolveEnglishCanonicalIngredient } from "../../i18n/culinaryDictionary";
import { localizeDishConcept } from "../../i18n/dictionaryHelpers";
import type { AppLanguage } from "../../i18n/types";
import { auditIngredientsForAllergens } from "../allergenSafety";
import { computeRecipeCanonicalFingerprint } from "../recipeFingerprint";
import type {
  DishArchetype,
  DishConcept,
  FlavorProfile,
  PantryItem,
  RecipeCanonicalFingerprint,
  SavedRecipeRecord,
} from "../types";
import { resolveCulinaryItem } from "./culinaryRegistry";
import { auditCulinaryPhysicsSanity } from "./culinarySanityAuditor";
import {
  getIngredientPhysics,
  resolveConcentrationAwareAmount,
  type CulinaryRoleSlot,
} from "./cookingDag";
import { applyDagMicroDeltaSwap } from "./vectorDagGenerator";

export { computeRecipeCanonicalFingerprint };

/**
 * MoodBite Engine 4.0 — Wave 6:
 * Local Semantic History Remixer
 *
 * Searches the device's cooked history (Schema v4+) using role-weighted canonical
 * overlap (`>= 0.72` threshold, `<= 2` missing items), enforces strict negative-feedback,
 * allergen, and custom-block filters, resurrects the closest loved dish via caller callback,
 * applies DAG-verified `applyDagMicroDeltaSwap` patches for swapped pantry ingredients,
 * and gates final output through `auditCulinaryPhysicsSanity`.
 */

const VALID_ARCHETYPES: ReadonlySet<DishArchetype> = new Set<DishArchetype>([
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
]);

const IGNORED_FINGERPRINT_KEYS = new Set([
  "salt",
  "sea salt",
  "kosher salt",
  "black pepper",
  "pepper",
  "water",
  "olive oil",
  "cooking oil",
  "vegetable oil",
  "canola oil",
]);

function canonicalKeyFor(name: string): string {
  const en = resolveEnglishCanonicalIngredient(name);
  const chosen = en && en.trim() ? en : name || "";
  return chosen
    .toLowerCase()
    .replace(/^(?:fresh|raw|organic|canned|frozen|cooked|leftover)\s+/i, "")
    .trim();
}

function inferArchetype(rawArchetype?: string, dishTitle?: string): DishArchetype {
  if (rawArchetype && VALID_ARCHETYPES.has(rawArchetype as DishArchetype)) {
    return rawArchetype as DishArchetype;
  }
  const low = (dishTitle || "").toLowerCase();
  if (/broth|soup|ramen|pho|bouillon/.test(low)) return "broth";
  if (/gratin|casserole|pie|baked/.test(low)) return "baked-gratin";
  if (/taco|quesadilla|wrap|melt|panini|sandwich/.test(low)) return "handheld-wrap";
  if (/salad|poke|bowl/.test(low)) return "composed-bowl";
  if (/stew|curry|brais|shakshuka/.test(low)) return "braise";
  if (/frittata/.test(low)) return "frittata";
  if (/omelet/.test(low)) return "skillet-omelet";
  if (/hash/.test(low)) return "hash";
  if (/sear|fillet|steak|cutlet|skillet/.test(low)) return "pan-sear";
  return "toss";
}

function roleWeight(role: CulinaryRoleSlot): number {
  if (role === "protein" || role === "egg") return 3.0;
  if (role === "starch_boil" || role === "starch_simmer" || role === "starch_roast") return 2.0;
  if (role.startsWith("veg_") || role.startsWith("aromatic_")) return 1.5;
  return 1.0;
}

function isIngredientBlocked(
  name: string,
  allergens: string[],
  customDietaryBlocks: string[],
): boolean {
  if (allergens.length > 0 && !auditIngredientsForAllergens([{ name }], allergens).safe) {
    return true;
  }
  if (!customDietaryBlocks || customDietaryBlocks.length === 0) return false;
  const rawLower = name.toLowerCase();
  const canon = canonicalKeyFor(name);
  for (const rawBlock of customDietaryBlocks) {
    const b = (rawBlock || "").trim().toLowerCase();
    if (!b) continue;
    const canonB = canonicalKeyFor(b);
    if (
      b === "meat" &&
      /\b(chicken|turkey|duck|beef|steak|pork|lamb|bacon|sausage|mince)\b/i.test(canon)
    ) {
      return true;
    }
    if (b === "poultry" && /\b(chicken|turkey|duck|poultry)\b/i.test(canon)) return true;
    if (b === "fish" && /\b(salmon|cod|tuna|tilapia|halibut|shrimp|prawns|fish)\b/i.test(canon))
      return true;
    if (
      b === "dairy" &&
      /\b(butter|cream|milk|cheese|parmesan|feta|cheddar|mozzarella|yogurt|ghee|halloumi|paneer)\b/i.test(
        canon,
      )
    ) {
      return true;
    }
    if (
      (b === "egg" || b === "eggs") &&
      /\b(eggs?|egg whites?|egg yolks?)\b/i.test(canon) &&
      !/eggplant|egg\s*noodle/.test(canon)
    ) {
      return true;
    }
    if (rawLower.includes(b) || canon.includes(b) || (canonB && canon.includes(canonB))) {
      return true;
    }
  }
  return false;
}

export interface HistoryMatchScore {
  overlapScore: number;
  exactMatches: string[];
  missingKeys: string[];
  missingKeyCount: number;
  availableReplacements: Record<string, PantryItem>;
}

/**
 * Scores a user's pantry against a saved recipe's `RecipeCanonicalFingerprint` using
 * role-weighted overlap (`protein = 3x`, `starch = 2x`, `veg/aromatic = 1.5x`) and
 * awards partial swap credit when a compatible same-role ingredient is available in pantry.
 */
export function scoreHistoryCandidateMatch(
  pantry: PantryItem[],
  fingerprint: RecipeCanonicalFingerprint,
): HistoryMatchScore {
  const pantryEntries = (pantry || [])
    .filter((p) => p?.name && !p.isInedible)
    .map((p) => {
      const key = canonicalKeyFor(p.name);
      return {
        item: p,
        key,
        physics: getIngredientPhysics(key),
        reg: resolveCulinaryItem(p.name),
      };
    })
    .filter((e) => e.key && !IGNORED_FINGERPRINT_KEYS.has(e.key));

  const recipeKeys: Array<{ key: string; expectedBucketRole: CulinaryRoleSlot; weight: number }> =
    [];
  for (const k of fingerprint.proteinKeys || []) {
    recipeKeys.push({ key: k, expectedBucketRole: getIngredientPhysics(k).role, weight: 3.0 });
  }
  for (const k of fingerprint.starchKeys || []) {
    recipeKeys.push({ key: k, expectedBucketRole: getIngredientPhysics(k).role, weight: 2.0 });
  }
  for (const k of fingerprint.vegKeys || []) {
    const role = getIngredientPhysics(k).role;
    recipeKeys.push({ key: k, expectedBucketRole: role, weight: roleWeight(role) });
  }

  if (recipeKeys.length === 0) {
    return {
      overlapScore: 0,
      exactMatches: [],
      missingKeys: [],
      missingKeyCount: 99,
      availableReplacements: {},
    };
  }

  const recipeKeySet = new Set(recipeKeys.map((r) => r.key));
  const usedPantryKeys = new Set<string>();
  const exactMatches: string[] = [];
  const missingEntries: Array<{ key: string; role: CulinaryRoleSlot; weight: number }> = [];

  let exactWeight = 0;
  let totalWeight = 0;

  for (const entry of recipeKeys) {
    totalWeight += entry.weight;
    const hit = pantryEntries.find((p) => p.key === entry.key);
    if (hit) {
      exactMatches.push(entry.key);
      usedPantryKeys.add(hit.key);
      exactWeight += entry.weight;
    } else {
      missingEntries.push({
        key: entry.key,
        role: entry.expectedBucketRole,
        weight: entry.weight,
      });
    }
  }

  const availableReplacements: Record<string, PantryItem> = {};
  let swapCreditWeight = 0;

  for (const missing of missingEntries) {
    const missingReg = resolveCulinaryItem(missing.key);
    const compatible = pantryEntries
      .filter((p) => {
        if (usedPantryKeys.has(p.key) || recipeKeySet.has(p.key)) return false;
        if (p.physics.role === missing.role) return true;
        if (
          missing.role.startsWith("veg_") &&
          p.physics.role.startsWith("veg_") &&
          missing.role !== "veg_leafy"
        ) {
          return true;
        }
        return false;
      })
      .sort((a, b) => {
        const aSameCat = missingReg && a.reg?.categoryId === missingReg.categoryId ? 1 : 0;
        const bSameCat = missingReg && b.reg?.categoryId === missingReg.categoryId ? 1 : 0;
        return bSameCat - aSameCat;
      })[0];

    if (compatible) {
      usedPantryKeys.add(compatible.key);
      availableReplacements[missing.key] = compatible.item;
      swapCreditWeight += missing.weight * 0.55;
    }
  }

  const overlapScore =
    totalWeight > 0
      ? Math.round(((exactWeight + swapCreditWeight) / totalWeight) * 10000) / 10000
      : 0;

  return {
    overlapScore,
    exactMatches,
    missingKeys: missingEntries.map((m) => m.key),
    missingKeyCount: missingEntries.length,
    availableReplacements,
  };
}

export interface HistoryRemixParams {
  pantry: PantryItem[];
  history: SavedRecipeRecord[];
  excludeTitles?: string[] | undefined;
  allergens?: string[] | undefined;
  customDietaryBlocks?: string[] | undefined;
  servings?: number | undefined;
  equipment?: string[] | undefined;
  language?: AppLanguage | undefined;
  resurrector: (
    recipe: SavedRecipeRecord,
    targetServings?: number,
    equipment?: string[],
  ) => DishConcept;
}

/**
 * Finds the best high-overlap recipe from saved cooking history (`>= 0.72` overlap,
 * `<= 2` missing items), patches swapped ingredients across all 3 tiers via
 * `applyDagMicroDeltaSwap`, verifies culinary physics sanity, and returns a
 * ready-to-cook `DishConcept` tagged `provenance: "offline_history_remix"`.
 */
export function findAndRemixHistoryCandidate(params: HistoryRemixParams): DishConcept | null {
  const {
    pantry,
    history,
    excludeTitles = [],
    allergens = [],
    customDietaryBlocks = [],
    servings,
    equipment,
    language = "en",
    resurrector,
  } = params;

  if (!Array.isArray(pantry) || pantry.length === 0) return null;
  if (!Array.isArray(history) || history.length === 0) return null;

  const excludedLower = new Set(excludeTitles.map((t) => (t || "").toLowerCase().trim()));
  const safePantry = pantry.filter(
    (p) => p?.name && !p.isInedible && !isIngredientBlocked(p.name, allergens, customDietaryBlocks),
  );
  if (safePantry.length === 0) return null;

  const ranked: Array<{
    record: SavedRecipeRecord;
    score: HistoryMatchScore;
    rankScore: number;
  }> = [];

  for (const record of history) {
    if (!record || !record.tierData || !Array.isArray(record.tierData.ingredients)) continue;

    if (record.feedbackRating?.makeAgain === false) continue;
    if (typeof record.feedbackRating?.rating === "number" && record.feedbackRating.rating <= 2) {
      continue;
    }

    if (excludedLower.has((record.dishTitle || "").toLowerCase().trim())) continue;

    const hasBlockedSavedIng = record.tierData.ingredients.some((ing) =>
      isIngredientBlocked(ing.name, allergens, customDietaryBlocks),
    );
    if (hasBlockedSavedIng) continue;

    const fingerprint = record.canonicalFingerprint ?? computeRecipeCanonicalFingerprint(record);
    const match = scoreHistoryCandidateMatch(safePantry, fingerprint);

    if (match.overlapScore < 0.72 || match.missingKeyCount > 2) continue;

    const missingProteinUnswapped = match.missingKeys.some(
      (k) => fingerprint.proteinKeys.includes(k) && !match.availableReplacements[k],
    );
    if (missingProteinUnswapped) continue;

    const favoriteBoost = record.isFavorite ? 0.12 : 0;
    const makeAgainBoost = record.feedbackRating?.makeAgain ? 0.08 : 0;
    const ratingBoost =
      typeof record.feedbackRating?.rating === "number"
        ? Math.max(-0.1, (record.feedbackRating.rating - 3) * 0.03)
        : 0;

    ranked.push({
      record,
      score: match,
      rankScore: match.overlapScore + favoriteBoost + makeAgainBoost + ratingBoost,
    });
  }

  ranked.sort((a, b) => b.rankScore - a.rankScore);

  for (const candidate of ranked) {
    try {
      let remixed = resurrector(candidate.record, servings, equipment);

      for (const missingKey of candidate.score.missingKeys) {
        const replacement = candidate.score.availableReplacements[missingKey];
        if (!replacement) continue;

        const physics = getIngredientPhysics(replacement.name);
        const replacementAmount = resolveConcentrationAwareAmount(
          replacement.name,
          replacement.amount,
          physics.role,
        );

        for (const tierKey of ["lazy", "basic", "chef"] as const) {
          const tier = remixed.tiers?.[tierKey];
          if (!tier || !Array.isArray(tier.ingredients)) continue;
          const idx = tier.ingredients.findIndex((ing) => canonicalKeyFor(ing.name) === missingKey);
          if (idx >= 0) {
            remixed = applyDagMicroDeltaSwap(
              remixed,
              tierKey,
              idx,
              replacement.name,
              replacementAmount,
            );
          }
        }
      }

      const sanity = auditCulinaryPhysicsSanity(remixed, safePantry);
      if (!sanity.valid) {
        continue;
      }

      remixed = {
        ...remixed,
        provenance: "offline_history_remix",
        source: "offline_template",
      };

      return language && language !== "en" ? localizeDishConcept(remixed, language) : remixed;
    } catch {
      // Skip malformed historical record and try next candidate
    }
  }

  return null;
}
