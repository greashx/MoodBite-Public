import { resolveEnglishCanonicalIngredient } from "../../i18n/culinaryDictionary";
import { registerMemoryCacheReset } from "../memoryCacheRegistry";
import {
  CULINARY_CATEGORIES,
  type Culinary5DRole,
  type CulinaryCategoryId,
  type CulinaryCategorySpec,
  type CulinaryPhysicsProfile,
  type EmulsifierKind,
  type FlavorVector12D,
  type FoodSafetyTag,
  type PortionCapTier,
} from "./culinaryCategories";

/**
 * MoodBite Engine 4.0 — Wave 2.2:
 * Unified Culinary Registry
 *
 * Maps 100% of dictionary canonical ingredients (plus expanded dynamic aliases)
 * to inherited physical, sensory, chemical, and safety metadata with word-boundary
 * collision guards and O(1) memoization.
 */

export interface CulinaryRegistryEntry {
  categoryId: CulinaryCategoryId;
  aliases?: string[];
  excludeRegex?: RegExp;
  physicsOverride?: Partial<CulinaryPhysicsProfile>;
  vectorOverride?: Partial<FlavorVector12D>;
  legacy12DNodeId?: string;
  legacy5DNodeId?: string;
  emulsifierType?: EmulsifierKind;
  isCondiment?: boolean;
  isMealBase?: boolean;
  cuisineAffinities?: string[];
}

export interface ResolvedCulinaryItem {
  canonicalKey: string;
  categoryId: CulinaryCategoryId;
  category: CulinaryCategorySpec;
  physics: CulinaryPhysicsProfile;
  vector12D: FlavorVector12D;
  legacy12DNodeId: string;
  legacy5DNodeId: string;
  legacy5DRoles: Culinary5DRole[];
  waterContent: "low" | "medium" | "high";
  emulsifierType?: EmulsifierKind | undefined;
  smokePointC?: number | undefined;
  portionTier: PortionCapTier;
  safetyTag: FoodSafetyTag;
  isCondiment: boolean;
  isMealBase: boolean;
  isExplicitEntry: boolean;
  cuisineAffinities: string[];
}

