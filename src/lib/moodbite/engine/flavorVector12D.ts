import type { AccentRole, MissingAccent, PantryItem, StrictnessLevel } from "../types";
import type { FlavorVector } from "../culinaryGraph";
import { auditIngredientsForAllergens } from "../allergenSafety";
import { isInedibleOrBizarre } from "../ingredientNormalizer";
import { resolveEnglishCanonicalIngredient } from "../../i18n/culinaryDictionary";
import { FLAVOR_AXES_12D, type FlavorAxis12D, type FlavorVector12D } from "./culinaryCategories";
import { resolveCulinaryItem } from "./culinaryRegistry";

/**
 * MoodBite Engine 3.0 / 4.0 — Phase 1.1:
 * Curated 12D Sensory & Chemical Basis Vector + Cosine Similarity Bridge Solver
 *
 * Basis axes in [0.0, 1.0]:
 * - 5 Basic Tastes: sweet, salty, sour, bitter, umami
 * - 5 Mouthfeel / Structural Axes: fat, heat, astringency, moisture, crunch
 * - 2 Primary Volatile Families: alliaceous (sulfur/alliums), herbaceous (terpenes/fresh aromatics)
 */

export { FLAVOR_AXES_12D, type FlavorAxis12D, type FlavorVector12D };

export interface Ingredient12DNode {
  id: string;
  canonicalName: string;
  aliases: string[];
  vector: FlavorVector12D;
  isBridgeCandidate?: boolean;
  bridgeRole?: AccentRole;
  defaultBridgeAmount?: string;
  cuisineAffinities?: string[];
}

export interface CosineBridgeRecommendation {
  id: string;
  name: string;
  amount: string;
  role: AccentRole;
  cosineScore: number;
  compositeScore: number;
  dominantAxes: FlavorAxis12D[];
  rationale: string;
}

export interface FlavorSpaceAnalysis12D {
  pantryVector: FlavorVector12D;
  targetVector: FlavorVector12D;
  deficitVector: FlavorVector12D;
  legacy5D: FlavorVector;
  overallBalanceScore: number;
  bridges: CosineBridgeRecommendation[];
  recommendedAccents: MissingAccent[];
  primaryAnchorSummary: string;
}

function v12(partial: Partial<FlavorVector12D>): FlavorVector12D {
  return {
    sweet: partial.sweet ?? 0,
    salty: partial.salty ?? 0,
    sour: partial.sour ?? 0,
    bitter: partial.bitter ?? 0,
    umami: partial.umami ?? 0,
    fat: partial.fat ?? 0,
    heat: partial.heat ?? 0,
    astringency: partial.astringency ?? 0,
    moisture: partial.moisture ?? 0,
    crunch: partial.crunch ?? 0,
    alliaceous: partial.alliaceous ?? 0,
    herbaceous: partial.herbaceous ?? 0,
  };
}

/**
 * Curated 12D Sensory & Volatile Ontology
 */
