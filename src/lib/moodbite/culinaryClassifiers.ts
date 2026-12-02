import type { PantryItem } from "./types";
import { lookupLexiconCategory } from "./ingredientNormalizer";
import { resolveEnglishCanonicalIngredient } from "../i18n/culinaryDictionary";

// ============================================================================
// CULINARY ONTOLOGY CLASSIFIERS
// ============================================================================

export function isRawProtein(name: string): boolean {
  return /(chicken|beef|steak|pork|fish|salmon|tuna|cod|seafood|shrimp|turkey|duck|lamb|tofu|tempeh|chop|loin|breast|thigh)/i.test(
    name,
  );
}

export function isDenseVegetable(name: string): boolean {
  return /(carrot|onion|shallot|potato|sweet potato|broccoli|cauliflower|celery|cabbage|root|squash|turnip|beet|brussel)/i.test(
    name,
  );
}

export function isTenderOrLeafyVegetable(name: string): boolean {
  return /(spinach|kale|arugula|pea|herb|parsley|cilantro|basil|scallion|cherry tomato|lettuce)/i.test(
    name,
  );
}

export function isEggItem(name: string): boolean {
  const lower = (name || "").toLowerCase().trim();
  if (
    lower.includes("eggplant") ||
    lower.includes("aubergine") ||
    lower.includes("egg plant") ||
    lower.includes("egg noodle") ||
    lower.includes("egg roll") ||
    lower.includes("egg wrapper") ||
    lower.includes("egg roll wrapper") ||
    lower.includes("egg tofu")
  ) {
    return false;
  }
  return /\b(eggs?|egg whites?|egg yolks?)\b/i.test(lower);
}

export function detectSodiumHeavySource(pantry: PantryItem[]): string | null {
  const sodiumRegex =
    /(soy sauce|tamari|fish sauce|miso|broth|stock|parmesan|pecorino|feta|bacon|prosciutto|cured)/i;
  const match = pantry.find((p) => {
    const canonical = resolveEnglishCanonicalIngredient(p.name) || "";
    return sodiumRegex.test(`${p.name} ${canonical}`);
  });
  return match?.name || null;
}

export function isAromaticItem(name: string): boolean {
  const lower = (name || "").toLowerCase().trim();
  return /\b(garlic|black garlic|shallots?|scallions?|green onions?|spring onions?|onions?|red onion|yellow onion|white onion|leeks?|ginger|fresh ginger|chili|chilies|chilli|jalapeno|serrano|habanero|thai chili|lemongrass)\b/i.test(
    lower,
  );
}

export function isAcidItem(name: string): boolean {
  const lower = (name || "").toLowerCase().trim();
  return /\b(lemons?|lemon juice|limes?|lime juice|vinegars?|apple cider vinegar|red wine vinegar|white wine vinegar|balsamic vinegar|rice vinegar|white wine|dry white wine|red wine|cooking wine|sherry|mirin|tomato paste|citrus)\b/i.test(
    lower,
  );
}

export function isSauceItem(name: string): boolean {
  const lower = (name || "").toLowerCase().trim();
  return /\b(heavy cream|whipping cream|double cream|sour cream|cream|coconut milk|coconut cream|broth|chicken broth|beef broth|vegetable broth|bone broth|stock|chicken stock|beef stock|vegetable stock|canned tomatoes|diced tomatoes|crushed tomatoes|tomato sauce|passata|tomato puree|yogurt|greek yogurt|soy sauce|tamari|coconut aminos)\b/i.test(
    lower,
  );
}

export function isConcentratedSodiumSauce(name: string): boolean {
  const lower = (name || "").toLowerCase().trim();
  return /\b(soy sauce|tamari|fish sauce|coconut aminos|worcestershire|miso|oyster sauce|hoisin)\b/i.test(
    lower,
  );
}

export type CarbPhysicsType =
  "pasta_noodle" | "grain_absorption" | "tuber_root" | "bread_flatbread";

export function classifyCarbPhysics(name: string): CarbPhysicsType {
  const lower = (name || "").toLowerCase().trim();
  if (
    /\b(bread|toast|tortillas?|corn tortilla|flour tortilla|pita|naan|flatbread|baguette|roll|bun)\b/i.test(
      lower,
    )
  ) {
    return "bread_flatbread";
  }
  if (
    /\b(potato|potatoes|sweet potato|sweet potatoes|russet|yukon gold|yam|yams|taro|cassava|yuca)\b/i.test(
      lower,
    )
  ) {
    return "tuber_root";
  }
  if (
    /\b(rice|jasmine rice|basmati rice|brown rice|white rice|sushi rice|quinoa|couscous|farro|barley|oats?|polenta|grits|millet|bulgur|buckwheat)\b/i.test(
      lower,
    )
  ) {
    return "grain_absorption";
  }
  return "pasta_noodle";
}

