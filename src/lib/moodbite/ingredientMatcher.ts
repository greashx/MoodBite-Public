/**
 * Lightweight ingredient matching and pantry inventory deduction helpers.
 * Kept independent from heavy recipe generation / planner modules so core UI
 * routes and persistence services do not pull AI fallback engines at startup.
 */
import type { PantryItem } from "./types";
import { resolveEnglishCanonicalIngredient } from "@/lib/i18n/culinaryDictionary";

export function cleanName(str: unknown): string {
  if (typeof str !== "string") return "";
  return str
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*\*/g, "")
    .replace(
      /\s*\([^)]*(?:cubed|diced|sliced|chopped|minced|peeled|grated|shredded|crushed|cooked|roasted|frozen|fresh|raw|ground|finely|thinly|halved|quartered|to taste)[^)]*\)/gi,
      "",
    )
    .replace(
      /\s*,\s*(?:cubed|diced|sliced|chopped|minced|peeled|grated|shredded|crushed|cooked|roasted|frozen|fresh|raw|ground|finely|thinly|halved|quartered|peeled and diced|diced into|cut into)\b.*$/gi,
      "",
    )
    .toLowerCase()
    .trim()
    .replace(/[-_]/g, " ")
    .replace(/\s+/g, " ");
}

export const COMPOSITE_EXCLUSIONS: Array<[string, string]> = [
  ["peanut butter", "butter"],
  ["peanut butter", "peanut"],
  ["peanut butter", "peanuts"],
  ["almond butter", "butter"],
  ["almond butter", "almond"],
  ["almond butter", "almonds"],
  ["coconut milk", "milk"],
  ["coconut milk", "coconut"],
  ["coconut cream", "milk"],
  ["coconut cream", "cream"],
  ["coconut cream", "coconut"],
  ["coconut water", "coconut"],
  ["coconut oil", "coconut"],
  ["almond milk", "milk"],
  ["almond milk", "almond"],
  ["almond milk", "almonds"],
  ["oat milk", "milk"],
  ["oat milk", "oats"],
  ["oat milk", "oat"],
  ["soy milk", "milk"],
  ["soy milk", "soy"],
  ["soy milk", "soybean"],
  ["soy milk", "soybeans"],
  ["buttermilk", "milk"],
  ["buttermilk", "butter"],
  ["cornstarch", "corn"],
  ["corn flour", "corn"],
  ["chicken broth", "chicken"],
  ["chicken stock", "chicken"],
  ["chicken bouillon", "chicken"],
  ["beef broth", "beef"],
  ["beef stock", "beef"],
  ["beef bouillon", "beef"],
  ["vegetable broth", "vegetable"],
  ["vegetable stock", "vegetable"],
  ["apple cider vinegar", "apple"],
  ["apple cider vinegar", "cider"],
  ["apple cider vinegar", "apples"],
  ["applesauce", "apple"],
  ["applesauce", "apples"],
  ["apple sauce", "apple"],
  ["apple sauce", "apples"],
  ["baking powder", "powder"],
  ["baking soda", "soda"],
  ["cocoa powder", "powder"],
  ["cocoa powder", "cocoa"],
  ["mustard seed", "mustard"],
  ["mustard seeds", "mustard"],
  ["sesame oil", "sesame seeds"],
  ["sesame oil", "sesame"],
  ["sesame oil", "sesame seed"],
  ["bell pepper", "black pepper"],
  ["bell pepper", "white pepper"],
  ["sour cream", "cream"],
  ["cream cheese", "cheese"],
  ["cottage cheese", "cheese"],
];

export const BOTANICAL_DISTINCT_PAIRS: Array<[string, string]> = [
  ["sweet potato", "potato"],
  ["sweet potatoes", "potatoes"],
  ["sweet potato", "potatoes"],
  ["sweet potatoes", "potato"],
  ["green onion", "onion"],
  ["green onions", "onions"],
  ["green onion", "onions"],
  ["green onions", "onion"],
  ["spring onion", "onion"],
  ["spring onions", "onions"],
  ["spring onion", "onions"],
  ["spring onions", "onion"],
  ["water chestnut", "chestnut"],
  ["water chestnuts", "chestnuts"],
  ["water chestnut", "chestnuts"],
  ["water chestnuts", "chestnut"],
  ["butter lettuce", "butter"],
  ["butternut squash", "butter"],
];

export const INGREDIENT_FORM_TRANSFORMERS = new Set([
  "sauce",
  "paste",
  "powder",
  "vinegar",
  "noodles",
  "noodle",
  "flour",
  "starch",
  "oil",
  "butter",
  "milk",
  "broth",
  "stock",
  "bouillon",
  "extract",
  "paper",
  "wrapper",
  "wrappers",
  "lettuce",
]);

const PREPARATION_MODIFIERS = new Set([
  "baby",
  "fresh",
  "dried",
  "frozen",
  "canned",
  "raw",
  "cooked",
  "organic",
  "extra virgin",
  "virgin",
  "whole",
  "ground",
  "diced",
  "sliced",
  "chopped",
  "minced",
  "crushed",
  "shredded",
  "grated",
  "boneless",
  "skinless",
  "lean",
  "firm",
  "extra firm",
  "soft",
  "silken",
  "leaves",
  "leaf",
  "clove",
  "cloves",
  "stalk",
  "stalks",
  "head",
  "heads",
  "bunch",
  "bunches",
  "pieces",
  "fillet",
  "fillets",
  "breast",
  "breasts",
  "thigh",
  "thighs",
  "can",
  "cans",
  "tbsp",
  "tsp",
  "cup",
  "cups",
  "g",
  "kg",
  "oz",
  "lb",
  "lbs",
  "pinch",
  "package",
  "pack",
]);