export const INGREDIENT_12D_ONTOLOGY: Record<string, Ingredient12DNode> = {
  // --- PROTEINS ---
  chicken: {
    id: "chicken",
    canonicalName: "Chicken Breast",
    aliases: ["chicken", "chicken breast", "chicken thigh", "chicken thighs", "poultry", "turkey"],
    vector: v12({ umami: 0.55, fat: 0.35, salty: 0.1, moisture: 0.65 }),
  },
  beef: {
    id: "beef",
    canonicalName: "Beef",
    aliases: [
      "beef",
      "steak",
      "sirloin",
      "ribeye",
      "ground beef",
      "minced beef",
      "flank steak",
      "lamb",
    ],
    vector: v12({ umami: 0.85, fat: 0.65, salty: 0.15, moisture: 0.55 }),
  },
  pork: {
    id: "pork",
    canonicalName: "Pork",
    aliases: ["pork", "pork chop", "pork chops", "pork loin", "ground pork", "pork tenderloin"],
    vector: v12({ umami: 0.7, fat: 0.72, salty: 0.2, sweet: 0.1, moisture: 0.55 }),
  },
  bacon_sausage: {
    id: "bacon_sausage",
    canonicalName: "Bacon",
    aliases: ["bacon", "pancetta", "sausage", "chorizo", "kielbasa", "prosciutto"],
    vector: v12({ umami: 0.85, fat: 0.85, salty: 0.75, crunch: 0.45, heat: 0.15 }),
  },
  salmon: {
    id: "salmon",
    canonicalName: "Salmon Fillet",
    aliases: ["salmon", "salmon fillet", "trout", "arctic char"],
    vector: v12({ umami: 0.65, fat: 0.7, salty: 0.15, moisture: 0.65 }),
  },
  white_fish: {
    id: "white_fish",
    canonicalName: "Cod Fillet",
    aliases: ["cod", "tilapia", "halibut", "sea bass", "white fish", "fish", "tuna"],
    vector: v12({ umami: 0.55, fat: 0.2, salty: 0.15, moisture: 0.7 }),
  },
  shrimp: {
    id: "shrimp",
    canonicalName: "Shrimp",
    aliases: ["shrimp", "prawns", "scallops", "seafood"],
    vector: v12({ sweet: 0.3, umami: 0.65, salty: 0.25, fat: 0.15, moisture: 0.7 }),
  },
  tofu: {
    id: "tofu",
    canonicalName: "Firm Tofu",
    aliases: ["tofu", "firm tofu", "silken tofu", "tempeh", "seitan"],
    vector: v12({ umami: 0.25, fat: 0.25, moisture: 0.75, astringency: 0.1 }),
  },
  egg: {
    id: "egg",
    canonicalName: "Eggs",
    aliases: ["egg", "eggs", "egg whites", "egg yolks"],
    vector: v12({ umami: 0.45, fat: 0.55, salty: 0.15, moisture: 0.65 }),
  },
  beans_legumes: {
    id: "beans_legumes",
    canonicalName: "Chickpeas",
    aliases: [
      "chickpeas",
      "black beans",
      "kidney beans",
      "white beans",
      "cannellini beans",
      "pinto beans",
      "lentils",
      "beans",
      "edamame",
    ],
    vector: v12({ umami: 0.35, sweet: 0.15, fat: 0.15, astringency: 0.2, moisture: 0.45 }),
  },
  halloumi_paneer: {
    id: "halloumi_paneer",
    canonicalName: "Halloumi",
    aliases: ["halloumi", "paneer"],
    vector: v12({ salty: 0.65, fat: 0.7, umami: 0.5, moisture: 0.4 }),
  },

  // --- STARCHES & CARBS ---
  rice: {
    id: "rice",
    canonicalName: "Rice",
    aliases: [
      "rice",
      "jasmine rice",
      "basmati rice",
      "brown rice",
      "sushi rice",
      "cooked rice",
      "quinoa",
      "couscous",
      "farro",
    ],
    vector: v12({ sweet: 0.2, moisture: 0.4 }),
  },
  pasta_noodles: {
    id: "pasta_noodles",
    canonicalName: "Pasta",
    aliases: [
      "pasta",
      "spaghetti",
      "penne",
      "rigatoni",
      "fettuccine",
      "linguine",
      "macaroni",
      "noodles",
      "egg noodles",
      "ramen",
      "udon",
      "soba",
      "rice noodles",
      "gnocchi",
    ],
    vector: v12({ sweet: 0.15, umami: 0.15, moisture: 0.45 }),
  },
  potato: {
    id: "potato",
    canonicalName: "Potatoes",
    aliases: ["potato", "potatoes", "yukon gold", "russet potato", "baby potatoes"],
    vector: v12({ sweet: 0.15, umami: 0.2, crunch: 0.35, moisture: 0.45 }),
  },
  sweet_potato: {
    id: "sweet_potato",
    canonicalName: "Sweet Potato",
    aliases: ["sweet potato", "sweet potatoes", "yam", "butternut squash", "squash", "pumpkin"],
    vector: v12({ sweet: 0.65, moisture: 0.5, fat: 0.05 }),
  },
  bread_tortilla: {
    id: "bread_tortilla",
    canonicalName: "Crusty Bread",
    aliases: [
      "bread",
      "sourdough",
      "baguette",
      "tortilla",
      "tortillas",
      "pita",
      "naan",
      "flatbread",
    ],
    vector: v12({ sweet: 0.2, salty: 0.2, crunch: 0.45 }),
  },

  // --- VEGETABLES ---
  broccoli_cauliflower: {
    id: "broccoli_cauliflower",
    canonicalName: "Broccoli",
    aliases: ["broccoli", "cauliflower", "broccolini", "brussels sprouts", "cabbage", "bok choy"],
    vector: v12({
      bitter: 0.3,
      sweet: 0.15,
      crunch: 0.6,
      moisture: 0.5,
      alliaceous: 0.2,
      herbaceous: 0.2,
    }),
  },
  carrot: {
    id: "carrot",
    canonicalName: "Carrots",
    aliases: ["carrot", "carrots", "parsnip", "beet", "turnip"],
    vector: v12({ sweet: 0.55, crunch: 0.65, moisture: 0.45, herbaceous: 0.15 }),
  },
  spinach_greens: {
    id: "spinach_greens",
    canonicalName: "Spinach",
    aliases: ["spinach", "baby spinach", "kale", "arugula", "swiss chard", "collard greens"],
    vector: v12({ bitter: 0.35, astringency: 0.35, herbaceous: 0.45, moisture: 0.8 }),
  },
  bell_pepper: {
    id: "bell_pepper",
    canonicalName: "Bell Pepper",
    aliases: ["bell pepper", "red bell pepper", "green bell pepper", "sweet pepper", "capsicum"],
    vector: v12({ sweet: 0.5, sour: 0.15, crunch: 0.65, moisture: 0.75, herbaceous: 0.25 }),
  },
  zucchini_eggplant: {
    id: "zucchini_eggplant",
    canonicalName: "Zucchini",
    aliases: ["zucchini", "courgette", "eggplant", "aubergine", "yellow squash"],
    vector: v12({ sweet: 0.2, bitter: 0.2, moisture: 0.85 }),
  },
  mushroom: {
    id: "mushroom",
    canonicalName: "Mushrooms",
    aliases: [
      "mushroom",
      "mushrooms",
      "cremini",
      "shiitake",
      "portobello",
      "button mushrooms",
      "oyster mushrooms",
    ],
    vector: v12({ umami: 0.85, moisture: 0.8, fat: 0.05 }),
  },
  tomato: {
    id: "tomato",
    canonicalName: "Tomatoes",
    aliases: [
      "tomato",
      "tomatoes",
      "cherry tomatoes",
      "canned tomatoes",
      "diced tomatoes",
      "crushed tomatoes",
      "passata",
    ],
    vector: v12({ sour: 0.65, sweet: 0.4, umami: 0.7, moisture: 0.85 }),
  },
  asparagus_beans: {
    id: "asparagus_beans",
    canonicalName: "Green Beans",
    aliases: ["asparagus", "green beans", "snap peas", "snow peas", "peas", "corn", "celery"],
    vector: v12({ sweet: 0.35, crunch: 0.6, herbaceous: 0.35, moisture: 0.65 }),
  },

  // --- AROMATICS ---
  garlic: {
    id: "garlic",
    canonicalName: "Garlic",
    aliases: ["garlic", "garlic cloves", "black garlic"],
    vector: v12({ alliaceous: 0.95, umami: 0.4, heat: 0.25, sweet: 0.2 }),
    isBridgeCandidate: true,
    bridgeRole: "umami",
    defaultBridgeAmount: "2 cloves",
    cuisineAffinities: ["Any / Auto", "Mediterranean", "Italian", "Asian", "Mexican", "French"],
  },
  onion_shallot: {
    id: "onion_shallot",
    canonicalName: "Onion",
    aliases: [
      "onion",
      "onions",
      "yellow onion",
      "red onion",
      "white onion",
      "shallot",
      "shallots",
      "leek",
      "leeks",
    ],
    vector: v12({ alliaceous: 0.85, sweet: 0.45, moisture: 0.6, crunch: 0.3 }),
  },
  scallion: {
    id: "scallion",
    canonicalName: "Scallions",
    aliases: ["scallion", "scallions", "green onion", "green onions", "spring onion", "chives"],
    vector: v12({ alliaceous: 0.7, herbaceous: 0.65, crunch: 0.5 }),
    isBridgeCandidate: true,
    bridgeRole: "herb",
    defaultBridgeAmount: "2 stalks",
    cuisineAffinities: ["Asian", "Mexican", "Any / Auto"],
  },
  ginger: {
    id: "ginger",
    canonicalName: "Fresh Ginger",
    aliases: ["ginger", "fresh ginger", "lemongrass"],
    vector: v12({ heat: 0.55, herbaceous: 0.85, sour: 0.15, sweet: 0.15 }),
    isBridgeCandidate: true,
    bridgeRole: "sweet_heat",
    defaultBridgeAmount: "1 tbsp grated",
    cuisineAffinities: ["Asian", "Indian"],
  },
  chili: {
    id: "chili",
    canonicalName: "Red Chili Flakes",
    aliases: [
      "chili",
      "chili flakes",
      "red pepper flakes",
      "jalapeno",
      "serrano",
      "cayenne",
      "hot sauce",
      "sriracha",
      "gochujang",
      "harissa",
    ],
    vector: v12({ heat: 0.92, bitter: 0.15, sweet: 0.1 }),
    isBridgeCandidate: true,
    bridgeRole: "sweet_heat",
    defaultBridgeAmount: "1/2 tsp",
    cuisineAffinities: ["Asian", "Mexican", "Italian", "Mediterranean", "Any / Auto"],
  },

  // --- FATS & EMULSIFIERS ---
  olive_oil: {
    id: "olive_oil",
    canonicalName: "Olive Oil",
    aliases: [
      "olive oil",
      "extra virgin olive oil",
      "cooking oil",
      "vegetable oil",
      "canola oil",
      "avocado oil",
      "oil",
    ],
    vector: v12({ fat: 0.95, bitter: 0.15, herbaceous: 0.25 }),
  },
  butter: {
    id: "butter",
    canonicalName: "Butter",
    aliases: ["butter", "unsalted butter", "salted butter", "ghee"],
    vector: v12({ fat: 0.92, sweet: 0.2, salty: 0.15, umami: 0.2 }),
  },
  sesame_oil: {
    id: "sesame_oil",
    canonicalName: "Toasted Sesame Oil",
    aliases: ["sesame oil", "toasted sesame oil"],
    vector: v12({ fat: 0.9, umami: 0.45, bitter: 0.15, herbaceous: 0.3 }),
    isBridgeCandidate: true,
    bridgeRole: "umami",
    defaultBridgeAmount: "1 tsp",
    cuisineAffinities: ["Asian"],
  },
  cream_coconut: {
    id: "cream_coconut",
    canonicalName: "Heavy Cream",
    aliases: [
      "heavy cream",
      "cream",
      "whipping cream",
      "sour cream",
      "coconut milk",
      "coconut cream",
      "greek yogurt",
      "yogurt",
    ],
    vector: v12({ fat: 0.82, sweet: 0.25, moisture: 0.75, sour: 0.15 }),
  },
  cheese_umami: {
    id: "cheese_umami",
    canonicalName: "Parmesan",
    aliases: [
      "parmesan",
      "parmigiano",
      "pecorino",
      "cheddar",
      "feta",
      "goat cheese",
      "mozzarella",
      "cheese",
    ],
    vector: v12({ umami: 0.88, salty: 0.75, fat: 0.7, sour: 0.2 }),
    isBridgeCandidate: true,
    bridgeRole: "umami",
    defaultBridgeAmount: "2 tbsp grated",
    cuisineAffinities: ["Italian", "Mediterranean", "French"],
  },

  // --- ACIDS & BRIGHTENERS ---
  lemon: {
    id: "lemon",
    canonicalName: "Lemon",
    aliases: ["lemon", "lemon juice", "citrus"],
    vector: v12({ sour: 0.95, herbaceous: 0.55, astringency: 0.25, sweet: 0.1, moisture: 0.8 }),
    isBridgeCandidate: true,
    bridgeRole: "acid",
    defaultBridgeAmount: "1/2 lemon (juiced)",
    cuisineAffinities: ["Mediterranean", "Italian", "French", "Any / Auto"],
  },
  lime: {
    id: "lime",
    canonicalName: "Lime",
    aliases: ["lime", "lime juice"],
    vector: v12({ sour: 0.95, herbaceous: 0.65, bitter: 0.15, astringency: 0.25, moisture: 0.8 }),
    isBridgeCandidate: true,
    bridgeRole: "acid",
    defaultBridgeAmount: "1/2 lime (juiced)",
    cuisineAffinities: ["Asian", "Mexican"],
  },
  vinegar: {
    id: "vinegar",
    canonicalName: "Apple Cider Vinegar",
    aliases: [
      "vinegar",
      "apple cider vinegar",
      "white wine vinegar",
      "red wine vinegar",
      "balsamic vinegar",
      "sherry vinegar",
    ],
    vector: v12({ sour: 0.9, astringency: 0.35, sweet: 0.2, moisture: 0.8 }),
    isBridgeCandidate: true,
    bridgeRole: "acid",
    defaultBridgeAmount: "1 tbsp",
    cuisineAffinities: ["French", "Mediterranean", "Homestyle", "Any / Auto"],
  },
  rice_vinegar: {
    id: "rice_vinegar",
    canonicalName: "Rice Vinegar",
    aliases: ["rice vinegar", "mirin"],
    vector: v12({ sour: 0.82, sweet: 0.35, moisture: 0.8 }),
    isBridgeCandidate: true,
    bridgeRole: "acid",
    defaultBridgeAmount: "1 tbsp",
    cuisineAffinities: ["Asian"],
  },

  // --- UMAMI, SAUCES & SWEET-HEAT ---
  soy_sauce: {
    id: "soy_sauce",
    canonicalName: "Soy Sauce",
    aliases: [
      "soy sauce",
      "tamari",
      "coconut aminos",
      "fish sauce",
      "oyster sauce",
      "worcestershire sauce",
    ],
    vector: v12({ salty: 0.92, umami: 0.95, sweet: 0.15, moisture: 0.8 }),
    isBridgeCandidate: true,
    bridgeRole: "umami",
    defaultBridgeAmount: "1 tbsp",
    cuisineAffinities: ["Asian", "Any / Auto"],
  },
  miso_paste: {
    id: "miso_paste",
    canonicalName: "Miso Paste",
    aliases: ["miso", "miso paste", "tomato paste"],
    vector: v12({ umami: 0.92, salty: 0.7, sweet: 0.3, sour: 0.25 }),
  },
  mustard: {
    id: "mustard",
    canonicalName: "Dijon Mustard",
    aliases: ["mustard", "dijon mustard", "whole grain mustard"],
    vector: v12({ sour: 0.65, heat: 0.4, salty: 0.4, astringency: 0.35, umami: 0.25 }),
    isBridgeCandidate: true,
    bridgeRole: "acid",
    defaultBridgeAmount: "1 tsp",
    cuisineAffinities: ["French", "Homestyle"],
  },
  honey_sweetener: {
    id: "honey_sweetener",
    canonicalName: "Honey",
    aliases: ["honey", "maple syrup", "brown sugar", "sugar", "agave"],
    vector: v12({ sweet: 0.95, moisture: 0.4 }),
    isBridgeCandidate: true,
    bridgeRole: "sweet_heat",
    defaultBridgeAmount: "1 tsp",
    cuisineAffinities: ["Asian", "Mediterranean", "Any / Auto"],
  },
  broth_stock: {
    id: "broth_stock",
    canonicalName: "Chicken Broth",
    aliases: [
      "broth",
      "stock",
      "chicken broth",
      "chicken stock",
      "beef broth",
      "vegetable broth",
      "bone broth",
    ],
    vector: v12({ umami: 0.6, salty: 0.55, moisture: 0.98 }),
  },

  // --- HERBS & CRUNCH TOPPERS ---
  fresh_parsley: {
    id: "fresh_parsley",
    canonicalName: "Fresh Parsley",
    aliases: ["parsley", "fresh parsley", "basil", "fresh basil", "dill", "mint"],
    vector: v12({ herbaceous: 0.92, bitter: 0.2, astringency: 0.15, crunch: 0.2 }),
    isBridgeCandidate: true,
    bridgeRole: "herb",
    defaultBridgeAmount: "2 tbsp chopped",
    cuisineAffinities: ["Mediterranean", "Italian", "French", "Homestyle", "Any / Auto"],
  },
  fresh_cilantro: {
    id: "fresh_cilantro",
    canonicalName: "Fresh Cilantro",
    aliases: ["cilantro", "fresh cilantro", "coriander leaves"],
    vector: v12({ herbaceous: 0.95, sour: 0.15, bitter: 0.15 }),
    isBridgeCandidate: true,
    bridgeRole: "herb",
    defaultBridgeAmount: "2 tbsp chopped",
    cuisineAffinities: ["Asian", "Mexican", "Indian"],
  },
  woody_herbs: {
    id: "woody_herbs",
    canonicalName: "Fresh Thyme",
    aliases: [
      "thyme",
      "fresh thyme",
      "rosemary",
      "oregano",
      "sage",
      "cumin",
      "curry powder",
      "paprika",
      "smoked paprika",
    ],
    vector: v12({ herbaceous: 0.85, bitter: 0.25, astringency: 0.2 }),
  },
  toasted_nuts_seeds: {
    id: "toasted_nuts_seeds",
    canonicalName: "Toasted Sesame Seeds",
    aliases: [
      "sesame seeds",
      "toasted sesame seeds",
      "peanuts",
      "almonds",
      "walnuts",
      "pine nuts",
      "cashews",
      "pumpkin seeds",
      "breadcrumbs",
      "panko",
    ],
    vector: v12({ crunch: 0.95, fat: 0.55, umami: 0.25, sweet: 0.15 }),
    isBridgeCandidate: true,
    bridgeRole: "crunch",
    defaultBridgeAmount: "1 tbsp",
    cuisineAffinities: ["Asian", "Mediterranean", "Any / Auto"],
  },
  avocado: {
    id: "avocado",
    canonicalName: "Avocado",
    aliases: ["avocado", "avocados", "guacamole"],
    vector: v12({ fat: 0.78, moisture: 0.65, sweet: 0.15, herbaceous: 0.2 }),
  },
  cucumber_fresh: {
    id: "cucumber_fresh",
    canonicalName: "Cucumber",
    aliases: ["cucumber", "cucumbers", "radish", "radishes", "daikon"],
    vector: v12({ moisture: 0.92, crunch: 0.75, herbaceous: 0.3, sweet: 0.15 }),
  },
  olives_capers: {
    id: "olives_capers",
    canonicalName: "Capers",
    aliases: [
      "capers",
      "olives",
      "kalamata olives",
      "green olives",
      "black olives",
      "sun-dried tomatoes",
      "sun dried tomatoes",
      "artichokes",
      "artichoke hearts",
    ],
    vector: v12({ salty: 0.85, sour: 0.65, umami: 0.65, fat: 0.35, astringency: 0.3 }),
    isBridgeCandidate: true,
    bridgeRole: "acid",
    defaultBridgeAmount: "1 tbsp",
    cuisineAffinities: ["Mediterranean", "Italian", "French"],
  },
  corn_sweet: {
    id: "corn_sweet",
    canonicalName: "Sweet Corn",
    aliases: ["corn", "sweet corn", "canned corn", "frozen corn", "corn kernels", "baby corn"],
    vector: v12({ sweet: 0.68, crunch: 0.45, moisture: 0.6 }),
  },
  peas_green: {
    id: "peas_green",
    canonicalName: "Green Peas",
    aliases: ["peas", "green peas", "frozen peas", "sweet peas"],
    vector: v12({ sweet: 0.6, moisture: 0.65, herbaceous: 0.25 }),
  },
  tahini_paste: {
    id: "tahini_paste",
    canonicalName: "Tahini",
    aliases: ["tahini", "sesame paste", "peanut butter", "almond butter"],
    vector: v12({ fat: 0.82, bitter: 0.35, umami: 0.45, astringency: 0.3, moisture: 0.2 }),
    isBridgeCandidate: true,
    bridgeRole: "umami",
    defaultBridgeAmount: "1 tbsp",
    cuisineAffinities: ["Middle Eastern", "Mediterranean"],
  },
  pesto_sauce: {
    id: "pesto_sauce",
    canonicalName: "Basil Pesto",
    aliases: ["pesto", "basil pesto", "green pesto", "red pesto"],
    vector: v12({ fat: 0.8, herbaceous: 0.85, salty: 0.6, umami: 0.65, alliaceous: 0.4 }),
    isBridgeCandidate: true,
    bridgeRole: "herb",
    defaultBridgeAmount: "1 tbsp",
    cuisineAffinities: ["Italian", "Mediterranean"],
  },
  balsamic_glaze: {
    id: "balsamic_glaze",
    canonicalName: "Balsamic Glaze",
    aliases: ["balsamic glaze", "balsamic reduction", "balsamic vinegar"],
    vector: v12({ sour: 0.75, sweet: 0.75, astringency: 0.25, umami: 0.35 }),
    isBridgeCandidate: true,
    bridgeRole: "acid",
    defaultBridgeAmount: "1 tsp",
    cuisineAffinities: ["Italian", "Mediterranean"],
  },
};

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const MATCH_CACHE_12D = new Map<string, Ingredient12DNode | null>();

