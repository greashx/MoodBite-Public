import type { PantryItem } from "@/lib/moodbite/types";
import { classifyIngredient } from "@/lib/moodbite/ingredientNormalizer";

export type StapleCategoryType = "protein" | "veggies" | "carbs" | "staples";

export interface CommonStaple {
  name: string;
  emoji: string;
  category: StapleCategoryType;
}

export interface StapleCategoryMeta {
  id: StapleCategoryType;
  label: string;
  emoji: string;
  accentBg: string;
  accentBorder: string;
  accentText: string;
  accentBadge: string;
  description: string;
}

export const STAPLE_CATEGORIES: StapleCategoryMeta[] = [
  {
    id: "protein",
    label: "Proteins",
    emoji: "🍗",
    accentBg: "from-primary/10 to-amber-600/10 hover:from-primary/15 hover:to-amber-600/15",
    accentBorder: "border-primary/25 hover:border-primary/45",
    accentText: "text-primary",
    accentBadge: "bg-primary/15 text-primary",
    description: "Chicken, Beef, Eggs, Tofu...",
  },
  {
    id: "veggies",
    label: "Veggies & Greens",
    emoji: "🥬",
    accentBg:
      "from-emerald-700/10 to-emerald-600/10 hover:from-emerald-700/15 hover:to-emerald-600/15",
    accentBorder: "border-emerald-700/25 hover:border-emerald-700/45",
    accentText: "text-emerald-800 dark:text-emerald-300",
    accentBadge: "bg-emerald-700/15 text-emerald-900 dark:text-emerald-200",
    description: "Onion, Garlic, Spinach...",
  },
  {
    id: "carbs",
    label: "Carbs & Grains",
    emoji: "🍚",
    accentBg: "from-amber-600/10 to-stone-500/10 hover:from-amber-600/15 hover:to-stone-500/15",
    accentBorder: "border-amber-600/25 hover:border-amber-600/45",
    accentText: "text-amber-900 dark:text-amber-200",
    accentBadge: "bg-amber-600/15 text-amber-900 dark:text-amber-200",
    description: "Rice, Pasta, Potatoes...",
  },
  {
    id: "staples",
    label: "Dairy & Cheese",
    emoji: "🧀",
    accentBg: "from-stone-500/10 to-stone-400/10 hover:from-stone-500/15 hover:to-stone-400/15",
    accentBorder: "border-stone-400/30 hover:border-stone-500/50",
    accentText: "text-stone-700 dark:text-stone-300",
    accentBadge: "bg-stone-500/15 text-stone-800 dark:text-stone-200",
    description: "Cheese, Milk, Butter, Yogurt...",
  },
];

