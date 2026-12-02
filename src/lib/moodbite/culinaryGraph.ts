import { PantryItem, StrictnessLevel, MissingAccent, AccentRole } from "./types";
import { cleanName, stemIngredient } from "./pantryPreflightEngine";
import { isInedibleOrBizarre } from "./ingredientNormalizer";
import { resolveCulinaryItem } from "./engine/culinaryRegistry";

/**
 * MoodBite Engine 2.0: In-Memory Culinary Knowledge Graph & Flavor Vector Engine
 * Grounded in restaurant-grade culinary physics and chemistry:
 * 1. 5-Point Balance Evaluation: [Fat, Acid, Salt, Heat, Crunch]
 * 2. Chemical Structural Pre-Gating: Emulsifiers & Binders
 * 3. Strict Blueprint Constraints for LLM Prompts
 */

export interface FlavorVector {
  fat: number; // 0.0 to 1.0
  acid: number; // 0.0 to 1.0
  salt: number; // 0.0 to 1.0
  heat: number; // 0.0 to 1.0
  crunch: number; // 0.0 to 1.0
}

export type FunctionalRole =
  | "bulk_protein"
  | "structural_starch"
  | "acid_brightener"
  | "emulsifier"
  | "fond_generator"
  | "aromatic"
  | "crunch_element"
  | "finishing_fat"
  | "binder";

export interface CulinaryNode {
  id: string;
  aliases: string[];
  roles: FunctionalRole[];
  flavorVector: FlavorVector;
  smokePointC?: number;
  waterContent: "low" | "medium" | "high";
  emulsifierType?:
    "amphiphilic_lipid" | "egg_lecithin" | "starch_gel" | "mustard_mucilage" | "dairy_casein";
  substitutes: Array<{ id: string; conversionRatio: number; prepDelta?: string }>;
}

export interface FlavorDeficits {
  fat: number;
  acid: number;
  salt: number;
  heat: number;
  crunch: number;
}

export interface StructuralBindingReport {
  passes: boolean;
  hasEmulsifier: boolean;
  hasBinder: boolean;
  detectedEmulsifiers: string[];
  detectedBinders: string[];
  requiredMechanism?: string | undefined;
  recommendedStaple?: string | undefined;
  fallbackArchetype?: ("pan-sear" | "toss" | "hash" | "broth") | undefined;
}

export interface CulinaryBlueprint {
  flavorVector: FlavorVector;
  deficits: FlavorDeficits;
  pairingCoherence: number; // 0.0 to 1.0 graph affinity
  bridgeRecommendation?: string | undefined;
  requiredAcidSlot?: string | undefined;
  emulsifierMechanism?: string | undefined;
  textureContrastRule?: string | undefined;
  flavorDeficitTriage?: string | undefined;
  structuralBinding: StructuralBindingReport;
  recommendedAccents: MissingAccent[];
}

/**
 * Core Culinary Knowledge Ontology
 */