/**
 * Matches a freeform pantry ingredient name to its curated 12D Sensory Node,
 * with strict collision guards (e.g., "eggplant" != "egg", "egg noodles" != "egg").
 */
export function matchIngredient12D(rawName: string): Ingredient12DNode | null {
  const canonical = (rawName ? resolveEnglishCanonicalIngredient(rawName) : null) || rawName || "";
  const cleaned = canonical
    .toLowerCase()
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return null;
  if (MATCH_CACHE_12D.has(cleaned)) {
    return MATCH_CACHE_12D.get(cleaned)!;
  }

  // Explicit collision guards before general matching
  if (/^\s*(?:green|black|herbal|iced)?\s*tea\s*$/i.test(cleaned)) {
    MATCH_CACHE_12D.set(cleaned, null);
    return null;
  }
  if (cleaned.includes("eggplant") || cleaned.includes("aubergine")) {
    const node = INGREDIENT_12D_ONTOLOGY["zucchini_eggplant"] ?? null;
    MATCH_CACHE_12D.set(cleaned, node);
    return node;
  }
  if (cleaned.includes("egg noodle")) {
    const node = INGREDIENT_12D_ONTOLOGY["pasta_noodles"] ?? null;
    MATCH_CACHE_12D.set(cleaned, node);
    return node;
  }
  if (cleaned.includes("butternut")) {
    const node = INGREDIENT_12D_ONTOLOGY["sweet_potato"] ?? null;
    MATCH_CACHE_12D.set(cleaned, node);
    return node;
  }

  // 1. Exact alias match
  for (const node of Object.values(INGREDIENT_12D_ONTOLOGY)) {
    if (node.aliases.includes(cleaned)) {
      MATCH_CACHE_12D.set(cleaned, node);
      return node;
    }
  }

  // 2. Longest alias word-boundary match (prevents "oil" beating "sesame oil" or "vinegar" beating "rice vinegar")
  let bestMatch: Ingredient12DNode | null = null;
  let bestAliasLen = 0;

  for (const node of Object.values(INGREDIENT_12D_ONTOLOGY)) {
    if (node.id === "egg" && /eggplant|aubergine|egg\s*noodle|egg\s*roll/i.test(cleaned)) {
      continue;
    }
    for (const alias of node.aliases) {
      const rx = new RegExp(`\\b${escapeRegExp(alias)}\\b`, "i");
      if (rx.test(cleaned) && alias.length > bestAliasLen) {
        bestMatch = node;
        bestAliasLen = alias.length;
      }
    }
  }

  if (!bestMatch) {
    const unified = resolveCulinaryItem(rawName);
    if (unified) {
      bestMatch = INGREDIENT_12D_ONTOLOGY[unified.legacy12DNodeId] ?? {
        id: unified.canonicalKey.replace(/\s+/g, "_"),
        canonicalName: unified.canonicalKey,
        aliases: [unified.canonicalKey],
        vector: unified.vector12D,
        ...(unified.cuisineAffinities.length > 0
          ? { cuisineAffinities: unified.cuisineAffinities }
          : {}),
      };
    }
  }

  MATCH_CACHE_12D.set(cleaned, bestMatch);
  return bestMatch;
}