export const UNIFIED_CULINARY_REGISTRY: Record<string, CulinaryRegistryEntry> = {
  // === POULTRY ===
  "chicken breast": {
    categoryId: "poultry_cutlet",
    aliases: ["chicken fillet", "chicken tender", "chicken tenders", "turkey breast"],
    cuisineAffinities: ["Mediterranean", "American", "Quick Bistro"],
  },
  chicken: {
    categoryId: "poultry_cutlet",
    aliases: ["poultry", "turkey", "duck breast"],
    excludeRegex: /broth|stock|roast(?:ed)?\s+chicken|rotisserie|thigh/i,
    cuisineAffinities: ["Mediterranean", "Asian", "American"],
  },
  "chicken thighs": {
    categoryId: "poultry_dark",
    aliases: ["chicken thigh", "chicken drumstick", "chicken legs", "duck leg"],
    cuisineAffinities: ["Asian", "Mediterranean", "Braised Comfort"],
  },
  "roast chicken": {
    categoryId: "ready_cooked_meat",
    aliases: ["roasted chicken", "rotisserie chicken", "shredded chicken", "leftover chicken"],
    legacy12DNodeId: "chicken",
    legacy5DNodeId: "chicken",
    cuisineAffinities: ["Quick Bistro", "Mediterranean"],
  },

  // === RED MEAT & PORK ===
  "ground beef": {
    categoryId: "ground_meat",
    aliases: ["minced beef", "beef mince", "ground turkey", "ground pork", "turkey mince"],
    legacy12DNodeId: "beef",
    legacy5DNodeId: "beef",
    cuisineAffinities: ["Tex-Mex", "Italian", "American"],
  },
  "beef sirloin": {
    categoryId: "whole_red_meat",
    aliases: ["sirloin steak", "ribeye", "flank steak", "skirt steak", "strip steak", "steak"],
    excludeRegex: /\btea\b/i,
    cuisineAffinities: ["Steakhouse", "Asian Stir-Fry"],
  },
  beef: {
    categoryId: "whole_red_meat",
    aliases: ["lamb", "venison", "veal"],
    excludeRegex: /ground\s+beef|minced\s+beef|broth|stock|corned\s+beef/i,
    cuisineAffinities: ["Steakhouse", "Asian", "Tex-Mex"],
  },
  "cooked meat": {
    categoryId: "ready_cooked_meat",
    aliases: ["leftover steak", "sliced roast beef", "pastrami", "deli ham", "smoked ham"],
    legacy12DNodeId: "beef",
    legacy5DNodeId: "beef",
  },
  "pork chops": {
    categoryId: "pork_cut",
    aliases: ["pork chop", "pork loin", "pork tenderloin"],
  },
  pork: {
    categoryId: "pork_cut",
    excludeRegex: /ground\s+pork/i,
  },
  bacon: {
    categoryId: "cured_rendering_fat",
    aliases: ["pancetta", "guanciale", "prosciutto", "lardon", "lardons"],
    cuisineAffinities: ["Italian", "Breakfast Skillet", "Bistro"],
  },
  sausages: {
    categoryId: "ground_meat",
    aliases: ["sausage", "chorizo", "italian sausage", "kielbasa", "bratwurst"],
    legacy12DNodeId: "bacon_sausage",
    legacy5DNodeId: "pork",
    cuisineAffinities: ["Rustic European", "Tex-Mex", "Spanish"],
  },

  // === SEAFOOD ===
  salmon: {
    categoryId: "skin_on_fish",
    aliases: ["trout", "arctic char"],
    excludeRegex: /canned\s+salmon|smoked\s+salmon|lox/i,
    cuisineAffinities: ["Nordic", "Japanese", "Mediterranean"],
  },
  "salmon fillet": {
    categoryId: "skin_on_fish",
    aliases: ["salmon fillets"],
    cuisineAffinities: ["Nordic", "Japanese", "Mediterranean"],
  },
  "canned salmon": {
    categoryId: "canned_seafood_rte",
    aliases: ["smoked salmon", "lox"],
    legacy12DNodeId: "salmon",
    legacy5DNodeId: "fish",
  },
  "cod fillet": {
    categoryId: "delicate_seafood",
    aliases: ["cod", "tilapia", "halibut", "haddock", "white fish", "sea bass"],
    cuisineAffinities: ["Mediterranean", "Coastal"],
  },
  shrimp: {
    categoryId: "delicate_seafood",
    aliases: ["prawns", "scallops", "crab", "lobster", "seafood"],
    vectorOverride: { sweet: 0.28, umami: 0.72 },
    cuisineAffinities: ["Asian", "Mediterranean", "Coastal"],
  },
  "canned tuna": {
    categoryId: "canned_seafood_rte",
    aliases: ["tuna", "tuna fish", "sardines", "mackerel", "anchovies"],
    cuisineAffinities: ["Mediterranean", "Quick Bistro"],
  },

  // === PLANT PROTEIN & EGGS & GRILLING CHEESE ===
  "firm tofu": {
    categoryId: "plant_protein_searing",
    aliases: ["extra firm tofu", "tempeh", "seitan"],
    cuisineAffinities: ["Asian", "Plant-Forward"],
  },
  tofu: {
    categoryId: "plant_protein_searing",
    aliases: ["silken tofu"],
    cuisineAffinities: ["Asian", "Plant-Forward"],
  },
  "pasture-raised eggs": {
    categoryId: "avian_egg",
    aliases: ["egg", "large eggs", "egg whites"],
    excludeRegex: /eggplant|aubergine|egg\s*noodle|egg\s*roll|egg\s*tofu/i,
  },
  eggs: {
    categoryId: "avian_egg",
    excludeRegex: /eggplant|aubergine|egg\s*noodle|egg\s*roll|egg\s*tofu/i,
  },
  "canned black beans": {
    categoryId: "cooked_legume",
    excludeRegex: /green\s*beans/i,
    cuisineAffinities: ["Tex-Mex", "Latin"],
  },
  "black beans": {
    categoryId: "cooked_legume",
    aliases: ["kidney beans", "pinto beans", "cannellini beans", "white beans", "edamame"],
    excludeRegex: /green\s*beans/i,
    cuisineAffinities: ["Tex-Mex", "Mediterranean"],
  },
  "canned beans": {
    categoryId: "cooked_legume",
    aliases: ["beans"],
    excludeRegex: /green\s*beans|coffee\s*beans|vanilla\s*bean/i,
  },
  chickpeas: {
    categoryId: "cooked_legume",
    aliases: ["garbanzo beans", "garbanzos"],
    cuisineAffinities: ["Mediterranean", "Middle Eastern", "Indian"],
  },
  lentils: {
    categoryId: "cooked_legume",
    aliases: ["red lentils", "green lentils", "brown lentils", "beluga lentils"],
    cuisineAffinities: ["Indian", "Mediterranean"],
  },
  halloumi: {
    categoryId: "grilling_cheese",
    aliases: ["paneer", "queso fresco", "queso panela"],
    cuisineAffinities: ["Mediterranean", "Middle Eastern", "Indian"],
  },

  // === GRAINS, PASTA & BREADS ===
  rice: {
    categoryId: "absorption_grain",
    aliases: ["white rice", "brown rice", "basmati rice", "arborio rice", "sushi rice"],
    excludeRegex:
      /rice\s*vinegar|cauliflower\s*rice|broccoli\s*rice|rice\s*noodle|cooked\s+rice|fried\s+rice|rice\s*paper|rice\s*cake/i,
  },
  "jasmine rice": {
    categoryId: "absorption_grain",
    excludeRegex: /cooked\s+jasmine\s+rice/i,
  },
  "cooked rice": {
    categoryId: "cooked_grain_rte",
    aliases: ["day-old rice", "leftover rice", "microwave rice", "steamed rice"],
    cuisineAffinities: ["Asian", "Grain Bowl"],
  },
  quinoa: {
    categoryId: "absorption_grain",
    aliases: ["farro", "barley", "bulgur", "millet"],
    cuisineAffinities: ["Mediterranean", "Bowl"],
  },
  buckwheat: {
    categoryId: "absorption_grain",
    aliases: ["kasha", "buckwheat groats"],
    cuisineAffinities: ["Eastern European", "Nordic"],
  },
  couscous: {
    categoryId: "quick_absorption_grain",
    cuisineAffinities: ["Mediterranean", "North African"],
  },
  oats: {
    categoryId: "oat_porridge",
    aliases: ["rolled oats", "oatmeal", "steel-cut oats"],
  },
  "pasta & noodles": {
    categoryId: "boil_pasta",
    aliases: ["penne", "fusilli", "rigatoni", "macaroni", "fettuccine", "orzo", "noodles"],
  },
  pasta: {
    categoryId: "boil_pasta",
    aliases: ["dried pasta", "short pasta", "egg noodles"],
    excludeRegex: /cooked\s+pasta|tomato\s+paste/i,
    cuisineAffinities: ["Italian"],
  },
  linguine: {
    categoryId: "boil_pasta",
    cuisineAffinities: ["Italian"],
  },
  spaghetti: {
    categoryId: "boil_pasta",
    cuisineAffinities: ["Italian"],
  },
  "rice noodles": {
    categoryId: "quick_pasta_noodle",
    aliases: ["vermicelli", "pad thai noodles", "glass noodles"],
    cuisineAffinities: ["Asian", "Thai", "Vietnamese"],
  },
  "udon noodles": {
    categoryId: "quick_pasta_noodle",
    aliases: ["udon", "ramen noodles", "soba noodles", "lo mein"],
    cuisineAffinities: ["Japanese", "Asian"],
  },
  gnocchi: {
    categoryId: "quick_pasta_noodle",
    physicsOverride: { role: "starch_simmer", referenceCookSec: 210, burnThresholdSec: 420 },
    cuisineAffinities: ["Italian"],
  },
  "cooked pasta": {
    categoryId: "quick_pasta_noodle",
    aliases: ["leftover pasta"],
    physicsOverride: { role: "starch_simmer", referenceCookSec: 150, burnThresholdSec: 300 },
  },
  bread: {
    categoryId: "ready_flatbread_or_bread",
    aliases: ["sourdough", "baguette", "ciabatta", "toast", "brioche", "bun", "buns", "naan"],
    excludeRegex: /breadcrumb|breadcrumbs|breading/i,
  },
  "crusty bread": {
    categoryId: "ready_flatbread_or_bread",
  },
  pita: {
    categoryId: "ready_flatbread_or_bread",
    aliases: ["flatbread", "pita bread", "lavash"],
    cuisineAffinities: ["Mediterranean", "Middle Eastern"],
  },
  tortillas: {
    categoryId: "ready_flatbread_or_bread",
    aliases: ["tortilla", "flour tortilla", "corn tortillas", "wrap", "wraps"],
    cuisineAffinities: ["Tex-Mex", "Mexican"],
  },

  // === TUBERS & ROOTS & CRUCIFERS ===
  potatoes: {
    categoryId: "roasting_tuber",
    aliases: ["potato", "russet potato", "yukon gold", "baby potatoes", "fingerling potatoes"],
    excludeRegex: /sweet\s*potato/i,
  },
  "sweet potatoes": {
    categoryId: "roasting_tuber",
    aliases: ["yam", "yams"],
    legacy12DNodeId: "sweet_potato",
    vectorOverride: { sweet: 0.65, umami: 0.15, moisture: 0.5 },
  },
  "sweet potato": {
    categoryId: "roasting_tuber",
    legacy12DNodeId: "sweet_potato",
    vectorOverride: { sweet: 0.65, umami: 0.15, moisture: 0.5 },
  },
  carrots: {
    categoryId: "dense_root_veg",
    aliases: ["carrot", "parsnip", "beet", "beets", "turnip", "butternut squash", "pumpkin"],
  },
  broccoli: {
    categoryId: "cruciferous_floret",
    aliases: ["broccolini", "broccoli florets"],
    excludeRegex: /broccoli\s*rice|riced\s*broccoli/i,
  },
  cauliflower: {
    categoryId: "cruciferous_floret",
    aliases: ["cauliflower florets"],
    excludeRegex: /cauliflower\s*rice|riced\s*cauliflower/i,
  },
  "cauliflower rice": {
    categoryId: "riced_crucifer",
    aliases: ["riced cauliflower", "broccoli rice", "riced broccoli"],
  },
  cabbage: {
    categoryId: "shredded_cabbage_veg",
    aliases: ["red cabbage", "napa cabbage", "savoy cabbage", "brussels sprouts"],
  },

  // === VEGETABLES & FRUIT ===
  "bell peppers": {
    categoryId: "tender_fruiting_veg",
    aliases: ["red bell pepper", "yellow pepper", "sweet pepper"],
  },
  "bell pepper": {
    categoryId: "tender_fruiting_veg",
    aliases: ["capsicum"],
  },
  asparagus: {
    categoryId: "tender_fruiting_veg",
    legacy12DNodeId: "asparagus_beans",
    vectorOverride: { herbaceous: 0.48, bitter: 0.25 },
  },
  "green beans": {
    categoryId: "tender_fruiting_veg",
    aliases: ["string beans", "snap peas", "snow peas"],
    legacy12DNodeId: "asparagus_beans",
    vectorOverride: { crunch: 0.48, herbaceous: 0.4 },
  },
  mushrooms: {
    categoryId: "tender_fruiting_veg",
    aliases: ["mushroom", "cremini", "shiitake", "portobello", "button mushrooms"],
    legacy12DNodeId: "mushroom",
    vectorOverride: { umami: 0.85, moisture: 0.72 },
  },
  zucchini: {
    categoryId: "tender_fruiting_veg",
    aliases: ["courgette", "yellow squash"],
    legacy12DNodeId: "zucchini_eggplant",
  },
  eggplant: {
    categoryId: "tender_fruiting_veg",
    aliases: ["aubergine"],
    legacy12DNodeId: "zucchini_eggplant",
    physicsOverride: { referenceCookSec: 360, burnThresholdSec: 600 },
  },
  "roasted veg": {
    categoryId: "tender_fruiting_veg",
    aliases: ["roasted vegetables", "leftover roasted veggies"],
    physicsOverride: { referenceCookSec: 150, burnThresholdSec: 360 },
  },
  vegetable: {
    categoryId: "tender_fruiting_veg",
    aliases: ["mixed vegetables", "veggies", "stir fry mix", "celery", "fennel", "okra"],
  },
  vegetables: {
    categoryId: "tender_fruiting_veg",
  },
  "cherry tomatoes": {
    categoryId: "juicy_tomato_veg",
    aliases: ["grape tomatoes"],
  },
  tomatoes: {
    categoryId: "juicy_tomato_veg",
    aliases: ["tomato", "roma tomato", "heirloom tomato", "plum tomato"],
    excludeRegex: /tomato\s*paste|diced\s*tomato|canned\s*tomato|crushed\s*tomato/i,
  },
  "green peas": {
    categoryId: "quick_sweet_veg",
    aliases: ["peas", "frozen peas"],
    legacy12DNodeId: "peas_green",
  },
  "sweet corn": {
    categoryId: "quick_sweet_veg",
    aliases: ["corn", "corn kernels"],
    legacy12DNodeId: "corn_sweet",
  },
  spinach: {
    categoryId: "wilting_leafy_green",
    aliases: ["baby spinach", "kale", "arugula", "swiss chard", "collard greens", "watercress"],
  },
  "bok choy": {
    categoryId: "wilting_leafy_green",
    aliases: ["baby bok choy", "pak choi", "gai lan"],
    physicsOverride: { thermalDensity: 0.28, referenceCookSec: 120, burnThresholdSec: 240 },
    cuisineAffinities: ["Asian", "Chinese"],
  },
  cucumber: {
    categoryId: "crisp_salad_item",
    aliases: ["english cucumber", "persian cucumber", "lettuce", "romaine", "radish"],
    legacy12DNodeId: "cucumber_fresh",
  },
  avocado: {
    categoryId: "crisp_salad_item",
    aliases: ["ripe avocado"],
    legacy12DNodeId: "avocado",
    vectorOverride: { fat: 0.78, moisture: 0.65, crunch: 0.05 },
  },
  banana: {
    categoryId: "sweet_fruit",
    aliases: ["apple", "pear", "mango", "berries", "blueberries", "strawberries"],
  },

  // === AROMATICS, SPICES & HERBS ===
  onion: {
    categoryId: "hardy_allium",
    aliases: ["yellow onion", "red onion", "white onion", "onions", "shallot", "shallots", "leek"],
    excludeRegex: /green\s*onion|spring\s*onion/i,
  },
  garlic: {
    categoryId: "delicate_scorch_aromatic",
    aliases: ["garlic cloves", "minced garlic", "garlic clove"],
    excludeRegex: /garlic\s*powder/i,
  },
  ginger: {
    categoryId: "delicate_scorch_aromatic",
    aliases: ["ginger root", "grated ginger", "lemongrass", "jalapeno", "fresh chili"],
    legacy12DNodeId: "ginger",
    vectorOverride: { heat: 0.55, herbaceous: 0.35, astringency: 0.25 },
  },
  "fresh ginger": {
    categoryId: "delicate_scorch_aromatic",
    legacy12DNodeId: "ginger",
    vectorOverride: { heat: 0.55, herbaceous: 0.35, astringency: 0.25 },
  },
  "green onions": {
    categoryId: "scallion_chive_finish",
    aliases: ["spring onions", "chives"],
  },
  "green onion": {
    categoryId: "scallion_chive_finish",
  },
  scallions: {
    categoryId: "scallion_chive_finish",
    aliases: ["scallion"],
  },
  cilantro: {
    categoryId: "fresh_herb_finish",
    aliases: ["fresh coriander"],
    legacy12DNodeId: "fresh_cilantro",
  },
  "fresh cilantro": {
    categoryId: "fresh_herb_finish",
    legacy12DNodeId: "fresh_cilantro",
  },
  parsley: {
    categoryId: "fresh_herb_finish",
    aliases: ["flat-leaf parsley"],
    legacy12DNodeId: "fresh_parsley",
  },
  "fresh parsley": {
    categoryId: "fresh_herb_finish",
    legacy12DNodeId: "fresh_parsley",
  },
  "fresh herbs": {
    categoryId: "fresh_herb_finish",
    aliases: ["fresh basil", "basil", "dill", "mint", "tarragon"],
    excludeRegex: /basil\s*pesto/i,
    legacy12DNodeId: "fresh_parsley",
  },
  rosemary: {
    categoryId: "woody_aromatic_herb",
    aliases: ["sage", "oregano", "bay leaf"],
  },
  thyme: {
    categoryId: "woody_aromatic_herb",
  },
  "fresh thyme": {
    categoryId: "woody_aromatic_herb",
  },
  "red chili flakes": {
    categoryId: "dry_bloom_spice",
    aliases: [
      "chili flakes",
      "crushed red pepper",
      "cayenne",
      "chili powder",
      "cumin",
      "paprika",
      "smoked paprika",
      "turmeric",
      "coriander powder",
      "garam masala",
      "cinnamon",
    ],
    vectorOverride: { heat: 0.9 },
  },
  salt: {
    categoryId: "dry_bloom_spice",
    aliases: ["sea salt", "kosher salt", "flaky sea salt"],
    legacy5DNodeId: "salt",
    vectorOverride: { salty: 1.0, heat: 0, bitter: 0, astringency: 0 },
  },
  "black pepper": {
    categoryId: "dry_bloom_spice",
    aliases: ["cracked black pepper", "white pepper", "peppercorns", "pepper"],
    excludeRegex: /bell\s*pepper|chili\s*pepper|sweet\s*pepper|jalapeno|cayenne/i,
    legacy5DNodeId: "black_pepper",
    vectorOverride: { heat: 0.55, astringency: 0.25 },
  },

  // === OILS, FATS, DAIRY & CHEESES ===
  "olive oil": {
    categoryId: "cooking_lipid",
    aliases: ["extra virgin olive oil", "evoo"],
  },
  "cooking oil": {
    categoryId: "cooking_lipid",
    aliases: ["neutral oil", "canola oil", "avocado oil", "sunflower oil", "oil", "grapeseed oil"],
    excludeRegex: /sesame\s*oil|olive\s*oil/i,
  },
  "vegetable oil": {
    categoryId: "cooking_lipid",
    aliases: ["corn oil", "peanut oil"],
  },
  "sesame oil": {
    categoryId: "sesame_finishing_oil",
    cuisineAffinities: ["Asian", "Korean", "Chinese"],
  },
  "toasted sesame oil": {
    categoryId: "sesame_finishing_oil",
    cuisineAffinities: ["Asian", "Korean", "Chinese"],
  },
  butter: {
    categoryId: "finishing_fat_emulsifier",
    aliases: ["unsalted butter", "salted butter", "ghee"],
    excludeRegex: /butternut|peanut\s*butter|almond\s*butter|cashew\s*butter|apple\s*butter/i,
  },
  milk: {
    categoryId: "creamy_cooking_base",
    aliases: ["whole milk", "oat milk", "almond milk"],
    excludeRegex: /coconut\s*milk/i,
    vectorOverride: { fat: 0.28, moisture: 0.92, sweet: 0.2 },
  },
  "heavy cream": {
    categoryId: "creamy_cooking_base",
    aliases: ["double cream", "whipping cream", "half and half"],
  },
  "coconut cream": {
    categoryId: "creamy_cooking_base",
    vectorOverride: { fat: 0.88, sweet: 0.35 },
    cuisineAffinities: ["Thai", "Indian", "Southeast Asian"],
  },
  "coconut milk": {
    categoryId: "creamy_cooking_base",
    vectorOverride: { fat: 0.65, sweet: 0.28, moisture: 0.88 },
    cuisineAffinities: ["Thai", "Indian", "Southeast Asian"],
  },
  "sour cream": {
    categoryId: "cold_emulsion_dip",
    aliases: ["creme fraiche"],
    legacy12DNodeId: "cream_coconut",
    legacy5DNodeId: "heavy_cream",
    isCondiment: false,
    vectorOverride: { fat: 0.65, sour: 0.45, moisture: 0.72 },
  },
  yogurt: {
    categoryId: "cold_emulsion_dip",
    aliases: ["greek yogurt", "plain yogurt", "kefir"],
    legacy12DNodeId: "cream_coconut",
    legacy5DNodeId: "heavy_cream",
    isCondiment: false,
    vectorOverride: { fat: 0.3, sour: 0.58, moisture: 0.82 },
  },
  "cream cheese": {
    categoryId: "melting_umami_cheese",
    aliases: ["mascarpone", "ricotta", "goat cheese"],
    vectorOverride: { fat: 0.82, sour: 0.22, salty: 0.35, umami: 0.45 },
  },
  "cottage cheese": {
    categoryId: "cold_emulsion_dip",
    legacy12DNodeId: "cheese_umami",
    legacy5DNodeId: "parmesan",
    isCondiment: false,
    vectorOverride: { fat: 0.25, salty: 0.4, umami: 0.4, moisture: 0.75 },
  },
  cheese: {
    categoryId: "melting_umami_cheese",
    aliases: ["shredded cheese", "monterey jack", "gruyere", "swiss cheese"],
    excludeRegex: /cream\s*cheese|cottage\s*cheese|halloumi|paneer/i,
  },
  parmesan: {
    categoryId: "melting_umami_cheese",
    aliases: ["parmigiano", "pecorino", "grated parmesan"],
    vectorOverride: { umami: 0.96, salty: 0.85, fat: 0.72 },
    cuisineAffinities: ["Italian"],
  },
  mozzarella: {
    categoryId: "melting_umami_cheese",
    aliases: ["fresh mozzarella", "burrata"],
    vectorOverride: { fat: 0.75, salty: 0.42, umami: 0.55 },
    cuisineAffinities: ["Italian"],
  },
  cheddar: {
    categoryId: "melting_umami_cheese",
    aliases: ["sharp cheddar", "cheddar cheese"],
    vectorOverride: { umami: 0.78, salty: 0.7, fat: 0.8 },
  },
  feta: {
    categoryId: "melting_umami_cheese",
    aliases: ["feta cheese"],
    physicsOverride: { role: "herb_finish", referenceCookSec: 15, burnThresholdSec: 45 },
    vectorOverride: { salty: 0.88, sour: 0.4, umami: 0.72, fat: 0.68 },
    cuisineAffinities: ["Mediterranean", "Greek"],
  },
  "dairy & cheese": {
    categoryId: "melting_umami_cheese",
  },
  "nutritional yeast": {
    categoryId: "melting_umami_cheese",
    physicsOverride: { role: "herb_finish", referenceCookSec: 15, burnThresholdSec: 45 },
    vectorOverride: { umami: 0.92, salty: 0.45, fat: 0.15 },
    isCondiment: true,
  },

  // === CONDIMENTS, SAUCES, LIQUIDS & ACIDS ===
  "soy sauce": {
    categoryId: "concentrated_umami_sauce",
    aliases: ["tamari", "shoyu", "coconut aminos", "fish sauce", "oyster sauce", "worcestershire"],
    cuisineAffinities: ["Asian", "Japanese", "Chinese"],
  },
  "miso paste": {
    categoryId: "concentrated_umami_sauce",
    aliases: ["white miso", "red miso", "miso", "gochujang"],
    legacy12DNodeId: "miso_paste",
    vectorOverride: { umami: 0.96, salty: 0.82, sweet: 0.25 },
    cuisineAffinities: ["Japanese", "Korean"],
  },
  "balsamic glaze": {
    categoryId: "sweet_glaze_paste",
    aliases: ["teriyaki glaze", "hoisin sauce"],
    legacy12DNodeId: "balsamic_glaze",
    legacy5DNodeId: "vinegar",
    vectorOverride: { sweet: 0.75, sour: 0.55, umami: 0.3 },
  },
  "tomato paste": {
    categoryId: "sweet_glaze_paste",
    aliases: ["concentrated tomato paste"],
    legacy12DNodeId: "tomato",
    legacy5DNodeId: "tomato",
    vectorOverride: { umami: 0.88, sweet: 0.45, sour: 0.48 },
  },
  honey: {
    categoryId: "sweet_glaze_paste",
    aliases: ["maple syrup", "agave", "brown sugar", "mirin"],
    vectorOverride: { sweet: 0.96, umami: 0.05, sour: 0.05 },
  },
  broth: {
    categoryId: "bulk_simmer_liquid",
    aliases: ["vegetable broth", "beef broth", "stock", "dashi"],
  },
  "chicken broth": {
    categoryId: "bulk_simmer_liquid",
    aliases: ["chicken stock"],
  },
  "diced tomatoes": {
    categoryId: "bulk_simmer_liquid",
    legacy12DNodeId: "tomato",
    legacy5DNodeId: "tomato",
    vectorOverride: { umami: 0.65, sour: 0.5, sweet: 0.35, moisture: 0.92 },
  },
  "canned tomatoes": {
    categoryId: "bulk_simmer_liquid",
    aliases: ["crushed tomatoes", "whole peeled tomatoes"],
    legacy12DNodeId: "tomato",
    legacy5DNodeId: "tomato",
    vectorOverride: { umami: 0.7, sour: 0.52, sweet: 0.35, moisture: 0.92 },
  },
  passata: {
    categoryId: "bulk_simmer_liquid",
    aliases: ["tomato puree", "marinara sauce", "tomato sauce"],
    legacy12DNodeId: "tomato",
    legacy5DNodeId: "tomato",
    vectorOverride: { umami: 0.75, sour: 0.48, sweet: 0.4, moisture: 0.9 },
  },
  mayo: {
    categoryId: "cold_emulsion_dip",
    aliases: ["aioli"],
    vectorOverride: { fat: 0.9, sour: 0.25, salty: 0.35 },
  },
  mayonnaise: {
    categoryId: "cold_emulsion_dip",
    vectorOverride: { fat: 0.9, sour: 0.25, salty: 0.35 },
  },
  "dijon mustard": {
    categoryId: "cold_emulsion_dip",
    aliases: ["whole grain mustard"],
    vectorOverride: { sour: 0.55, heat: 0.42, astringency: 0.35, fat: 0.1 },
  },
  mustard: {
    categoryId: "cold_emulsion_dip",
    aliases: ["yellow mustard"],
    vectorOverride: { sour: 0.55, heat: 0.38, astringency: 0.3, fat: 0.1 },
  },
  tahini: {
    categoryId: "cold_emulsion_dip",
    aliases: ["sesame paste", "peanut butter", "almond butter", "hummus"],
    legacy12DNodeId: "tahini_paste",
    vectorOverride: { fat: 0.85, bitter: 0.28, umami: 0.35 },
    cuisineAffinities: ["Middle Eastern", "Mediterranean"],
  },
  "basil pesto": {
    categoryId: "cold_emulsion_dip",
    aliases: ["pesto"],
    legacy12DNodeId: "pesto_sauce",
    vectorOverride: { herbaceous: 0.9, fat: 0.82, umami: 0.65, alliaceous: 0.45 },
    cuisineAffinities: ["Italian"],
  },
  "hot sauce": {
    categoryId: "cold_emulsion_dip",
    aliases: ["sriracha", "tabasco", "chili crisp", "sambal oelek", "harissa"],
    legacy12DNodeId: "chili",
    legacy5DNodeId: "chili",
    vectorOverride: { heat: 0.95, sour: 0.45, salty: 0.5 },
  },
  salsa: {
    categoryId: "cold_emulsion_dip",
    aliases: ["pico de gallo", "salsa verde"],
    legacy12DNodeId: "tomato",
    legacy5DNodeId: "tomato",
    vectorOverride: { sour: 0.5, heat: 0.45, umami: 0.4, moisture: 0.88 },
  },
  ketchup: {
    categoryId: "cold_emulsion_dip",
    aliases: ["bbq sauce", "barbecue sauce"],
    legacy12DNodeId: "tomato",
    legacy5DNodeId: "tomato",
    vectorOverride: { sweet: 0.72, sour: 0.45, umami: 0.55, salty: 0.5 },
  },
  lemon: {
    categoryId: "bright_acid",
    aliases: ["lemon juice", "lemon zest", "citrus"],
    legacy12DNodeId: "lemon",
    legacy5DNodeId: "lemon",
  },
  lime: {
    categoryId: "bright_acid",
    aliases: ["lime juice", "lime zest"],
    legacy12DNodeId: "lime",
    legacy5DNodeId: "lemon",
  },
  vinegar: {
    categoryId: "bright_acid",
    aliases: ["red wine vinegar", "white wine vinegar", "sherry vinegar", "balsamic vinegar"],
    excludeRegex: /rice\s*vinegar|apple\s*cider\s*vinegar/i,
    legacy12DNodeId: "vinegar",
    legacy5DNodeId: "vinegar",
  },
  "apple cider vinegar": {
    categoryId: "bright_acid",
    aliases: ["acv"],
    legacy12DNodeId: "vinegar",
    legacy5DNodeId: "vinegar",
    vectorOverride: { sour: 0.9, sweet: 0.15, astringency: 0.35 },
  },
  "rice vinegar": {
    categoryId: "bright_acid",
    aliases: ["seasoned rice vinegar"],
    legacy12DNodeId: "rice_vinegar",
    legacy5DNodeId: "vinegar",
    vectorOverride: { sour: 0.85, sweet: 0.25 },
  },
  capers: {
    categoryId: "bright_acid",
    aliases: ["olives", "kalamata olives", "green olives", "pickles"],
    legacy12DNodeId: "olives_capers",
    legacy5DNodeId: "lemon",
    vectorOverride: { salty: 0.85, sour: 0.65, umami: 0.45, astringency: 0.35 },
  },
  "toasted sesame seeds": {
    categoryId: "crunch_topper",
    aliases: [
      "sesame seeds",
      "walnuts",
      "almonds",
      "peanuts",
      "cashews",
      "pine nuts",
      "pepitas",
      "pumpkin seeds",
      "crispy shallots",
      "breadcrumbs",
      "panko",
    ],
    vectorOverride: { crunch: 0.95, fat: 0.7, umami: 0.3 },
  },
};

