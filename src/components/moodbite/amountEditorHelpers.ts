export const COMMON_PRESETS = [
  "100g",
  "200g",
  "250g",
  "500g",
  "1 pc",
  "2 pcs",
  "1 can",
  "1 bunch",
  "to taste",
];

export const CATEGORY_PRESETS = {
  eggs: ["1 egg", "2 eggs", "4 eggs", "6 eggs", "1 pc", "2 pcs"],
  liquids_dairy: ["2 tbsp", "1/2 cup", "1 cup", "200g", "250ml", "1 can"],
  proteins: ["150g", "250g", "350g", "500g", "1 lb", "1 can"],
  produce_greens: ["1 head", "1 bunch", "100g", "200g", "1 pc", "2 pcs"],
  seasonings: ["pinch", "to taste", "1 tsp", "1 tbsp"],
  carbs_grains: ["100g", "200g", "250g", "500g", "1 cup", "1 pc"],
} as const;

/**
 * Derives smart, category-aware portion/quantity presets based on ingredient name & category.
 */
export function getCategoryAwarePresets(itemName: string, category?: string): string[] {
  if (!itemName) return [...COMMON_PRESETS];
  const lower = itemName.toLowerCase().trim();
  const lowerCat = (category || "").toLowerCase().trim();

  // 1. Explicit distinct produce and grain collision guards (prevents false positive egg/butter routing)
  if (
    lower.includes("egg noodle") ||
    lower.includes("egg roll") ||
    lower.includes("egg wrapper") ||
    lower.includes("rice noodle") ||
    lower.includes("rice paper")
  ) {
    return [...CATEGORY_PRESETS.carbs_grains];
  }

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
    return [...CATEGORY_PRESETS.produce_greens];
  }

  if (lower.includes("butter bean")) {
    return [...CATEGORY_PRESETS.proteins];
  }

  if (lower.includes("egg tofu")) {
    return [...CATEGORY_PRESETS.proteins];
  }

  // 2. Eggs
  if (/\beggs?\b/i.test(lower) || /\begg (white|yolk)s?\b/i.test(lower)) {
    return [...CATEGORY_PRESETS.eggs];
  }

  // 3. Seasonings & Spices
  if (
    lowerCat === "seasoning" ||
    lowerCat === "spice" ||
    /\b(salt|pepper|paprika|cumin|oregano|thyme|rosemary|chili|cinnamon|turmeric|spice|seasoning|garlic powder|onion powder)\b/i.test(
      lower,
    )
  ) {
    return [...CATEGORY_PRESETS.seasonings];
  }

  // 4. Liquids & Dairy & Pantry Staples (heavy cream, milk, oils, sauces, broth, butter)
  if (
    lowerCat === "dairy" ||
    lowerCat === "liquid" ||
    lowerCat === "sauces" ||
    lowerCat === "staples" ||
    lowerCat === "pantry" ||
    /\b(heavy cream|cream|milk|butter|ghee|yogurt|sour cream|parmesan|cheddar|mozzarella|cheese|olive oil|vegetable oil|oil|broth|stock|vinegar|soy sauce|sauce|mayo|mayonnaise|water|honey)\b/i.test(
      lower,
    )
  ) {
    return [...CATEGORY_PRESETS.liquids_dairy];
  }

  // 5. Proteins (chicken, beef, pork, fish, tofu, beans)
  if (
    lowerCat === "protein" ||
    /\b(chicken|beef|steak|pork|bacon|salmon|fish|tuna|shrimp|prawn|tofu|lamb|turkey|sausage|sausages|meat|ground beef|beans|black beans|chickpeas|lentils|edamame)\b/i.test(
      lower,
    )
  ) {
    return [...CATEGORY_PRESETS.proteins];
  }

  // 6. Produce / Veggies & Greens
  if (
    lowerCat === "veggies" ||
    lowerCat === "produce" ||
    /\b(spinach|kale|lettuce|greens|herb|herbs|parsley|cilantro|basil|onion|onions|garlic|tomato|tomatoes|bell pepper|peppers|broccoli|carrot|carrots|celery|mushroom|mushrooms|zucchini|cucumber|cabbage|cauliflower|avocado|lemon|lime|ginger)\b/i.test(
      lower,
    )
  ) {
    return [...CATEGORY_PRESETS.produce_greens];
  }

  // 7. Carbs & Grains
  if (
    lowerCat === "carbs" ||
    lowerCat === "grains" ||
    /\b(rice|pasta|noodle|noodles|spaghetti|penne|fusilli|ramen|udon|vermicelli|potato|potatoes|sweet potato|bread|toast|tortilla|tortillas|oat|oats|oatmeal|flour|quinoa|couscous|buckwheat|bagel)\b/i.test(
      lower,
    )
  ) {
    return [...CATEGORY_PRESETS.carbs_grains];
  }

  return [...COMMON_PRESETS];
}