/**
 * Computes standard inner dot product in R^12: a . b
 */
export function dotProduct12D(a: FlavorVector12D, b: FlavorVector12D): number {
  let sum = 0;
  for (const axis of FLAVOR_AXES_12D) {
    sum += a[axis] * b[axis];
  }
  return sum;
}

/**
 * Computes Euclidean L2 norm in R^12: ||v||_2
 */
export function magnitude12D(v: FlavorVector12D): number {
  return Math.sqrt(dotProduct12D(v, v));
}

/**
 * Computes cosine similarity in R^12: (a . b) / (||a|| * ||b||) in [0.0, 1.0]
 */
export function cosineSimilarity12D(a: FlavorVector12D, b: FlavorVector12D): number {
  const magA = magnitude12D(a);
  const magB = magnitude12D(b);
  if (magA <= 1e-9 || magB <= 1e-9) return 0;
  const raw = dotProduct12D(a, b) / (magA * magB);
  return Math.max(0, Math.min(1, Number(raw.toFixed(4))));
}

/**
 * Estimates the culinary potency & mass saturation weight in [0.45, 0.96] for a pantry item.
 * Accounts for both the ingredient's intrinsic chemical concentration (e.g., chili/soy/lemon vs rice/chicken)
 * and its parsed quantity (e.g., "1 pinch" vs "2 tbsp" or "100g" vs "500g").
 */
