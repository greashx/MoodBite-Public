/**
 * Bidirectional culinary unit converter.
 * Extracts the leading measurement from a string (e.g. "200g", "2 tbsp", "120ml")
 * and returns a compact converted equivalent with the ingredient name preserved.
 */
function parseAmount(valStr: string): number | null {
  const clean = valStr.trim();
  if (!clean) return null;

  // Mixed fraction: "1 1/2" or "1-1/2"
  const mixedMatch = clean.match(/^(\d+)[-\s]+(\d+)\/(\d+)$/);
  if (mixedMatch && mixedMatch[1] && mixedMatch[2] && mixedMatch[3]) {
    const whole = parseFloat(mixedMatch[1]);
    const num = parseFloat(mixedMatch[2]);
    const den = parseFloat(mixedMatch[3]);
    if (den !== 0) return whole + num / den;
  }

  // Simple fraction: "1/4", "3/4"
  const fracMatch = clean.match(/^(\d+)\/(\d+)$/);
  if (fracMatch && fracMatch[1] && fracMatch[2]) {
    const num = parseFloat(fracMatch[1]);
    const den = parseFloat(fracMatch[2]);
    if (den !== 0) return num / den;
  }

  // Unicode fraction mapping
  const unicodeMap: Record<string, number> = {
    "½": 0.5,
    "¼": 0.25,
    "¾": 0.75,
    "⅓": 1 / 3,
    "⅔": 2 / 3,
    "⅛": 0.125,
    "⅜": 0.375,
    "⅝": 0.625,
    "⅞": 0.875,
  };
  for (const [char, val] of Object.entries(unicodeMap)) {
    if (clean.includes(char)) {
      const rest = clean.replace(char, "").trim();
      const whole = rest ? parseFloat(rest) : 0;
      return (isNaN(whole) ? 0 : whole) + val;
    }
  }

  // Range: "1-2" -> take initial number
  const rangeMatch = clean.match(/^(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)$/);
  if (rangeMatch && rangeMatch[1]) {
    const parsed = parseFloat(rangeMatch[1].replace(",", "."));
    return isNaN(parsed) ? null : parsed;
  }

  const parsed = parseFloat(clean.replace(",", "."));
  return isNaN(parsed) ? null : parsed;
}