export const CULINARY_GRAPH: Record<string, CulinaryNode> = {
  // --- PROTEINS ---
  chicken: {
    id: "chicken",
    aliases: ["chicken", "chicken breast", "chicken thigh", "poultry"],
    roles: ["bulk_protein", "fond_generator"],
    flavorVector: { fat: 0.4, acid: 0.0, salt: 0.1, heat: 0.0, crunch: 0.0 },
    waterContent: "high",
    substitutes: [
      { id: "tofu", conversionRatio: 1.0, prepDelta: "Press and cube firm tofu; sear in hot oil" },
    ],
  },
  pork: {
    id: "pork",
    aliases: ["pork", "pork chop", "pork loin", "ground pork", "bacon", "sausage", "pancetta"],
    roles: ["bulk_protein", "fond_generator"],
    flavorVector: { fat: 0.7, acid: 0.0, salt: 0.3, heat: 0.0, crunch: 0.0 },
    waterContent: "medium",
    substitutes: [{ id: "chicken", conversionRatio: 1.0 }],
  },
  beef: {
    id: "beef",
    aliases: ["beef", "steak", "ground beef", "mince"],
    roles: ["bulk_protein", "fond_generator"],
    flavorVector: { fat: 0.6, acid: 0.0, salt: 0.1, heat: 0.0, crunch: 0.0 },
    waterContent: "medium",
    substitutes: [
      {
        id: "mushrooms",
        conversionRatio: 1.2,
        prepDelta: "High heat brown to develop deep glutamate fond",
      },
    ],
  },
  fish: {
    id: "fish",
    aliases: ["fish", "salmon", "tuna", "cod", "tilapia", "shrimp", "prawn"],
    roles: ["bulk_protein", "fond_generator"],
    flavorVector: { fat: 0.5, acid: 0.0, salt: 0.2, heat: 0.0, crunch: 0.0 },
    waterContent: "high",
    substitutes: [{ id: "tofu", conversionRatio: 1.0 }],
  },
  tofu: {
    id: "tofu",
    aliases: ["tofu", "firm tofu", "silken tofu", "tempeh"],
    roles: ["bulk_protein"],
    flavorVector: { fat: 0.3, acid: 0.0, salt: 0.0, heat: 0.0, crunch: 0.0 },
    waterContent: "high",
    substitutes: [{ id: "chicken", conversionRatio: 1.0 }],
  },
  egg: {
    id: "egg",
    aliases: ["egg", "eggs", "egg yolk"],
    roles: ["bulk_protein", "emulsifier", "binder"],
    flavorVector: { fat: 0.5, acid: 0.0, salt: 0.1, heat: 0.0, crunch: 0.0 },
    emulsifierType: "egg_lecithin",
    waterContent: "high",
    substitutes: [
      {
        id: "mustard",
        conversionRatio: 0.2,
        prepDelta: "Use Dijon mustard for emulsion stability",
      },
    ],
  },

  // --- STARCHES ---
  pasta: {
    id: "pasta",
    aliases: ["pasta", "spaghetti", "penne", "rigatoni", "noodles", "linguine"],
    roles: ["structural_starch", "emulsifier"], // Starchy pasta water acts as emulsifier
    flavorVector: { fat: 0.0, acid: 0.0, salt: 0.0, heat: 0.0, crunch: 0.0 },
    emulsifierType: "starch_gel",
    waterContent: "low",
    substitutes: [{ id: "rice", conversionRatio: 1.0 }],
  },
  rice: {
    id: "rice",
    aliases: ["rice", "jasmine rice", "basmati rice", "brown rice", "quinoa"],
    roles: ["structural_starch"],
    flavorVector: { fat: 0.0, acid: 0.0, salt: 0.0, heat: 0.0, crunch: 0.0 },
    waterContent: "low",
    substitutes: [{ id: "pasta", conversionRatio: 1.0 }],
  },
  potato: {
    id: "potato",
    aliases: ["potato", "potatoes", "sweet potato", "sweet potatoes"],
    roles: ["structural_starch", "binder"],
    flavorVector: { fat: 0.0, acid: 0.0, salt: 0.0, heat: 0.0, crunch: 0.0 },
    emulsifierType: "starch_gel",
    waterContent: "medium",
    substitutes: [{ id: "rice", conversionRatio: 1.0 }],
  },

  // --- FATS & EMULSIFIERS ---
  olive_oil: {
    id: "olive_oil",
    aliases: ["olive oil", "oil", "cooking oil", "vegetable oil", "canola oil"],
    roles: ["finishing_fat", "emulsifier"],
    flavorVector: { fat: 1.0, acid: 0.0, salt: 0.0, heat: 0.0, crunch: 0.0 },
    smokePointC: 210,
    waterContent: "low",
    substitutes: [{ id: "butter", conversionRatio: 0.8 }],
  },
  butter: {
    id: "butter",
    aliases: ["butter", "ghee"],
    roles: ["finishing_fat", "emulsifier"],
    flavorVector: { fat: 0.9, acid: 0.0, salt: 0.1, heat: 0.0, crunch: 0.0 },
    smokePointC: 150,
    emulsifierType: "dairy_casein",
    waterContent: "low",
    substitutes: [{ id: "olive_oil", conversionRatio: 1.0 }],
  },
  heavy_cream: {
    id: "heavy_cream",
    aliases: ["cream", "heavy cream", "double cream"],
    roles: ["finishing_fat", "emulsifier"],
    flavorVector: { fat: 0.8, acid: 0.0, salt: 0.0, heat: 0.0, crunch: 0.0 },
    emulsifierType: "dairy_casein",
    waterContent: "medium",
    substitutes: [{ id: "butter", conversionRatio: 0.7 }],
  },
  mustard: {
    id: "mustard",
    aliases: ["mustard", "dijon mustard", "grainy mustard"],
    roles: ["emulsifier", "acid_brightener"],
    flavorVector: { fat: 0.1, acid: 0.7, salt: 0.4, heat: 0.3, crunch: 0.0 },
    emulsifierType: "mustard_mucilage",
    waterContent: "medium",
    substitutes: [{ id: "egg", conversionRatio: 1.0 }],
  },

  // --- ACIDS ---
  lemon: {
    id: "lemon",
    aliases: ["lemon", "lemon juice", "lime", "lime juice", "citrus"],
    roles: ["acid_brightener"],
    flavorVector: { fat: 0.0, acid: 1.0, salt: 0.0, heat: 0.0, crunch: 0.0 },
    waterContent: "high",
    substitutes: [
      {
        id: "vinegar",
        conversionRatio: 0.8,
        prepDelta: "Use apple cider vinegar or white wine vinegar",
      },
    ],
  },
  vinegar: {
    id: "vinegar",
    aliases: [
      "vinegar",
      "apple cider vinegar",
      "white wine vinegar",
      "balsamic vinegar",
      "rice vinegar",
    ],
    roles: ["acid_brightener"],
    flavorVector: { fat: 0.0, acid: 1.0, salt: 0.0, heat: 0.0, crunch: 0.0 },
    waterContent: "high",
    substitutes: [{ id: "lemon", conversionRatio: 1.0 }],
  },
  tomato: {
    id: "tomato",
    aliases: ["tomato", "tomatoes", "canned tomato", "tomato paste", "passata"],
    roles: ["acid_brightener", "fond_generator"],
    flavorVector: { fat: 0.0, acid: 0.7, salt: 0.1, heat: 0.0, crunch: 0.0 },
    waterContent: "high",
    substitutes: [{ id: "vinegar", conversionRatio: 0.3 }],
  },

  // --- SALTS & UMAMI ---
  salt: {
    id: "salt",
    aliases: ["salt", "sea salt", "kosher salt"],
    roles: ["fond_generator"],
    flavorVector: { fat: 0.0, acid: 0.0, salt: 1.0, heat: 0.0, crunch: 0.0 },
    waterContent: "low",
    substitutes: [{ id: "soy_sauce", conversionRatio: 2.0 }],
  },
  soy_sauce: {
    id: "soy_sauce",
    aliases: ["soy sauce", "tamari"],
    roles: ["fond_generator"],
    flavorVector: { fat: 0.0, acid: 0.1, salt: 0.9, heat: 0.0, crunch: 0.0 },
    waterContent: "high",
    substitutes: [{ id: "salt", conversionRatio: 0.4 }],
  },
  parmesan: {
    id: "parmesan",
    aliases: ["parmesan", "pecorino", "parmesan cheese", "hard cheese"],
    roles: ["fond_generator", "emulsifier", "crunch_element"],
    flavorVector: { fat: 0.6, acid: 0.1, salt: 0.8, heat: 0.0, crunch: 0.2 },
    emulsifierType: "dairy_casein",
    waterContent: "low",
    substitutes: [{ id: "soy_sauce", conversionRatio: 0.5 }],
  },

  // --- HEAT ---
  chili: {
    id: "chili",
    aliases: [
      "chili",
      "chili flakes",
      "red pepper flakes",
      "jalapeno",
      "hot sauce",
      "cayenne",
      "sriracha",
    ],
    roles: ["aromatic"],
    flavorVector: { fat: 0.0, acid: 0.1, salt: 0.0, heat: 1.0, crunch: 0.0 },
    waterContent: "low",
    substitutes: [{ id: "black_pepper", conversionRatio: 1.0 }],
  },
  black_pepper: {
    id: "black_pepper",
    aliases: ["black pepper", "pepper"],
    roles: ["aromatic"],
    flavorVector: { fat: 0.0, acid: 0.0, salt: 0.0, heat: 0.4, crunch: 0.0 },
    waterContent: "low",
    substitutes: [{ id: "chili", conversionRatio: 0.5 }],
  },

  // --- CRUNCH & TEXTURE ---
  nuts_seeds: {
    id: "nuts_seeds",
    aliases: [
      "nuts",
      "peanuts",
      "almonds",
      "walnuts",
      "sesame seeds",
      "toasted sesame",
      "pumpkin seeds",
      "breadcrumbs",
      "panko",
    ],
    roles: ["crunch_element", "finishing_fat"],
    flavorVector: { fat: 0.6, acid: 0.0, salt: 0.1, heat: 0.0, crunch: 1.0 },
    waterContent: "low",
    substitutes: [{ id: "crispy_shallots", conversionRatio: 1.0 }],
  },
  crispy_shallots: {
    id: "crispy_shallots",
    aliases: ["crispy shallots", "fried onions", "crispy garlic"],
    roles: ["crunch_element", "aromatic"],
    flavorVector: { fat: 0.5, acid: 0.0, salt: 0.2, heat: 0.0, crunch: 0.9 },
    waterContent: "low",
    substitutes: [{ id: "nuts_seeds", conversionRatio: 1.0 }],
  },

  // --- AROMATICS & VEGGIES ---
  onion: {
    id: "onion",
    aliases: ["onion", "yellow onion", "red onion", "shallot", "scallion", "green onion"],
    roles: ["aromatic", "fond_generator"],
    flavorVector: { fat: 0.0, acid: 0.1, salt: 0.0, heat: 0.1, crunch: 0.2 },
    waterContent: "high",
    substitutes: [{ id: "garlic", conversionRatio: 0.5 }],
  },
  garlic: {
    id: "garlic",
    aliases: ["garlic", "garlic clove", "garlic powder"],
    roles: ["aromatic", "fond_generator"],
    flavorVector: { fat: 0.0, acid: 0.0, salt: 0.0, heat: 0.2, crunch: 0.1 },
    waterContent: "medium",
    substitutes: [{ id: "onion", conversionRatio: 1.5 }],
  },
  broccoli: {
    id: "broccoli",
    aliases: ["broccoli", "broccolini", "cauliflower", "cabbage", "zucchini"],
    roles: ["aromatic", "crunch_element"],
    flavorVector: { fat: 0.0, acid: 0.0, salt: 0.0, heat: 0.0, crunch: 0.5 },
    waterContent: "high",
    substitutes: [{ id: "green_beans", conversionRatio: 1.0 }],
  },
};