export function isWholeSliceableProtein(name: string): boolean {
  const lower = (name || "").toLowerCase().trim();
  if (isEggItem(lower)) return false;
  if (
    /\b(ground|mince|minced|meatball|sausage|crumble|beans?|black beans?|pinto beans?|kidney beans?|chickpeas?|lentils?|edamame|peas?|shrimp|prawns?|scallops?|tofu|tempeh|paneer|halloumi|canned|flaked|bacon|lardon|pancetta)\b/i.test(
      lower,
    )
  ) {
    return false;
  }
  return /\b(chicken|beef|steak|sirloin|ribeye|flank|pork|chop|loin|tenderloin|turkey|duck|lamb|salmon|fish|cod|halibut|trout|fillet|breast|thigh)\b/i.test(
    lower,
  );
}

export function isFatItem(name: string): boolean {
  const lower = (name || "").toLowerCase().trim();
  return /\b(butter|unsalted butter|salted butter|olive oil|extra virgin olive oil|sesame oil|toasted sesame oil|ghee|coconut oil|avocado oil|canola oil|vegetable oil|cooking oil|lard|duck fat)\b/i.test(
    lower,
  );
}

export function isAccentItem(name: string): boolean {
  const lower = (name || "").toLowerCase().trim();
  if (/\b(halloumi|paneer)\b/i.test(lower)) return false;
  return /\b(cheese|cheeses|grated cheese|shredded cheese|parsley|fresh parsley|cilantro|fresh cilantro|coriander|basil|fresh basil|chives|thyme|fresh thyme|rosemary|oregano|mint|dill|tarragon|parmesan|parmigiano|pecorino|feta|cotija|goat cheese|cheddar|mozzarella|pine nuts|walnuts|almonds|slivered almonds|peanuts|cashews|sesame seeds|toasted sesame seeds|pumpkin seeds|sunflower seeds|microgreens|chili flakes|red pepper flakes|flaky salt)\b/i.test(
    lower,
  );
}

export function isProteinItem(name: string): boolean {
  if (isEggItem(name)) return true;
  const lower = (name || "").toLowerCase().trim();
  if (/egg/i.test(lower) && !isEggItem(lower)) return false;
  if (
    /\b(chicken|beef|steak|pork|fish|salmon|meat|meatball|tofu|beans?|black beans?|pinto beans?|kidney beans?|chickpeas?|lentils?|shrimp|prawns?|scallops?|turkey|duck|lamb|bacon|sausage|kielbasa|halloumi|paneer|tempeh|tuna|cod|tilapia|halibut|seafood|edamame)\b/i.test(
      lower,
    )
  ) {
    return true;
  }
  const cat = lookupLexiconCategory(name);
  return Boolean(cat && ["poultry", "meat", "seafood", "plant_protein", "legumes"].includes(cat));
}

export function isCarbItem(name: string): boolean {
  const lower = (name || "").toLowerCase().trim();
  if (
    /\b(pasta|spaghetti|macaroni|penne|rigatoni|fettuccine|fusilli|linguine|rotini|farfalle|noodles?|ramen|soba|udon|rice|jasmine rice|basmati rice|brown rice|white rice|sushi rice|potatoes?|sweet potatoes?|russet potato|yukon gold|bread|toast|tortillas?|corn tortilla|flour tortilla|pita|naan|couscous|quinoa|polenta|gnocchi|farro|orzo|oats?|grits)\b/i.test(
      lower,
    )
  ) {
    return true;
  }
  const cat = lookupLexiconCategory(name);
  return Boolean(cat && ["grain", "bakery"].includes(cat));
}

export function isVegItem(name: string): boolean {
  const lower = (name || "").toLowerCase().trim();
  if (isCarbItem(name) || isAromaticItem(name)) return false;
  if (
    /\b(tomatoes?|spinach|carrots?|broccoli|broccolini|peppers?|bell peppers?|mushrooms?|zucchini|cabbage|napa cabbage|bok choy|asparagus|arugula|peas?|kale|brussel sprouts?|celery|cucumbers?|eggplant|aubergine|squash|cauliflower|green beans?|snap peas?|corn|sweet corn|cherry tomatoes?)\b/i.test(
      lower,
    )
  ) {
    return true;
  }
  const cat = lookupLexiconCategory(name);
  return cat === "produce";
}

export function cleanStr(val: string): string {
  return (val || "")
    .replace(/[*_]/g, "")
    .replace(/[\n\r]+/g, " ")
    .trim();
}
