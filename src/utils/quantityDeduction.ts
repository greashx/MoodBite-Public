/**
 * Culinary Quantity Deduction Engine
 *
 * Accurately calculates remaining pantry quantities after cooking a recipe.
 * Supports metric (g, kg, ml, l), counts (pcs, cloves, slices, eggs),
 * volume (tbsp, tsp, cup, cups), and imperial units (oz, lb).
 * Provides graceful fallbacks for unmeasured or vague quantities.
 */

import type { PantryItem } from "@/lib/moodbite/types";
import { cleanName, isIngredientMatch } from "@/lib/moodbite/ingredientMatcher";

export interface ParsedQuantity {
  value: number;
  unit: string;
  normalizedValue: number; // in base units: g for weight, ml for volume, count for pcs
  dimension: "weight" | "volume" | "count";
  rawTail: string;
}

const UNIT_CONVERSIONS: Record<
  string,
  { factor: number; dimension: "weight" | "volume" | "count" }
> = {
  // Weight -> base: grams (g)
  g: { factor: 1, dimension: "weight" },
  gram: { factor: 1, dimension: "weight" },
  grams: { factor: 1, dimension: "weight" },
  kg: { factor: 1000, dimension: "weight" },
  kilogram: { factor: 1000, dimension: "weight" },
  kilograms: { factor: 1000, dimension: "weight" },
  oz: { factor: 28.3495, dimension: "weight" },
  ounce: { factor: 28.3495, dimension: "weight" },
  ounces: { factor: 28.3495, dimension: "weight" },
  lb: { factor: 453.592, dimension: "weight" },
  lbs: { factor: 453.592, dimension: "weight" },
  pound: { factor: 453.592, dimension: "weight" },
  pounds: { factor: 453.592, dimension: "weight" },

  // Volume -> base: milliliters (ml)
  ml: { factor: 1, dimension: "volume" },
  milliliter: { factor: 1, dimension: "volume" },
  milliliters: { factor: 1, dimension: "volume" },
  l: { factor: 1000, dimension: "volume" },
  liter: { factor: 1000, dimension: "volume" },
  liters: { factor: 1000, dimension: "volume" },
  litre: { factor: 1000, dimension: "volume" },
  litres: { factor: 1000, dimension: "volume" },
  tsp: { factor: 4.92892, dimension: "volume" },
  teaspoon: { factor: 4.92892, dimension: "volume" },
  teaspoons: { factor: 4.92892, dimension: "volume" },
  tbsp: { factor: 14.7868, dimension: "volume" },
  tablespoon: { factor: 14.7868, dimension: "volume" },
  tablespoons: { factor: 14.7868, dimension: "volume" },
  cup: { factor: 236.588, dimension: "volume" },
  cups: { factor: 236.588, dimension: "volume" },
  "fl oz": { factor: 29.5735, dimension: "volume" },

  // Count -> base: count (1)
  pc: { factor: 1, dimension: "count" },
  pcs: { factor: 1, dimension: "count" },
  piece: { factor: 1, dimension: "count" },
  pieces: { factor: 1, dimension: "count" },
  clove: { factor: 1, dimension: "count" },
  cloves: { factor: 1, dimension: "count" },
  slice: { factor: 1, dimension: "count" },
  slices: { factor: 1, dimension: "count" },
  egg: { factor: 1, dimension: "count" },
  eggs: { factor: 1, dimension: "count" },
  item: { factor: 1, dimension: "count" },
  items: { factor: 1, dimension: "count" },
  head: { factor: 1, dimension: "count" },
  heads: { factor: 1, dimension: "count" },
  can: { factor: 1, dimension: "count" },
  cans: { factor: 1, dimension: "count" },
  stalk: { factor: 1, dimension: "count" },
  stalks: { factor: 1, dimension: "count" },
  bunch: { factor: 1, dimension: "count" },
  bunches: { factor: 1, dimension: "count" },
};

/**
 * Parses a quantity string (e.g. "500g", "2 tbsp", "1.5 kg", "3 cloves", "1/2 cup")
 */
