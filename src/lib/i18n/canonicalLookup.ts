import type { AppLanguage } from "./types";
import { INGREDIENT_TRANSLATIONS } from "./dictionaryIngredients";
import {
  ALLERGEN_TRANSLATIONS,
  BADGE_TRANSLATIONS,
  CATEGORY_TRANSLATIONS,
  CUISINE_TRANSLATIONS,
  EQUIPMENT_TRANSLATIONS,
  PRESET_TRANSLATIONS,
  SENSORY_VALUE_TRANSLATIONS,
  TRACK_LABEL_MAP,
  VIBE_PRESET_TRANSLATIONS,
} from "./dictionaryEquipmentAndVibes";

let exactCanonicalMap: Map<string, string> | null = null;
let exactTranslationMap: Record<AppLanguage, Map<string, string>> | null = null;
let ruCanonicalCandidates: Array<{ cand: string; en: string }> | null = null;
let deCanonicalCandidates: Array<{
  cand: string;
  en: string;
  allowSubstring: boolean;
  boundaryRx: RegExp;
}> | null = null;

function ensureExactMaps() {
  if (exactCanonicalMap && exactTranslationMap) {
    return { exactCanonicalMap, exactTranslationMap };
  }
  exactCanonicalMap = new Map<string, string>();
  exactTranslationMap = {
    en: new Map(),
    ru: new Map(),
    de: new Map(),
  };
  for (const [key, entry] of Object.entries(INGREDIENT_TRANSLATIONS)) {
    const normKey = key.toLowerCase();
    const normEn = entry.en.toLowerCase();
    const normRu = entry.ru.toLowerCase();
    const normDe = entry.de.toLowerCase();

    exactCanonicalMap.set(normKey, entry.en);
    exactCanonicalMap.set(normEn, entry.en);
    exactCanonicalMap.set(normRu, entry.en);
    exactCanonicalMap.set(normDe, entry.en);

    exactTranslationMap.ru.set(normKey, entry.ru);
    exactTranslationMap.ru.set(normEn, entry.ru);
    exactTranslationMap.ru.set(normRu, entry.ru);

    exactTranslationMap.de.set(normKey, entry.de);
    exactTranslationMap.de.set(normEn, entry.de);
    exactTranslationMap.de.set(normDe, entry.de);

    if (entry.aliasesRu) {
      for (const a of entry.aliasesRu) {
        const normA = a.toLowerCase();
        exactCanonicalMap.set(normA, entry.en);
        exactTranslationMap.ru.set(normA, entry.ru);
      }
    }
    if (entry.aliasesDe) {
      for (const a of entry.aliasesDe) {
        const normA = a.toLowerCase();
        exactCanonicalMap.set(normA, entry.en);
        exactTranslationMap.de.set(normA, entry.de);
      }
    }
  }
  return { exactCanonicalMap, exactTranslationMap };
}

function escapeRegexLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getRuCanonicalCandidates(): Array<{ cand: string; en: string }> {
  if (!ruCanonicalCandidates) {
    ruCanonicalCandidates = Object.values(INGREDIENT_TRANSLATIONS)
      .flatMap((entry) =>
        [
          entry.ru.toLowerCase(),
          ...(entry.aliasesRu || []).map((a) => a.toLowerCase()).filter((a) => a.length >= 4),
        ]
          .filter(Boolean)
          .map((cand) => ({ cand, en: entry.en })),
      )
      .sort((a, b) => b.cand.length - a.cand.length);
  }
  return ruCanonicalCandidates;
}

function getDeCanonicalCandidates() {
  if (!deCanonicalCandidates) {
    deCanonicalCandidates = Object.values(INGREDIENT_TRANSLATIONS)
      .flatMap((entry) => {
        const enLower = entry.en.toLowerCase();
        return [
          entry.de.toLowerCase(),
          ...(entry.aliasesDe || []).map((a) => a.toLowerCase()).filter((a) => a.length >= 4),
        ]
          .filter((cand) => cand && cand !== enLower)
          .map((cand) => ({
            cand,
            en: entry.en,
            allowSubstring: cand.length >= 5 && /[äöüß]/i.test(cand),
            boundaryRx: new RegExp(
              `(^|[^a-z0-9äöüß])${escapeRegexLiteral(cand)}([^a-z0-9äöüß]|$)`,
              "i",
            ),
          }));
      })
      .sort((a, b) => b.cand.length - a.cand.length);
  }
  return deCanonicalCandidates;
}