/**
 * MoodBite Engine 2.0: In-Memory Adjacency Matrix representing pairwise culinary pairing affinities (0.0 to 1.0)
 * Grounded in flavor network physics (shared volatiles and culinary harmony).
 */
export const PAIRING_ADJACENCY_MATRIX: Record<string, Record<string, number>> = {
  chicken: {
    garlic: 0.95,
    onion: 0.9,
    butter: 0.9,
    olive_oil: 0.9,
    lemon: 0.92,
    broccoli: 0.85,
    rice: 0.88,
    pasta: 0.85,
    black_pepper: 0.9,
    salt: 0.95,
    mustard: 0.8,
    parmesan: 0.82,
    tomato: 0.85,
    chili: 0.8,
  },
  pork: {
    garlic: 0.92,
    onion: 0.9,
    potato: 0.9,
    mustard: 0.95,
    vinegar: 0.88,
    butter: 0.85,
    olive_oil: 0.85,
    black_pepper: 0.9,
    salt: 0.95,
    chili: 0.82,
    soy_sauce: 0.88,
  },
  beef: {
    garlic: 0.95,
    onion: 0.92,
    black_pepper: 0.95,
    salt: 0.95,
    butter: 0.92,
    potato: 0.92,
    mustard: 0.85,
    soy_sauce: 0.88,
    broccoli: 0.8,
    chili: 0.85,
  },
  fish: {
    lemon: 0.98,
    olive_oil: 0.92,
    butter: 0.9,
    garlic: 0.88,
    black_pepper: 0.85,
    salt: 0.95,
    rice: 0.88,
    broccoli: 0.82,
    chili: 0.75,
  },
  tofu: {
    soy_sauce: 0.95,
    garlic: 0.92,
    onion: 0.88,
    chili: 0.9,
    rice: 0.92,
    broccoli: 0.88,
    nuts_seeds: 0.85,
    crispy_shallots: 0.9,
    vinegar: 0.82,
  },
  egg: {
    butter: 0.95,
    salt: 0.95,
    black_pepper: 0.9,
    onion: 0.88,
    parmesan: 0.92,
    tomato: 0.85,
    rice: 0.88,
    pasta: 0.9,
    chili: 0.8,
  },
  pasta: {
    parmesan: 0.98,
    olive_oil: 0.95,
    garlic: 0.95,
    butter: 0.92,
    tomato: 0.95,
    salt: 0.95,
    black_pepper: 0.9,
    chili: 0.85,
    chicken: 0.85,
    heavy_cream: 0.9,
  },
  rice: {
    soy_sauce: 0.95,
    garlic: 0.9,
    onion: 0.88,
    egg: 0.92,
    chicken: 0.88,
    chili: 0.85,
    nuts_seeds: 0.8,
    crispy_shallots: 0.9,
  },
  potato: {
    butter: 0.98,
    salt: 0.98,
    garlic: 0.92,
    onion: 0.9,
    parmesan: 0.9,
    black_pepper: 0.92,
    pork: 0.9,
    beef: 0.92,
  },
  olive_oil: {
    garlic: 0.98,
    lemon: 0.95,
    tomato: 0.95,
    parmesan: 0.92,
    pasta: 0.95,
    salt: 0.95,
    black_pepper: 0.9,
  },
  butter: {
    garlic: 0.98,
    lemon: 0.92,
    chicken: 0.9,
    pasta: 0.92,
    egg: 0.95,
    potato: 0.98,
    parmesan: 0.92,
  },
  heavy_cream: {
    pasta: 0.95,
    parmesan: 0.95,
    garlic: 0.9,
    black_pepper: 0.9,
    butter: 0.9,
    chicken: 0.85,
  },
  mustard: {
    pork: 0.95,
    chicken: 0.85,
    vinegar: 0.9,
    olive_oil: 0.9,
    garlic: 0.85,
  },
  lemon: {
    fish: 0.98,
    chicken: 0.92,
    olive_oil: 0.95,
    garlic: 0.9,
    butter: 0.92,
    parmesan: 0.85,
    salt: 0.9,
  },
  vinegar: {
    pork: 0.9,
    olive_oil: 0.95,
    mustard: 0.9,
    onion: 0.85,
    soy_sauce: 0.88,
  },
  tomato: {
    garlic: 0.98,
    onion: 0.95,
    olive_oil: 0.98,
    parmesan: 0.95,
    pasta: 0.95,
    salt: 0.95,
    black_pepper: 0.9,
  },
  soy_sauce: {
    garlic: 0.95,
    onion: 0.9,
    rice: 0.95,
    tofu: 0.95,
    chicken: 0.9,
    pork: 0.88,
    chili: 0.9,
  },
  parmesan: {
    pasta: 0.98,
    garlic: 0.95,
    butter: 0.92,
    olive_oil: 0.92,
    tomato: 0.95,
    black_pepper: 0.95,
  },
  chili: {
    garlic: 0.95,
    onion: 0.9,
    soy_sauce: 0.9,
    olive_oil: 0.9,
    chicken: 0.85,
    tofu: 0.9,
    rice: 0.85,
  },
  garlic: {
    onion: 0.95,
    olive_oil: 0.98,
    butter: 0.98,
    salt: 0.95,
    chicken: 0.95,
    pasta: 0.95,
  },
  onion: {
    garlic: 0.95,
    olive_oil: 0.95,
    butter: 0.92,
    salt: 0.95,
    chicken: 0.9,
    beef: 0.92,
    pork: 0.9,
  },
  broccoli: {
    garlic: 0.95,
    olive_oil: 0.92,
    lemon: 0.88,
    chicken: 0.85,
    parmesan: 0.88,
    soy_sauce: 0.85,
  },
  nuts_seeds: {
    rice: 0.8,
    tofu: 0.85,
    chili: 0.8,
    crispy_shallots: 0.85,
  },
  crispy_shallots: {
    rice: 0.9,
    tofu: 0.9,
    soy_sauce: 0.88,
    garlic: 0.85,
  },
};

