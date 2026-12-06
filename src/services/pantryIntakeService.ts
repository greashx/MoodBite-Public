/**
 * Pantry Intake Service
 * Manages zero-friction ingredient input via:
 * 1. Native & Web Speech Recognition conversational voice dump parsing
 * 2. AI-assisted and offline deterministic ingredient entity extraction
 */
import type { DetectedIngredient } from "@/lib/moodbite/validationSchemas";
import type { PantryItem } from "@/lib/moodbite/types";
import { fetchProtectedApi, resolveApiUrl } from "@/lib/apiConfig";
import { BYOK_CLIENT_TIMEOUT_MS, isByokActive } from "@/lib/moodbite/byokConfig";
import { getActiveLanguage } from "@/lib/i18n";
import { classifyIngredient } from "@/lib/moodbite/ingredientNormalizer";
import { isIngredientMatch } from "@/lib/moodbite/ingredientMatcher";

export type { DetectedIngredient };

export interface IntakeItemReview extends DetectedIngredient {
  isSelected: boolean;
}

const CONVERSATIONAL_PREFIXES = [
  /^i('ve| have) got/i,
  /^i have/i,
  /^we('ve| have) got/i,
  /^we have/i,
  /^there is/i,
  /^there are/i,
  /^there's/i,
  /^in (my|the) fridge (there is|there are|there's|we have|i have)?/i,
  /^on (the|my) counter/i,
  /^i bought/i,
  /^looking at/i,
  /^у меня (есть|в холодильнике)?/i,
  /^в холодильнике (есть|лежит|лежат)?/i,
  /^я купил(а)?/i,
  /^мы купили/i,
  /^ich habe/i,
  /^wir haben/i,
  /^im kühlschrank (ist|sind|habe ich|haben wir)?/i,
  /^es gibt/i,
];

const QUANTITY_FILLERS = [
  /^(a little bit of|a bit of|a lot of|a few|some|немного|чуть-чуть|несколько|etwas|ein bisschen|einige|ein paar)(\s+|$)/i,
  /^(leftover|fresh|frozen|dry|raw|cooked|свеж(ий|ая|ие|ее)|замороженн(ый|ая|ые)|остатки|frisch(e|er|es|en)?|tiefgekühlt(e|er|es|en)?|gekocht(e|er|es|en)?)(\s+|$)/i,
];

/**
 * Maps any classified ingredient to one of the 4 core kitchen categories:
 * - Proteins
 * - Veggies & Greens
 * - Carbs & Grains
 * - Dairy & Pantry
 */
export function inferPantryCoreCategory(name: string, rawCategory?: string): string {
  const lower = name.toLowerCase().trim();
  const lowerCat = (rawCategory || "").toLowerCase().trim();

  // Distinct produce and grain collision guards (prevents false positive egg/butter routing)
  if (
    lower.includes("eggplant") ||
    lower.includes("egg plant") ||
    lower.includes("aubergine") ||
    lower.includes("butter lettuce") ||
    lower.includes("butterhead") ||
    lower.includes("butternut") ||
    lower.includes("cauliflower rice") ||
    lower.includes("broccoli rice")
  ) {
    return "Veggies & Greens";
  }

  if (
    lower.includes("egg noodle") ||
    lower.includes("egg roll") ||
    lower.includes("egg wrapper") ||
    lower.includes("rice noodle") ||
    lower.includes("rice paper")
  ) {
    return "Carbs & Grains";
  }

  if (lower.includes("butter bean")) {
    return "Proteins";
  }

  // 1. Eggs -> Proteins (regardless of dairy sub-lexicon)
  if (/\beggs?\b/i.test(lower) || /\begg (white|yolk)s?\b/i.test(lower)) {
    return "Proteins";
  }

  // 2. Proteins (Poultry, Meat, Seafood, Plant Proteins, Beans)
  if (
    lowerCat === "poultry" ||
    lowerCat === "meat" ||
    lowerCat === "seafood" ||
    lowerCat === "plant_protein" ||
    lowerCat === "legume" ||
    lowerCat === "protein" ||
    /\b(chicken|poultry|beef|steak|pork|bacon|pancetta|prosciutto|ham|sausage|sausages|lamb|veal|turkey|duck|salmon|tuna|cod|halibut|trout|tilapia|sea bass|snapper|haddock|sardine|anchovy|mackerel|shrimp|prawn|crab|lobster|tofu|tempeh|seitan|edamame|beans|black beans|kidney beans|chickpeas|garbanzo|lentil|lentils)\b/i.test(
      lower,
    )
  ) {
    return "Proteins";
  }

  // 3. Veggies & Greens
  if (
    lowerCat === "produce" ||
    lowerCat === "vegetable" ||
    lowerCat === "veggies" ||
    lowerCat === "herb" ||
    /\b(onion|onions|garlic|shallot|leek|chive|tomato|tomatoes|cherry tomato|bell pepper|peppers|jalapeno|chili|broccoli|cauliflower|cabbage|spinach|kale|lettuce|arugula|zucchini|cucumber|carrot|carrots|celery|mushroom|mushrooms|asparagus|green beans|corn|eggplant|aubergine|squash|pumpkin|beet|radish|ginger|basil|cilantro|parsley|rosemary|thyme|dill|mint|oregano|avocado|peas)\b/i.test(
      lower,
    )
  ) {
    return "Veggies & Greens";
  }

  // 4. Carbs & Grains
  if (
    lowerCat === "grain" ||
    lowerCat === "pasta" ||
    lowerCat === "carbs" ||
    /\b(rice|pasta|noodle|noodles|spaghetti|penne|macaroni|fusilli|ramen|udon|vermicelli|buckwheat|kasha|grechka|soba|bread|toast|sourdough|tortilla|tortillas|wrap|wraps|oat|oats|oatmeal|potato|potatoes|sweet potato|sweet potatoes|quinoa|couscous|barley|flour|cornmeal|polenta|bagel|croissant|bun|crackers)\b/i.test(
      lower,
    )
  ) {
    return "Carbs & Grains";
  }

  // 5. Default: Dairy & Pantry
  return "Dairy & Pantry";
}

/**
 * Infers a realistic household culinary default quantity when an ingredient is spoken or typed
 * without an explicit measurement.
 */
export function inferSmartDefaultPortion(name: string, category?: string): string {
  const lower = (name || "").toLowerCase().trim();
  const resolvedCat = category || inferPantryCoreCategory(name);

  if (/\beggs?\b/i.test(lower) && !lower.includes("eggplant") && !lower.includes("noodle")) {
    return "4 pcs";
  }
  if (/\bgarlic\b/i.test(lower) && !lower.includes("powder")) {
    return "4 cloves";
  }
  if (
    /\b(onion|shallot|lemon|lime|avocado|bell pepper|zucchini|cucumber|eggplant|aubergine)s?\b/i.test(
      lower,
    ) &&
    !lower.includes("powder")
  ) {
    return "2 pcs";
  }
  if (
    /\b(basil|cilantro|parsley|mint|dill|rosemary|thyme|chives|scallions|green onions)\b/i.test(
      lower,
    )
  ) {
    return "1 bunch";
  }
  if (/\b(spinach|kale|arugula|lettuce|salad greens)\b/i.test(lower)) {
    return "100g";
  }
  if (
    /\b(canned|black beans|kidney beans|chickpeas|garbanzo|coconut milk|diced tomatoes|crushed tomatoes)\b/i.test(
      lower,
    )
  ) {
    return "400g";
  }
  if (/\b(bread|sourdough|toast)\b/i.test(lower)) {
    return "4 slices";
  }
  if (/\b(tortillas?|wraps?|pitas?|buns?|bagels?)\b/i.test(lower)) {
    return "4 pcs";
  }
  if (/\b(milk|heavy cream|cream|buttermilk|broth|stock|water)\b/i.test(lower)) {
    return "250ml";
  }
  if (/\b(cheese|parmesan|cheddar|mozzarella|feta|gouda|butter)\b/i.test(lower)) {
    return "100g";
  }
  if (
    /\b(oil|olive oil|sesame oil|soy sauce|tamari|vinegar|mustard|mayo|mayonnaise|ketchup|hot sauce|sriracha|honey|maple syrup|paste)\b/i.test(
      lower,
    )
  ) {
    return "2 tbsp";
  }
  if (
    /\b(salt|pepper|paprika|cumin|oregano|turmeric|curry powder|cinnamon|chili flakes|spices)\b/i.test(
      lower,
    )
  ) {
    return "1 tbsp";
  }

  if (resolvedCat === "Proteins") return "300g";
  if (resolvedCat === "Carbs & Grains") return "250g";
  if (resolvedCat === "Veggies & Greens") return "200g";
  return "100g";
}

function parseQuantityValue(valStr: string): number | null {
  const s = valStr.trim();
  const mixedMatch = s.match(/^(\d+)\s+(\d+)\/(\d+)$/);
  if (mixedMatch) {
    const whole = parseFloat(mixedMatch[1]!);
    const num = parseFloat(mixedMatch[2]!);
    const den = parseFloat(mixedMatch[3]!);
    return den !== 0 ? whole + num / den : null;
  }
  const fracMatch = s.match(/^(\d+)\/(\d+)$/);
  if (fracMatch) {
    const num = parseFloat(fracMatch[1]!);
    const den = parseFloat(fracMatch[2]!);
    return den !== 0 ? num / den : null;
  }
  const num = parseFloat(s);
  return isNaN(num) ? null : num;
}

function parseStructuredAmount(amount?: string): { value: number; unit: string } | null {
  if (!amount || !amount.trim()) return null;
  const s = amount.trim().toLowerCase();
  const m = s.match(/^(\d+(?:\.\d+)?(?:\s+\d+\/\d+|\/\d+)?)\s*([a-zA-Z]+)?$/);
  if (!m || !m[1]) return null;
  const val = parseQuantityValue(m[1]);
  if (val === null || val <= 0) return null;
  const rawUnit = (m[2] || "").trim().toLowerCase();
  if (rawUnit === "kg") return { value: val * 1000, unit: "g" };
  if (rawUnit === "l") return { value: val * 1000, unit: "ml" };
  if (rawUnit === "pc" || rawUnit === "piece" || rawUnit === "pieces")
    return { value: val, unit: "pcs" };
  if (rawUnit === "cup") return { value: val, unit: "cups" };
  if (rawUnit === "clove") return { value: val, unit: "cloves" };
  if (rawUnit === "slice") return { value: val, unit: "slices" };
  if (rawUnit === "lb") return { value: val, unit: "lbs" };
  return { value: val, unit: rawUnit };
}

/**
 * Combines two compatible pantry quantity strings (e.g. "200g" + "150g" -> "350g", "1kg" + "200g" -> "1200g", "2" + "4" -> "6").
 */
export function combinePantryAmounts(amountA?: string, amountB?: string): string | undefined {
  if (!amountA && !amountB) return undefined;
  if (!amountA) return amountB;
  if (!amountB) return amountA;

  const pA = parseStructuredAmount(amountA);
  const pB = parseStructuredAmount(amountB);
  if (!pA || !pB) return amountB || amountA;

  if (pA.unit === pB.unit || (!pA.unit && pB.unit === "pcs") || (pA.unit === "pcs" && !pB.unit)) {
    const total =
      Math.round(
        pA.unit === "g" || pA.unit === "ml" ? pA.value + pB.value : (pA.value + pB.value) * 100,
      ) / (pA.unit === "g" || pA.unit === "ml" ? 1 : 100);
    const mergedUnit = pA.unit || pB.unit;
    if (!mergedUnit) return `${total}`;
    if (mergedUnit === "g" || mergedUnit === "ml")
      return `${Math.round(pA.value + pB.value)}${mergedUnit}`;
    if (mergedUnit === "cups" && total === 1) return "1 cup";
    if (mergedUnit === "cloves" && total === 1) return "1 clove";
    if (mergedUnit === "slices" && total === 1) return "1 slice";
    return `${total} ${mergedUnit}`;
  }

  return amountB;
}

/**
 * Merges newly parsed or confirmed intake items into an existing pantry list,
 * automatically summing quantities for matching ingredients and optionally filling smart defaults.
 */
export function mergeIntakeIntoPantry(
  existingPantry: PantryItem[],
  incomingItems: Array<{
    name: string;
    amount?: string | undefined;
    category?: string | undefined;
  }>,
  options: { applySmartDefaults?: boolean } = {},
): PantryItem[] {
  const result: PantryItem[] = existingPantry.map((item) => ({ ...item }));

  for (const incoming of incomingItems) {
    if (!incoming?.name?.trim()) continue;
    const incomingAmount =
      incoming.amount?.trim() ||
      (options.applySmartDefaults
        ? inferSmartDefaultPortion(incoming.name, incoming.category)
        : undefined);

    const existingIdx = result.findIndex(
      (ex) =>
        ex.name.toLowerCase().trim() === incoming.name.toLowerCase().trim() ||
        isIngredientMatch(ex.name, incoming.name),
    );

    if (existingIdx >= 0) {
      const target = result[existingIdx]!;
      target.amount = combinePantryAmounts(target.amount, incomingAmount);
      if (!target.addedAt) {
        target.addedAt = new Date().toISOString();
      }
    } else {
      const lowerRaw = incoming.name.toLowerCase();
      const inferredFreshness = /\b(frozen|заморожен|tiefgekühlt)\b/i.test(lowerRaw)
        ? ("frozen" as const)
        : undefined;
      result.push({
        name: incoming.name.trim(),
        ...(incomingAmount ? { amount: incomingAmount } : {}),
        addedAt: new Date().toISOString(),
        ...(inferredFreshness ? { freshness: inferredFreshness } : {}),
      });
    }
  }

  return result;
}

const VULGAR_FRACTIONS: Record<string, string> = {
  "½": "1/2",
  "⅓": "1/3",
  "⅔": "2/3",
  "¼": "1/4",
  "¾": "3/4",
  "⅛": "1/8",
  "⅜": "3/8",
  "⅝": "5/8",
  "⅞": "7/8",
};

function normalizeSpokenUnit(unit: string): string {
  const lower = unit.toLowerCase();
  if (lower.startsWith("cup")) return lower.endsWith("s") ? "cups" : "cup";
  if (lower.startsWith("tablespoon") || lower === "tbsp") return "tbsp";
  if (lower.startsWith("teaspoon") || lower === "tsp") return "tsp";
  if (lower.startsWith("pound") || lower === "lb" || lower === "lbs") return "lbs";
  if (lower.startsWith("ounce") || lower === "oz") return "oz";
  if (lower.startsWith("piece") || lower === "pc") return lower.endsWith("s") ? "pcs" : "pc";
  if (lower.startsWith("slice")) return lower.endsWith("s") ? "slices" : "slice";
  return lower;
}

/**
 * Extracts and normalizes spoken fractional quantities, metrics, and containers
 * preventing string corruption from trailing prepositions (e.g. "of") and container units.
 */
export function extractSpokenQuantityAndIngredient(rawText: string): {
  amount?: string | undefined;
  name: string;
} {
  let clean = rawText.trim();

  // Normalize Unicode vulgar fractions (e.g., ½ -> 1/2, 1½ -> 1 1/2)
  for (const [vulgar, ascii] of Object.entries(VULGAR_FRACTIONS)) {
    clean = clean.replace(new RegExp(`(\\d+)\\s*${vulgar}`, "g"), `$1 ${ascii}`);
    clean = clean.replace(new RegExp(vulgar, "g"), ascii);
  }

  // Remove leading conversational fillers
  for (const filler of QUANTITY_FILLERS) {
    clean = clean.replace(filler, "").trim();
  }
  for (const filler of QUANTITY_FILLERS) {
    clean = clean.replace(filler, "").trim();
  }

  let amount: string | undefined = undefined;
  let name = clean;

  // 1. Spoken Mixed Quantities (e.g. "one and a half cups of milk", "two and a half tablespoons")
  const spokenMixedMatch = clean.match(
    /^(?:(one|two|three|four|\d+)\s+and\s+a\s+half)\s+(cups?|tablespoons?|tbsp|teaspoons?|tsp|pounds?|lbs?|ounces?|oz|pieces?|pcs|slices?)(?:\s+of)?\s+(.*)$/i,
  );
  if (spokenMixedMatch && spokenMixedMatch[1] && spokenMixedMatch[2] && spokenMixedMatch[3]) {
    const rawNum = spokenMixedMatch[1].toLowerCase();
    const num =
      rawNum === "one"
        ? "1"
        : rawNum === "two"
          ? "2"
          : rawNum === "three"
            ? "3"
            : rawNum === "four"
              ? "4"
              : rawNum;
    const unit = normalizeSpokenUnit(spokenMixedMatch[2]);
    return {
      amount: `${num} 1/2 ${unit}`,
      name: spokenMixedMatch[3].replace(/^of\s+/i, "").trim(),
    };
  }

  // Numeric Mixed Quantities (e.g. "1 1/2 cups of milk", "2 1/2 tbsp olive oil", "1 1/2 lbs chicken")
  const numericMixedMatch = clean.match(
    /^(\d+\s+\d+\/\d+)\s*(cups?|tablespoons?|tbsp|teaspoons?|tsp|pounds?|lbs?|ounces?|oz|g|kg|ml|l|pieces?|pcs|slices?)?(?:\s+of)?\s+(.*)$/i,
  );
  if (numericMixedMatch && numericMixedMatch[1] && numericMixedMatch[3]) {
    const mixedAmount = numericMixedMatch[1];
    const unit = numericMixedMatch[2] ? ` ${normalizeSpokenUnit(numericMixedMatch[2])}` : "";
    return {
      amount: `${mixedAmount}${unit}`,
      name: numericMixedMatch[3].replace(/^of\s+/i, "").trim(),
    };
  }

  // 2. Spoken Fractions of Cups
  const halfCupMatch = clean.match(/^(?:a\s+)?half\s+(?:a\s+)?cup(?:\s+of)?\s+(.*)$/i);
  if (halfCupMatch && halfCupMatch[1]) {
    return {
      amount: "1/2 cup",
      name: halfCupMatch[1].replace(/^of\s+/i, "").trim(),
    };
  }

  const quarterCupMatch = clean.match(
    /^(?:a\s+)?(?:one\s+)?quarter\s+(?:of\s+a\s+)?cup(?:\s+of)?\s+(.*)$/i,
  );
  if (quarterCupMatch && quarterCupMatch[1]) {
    return {
      amount: "1/4 cup",
      name: quarterCupMatch[1].replace(/^of\s+/i, "").trim(),
    };
  }

  const threeQuartersCupMatch = clean.match(
    /^(?:three\s+quarters?)\s+(?:of\s+a\s+)?cup(?:\s+of)?\s+(.*)$/i,
  );
  if (threeQuartersCupMatch && threeQuartersCupMatch[1]) {
    return {
      amount: "3/4 cup",
      name: threeQuartersCupMatch[1].replace(/^of\s+/i, "").trim(),
    };
  }

  const thirdCupMatch = clean.match(/^(?:a\s+)?third\s+(?:of\s+a\s+)?cup(?:\s+of)?\s+(.*)$/i);
  if (thirdCupMatch && thirdCupMatch[1]) {
    return {
      amount: "1/3 cup",
      name: thirdCupMatch[1].replace(/^of\s+/i, "").trim(),
    };
  }

  const twoThirdsCupMatch = clean.match(
    /^(?:two\s+thirds?)\s+(?:of\s+a\s+)?cup(?:\s+of)?\s+(.*)$/i,
  );
  if (twoThirdsCupMatch && twoThirdsCupMatch[1]) {
    return {
      amount: "2/3 cup",
      name: twoThirdsCupMatch[1].replace(/^of\s+/i, "").trim(),
    };
  }

  const fractionCupMatch = clean.match(/^(\d+\/\d+)\s*cups?(?:\s+of)?\s+(.*)$/i);
  if (fractionCupMatch && fractionCupMatch[1] && fractionCupMatch[2]) {
    return {
      amount: `${fractionCupMatch[1]} cup`,
      name: fractionCupMatch[2].replace(/^of\s+/i, "").trim(),
    };
  }

  // 3. Spoken Full Cups (e.g. "a cup of milk", "one cup of milk", "two cups of flour")
  const spokenCupMatch = clean.match(/^(?:(a|one|two|three|four|\d+)\s+)?cups?(?:\s+of)?\s+(.*)$/i);
  if (spokenCupMatch && spokenCupMatch[2]) {
    const rawCount = spokenCupMatch[1]?.toLowerCase() || "1";
    const num =
      rawCount === "a" || rawCount === "one"
        ? "1"
        : rawCount === "two"
          ? "2"
          : rawCount === "three"
            ? "3"
            : rawCount === "four"
              ? "4"
              : rawCount;
    return {
      amount: `${num} ${num === "1" ? "cup" : "cups"}`,
      name: spokenCupMatch[2].replace(/^of\s+/i, "").trim(),
    };
  }

  // 4. Spoken Tablespoons & Teaspoons (including half)
  const halfTbspMatch = clean.match(
    /^(?:a\s+)?half\s+(?:a\s+)?(?:tablespoon|tbsp)(?:\s+of)?\s+(.*)$/i,
  );
  if (halfTbspMatch && halfTbspMatch[1]) {
    return {
      amount: "1/2 tbsp",
      name: halfTbspMatch[1].replace(/^of\s+/i, "").trim(),
    };
  }

  const halfTspMatch = clean.match(/^(?:a\s+)?half\s+(?:a\s+)?(?:teaspoon|tsp)(?:\s+of)?\s+(.*)$/i);
  if (halfTspMatch && halfTspMatch[1]) {
    return {
      amount: "1/2 tsp",
      name: halfTspMatch[1].replace(/^of\s+/i, "").trim(),
    };
  }

  const spokenTbspMatch = clean.match(
    /^(?:(a|one|two|three|four|\d+)\s+)?(?:tablespoons?|tbsp)(?:\s+of)?\s+(.*)$/i,
  );
  if (spokenTbspMatch && spokenTbspMatch[2]) {
    const rawCount = spokenTbspMatch[1]?.toLowerCase() || "1";
    const num =
      rawCount === "a" || rawCount === "one"
        ? "1"
        : rawCount === "two"
          ? "2"
          : rawCount === "three"
            ? "3"
            : rawCount === "four"
              ? "4"
              : rawCount;
    return {
      amount: `${num} tbsp`,
      name: spokenTbspMatch[2].replace(/^of\s+/i, "").trim(),
    };
  }

  const spokenTspMatch = clean.match(
    /^(?:(a|one|two|three|four|\d+)\s+)?(?:teaspoons?|tsp)(?:\s+of)?\s+(.*)$/i,
  );
  if (spokenTspMatch && spokenTspMatch[2]) {
    const rawCount = spokenTspMatch[1]?.toLowerCase() || "1";
    const num =
      rawCount === "a" || rawCount === "one"
        ? "1"
        : rawCount === "two"
          ? "2"
          : rawCount === "three"
            ? "3"
            : rawCount === "four"
              ? "4"
              : rawCount;
    return {
      amount: `${num} tsp`,
      name: spokenTspMatch[2].replace(/^of\s+/i, "").trim(),
    };
  }

  // 5. Natural Physical Containers (e.g. "a can of black beans", "1 can black beans", "a bunch of spinach", "a head of broccoli")
  const containerMatch = clean.match(
    /^(?:(a|one|two|three|four|\d+)\s+)?(can|cans|jar|jars|bag|bags|box|boxes|pack|packs|tin|tins|bunch|bunches|head|heads|clove|cloves)(?:\s+of)?\s+(.*)$/i,
  );
  if (containerMatch && containerMatch[2] && containerMatch[3]) {
    const rawCount = containerMatch[1]?.toLowerCase() || "1";
    const num =
      rawCount === "a" || rawCount === "one"
        ? "1"
        : rawCount === "two"
          ? "2"
          : rawCount === "three"
            ? "3"
            : rawCount === "four"
              ? "4"
              : rawCount;
    const rawContainer = containerMatch[2].toLowerCase();
    const container = rawContainer.startsWith("bunch")
      ? num === "1"
        ? "1 bunch"
        : `${num} bunches`
      : rawContainer.startsWith("head")
        ? num === "1"
          ? "1 head"
          : `${num} heads`
        : rawContainer.startsWith("clove")
          ? num === "1"
            ? "1 clove"
            : `${num} cloves`
          : num;
    return {
      amount: container,
      name: containerMatch[3].replace(/^of\s+/i, "").trim(),
    };
  }

  // 6. Spoken Count & Natural Expressions
  const dozenMatch = clean.match(/^(?:(a|one|half\s+a)\s+)?dozen(?:\s+of)?\s+(.*)$/i);
  if (dozenMatch && dozenMatch[2]) {
    const isHalf = /half/i.test(dozenMatch[1] || "");
    return {
      amount: isHalf ? "6" : "12",
      name: dozenMatch[2].replace(/^of\s+/i, "").trim(),
    };
  }

  const kiloMatch = clean.match(/^(?:(a|one|half\s+a)\s+)?(?:kilo|kilogram)s?(?:\s+of)?\s+(.*)$/i);
  if (kiloMatch && kiloMatch[2]) {
    const isHalf = /half/i.test(kiloMatch[1] || "");
    return {
      amount: isHalf ? "500g" : "1000g",
      name: kiloMatch[2].replace(/^of\s+/i, "").trim(),
    };
  }

  const literMatch = clean.match(/^(?:(a|one|half\s+a)\s+)?(?:liter|litre)s?(?:\s+of)?\s+(.*)$/i);
  if (literMatch && literMatch[2]) {
    const isHalf = /half/i.test(literMatch[1] || "");
    return {
      amount: isHalf ? "500ml" : "1000ml",
      name: literMatch[2].replace(/^of\s+/i, "").trim(),
    };
  }

  const poundMatch = clean.match(
    /^(?:(a|one|two|three|four|half\s+a)\s+)?(?:pound|lb)s?(?:\s+of)?\s+(.*)$/i,
  );
  if (poundMatch && poundMatch[1] && poundMatch[2]) {
    const raw = poundMatch[1].toLowerCase().trim();
    const amt = raw.includes("half")
      ? "1/2 lb"
      : raw === "a" || raw === "one"
        ? "1 lb"
        : raw === "two"
          ? "2 lbs"
          : raw === "three"
            ? "3 lbs"
            : raw === "four"
              ? "4 lbs"
              : `${raw} lbs`;
    return {
      amount: amt,
      name: poundMatch[2].replace(/^of\s+/i, "").trim(),
    };
  }

  const coupleMatch = clean.match(/^a\s+couple(?:\s+of)?\s+(.*)$/i);
  if (coupleMatch && coupleMatch[1]) {
    return {
      amount: "2",
      name: coupleMatch[1].replace(/^of\s+/i, "").trim(),
    };
  }

  const pinchMatch = clean.match(/^(?:a\s+)?pinch(?:\s+of)?\s+(.*)$/i);
  if (pinchMatch && pinchMatch[1]) {
    return {
      amount: "pinch",
      name: pinchMatch[1].replace(/^of\s+/i, "").trim(),
    };
  }

  const handfulMatch = clean.match(/^(?:a\s+)?handful(?:\s+of)?\s+(.*)$/i);
  if (handfulMatch && handfulMatch[1]) {
    return {
      amount: "1 handful",
      name: handfulMatch[1].replace(/^of\s+/i, "").trim(),
    };
  }

  const halfItemMatch = clean.match(/^half\s+(?:an?|of)?\s+(.*)$/i);
  if (halfItemMatch && halfItemMatch[1]) {
    return {
      amount: "1/2",
      name: halfItemMatch[1].replace(/^of\s+/i, "").trim(),
    };
  }

  // 7. Standard Numeric Amounts & Units (EN / RU / DE)
  const amountMatch = clean.match(
    /^(\d+(?:\.\d+)?(?:\/\d+)?\s*(?:g|kg|ml|l|oz|lb|lbs|cups?|tbsp|tsp|cloves?|pieces?|pcs|slices?|г|гр|грамм(?:а|ов)?|кг|мл|л|шт|штук(?:и|а)?|зубчик(?:а|ов)?|ломтик(?:а|ов)?|ст\.?\s*л\.?|ч\.?\s*л\.?|gramm|stück|st|zehen?|scheiben?|el|tl)?)\s+(.*)$/iu,
  );

  if (amountMatch && amountMatch[1] && amountMatch[2]) {
    amount = amountMatch[1]
      .trim()
      .replace(/^(?:г|гр|грамм(?:а|ов)?|gramm)$/i, "g")
      .replace(/(\d+)\s*(?:г|гр|грамм(?:а|ов)?|gramm)$/i, "$1g")
      .replace(/(\d+)\s*(?:кг)$/i, "$1kg")
      .replace(/(\d+)\s*(?:мл)$/i, "$1ml")
      .replace(/(\d+)\s*(?:шт|штук(?:и|а)?|stück|st)$/i, "$1 pcs");
    name = amountMatch[2].trim();
  }

  // Strip leading "of " from remaining ingredient name to prevent corruption (e.g., "of milk" -> "milk")
  name = name.replace(/^of\s+/i, "").trim();

  // Strip container prefixes left in ingredient name (e.g. "can black beans" -> "black beans")
  name = name.replace(/^(?:can|jar|bag|box|pack|tin|bunch|head)\s+(?:of\s+)?/i, "").trim();

  return { amount, name };
}

/**
 * Parses conversational spoken utterances into clean, structured ingredients locally with zero network latency.
 */
export function parseVoiceTranscriptLocally(
  transcript: string,
  options: { applySmartDefaults?: boolean } = {},
): IntakeItemReview[] {
  if (!transcript || !transcript.trim()) return [];

  let text = transcript.trim();

  // Strip initial conversational prefixes
  for (const prefix of CONVERSATIONAL_PREFIXES) {
    text = text.replace(prefix, "").trim();
  }

  // Split on delimiters: commas, semicolons, line breaks, EN/RU/DE conjunctions
  const rawSegments = text
    .split(
      /,|\n|;|\band also\b|\bas well as\b|\bplus\b|\band\b|\bund\b|\bsowie\b|(?:\s+)(?:и|плюс|а также)(?:\s+)/i,
    )
    .map((s) => s.trim())
    .filter(Boolean);

  const results: IntakeItemReview[] = [];

  for (const rawSeg of rawSegments) {
    const extracted = extractSpokenQuantityAndIngredient(rawSeg);
    const { name, amount } = extracted;

    if (!name || name.length < 2 || !/\p{L}/u.test(name)) continue;

    // Capitalize words
    const capitalizedName = name
      .split(" ")
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(" ");

    const classification = classifyIngredient(capitalizedName);
    const resolvedName = classification.canonicalName || capitalizedName;
    const category = inferPantryCoreCategory(resolvedName, classification.category);
    const finalAmount =
      amount ||
      (options.applySmartDefaults ? inferSmartDefaultPortion(resolvedName, category) : undefined);

    const existingIdx = results.findIndex(
      (r) =>
        r.name.toLowerCase() === resolvedName.toLowerCase() ||
        isIngredientMatch(r.name, resolvedName),
    );
    if (existingIdx >= 0) {
      const existing = results[existingIdx]!;
      existing.amount = combinePantryAmounts(existing.amount, finalAmount);
      continue;
    }

    results.push({
      name: resolvedName,
      amount: finalAmount,
      confidence: "high",
      category,
      isSelected: true,
    });
  }

  return results;
}

/**
 * Sends conversational speech transcript to /api/generate for advanced semantic extraction
 * if local splitting results are insufficient.
 */
export async function parseVoiceTranscriptWithAI(transcript: string): Promise<IntakeItemReview[]> {
  const endpoint = resolveApiUrl("/api/generate");

  try {
    const response = await fetchProtectedApi(endpoint, {
      method: "POST",
      signal: AbortSignal.timeout(isByokActive() ? BYOK_CLIENT_TIMEOUT_MS : 12000),
      body: JSON.stringify({
        pantry: [],
        language: getActiveLanguage(),
        voiceTranscript: transcript,
        isVoiceExtraction: true,
        transcript,
        isVoiceParsing: true,
      }),
    });

    if (!response.ok) {
      return parseVoiceTranscriptLocally(transcript);
    }

    const data = await response.json();
    const rawItems = Array.isArray(data?.detectedIngredients)
      ? data.detectedIngredients
      : Array.isArray(data?.items)
        ? data.items
        : [];
    if (rawItems.length > 0) {
      return rawItems.map(
        (item: {
          name: string;
          amount?: string;
          confidence?: "high" | "medium" | "low";
          category?: string;
        }) => ({
          name: item.name,
          amount: item.amount || undefined,
          confidence: item.confidence || "high",
          category: inferPantryCoreCategory(item.name, item.category),
          isSelected: true,
        }),
      );
    }

    return parseVoiceTranscriptLocally(transcript);
  } catch {
    return parseVoiceTranscriptLocally(transcript);
  }
}