export function computeIngredientPotencyWeight(item: PantryItem, node: Ingredient12DNode): number {
  const baseWeight = 0.85;
  const rawAmt = (item.amount || "").trim().toLowerCase();
  if (!rawAmt) return baseWeight;

  const isPotentConcentrate = [
    "garlic",
    "ginger",
    "chili",
    "sesame_oil",
    "lemon",
    "lime",
    "vinegar",
    "rice_vinegar",
    "soy_sauce",
    "miso_paste",
    "mustard",
    "honey_sweetener",
    "olives_capers",
    "cheese_umami",
  ].includes(node.id);

  if (/\b(pinch|dash|drop)\b/i.test(rawAmt)) {
    return 0.5;
  }

  const numMatch = rawAmt.match(/^(\d+(?:\.\d+)?|\d+\/\d+)\s*([a-zA-Z]+)?/);
  if (!numMatch || !numMatch[1]) return baseWeight;

  let val = 0;
  if (numMatch[1].includes("/")) {
    const [n, d] = numMatch[1].split("/").map(Number);
    val = n && d ? n / d : 1;
  } else {
    val = parseFloat(numMatch[1]);
  }
  if (!Number.isFinite(val) || val <= 0) return baseWeight;

  const unit = (numMatch[2] || "").toLowerCase();

  if (isPotentConcentrate) {
    // Reference dose for potent aromatics/acids/sauces is ~15g (1 tbsp or 2 cloves)
    let doseRatio = 1.0;
    if (unit === "tsp" || unit === "teaspoon" || unit === "teaspoons") {
      doseRatio = (val * 5) / 15;
    } else if (unit === "tbsp" || unit === "tablespoon" || unit === "tablespoons") {
      doseRatio = (val * 15) / 15;
    } else if (unit === "clove" || unit === "cloves") {
      doseRatio = val / 2;
    } else if (unit === "g" || unit === "ml") {
      doseRatio = val / 20;
    }
    const factor = Math.max(0.65, Math.min(1.12, 0.8 + 0.2 * Math.sqrt(doseRatio)));
    return Number((baseWeight * factor).toFixed(3));
  }

  // Bulk protein, starch, or vegetable (reference portion ~220g)
  let grams = 220;
  if (unit === "kg" || unit === "l") grams = val * 1000;
  else if (unit === "g" || unit === "ml") grams = val;
  else if (unit === "oz") grams = val * 28.35;
  else if (unit === "lb" || unit === "lbs") grams = val * 453.6;
  else if (unit === "cup" || unit === "cups") grams = val * 160;

  // Cap effective per-dish portion at 350g so a 2kg bulk bag doesn't distort flavor balance
  const effectiveGrams = Math.min(350, Math.max(40, grams));
  const massFactor = Math.max(0.75, Math.min(1.1, 0.78 + 0.22 * Math.sqrt(effectiveGrams / 220)));
  return Number((baseWeight * massFactor).toFixed(3));
}

