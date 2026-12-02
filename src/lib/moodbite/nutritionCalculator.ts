import { NutritionFacts, TierId, VerifiedIngredient } from "./types";
import { resolveEnglishCanonicalIngredient } from "../i18n/culinaryDictionary";

interface FoodProfile {
  aliases: string[];
  calPer100g: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  unitWeightG?: Record<string, number>;
}

const FOOD_DATABASE: FoodProfile[] = [
  // Proteins
  {
    aliases: ["egg", "eggs"],
    calPer100g: 143,
    proteinPer100g: 12.6,
    carbsPer100g: 0.7,
    fatPer100g: 9.5,
    unitWeightG: { pcs: 50, piece: 50, pieces: 50, "": 50 },
  },
  {
    aliases: ["chicken", "chicken breast", "chicken thigh", "poultry"],
    calPer100g: 165,
    proteinPer100g: 31.0,
    carbsPer100g: 0.0,
    fatPer100g: 3.6,
  },
  {
    aliases: ["beef", "ground beef", "mince", "steak"],
    calPer100g: 250,
    proteinPer100g: 26.0,
    carbsPer100g: 0.0,
    fatPer100g: 17.0,
  },
  {
    aliases: ["pork", "bacon", "pancetta", "ham"],
    calPer100g: 242,
    proteinPer100g: 27.0,
    carbsPer100g: 0.0,
    fatPer100g: 14.0,
  },
  {
    aliases: ["tofu", "bean curd"],
    calPer100g: 76,
    proteinPer100g: 8.0,
    carbsPer100g: 1.9,
    fatPer100g: 4.8,
  },
  {
    aliases: [
      "fish",
      "salmon",
      "tuna",
      "canned tuna",
      "cod",
      "tilapia",
      "seafood",
      "shrimp",
      "prawns",
    ],
    calPer100g: 130,
    proteinPer100g: 22.0,
    carbsPer100g: 0.0,
    fatPer100g: 4.5,
  },
  {
    aliases: ["beans", "chickpeas", "lentils", "black beans", "kidney beans"],
    calPer100g: 125,
    proteinPer100g: 8.5,
    carbsPer100g: 21.0,
    fatPer100g: 0.5,
  },

  // Cheeses & Dairy
  {
    aliases: ["parmesan", "parmigiano", "pecorino"],
    calPer100g: 431,
    proteinPer100g: 38.0,
    carbsPer100g: 4.1,
    fatPer100g: 29.0,
    unitWeightG: { tbsp: 10, spoon: 10 },
  },
  {
    aliases: ["cheese", "cheddar", "mozzarella", "gouda", "swiss", "feta"],
    calPer100g: 350,
    proteinPer100g: 22.0,
    carbsPer100g: 2.0,
    fatPer100g: 28.0,
    unitWeightG: { slice: 25, tbsp: 15 },
  },
  {
    aliases: ["milk", "heavy cream", "cream", "sour cream", "greek yogurt", "yogurt"],
    calPer100g: 120,
    proteinPer100g: 3.5,
    carbsPer100g: 4.5,
    fatPer100g: 10.0,
    unitWeightG: { tbsp: 15, ml: 1, cup: 240 },
  },

  // Starches & Carbs
  {
    aliases: [
      "pasta",
      "spaghetti",
      "penne",
      "rigatoni",
      "fettuccine",
      "linguine",
      "macaroni",
      "noodles",
      "ramen",
    ],
    calPer100g: 355,
    proteinPer100g: 12.0,
    carbsPer100g: 72.0,
    fatPer100g: 1.5,
  },
  {
    aliases: ["rice", "jasmine rice", "basmati rice", "white rice", "brown rice"],
    calPer100g: 130,
    proteinPer100g: 2.7,
    carbsPer100g: 28.0,
    fatPer100g: 0.3,
    unitWeightG: { cup: 180 },
  },
  {
    aliases: ["potato", "potatoes", "sweet potato", "sweet potatoes"],
    calPer100g: 77,
    proteinPer100g: 2.0,
    carbsPer100g: 17.5,
    fatPer100g: 0.1,
    unitWeightG: { pcs: 150, piece: 150 },
  },
  {
    aliases: ["bread", "toast", "baguette", "tortilla", "pita"],
    calPer100g: 265,
    proteinPer100g: 9.0,
    carbsPer100g: 49.0,
    fatPer100g: 3.2,
    unitWeightG: { slice: 35, pcs: 40, piece: 40 },
  },

  // Fats & Oils
  {
    aliases: [
      "oil",
      "olive oil",
      "cooking oil",
      "vegetable oil",
      "canola oil",
      "sesame oil",
      "coconut oil",
    ],
    calPer100g: 884,
    proteinPer100g: 0.0,
    carbsPer100g: 0.0,
    fatPer100g: 100.0,
    unitWeightG: { tbsp: 14, tsp: 4.5, ml: 0.92, splash: 5 },
  },
  {
    aliases: ["butter", "ghee"],
    calPer100g: 717,
    proteinPer100g: 0.9,
    carbsPer100g: 0.1,
    fatPer100g: 81.0,
    unitWeightG: { tbsp: 14, tsp: 5, knob: 10 },
  },

  // Vegetables & Aromatics
  {
    aliases: ["garlic"],
    calPer100g: 149,
    proteinPer100g: 6.4,
    carbsPer100g: 33.0,
    fatPer100g: 0.5,
    unitWeightG: { clove: 3, cloves: 3, pcs: 3 },
  },
  {
    aliases: ["onion", "onions", "shallot", "shallots", "scallion", "scallions", "green onion"],
    calPer100g: 40,
    proteinPer100g: 1.1,
    carbsPer100g: 9.3,
    fatPer100g: 0.1,
    unitWeightG: { pcs: 110, piece: 110, half: 55 },
  },
  {
    aliases: ["tomato", "tomatoes", "cherry tomatoes"],
    calPer100g: 18,
    proteinPer100g: 0.9,
    carbsPer100g: 3.9,
    fatPer100g: 0.2,
    unitWeightG: { pcs: 100, piece: 100 },
  },
  {
    aliases: ["spinach", "kale", "greens", "lettuce", "arugula"],
    calPer100g: 23,
    proteinPer100g: 2.9,
    carbsPer100g: 3.6,
    fatPer100g: 0.4,
    unitWeightG: { cup: 30, handful: 40 },
  },
  {
    aliases: ["broccoli", "cauliflower"],
    calPer100g: 34,
    proteinPer100g: 2.8,
    carbsPer100g: 7.0,
    fatPer100g: 0.4,
  },
  {
    aliases: ["mushroom", "mushrooms"],
    calPer100g: 22,
    proteinPer100g: 3.1,
    carbsPer100g: 3.3,
    fatPer100g: 0.3,
  },
  {
    aliases: [
      "bell pepper",
      "pepper",
      "peppers",
      "capsicum",
      "chili",
      "carrot",
      "carrots",
      "zucchini",
    ],
    calPer100g: 30,
    proteinPer100g: 1.0,
    carbsPer100g: 6.0,
    fatPer100g: 0.2,
    unitWeightG: { pcs: 120, piece: 120 },
  },

  // Finishing Accents / Nuts / Seeds
  {
    aliases: ["nuts", "walnuts", "almonds", "peanuts", "pine nuts", "seeds", "sesame seeds"],
    calPer100g: 600,
    proteinPer100g: 20.0,
    carbsPer100g: 15.0,
    fatPer100g: 54.0,
    unitWeightG: { tbsp: 10, handful: 25 },
  },

  // Additional Vegetables & Beverages (Collision Hardening)
  {
    aliases: ["eggplant", "aubergine"],
    calPer100g: 25,
    proteinPer100g: 1.0,
    carbsPer100g: 6.0,
    fatPer100g: 0.2,
    unitWeightG: { pcs: 300, piece: 300 },
  },
  {
    aliases: ["butternut squash", "squash", "acorn squash", "yellow squash"],
    calPer100g: 45,
    proteinPer100g: 1.0,
    carbsPer100g: 12.0,
    fatPer100g: 0.1,
    unitWeightG: { pcs: 500, piece: 500 },
  },
  {
    aliases: ["tea", "green tea", "black tea"],
    calPer100g: 1,
    proteinPer100g: 0.1,
    carbsPer100g: 0.2,
    fatPer100g: 0.0,
  },
];