const RESOLVED_ITEM_CACHE = new Map<string, ResolvedCulinaryItem | null>();
registerMemoryCacheReset(() => RESOLVED_ITEM_CACHE.clear());

const CATEGORY_INHERITED_KEYS = new Map<string, string>();
for (const key of Object.keys(UNIFIED_CULINARY_REGISTRY)) {
  CATEGORY_INHERITED_KEYS.set(key.toLowerCase(), key);
}

interface AliasSearchRecord {
  canonicalKey: string;
  aliasLower: string;
  regex: RegExp;
}

const ALIAS_INDEX: AliasSearchRecord[] = [];
function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

for (const [canonicalKey, entry] of Object.entries(UNIFIED_CULINARY_REGISTRY)) {
  const candidates = [canonicalKey, ...(entry.aliases ?? [])];
  for (const cand of candidates) {
    const aliasLower = cand.toLowerCase().trim();
    if (!aliasLower) continue;
    ALIAS_INDEX.push({
      canonicalKey,
      aliasLower,
      regex: new RegExp(`\\b${escapeRegExp(aliasLower)}\\b`, "i"),
    });
  }
}
// Longest aliases first so "rice vinegar" beats "rice" and "bell pepper" beats "pepper"
ALIAS_INDEX.sort((a, b) => b.aliasLower.length - a.aliasLower.length);

