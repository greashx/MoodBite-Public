/**
 * MoodBite Ingredient Normalizer & Safety Classifier
 *
 * Provides:
 * 1. Fast local culinary lexicon & fuzzy string distance matching (Damerau-Levenshtein)
 *    to detect typos and recommend canonical culinary names (e.g., 'chiken' -> 'Chicken').
 * 2. Inedible/hazardous/troll taxonomy detection to guard against toxic, non-food, or troll inputs.
 * 3. Classification returning status ('valid', 'typo', 'bizarre', 'unknown'), canonical name,
 *    and suggested correction.
 */

import { resolveEnglishCanonicalIngredient } from "@/lib/i18n/culinaryDictionary";

import {
  ALL_VOCABULARY_TERMS,
  CANONICAL_MAP,
  INEDIBLE_KEYWORDS,
  INEDIBLE_SET,
  STANDALONE_INEDIBLE_SET,
  STRICT_HAZARDOUS_KEYWORDS,
  STRICT_HAZARDOUS_SET,
  cleanInputString,
  type IngredientClassification,
  type IngredientClassificationStatus,
  type LexiconEntry,
} from "./ingredientLexicon";

export type { IngredientClassification, IngredientClassificationStatus };

// ---------------------------------------------------------------------------
// 3. String Distance Algorithm (Damerau-Levenshtein with Transposition)
// ---------------------------------------------------------------------------
export function damerauLevenshteinDistance(a: string, b: string): number {
  const lenA = a.length;
  const lenB = b.length;
  if (lenA === 0) return lenB;
  if (lenB === 0) return lenA;
  if (a === b) return 0;

  const width = lenB + 1;
  const d = new Int32Array((lenA + 1) * width);

  for (let i = 0; i <= lenA; i++) d[i * width] = i;
  for (let j = 0; j <= lenB; j++) d[j] = j;

  for (let i = 1; i <= lenA; i++) {
    for (let j = 1; j <= lenB; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const idx = i * width + j;

      const del = (d[(i - 1) * width + j] ?? 0) + 1;
      const ins = (d[i * width + (j - 1)] ?? 0) + 1;
      const sub = (d[(i - 1) * width + (j - 1)] ?? 0) + cost;

      let min = Math.min(del, ins, sub);

      // Transposition check
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        const trans = (d[(i - 2) * width + (j - 2)] ?? 0) + 1;
        if (trans < min) min = trans;
      }

      d[idx] = min;
    }
  }

  return d[lenA * width + lenB] ?? 0;
}

/**
 * Detects gibberish, keyboard mash, pure numbers/symbols, or code injection strings
 * that should never be treated as valid culinary ingredients.
 */
export function isGibberishOrNonWord(input: string): boolean {
  if (!input || typeof input !== "string") return false;
  const raw = input.trim().toLowerCase();
  if (!raw) return false;

  // 1. Code/URL/SQL injection patterns
  if (/(https?:\/\/|www\.|<script|select\s+\*\s+from|drop\s+table)/i.test(raw)) {
    return true;
  }

  // Strip leading quantities & units (e.g. "500g asdfghjkl" -> "asdfghjkl")
  const stripped = raw
    .replace(
      /^\d+(?:[./]\d+)?\s*(?:g|kg|ml|l|oz|lb|lbs|tbsp|tsp|cups?|pcs?|pieces?|cloves?|cans?|bunch|head|pinch|г|кг|мл|л|шт|зубч|ст\.?\s*л|ч\.?\s*л|st|stück)?\b\s*/iu,
      "",
    )
    .trim();

  const clean = cleanInputString(stripped || raw);
  if (!clean) return true;

  // Known culinary term (or localized RU/DE culinary term) is never gibberish
  if (CANONICAL_MAP.has(clean) || resolveEnglishCanonicalIngredient(clean)) return false;

  // 2. Contains zero alphabetic letters (e.g. "12345", "---", "404")
  if (!/\p{L}/u.test(clean)) return true;

  // 3. Single letter input (e.g. "a", "x", "z")
  const lettersOnly = clean.replace(/[^\p{L}]/gu, "");
  if (lettersOnly.length < 2) return true;

  // 4. 3+ identical consecutive letters (e.g. "aaaa", "zzzzz", "chiiiicken")
  if (/(\p{L})\1\1/iu.test(clean)) return true;

  // 5. Keyboard mash sequences
  if (
    /(asdf|sdfg|dfgh|fghj|ghjk|hjkl|qwert|werty|ertyu|rtyui|tyuio|yuiop|zxcv|xcvb|cvbn|vbnm|йцук|цуке|укен|фыва|ывап|вапр|ячсм|чсми)/i.test(
      clean,
    )
  ) {
    return true;
  }

  // 6. Check individual alphabetic tokens for vowel presence & consonant clusters
  const alphaWords = clean.split(/\s+/).filter((w) => /^\p{L}+$/u.test(w));
  for (const word of alphaWords) {
    if (CANONICAL_MAP.has(word) || resolveEnglishCanonicalIngredient(word)) continue;
    // Any word >= 4 chars with zero vowels (EN / DE / RU vowels)
    if (word.length >= 4 && !/[aeiouyäöüаеёиоуыэюя]/i.test(word)) {
      return true;
    }
    // 5+ consecutive ASCII consonants (excluding 'y' and German 'sch')
    if (/^[a-z]+$/i.test(word) && /[bcdfghjklmnpqrstvwxz]{5,}/i.test(word.replace(/sch/gi, "s"))) {
      return true;
    }
    // Unnaturally long single token (> 26 letters)
    if (word.length > 26) {
      return true;
    }
  }

  return false;
}