export function evalFraction(str: string): number {
  if (!str || typeof str !== "string") return 1;
  const trimmed = str.trim();
  // Support mixed fractions like "1 1/2"
  if (trimmed.includes(" ")) {
    const parts = trimmed.split(/\s+/);
    if (parts.length === 2 && parts[0] !== undefined && parts[1] !== undefined) {
      const whole = parseFloat(parts[0]);
      const frac = evalFraction(parts[1]);
      return (!isNaN(whole) ? whole : 0) + frac;
    }
  }
  if (trimmed.includes("/")) {
    const [num, den] = trimmed.split("/").map(Number);
    if (num && den && den !== 0) return num / den;
  }
  const val = parseFloat(trimmed);
  return isNaN(val) ? 1 : val;
}

export function parseEstimatedGrams(amountStr: unknown, matchedProfile?: FoodProfile): number {
  if (amountStr === null || amountStr === undefined) return 50;

  // If already a numeric quantity
  if (typeof amountStr === "number") {
    if (isNaN(amountStr) || amountStr <= 0) return 50;
    if (amountStr >= 10) return amountStr;
    const pieceWeight =
      matchedProfile?.unitWeightG?.["pcs"] ||
      matchedProfile?.unitWeightG?.["piece"] ||
      matchedProfile?.unitWeightG?.[""];
    if (pieceWeight) return amountStr * pieceWeight;
    return Math.max(amountStr * 50, 10);
  }

  const clean = String(amountStr).toLowerCase().trim();
  if (!clean) return 50;

  // Match pinches / dashes / to taste
  if (
    clean.includes("taste") ||
    clean.includes("pinch") ||
    clean.includes("dash") ||
    clean.includes("вкусу") ||
    clean.includes("щепот") ||
    clean.includes("geschmack") ||
    clean.includes("prise")
  ) {
    if (!matchedProfile || matchedProfile.calPer100g <= 50) {
      return 2;
    }
    if (matchedProfile.proteinPer100g >= 15 || matchedProfile.calPer100g >= 150) {
      return 150;
    }
    return 100;
  }

  // 1. Kilograms: "1kg", "0.5 kg", "2 kilograms", "1.5 kilos", "1кг", "1 кг", "килограмм"
  const kgMatch = clean.match(/([\d\s./]+)\s*(?:kg|kilograms?|kilos?|кг|килограмм(?:а|ов)?)\b/i);
  if (kgMatch && kgMatch[1]) {
    const count = evalFraction(kgMatch[1]);
    if (count > 0) return count * 1000;
  }

  // 2. Pounds: "1 lb", "1.5 lbs", "2 pounds", "1 1/2 lbs" -> 453.6g
  const lbMatch = clean.match(/([\d\s./]+)\s*(?:lbs?|pounds?)\b/i);
  if (lbMatch && lbMatch[1]) {
    const count = evalFraction(lbMatch[1]);
    if (count > 0) return count * 453.6;
  }

  // 3. Ounces: "8 oz", "16 ounces", "8.5 oz" -> 28.35g
  const ozMatch = clean.match(/([\d\s./]+)\s*(?:oz|ounces?)\b/i);
  if (ozMatch && ozMatch[1]) {
    const count = evalFraction(ozMatch[1]);
    if (count > 0) return count * 28.35;
  }

  // 4. Liters: "1l", "1.5 liters", "2 litres", "1л", "1 л", "литр"
  const lMatch = clean.match(/([\d\s./]+)\s*(?:l|liters?|litres?|л|литр(?:а|ов)?)\b/i);
  if (lMatch && lMatch[1]) {
    const count = evalFraction(lMatch[1]);
    if (count > 0) return count * 1000;
  }

  // 5. Milliliters: "15ml", "50 ml", "15мл", "50 мл"
  const mlMatch = clean.match(/([\d\s./]+)\s*(?:ml|milliliters?|мл|миллилитр(?:а|ов)?)\b/i);
  if (mlMatch && mlMatch[1]) {
    const count = evalFraction(mlMatch[1]);
    if (count > 0) return count;
  }

  // 6. Direct grams: "200g", "150 grams", "250 g", "200г", "200 гр", "200 грамм"
  const gMatch = clean.match(/([\d\s./]+)\s*(?:g|grams?|г|гр|грамм(?:а|ов)?)\b/i);
  if (gMatch && gMatch[1]) {
    const val = evalFraction(gMatch[1]);
    if (val > 0) return val;
  }

  // 7. Cups: "1 cup", "2 cups", "1 стакан", "1 чашка"
  const cupMatch = clean.match(
    /([\d\s./]+)\s*(?:cups?|c|стакан(?:а|ов)?|чашк(?:а|и|ек)|tassen?)\b/i,
  );
  if (cupMatch && cupMatch[1]) {
    const count = evalFraction(cupMatch[1]);
    const factor = matchedProfile?.unitWeightG?.["cup"] || 200;
    return count * factor;
  }

  // 8. Tablespoons: "1 tbsp", "2 tablespoons", "1 spoon", "1 ст. л.", "1 ст.л."
  const tbspMatch = clean.match(
    /([\d\s./]+)\s*(?:tbsp|tablespoons?|spoon|ст\.?\s*л\.?|столов(?:ая|ые|ых)\s*лож(?:ка|ки|ек)|el|esslöffel)\b/i,
  );
  if (tbspMatch && tbspMatch[1]) {
    const count = evalFraction(tbspMatch[1]);
    const factor = matchedProfile?.unitWeightG?.["tbsp"] || 14;
    return count * factor;
  }

  // 9. Teaspoons: "1 tsp", "2 teaspoons", "1 ч. л.", "1 ч.л."
  const tspMatch = clean.match(
    /([\d\s./]+)\s*(?:tsp|teaspoons?|ч\.?\s*л\.?|чайн(?:ая|ые|ых)\s*лож(?:ка|ки|ек)|tl|teelöffel)\b/i,
  );
  if (tspMatch && tspMatch[1]) {
    const count = evalFraction(tspMatch[1]);
    const factor = matchedProfile?.unitWeightG?.["tsp"] || 5;
    return count * factor;
  }

  // 10. Cloves: "2 cloves", "3 cloves", "зубчик"
  const cloveMatch = clean.match(
    /([\d\s./]+)\s*(?:cloves?|зубч(?:ик|ика|иков)|zehen?|knoblauchzehen?)\b/i,
  );
  if (cloveMatch && cloveMatch[1]) {
    const count = evalFraction(cloveMatch[1]);
    const factor = matchedProfile?.unitWeightG?.["clove"] || 3;
    return count * factor;
  }

  // 11. Slices: "2 slices", "ломтик"
  const sliceMatch = clean.match(
    /([\d\s./]+)\s*(?:slices?|ломт(?:ик|ика|иков)|кусоч(?:ек|ка|ков)|scheiben?)\b/i,
  );
  if (sliceMatch && sliceMatch[1]) {
    const count = evalFraction(sliceMatch[1]);
    const factor = matchedProfile?.unitWeightG?.["slice"] || 25;
    return count * factor;
  }

  // 12. Cans: "1 can", "банка"
  const canMatch = clean.match(/([\d\s./]+)\s*(?:cans?|банк(?:а|и|ек)|dosen?)\b/i);
  if (canMatch && canMatch[1]) {
    const count = evalFraction(canMatch[1]);
    const factor = matchedProfile?.unitWeightG?.["can"] || 400;
    return count * factor;
  }

  // 13. Pieces / units / items
  const pcsMatch = clean.match(
    /([\d\s./]+)\s*(?:pcs|pc|pieces?|head|stalk|шт|штук(?:а|и)?|stück)?\b/i,
  );
  if (pcsMatch && pcsMatch[1]) {
    const count = evalFraction(pcsMatch[1]);
    if (count > 0) {
      if (matchedProfile?.unitWeightG) {
        for (const [unit, weight] of Object.entries(matchedProfile.unitWeightG)) {
          if (unit && clean.includes(unit)) {
            return count * weight;
          }
        }
        const defaultUnitWeight =
          matchedProfile.unitWeightG["pcs"] ||
          matchedProfile.unitWeightG["piece"] ||
          matchedProfile.unitWeightG[""];
        if (defaultUnitWeight) {
          return count * defaultUnitWeight;
        }
      }
      // If a pure number >= 10 was supplied without units, default to grams (e.g. 200 -> 200g)
      if (count >= 10 && !clean.includes("pc") && !clean.includes("piece")) {
        return count;
      }
      return Math.max(count * 50, 10);
    }
  }

  return 50;
}