export function parseQuantity(raw?: string): ParsedQuantity | null {
  if (!raw || typeof raw !== "string") return null;

  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Handle common unicode fractions: ½, ¼, ¾, ⅓, ⅔
  const sanitized = trimmed
    .replace(/½/g, " 1/2")
    .replace(/¼/g, " 1/4")
    .replace(/¾/g, " 3/4")
    .replace(/⅓/g, " 1/3")
    .replace(/⅔/g, " 2/3")
    .trim();

  // Handle mixed fractions like "1 1/2" or simple fraction "1/2"
  const fractionMatch = sanitized.match(/^(\d+)?\s*(\d+)\/(\d+)\s*(.*)$/);
  let value: number;
  let rawTail = "";

  if (fractionMatch) {
    const whole = fractionMatch[1] ? parseFloat(fractionMatch[1]) : 0;
    const num = parseFloat(fractionMatch[2]!);
    const den = parseFloat(fractionMatch[3]!);
    value = whole + (den !== 0 ? num / den : 0);
    rawTail = fractionMatch[4] || "";
  } else {
    // Normal numeric match
    const numMatch = sanitized.match(/^([\d]+[.,]?\d*)\s*(.*)$/);
    if (!numMatch) return null;

    const valStr = (numMatch[1] || "").replace(",", ".");
    value = parseFloat(valStr);
    if (isNaN(value)) return null;
    rawTail = numMatch[2] || "";
  }

  // Extract unit from rawTail
  const tokens = rawTail.trim().split(/\s+/);
  let matchedUnit = "";
  let remainingTail = rawTail;

  if (tokens.length > 0 && tokens[0]) {
    const first = tokens[0].toLowerCase();
    const second = tokens[1]?.toLowerCase() || "";

    if (first === "fl" && second === "oz") {
      matchedUnit = "fl oz";
      remainingTail = tokens.slice(2).join(" ");
    } else if (UNIT_CONVERSIONS[first]) {
      matchedUnit = first;
      remainingTail = tokens.slice(1).join(" ");
    }
  }

  // If no unit matched, but we have a bare number, default to "count"
  if (!matchedUnit) {
    return {
      value,
      unit: "pcs",
      normalizedValue: value,
      dimension: "count",
      rawTail: rawTail.trim(),
    };
  }

  const conv = UNIT_CONVERSIONS[matchedUnit];
  if (!conv) return null;

  return {
    value,
    unit: matchedUnit,
    normalizedValue: value * conv.factor,
    dimension: conv.dimension,
    rawTail: remainingTail.trim(),
  };
}

/**
 * Formats a normalized number back into a clean readable string
 */
function formatRemaining(
  value: number,
  originalUnit: string,
  dimension: "weight" | "volume" | "count",
): string {
  const rounded = Math.round(value * 10) / 10;
  if (rounded <= 0) return "0";

  // If original was kg/g or l/ml, select cleanest representation
  if (dimension === "weight") {
    if (rounded >= 1000) {
      const kgVal = Math.round((rounded / 1000) * 100) / 100;
      return `${kgVal} kg`;
    }
    return `${Math.max(1, Math.round(rounded))}g`;
  }

  if (dimension === "volume") {
    if (rounded >= 1000) {
      const lVal = Math.round((rounded / 1000) * 100) / 100;
      return `${lVal} L`;
    }
    if (["tbsp", "tablespoon", "tablespoons"].includes(originalUnit)) {
      const tbspVal = Math.round((rounded / 14.7868) * 2) / 2;
      if (tbspVal > 0) {
        return `${tbspVal} tbsp`;
      }
      return `${Math.max(1, Math.round(rounded))}ml`;
    }
    if (["cup", "cups"].includes(originalUnit)) {
      const cupVal = Math.round((rounded / 236.588) * 4) / 4;
      if (cupVal > 0) {
        return `${cupVal} cup${cupVal > 1 ? "s" : ""}`;
      }
      return `${Math.max(1, Math.round(rounded))}ml`;
    }
    return `${Math.max(1, Math.round(rounded))}ml`;
  }

  // Count
  const countVal = Math.round(rounded * 10) / 10;
  return `${countVal} ${originalUnit}`;
}

