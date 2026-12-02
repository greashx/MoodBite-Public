import { resolveEnglishCanonicalIngredient } from "../i18n/culinaryDictionary";

export type CommonAllergen =
  "gluten" | "dairy" | "eggs" | "peanuts" | "tree_nuts" | "shellfish" | "fish" | "soy" | "sesame";

export const ALLERGEN_SYNONYM_DICTIONARY: Record<CommonAllergen, string[]> = {
  gluten: [
    "gluten",
    "wheat",
    "flour",
    "pasta",
    "spaghetti",
    "penne",
    "macaroni",
    "fettuccine",
    "linguine",
    "noodle",
    "noodles",
    "ramen",
    "udon",
    "bread",
    "breadcrumbs",
    "breadcrumb",
    "toast",
    "crouton",
    "croutons",
    "barley",
    "rye",
    "naan",
    "pita",
    "tortilla",
    "malt",
    "malt vinegar",
    "semolina",
    "couscous",
    "spelt",
    "farro",
    "bulgur",
    "seitan",
    "soy sauce",
    "shoyu",
    "teriyaki sauce",
    "hoisin sauce",
    "panko",
    "beer",
    "lager",
  ],
  dairy: [
    "dairy",
    "milk",
    "butter",
    "cream",
    "heavy cream",
    "half and half",
    "cheese",
    "parmesan",
    "cheddar",
    "mozzarella",
    "feta",
    "ricotta",
    "brie",
    "gouda",
    "provolone",
    "swiss cheese",
    "goat cheese",
    "pecorino",
    "sour cream",
    "creme fraiche",
    "yogurt",
    "yoghurt",
    "ghee",
    "whey",
    "casein",
    "sodium caseinate",
    "buttermilk",
    "mascarpone",
    "pesto",
    "caesar dressing",
  ],
  eggs: [
    "egg",
    "eggs",
    "egg white",
    "egg whites",
    "egg yolk",
    "egg yolks",
    "mayo",
    "mayonnaise",
    "aioli",
    "meringue",
    "custard",
    "caesar dressing",
  ],
  peanuts: [
    "peanut",
    "peanuts",
    "peanut butter",
    "peanut oil",
    "groundnut",
    "groundnut oil",
    "arachis",
    "arachis hypogaea",
    "satay",
  ],
  tree_nuts: [
    "tree nut",
    "tree nuts",
    "almond",
    "almonds",
    "almond flour",
    "almond milk",
    "walnut",
    "walnuts",
    "cashew",
    "cashews",
    "pecan",
    "pecans",
    "pistachio",
    "pistachios",
    "hazelnut",
    "hazelnuts",
    "pine nut",
    "pine nuts",
    "macadamia",
    "praline",
    "marzipan",
    "frangipane",
    "nutella",
    "pesto",
  ],
  shellfish: [
    "shellfish",
    "crustacean",
    "shrimp",
    "prawn",
    "prawns",
    "crab",
    "crabmeat",
    "lobster",
    "crawfish",
    "crayfish",
    "clam",
    "clams",
    "mussel",
    "mussels",
    "oyster",
    "oysters",
    "scallop",
    "scallops",
    "squid",
    "calamari",
    "octopus",
    "shrimp paste",
    "oyster sauce",
  ],
  fish: [
    "fish",
    "salmon",
    "tuna",
    "cod",
    "halibut",
    "trout",
    "tilapia",
    "bass",
    "snapper",
    "anchovy",
    "anchovies",
    "sardine",
    "sardines",
    "mackerel",
    "fish sauce",
    "worcestershire",
    "worcestershire sauce",
    "bonito",
    "dashi",
    "caesar dressing",
  ],
  soy: [
    "soy",
    "soya",
    "soybean",
    "soybeans",
    "tofu",
    "tempeh",
    "edamame",
    "miso",
    "tamari",
    "soy sauce",
    "shoyu",
    "soy milk",
    "natto",
    "teriyaki sauce",
    "hoisin sauce",
  ],
  sesame: [
    "sesame",
    "sesame seed",
    "sesame seeds",
    "sesame oil",
    "tahini",
    "gomasio",
    "gomashio",
    "za'atar",
    "zaatar",
    "hummus",
  ],
};

const MEAT_KEYWORDS = [
  "chicken",
  "turkey",
  "duck",
  "hen",
  "poultry",
  "beef",
  "steak",
  "lamb",
  "veal",
  "pork",
  "bacon",
  "pancetta",
  "prosciutto",
  "ham",
  "mince",
  "ground beef",
  "ground pork",
  "ground turkey",
  "ground chicken",
  "sausage",
  "chorizo",
  "gelatin",
  "lard",
  "chicken broth",
  "beef broth",
  "chicken stock",
  "beef stock",
  "bone broth",
];

function normalizeTerm(term: unknown): string {
  if (typeof term !== "string") return "";
  return term.toLowerCase().trim().replace(/[-_]/g, " ");
}