interface AliasEntry {
  alias: string;
  regex: RegExp;
  profile: FoodProfile;
}

const SORTED_ALIAS_ENTRIES: AliasEntry[] = (() => {
  const entries: AliasEntry[] = [];
  for (const profile of FOOD_DATABASE) {
    for (const alias of profile.aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      // Word boundary matching, allowing optional plural suffix 's' or 'es'
      const regex = new RegExp(`\\b${escaped}(?:s|es)?\\b`, "i");
      entries.push({ alias, regex, profile });
    }
  }
  // Sort longer aliases first to ensure specific compound names match first (e.g. "chicken breast" before "chicken")
  entries.sort((a, b) => b.alias.length - a.alias.length);
  return entries;
})();

export function matchFoodProfile(ingredientName: unknown): FoodProfile | null {
  if (typeof ingredientName !== "string") return null;
  const lower = ingredientName.toLowerCase().trim();
  if (!lower) return null;

  for (const entry of SORTED_ALIAS_ENTRIES) {
    if (entry.regex.test(lower)) {
      return entry.profile;
    }
  }

  // Resolve canonical English ingredient name if not matched directly (e.g. "Куриная грудка" -> "Chicken Breast")
  const canonical = resolveEnglishCanonicalIngredient(ingredientName);
  if (canonical) {
    const cLower = canonical.toLowerCase().trim();
    for (const entry of SORTED_ALIAS_ENTRIES) {
      if (entry.regex.test(cLower)) {
        return entry.profile;
      }
    }
  }

  return null;
}