/**
 * Returns pairing affinity score between two ingredients (0.0 to 1.0).
 */
export function getPairingAffinity(itemA: string, itemB: string): number {
  if (!itemA || !itemB) return 0.5;
  const nodeA = matchCulinaryNode(itemA);
  const nodeB = matchCulinaryNode(itemB);
  if (!nodeA || !nodeB) return 0.5; // neutral compatibility for uncataloged ingredients
  if (nodeA.id === nodeB.id) return 1.0;

  const scoreAB = PAIRING_ADJACENCY_MATRIX[nodeA.id]?.[nodeB.id];
  if (typeof scoreAB === "number") return scoreAB;

  const scoreBA = PAIRING_ADJACENCY_MATRIX[nodeB.id]?.[nodeA.id];
  if (typeof scoreBA === "number") return scoreBA;

  return 0.5;
}

function sanitizePantry(pantry?: PantryItem[] | null): PantryItem[] {
  if (!pantry || !Array.isArray(pantry)) return [];
  return pantry.filter((p) => Boolean(p && typeof p.name === "string" && p.name.trim().length > 0));
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Evaluates aggregate pairwise coherence across available pantry items using adjacency matrix.
 */
export function calculatePantryPairingCoherence(pantry?: PantryItem[] | null): number {
  const safePantry = sanitizePantry(pantry);
  if (safePantry.length <= 1) return 1.0;

  const nodes: CulinaryNode[] = [];
  for (const item of safePantry) {
    if (item.isInedible || isInedibleOrBizarre(item.name)) continue;
    const node = matchCulinaryNode(item.name);
    if (node && !nodes.some((n) => n.id === node.id)) {
      nodes.push(node);
    }
  }

  if (nodes.length <= 1) return 1.0;

  let totalScore = 0;
  let pairCount = 0;

  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const nodeA = nodes[i]!;
      const nodeB = nodes[j]!;
      totalScore += getPairingAffinity(nodeA.id, nodeB.id);
      pairCount++;
    }
  }

  return pairCount > 0 ? parseFloat((totalScore / pairCount).toFixed(2)) : 1.0;
}