/**
 * Evaluates 12D sensory complementarity + bridge synergy between two ingredients in [0, 1].
 */
export function computePairwiseComplementarity12D(nameA: string, nameB: string): number {
  const nodeA = matchIngredient12D(nameA);
  const nodeB = matchIngredient12D(nameB);
  if (!nodeA || !nodeB) return 0.6;
  if (nodeA.id === nodeB.id) return 1.0;

  // High fat + high sour/herbaceous or high umami + neutral starch or allium + protein = high culinary synergy
  const a = nodeA.vector;
  const b = nodeB.vector;

  let synergy = 0.55;
  // Fat + Acid cut
  if ((a.fat >= 0.5 && b.sour >= 0.5) || (b.fat >= 0.5 && a.sour >= 0.5)) synergy += 0.22;
  // Umami + Alliaceous/Herbaceous foundation
  if (
    (a.umami >= 0.5 && (b.alliaceous >= 0.6 || b.herbaceous >= 0.5)) ||
    (b.umami >= 0.5 && (a.alliaceous >= 0.6 || a.herbaceous >= 0.5))
  ) {
    synergy += 0.2;
  }
  // Moisture + Crunch textural contrast
  if ((a.moisture >= 0.65 && b.crunch >= 0.55) || (b.moisture >= 0.65 && a.crunch >= 0.55)) {
    synergy += 0.12;
  }
  // Sweet + Heat or Sweet + Sour balance
  if (
    (a.sweet >= 0.4 && (b.heat >= 0.4 || b.sour >= 0.5)) ||
    (b.sweet >= 0.4 && (a.heat >= 0.4 || a.sour >= 0.5))
  ) {
    synergy += 0.12;
  }

  return Number(Math.min(1, synergy).toFixed(3));
}

/**
 * Aggregates pantry items into a bounded [0, 1]^12 flavor vector using asymptotic
 * potency-weighted culinary saturation: v_agg[k] = 1 - prod_i (1 - w_i * v_i[k]).
 */
export function aggregatePantryVector12D(pantry?: PantryItem[] | null): FlavorVector12D {
  const complement: FlavorVector12D = v12({
    sweet: 1,
    salty: 1,
    sour: 1,
    bitter: 1,
    umami: 1,
    fat: 1,
    heat: 1,
    astringency: 1,
    moisture: 1,
    crunch: 1,
    alliaceous: 1,
    herbaceous: 1,
  });

  let matchedCount = 0;
  for (const item of pantry || []) {
    if (!item || !item.name || item.isInedible || isInedibleOrBizarre(item.name)) continue;
    const node = matchIngredient12D(item.name);
    if (!node) continue;
    matchedCount++;
    const weight = computeIngredientPotencyWeight(item, node);
    for (const axis of FLAVOR_AXES_12D) {
      const val = Math.max(0, Math.min(1, node.vector[axis]));
      complement[axis] *= 1 - weight * val;
    }
  }

  // Baseline cooking fat + salt seasoning assumed on stovetop
  if (matchedCount === 0) {
    return v12({ fat: 0.35, salty: 0.3, moisture: 0.3 });
  }

  const result = v12({});
  for (const axis of FLAVOR_AXES_12D) {
    let val = 1 - complement[axis];
    if (axis === "fat") val = Math.max(val, 0.3);
    if (axis === "salty") val = Math.max(val, 0.25);
    result[axis] = Number(Math.min(1, val).toFixed(3));
  }
  return result;
}