export function isValidNutrition(nutrition: unknown): nutrition is NutritionFacts {
  if (!nutrition || typeof nutrition !== "object") return false;
  const n = nutrition as Record<string, unknown>;
  const c = Number(n["calories"]);
  const p = Number(n["proteinG"]);
  const cb = Number(n["carbsG"]);
  const f = Number(n["fatG"]);
  return (
    !isNaN(c) &&
    c >= 120 &&
    !isNaN(p) &&
    p >= 0 &&
    !isNaN(cb) &&
    cb >= 0 &&
    !isNaN(f) &&
    f >= 0 &&
    p + cb + f >= 8
  );
}

function isZeroCalorieSeasoning(lower: string): boolean {
  if (lower.includes("bell pepper") || lower.includes("sweet pepper") || lower.includes("chili")) {
    return false;
  }
  return (
    lower.includes("water") ||
    lower.includes("salt") ||
    lower === "pepper" ||
    lower.includes("black pepper") ||
    lower.includes("white pepper") ||
    lower.includes("ground pepper")
  );
}

export function calculateTierNutrition(
  ingredients: VerifiedIngredient[],
  servings: number = 2,
  tierId: TierId = "basic",
): NutritionFacts {
  const safeServings = Math.max(servings || 2, 1);

  let totalCalories = 0;
  let totalProtein = 0;
  let totalCarbs = 0;
  let totalFat = 0;
  let parsedIngredientCount = 0;

  if (Array.isArray(ingredients)) {
    for (const ing of ingredients) {
      const name = typeof ing?.name === "string" ? ing.name : "";
      if (!name) continue;

      const lower = name.toLowerCase();
      if (isZeroCalorieSeasoning(lower)) {
        continue;
      }

      const profile = matchFoodProfile(name);
      const grams = parseEstimatedGrams(ing.amount, profile || undefined);

      if (profile) {
        parsedIngredientCount++;
        const factor = grams / 100;
        totalCalories += profile.calPer100g * factor;
        totalProtein += profile.proteinPer100g * factor;
        totalCarbs += profile.carbsPer100g * factor;
        totalFat += profile.fatPer100g * factor;
      } else {
        parsedIngredientCount++;
        const factor = grams / 100;
        totalCalories += 100 * factor;
        totalProtein += 4 * factor;
        totalCarbs += 15 * factor;
        totalFat += 2 * factor;
      }
    }
  }

  // If zero ingredients could be parsed at all, apply sensible minimal baseline
  if (
    parsedIngredientCount === 0 ||
    (totalCalories === 0 && totalProtein === 0 && totalCarbs === 0 && totalFat === 0)
  ) {
    return {
      calories: 220,
      proteinG: 6,
      carbsG: 15,
      fatG: 5,
    };
  }

  let tierMultiplier = 1.0;
  let fatMultiplier = 1.0;
  if (tierId === "lazy") {
    tierMultiplier = 0.95;
    fatMultiplier = 0.92;
  } else if (tierId === "chef") {
    tierMultiplier = 1.12;
    fatMultiplier = 1.18;
  }

  const perServingCalories = Math.round((totalCalories * tierMultiplier) / safeServings);
  const perServingProtein = Math.round(totalProtein / safeServings);
  const perServingCarbs = Math.round(totalCarbs / safeServings);
  const perServingFat = Math.round((totalFat * fatMultiplier) / safeServings);

  return {
    calories: Math.max(perServingCalories, 0),
    proteinG: Math.max(perServingProtein, 0),
    carbsG: Math.max(perServingCarbs, 0),
    fatG: Math.max(perServingFat, 0),
  };
}