export interface QuantitySubtractionResult {
  remainingAmountStr: string;
  isDepleted: boolean;
  parsed: boolean;
  dimensionMismatch?: boolean | undefined;
  usedAmountStr?: string | undefined;
}

/**
 * Subtracts recipe ingredient quantity from pantry quantity.
 * e.g. "500g" - "200g" = "300g"
 * e.g. "1 kg" - "300g" = "700g"
 * e.g. "4 pcs" - "2 pcs" = "2 pcs"
 */
export function subtractQuantities(
  pantryAmountStr?: string,
  recipeAmountStr?: string,
): QuantitySubtractionResult {
  const parsedPantry = parseQuantity(pantryAmountStr);
  const parsedRecipe = parseQuantity(recipeAmountStr);

  if (!parsedPantry || !parsedRecipe) {
    return {
      remainingAmountStr: pantryAmountStr || "",
      isDepleted: false,
      parsed: false,
      ...(recipeAmountStr ? { usedAmountStr: recipeAmountStr } : {}),
    };
  }

  // If dimensions match (e.g. weight - weight or volume - volume)
  if (parsedPantry.dimension === parsedRecipe.dimension) {
    const diff = parsedPantry.normalizedValue - parsedRecipe.normalizedValue;
    if (diff <= 0.05) {
      return {
        remainingAmountStr: "0",
        isDepleted: true,
        parsed: true,
        ...(recipeAmountStr ? { usedAmountStr: recipeAmountStr } : {}),
      };
    }

    const formatted = formatRemaining(diff, parsedPantry.unit, parsedPantry.dimension);
    return {
      remainingAmountStr: formatted,
      isDepleted: false,
      parsed: true,
      ...(recipeAmountStr ? { usedAmountStr: recipeAmountStr } : {}),
    };
  }

  // Mismatched dimensions (e.g. "1 bunch" vs "50g") -> cannot mathematically deduct with 100% confidence
  return {
    remainingAmountStr: pantryAmountStr || "",
    isDepleted: false,
    parsed: false,
    dimensionMismatch: true,
    ...(recipeAmountStr ? { usedAmountStr: recipeAmountStr } : {}),
  };
}

/**
 * Resolves a realistic recipe portion from a template / standard portion,
 * capping it at the user's available pantry stock if the stock is smaller,
 * but NEVER inflating it to the user's full package stock.
 *
 * e.g. template: "300g", pantry: "900g" -> "300g" (does not use all 900g!)
 * e.g. template: "300g", pantry: "180g" -> "180g" (caps at available 180g)
 * e.g. template: "2 pcs", pantry: "1 pc" -> "1 pc"
 */
export function resolveRecipePortion(
  standardRecipeAmount: string = "250g",
  pantryStockAmount?: string,
): string {
  if (!pantryStockAmount || !pantryStockAmount.trim()) {
    return standardRecipeAmount;
  }

  const parsedTemplate = parseQuantity(standardRecipeAmount);
  const parsedPantry = parseQuantity(pantryStockAmount);

  if (!parsedTemplate || !parsedPantry) {
    return standardRecipeAmount;
  }

  // If dimensions match (weight vs weight, volume vs volume, count vs count)
  if (parsedTemplate.dimension === parsedPantry.dimension) {
    if (parsedPantry.normalizedValue < parsedTemplate.normalizedValue) {
      // Pantry has less than the recipe ideally needs: use whatever is left in pantry
      return formatRemaining(
        parsedPantry.normalizedValue,
        parsedPantry.unit,
        parsedPantry.dimension,
      );
    }
    // Pantry has equal or plenty: use ONLY what the recipe needs
    return formatRemaining(
      parsedTemplate.normalizedValue,
      parsedTemplate.unit,
      parsedTemplate.dimension,
    );
  }

  return standardRecipeAmount;
}