export const COMMON_STAPLES: CommonStaple[] = [
  // Proteins (12)
  { name: "Chicken Breast", emoji: "🍗", category: "protein" },
  { name: "Ground Beef", emoji: "🥩", category: "protein" },
  { name: "Eggs", emoji: "🥚", category: "protein" },
  { name: "Salmon", emoji: "🐟", category: "protein" },
  { name: "Bacon", emoji: "🥓", category: "protein" },
  { name: "Pork Chops", emoji: "🥩", category: "protein" },
  { name: "Tofu", emoji: "🌱", category: "protein" },
  { name: "Canned Tuna", emoji: "🐟", category: "protein" },
  { name: "Shrimp", emoji: "🦐", category: "protein" },
  { name: "Sausages", emoji: "🌭", category: "protein" },
  { name: "Black Beans", emoji: "🫘", category: "protein" },
  { name: "Chickpeas", emoji: "🧆", category: "protein" },

  // Veggies & Greens (12)
  { name: "Onion", emoji: "🧅", category: "veggies" },
  { name: "Garlic", emoji: "🧄", category: "veggies" },
  { name: "Spinach", emoji: "🥬", category: "veggies" },
  { name: "Bell Peppers", emoji: "🫑", category: "veggies" },
  { name: "Broccoli", emoji: "🥦", category: "veggies" },
  { name: "Carrots", emoji: "🥕", category: "veggies" },
  { name: "Tomatoes", emoji: "🍅", category: "veggies" },
  { name: "Canned Tomatoes", emoji: "🥫", category: "veggies" },
  { name: "Mushrooms", emoji: "🍄", category: "veggies" },
  { name: "Zucchini", emoji: "🥒", category: "veggies" },
  { name: "Green Onions", emoji: "🌱", category: "veggies" },
  { name: "Avocado", emoji: "🥑", category: "veggies" },

  // Carbs & Grains (10)
  { name: "Rice", emoji: "🍚", category: "carbs" },
  { name: "Pasta & Noodles", emoji: "🍝", category: "carbs" },
  { name: "Potatoes", emoji: "🥔", category: "carbs" },
  { name: "Bread", emoji: "🍞", category: "carbs" },
  { name: "Buckwheat", emoji: "🌾", category: "carbs" },
  { name: "Tortillas", emoji: "🫓", category: "carbs" },
  { name: "Oats", emoji: "🥣", category: "carbs" },
  { name: "Sweet Potatoes", emoji: "🍠", category: "carbs" },
  { name: "Quinoa", emoji: "🌾", category: "carbs" },
  { name: "Couscous", emoji: "🍲", category: "carbs" },

  // Dairy & Pantry (10)
  { name: "Cheese", emoji: "🧀", category: "staples" },
  { name: "Butter", emoji: "🧈", category: "staples" },
  { name: "Milk", emoji: "🥛", category: "staples" },
  { name: "Heavy Cream", emoji: "🥛", category: "staples" },
  { name: "Soy Sauce", emoji: "🥢", category: "staples" },
  { name: "Olive Oil", emoji: "🫒", category: "staples" },
  { name: "Mayo", emoji: "🥚", category: "staples" },
  { name: "Tomato Paste", emoji: "🥫", category: "staples" },
  { name: "Broth", emoji: "🍲", category: "staples" },
  { name: "Mustard", emoji: "🟡", category: "staples" },
];

