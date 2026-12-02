/**
 * MoodBite "Money & Weight Rescued" Waste Ledger Engine
 *
 * Tracks tangible perishable grams and grocery value saved from spoilage across
 * completed cooks, with regional multi-currency support and strict staple exclusion
 * so numbers remain conservative, honest, and auditable.
 */
import type { CurrencyPreference, PantryItem, VerifiedIngredient } from "./types";
import type { AppLanguage } from "@/lib/i18n/types";
import { resolveEnglishCanonicalIngredient } from "@/lib/i18n/culinaryDictionary";
import { assessItemPerishability } from "./perishabilityEngine";
import { isIngredientMatch } from "./ingredientMatcher";
import { registerMemoryCacheReset } from "./memoryCacheRegistry";

export const WASTE_LEDGER_STORAGE_KEY = "moodbite_waste_ledger_v1";

export type ResolvedCurrencyCode = "USD" | "EUR" | "RUB" | "GBP";

export interface WasteLedgerEntry {
  id: string;
  dishTitle: string;
  recordedAt: string; // ISO
  gramsRescued: number;
  valueSavedUsd: number;
  highUrgencyCount: number;
  rescuedItems: string[];
}

export interface WasteLedgerSummary {
  monthGramsRescued: number;
  monthValueSavedUsd: number;
  monthMealsCount: number;
  monthHighUrgencySaved: number;
  allTimeGramsRescued: number;
  allTimeValueSavedUsd: number;
  entriesCount: number;
}

export interface CookRescueEstimate {
  gramsRescued: number;
  valueSavedUsd: number;
  highUrgencyCount: number;
  rescuedItems: string[];
}

// Assumed staples excluded from "Money Rescued" so we never inflate user savings
const EXCLUDED_STAPLE_RX =
  /^(water|tap water|warm water|cold water|ice|salt|sea salt|kosher salt|table salt|black pepper|white pepper|pepper|olive oil|vegetable oil|canola oil|cooking oil|neutral oil|oil|sugar|brown sugar|flour|all-purpose flour|cornstarch|vinegar|white vinegar|baking powder|baking soda)$/i;

// Conservative USD per kilogram replacement value at typical supermarkets
function getUsdPerKgForIngredient(canonicalLower: string): number {
  if (
    /\b(salmon|shrimp|prawn|prawns|cod|halibut|tuna|trout|scallop|crab|lobster|fish|seafood)\b/i.test(
      canonicalLower,
    )
  ) {
    return 18.0;
  }
  if (/\b(steak|beef|lamb|veal|bacon|prosciutto|pancetta)\b/i.test(canonicalLower)) {
    return 14.0;
  }
  if (/\b(chicken|turkey|pork|sausage|sausages|ham|duck|poultry)\b/i.test(canonicalLower)) {
    return 10.5;
  }
  if (
    /\b(cilantro|basil|parsley|mint|dill|rosemary|thyme|chives|arugula|spinach|mixed greens)\b/i.test(
      canonicalLower,
    )
  ) {
    return 11.0;
  }
  if (
    /\b(parmesan|pecorino|cheddar|mozzarella|feta|goat cheese|ricotta|cheese|butter|heavy cream)\b/i.test(
      canonicalLower,
    )
  ) {
    return 11.5;
  }
  if (
    /\b(avocado|mushroom|mushrooms|asparagus|berries|bell pepper|peppers|cherry tomato|broccoli|tofu|tempeh)\b/i.test(
      canonicalLower,
    )
  ) {
    return 6.5;
  }
  if (
    /\b(egg|eggs)\b/i.test(canonicalLower) &&
    !canonicalLower.includes("eggplant") &&
    !canonicalLower.includes("noodle")
  ) {
    return 6.8; // ~50g egg -> ~$0.34/egg
  }
  if (
    /\b(milk|yogurt|greek yogurt|sour cream|tortilla|tortillas|bread|sourdough)\b/i.test(
      canonicalLower,
    )
  ) {
    return 4.5;
  }
  if (
    /\b(rice|pasta|spaghetti|noodles|quinoa|oats|buckwheat|beans|chickpeas|lentils|potato|potatoes|sweet potato|carrot|carrots|cabbage|onion|onions|garlic|tomato|zucchini|cucumber)\b/i.test(
      canonicalLower,
    )
  ) {
    return 3.4;
  }
  return 5.0;
}

/**
 * Converts a culinary amount string ("250g", "2 pcs", "3 cloves", "1 cup") into conservative grams.
 */