/**
 * Calculates updated pantry list after applying recipe depletions.
 * Handles:
 * - 'all': item is completely removed
 * - 'half': numerical amount halved (e.g. 500g -> 250g) or set to "half remaining"
 * - 'still_have': recipe amount subtracted from pantry amount
 * - custom string: user explicitly specified new remaining amount (e.g. "150g") or custom used amount (e.g. "used:300g")
 */
export function calculateUpdatedPantry(
  currentPantry: PantryItem[],
  recipeIngredients: Array<{ name: string; amount?: string }>,
  depletions: Record<string, "recipe" | "all" | "half" | "still_have" | "unsure" | string> = {},
): PantryItem[] {
  if (!currentPantry || currentPantry.length === 0) return [];

  const updated: PantryItem[] = [];

  for (const item of currentPantry) {
    // Find matching recipe ingredient
    const recipeMatch = recipeIngredients.find((r) => isIngredientMatch(item.name, r.name));

    // Also check if user specified a depletion status for this item
    const depletionKey = Object.keys(depletions).find((k) => isIngredientMatch(item.name, k));
    const userStatus = depletionKey ? depletions[depletionKey] : undefined;

    // Case 1: Item was not used in the recipe and has no user depletion -> keep untouched
    if (!recipeMatch && !userStatus) {
      updated.push({ ...item });
      continue;
    }

    // Case 2: User explicitly marked 'all' -> fully depleted, do not include
    if (userStatus === "all") {
      continue;
    }

    // Case 3: User selected 'half'
    if (userStatus === "half") {
      const parsed = parseQuantity(item.amount);
      if (parsed && parsed.normalizedValue > 0) {
        const halfVal = parsed.normalizedValue / 2;
        const newAmt = formatRemaining(halfVal, parsed.unit, parsed.dimension);
        updated.push({ ...item, amount: newAmt });
      } else {
        updated.push({ ...item, amount: "50%" });
      }
      continue;
    }

    // Case 4: User provided a custom quantity string (e.g. "150g", "2 slices", or "used:300g")
    if (
      userStatus &&
      userStatus !== "recipe" &&
      userStatus !== "still_have" &&
      userStatus !== "unsure"
    ) {
      // 4A. If user specified custom used amount (e.g. "used:300g")
      if (typeof userStatus === "string" && userStatus.startsWith("used:")) {
        const usedStr = userStatus.replace(/^used:/, "").trim();
        const sub = subtractQuantities(item.amount, usedStr);
        if (sub.isDepleted) {
          continue; // completely exhausted
        }
        updated.push({ ...item, amount: sub.remainingAmountStr });
        continue;
      }

      // 4B. User specified custom remaining stock (e.g. "600g" or "0")
      const trimmed = userStatus.trim();
      if (
        trimmed === "0" ||
        trimmed.toLowerCase() === "none" ||
        trimmed.toLowerCase() === "empty"
      ) {
        continue; // user typed 0
      }
      updated.push({ ...item, amount: trimmed });
      continue;
    }

    // Case 5: 'recipe', 'still_have', or default recipe usage -> subtract recipe amount
    const subResult = subtractQuantities(item.amount, recipeMatch?.amount);

    if (subResult.parsed) {
      if (subResult.isDepleted) {
        // Amount reduced to 0 -> fully exhausted
        continue;
      }
      // Amount reduced to remainder
      updated.push({ ...item, amount: subResult.remainingAmountStr });
    } else {
      // Unmeasured or dimension mismatch:
      // Always retain on explicit dimension mismatch (e.g. "1 bunch" vs "2 tbsp")
      // or when user explicitly confirmed retention ("recipe", "still_have", "unsure").
      if (
        subResult.dimensionMismatch ||
        userStatus === "recipe" ||
        userStatus === "still_have" ||
        userStatus === "unsure"
      ) {
        updated.push({ ...item });
      }
    }
  }

  return updated;
}