/**
 * Finds a bridging ingredient in the culinary graph to harmoniously connect two ingredients.
 */
export function findCulinaryBridge(source: string, target: string): string | null {
  const nodeA = matchCulinaryNode(source);
  const nodeB = matchCulinaryNode(target);
  if (!nodeA || !nodeB) return null;

  const directAffinity = getPairingAffinity(nodeA.id, nodeB.id);
  if (directAffinity >= 0.85) return null; // already high affinity

  let bestBridge: string | null = null;
  let bestCombinedAffinity = 0;

  for (const candidate of Object.values(CULINARY_GRAPH)) {
    if (candidate.id === nodeA.id || candidate.id === nodeB.id) continue;
    const affA = getPairingAffinity(nodeA.id, candidate.id);
    const affB = getPairingAffinity(nodeB.id, candidate.id);
    const combined = (affA + affB) / 2;

    if (affA >= 0.8 && affB >= 0.8 && combined > bestCombinedAffinity) {
      bestCombinedAffinity = combined;
      bestBridge = candidate.aliases[0] || candidate.id;
    }
  }

  return bestBridge;
}

const CULINARY_NODE_CACHE = new Map<string, CulinaryNode | null>();
const EXACT_ALIAS_MAP = new Map<string, CulinaryNode>();

for (const node of Object.values(CULINARY_GRAPH)) {
  for (const a of node.aliases) {
    EXACT_ALIAS_MAP.set(a.toLowerCase(), node);
  }
}

