import { auditIngredientsForAllergens } from "./allergenSafety";

/**
 * Common culinary substitution dictionary.
 * Provides sensible fallback substitutes when the LLM returns empty arrays.
 * Keys are lowercase ingredient names; values are 1-3 realistic kitchen alternatives.
 */

const COMMON_SUBSTITUTES: Record<string, string[]> = {
  // Cheeses
  parmesan: ["Pecorino Romano", "Grana Padano", "Nutritional Yeast"],
  "pecorino romano": ["Parmesan", "Grana Padano", "Aged Asiago"],
  mozzarella: ["Provolone", "Monterey Jack", "Ricotta"],
  cheddar: ["Gruyère", "Gouda", "Monterey Jack"],
  feta: ["Goat Cheese", "Ricotta Salata", "Queso Fresco"],
  "cream cheese": ["Mascarpone", "Ricotta", "Greek Yogurt"],
  "goat cheese": ["Feta", "Cream Cheese", "Ricotta"],
  gruyère: ["Swiss Cheese", "Emmental", "Comté"],
  ricotta: ["Cottage Cheese", "Mascarpone", "Cream Cheese"],

  // Fats & Oils
  butter: ["Olive Oil", "Coconut Oil", "Ghee"],
  "olive oil": ["Cooking Oil", "Avocado Oil", "Butter"],
  "cooking oil": ["Olive Oil", "Avocado Oil", "Butter"],
  "vegetable oil": ["Canola Oil", "Sunflower Oil", "Olive Oil"],
  "coconut oil": ["Butter", "Olive Oil", "Ghee"],
  "sesame oil": ["Peanut Oil", "Chili Oil", "Olive Oil"],
  ghee: ["Clarified Butter", "Butter", "Coconut Oil"],

  // Dairy & Cream
  "heavy cream": ["Coconut Cream", "Cashew Cream", "Evaporated Milk"],
  "sour cream": ["Greek Yogurt", "Crème Fraîche", "Cottage Cheese"],
  milk: ["Oat Milk", "Almond Milk", "Coconut Milk"],
  yogurt: ["Sour Cream", "Buttermilk", "Coconut Yogurt"],
  "greek yogurt": ["Sour Cream", "Regular Yogurt", "Crème Fraîche"],
  buttermilk: ["Milk + Lemon Juice", "Yogurt + Water", "Sour Cream + Water"],
  cream: ["Half-and-Half", "Coconut Cream", "Evaporated Milk"],

  // Proteins
  "chicken breast": ["Turkey Breast", "Pork Loin", "Tofu"],
  "chicken thigh": ["Turkey Thigh", "Pork Shoulder", "Tempeh"],
  chicken: ["Turkey", "Pork", "Tofu"],
  "ground beef": ["Ground Turkey", "Ground Pork", "Plant-Based Mince"],
  "ground turkey": ["Ground Chicken", "Ground Pork", "Ground Beef"],
  beef: ["Pork", "Lamb", "Mushrooms"],
  pork: ["Chicken", "Turkey", "Tempeh"],
  lamb: ["Beef", "Pork", "Mushrooms"],
  salmon: ["Trout", "Arctic Char", "Cod"],
  shrimp: ["Prawns", "Scallops", "White Fish"],
  cod: ["Haddock", "Halibut", "Tilapia"],
  tuna: ["Salmon", "Mackerel", "Swordfish"],
  tofu: ["Tempeh", "Paneer", "Chickpeas"],
  tempeh: ["Tofu", "Seitan", "Chickpeas"],
  eggs: ["Tofu Scramble", "Chickpea Flour + Water", "Flax Egg"],
  egg: ["Tofu Scramble", "Chickpea Flour + Water", "Flax Egg"],
  bacon: ["Pancetta", "Turkey Bacon", "Smoked Paprika + Oil"],

  // Grains & Starches
  pasta: ["Rice Noodles", "Egg Noodles", "Couscous"],
  rice: ["Quinoa", "Couscous", "Bulgur"],
  quinoa: ["Rice", "Bulgur", "Couscous"],
  bread: ["Tortilla", "Naan", "Pita"],
  flour: ["Almond Flour", "Oat Flour", "Cornstarch"],
  cornstarch: ["Arrowroot Powder", "Flour", "Potato Starch"],
  potatoes: ["Sweet Potatoes", "Cauliflower", "Turnips"],
  potato: ["Sweet Potato", "Cauliflower", "Turnip"],
  "sweet potatoes": ["Butternut Squash", "Regular Potato", "Pumpkin"],
  "sweet potato": ["Butternut Squash", "Regular Potato", "Pumpkin"],
  noodles: ["Rice Noodles", "Pasta", "Zucchini Noodles"],
  couscous: ["Quinoa", "Bulgur", "Orzo"],

  // Vegetables
  onion: ["Shallot", "Leek", "Scallion"],
  garlic: ["Garlic Powder", "Shallot", "Ginger"],
  ginger: ["Galangal", "Ground Ginger", "Lemongrass"],
  "bell pepper": ["Poblano Pepper", "Banana Pepper", "Zucchini"],
  tomato: ["Canned Tomatoes", "Roasted Red Pepper", "Sun-Dried Tomatoes"],
  tomatoes: ["Canned Tomatoes", "Roasted Red Peppers", "Sun-Dried Tomatoes"],
  spinach: ["Kale", "Swiss Chard", "Arugula"],
  kale: ["Spinach", "Collard Greens", "Swiss Chard"],
  broccoli: ["Cauliflower", "Broccolini", "Green Beans"],
  cauliflower: ["Broccoli", "Potatoes", "Turnips"],
  zucchini: ["Yellow Squash", "Eggplant", "Cucumber"],
  eggplant: ["Zucchini", "Portobello Mushroom", "Sweet Potato"],
  mushrooms: ["Zucchini", "Eggplant", "Sun-Dried Tomatoes"],
  mushroom: ["Zucchini", "Eggplant", "Sun-Dried Tomatoes"],
  celery: ["Fennel", "Bok Choy Stems", "Green Beans"],
  carrot: ["Parsnip", "Sweet Potato", "Butternut Squash"],
  carrots: ["Parsnips", "Sweet Potatoes", "Butternut Squash"],
  cabbage: ["Brussels Sprouts", "Bok Choy", "Kale"],
  corn: ["Peas", "Edamame", "Diced Zucchini"],
  peas: ["Edamame", "Green Beans", "Corn"],
  "green beans": ["Asparagus", "Snap Peas", "Broccoli"],
  asparagus: ["Green Beans", "Broccolini", "Snap Peas"],
  avocado: ["Greek Yogurt", "Hummus", "Mashed Banana"],
  cucumber: ["Zucchini", "Celery", "Jicama"],
  lettuce: ["Spinach", "Arugula", "Cabbage"],

  // Aromatics & Herbs
  basil: ["Oregano", "Parsley", "Cilantro"],
  cilantro: ["Parsley", "Thai Basil", "Dill"],
  parsley: ["Cilantro", "Chives", "Basil"],
  rosemary: ["Thyme", "Oregano", "Sage"],
  thyme: ["Rosemary", "Oregano", "Marjoram"],
  oregano: ["Basil", "Thyme", "Marjoram"],
  dill: ["Fennel Fronds", "Tarragon", "Parsley"],
  mint: ["Basil", "Cilantro", "Parsley"],
  chives: ["Green Onion Tops", "Leek Greens", "Parsley"],
  lemongrass: ["Lemon Zest", "Ginger", "Lime Zest"],
  scallion: ["Chives", "Shallot", "Leek"],
  scallions: ["Chives", "Shallot", "Leek"],
  shallot: ["Red Onion", "Scallion", "Leek"],

  // Condiments & Sauces
  "soy sauce": ["Tamari", "Coconut Aminos", "Liquid Aminos"],
  "fish sauce": ["Soy Sauce + Lime", "Worcestershire Sauce", "Miso Paste"],
  "worcestershire sauce": ["Soy Sauce", "Balsamic Vinegar", "Fish Sauce"],
  "hot sauce": ["Chili Flakes", "Sriracha", "Cayenne Pepper"],
  sriracha: ["Hot Sauce", "Sambal Oelek", "Gochujang"],
  ketchup: ["Tomato Paste + Vinegar", "BBQ Sauce", "Salsa"],
  mustard: ["Dijon Mustard", "Horseradish", "Wasabi"],
  "dijon mustard": ["Yellow Mustard", "Whole Grain Mustard", "Horseradish"],
  mayonnaise: ["Greek Yogurt", "Aioli", "Sour Cream"],
  "tomato paste": ["Tomato Sauce (reduced)", "Sun-Dried Tomato Paste", "Ketchup"],
  "miso paste": ["Soy Sauce", "Tahini", "Vegetable Bouillon"],

  // Acids & Vinegars
  "lemon juice": ["Lime Juice", "White Wine Vinegar", "Apple Cider Vinegar"],
  lemon: ["Lime", "White Wine Vinegar", "Orange"],
  "lime juice": ["Lemon Juice", "Rice Vinegar", "White Wine Vinegar"],
  lime: ["Lemon", "Rice Vinegar", "Grapefruit"],
  vinegar: ["Lemon Juice", "Lime Juice", "White Wine"],
  "balsamic vinegar": ["Red Wine Vinegar", "Apple Cider Vinegar", "Soy Sauce + Honey"],
  "rice vinegar": ["Apple Cider Vinegar", "White Wine Vinegar", "Lime Juice"],
  "apple cider vinegar": ["White Wine Vinegar", "Lemon Juice", "Rice Vinegar"],
  "white wine": ["Chicken Broth + Lemon", "Dry Vermouth", "Apple Cider Vinegar"],
  "red wine": ["Beef Broth + Red Wine Vinegar", "Grape Juice", "Balsamic Vinegar"],

  // Sweeteners
  sugar: ["Honey", "Maple Syrup", "Coconut Sugar"],
  honey: ["Maple Syrup", "Agave Nectar", "Brown Sugar"],
  "maple syrup": ["Honey", "Agave Nectar", "Brown Sugar"],
  "brown sugar": ["White Sugar + Molasses", "Coconut Sugar", "Maple Syrup"],

  // Nuts & Seeds
  almonds: ["Cashews", "Walnuts", "Pecans"],
  walnuts: ["Pecans", "Almonds", "Hazelnuts"],
  cashews: ["Macadamia Nuts", "Pine Nuts", "Almonds"],
  "pine nuts": ["Cashews", "Sunflower Seeds", "Almonds"],
  peanuts: ["Cashews", "Almonds", "Sunflower Seeds"],
  "peanut butter": ["Almond Butter", "Cashew Butter", "Tahini"],
  tahini: ["Peanut Butter", "Cashew Butter", "Sunflower Seed Butter"],
  "sesame seeds": ["Hemp Seeds", "Sunflower Seeds", "Poppy Seeds"],

  // Legumes
  chickpeas: ["White Beans", "Lentils", "Edamame"],
  lentils: ["Chickpeas", "Black Beans", "Split Peas"],
  "black beans": ["Kidney Beans", "Pinto Beans", "Lentils"],
  "kidney beans": ["Black Beans", "Pinto Beans", "Cannellini Beans"],
  "white beans": ["Chickpeas", "Cannellini Beans", "Lima Beans"],

  // Broths & Stocks
  "chicken broth": ["Vegetable Broth", "Chicken Bouillon + Water", "Bone Broth"],
  "chicken stock": ["Vegetable Stock", "Chicken Bouillon + Water", "Bone Broth"],
  "beef broth": ["Mushroom Broth", "Vegetable Broth", "Beef Bouillon + Water"],
  "vegetable broth": ["Chicken Broth", "Water + Soy Sauce", "Mushroom Broth"],

  // Spices
  cumin: ["Coriander", "Caraway Seeds", "Chili Powder"],
  paprika: ["Cayenne Pepper", "Chili Powder", "Smoked Paprika"],
  "smoked paprika": ["Regular Paprika + Liquid Smoke", "Chipotle Powder", "Cayenne"],
  turmeric: ["Saffron", "Curry Powder", "Annatto"],
  cinnamon: ["Allspice", "Nutmeg", "Cardamom"],
  nutmeg: ["Mace", "Cinnamon", "Allspice"],
  "cayenne pepper": ["Red Pepper Flakes", "Hot Paprika", "Chili Powder"],
  "chili flakes": ["Cayenne Pepper", "Hot Sauce", "Fresh Chili"],
  "curry powder": ["Garam Masala", "Turmeric + Cumin + Coriander", "Curry Paste"],
  "garam masala": ["Curry Powder", "Allspice + Cumin", "Chinese Five Spice"],
  "black pepper": ["White Pepper", "Pink Peppercorns", "Cayenne Pepper"],
  salt: ["Soy Sauce", "Miso Paste", "Celery Salt"],

  // Misc
  breadcrumbs: ["Crushed Crackers", "Panko", "Cornmeal"],
  panko: ["Regular Breadcrumbs", "Crushed Crackers", "Cornflake Crumbs"],
  "coconut milk": ["Heavy Cream", "Almond Milk + Coconut Extract", "Cashew Cream"],
  stock: ["Broth", "Water + Bouillon", "Miso + Water"],
  wine: ["Broth + Vinegar", "Grape Juice", "Stock"],
};