const CANONICAL_LOOKUP_CACHE = new Map<string, string | null>();
const TRANSLATION_LOOKUP_CACHE = new Map<string, string>();

/**
 * Resolves any Russian, German, or English ingredient string back to its canonical English name
 * when matched in our culinary dictionary. Returns null if no dictionary match is found.
 */
export function resolveEnglishCanonicalIngredient(rawInput: string): string | null {
  if (!rawInput) return null;
  const clean = rawInput.toLowerCase().trim();
  if (!clean) return null;

  if (CANONICAL_LOOKUP_CACHE.has(clean)) {
    return CANONICAL_LOOKUP_CACHE.get(clean) ?? null;
  }

  // O(1) Direct exact check
  const exact = ensureExactMaps().exactCanonicalMap.get(clean);
  if (exact) {
    CANONICAL_LOOKUP_CACHE.set(clean, exact);
    return exact;
  }

  // Substring match for longer localized phrases (e.g. "свежая куриная грудка", "frische hähnchenbrust")
  // Candidates are pre-sorted descending by length so the first match is the longest canonical match.
  let matched: string | null = null;
  const hasCyrillic = /[а-яё]/i.test(clean);

  if (hasCyrillic) {
    for (const item of getRuCanonicalCandidates()) {
      if (clean.includes(item.cand)) {
        matched = item.en;
        break;
      }
    }
  } else if (clean.includes(" ") || /[äöüß]/i.test(clean)) {
    for (const item of getDeCanonicalCandidates()) {
      if (!clean.includes(item.cand)) continue;
      if (item.allowSubstring || item.boundaryRx.test(clean)) {
        matched = item.en;
        break;
      }
    }
  }

  if (CANONICAL_LOOKUP_CACHE.size >= 4000) {
    CANONICAL_LOOKUP_CACHE.clear();
  }
  CANONICAL_LOOKUP_CACHE.set(clean, matched);
  return matched;
}

/**
 * Translates an ingredient display name into the requested language.
 * Bidirectional: converts RU/DE back to canonical English when lang === "en".
 */
export function translateIngredientName(name: string, lang: AppLanguage): string {
  if (!name) return name;
  const canonical = resolveEnglishCanonicalIngredient(name) || name;
  if (lang === "en") return canonical;

  const clean = canonical.toLowerCase().trim();
  const cacheKey = `${lang}:${clean}`;
  if (TRANSLATION_LOOKUP_CACHE.has(cacheKey)) {
    return TRANSLATION_LOOKUP_CACHE.get(cacheKey)!;
  }

  const direct = ensureExactMaps().exactTranslationMap[lang]?.get(clean);
  if (direct) {
    TRANSLATION_LOOKUP_CACHE.set(cacheKey, direct);
    return direct;
  }

  for (const entry of Object.values(INGREDIENT_TRANSLATIONS)) {
    if (
      entry.en.toLowerCase() === clean ||
      entry.ru.toLowerCase() === clean ||
      entry.de.toLowerCase() === clean ||
      entry.aliasesRu?.some((a) => a.toLowerCase() === clean) ||
      entry.aliasesDe?.some((a) => a.toLowerCase() === clean)
    ) {
      TRANSLATION_LOOKUP_CACHE.set(cacheKey, entry[lang]);
      return entry[lang];
    }
  }

  TRANSLATION_LOOKUP_CACHE.set(cacheKey, canonical);
  return canonical;
}

/**
 * Resolves an equipment string in any language back to its canonical English entry.
 */