/**
 * Finds culinary node for a raw ingredient name via exact alias or word-boundary match.
 */
export function matchCulinaryNode(rawName: string): CulinaryNode | null {
  if (!rawName || typeof rawName !== "string") return null;
  const cName = cleanName(rawName);
  if (!cName) return null;

  if (CULINARY_NODE_CACHE.has(cName)) {
    return CULINARY_NODE_CACHE.get(cName)!;
  }

  // 1. Exact alias match O(1)
  const exact = EXACT_ALIAS_MAP.get(cName);
  if (exact) {
    CULINARY_NODE_CACHE.set(cName, exact);
    return exact;
  }
  const stem = stemIngredient(cName);
  const stemExact = EXACT_ALIAS_MAP.get(stem);
  if (stemExact) {
    CULINARY_NODE_CACHE.set(cName, stemExact);
    return stemExact;
  }

  // 2. Word-boundary substring match (guards against false positives like "ice" matching "rice")
  const escapedClean = escapeRegex(cName);
  const cleanWordRegex = new RegExp(`\\b${escapedClean}\\b`, "i");

  for (const node of Object.values(CULINARY_GRAPH)) {
    if (
      node.aliases.some((a) => {
        if (cleanWordRegex.test(a)) return true;
        const escapedAlias = escapeRegex(a);
        const aliasWordRegex = new RegExp(`\\b${escapedAlias}\\b`, "i");
        return aliasWordRegex.test(cName);
      })
    ) {
      CULINARY_NODE_CACHE.set(cName, node);
      return node;
    }
  }

  const unified = resolveCulinaryItem(rawName);
  if (unified) {
    const mappedNode =
      CULINARY_GRAPH[unified.legacy5DNodeId] ??
      ({
        id: unified.canonicalKey.replace(/\s+/g, "_"),
        aliases: [unified.canonicalKey],
        roles: unified.legacy5DRoles,
        flavorVector: {
          fat: unified.vector12D.fat,
          acid: Math.max(unified.vector12D.sour, unified.vector12D.astringency * 0.5),
          salt: Math.max(unified.vector12D.salty, unified.vector12D.umami * 0.4),
          heat: unified.vector12D.heat,
          crunch: unified.vector12D.crunch,
        },
        ...(unified.smokePointC !== undefined ? { smokePointC: unified.smokePointC } : {}),
        waterContent: unified.waterContent,
        ...(unified.emulsifierType !== undefined ? { emulsifierType: unified.emulsifierType } : {}),
        substitutes: [],
      } satisfies CulinaryNode);
    CULINARY_NODE_CACHE.set(cName, mappedNode);
    return mappedNode;
  }

  CULINARY_NODE_CACHE.set(cName, null);
  return null;
}

/**
 * Calculates aggregate flavor vector from available pantry items.
 */