/**
 * Projects a 12D vector back to the legacy 5-point UI FlavorVector for seamless compatibility.
 */
export function project12DToLegacy5D(v: FlavorVector12D): FlavorVector {
  return {
    fat: Number(v.fat.toFixed(2)),
    acid: Number(v.sour.toFixed(2)),
    salt: Number(Math.min(1, Math.max(v.salty, v.umami * 0.75)).toFixed(2)),
    heat: Number(v.heat.toFixed(2)),
    crunch: Number(v.crunch.toFixed(2)),
  };
}

/**
 * Generates an ideal 12D culinary target profile modulated by cuisine, archetype, and vibe.
 */
export function getTargetFlavorVector12D(
  cuisineFilter: string = "Any / Auto",
  archetype: string = "pan-sear",
  vibeText: string = "",
): FlavorVector12D {
  const target = v12({
    sweet: 0.25,
    salty: 0.65,
    sour: 0.55,
    bitter: 0.15,
    umami: 0.7,
    fat: 0.6,
    heat: 0.3,
    astringency: 0.2,
    moisture: 0.55,
    crunch: 0.45,
    alliaceous: 0.6,
    herbaceous: 0.55,
  });

  const cLower = (cuisineFilter || "").toLowerCase();
  if (
    cLower.includes("asian") ||
    cLower.includes("thai") ||
    cLower.includes("japanese") ||
    cLower.includes("chinese")
  ) {
    target.umami = 0.85;
    target.salty = 0.75;
    target.sour = 0.6;
    target.alliaceous = 0.75;
    target.herbaceous = 0.65;
    target.crunch = 0.55;
    target.sweet = 0.35;
  } else if (
    cLower.includes("mediterranean") ||
    cLower.includes("italian") ||
    cLower.includes("greek")
  ) {
    target.sour = 0.7;
    target.fat = 0.68;
    target.herbaceous = 0.75;
    target.alliaceous = 0.65;
    target.umami = 0.72;
  } else if (cLower.includes("mexican") || cLower.includes("latin")) {
    target.sour = 0.72;
    target.heat = 0.55;
    target.herbaceous = 0.75;
    target.alliaceous = 0.65;
  } else if (cLower.includes("french")) {
    target.fat = 0.75;
    target.umami = 0.75;
    target.sour = 0.55;
    target.herbaceous = 0.65;
  }

  if (archetype === "broth" || archetype === "braise") {
    target.moisture = 0.85;
    target.umami = Math.max(target.umami, 0.8);
    target.crunch = 0.3;
  } else if (archetype === "frittata" || archetype === "skillet-omelet") {
    target.fat = 0.65;
    target.herbaceous = 0.6;
    target.crunch = 0.2;
  }

  const vLower = (vibeText || "").toLowerCase();
  if (/spicy|fiery|hot|chili/i.test(vLower)) target.heat = 0.75;
  if (/bright|fresh|light|zesty|citrus/i.test(vLower)) {
    target.sour = 0.78;
    target.herbaceous = 0.75;
  }
  if (/crispy|crunchy/i.test(vLower)) target.crunch = 0.75;
  if (/cozy|comfort|rich/i.test(vLower)) {
    target.fat = 0.75;
    target.umami = 0.82;
  }

  // Dynamic fat-cutting law: if a dish target is high-fat, elevate target sourness to prevent palate fatigue
  if (target.fat >= 0.7) {
    target.sour = Math.max(target.sour, 0.65);
  }

  return target;
}

/**
 * Computes positive sensory deficit vector: D = max(0, Target - Current).
 * Also boosts sour/astringency deficits if pantry fat is heavy (>0.68) to cut richness.
 */
export function computeDeficitVector12D(
  current: FlavorVector12D,
  target: FlavorVector12D,
): FlavorVector12D {
  const deficit = v12({});
  for (const axis of FLAVOR_AXES_12D) {
    deficit[axis] = Number(Math.max(0, target[axis] - current[axis]).toFixed(3));
  }

  // Culinary fat-acid balancing boost: heavy fats demand acid & herbaceous lift
  if (current.fat >= 0.68 && current.sour < 0.45) {
    deficit.sour = Number(Math.min(1, deficit.sour + 0.25).toFixed(3));
  }

  return deficit;
}

const AXIS_READABLE_LABELS: Record<FlavorAxis12D, string> = {
  sweet: "caramelized sweetness",
  salty: "savory salinity",
  sour: "bright acidity",
  bitter: "pleasant bitterness",
  umami: "deep umami",
  fat: "silky richness",
  heat: "warming heat",
  astringency: "palate-cleansing structure",
  moisture: "juicy succulence",
  crunch: "textural crunch",
  alliaceous: "aromatic allium depth",
  herbaceous: "fresh herbal lift",
};

function isBlockedByCustomDietary(
  candidateName: string,
  aliases: string[],
  customBlocks: string[],
): boolean {
  if (!customBlocks || customBlocks.length === 0) return false;
  const haystacks = [candidateName.toLowerCase(), ...aliases.map((a) => a.toLowerCase())];
  for (const rawBlock of customBlocks) {
    const rawTrimmed = (rawBlock || "").trim().toLowerCase();
    if (!rawTrimmed) continue;
    const b = (resolveEnglishCanonicalIngredient(rawTrimmed) || rawTrimmed).trim().toLowerCase();
    if (b === "dairy" && /butter|cream|cheese|parmesan|feta|yogurt/i.test(haystacks.join(" ")))
      return true;
    if (b === "soy" && /soy|miso|tamari|tofu/i.test(haystacks.join(" "))) return true;
    if (b === "sesame" && /sesame/i.test(haystacks.join(" "))) return true;
    if (
      (b === "allium" || b === "garlic" || b === "onion") &&
      /garlic|onion|shallot|scallion|chive|leek/i.test(haystacks.join(" "))
    )
      return true;
    if (haystacks.some((h) => h.includes(b) || h.includes(rawTrimmed))) return true;
  }
  return false;
}