export function estimateIngredientGrams(name: string, amountStr?: string): number {
  const canonical = (resolveEnglishCanonicalIngredient(name || "") || name || "")
    .toLowerCase()
    .trim();
  const raw = (amountStr || "").toLowerCase().trim();

  if (raw) {
    const unitMatch = raw.match(/^([0-9]+(?:\.[0-9]+)?)\s*([a-zA-Zа-яА-ЯёЁ.]+)?/);
    const val = unitMatch ? parseFloat(unitMatch[1] || "0") : NaN;
    const unit = (unitMatch?.[2] || "").toLowerCase().replace(/\.$/, "");

    if (!Number.isNaN(val) && val > 0) {
      if (unit === "kg" || unit === "кг") return Math.round(val * 1000);
      if (unit === "g" || unit === "gram" || unit === "grams" || unit === "г" || unit === "гр") {
        return Math.round(val);
      }
      if (unit === "lb" || unit === "lbs") return Math.round(val * 453.6);
      if (unit === "oz") return Math.round(val * 28.35);
      if (unit === "l" || unit === "л") return Math.round(val * 1000);
      if (unit === "ml" || unit === "мл") return Math.round(val);
      if (
        unit === "tbsp" ||
        unit === "tablespoon" ||
        unit === "tablespoons" ||
        /\bст\.?\s*л/i.test(raw)
      ) {
        return Math.round(val * 15);
      }
      if (
        unit === "tsp" ||
        unit === "teaspoon" ||
        unit === "teaspoons" ||
        /\bч\.?\s*л/i.test(raw)
      ) {
        return Math.round(val * 5);
      }
      if (unit === "cup" || unit === "cups") return Math.round(val * 160);
      if (unit === "clove" || unit === "cloves" || canonical.includes("garlic")) {
        return Math.round(val * 5);
      }
      if (unit === "can" || unit === "cans" || unit === "tin" || unit === "tins") {
        return Math.round(val * 400);
      }
      if (unit === "slice" || unit === "slices") return Math.round(val * 30);
      if (unit === "bunch" || unit === "bunches") return Math.round(val * 60);

      // Discrete count ("4 eggs", "2 pcs", "2 chicken breasts")
      if (/\beggs?\b/.test(canonical) && !canonical.includes("eggplant")) {
        return Math.round(val * 50);
      }
      if (/\b(chicken|salmon|steak|pork|tofu)\b/.test(canonical)) {
        return Math.round(val * 160);
      }
      return Math.round(val * 120);
    }
  }

  // Fallback household portion defaults when unmeasured ("to taste" -> tiny garnish)
  if (/to taste|pinch|splash|optional|по вкусу|nach geschmack/i.test(raw)) {
    return 0;
  }
  if (/\b(garlic|ginger|chili)\b/.test(canonical)) return 15;
  if (/\b(cilantro|basil|parsley|dill|mint|chives)\b/.test(canonical)) return 30;
  if (/\b(chicken|beef|pork|salmon|fish|shrimp|tofu)\b/.test(canonical)) return 220;
  if (/\beggs?\b/.test(canonical) && !canonical.includes("eggplant")) return 100;
  return 120;
}

/**
 * Estimates rescued weight and USD value for a completed (or previewed) cook session.
 */
export function estimateCookRescueValue(
  recipeIngredients: Array<Pick<VerifiedIngredient, "name" | "amount"> & { status?: string }>,
  depletions: Record<string, string>,
  activePantry: PantryItem[] = [],
  nowMs: number = Date.now(),
): CookRescueEstimate {
  let totalGrams = 0;
  let totalUsd = 0;
  let highUrgencyCount = 0;
  const rescuedItems: string[] = [];

  for (const ing of recipeIngredients) {
    if (!ing?.name) continue;
    if (ing.status === "ASSUMED_STAPLE" || ing.status === "MISSING") continue;

    const canonical = (resolveEnglishCanonicalIngredient(ing.name) || ing.name).trim();
    const canonicalLower = canonical.toLowerCase();
    if (EXCLUDED_STAPLE_RX.test(canonicalLower) || EXCLUDED_STAPLE_RX.test(ing.name.trim())) {
      continue;
    }

    const depStatus = depletions[ing.name] || "recipe";
    if (depStatus === "unsure") {
      // User explicitly marked "Didn't use"
      continue;
    }

    const pantryMatch = activePantry.find((p) => isIngredientMatch(p.name, ing.name));
    let grams = 0;

    if (depStatus === "all" && pantryMatch?.amount) {
      grams = estimateIngredientGrams(ing.name, pantryMatch.amount);
    } else if (depStatus === "half") {
      const baseGrams = pantryMatch?.amount
        ? estimateIngredientGrams(ing.name, pantryMatch.amount)
        : estimateIngredientGrams(ing.name, ing.amount);
      grams = Math.round(baseGrams * 0.5);
    } else if (typeof depStatus === "string" && depStatus.startsWith("used:")) {
      const customAmt = depStatus.replace(/^used:/, "").trim();
      grams = estimateIngredientGrams(ing.name, customAmt);
    } else {
      // "recipe" or "still_have" (cooked recipe portion, still have remainder)
      grams = estimateIngredientGrams(ing.name, ing.amount);
    }

    if (grams <= 0) continue;

    const usdPerKg = getUsdPerKgForIngredient(canonicalLower);
    const itemUsd = (grams / 1000) * usdPerKg;

    if (pantryMatch) {
      const assessment = assessItemPerishability(pantryMatch, nowMs);
      if (assessment.urgencyScore >= 0.75) {
        highUrgencyCount += 1;
      }
    }

    totalGrams += grams;
    totalUsd += itemUsd;
    rescuedItems.push(ing.name);
  }

  return {
    gramsRescued: Math.round(totalGrams),
    valueSavedUsd: Number(totalUsd.toFixed(2)),
    highUrgencyCount,
    rescuedItems,
  };
}