export function calculatePantryFlavorVector(pantry?: PantryItem[] | null): FlavorVector {
  const safePantry = sanitizePantry(pantry);
  const vector: FlavorVector = { fat: 0, acid: 0, salt: 0, heat: 0, crunch: 0 };
  let matchCount = 0;

  for (const item of safePantry) {
    if (item.isInedible || isInedibleOrBizarre(item.name)) continue;
    const node = matchCulinaryNode(item.name);
    if (node) {
      vector.fat = Math.min(1.0, vector.fat + node.flavorVector.fat);
      vector.acid = Math.min(1.0, vector.acid + node.flavorVector.acid);
      vector.salt = Math.min(1.0, vector.salt + node.flavorVector.salt);
      vector.heat = Math.min(1.0, vector.heat + node.flavorVector.heat);
      vector.crunch = Math.min(1.0, vector.crunch + node.flavorVector.crunch);
      matchCount++;
    }
  }

  // Even if no items matched, default base salt & fat to realistic cooking baselines
  if (matchCount === 0) {
    return { fat: 0.3, acid: 0.0, salt: 0.2, heat: 0.0, crunch: 0.0 };
  }

  return vector;
}

/**
 * Calculates flavor deficits relative to a restaurant-balanced 5-point culinary target.
 */
export function calculateFlavorDeficits(
  current: FlavorVector,
  targetProfile?: { fat?: number; acid?: number; salt?: number; heat?: number; crunch?: number },
): FlavorDeficits {
  const target = {
    fat: targetProfile?.fat ?? 0.6,
    acid: targetProfile?.acid ?? 0.6,
    salt: targetProfile?.salt ?? 0.7,
    heat: targetProfile?.heat ?? 0.4,
    crunch: targetProfile?.crunch ?? 0.5,
  };

  return {
    fat: Math.max(0, parseFloat((target.fat - current.fat).toFixed(2))),
    acid: Math.max(0, parseFloat((target.acid - current.acid).toFixed(2))),
    salt: Math.max(0, parseFloat((target.salt - current.salt).toFixed(2))),
    heat: Math.max(0, parseFloat((target.heat - current.heat).toFixed(2))),
    crunch: Math.max(0, parseFloat((target.crunch - current.crunch).toFixed(2))),
  };
}

/**
 * Checks physical integrity and binding requirements before generating archetypes.
 * Sauces, emulsions, and casseroles mathematically require an amphiphilic agent or binder.
 */
export function verifyStructuralBinding(
  pantry?: PantryItem[] | null,
  archetype: string = "toss",
): StructuralBindingReport {
  const safePantry = sanitizePantry(pantry);
  const detectedEmulsifiers: string[] = [];
  const detectedBinders: string[] = [];

  for (const item of safePantry) {
    if (item.isInedible || isInedibleOrBizarre(item.name)) continue;
    const node = matchCulinaryNode(item.name);
    if (node) {
      if (node.roles.includes("emulsifier")) {
        detectedEmulsifiers.push(item.name);
      }
      if (node.roles.includes("binder")) {
        detectedBinders.push(item.name);
      }
    }
  }

  const hasEmulsifier = detectedEmulsifiers.length > 0;
  const hasBinder = detectedBinders.length > 0;
  const isSauceHeavyArchetype = archetype === "braise" || archetype === "toss";

  if (isSauceHeavyArchetype && !hasEmulsifier) {
    return {
      passes: false,
      hasEmulsifier: false,
      hasBinder,
      detectedEmulsifiers,
      detectedBinders,
      requiredMechanism:
        "Vigorous pan deglazing with cold butter swirl (monter au beurre) or starchy reduction slurry",
      recommendedStaple: "Cold butter or pasta water reduction",
      fallbackArchetype: "pan-sear",
    };
  }

  return {
    passes: true,
    hasEmulsifier,
    hasBinder,
    detectedEmulsifiers,
    detectedBinders,
  };
}

/**
 * Generates the full Culinary Blueprint constraint slots to inject into LLM prompts.
 */