/**
 * Detects any Big 9 allergens present in a given ingredient text string.
 * Handles multi-word phrases and individual word tokens.
 */
function detectAllergensInSingleTerm(ingredientName: string): CommonAllergen[] {
  const normalized = normalizeTerm(ingredientName);
  if (!normalized) return [];

  // Break into clean word tokens
  const words = normalized.split(/[^a-z0-9']+/).filter(Boolean);
  const detected = new Set<CommonAllergen>();

  for (const [allergenKey, synonyms] of Object.entries(ALLERGEN_SYNONYM_DICTIONARY) as [
    CommonAllergen,
    string[],
  ][]) {
    for (const rawSynonym of synonyms) {
      const synonym = normalizeTerm(rawSynonym);
      // Multi-word synonym match (e.g. "soy sauce", "peanut butter", "egg white")
      if (synonym.includes(" ")) {
        if (normalized.includes(synonym)) {
          detected.add(allergenKey);
          break;
        }
      } else {
        // Single word: match exact token or plural/singular variation
        const match = words.some(
          (w) =>
            w === synonym ||
            w === synonym + "s" ||
            (synonym.endsWith("s") && w === synonym.slice(0, -1)),
        );
        if (match) {
          detected.add(allergenKey);
          break;
        }
      }
    }
  }

  // --- Safe Substitute & False-Positive Suppressor Rules ---
  if (detected.has("gluten")) {
    const isGlutenFreeSubstitute =
      /\bgluten\s*free\b|\bgf\b/.test(normalized) ||
      /\b(rice|corn|zucchini|shirataki|kelp|glass|cellophane|sweet potato|buckwheat|soba)\s*noodles?\b/.test(
        normalized,
      ) ||
      /\b(rice|almond|coconut|chickpea|tapioca|cassava|potato)\s*flour\b/.test(normalized) ||
      /\bcorn\s*tortillas?\b/.test(normalized) ||
      /\bcoconut\s*aminos\b/.test(normalized);

    if (isGlutenFreeSubstitute) {
      detected.delete("gluten");
    }
  }

  if (detected.has("dairy")) {
    const isDairyFreeSubstitute =
      /\bdairy\s*free\b|\bvegan\b|\bplant\s*based\b/.test(normalized) ||
      /\b(coconut|almond|oat|soy|rice|cashew|hemp|flax|macadamia)\s*(milk|cream|yogurt|yoghurt|cheese|butter)\b/.test(
        normalized,
      ) ||
      /\b(sunflower\s*seed|pumpkin\s*seed|apple|peanut|almond|cookie)\s*butter\b/.test(
        normalized,
      ) ||
      /\bcocoa\s*butter\b/.test(normalized);

    if (isDairyFreeSubstitute) {
      detected.delete("dairy");
    }
  }

  if (detected.has("soy")) {
    const isSoyFreeSubstitute =
      /\bsoy\s*free\b/.test(normalized) || /\bcoconut\s*aminos\b/.test(normalized);

    if (isSoyFreeSubstitute) {
      detected.delete("soy");
    }
  }

  if (detected.has("peanuts")) {
    const isPeanutFreeSubstitute =
      /\bpeanut\s*free\b|\bnut\s*free\b/.test(normalized) ||
      /\b(sunflower|pumpkin|sesame|soy|cookie)\s*butter\b/.test(normalized);

    if (isPeanutFreeSubstitute) {
      detected.delete("peanuts");
    }
  }

  if (detected.has("tree_nuts")) {
    const isNutFreeSubstitute =
      /\bnut\s*free\b/.test(normalized) ||
      /\b(sunflower|pumpkin)\s*(seed|seeds|butter)\b/.test(normalized);

    if (isNutFreeSubstitute) {
      detected.delete("tree_nuts");
    }
  }

  if (detected.has("eggs")) {
    const isEggFreeSubstitute =
      /\b(egg\s*free|vegan|plant\s*based)\s*(mayo|mayonnaise|aioli)\b/.test(normalized) ||
      /\bchickpea\s*flour\s*batter\b/.test(normalized);

    if (isEggFreeSubstitute) {
      detected.delete("eggs");
    }
  }

  return Array.from(detected);
}

/**
 * Detects any Big 9 allergens present in a given ingredient text string (English, Russian, or German).
 * Handles multi-word phrases and individual word tokens.
 */
export function detectAllergensInIngredient(ingredientName: string): CommonAllergen[] {
  const rawDetected = detectAllergensInSingleTerm(ingredientName);
  const canonical =
    typeof ingredientName === "string" ? resolveEnglishCanonicalIngredient(ingredientName) : null;
  if (canonical && canonical.toLowerCase().trim() !== ingredientName.toLowerCase().trim()) {
    const canonDetected = detectAllergensInSingleTerm(canonical);
    return Array.from(new Set([...rawDetected, ...canonDetected]));
  }
  return rawDetected;
}

export interface AllergenViolation {
  allergen: string;
  ingredient: string;
  rule: string;
}

export const DIETARY_FAMILY_DICTIONARY = {
  pork: [
    "pork",
    "bacon",
    "pancetta",
    "prosciutto",
    "ham",
    "lard",
    "pork chop",
    "pork chops",
    "pork loin",
    "pork belly",
    "ground pork",
    "sausage",
    "chorizo",
    "guanciale",
    "pepperoni",
    "salami",
    "carnitas",
    "pork ribs",
    "spam",
  ],
  alcohol: [
    "alcohol",
    "wine",
    "red wine",
    "white wine",
    "beer",
    "lager",
    "ale",
    "sake",
    "mirin",
    "rum",
    "vodka",
    "whiskey",
    "whisky",
    "bourbon",
    "brandy",
    "cognac",
    "sherry",
    "marsala",
    "vermouth",
    "liqueur",
    "gin",
    "tequila",
    "cider",
    "cooking wine",
    "shaoxing wine",
    "rice wine",
  ],
  mushroom: [
    "mushroom",
    "mushrooms",
    "shiitake",
    "cremini",
    "portobello",
    "portabella",
    "porcini",
    "button mushroom",
    "white mushroom",
    "oyster mushroom",
    "chanterelle",
    "enoki",
    "maitake",
    "morel",
    "truffle",
    "truffles",
    "fungus",
  ],
  cilantro: ["cilantro", "coriander", "coriander leaves", "fresh coriander", "chinese parsley"],
  allium: [
    "allium",
    "onion",
    "onions",
    "red onion",
    "yellow onion",
    "white onion",
    "green onion",
    "scallion",
    "scallions",
    "spring onion",
    "shallot",
    "shallots",
    "garlic",
    "garlic powder",
    "garlic clove",
    "leek",
    "leeks",
    "chive",
    "chives",
    "ramps",
  ],
  nightshades: [
    "nightshade",
    "nightshades",
    "tomato",
    "tomatoes",
    "potato",
    "potatoes",
    "eggplant",
    "aubergine",
    "bell pepper",
    "bell peppers",
    "chili",
    "chilies",
    "chilli",
    "cayenne",
    "paprika",
    "pimento",
    "tomatillo",
    "tabasco",
    "jalapeno",
    "habanero",
  ],
  caffeine: [
    "caffeine",
    "coffee",
    "espresso",
    "tea",
    "black tea",
    "green tea",
    "matcha",
    "yerba mate",
    "cocoa",
    "cacao",
    "dark chocolate",
    "chocolate",
    "energy drink",
    "cola",
  ],
};

function matchesWholeWord(haystack: string, needle: string): boolean {
  if (!haystack || !needle) return false;
  if (haystack === needle) return true;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i");
  return regex.test(haystack);
}

/**
 * Expands a dietary block term into synonyms and related culinary family members.
 */
export function expandCustomDietaryBlock(block: string): string[] {
  const rawNorm = normalizeTerm(block);
  if (!rawNorm) return [];
  const canonical = resolveEnglishCanonicalIngredient(block);
  const norm = canonical ? normalizeTerm(canonical) : rawNorm;

  const expanded = new Set<string>();
  expanded.add(rawNorm);
  expanded.add(norm);

  // If plural/singular
  if (norm.endsWith("s")) {
    expanded.add(norm.slice(0, -1));
  } else {
    expanded.add(norm + "s");
  }

  // Check if matches a known family key
  const cleanKey = norm
    .replace(/-free$/, "")
    .replace(/^no\s+/, "")
    .trim();
  if (cleanKey === "meat") {
    for (const m of [
      "chicken",
      "beef",
      "steak",
      "pork",
      "lamb",
      "turkey",
      "duck",
      "bacon",
      "sausage",
      "meat",
      "mince",
    ]) {
      expanded.add(m);
    }
  } else if (cleanKey === "poultry") {
    for (const m of ["chicken", "turkey", "duck", "poultry"]) {
      expanded.add(m);
    }
  } else if (cleanKey === "beef") {
    for (const m of ["beef", "steak", "sirloin", "ribeye"]) {
      expanded.add(m);
    }
  }
  const dict = DIETARY_FAMILY_DICTIONARY as Record<string, readonly string[] | undefined>;
  const famList = dict[cleanKey];
  if (famList) {
    for (const syn of famList) {
      expanded.add(normalizeTerm(syn));
    }
  }

  // Check if it matches an entry inside any family dictionary (whole-word boundary check)
  for (const [famKey, members] of Object.entries(DIETARY_FAMILY_DICTIONARY)) {
    const isMatch =
      famKey === cleanKey ||
      members.some((m) => {
        const normM = normalizeTerm(m);
        return (
          normM === cleanKey ||
          matchesWholeWord(cleanKey, normM) ||
          matchesWholeWord(normM, cleanKey)
        );
      });
    if (isMatch) {
      expanded.add(famKey);
      for (const m of members) {
        expanded.add(normalizeTerm(m));
      }
    }
  }

  // Check if it matches a Big 9 allergen
  for (const [allergenKey, members] of Object.entries(ALLERGEN_SYNONYM_DICTIONARY)) {
    if (allergenKey === cleanKey || members.some((m) => normalizeTerm(m) === cleanKey)) {
      expanded.add(allergenKey);
      for (const m of members) {
        expanded.add(normalizeTerm(m));
      }
    }
  }

  return Array.from(expanded);
}

/**
 * Maps dietary preference strings (e.g., "gluten-free", "vegan", "vegetarian", "dairy-free",
 * "pork-free", "alcohol-free", etc.) into normalized allergen tags and dietary checks.
 */
function expandExclusionTags(exclusions: string[]): {
  targetAllergens: Set<string>;
  isVegan: boolean;
  isVegetarian: boolean;
  isPorkFree: boolean;
  isAlcoholFree: boolean;
  isMushroomFree: boolean;
  isCilantroFree: boolean;
  isAlliumFree: boolean;
  isNightshadesFree: boolean;
  isCaffeineFree: boolean;
  customBlocks: { original: string; expandedTerms: string[] }[];
} {
  const targetAllergens = new Set<string>();
  let isVegan = false;
  let isVegetarian = false;
  let isPorkFree = false;
  let isAlcoholFree = false;
  let isMushroomFree = false;
  let isCilantroFree = false;
  let isAlliumFree = false;
  let isNightshadesFree = false;
  let isCaffeineFree = false;
  const customBlocks: { original: string; expandedTerms: string[] }[] = [];

  const hasWord = (text: string, words: string[]): boolean =>
    words.some((w) => new RegExp(`\\b${w}\\b`, "i").test(text));

  for (const raw of exclusions) {
    const term = normalizeTerm(raw);
    if (!term) continue;

    if (hasWord(term, ["gluten"]) || term === "gluten free" || term === "no gluten") {
      targetAllergens.add("gluten");
      continue;
    }
    if (
      hasWord(term, ["dairy", "lactose"]) ||
      term === "dairy free" ||
      term === "lactose free" ||
      term === "no dairy"
    ) {
      targetAllergens.add("dairy");
      continue;
    }
    if (hasWord(term, ["egg", "eggs"]) || term === "egg free" || term === "no eggs") {
      targetAllergens.add("eggs");
      continue;
    }
    if (
      hasWord(term, ["peanut", "peanuts", "groundnut", "groundnuts"]) ||
      term === "peanut free" ||
      term === "no peanuts"
    ) {
      targetAllergens.add("peanuts");
      continue;
    }
    if (
      hasWord(term, ["nut", "nuts", "tree nut", "tree nuts"]) ||
      term === "nut free" ||
      term === "no nuts" ||
      term === "tree nut free"
    ) {
      targetAllergens.add("peanuts");
      targetAllergens.add("tree_nuts");
      continue;
    }
    if (hasWord(term, ["shellfish"]) || term === "no shellfish") {
      targetAllergens.add("shellfish");
      continue;
    }
    if (hasWord(term, ["fish"]) || term === "no fish") {
      targetAllergens.add("fish");
      continue;
    }
    if (hasWord(term, ["soy", "soybean", "soybeans"]) || term === "soy free" || term === "no soy") {
      targetAllergens.add("soy");
      continue;
    }
    if (hasWord(term, ["sesame"]) || term === "sesame free" || term === "no sesame") {
      targetAllergens.add("sesame");
      continue;
    }

    if (term === "vegan" || term === "strictly vegan" || term === "plant based") {
      isVegan = true;
      targetAllergens.add("dairy");
      targetAllergens.add("eggs");
      targetAllergens.add("fish");
      targetAllergens.add("shellfish");
      continue;
    }

    if (term === "vegetarian" || term === "lacto ovo vegetarian") {
      isVegetarian = true;
      targetAllergens.add("fish");
      targetAllergens.add("shellfish");
      continue;
    }

    if (
      term === "halal" ||
      term === "pork free" ||
      term === "no pork" ||
      term === "pork" ||
      term === "kosher"
    ) {
      isPorkFree = true;
      if (term === "kosher") {
        targetAllergens.add("shellfish");
      }
      continue;
    }

    if (term === "alcohol free" || term === "no alcohol" || term === "alcohol") {
      isAlcoholFree = true;
      continue;
    }

    if (
      term === "mushroom free" ||
      term === "no mushrooms" ||
      term === "mushroom" ||
      term === "mushrooms"
    ) {
      isMushroomFree = true;
      continue;
    }

    if (
      term === "cilantro free" ||
      term === "no cilantro" ||
      term === "cilantro" ||
      term === "coriander free"
    ) {
      isCilantroFree = true;
      continue;
    }

    if (
      term === "allium free" ||
      term === "low fodmap" ||
      term === "low-fodmap" ||
      term === "no onion" ||
      term === "no garlic" ||
      term === "allium"
    ) {
      isAlliumFree = true;
      continue;
    }

    if (term === "nightshade free" || term === "no nightshades" || term === "nightshades") {
      isNightshadesFree = true;
      continue;
    }

    if (term === "caffeine free" || term === "no caffeine" || term === "caffeine") {
      isCaffeineFree = true;
      continue;
    }

    // Arbitrary custom block
    const expanded = expandCustomDietaryBlock(raw);
    customBlocks.push({ original: raw.trim(), expandedTerms: expanded });
  }

  return {
    targetAllergens,
    isVegan,
    isVegetarian,
    isPorkFree,
    isAlcoholFree,
    isMushroomFree,
    isCilantroFree,
    isAlliumFree,
    isNightshadesFree,
    isCaffeineFree,
    customBlocks,
  };
}

/**
 * Checks if a specific ingredient matches a given list of synonym terms.
 */
function matchesSynonymList(ingredientName: string, synonyms: string[]): boolean {
  const canonical =
    typeof ingredientName === "string" ? resolveEnglishCanonicalIngredient(ingredientName) : null;
  const candidates =
    canonical && canonical.toLowerCase().trim() !== ingredientName.toLowerCase().trim()
      ? [ingredientName, canonical]
      : [ingredientName];

  for (const candidate of candidates) {
    const norm = normalizeTerm(candidate);
    if (!norm) continue;

    const words = norm.split(/[^a-z0-9']+/).filter(Boolean);

    for (const rawSyn of synonyms) {
      const syn = normalizeTerm(rawSyn);
      if (!syn) continue;
      if (syn.includes(" ")) {
        if (matchesWholeWord(norm, syn)) return true;
      } else {
        if (
          words.some(
            (w) => w === syn || w === syn + "s" || (syn.endsWith("s") && w === syn.slice(0, -1)),
          )
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Audits an ingredients list against excluded allergens and custom dietary constraints.
 * Returns hard block status and specific violation objects.
 */
export function auditIngredientsForAllergens(
  ingredients: { name: string }[],
  excludedAllergens: string[] = [],
  customDietaryBlocks: string[] = [],
): { safe: boolean; violations: AllergenViolation[] } {
  const allRestrictions = [...(excludedAllergens || []), ...(customDietaryBlocks || [])];
  if (!allRestrictions || allRestrictions.length === 0) {
    return { safe: true, violations: [] };
  }

  const {
    targetAllergens,
    isVegan,
    isVegetarian,
    isPorkFree,
    isAlcoholFree,
    isMushroomFree,
    isCilantroFree,
    isAlliumFree,
    isNightshadesFree,
    isCaffeineFree,
    customBlocks,
  } = expandExclusionTags(allRestrictions);

  const violations: AllergenViolation[] = [];

  for (const ing of ingredients) {
    const rawName = ing.name || "";
    const canonicalName = resolveEnglishCanonicalIngredient(rawName) || "";
    const lowerName = normalizeTerm(`${rawName} ${canonicalName}`);
    const detected = detectAllergensInIngredient(rawName);

    // 1. Direct Big 9 Allergen Check
    for (const allergen of detected) {
      if (targetAllergens.has(allergen) || targetAllergens.has(allergen.replace("_", " "))) {
        violations.push({
          allergen,
          ingredient: rawName,
          rule: `Ingredient "${rawName}" matches excluded allergen "${allergen}" (synonym / derivative guard triggered).`,
        });
      }
    }

    // 2. Vegetarian / Vegan Check against Animal Flesh & Broths
    if (isVegan || isVegetarian) {
      const isMeatOrBroth = MEAT_KEYWORDS.some((k) => lowerName.includes(k));
      if (isMeatOrBroth) {
        violations.push({
          allergen: isVegan ? "vegan_violation" : "vegetarian_violation",
          ingredient: rawName,
          rule: `Ingredient "${rawName}" contains animal protein/broth which violates ${isVegan ? "Vegan" : "Vegetarian"} dietary exclusion.`,
        });
      }
    }

    // 3. Additional Vegan Check (Honey, Gelatin, Lard)
    if (isVegan) {
      if (
        lowerName.includes("honey") ||
        lowerName.includes("gelatin") ||
        lowerName.includes("lard")
      ) {
        violations.push({
          allergen: "vegan_violation",
          ingredient: rawName,
          rule: `Ingredient "${rawName}" is an animal-derived product which violates Vegan dietary exclusion.`,
        });
      }
    }

    // 4. Pork-Free Check
    if (isPorkFree) {
      if (matchesSynonymList(rawName, DIETARY_FAMILY_DICTIONARY.pork)) {
        violations.push({
          allergen: "pork",
          ingredient: rawName,
          rule: `Ingredient "${rawName}" contains pork which violates Pork-Free exclusion.`,
        });
      }
    }

    // 5. Alcohol-Free Check
    if (isAlcoholFree) {
      if (matchesSynonymList(rawName, DIETARY_FAMILY_DICTIONARY.alcohol)) {
        violations.push({
          allergen: "alcohol",
          ingredient: rawName,
          rule: `Ingredient "${rawName}" contains alcohol which violates Alcohol-Free exclusion.`,
        });
      }
    }

    // 6. Mushroom-Free Check
    if (isMushroomFree) {
      if (matchesSynonymList(rawName, DIETARY_FAMILY_DICTIONARY.mushroom)) {
        violations.push({
          allergen: "mushroom",
          ingredient: rawName,
          rule: `Ingredient "${rawName}" contains mushroom which violates Mushroom-Free exclusion.`,
        });
      }
    }

    // 7. Cilantro-Free Check
    if (isCilantroFree) {
      if (matchesSynonymList(rawName, DIETARY_FAMILY_DICTIONARY.cilantro)) {
        violations.push({
          allergen: "cilantro",
          ingredient: rawName,
          rule: `Ingredient "${rawName}" contains cilantro / coriander which violates Cilantro-Free exclusion.`,
        });
      }
    }

    // 8. Low-FODMAP / Allium-Free Check
    if (isAlliumFree) {
      if (matchesSynonymList(rawName, DIETARY_FAMILY_DICTIONARY.allium)) {
        violations.push({
          allergen: "allium",
          ingredient: rawName,
          rule: `Ingredient "${rawName}" contains allium (onion/garlic) which violates Low-FODMAP / Allium-Free exclusion.`,
        });
      }
    }

    // 9. Nightshades-Free Check
    if (isNightshadesFree) {
      if (matchesSynonymList(rawName, DIETARY_FAMILY_DICTIONARY.nightshades)) {
        violations.push({
          allergen: "nightshades",
          ingredient: rawName,
          rule: `Ingredient "${rawName}" contains nightshades which violates Nightshade-Free exclusion.`,
        });
      }
    }

    // 10. Caffeine-Free Check
    if (isCaffeineFree) {
      if (matchesSynonymList(rawName, DIETARY_FAMILY_DICTIONARY.caffeine)) {
        violations.push({
          allergen: "caffeine",
          ingredient: rawName,
          rule: `Ingredient "${rawName}" contains caffeine which violates Caffeine-Free exclusion.`,
        });
      }
    }

    // 11. Arbitrary Custom Dietary Blocks
    for (const block of customBlocks) {
      const blockNorm = normalizeTerm(block.original);
      const isEggBlock = blockNorm === "egg" || blockNorm === "eggs";
      const isEggplantFalsePositive =
        isEggBlock && /\b(eggplant|egg\s*noodle)s?\b/i.test(lowerName);
      if (!isEggplantFalsePositive && matchesSynonymList(rawName, block.expandedTerms)) {
        violations.push({
          allergen: block.original.toLowerCase(),
          ingredient: rawName,
          rule: `Ingredient "${rawName}" matches custom dietary block "${block.original}" (synonym / derivative guard triggered).`,
        });
      }
    }
  }

  // Deduplicate violations by rule
  const uniqueViolations: AllergenViolation[] = [];
  const seenRules = new Set<string>();
  for (const v of violations) {
    if (!seenRules.has(v.rule)) {
      seenRules.add(v.rule);
      uniqueViolations.push(v);
    }
  }

  return {
    safe: uniqueViolations.length === 0,
    violations: uniqueViolations,
  };
}

/**
 * Quick check if an ingredient string violates user's dietary exclusions or custom blocks.
 */
export function isIngredientDietaryBlocked(
  ingredientName: string,
  excludedAllergens: string[] = [],
  customDietaryBlocks: string[] = [],
): boolean {
  const result = auditIngredientsForAllergens(
    [{ name: ingredientName }],
    excludedAllergens,
    customDietaryBlocks,
  );
  return !result.safe;
}

export interface AllergenSafeSubstitute {
  name: string;
  rationale: string;
  isStaple: boolean;
}

/**
 * Intelligent culinary allergen substitution matrix:
 * Given an ingredient that triggers an allergen or dietary violation,
 * returns an allergen-free culinary equivalent preserving functional texture,
 * Maillard capability, and moisture balance.
 */
export const ALLERGEN_SAFE_SUBSTITUTES_MAP: Record<
  string,
  Array<{ name: string; allergensTriggered: CommonAllergen[]; rationale: string }>
> = {
  // --- Dairy alternatives ---
  butter: [
    {
      name: "Olive Oil",
      allergensTriggered: [],
      rationale: "Clean plant-based fat with high smoke point for searing",
    },
    { name: "Avocado Oil", allergensTriggered: [], rationale: "Neutral high-heat plant fat" },
  ],
  cream: [
    {
      name: "Coconut Cream",
      allergensTriggered: [],
      rationale: "Rich non-dairy fat for creamy sauces and reductions",
    },
    {
      name: "Oat Cream",
      allergensTriggered: ["gluten"],
      rationale: "Velvety neutral dairy-free emulsion",
    },
  ],
  "heavy cream": [
    {
      name: "Coconut Cream",
      allergensTriggered: [],
      rationale: "Rich non-dairy fat for creamy sauces and reductions",
    },
    {
      name: "Cashew Cream",
      allergensTriggered: ["tree_nuts"],
      rationale: "Neutral velvety plant cream",
    },
  ],
  parmesan: [
    {
      name: "Nutritional Yeast",
      allergensTriggered: [],
      rationale: "Nutty, cheesy umami topper without lactose or casein",
    },
    {
      name: "Toasted Breadcrumbs",
      allergensTriggered: ["gluten"],
      rationale: "Crisp savory texture finisher",
    },
  ],
  cheese: [
    {
      name: "Nutritional Yeast",
      allergensTriggered: [],
      rationale: "Savory dairy-free umami melt",
    },
    { name: "Avocado", allergensTriggered: [], rationale: "Creamy plant fat for velvety richness" },
  ],
  yogurt: [
    { name: "Coconut Yogurt", allergensTriggered: [], rationale: "Tangy dairy-free cultured base" },
  ],

  // --- Gluten alternatives ---
  pasta: [
    {
      name: "Rice Noodles",
      allergensTriggered: [],
      rationale: "Gluten-free starch that absorbs pan sauce and fond",
    },
    {
      name: "Quinoa",
      allergensTriggered: [],
      rationale: "Gluten-free ancient grain with nutty texture",
    },
    { name: "Jasmine Rice", allergensTriggered: [], rationale: "Gluten-free versatile grain base" },
  ],
  spaghetti: [
    {
      name: "Rice Noodles",
      allergensTriggered: [],
      rationale: "Long gluten-free strands for tossing in pan glazes",
    },
    {
      name: "Gluten-Free Pasta",
      allergensTriggered: [],
      rationale: "Gluten-free pasta holding sauce grooves",
    },
  ],
  penne: [
    {
      name: "Gluten-Free Pasta",
      allergensTriggered: [],
      rationale: "Brown rice / corn pasta holding sauce grooves",
    },
    {
      name: "Potatoes",
      allergensTriggered: [],
      rationale: "Dense satisfying gluten-free tuber starch",
    },
  ],
  noodles: [
    {
      name: "Rice Noodles",
      allergensTriggered: [],
      rationale: "Gluten-free starch for stir-fries and broths",
    },
    {
      name: "Soba Noodles",
      allergensTriggered: [],
      rationale: "100% pure buckwheat noodles without wheat",
    },
  ],
  bread: [
    {
      name: "Corn Tortillas",
      allergensTriggered: [],
      rationale: "100% nixtamalized corn, naturally gluten-free",
    },
    { name: "Rice Cakes", allergensTriggered: [], rationale: "Crisp gluten-free grain vehicle" },
  ],
  flour: [
    {
      name: "Cornstarch",
      allergensTriggered: [],
      rationale: "Pure maize starch for velveting and sauce thickening",
    },
    { name: "Potato Starch", allergensTriggered: [], rationale: "Light gluten-free crisp coating" },
  ],
  soy_sauce: [
    {
      name: "Coconut Aminos",
      allergensTriggered: [],
      rationale: "Naturally soy-free, gluten-free savory umami seasoning",
    },
    {
      name: "Salt and Broth",
      allergensTriggered: [],
      rationale: "Clean allergen-free savory seasoning",
    },
  ],

  // --- Soy alternatives ---
  tofu: [
    {
      name: "Chickpeas",
      allergensTriggered: [],
      rationale: "Soy-free plant protein with firm texture and crisp sear",
    },
    { name: "Tempeh (Soy-Free)", allergensTriggered: [], rationale: "Fermented grain protein" },
    {
      name: "Mushrooms",
      allergensTriggered: [],
      rationale: "Deep savory glutamate fond without soy",
    },
  ],
  edamame: [
    {
      name: "Green Peas",
      allergensTriggered: [],
      rationale: "Sweet, bright green tender plant nuggets",
    },
    { name: "Sugar Snap Peas", allergensTriggered: [], rationale: "Crisp sweet green pods" },
  ],

  // --- Egg alternatives ---
  eggs: [
    {
      name: "Chickpea Flour Batter",
      allergensTriggered: [],
      rationale: "Puffing binder for skillet cakes and frittatas",
    },
    {
      name: "Silken Tofu",
      allergensTriggered: ["soy"],
      rationale: "Custardy scramble texture without egg protein",
    },
  ],

  // --- Peanut & Tree nut alternatives ---
  peanuts: [
    { name: "Sunflower Seeds", allergensTriggered: [], rationale: "Nut-free toasty crunch topper" },
    { name: "Pumpkin Seeds", allergensTriggered: [], rationale: "Nutty savory green pepitas" },
  ],
  almonds: [
    { name: "Pumpkin Seeds", allergensTriggered: [], rationale: "Nut-free mineral-rich crunch" },
    {
      name: "Toasted Sesame Seeds",
      allergensTriggered: ["sesame"],
      rationale: "Aromatic nutty crunch",
    },
  ],
  peanut_butter: [
    {
      name: "Sunflower Seed Butter",
      allergensTriggered: [],
      rationale: "Creamy nut-free butter with rich roasted savoriness",
    },
    {
      name: "Tahini",
      allergensTriggered: ["sesame"],
      rationale: "Creamy sesame paste for dressings and sauces",
    },
  ],

  // --- Sesame alternatives ---
  sesame_oil: [
    { name: "Olive Oil", allergensTriggered: [], rationale: "Sesame-free cooking fat" },
    { name: "Avocado Oil", allergensTriggered: [], rationale: "Neutral high-heat oil" },
  ],
  tahini: [
    {
      name: "Sunflower Seed Butter",
      allergensTriggered: [],
      rationale: "Sesame-free creamy seed paste",
    },
  ],

  // --- Shellfish & Fish alternatives ---
  shrimp: [
    {
      name: "Chicken Breast",
      allergensTriggered: [],
      rationale: "Lean tender protein searing in 4 minutes",
    },
    {
      name: "Firm Tofu",
      allergensTriggered: ["soy"],
      rationale: "Cubed plant protein absorbing delicate broths",
    },
  ],
  salmon: [
    {
      name: "Chicken Thighs",
      allergensTriggered: [],
      rationale: "Juicy rich protein with crispy skin capability",
    },
    { name: "Firm Tofu", allergensTriggered: ["soy"], rationale: "Hearty searable protein" },
  ],
  fish_sauce: [
    {
      name: "Coconut Aminos",
      allergensTriggered: [],
      rationale: "Fish-free fermented sweet-savory umami",
    },
    {
      name: "Soy Sauce",
      allergensTriggered: ["soy", "gluten"],
      rationale: "Rich dark glutamate base",
    },
  ],
};

/**
 * Finds the optimal allergen-safe substitute for an ingredient, ensuring the substitute
 * does not trigger any of the user's active excluded allergens or custom dietary blocks.
 */
export function getSmartAllergenSubstitute(
  rawIngredientName: string,
  excludedAllergens: string[] = [],
  customDietaryBlocks: string[] = [],
): AllergenSafeSubstitute | null {
  const canonical = resolveEnglishCanonicalIngredient(rawIngredientName) || rawIngredientName;
  const norm = normalizeTerm(canonical);
  const activeAllergenSet = new Set(
    excludedAllergens.map((a) =>
      normalizeTerm(a)
        .replace(/-free$/, "")
        .replace(/s$/, ""),
    ),
  );

  // Look up direct or token-based matches in ALLERGEN_SAFE_SUBSTITUTES_MAP
  let candidates: Array<{ name: string; allergensTriggered: CommonAllergen[]; rationale: string }> =
    [];

  // 1. Direct key match (e.g. "pasta" -> pasta, "spaghetti" -> spaghetti)
  if (ALLERGEN_SAFE_SUBSTITUTES_MAP[norm]) {
    candidates = ALLERGEN_SAFE_SUBSTITUTES_MAP[norm];
  } else {
    // 2. Token match or substring match sorted by key length descending
    const sortedMapEntries = Object.entries(ALLERGEN_SAFE_SUBSTITUTES_MAP).sort(
      (a, b) => b[0].length - a[0].length,
    );
    for (const [key, list] of sortedMapEntries) {
      const cleanKey = key.replace(/_/g, " ");
      if (norm === cleanKey || matchesWholeWord(norm, cleanKey)) {
        candidates = list;
        break;
      }
    }
  }

  // Filter candidates that are completely safe under user's active allergens and custom dietary blocks
  for (const cand of candidates) {
    const triggersActiveAllergen = cand.allergensTriggered.some((trig) =>
      activeAllergenSet.has(trig.replace(/s$/, "")),
    );
    if (triggersActiveAllergen) continue;

    const audit = auditIngredientsForAllergens(
      [{ name: cand.name }],
      excludedAllergens,
      customDietaryBlocks,
    );
    if (audit.safe) {
      return {
        name: cand.name,
        rationale: cand.rationale,
        isStaple: true,
      };
    }
  }

  return null;
}