/**
 * Resolves display currency from user preference or active i18n language.
 */
export function resolveActiveCurrency(
  lang: AppLanguage = "en",
  preference: CurrencyPreference = "auto",
): ResolvedCurrencyCode {
  if (preference && preference !== "auto") {
    return preference;
  }
  if (lang === "de") return "EUR";
  if (lang === "ru") return "RUB";
  return "USD";
}

const CURRENCY_RATES_FROM_USD: Record<ResolvedCurrencyCode, number> = {
  USD: 1.0,
  EUR: 0.92,
  GBP: 0.79,
  RUB: 92.0,
};

/**
 * Formats a USD baseline value into the active regional currency ($12.40, €11,40, 1 140 ₽, £9.80).
 */
export function formatRescuedCurrency(
  valueUsd: number,
  lang: AppLanguage = "en",
  preference: CurrencyPreference = "auto",
): string {
  const code = resolveActiveCurrency(lang, preference);
  const converted = Math.max(0, valueUsd * CURRENCY_RATES_FROM_USD[code]);

  if (code === "RUB") {
    const rounded = Math.round(converted);
    return `${rounded.toLocaleString("ru-RU")} ₽`;
  }
  if (code === "EUR") {
    const formatted = converted.toFixed(2);
    return lang === "de" ? `${formatted.replace(".", ",")} €` : `€${formatted}`;
  }
  if (code === "GBP") {
    return `£${converted.toFixed(2)}`;
  }
  return `$${converted.toFixed(2)}`;
}

export function formatRescuedWeight(grams: number, lang: AppLanguage = "en"): string {
  if (grams >= 1000) {
    const kg = (Math.round(grams / 100) / 10).toFixed(1);
    if (lang === "ru") return `${kg.replace(".", ",")} кг`;
    if (lang === "de") return `${kg.replace(".", ",")} kg`;
    return `${kg} kg`;
  }
  if (lang === "ru") return `${Math.round(grams)} г`;
  return `${Math.round(grams)}g`;
}

let memoryLedger: WasteLedgerEntry[] = [];

export function getWasteLedgerEntries(): WasteLedgerEntry[] {
  if (typeof window === "undefined" || !window.localStorage) {
    return [...memoryLedger];
  }
  try {
    const raw = window.localStorage.getItem(WASTE_LEDGER_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function recordWasteLedgerCook(
  dishTitle: string,
  estimate: CookRescueEstimate,
  recordedAtIso: string = new Date().toISOString(),
): WasteLedgerEntry | null {
  if (estimate.gramsRescued <= 0 && estimate.valueSavedUsd <= 0) {
    return null;
  }

  const entry: WasteLedgerEntry = {
    id: `wl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    dishTitle,
    recordedAt: recordedAtIso,
    gramsRescued: estimate.gramsRescued,
    valueSavedUsd: estimate.valueSavedUsd,
    highUrgencyCount: estimate.highUrgencyCount,
    rescuedItems: estimate.rescuedItems.slice(0, 12),
  };

  const existing = getWasteLedgerEntries();
  // Cap at 200 entries to protect localStorage quota
  const updated = [entry, ...existing].slice(0, 200);
  memoryLedger = updated;

  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.setItem(WASTE_LEDGER_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // ignore quota errors
    }
  }

  return entry;
}

export function getWasteLedgerSummary(now: Date = new Date()): WasteLedgerSummary {
  const entries = getWasteLedgerEntries();
  const currentMonthPrefix = now.toISOString().slice(0, 7); // "YYYY-MM"

  let monthGramsRescued = 0;
  let monthValueSavedUsd = 0;
  let monthMealsCount = 0;
  let monthHighUrgencySaved = 0;
  let allTimeGramsRescued = 0;
  let allTimeValueSavedUsd = 0;

  for (const e of entries) {
    const g = Number(e.gramsRescued) || 0;
    const v = Number(e.valueSavedUsd) || 0;
    allTimeGramsRescued += g;
    allTimeValueSavedUsd += v;

    if (typeof e.recordedAt === "string" && e.recordedAt.startsWith(currentMonthPrefix)) {
      monthGramsRescued += g;
      monthValueSavedUsd += v;
      monthMealsCount += 1;
      monthHighUrgencySaved += Number(e.highUrgencyCount) || 0;
    }
  }

  return {
    monthGramsRescued: Math.round(monthGramsRescued),
    monthValueSavedUsd: Number(monthValueSavedUsd.toFixed(2)),
    monthMealsCount,
    monthHighUrgencySaved,
    allTimeGramsRescued: Math.round(allTimeGramsRescued),
    allTimeValueSavedUsd: Number(allTimeValueSavedUsd.toFixed(2)),
    entriesCount: entries.length,
  };
}

export function clearWasteLedger(): void {
  memoryLedger = [];
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.removeItem(WASTE_LEDGER_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}

export function resetWasteLedgerMemoryCache(): void {
  memoryLedger = [];
}

registerMemoryCacheReset(resetWasteLedgerMemoryCache);