function cleanSubName(str: string): string {
  return str
    .replace(
      /\s*\([^)]*(?:cubed|diced|sliced|chopped|minced|peeled|grated|shredded|crushed|cooked|roasted|frozen|fresh|raw|ground|finely|thinly|halved|quartered|to taste)[^)]*\)/gi,
      "",
    )
    .replace(
      /\s*,\s*(?:cubed|diced|sliced|chopped|minced|peeled|grated|shredded|crushed|cooked|roasted|frozen|fresh|raw|ground|finely|thinly|halved|quartered|peeled and diced|diced into|cut into)\b.*$/gi,
      "",
    )
    .toLowerCase()
    .trim()
    .replace(/[-_]/g, " ")
    .replace(/\s+/g, " ");
}

function stemSubName(str: string): string {
  const res = cleanSubName(str);
  if (res.endsWith("ies")) return res.slice(0, -3) + "y";
  if (
    res.endsWith("oes") ||
    res.endsWith("shes") ||
    res.endsWith("ches") ||
    res.endsWith("xes") ||
    res.endsWith("sses")
  ) {
    return res.slice(0, -2);
  }
  if (res.endsWith("s") && !res.endsWith("ss")) return res.slice(0, -1);
  return res;
}

export function isSelfSubstitute(target: string, substitute: string): boolean {
  const t = cleanSubName(target);
  const s = cleanSubName(substitute);
  if (t === s) return true;
  return stemSubName(t) === stemSubName(s);
}