function materializeResolvedItem(
  canonicalKey: string,
  entry: CulinaryRegistryEntry,
  isExplicitEntry: boolean,
): ResolvedCulinaryItem {
  const category = CULINARY_CATEGORIES[entry.categoryId];
  const physics: CulinaryPhysicsProfile = entry.physicsOverride
    ? { ...category.physics, ...entry.physicsOverride }
    : { ...category.physics };
  const vector12D: FlavorVector12D = entry.vectorOverride
    ? { ...category.defaultVector12D, ...entry.vectorOverride }
    : { ...category.defaultVector12D };

  return {
    canonicalKey,
    categoryId: entry.categoryId,
    category,
    physics,
    vector12D,
    legacy12DNodeId: entry.legacy12DNodeId ?? category.legacy12DNodeId,
    legacy5DNodeId: entry.legacy5DNodeId ?? category.legacy5DNodeId,
    legacy5DRoles: [...category.legacy5DRoles],
    waterContent: category.waterContent,
    emulsifierType: entry.emulsifierType ?? category.emulsifierType,
    smokePointC: category.smokePointC,
    portionTier: category.portionTier,
    safetyTag: category.safetyTag,
    isCondiment: entry.isCondiment ?? category.isCondiment,
    isMealBase: entry.isMealBase ?? category.isMealBase,
    isExplicitEntry,
    cuisineAffinities: entry.cuisineAffinities ? [...entry.cuisineAffinities] : [],
  };
}