export function convertUnit(raw: string): string {
  if (!raw) return raw;

  // Pattern: number (including fractions, mixed numbers, decimals) + trailing text
  const match = raw.match(
    /^((?:\d+[-\s]+\d+\/\d+|\d+\/\d+|[\d]+[.,]?\d*|[½¼¾⅓⅔⅛⅜⅝⅞]|\d+\s*[½¼¾⅓⅔⅛⅜⅝⅞]|\d+(?:[.,]\d+)?\s*-\s*\d+(?:[.,]\d+)?))\s*(.*)$/,
  );
  if (!match || !match[1]) return raw;

  const amount = parseAmount(match[1]);
  if (amount === null || isNaN(amount)) return raw;

  const rawTail = match[2] || "";
  // Because the regex greedily matches letters and spaces, we need to extract the actual unit from the start of rawTail.
  let unit = "";
  let trailingText = "";

  // Clean up the string for tokenization
  const tokens = rawTail.trim().split(/\s+/);

  if (tokens.length > 0 && tokens[0]) {
    const firstToken = (tokens[0] || "").toLowerCase();
    const secondToken = tokens[1]?.toLowerCase() || "";

    // Handle compound units like "fl oz" or "fluid ounces"
    if (
      (firstToken === "fl" && secondToken === "oz") ||
      (firstToken === "fluid" && (secondToken === "ounces" || secondToken === "ounce"))
    ) {
      unit = `${firstToken} ${secondToken}`;
      trailingText = tokens.slice(2).join(" ");
    } else if (
      // Known single-word units
      [
        "g",
        "grams",
        "gram",
        "kg",
        "kilograms",
        "kilogram",
        "ml",
        "milliliters",
        "milliliter",
        "l",
        "liter",
        "liters",
        "litre",
        "litres",
        "oz",
        "ounces",
        "ounce",
        "cup",
        "cups",
        "tbsp",
        "tablespoon",
        "tablespoons",
        "tsp",
        "teaspoon",
        "teaspoons",
        "lb",
        "lbs",
        "pound",
        "pounds",
        "clove",
        "cloves",
        "pinch",
        "pinches",
        "slice",
        "slices",
      ].includes(firstToken)
    ) {
      unit = firstToken;
      trailingText = tokens.slice(1).join(" ");
    } else {
      // Not a recognized unit, maybe it's just "2 potatoes"
      return raw;
    }
  } else {
    // No letters, just a number (e.g. "2")
    return raw;
  }

  // Preserve leading spaces if they existed before trailing text
  const originalTrailing = raw
    .substring(match[1].length)
    .replace(new RegExp(`^\\s*${unit}\\s*`, "i"), "");
  const ingredientSpace = originalTrailing ? " " : "";
  const ingredientName = originalTrailing.trim();

  let convertedStr = "";

  // ── Grams → Volume / Ounces ──
  if (unit === "g" || unit === "grams" || unit === "gram") {
    const ingrLower = ingredientName.toLowerCase();

    // Categorize ingredient by keywords
    const isSpices = /(salt|pepper|spice|powder|sugar|yeast|cinnamon|paprika|cumin)/.test(
      ingrLower,
    );
    const isSauceFat = /(pesto|butter|mayo|yogurt|paste|oil|peanut butter|sauce|honey|syrup)/.test(
      ingrLower,
    );
    const isVeggieSolid = /(tomato|onion|garlic|cheese|breadcrumb|nut|seed|chocolate|chip)/.test(
      ingrLower,
    );
    const isProtein = /(meat|chicken|beef|pork|bacon|tofu|fish|salmon|steak|slice)/.test(ingrLower);

    if (isSpices || isSauceFat || amount <= 15) {
      // Small amounts or dense items -> Spoons
      if (amount <= 5) {
        const tsp = amount / 5;
        convertedStr = tsp < 1 ? `~pinch` : `~${Math.round(tsp * 2) / 2} tsp`;
      } else if (amount <= 60) {
        const tbsp = amount / 15;
        // e.g. ~3.5 tbsp
        convertedStr = `~${Math.round(tbsp * 2) / 2} tbsp`;
      } else {
        // Larger sauces/fats -> Cups
        const cups = amount / 240;
        if (cups >= 0.2) {
          convertedStr = formatFraction(cups) + " cup" + (cups > 1 ? "s" : "");
        } else {
          convertedStr = `~${Math.round(amount / 15)} tbsp`;
        }
      }
    } else if (isVeggieSolid) {
      // Chopped items -> Cups or Spoons
      if (amount <= 30) {
        convertedStr = `~${Math.round(amount / 15)} tbsp chopped`;
      } else {
        const cups = amount / 150; // Veggies are less dense, ~150g per cup
        convertedStr = formatFraction(cups) + " cup";
      }
    } else if (isProtein && amount > 60) {
      // Proteins -> Visual Counts or Ounces as fallback
      if (amount <= 100) convertedStr = `~2 thick slices`;
      else if (amount <= 150) convertedStr = `~1 palm-sized piece`;
      else convertedStr = `~${Math.round((amount / 28.3495) * 10) / 10} oz`;
    } else {
      // Default / Ounces for large unknown items
      const oz = amount / 28.3495;
      convertedStr = `~${Math.round(oz * 10) / 10} oz`;
    }
  }

  // ── Kilograms → Pounds ──
  else if (unit === "kg" || unit === "kilograms" || unit === "kilogram") {
    const lbs = amount * 2.20462;
    convertedStr = `~${Math.round(lbs * 10) / 10} lbs`;
  }

  // ── Milliliters → Cups / Fl oz / Spoons ──
  else if (unit === "ml" || unit === "milliliters" || unit === "milliliter") {
    if (amount >= 230) {
      const cups = amount / 240;
      convertedStr = formatFraction(cups) + " cup" + (cups >= 1.5 ? "s" : "");
    } else if (amount >= 60) {
      const floz = amount / 29.5735;
      convertedStr = `~${Math.round(floz * 10) / 10} fl oz`;
    } else if (amount >= 15) {
      const tbsp = Math.round(amount / 15);
      convertedStr = `~${tbsp} tbsp`;
    } else {
      const tsp = Math.round(amount / 5);
      convertedStr = tsp > 0 ? `~${tsp} tsp` : `~dash`;
    }
  }

  // ── Liters → Quarts ──
  else if (
    unit === "l" ||
    unit === "liter" ||
    unit === "liters" ||
    unit === "litre" ||
    unit === "litres"
  ) {
    if (amount <= 0.25) convertedStr = `~1 cup`;
    else {
      const qt = amount * 1.05669;
      convertedStr = `~${Math.round(qt * 10) / 10} qt`;
    }
  }

  // ── Ounces → Grams ──
  else if (unit === "oz" || unit === "ounces" || unit === "ounce") {
    const g = amount * 28.3495;
    convertedStr = `~${Math.round(g)}g`;
  }

  // ── Fluid ounces → ml ──
  else if (unit === "fl oz" || unit === "fluid ounces" || unit === "fluid ounce") {
    const ml = amount * 29.5735;
    convertedStr = `~${Math.round(ml)}ml`;
  }

  // ── Cups → ml ──
  else if (unit === "cup" || unit === "cups") {
    const ml = amount * 240;
    convertedStr = `~${Math.round(ml)}ml`;
  }

  // ── Tablespoons → grams ──
  else if (unit === "tbsp" || unit === "tablespoon" || unit === "tablespoons") {
    const g = amount * 15;
    convertedStr = g < 1 ? `~1g` : `~${Math.round(g)}g`;
  }

  // ── Teaspoons → grams ──
  else if (unit === "tsp" || unit === "teaspoon" || unit === "teaspoons") {
    const g = amount * 5;
    convertedStr = g < 0.75 ? `~pinch` : `~${Math.round(g)}g`;
  }

  // ── Cloves → minced volume ──
  else if (unit === "clove" || unit === "cloves") {
    const hasMinced = /\bminced\b/i.test(ingredientName);
    const suffix = hasMinced ? "" : " minced";
    convertedStr =
      amount <= 1 ? `~1 tsp${suffix}` : `~${Math.round(amount * 10) / 10} tsp${suffix}`;
  }

  // ── Pinch → grams ──
  else if (unit === "pinch" || unit === "pinches") {
    convertedStr = `~0.5g`;
  }

  // ── Slices → grams ──
  else if (unit === "slice" || unit === "slices") {
    const g = amount * 25;
    convertedStr = `~${Math.round(g)}g`;
  }

  // ── Pounds → kg ──
  else if (unit === "lb" || unit === "lbs" || unit === "pound" || unit === "pounds") {
    const kg = amount * 0.453592;
    convertedStr = `~${Math.round(kg * 100) / 100}kg`;
  }

  if (convertedStr) {
    return `${convertedStr}${ingredientSpace}${ingredientName}`;
  }

  return raw;
}

/**
 * Formats a decimal cup value into a nice fraction string (e.g. "~1/3")
 */
function formatFraction(val: number): string {
  const rounded = Math.round(val * 12) / 12; // Nearest 1/12th (allows 1/4, 1/3, 1/2)
  if (rounded <= 0) return "~0";
  if (rounded >= 0.9 && rounded <= 1.1) return "~1";

  if (Math.abs(rounded - 0.25) < 0.05) return "~1/4";
  if (Math.abs(rounded - 0.33) < 0.05) return "~1/3";
  if (Math.abs(rounded - 0.5) < 0.05) return "~1/2";
  if (Math.abs(rounded - 0.66) < 0.05) return "~2/3";
  if (Math.abs(rounded - 0.75) < 0.05) return "~3/4";

  return `~${Math.round(val * 10) / 10}`;
}