/**
 * Look up fallback substitutes for a given ingredient name.
 * Uses case-insensitive substring matching against dictionary keys,
 * ensuring longer keys match before shorter subwords, and filtering out
 * self-substitutions.
 *
 * @returns 1-3 substitute strings, or empty array if no match found.
 */
export function getFallbackSubstitutes(
  ingredientName: string,
  excludedAllergens: string[] = [],
  customDietaryBlocks: string[] = [],
): string[] {
  const raw = typeof ingredientName === "string" ? ingredientName : "";
  if (!raw.trim()) return [];
  const name = cleanSubName(raw);
  if (!name) return [];

  const filterSafe = (candidates: string[]): string[] => {
    return candidates.filter((sub) => {
      if (isSelfSubstitute(raw, sub)) return false;
      if (excludedAllergens.length === 0 && customDietaryBlocks.length === 0) return true;
      const audit = auditIngredientsForAllergens(
        [{ name: sub }],
        excludedAllergens,
        customDietaryBlocks,
      );
      return audit.safe;
    });
  };

  // 1. Exact match
  if (COMMON_SUBSTITUTES[name]) {
    const subs = filterSafe(COMMON_SUBSTITUTES[name]);
    if (subs.length > 0) return subs;
  }

  // 2. Substring match: sorted by key length descending so longer keys match before shorter subwords
  const sortedEntries = Object.entries(COMMON_SUBSTITUTES).sort(
    (a, b) => b[0].length - a[0].length,
  );
  for (const [key, subs] of sortedEntries) {
    if (name.includes(key) || key.includes(name)) {
      const filtered = filterSafe(subs);
      if (filtered.length > 0) {
        return filtered;
      }
    }
  }

  return [];
}