export interface CosineBridgeSolverOptions {
  cuisineFilter?: string;
  archetype?: string;
  vibeText?: string;
  strictness?: StrictnessLevel;
  allergens?: string[];
  customDietaryBlocks?: string[];
  maxBridges?: number;
}

/**
 * Solves for complementary culinary bridge ingredients by maximizing Cosine Similarity
 * cos(theta) = (D . F_B) / (||D|| * ||F_B||) against the 12D Deficit Vector D.
 */
export function solveCosineBridges(
  pantry: PantryItem[],
  options: CosineBridgeSolverOptions = {},
): FlavorSpaceAnalysis12D {
  const {
    cuisineFilter = "Any / Auto",
    archetype = "pan-sear",
    vibeText = "",
    strictness = "staples",
    allergens = [],
    customDietaryBlocks = [],
    maxBridges = 3,
  } = options;

  const pantryVector = aggregatePantryVector12D(pantry);
  const targetVector = getTargetFlavorVector12D(cuisineFilter, archetype, vibeText);
  const deficitVector = computeDeficitVector12D(pantryVector, targetVector);
  const legacy5D = project12DToLegacy5D(pantryVector);

  // Present node IDs in user's pantry so we never recommend something they already have
  const presentIds = new Set<string>();
  const presentNamesLower = new Set<string>();
  for (const p of pantry || []) {
    if (!p?.name) continue;
    presentNamesLower.add(p.name.trim().toLowerCase());
    const matched = matchIngredient12D(p.name);
    if (matched) presentIds.add(matched.id);
  }

  const deficitMag = magnitude12D(deficitVector);
  const overallBalanceScore = Number(
    Math.max(0, Math.min(1, 1 - deficitMag / Math.sqrt(12))).toFixed(3),
  );

  const cNorm = (cuisineFilter || "Any / Auto").toLowerCase();
  const candidates: CosineBridgeRecommendation[] = [];

  for (const node of Object.values(INGREDIENT_12D_ONTOLOGY)) {
    if (!node.isBridgeCandidate || !node.bridgeRole) continue;
    if (presentIds.has(node.id) || presentNamesLower.has(node.canonicalName.toLowerCase()))
      continue;

    // Allergen & custom dietary safety gate
    if (allergens.length > 0) {
      const audit = auditIngredientsForAllergens([{ name: node.canonicalName }], allergens);
      if (!audit.safe) continue;
    }
    if (isBlockedByCustomDietary(node.canonicalName, node.aliases, customDietaryBlocks)) {
      continue;
    }

    const cosineScore = cosineSimilarity12D(deficitVector, node.vector);
    if (cosineScore < 0.18) continue;

    // Cuisine coherence weight (small tie-breaking bonus when aligned with selected cuisine)
    let cuisineBonus = 0;
    if (node.cuisineAffinities && cNorm !== "any / auto") {
      if (node.cuisineAffinities.some((aff) => cNorm.includes(aff.toLowerCase()))) {
        cuisineBonus = 0.08;
      }
    }

    const compositeScore = Number(Math.min(1, cosineScore + cuisineBonus).toFixed(4));

    // Extract top 2 contributed deficit axes (argmax of D_k * F_{B,k})
    const axisContributions = FLAVOR_AXES_12D.map((axis) => ({
      axis,
      contribution: deficitVector[axis] * node.vector[axis],
    }))
      .filter((x) => x.contribution > 0.02)
      .sort((a, b) => b.contribution - a.contribution);

    const dominantAxes = axisContributions.slice(0, 2).map((x) => x.axis);
    const axisDesc =
      dominantAxes.length > 0
        ? dominantAxes.map((ax) => AXIS_READABLE_LABELS[ax]).join(" & ")
        : "overall sensory balance";

    const fatContext =
      pantryVector.fat >= 0.65 && dominantAxes.includes("sour")
        ? `cuts rich fat (${pantryVector.fat.toFixed(2)}) and `
        : "";

    const rationale = `${fatContext}bridges deficit in ${axisDesc} (${Math.round(cosineScore * 100)}% cosine affinity)`;

    candidates.push({
      id: node.id,
      name: node.canonicalName,
      amount: node.defaultBridgeAmount || "1 tbsp",
      role: node.bridgeRole,
      cosineScore,
      compositeScore,
      dominantAxes,
      rationale: rationale.charAt(0).toUpperCase() + rationale.slice(1),
    });
  }

  // Sort by compositeScore descending and diversify roles so we don't pick 3 acids
  candidates.sort((a, b) => b.compositeScore - a.compositeScore);
  const selectedBridges: CosineBridgeRecommendation[] = [];
  const usedRoles = new Set<string>();

  for (const cand of candidates) {
    if (selectedBridges.length >= maxBridges) break;
    if (usedRoles.has(cand.role) && candidates.length > maxBridges) continue;
    selectedBridges.push(cand);
    usedRoles.add(cand.role);
  }

  const recommendedAccents: MissingAccent[] = selectedBridges.map((b) => ({
    name: b.name,
    amount: b.amount,
    role: b.role,
    reason: b.rationale,
  }));

  // Summarize key flavor anchor from pantry's strongest 2 sensory axes + top bridge
  const strongestPantryAxes = [...FLAVOR_AXES_12D]
    .sort((a, b) => pantryVector[b] - pantryVector[a])
    .slice(0, 2)
    .map((ax) => AXIS_READABLE_LABELS[ax]);

  const primaryAnchorSummary =
    strictness === "inspire" && selectedBridges.length > 0
      ? `Anchored by ${strongestPantryAxes.join(" + ")}; balanced via ${selectedBridges[0]!.name}`
      : `Balanced ${strongestPantryAxes.join(" & ")}`;

  return {
    pantryVector,
    targetVector,
    deficitVector,
    legacy5D,
    overallBalanceScore,
    bridges: selectedBridges,
    recommendedAccents,
    primaryAnchorSummary,
  };
}