export function resolveCanonicalEquipment(equip: string): string {
  if (!equip) return equip;
  const clean = equip.trim();
  const lower = clean.toLowerCase();

  for (const [key, val] of Object.entries(EQUIPMENT_TRANSLATIONS)) {
    if (
      key.toLowerCase() === lower ||
      val.en.toLowerCase() === lower ||
      val.ru.toLowerCase() === lower ||
      val.de.toLowerCase() === lower
    ) {
      return val.en;
    }
  }

  // Heuristic patterns for Russian / German equipment forms
  if (lower.includes("кастрюл") || lower.includes("topf")) {
    if (/\b1\b/.test(lower) || lower.startsWith("1")) return "1 Pot";
    if (/\b2\b/.test(lower) || lower.startsWith("2")) return "2 Pots";
    return "Pot";
  }
  if (lower.includes("сковород") || lower.includes("pfanne")) {
    if (/\b1\b/.test(lower) || lower.startsWith("1")) return "1 Skillet";
    if (/\b2\b/.test(lower) || lower.startsWith("2")) return "2 Skillets";
    return "Skillet";
  }
  if (lower.includes("плит") || lower.includes("herd")) return "Stovetop";
  if (lower.includes("духовк") || lower.includes("backofen") || lower.includes("ofen"))
    return "Oven";
  if (
    lower.includes("аэрогриль") ||
    lower.includes("heißluftfritteuse") ||
    lower.includes("heissluftfritteuse")
  )
    return "Air Fryer";
  if (lower.includes("микроволнов") || lower.includes("mikrowelle")) return "Microwave";
  if (lower.includes("мультиварк") || lower.includes("multikocher")) return "Instant Pot";
  if (lower.includes("медленноварк") || lower.includes("schongarer")) return "Slow Cooker";
  if (lower.includes("блендер") || lower.includes("mixer")) return "Blender";
  if (lower.includes("противен") || lower.includes("backblech")) return "Sheet Pan";

  return clean;
}

/**
 * Translates an equipment name into the requested language bidirectionally.
 */
export function translateEquipmentName(equip: string, lang: AppLanguage): string {
  if (!equip) return equip;
  const canonical = resolveCanonicalEquipment(equip);
  if (lang === "en") return canonical;

  const match = EQUIPMENT_TRANSLATIONS[canonical];
  if (match) return match[lang] || match.en || canonical;
  return canonical;
}

export function resolveCanonicalCategory(category: string): string {
  if (!category) return category;
  const lower = category.trim().toLowerCase();
  for (const [key, val] of Object.entries(CATEGORY_TRANSLATIONS)) {
    if (
      key.toLowerCase() === lower ||
      val.en.toLowerCase() === lower ||
      val.ru.toLowerCase() === lower ||
      val.de.toLowerCase() === lower
    ) {
      return val.en;
    }
  }
  if (lower.includes("белк") || lower.includes("protein")) return "Proteins";
  if (lower.includes("овощ") || lower.includes("зелен") || lower.includes("gemüse"))
    return "Veggies & Greens";
  if (lower.includes("углевод") || lower.includes("круп") || lower.includes("kohlenhydrat"))
    return "Carbs & Grains";
  if (
    lower.includes("молоч") ||
    lower.includes("сыр") ||
    lower.includes("milch") ||
    lower.includes("käse")
  )
    return "Dairy & Cheese";
  return category;
}

export function translateCategoryName(category: string, lang: AppLanguage): string {
  if (!category) return category;
  const canonical = resolveCanonicalCategory(category);
  if (lang === "en") return canonical;
  const match = CATEGORY_TRANSLATIONS[canonical];
  if (match) return match[lang] || match.en || canonical;
  return canonical;
}

export function resolveCanonicalCuisine(cuisine: string): string {
  if (!cuisine) return cuisine;
  const lower = cuisine.trim().toLowerCase();
  for (const [key, val] of Object.entries(CUISINE_TRANSLATIONS)) {
    if (
      key.toLowerCase() === lower ||
      val.en.toLowerCase() === lower ||
      val.ru.toLowerCase() === lower ||
      val.de.toLowerCase() === lower
    ) {
      return val.en;
    }
  }
  return cuisine;
}

export function translateCuisineName(cuisine: string, lang: AppLanguage): string {
  if (!cuisine) return cuisine;
  const canonical = resolveCanonicalCuisine(cuisine);
  if (lang === "en") return canonical;
  const match = CUISINE_TRANSLATIONS[canonical];
  if (match) return match[lang] || match.en || canonical;
  return canonical;
}