/**
 * Normalizes raw localized/compound ingredient names and resolves them to unified
 * physical, chemical, sensory, and safety metadata. Returns `null` when unknown.
 */
export function resolveCulinaryItem(rawName: string): ResolvedCulinaryItem | null {
  const trimmed = (rawName || "").trim();
  if (!trimmed) return null;

  const cacheKey = trimmed.toLowerCase();
  if (RESOLVED_ITEM_CACHE.has(cacheKey)) {
    return RESOLVED_ITEM_CACHE.get(cacheKey) ?? null;
  }

  // Non-food tea guard ("tea" must never hit "steak")
  if (/^\s*(?:green|black|herbal|iced)?\s*tea\s*$/i.test(cacheKey)) {
    RESOLVED_ITEM_CACHE.set(cacheKey, null);
    return null;
  }

  // Special multi-word collision normalizations before canonical lookup
  if (/\b(?:eggplant|aubergine)s?\b/i.test(cacheKey)) {
    const hit = UNIFIED_CULINARY_REGISTRY["eggplant"]!;
    const resolved = materializeResolvedItem("eggplant", hit, true);
    RESOLVED_ITEM_CACHE.set(cacheKey, resolved);
    return resolved;
  }
  if (/\b(?:egg\s*noodles?|rice\s*vermicelli|udon|ramen|soba)\b/i.test(cacheKey)) {
    const key = /\b(?:udon|ramen|soba|vermicelli)\b/i.test(cacheKey) ? "udon noodles" : "pasta";
    const hit = UNIFIED_CULINARY_REGISTRY[key]!;
    const resolved = materializeResolvedItem(key, hit, true);
    RESOLVED_ITEM_CACHE.set(cacheKey, resolved);
    return resolved;
  }
  if (/\b(?:cauliflower|broccoli)\s*rice\b|\briced\s+(?:cauliflower|broccoli)\b/i.test(cacheKey)) {
    const hit = UNIFIED_CULINARY_REGISTRY["cauliflower rice"]!;
    const resolved = materializeResolvedItem("cauliflower rice", hit, true);
    RESOLVED_ITEM_CACHE.set(cacheKey, resolved);
    return resolved;
  }
  if (/\b(?:canned|smoked|tinned)\s+salmon\b|\blox\b/i.test(cacheKey)) {
    const hit = UNIFIED_CULINARY_REGISTRY["canned salmon"]!;
    const resolved = materializeResolvedItem("canned salmon", hit, true);
    RESOLVED_ITEM_CACHE.set(cacheKey, resolved);
    return resolved;
  }

  const dictCanonical = (resolveEnglishCanonicalIngredient(trimmed) ?? trimmed)
    .toLowerCase()
    .trim();

  // 1. Direct O(1) match via canonical dictionary name or raw lowercase key
  for (const probe of [dictCanonical, cacheKey]) {
    const directKey = CATEGORY_INHERITED_KEYS.get(probe);
    if (directKey) {
      const entry = UNIFIED_CULINARY_REGISTRY[directKey]!;
      if (!entry.excludeRegex || !entry.excludeRegex.test(cacheKey)) {
        const resolved = materializeResolvedItem(directKey, entry, true);
        RESOLVED_ITEM_CACHE.set(cacheKey, resolved);
        return resolved;
      }
    }
  }

  // 2. Longest word-boundary alias scan across cleaned variants
  for (const probe of [cacheKey, dictCanonical]) {
    if (!probe) continue;
    for (const rec of ALIAS_INDEX) {
      if (rec.regex.test(probe)) {
        const entry = UNIFIED_CULINARY_REGISTRY[rec.canonicalKey]!;
        if (entry.excludeRegex && entry.excludeRegex.test(probe)) {
          continue;
        }
        const resolved = materializeResolvedItem(rec.canonicalKey, entry, true);
        RESOLVED_ITEM_CACHE.set(cacheKey, resolved);
        return resolved;
      }
    }
  }

  RESOLVED_ITEM_CACHE.set(cacheKey, null);
  return null;
}

/**
 * Returns `true` if `rawName` resolves directly to a registered culinary entry.
 */
export function hasExplicitRegistryEntry(rawName: string): boolean {
  return resolveCulinaryItem(rawName) !== null;
}

export function getAllRegisteredIngredientKeys(): string[] {
  return Object.keys(UNIFIED_CULINARY_REGISTRY);
}