/**
 * Checks whether an input string is bizarre, toxic, hardware, gibberish, or inedible troll item.
 */
export function isInedibleOrBizarre(input: string): boolean {
  const clean = cleanInputString(input);
  if (!clean) {
    return Boolean(input && input.trim().length > 0);
  }

  // 1. Direct match in standalone non-food set (e.g. user typed "paper", "sponge", "acid", "dirt", "butt")
  if (STANDALONE_INEDIBLE_SET.has(clean)) return true;

  // 2. Direct match in strict hazardous set
  if (STRICT_HAZARDOUS_SET.has(clean)) return true;

  // 3. Known edible culinary term or alias is never inedible
  if (CANONICAL_MAP.has(clean)) return false;

  // 4. Tokenized check for strictly hazardous ingredients (e.g. "chicken with bleach", "plastic wrap")
  const words = clean.split(" ");
  for (const w of words) {
    if (STRICT_HAZARDOUS_SET.has(w)) return true;
  }

  // 5. Multi-word phrase check in strict hazardous list
  for (const keyword of STRICT_HAZARDOUS_KEYWORDS) {
    if (keyword.includes(" ")) {
      if (
        clean === keyword ||
        clean.includes(` ${keyword} `) ||
        clean.startsWith(`${keyword} `) ||
        clean.endsWith(` ${keyword}`)
      ) {
        return true;
      }
    }
  }

  // 6. Gibberish / keyboard mash / non-alphabetic check
  if (isGibberishOrNonWord(input)) return true;

  return false;
}

/**
 * Finds the closest culinary match using Damerau-Levenshtein distance.
 * Returns the canonical culinary entry if a confident typo is detected.
 */
export function findClosestCulinaryMatch(
  input: string,
): { canonical: string; distance: number; category?: string } | null {
  const clean = cleanInputString(input);
  if (!clean || clean.length < 3) return null;

  // If exact match already exists, distance is 0
  const exact = CANONICAL_MAP.get(clean);
  if (exact) {
    return { canonical: exact.canonical, distance: 0, category: exact.category };
  }

  // Check simple plural/singular variations (e.g. "potatos" -> "potatoes", "tomatos" -> "tomatoes")
  if (clean.endsWith("s") && CANONICAL_MAP.has(clean.slice(0, -1))) {
    const matched = CANONICAL_MAP.get(clean.slice(0, -1))!;
    return { canonical: matched.canonical, distance: 0, category: matched.category };
  }
  if (clean.endsWith("es") && CANONICAL_MAP.has(clean.slice(0, -2))) {
    const matched = CANONICAL_MAP.get(clean.slice(0, -2))!;
    return { canonical: matched.canonical, distance: 0, category: matched.category };
  }

  let bestMatch: LexiconEntry | null = null;
  let minDistance = Infinity;

  // Allowed error threshold based on input length
  // - 3-4 chars: max 1 edit
  // - 5-7 chars: max 2 edits
  // - 8+ chars: max 3 edits (with relative threshold <= 0.35)
  const maxAllowedDistance =
    clean.length <= 4 ? 1 : clean.length <= 7 ? 2 : Math.min(3, Math.floor(clean.length * 0.35));

  for (const item of ALL_VOCABULARY_TERMS) {
    const targetName = item.name;
    // Fast length check: skip if length difference already exceeds threshold
    if (Math.abs(targetName.length - clean.length) > maxAllowedDistance) {
      continue;
    }

    const dist = damerauLevenshteinDistance(clean, targetName);
    if (dist <= maxAllowedDistance && dist < minDistance) {
      minDistance = dist;
      bestMatch = item.entry;
      if (minDistance === 1) {
        // Can't beat 1 for non-exact, but we can continue or break on first 1
        // We'll keep going to find if there's an even better match or canonical first
      }
    }
  }

  if (bestMatch && minDistance > 0 && minDistance <= maxAllowedDistance) {
    return {
      canonical: bestMatch.canonical,
      distance: minDistance,
      category: bestMatch.category,
    };
  }

  return null;
}

const CLASSIFICATION_CACHE = new Map<string, IngredientClassification>();

/**
 * Fast O(1) lexicon category lookup without fuzzy Levenshtein search.
 */