export function resolveCanonicalVibe(vibe: string): string {
  if (!vibe) return vibe;
  const lower = vibe.trim().toLowerCase();
  for (const [key, val] of Object.entries(VIBE_PRESET_TRANSLATIONS)) {
    if (
      key.toLowerCase() === lower ||
      val.en.toLowerCase() === lower ||
      val.ru.toLowerCase() === lower ||
      val.de.toLowerCase() === lower
    ) {
      return val.en;
    }
  }
  return vibe;
}

export function translateVibePreset(vibe: string, lang: AppLanguage): string {
  if (!vibe) return vibe;
  const canonical = resolveCanonicalVibe(vibe);
  if (lang === "en") return canonical;
  return VIBE_PRESET_TRANSLATIONS[canonical]?.[lang] || canonical;
}

export function translateAllergenName(allergen: string, lang: AppLanguage): string {
  if (!allergen) return "";
  const match =
    ALLERGEN_TRANSLATIONS[allergen] || ALLERGEN_TRANSLATIONS[allergen.toLowerCase().trim()];
  if (match) {
    return match[lang] || match.en || allergen;
  }
  return allergen;
}

export function translatePreset(preset: string, lang: AppLanguage): string {
  if (!preset || lang === "en") return preset;
  return PRESET_TRANSLATIONS[preset.trim()]?.[lang] || preset;
}

export function translateSensoryValue(val: string, lang: AppLanguage): string {
  if (!val || lang === "en") return val;
  return SENSORY_VALUE_TRANSLATIONS[val]?.[lang] || val;
}

export function resolveCanonicalBadge(badge: string): string {
  if (!badge) return badge;
  const clean = badge.trim();
  const lower = clean.toLowerCase();
  for (const [key, val] of Object.entries(BADGE_TRANSLATIONS)) {
    if (
      key.toLowerCase() === lower ||
      val.en.toLowerCase() === lower ||
      val.ru.toLowerCase() === lower ||
      val.de.toLowerCase() === lower
    ) {
      return val.en;
    }
  }
  if (lower.includes("1 посуд") || lower.includes("1-topf") || lower.includes("1-vessel"))
    return "1-Vessel";
  if (lower.includes("1 сковород") || lower.includes("1-pfanne") || lower.includes("1-pan")) {
    if (lower.includes("быстро") || lower.includes("lazy") || lower.includes("einfach"))
      return "1-Pan Lazy";
    return "1-Pan";
  }
  if (lower.includes("шеф") || lower.includes("chef")) return "Chef";
  if (lower.includes("базов") || lower.includes("basic") || lower.includes("standard"))
    return "Basic";
  return clean;
}

export function translateBadgeName(badge: string, lang: AppLanguage): string {
  if (!badge) return badge;
  const canonical = resolveCanonicalBadge(badge);
  if (lang === "en") return canonical;
  return BADGE_TRANSLATIONS[canonical]?.[lang] || canonical;
}

export function translateTrackLabel(label: string, lang: AppLanguage): string {
  if (!label) return label;
  const clean = label.trim();
  const lower = clean.toLowerCase();

  for (const [key, val] of Object.entries(TRACK_LABEL_MAP)) {
    if (
      key.toLowerCase() === lower ||
      val.en.toLowerCase() === lower ||
      val.ru.toLowerCase() === lower ||
      val.de.toLowerCase() === lower
    ) {
      return val[lang] || val.en;
    }
  }

  // Handle "${equipment} (Main Cook)" or "${equipment} (основное)" or "${equipment} (Hauptgericht)"
  const mainCookMatch = clean.match(/^(.*?)\s*\((?:Main Cook|основное|Hauptgericht)\)$/i);
  if (mainCookMatch && mainCookMatch[1]) {
    const rawEq = mainCookMatch[1].trim();
    const translatedEq = translateEquipmentName(rawEq, lang);
    const suffix =
      lang === "ru" ? " (основное)" : lang === "de" ? " (Hauptgericht)" : " (Main Cook)";
    return `${translatedEq}${suffix}`;
  }

  return clean;
}