export function generateCulinaryBlueprint(
  pantry?: PantryItem[] | null,
  strictness: StrictnessLevel = "staples",
  archetype: string = "toss",
): CulinaryBlueprint {
  const safePantry = sanitizePantry(pantry);
  const vector = calculatePantryFlavorVector(safePantry);
  const deficits = calculateFlavorDeficits(vector);
  const binding = verifyStructuralBinding(safePantry, archetype);

  const recommendedAccents: MissingAccent[] = [];

  // Deterministically triage missing acid in Inspire mode
  if (deficits.acid > 0.4) {
    if (strictness === "inspire") {
      recommendedAccents.push({
        name: "Fresh Lemon Wedge",
        amount: "1/2 lemon",
        reason: "Cuts through rich pan fats and brightens finish",
        role: "acid",
      });
    }
  }

  // Deterministically triage missing crunch in Inspire mode
  if (deficits.crunch > 0.3 && recommendedAccents.length < 2) {
    if (strictness === "inspire") {
      recommendedAccents.push({
        name: "Toasted Sesame Seeds or Panko",
        amount: "1 tbsp",
        reason: "Provides textural crunch against tender cooked base",
        role: "crunch",
      });
    }
  }

  // Build hard constraint slots
  let requiredAcidSlot = "None required (sufficient natural acidity in ingredients)";
  if (deficits.acid > 0.4) {
    requiredAcidSlot =
      strictness === "strict"
        ? "MANDATORY: Balance richness using tomato fond or natural vegetable acidity."
        : "MANDATORY: Deglaze pan with vinegar splash or fresh lemon squeeze to balance richness.";
  }

  let emulsifierMechanism = "Standard pan reduction";
  if (!binding.hasEmulsifier) {
    emulsifierMechanism =
      "MANDATORY EMULSIFICATION RULE: Use cold cooking fat swirling (monter au beurre) or starch slurry reduction off-heat to prevent broken, watery liquid.";
  } else {
    emulsifierMechanism = `Utilize active emulsifier (${binding.detectedEmulsifiers.join(", ")}) over gentle medium heat.`;
  }

  const textureContrastRule =
    deficits.crunch > 0.3
      ? "MANDATORY TEXTURE CONTRAST: High-heat sear or crisp edge separation required to prevent soggy one-texture mouthfeel."
      : "Maintain distinct bite separation between tender core and seared surface.";

  const pairingCoherence = calculatePantryPairingCoherence(safePantry);
  let bridgeRecommendation: string | undefined;

  if (pairingCoherence < 0.75 && safePantry.length >= 2) {
    for (let i = 0; i < safePantry.length; i++) {
      for (let j = i + 1; j < safePantry.length; j++) {
        const p1 = safePantry[i]?.name || "";
        const p2 = safePantry[j]?.name || "";
        const aff = getPairingAffinity(p1, p2);
        if (aff < 0.65) {
          const bridge = findCulinaryBridge(p1, p2);
          if (bridge) {
            bridgeRecommendation = `Bridge ${p1} and ${p2} using ${bridge} for culinary harmony.`;
            break;
          }
        }
      }
      if (bridgeRecommendation) break;
    }
  }

  // Synthesize flavor deficit triage rule / key flavor anchor
  const deficitActions: { key: string; deficit: number; action: string }[] = [
    { key: "acid", deficit: deficits.acid, action: "acid balance via citrus or vinegar deglaze" },
    {
      key: "crunch",
      deficit: deficits.crunch,
      action: "crisp texture contrast via high-heat sear or crunchy topping",
    },
    { key: "salt", deficit: deficits.salt, action: "savory seasoning via concentrated pan fond" },
    { key: "heat", deficit: deficits.heat, action: "aromatic warmth via cracked pepper or chili" },
    { key: "fat", deficit: deficits.fat, action: "richness via fat emulsion" },
  ];

  const severeDeficits = deficitActions
    .filter((d) => d.deficit > 0.3)
    .sort((a, b) => b.deficit - a.deficit);

  const flavorDeficitTriage =
    severeDeficits.length > 0
      ? `Triage ${severeDeficits
          .slice(0, 2)
          .map((d) => d.action)
          .join(" & ")}`
      : "Balanced 5-axis profile (savory fond & harmonious seasoning)";

  return {
    flavorVector: vector,
    deficits,
    pairingCoherence,
    bridgeRecommendation,
    requiredAcidSlot,
    emulsifierMechanism,
    textureContrastRule,
    flavorDeficitTriage,
    structuralBinding: binding,
    recommendedAccents,
  };
}

// Re-export Engine 3.0 12D Sensory Vector & Cosine Similarity Bridge Solver
export {
  FLAVOR_AXES_12D,
  INGREDIENT_12D_ONTOLOGY,
  matchIngredient12D,
  dotProduct12D,
  magnitude12D,
  cosineSimilarity12D,
  aggregatePantryVector12D,
  project12DToLegacy5D,
  getTargetFlavorVector12D,
  computeDeficitVector12D,
  solveCosineBridges,
  type FlavorAxis12D,
  type FlavorVector12D,
  type Ingredient12DNode,
  type CosineBridgeRecommendation,
  type FlavorSpaceAnalysis12D,
  type CosineBridgeSolverOptions,
} from "./engine/flavorVector12D";