function hasWordBoundaryMatch(text: string, word: string): boolean {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-zA-Z0-9])${escaped}(?:$|[^a-zA-Z0-9])`, "i").test(text);
}

export function isDistinctProduceCollision(itemName: string, stapleName: string): boolean {
  const normItem = itemName.trim().toLowerCase();
  const normStaple = stapleName.trim().toLowerCase();

  const checkOneWay = (item: string, staple: string) => {
    // 1. Egg / Eggs vs Eggplant, Aubergine, Egg noodles, Egg roll wrappers, Egg tofu
    if (
      (staple === "eggs" || staple === "egg") &&
      (item.includes("eggplant") ||
        item.includes("aubergine") ||
        item.includes("egg plant") ||
        item.includes("egg noodle") ||
        item.includes("egg roll") ||
        item.includes("egg wrapper") ||
        item.includes("egg tofu"))
    ) {
      return true;
    }

    // 2. Butter vs Butternut squash, Butterhead/Butter lettuce, Butter beans, Buttercup squash, and Nut/Seed/Fruit butters
    if (staple === "butter") {
      if (
        item.includes("butternut") ||
        item.includes("butter lettuce") ||
        item.includes("butterhead") ||
        item.includes("butter bean") ||
        item.includes("butterbean") ||
        item.includes("buttercup")
      ) {
        return true;
      }
      if (
        item.includes("peanut butter") ||
        item.includes("almond butter") ||
        item.includes("cashew butter") ||
        item.includes("walnut butter") ||
        item.includes("pecan butter") ||
        item.includes("pistachio butter") ||
        item.includes("hazelnut butter") ||
        item.includes("macadamia butter") ||
        item.includes("sunflower butter") ||
        item.includes("pumpkin butter") ||
        item.includes("seed butter") ||
        item.includes("apple butter") ||
        item.includes("cookie butter") ||
        item.includes("cocoa butter") ||
        item.includes("cacao butter") ||
        item.includes("shea butter") ||
        item.includes("body butter")
      ) {
        return true;
      }
    }

    // 3. Rice vs Cauliflower rice, Broccoli rice, Cabbage rice, Konjac/Shirataki rice, Rice vinegar, Rice noodles, Rice paper, Rice wine, Rice flour, Rice milk
    if (staple === "rice") {
      if (
        item.includes("cauliflower rice") ||
        item.includes("broccoli rice") ||
        item.includes("cabbage rice") ||
        item.includes("palmini rice") ||
        item.includes("konjac rice") ||
        item.includes("shirataki rice") ||
        item.includes("miracle rice")
      ) {
        return true;
      }
      if (
        item.includes("rice vinegar") ||
        item.includes("rice wine") ||
        item.includes("rice noodle") ||
        item.includes("rice vermicelli") ||
        item.includes("rice paper") ||
        item.includes("rice flour") ||
        item.includes("rice milk")
      ) {
        return true;
      }
    }

    return false;
  };

  return checkOneWay(normItem, normStaple) || checkOneWay(normStaple, normItem);
}

export function matchesStaple(itemName: string, stapleName: string): boolean {
  const normItem = itemName.trim().toLowerCase();
  const normStaple = stapleName.trim().toLowerCase();
  if (normItem === normStaple) return true;

  // Explicit distinct produce collision guards
  if (isDistinctProduceCollision(normItem, normStaple)) return false;

  // Simple plural / singular variations
  if (normItem + "s" === normStaple || normStaple + "s" === normItem) return true;
  if (normItem + "es" === normStaple || normStaple + "es" === normItem) return true;

  // Canonical classification comparison
  try {
    const itemClass = classifyIngredient(normItem);
    const stapleClass = classifyIngredient(normStaple);
    const itemCanon = (itemClass.canonicalName || normItem).toLowerCase();
    const stapleCanon = (stapleClass.canonicalName || normStaple).toLowerCase();

    if (itemCanon === stapleCanon && !isDistinctProduceCollision(itemCanon, stapleCanon))
      return true;
    if (
      (itemCanon === normStaple || stapleCanon === normItem) &&
      !isDistinctProduceCollision(itemCanon, normStaple)
    )
      return true;
    if (
      (itemCanon + "s" === stapleCanon || stapleCanon + "s" === itemCanon) &&
      !isDistinctProduceCollision(itemCanon, stapleCanon)
    )
      return true;
  } catch {
    // Ignore normalization error
  }

  // Key staple semantic synonyms & guarded matching with word boundaries
  if (
    normStaple === "chicken breast" &&
    (normItem === "chicken" ||
      hasWordBoundaryMatch(normItem, "chicken breast") ||
      normItem === "chicken breasts")
  )
    return true;
  if (
    normStaple === "ground beef" &&
    (hasWordBoundaryMatch(normItem, "beef") ||
      hasWordBoundaryMatch(normItem, "mince") ||
      normItem === "ground beef")
  )
    return true;
  if (
    normStaple === "eggs" &&
    (normItem === "egg" ||
      normItem === "eggs" ||
      hasWordBoundaryMatch(normItem, "egg") ||
      hasWordBoundaryMatch(normItem, "eggs"))
  )
    return true;
  if (
    normStaple === "canned tuna" &&
    (normItem === "tuna" || hasWordBoundaryMatch(normItem, "tuna"))
  )
    return true;
  if (
    normStaple === "black beans" &&
    (normItem === "black bean" ||
      hasWordBoundaryMatch(normItem, "black bean") ||
      hasWordBoundaryMatch(normItem, "black beans"))
  )
    return true;
  if (
    normStaple === "chickpeas" &&
    (hasWordBoundaryMatch(normItem, "chickpea") ||
      hasWordBoundaryMatch(normItem, "chickpeas") ||
      hasWordBoundaryMatch(normItem, "garbanzo"))
  )
    return true;
  if (
    normStaple === "pork chops" &&
    (hasWordBoundaryMatch(normItem, "pork") ||
      hasWordBoundaryMatch(normItem, "chop") ||
      hasWordBoundaryMatch(normItem, "chops"))
  )
    return true;
  if (
    normStaple === "shrimp" &&
    (hasWordBoundaryMatch(normItem, "shrimp") ||
      hasWordBoundaryMatch(normItem, "prawn") ||
      hasWordBoundaryMatch(normItem, "prawns"))
  )
    return true;
  if (
    normStaple === "sausages" &&
    (normItem === "sausage" ||
      hasWordBoundaryMatch(normItem, "sausage") ||
      hasWordBoundaryMatch(normItem, "sausages"))
  )
    return true;

  if (
    normStaple === "canned tomatoes" &&
    (normItem === "canned tomato" ||
      normItem === "diced tomatoes" ||
      hasWordBoundaryMatch(normItem, "canned tomato"))
  )
    return true;
  if (
    normStaple === "tomatoes" &&
    !normItem.includes("canned") &&
    !normItem.includes("paste") &&
    (normItem === "tomato" ||
      hasWordBoundaryMatch(normItem, "tomato") ||
      hasWordBoundaryMatch(normItem, "tomatoes"))
  )
    return true;
  if (normStaple === "tomato paste" && hasWordBoundaryMatch(normItem, "paste")) return true;
  if (
    normStaple === "green onions" &&
    (hasWordBoundaryMatch(normItem, "scallion") ||
      hasWordBoundaryMatch(normItem, "scallions") ||
      hasWordBoundaryMatch(normItem, "spring onion") ||
      hasWordBoundaryMatch(normItem, "green onion"))
  )
    return true;
  if (
    normStaple === "bell peppers" &&
    (hasWordBoundaryMatch(normItem, "bell pepper") ||
      (hasWordBoundaryMatch(normItem, "pepper") && !normItem.includes("black pepper")))
  )
    return true;

  // Potatoes vs Sweet Potatoes guard
  if (normStaple === "sweet potatoes" && hasWordBoundaryMatch(normItem, "sweet potato"))
    return true;
  if (
    normStaple === "potatoes" &&
    !normItem.includes("sweet") &&
    (normItem === "potato" ||
      hasWordBoundaryMatch(normItem, "potato") ||
      hasWordBoundaryMatch(normItem, "potatoes"))
  )
    return true;

  if (
    (normStaple === "pasta & noodles" || normStaple === "pasta" || normStaple === "noodles") &&
    (hasWordBoundaryMatch(normItem, "pasta") ||
      hasWordBoundaryMatch(normItem, "noodle") ||
      hasWordBoundaryMatch(normItem, "noodles") ||
      hasWordBoundaryMatch(normItem, "spaghetti") ||
      hasWordBoundaryMatch(normItem, "penne") ||
      hasWordBoundaryMatch(normItem, "macaroni") ||
      hasWordBoundaryMatch(normItem, "fusilli") ||
      hasWordBoundaryMatch(normItem, "ramen") ||
      hasWordBoundaryMatch(normItem, "udon") ||
      hasWordBoundaryMatch(normItem, "vermicelli"))
  )
    return true;
  if (
    normStaple === "buckwheat" &&
    (hasWordBoundaryMatch(normItem, "buckwheat") ||
      hasWordBoundaryMatch(normItem, "kasha") ||
      hasWordBoundaryMatch(normItem, "grechka") ||
      hasWordBoundaryMatch(normItem, "soba"))
  )
    return true;
  if (normStaple === "rice" && hasWordBoundaryMatch(normItem, "rice")) return true;
  if (
    normStaple === "bread" &&
    (normItem === "toast" ||
      hasWordBoundaryMatch(normItem, "sourdough") ||
      hasWordBoundaryMatch(normItem, "bread"))
  )
    return true;
  if (
    normStaple === "tortillas" &&
    (hasWordBoundaryMatch(normItem, "tortilla") ||
      hasWordBoundaryMatch(normItem, "wrap") ||
      hasWordBoundaryMatch(normItem, "tortillas") ||
      hasWordBoundaryMatch(normItem, "wraps"))
  )
    return true;
  if (
    normStaple === "oats" &&
    (hasWordBoundaryMatch(normItem, "oat") ||
      hasWordBoundaryMatch(normItem, "oats") ||
      hasWordBoundaryMatch(normItem, "oatmeal"))
  )
    return true;

  if (normStaple === "butter" && hasWordBoundaryMatch(normItem, "butter")) return true;
  if (normStaple === "cheese" && hasWordBoundaryMatch(normItem, "cheese")) return true;
  if (
    normStaple === "heavy cream" &&
    (hasWordBoundaryMatch(normItem, "heavy cream") ||
      hasWordBoundaryMatch(normItem, "double cream") ||
      normItem === "cream")
  )
    return true;
  if (
    normStaple === "broth" &&
    (hasWordBoundaryMatch(normItem, "broth") ||
      hasWordBoundaryMatch(normItem, "stock") ||
      hasWordBoundaryMatch(normItem, "bouillon"))
  )
    return true;
  if (
    normStaple === "olive oil" &&
    (normItem === "oil" || hasWordBoundaryMatch(normItem, "olive oil"))
  )
    return true;
  if (normStaple === "soy sauce" && hasWordBoundaryMatch(normItem, "soy sauce")) return true;
  if (
    normStaple === "mayo" &&
    (normItem === "mayo" || hasWordBoundaryMatch(normItem, "mayonnaise"))
  )
    return true;

  return false;
}

export function getIngredientPantryCategory(itemName: string): StapleCategoryType {
  if (!itemName) return "staples";
  const lower = itemName.toLowerCase().trim();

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
    return "veggies";
  }

  if (
    lower.includes("egg noodle") ||
    lower.includes("egg roll") ||
    lower.includes("egg wrapper") ||
    lower.includes("rice noodle") ||
    lower.includes("rice paper")
  ) {
    return "carbs";
  }

  if (lower.includes("butter bean")) {
    return "protein";
  }

  // 1. Direct or synonym match in COMMON_STAPLES
  const matchedStaple = COMMON_STAPLES.find((s) => matchesStaple(lower, s.name));
  if (matchedStaple) {
    return matchedStaple.category;
  }

  // 2. Proteins: Eggs & Poultry & Meat & Seafood & Plant Protein
  if (
    /\b(chicken|poultry|turkey|duck|beef|steak|pork|bacon|pancetta|prosciutto|ham|sausage|sausages|lamb|veal|meat|mince|ground beef|ground chicken|ground turkey|ground pork|salmon|tuna|cod|halibut|trout|tilapia|sea bass|snapper|haddock|sardine|anchovy|mackerel|shrimp|prawn|crab|lobster|seafood|fish|tofu|tempeh|seitan|edamame|beans|black beans|kidney beans|chickpeas|garbanzo|lentils|eggs?|egg white|egg yolk)\b/i.test(
      lower,
    )
  ) {
    return "protein";
  }

  // 3. Veggies & Greens
  if (
    /\b(onion|garlic|shallot|leek|chive|tomato|tomatoes|cherry tomato|bell pepper|peppers|jalapeno|chili|broccoli|cauliflower|cabbage|brussels sprouts|spinach|kale|lettuce|arugula|zucchini|cucumber|carrot|celery|mushroom|mushrooms|asparagus|green beans|corn|eggplant|aubergine|squash|pumpkin|beet|radish|ginger|basil|cilantro|parsley|rosemary|thyme|dill|mint|oregano|avocado|peas)\b/i.test(
      lower,
    )
  ) {
    return "veggies";
  }

  // 4. Carbs & Grains
  if (
    /\b(rice|pasta|noodle|noodles|spaghetti|penne|macaroni|fusilli|ramen|udon|vermicelli|buckwheat|kasha|grechka|soba|bread|toast|sourdough|tortilla|tortillas|wrap|wraps|oat|oats|oatmeal|potato|potatoes|sweet potato|sweet potatoes|quinoa|couscous|barley|flour|cornmeal|polenta|bagel|croissant|bun|crackers)\b/i.test(
      lower,
    )
  ) {
    return "carbs";
  }

  // 5. Default: Dairy & Pantry Staples
  return "staples";
}

export interface CategorizedPantryItem {
  item: PantryItem;
  index: number;
}

export function groupPantryItemsByCategory(
  items: PantryItem[],
): Record<StapleCategoryType, CategorizedPantryItem[]> {
  const groups: Record<StapleCategoryType, CategorizedPantryItem[]> = {
    protein: [],
    veggies: [],
    carbs: [],
    staples: [],
  };

  items.forEach((item, index) => {
    const category = getIngredientPantryCategory(item.name);
    groups[category].push({ item, index });
  });

  return groups;
}