export function lookupLexiconCategory(input: string): string | null {
  const clean = cleanInputString(input);
  if (!clean) return null;
  const exact = CANONICAL_MAP.get(clean);
  if (exact) return exact.category;
  if (clean.endsWith("s") && CANONICAL_MAP.has(clean.slice(0, -1))) {
    return CANONICAL_MAP.get(clean.slice(0, -1))!.category;
  }
  if (clean.endsWith("es") && CANONICAL_MAP.has(clean.slice(0, -2))) {
    return CANONICAL_MAP.get(clean.slice(0, -2))!.category;
  }
  return null;
}

/**
 * Classifies an ingredient text input for MoodBite pantry and generation safety:
 * - "bizarre": Inedible, hazardous, hardware, chemical, or repulsive troll input
 * - "valid": Recognized culinary ingredient in lexicon
 * - "typo": Unrecognized or misspelled term with a confident typo suggestion (e.g. 'chiken' -> 'Chicken')
 * - "unknown": Unrecognized valid-sounding word not in local lexicon (e.g. an exotic regional ingredient)
 */
export function classifyIngredient(input: string): IngredientClassification {
  if (!input || typeof input !== "string" || !input.trim()) {
    return { status: "unknown", canonicalName: "" };
  }

  const cacheKey = input.trim();
  const cached = CLASSIFICATION_CACHE.get(cacheKey);
  if (cached) return cached;

  const storeAndReturn = (res: IngredientClassification): IngredientClassification => {
    if (CLASSIFICATION_CACHE.size > 1000) {
      CLASSIFICATION_CACHE.clear();
    }
    CLASSIFICATION_CACHE.set(cacheKey, res);
    return res;
  };

  // 1. Guard against toxic, bizarre, gibberish, and troll items first
  if (isInedibleOrBizarre(input)) {
    return storeAndReturn({
      status: "bizarre",
      canonicalName: input.trim(),
      isInedible: true,
      category: "inedible",
    });
  }

  const clean = cleanInputString(input);
  if (!clean) {
    return storeAndReturn({ status: "unknown", canonicalName: input });
  }

  // 2. Direct exact match in lexicon
  const exact = CANONICAL_MAP.get(clean);
  if (exact) {
    return storeAndReturn({
      status: "valid",
      canonicalName: exact.canonical,
      category: exact.category,
      isInedible: false,
    });
  }

  // 2B. Multilingual (RU / DE) culinary dictionary match
  const localizedCanonical = resolveEnglishCanonicalIngredient(clean);
  if (localizedCanonical) {
    const mappedEntry = CANONICAL_MAP.get(cleanInputString(localizedCanonical));
    return storeAndReturn({
      status: "valid",
      canonicalName: mappedEntry?.canonical || localizedCanonical,
      category: mappedEntry?.category,
      isInedible: false,
    });
  }

  // Check common plural / singular matches
  if (clean.endsWith("s") && CANONICAL_MAP.has(clean.slice(0, -1))) {
    const entry = CANONICAL_MAP.get(clean.slice(0, -1))!;
    return storeAndReturn({
      status: "valid",
      canonicalName: entry.canonical,
      category: entry.category,
      isInedible: false,
    });
  }

  // 3. Fuzzy typo detection
  const fuzzy = findClosestCulinaryMatch(clean);
  if (fuzzy && fuzzy.distance > 0) {
    return storeAndReturn({
      status: "typo",
      canonicalName: input.trim(),
      suggestedCorrection: fuzzy.canonical,
      category: fuzzy.category,
      isInedible: false,
    });
  }

  // 4. Default: Unknown valid food (e.g. user typed a rare or localized ingredient)
  return storeAndReturn({
    status: "unknown",
    canonicalName: input.trim().replace(/^([a-z])/, (_, m) => m.toUpperCase()),
    isInedible: false,
  });
}

/**
 * Canonical high-confidence spelling normalizations safe to apply automatically
 * during deterministic recipe synthesis without risking false-positive fuzzy rewrites.
 */
export const AUTO_TYPO_CORRECTIONS: Record<string, string> = {
  brocoli: "Broccoli",
  brocolli: "Broccoli",
  chiken: "Chicken",
  chikcen: "Chicken",
  "chiken breast": "Chicken Breast",
  "chikcen breast": "Chicken Breast",
  tomatos: "Tomatoes",
  potatos: "Potatoes",
  avacado: "Avocado",
  zucinni: "Zucchini",
  zuchini: "Zucchini",
  spinich: "Spinach",
  parmesian: "Parmesan",
};

export function applySafeTypoCorrection(name: string): string {
  const lower = (name || "").trim().toLowerCase();
  return AUTO_TYPO_CORRECTIONS[lower] || name;
}

/**
 * Helper to suggest a correction if input has a typo, otherwise returns null.
 */
export function suggestIngredientCorrection(input: string): string | null {
  const result = classifyIngredient(input);
  if (result.status === "typo" && result.suggestedCorrection) {
    return result.suggestedCorrection;
  }
  return null;
}