function stripModifiersAndQuantities(name: string): string {
  let cleaned = cleanName(name);
  cleaned = cleaned.replace(/\([^)]*\)/g, " ");
  cleaned = cleaned.replace(/[,.;:!?]/g, " ");
  cleaned = cleaned.replace(
    /\b\d+(\.\d+)?\s*(g|kg|oz|lb|lbs|ml|l|tbsp|tsp|cup|cups|can|cans|clove|cloves)?\b/gi,
    " ",
  );
  cleaned = cleaned.replace(/\b\d+\b/g, " ");
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const filtered = tokens.filter((t) => !PREPARATION_MODIFIERS.has(t));
  return (filtered.length > 0 ? filtered.join(" ") : cleaned).trim();
}

const INGREDIENT_MATCH_CACHE = new Map<string, boolean>();

function computeIngredientMatch(pClean: string, dClean: string): boolean {
  if (pClean === dClean) return true;

  for (const [composite, base] of COMPOSITE_EXCLUSIONS) {
    if (
      (pClean === base && dClean === composite) ||
      (pClean === composite && dClean === base) ||
      (dClean.includes(composite) && pClean === base) ||
      (pClean.includes(composite) && dClean === base)
    ) {
      return false;
    }
  }

  for (const [distinctA, distinctB] of BOTANICAL_DISTINCT_PAIRS) {
    if (
      (pClean === distinctB && dClean === distinctA) ||
      (pClean === distinctA && dClean === distinctB) ||
      (dClean.includes(distinctA) && pClean === distinctB) ||
      (pClean.includes(distinctA) && dClean === distinctB)
    ) {
      return false;
    }
  }

  const pRawWords = pClean.split(/\s+/).filter(Boolean);
  const dRawWords = dClean.split(/\s+/).filter(Boolean);
  for (const transformer of INGREDIENT_FORM_TRANSFORMERS) {
    const pHas = pRawWords.includes(transformer);
    const dHas = dRawWords.includes(transformer);
    if ((pHas && !dHas) || (!pHas && dHas)) {
      return false;
    }
  }

  const pEn = resolveEnglishCanonicalIngredient(pClean);
  const dEn = resolveEnglishCanonicalIngredient(dClean);
  if (pEn && dEn && pEn.toLowerCase() === dEn.toLowerCase()) {
    return true;
  }
  if (pEn && pEn.toLowerCase() === dClean) return true;
  if (dEn && dEn.toLowerCase() === pClean) return true;

  if (
    pClean === `${dClean}s` ||
    dClean === `${pClean}s` ||
    pClean === `${dClean}es` ||
    dClean === `${pClean}es`
  ) {
    return true;
  }

  const pStemmed = stripModifiersAndQuantities(pClean);
  const dStemmed = stripModifiersAndQuantities(dClean);
  if (pStemmed && dStemmed) {
    if (pStemmed === dStemmed) return true;
    if (
      pStemmed === `${dStemmed}s` ||
      dStemmed === `${pStemmed}s` ||
      pStemmed === `${dStemmed}es` ||
      dStemmed === `${pStemmed}es`
    ) {
      return true;
    }
  }

  const pWords = pClean.split(/\s+/).filter(Boolean);
  const dWords = dClean.split(/\s+/).filter(Boolean);
  const [shorterWords, longerWords] =
    pWords.length <= dWords.length ? [pWords, dWords] : [dWords, pWords];

  if (shorterWords.length > 0 && shorterWords.every((w) => longerWords.includes(w))) {
    return true;
  }

  return false;
}

export function isIngredientMatch(pantryItemName: string, depletedIngredientName: string): boolean {
  const pClean = cleanName(pantryItemName)
    .replace(/[,.;:!?]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const dClean = cleanName(depletedIngredientName)
    .replace(/[,.;:!?]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!pClean || !dClean) return false;

  const cacheKey = `${pClean}|${dClean}`;
  const cached = INGREDIENT_MATCH_CACHE.get(cacheKey);
  if (cached !== undefined) return cached;

  const result = computeIngredientMatch(pClean, dClean);
  INGREDIENT_MATCH_CACHE.set(cacheKey, result);
  return result;
}

/**
 * Deducts used ingredients from a pantry inventory list.
 * Supports string lists or status records ('all' | 'half' | 'still_have' | 'unsure').
 * When status is 'all' or present in usedIngredients, the item is removed from active pantry.
 */
export function deductPantryInventory(
  currentPantry: PantryItem[],
  usedIngredients: string[] | Record<string, "all" | "half" | "still_have" | "unsure">,
): PantryItem[] {
  if (!currentPantry || currentPantry.length === 0) return [];

  const fullyDepleted = new Set<string>();

  if (Array.isArray(usedIngredients)) {
    usedIngredients.forEach((name) => {
      const cleaned = cleanName(name);
      if (cleaned) fullyDepleted.add(cleaned);
    });
  } else if (typeof usedIngredients === "object" && usedIngredients !== null) {
    Object.entries(usedIngredients).forEach(([name, status]) => {
      if (status === "all") {
        const cleaned = cleanName(name);
        if (cleaned) fullyDepleted.add(cleaned);
      }
    });
  }

  if (fullyDepleted.size === 0) return [...currentPantry];

  const depletedList = Array.from(fullyDepleted);

  return currentPantry.filter((item) => {
    return !depletedList.some((depleted) => isIngredientMatch(item.name, depleted));
  });
}
