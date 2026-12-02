import type {
  CookingStep,
  DishConcept,
  FlavorProfile,
  PantryItem,
  PracticalSafetyCheck,
  SafetyGate,
  TierData,
  TierId,
  VerifiedIngredient,
} from "./types";
import { cleanName, getHardGateStatus, type HardGateResult } from "./pantryPreflightEngine";
import { annotateTierWithSafety, identifyRequiredSafetyChecks } from "./foodSafety";
import { stepsToStepNodes } from "./postRecoveryEngine";
import { parseVoiceTranscriptLocally, type IntakeItemReview } from "@/services/pantryIntakeService";
import { calculateTierNutrition } from "./nutritionCalculator";
import { generateCulinaryBlueprint } from "./culinaryGraph";
import { resolveRecipePortion } from "@/utils/quantityDeduction";
import { getFallbackSubstitutes } from "./ingredientSubstitutes";
import {
  isRawAbsorptionGrain,
  isRawBoilPasta,
  isReadyOrFlatbreadStarch,
  isReadyToEatOrCuredProtein,
} from "./engine/cookingDag";
import { resolveCulinaryItem } from "./engine/culinaryRegistry";

export type RescueScenarioId = "scenario_a" | "scenario_b" | "scenario_c";

export interface RescueScenarioConfig {
  id: RescueScenarioId;
  title: string;
  badge: string;
  tagline: string;
  primaryPills: string[];
  secondaryPills: string[];
  reheatSafetyRequired?: boolean | undefined;
}

export const RESCUE_SCENARIOS: Record<RescueScenarioId, RescueScenarioConfig> = {
  scenario_a: {
    id: "scenario_a",
    title: "Random Protein + Veg",
    badge: "Scenario A",
    tagline: "Curated quick-tap proteins & vegetables into a fast pan-sear or quick-toss dinner",
    primaryPills: ["Chicken Breast", "Ground Beef", "Tofu", "Eggs", "Pork Chops", "Salmon Fillet"],
    secondaryPills: ["Broccoli", "Spinach", "Bell Pepper", "Onion", "Zucchini", "Carrots"],
    reheatSafetyRequired: false,
  },
  scenario_b: {
    id: "scenario_b",
    title: "Cooked Leftover + Fresh Item",
    badge: "Scenario B",
    tagline:
      "Transform yesterday's cooked base with a crisp fresh addition into a 15-minute reheat toss",
    primaryPills: ["Cooked Rice", "Roast Chicken", "Cooked Pasta", "Cooked Meat", "Roasted Veg"],
    secondaryPills: ["Spinach", "Fresh Herbs", "Lemon", "Tomatoes", "Green Onion"],
    reheatSafetyRequired: true,
  },
  scenario_c: {
    id: "scenario_c",
    title: "Food, But No Meal",
    badge: "Scenario C",
    tagline: "Turn odds and ends into an emergency frittata, fried rice, or skillet toss",
    primaryPills: [
      "Eggs",
      "Cheese",
      "Bread",
      "Canned Tomatoes",
      "Rice",
      "Canned Beans",
      "Pasta",
      "Butter",
    ],
    secondaryPills: ["Soy Sauce", "Mustard", "Hot Sauce", "Vinegar", "Mayonnaise", "Ketchup"],
    reheatSafetyRequired: false,
  },
};

export const RESCUE_SCENARIO_LIST: RescueScenarioConfig[] = Object.values(RESCUE_SCENARIOS);

export function getRescueScenarioConfig(id: RescueScenarioId): RescueScenarioConfig {
  return RESCUE_SCENARIOS[id] || RESCUE_SCENARIOS.scenario_a;
}

// =============================================================================
// Reheat Safety Definitions (Scenario B)
// =============================================================================

export const REHEAT_SAFETY_GATE: SafetyGate = {
  hazard: "reheating",
  targetCelsius: 74,
  targetFahrenheit: 165,
  requiredTool: "thermometer",
  blocking: true,
  ruleTitle: "USDA Biological Minimum: Reheating Leftovers 74°C (165°F)",
  verificationPrompt:
    "Confirm leftover base is steaming hot and reaches at least 74°C (165°F) throughout.",
  conservativeAlternative:
    "Ensure bubbling/steaming vigorously for at least 2 minutes across the whole skillet.",
};

export const REHEAT_SAFETY_CHECK: PracticalSafetyCheck = {
  appliesTo: "reheating",
  internalTempC: 74,
  timeThresholdSeconds: 120,
  rule: "USDA biological minimum for reheating leftovers: 74°C (165°F). Heat in skillet until piping hot and steaming vigorously throughout.",
};

export const ANIMAL_HAZARDS = new Set([
  "raw_poultry",
  "poultry",
  "raw_mince",
  "mince",
  "ground_meat",
  "raw_seafood",
  "seafood",
  "fish",
  "raw_pork",
  "pork",
  "raw_red_meat",
  "red_meat",
  "cross_contamination",
]);

// =============================================================================
// Condiments & Meal Base Detection (Scenario C Condiment Gate)
// =============================================================================

const CONDIMENT_KEYWORDS = [
  "soy sauce",
  "tamari",
  "teriyaki",
  "mustard",
  "dijon",
  "ketchup",
  "catsup",
  "mayo",
  "mayonnaise",
  "hot sauce",
  "sriracha",
  "tabasco",
  "vinegar",
  "balsamic",
  "relish",
  "bbq sauce",
  "barbecue sauce",
  "ranch",
  "salad dressing",
  "dressing",
  "worcestershire",
  "chili oil",
  "sesame oil",
  "honey",
  "maple syrup",
  "salt",
  "black pepper",
  "white pepper",
  "ground pepper",
  "peppercorn",
  "chili powder",
  "olive oil",
  "vegetable oil",
  "canola oil",
  "cooking oil",
  "garlic powder",
  "onion powder",
  "paprika",
  "cumin",
  "oregano",
  "seasoning",
  "spices",
  "curry powder",
];

const MEAL_BASE_KEYWORDS = [
  // Proteins
  "chicken",
  "beef",
  "pork",
  "fish",
  "salmon",
  "tuna",
  "tofu",
  "egg",
  "eggs",
  "boiled egg",
  "boiled eggs",
  "broiled chicken",
  "bbq chicken",
  "pepperoni",
  "turkey",
  "lamb",
  "duck",
  "shrimp",
  "prawn",
  "seafood",
  "bacon",
  "sausage",
  "meat",
  "meatball",
  "halloumi",
  "paneer",
  "tempeh",
  "beans",
  "chickpeas",
  "lentils",
  "cheese",
  "cheddar",
  "mozzarella",
  "parmesan",
  "cottage cheese",
  // Carbs & Grains
  "rice",
  "pasta",
  "spaghetti",
  "noodle",
  "noodles",
  "bread",
  "toast",
  "tortilla",
  "potato",
  "potatoes",
  "couscous",
  "quinoa",
  "oats",
  "gnocchi",
  "farro",
  "polenta",
  // Substantial Veg
  "broccoli",
  "spinach",
  "carrot",
  "carrots",
  "tomato",
  "tomatoes",
  "cabbage",
  "zucchini",
  "mushroom",
  "mushrooms",
  "bell pepper",
  "sweet pepper",
  "chili pepper",
  "onion",
  "cauliflower",
  "asparagus",
  "kale",
  "squash",
  "peas",
  "eggplant",
];

export function isCondiment(name: string): boolean {
  const clean = cleanName(name);
  if (!clean) return false;

  // Whitelisted whole-food vegetables that include 'pepper'
  if (
    clean.includes("bell pepper") ||
    clean.includes("sweet pepper") ||
    clean.includes("chili pepper")
  ) {
    return false;
  }

  // Bare standalone terms that are seasonings / condiments
  if (clean === "pepper" || clean === "oil" || clean === "bbq") {
    return true;
  }

  if (CONDIMENT_KEYWORDS.some((kw) => clean === kw || clean.includes(kw))) {
    return true;
  }
  const unifiedCondiment = resolveCulinaryItem(name);
  return unifiedCondiment ? unifiedCondiment.isCondiment : false;
}

export function isMealBase(name: string): boolean {
  const clean = cleanName(name);
  if (!clean) return false;

  // Check if it matches any recognized meal base keyword
  const matchesBase = MEAL_BASE_KEYWORDS.some((kw) => clean === kw || clean.includes(kw));
  if (matchesBase) {
    // Exclude processed pure seasonings/powders (e.g. onion powder, garlic powder, tomato sauce)
    if (
      clean.includes("powder") ||
      clean.includes("seasoning") ||
      clean.includes("dressing") ||
      clean.endsWith(" sauce")
    ) {
      return false;
    }
    return true;
  }

  if (isCondiment(clean)) return false;
  const unifiedBase = resolveCulinaryItem(name);
  return unifiedBase ? unifiedBase.isMealBase : false;
}

// Regex classifiers for food categories
export const PROTEIN_REGEX =
  /(chicken|beef|pork|fish|salmon|steak|meat|meatball|tofu|egg|bean|beans|chickpea|lentil|shrimp|scallop|turkey|duck|lamb|bacon|sausage|kielbasa|halloumi|paneer|tempeh|tuna|cod|seafood|cheese)/i;
export const CARB_REGEX =
  /(pasta|spaghetti|macaroni|penne|rigatoni|noodle|ramen|soba|rice|potato|potatoes|bread|toast|tortilla|pita|couscous|quinoa|polenta|gnocchi|farro|orzo|oat|oats)/i;
export const VEG_REGEX =
  /(tomato|tomatoes|onion|garlic|spinach|carrot|carrots|broccoli|bell pepper|sweet pepper|chili pepper|mushroom|mushrooms|zucchini|cabbage|apple|asparagus|arugula|pea|peas|shallot|kale|brussel|celery|cucumber|cauliflower|squash)/i;

// =============================================================================
// Engine Contracts & Interfaces
// =============================================================================

export interface DinnerRescueRequest {
  scenario: RescueScenarioId;
  selectedPills: string[];
  customText?: string | undefined;
  voiceTranscript?: string | undefined;
  pantryItems?: PantryItem[] | undefined;
  servings?: number | undefined;
  equipment?: string[] | undefined;
}

export interface DinnerRescueResult {
  recipe: DishConcept;
  recommendedTierId: "lazy" | "basic";
  timeMinutes: number; // Guaranteed 15-25 min
  preflightGate: HardGateResult; // 🟢 READY, 🟡 CONDITIONAL, 🔴 BLOCKED
  scenario: RescueScenarioId;
}

export interface ParsedRescueIntake {
  declaredItems: PantryItem[];
  combinedPantry: PantryItem[];
  isCondimentsOnly: boolean;
}

/**
 * Extracts, merges, and normalizes rescue ingredients from quick-tap pills,
 * conversational voice dumps, and custom text inputs without blocking on uncertainty markers.
 */
export function parseRescueIntake(request: DinnerRescueRequest): ParsedRescueIntake {
  const declaredList: PantryItem[] = [];

  // 1. Process selected quick-tap pills
  if (Array.isArray(request.selectedPills)) {
    for (const pill of request.selectedPills) {
      if (typeof pill === "string" && pill.trim()) {
        declaredList.push({ name: pill.trim() });
      }
    }
  }

  // 2. Process voice transcript via zero-latency local speech parser
  if (typeof request.voiceTranscript === "string" && request.voiceTranscript.trim()) {
    const parsedVoice = parseVoiceTranscriptLocally(request.voiceTranscript);
    for (const item of parsedVoice) {
      declaredList.push({
        name: item.name,
        amount: item.amount,
      });
    }
  }

  // 3. Process custom text input
  if (typeof request.customText === "string" && request.customText.trim()) {
    const parsedCustom = parseVoiceTranscriptLocally(request.customText);
    if (parsedCustom.length > 0) {
      for (const item of parsedCustom) {
        declaredList.push({
          name: item.name,
          amount: item.amount,
        });
      }
    } else {
      declaredList.push({ name: request.customText.trim() });
    }
  }

  // 4. Deduplicate declared items by cleaned name, preserving amounts
  const uniqueDeclared: PantryItem[] = [];
  const seenDeclared = new Map<string, number>();

  for (const item of declaredList) {
    const key = cleanName(item.name);
    if (!key) continue;

    if (seenDeclared.has(key)) {
      const idx = seenDeclared.get(key)!;
      const existing = uniqueDeclared[idx]!;
      if (!existing.amount && item.amount) {
        uniqueDeclared[idx] = { ...existing, amount: item.amount };
      }
    } else {
      seenDeclared.set(key, uniqueDeclared.length);
      uniqueDeclared.push(item);
    }
  }

  // 5. Combine with user's existing pantry items
  const combinedPantry: PantryItem[] = [...uniqueDeclared];
  const combinedKeys = new Set(uniqueDeclared.map((i) => cleanName(i.name)));

  if (Array.isArray(request.pantryItems)) {
    for (const item of request.pantryItems) {
      if (!item || !item.name) continue;
      const key = cleanName(item.name);
      if (!combinedKeys.has(key)) {
        combinedKeys.add(key);
        combinedPantry.push(item);
      }
    }
  }

  // 6. Check condiment-only condition
  // In Scenario C (or generally when only condiments are provided without substantial base)
  let isCondimentsOnly = false;
  if (uniqueDeclared.length > 0) {
    const allCondiments = uniqueDeclared.every((item) => isCondiment(item.name));
    const hasAnyMealBase = uniqueDeclared.some((item) => isMealBase(item.name));
    if (allCondiments && !hasAnyMealBase) {
      isCondimentsOnly = true;
    }
  }

  return {
    declaredItems: uniqueDeclared,
    combinedPantry,
    isCondimentsOnly,
  };
}

// =============================================================================
// Recipe Synthesizers (15–25m Bounded)
// =============================================================================

export function sanitizeDisplayName(name: string): string {
  return (name || "").replace(/[*_]/g, "").replace(/\s+/g, " ").trim();
}

/**
 * Synthesizes Scenario A: "Random protein plus vegetables"
 * Focuses on quick pan-sear / skillet toss with biological safety gates for raw proteins.
 */
export function synthesizeScenarioADish(
  declared: PantryItem[],
  pantry: PantryItem[],
  servings: number = 2,
): DishConcept {
  const isMeltingCheeseName = (n: string): boolean =>
    /\b(cheese|cheddar|mozzarella|parmesan|feta|ricotta|burrata|mascarpone|gouda|gruyere|provolone)\b/i.test(
      n,
    ) && !/\b(halloumi|paneer)\b/i.test(n);

  // Prefer non-cheese protein first so cheese never triggers meat searing when another protein exists
  let proteinItem =
    declared.find((p) => PROTEIN_REGEX.test(p.name) && !isMeltingCheeseName(p.name)) ||
    pantry.find((p) => PROTEIN_REGEX.test(p.name) && !isMeltingCheeseName(p.name)) ||
    declared.find((p) => PROTEIN_REGEX.test(p.name)) ||
    pantry.find((p) => PROTEIN_REGEX.test(p.name));
  let vegItem =
    declared.find((p) => p !== proteinItem && VEG_REGEX.test(p.name)) ||
    pantry.find((p) => p !== proteinItem && VEG_REGEX.test(p.name));
  const carbItem =
    declared.find((p) => p !== proteinItem && p !== vegItem && CARB_REGEX.test(p.name)) ||
    pantry.find((p) => p !== proteinItem && p !== vegItem && CARB_REGEX.test(p.name));

  if (!proteinItem && declared.length > 0) proteinItem = declared[0]!;
  if (!vegItem && declared.length > 1)
    vegItem = declared.find((p) => p !== proteinItem) || declared[1]!;

  const pName = sanitizeDisplayName(proteinItem?.name || "Chicken Breast");
  const pAmount = resolveRecipePortion("300g", proteinItem?.amount);
  const vName = sanitizeDisplayName(vegItem?.name || "Broccoli");
  const vAmount = resolveRecipePortion("150g", vegItem?.amount);
  const cName = carbItem ? sanitizeDisplayName(carbItem.name) : undefined;
  const cAmount = resolveRecipePortion("200g", carbItem?.amount);

  const isEggPrimary = /\b(eggs?)\b/i.test(pName) && !/eggplant|egg\s*noodle/i.test(pName);
  const isLegumePrimary =
    /\b(beans?|chickpeas?|lentils?|edamame)\b/i.test(pName) && !/green\s*beans?/i.test(pName);
  const isReadyOrCuredPrimary = isReadyToEatOrCuredProtein(pName);
  const isMeltingCheesePrimary = isMeltingCheeseName(pName);
  const isGroundOrPlantRaw = /\b(ground|mince|minced|sausage|chorizo|tofu|tempeh)\b/i.test(pName);
  const isRawCarb = Boolean(cName && (isRawAbsorptionGrain(cName) || isRawBoilPasta(cName)));

  const title = isEggPrimary
    ? cName
      ? `Quick-Toss ${pName} & ${vName} with ${cName}`
      : `Skillet Frittata: ${pName} with ${vName}`
    : cName
      ? `Quick-Toss ${pName} & ${vName} with ${cName}`
      : isReadyOrCuredPrimary || isLegumePrimary || isMeltingCheesePrimary
        ? `Warm Skillet ${pName} & Crisp ${vName}`
        : `Pan-Seared ${pName} with Crisp ${vName}`;
  const subtitle = `A vibrant 1-pan dinner combining fresh ${vName} and ${pName} in 20 minutes`;
  const archetype = isEggPrimary ? "frittata" : cName ? "toss" : "pan-sear";

  const hydratedCarbInstruction = cName
    ? isRawCarb
      ? isRawAbsorptionGrain(cName)
        ? `Add **${cAmount} ${cName}** with enough water or broth to cover (about 2 cups liquid per cup), cover tightly, and simmer over low heat for 10 minutes until fluffy and absorbed.`
        : `Add **${cAmount} ${cName}** with enough water or broth to cover and simmer for 6 minutes until al dente and tender.`
      : `Stir in **${cAmount} ${cName}** and toss everything together over medium heat for 2 minutes until warmed through.`
    : null;

  const baseIngredients: VerifiedIngredient[] = [
    { name: pName, amount: pAmount, status: "HAVE", substitutes: getFallbackSubstitutes(pName) },
    { name: vName, amount: vAmount, status: "HAVE", substitutes: getFallbackSubstitutes(vName) },
    ...(cName
      ? [
          {
            name: cName,
            amount: cAmount,
            status: "HAVE" as const,
            substitutes: getFallbackSubstitutes(cName),
          },
        ]
      : []),
    {
      name: "Cooking Oil",
      amount: "1 tbsp",
      status: "ASSUMED_STAPLE",
      substitutes: ["Butter (15g)", "Olive Oil (1 tbsp)"],
    },
    { name: "Salt & Pepper", amount: "to taste", status: "ASSUMED_STAPLE", substitutes: [] },
  ];

  const lazySteps: CookingStep[] = isEggPrimary
    ? [
        {
          stepNumber: 1,
          instruction: `Warm **1 tbsp Cooking Oil** in a skillet over medium heat. Sauté **${vAmount} ${vName}** for 3 minutes until crisp-tender.`,
          timerSeconds: 180,
        },
        ...(hydratedCarbInstruction
          ? [{ stepNumber: 2, instruction: hydratedCarbInstruction, timerSeconds: 240 }]
          : []),
        {
          stepNumber: hydratedCarbInstruction ? 3 : 2,
          instruction: `Beat **${pAmount} ${pName}** and pour into the skillet, stirring gently over medium-low heat for 3 minutes until soft curds set.`,
          timerSeconds: 180,
          sensoryCue: {
            type: "sight",
            cueText: "Eggs turn softly set and custardy with no raw translucent liquid.",
          },
        },
        {
          stepNumber: hydratedCarbInstruction ? 4 : 3,
          instruction: `Season with **Salt & Pepper to taste** and serve immediately hot from the skillet.`,
        },
      ]
    : isMeltingCheesePrimary
      ? [
          {
            stepNumber: 1,
            instruction: `Warm **1 tbsp Cooking Oil** in a skillet over medium heat and sauté **${vAmount} ${vName}** for 4 minutes until tender.`,
            timerSeconds: 240,
          },
          ...(hydratedCarbInstruction
            ? [{ stepNumber: 2, instruction: hydratedCarbInstruction, timerSeconds: 240 }]
            : []),
          {
            stepNumber: hydratedCarbInstruction ? 3 : 2,
            instruction: `Remove skillet from heat and fold in **${pAmount} ${pName}** until melted and glossy, then season with **Salt & Pepper to taste** and serve warm.`,
            timerSeconds: 60,
          },
        ]
      : isReadyOrCuredPrimary || isLegumePrimary
        ? [
            {
              stepNumber: 1,
              instruction: `Warm **1 tbsp Cooking Oil** in a skillet over medium heat and sauté **${vAmount} ${vName}** for 3 minutes until bright and crisp-tender.`,
              timerSeconds: 180,
            },
            ...(hydratedCarbInstruction
              ? [{ stepNumber: 2, instruction: hydratedCarbInstruction, timerSeconds: 240 }]
              : []),
            {
              stepNumber: hydratedCarbInstruction ? 3 : 2,
              instruction: `${isLegumePrimary ? `Rinse and drain **${pAmount} ${pName}**, then fold` : `Fold **${pAmount} ${pName}**`} into the skillet and warm over medium heat for 3 minutes until heated through and fragrant.`,
              timerSeconds: 180,
            },
            {
              stepNumber: hydratedCarbInstruction ? 4 : 3,
              instruction: `Season with **Salt & Pepper to taste** and serve immediately hot from the skillet.`,
            },
          ]
        : [
            {
              stepNumber: 1,
              instruction: `Heat **1 tbsp Cooking Oil** in a wide skillet over medium-high heat until shimmering.`,
              timerSeconds: 60,
            },
            {
              stepNumber: 2,
              instruction: `Add **${pAmount} ${pName}** in a single layer and sear undisturbed for 4 minutes until golden browned on the base.`,
              timerSeconds: 240,
              sensoryCue: {
                type: "sound",
                cueText: "A steady, energetic sizzle with sweet browned fond forming.",
              },
            },
            {
              stepNumber: 3,
              instruction: isRawCarb
                ? `Toss in **${vAmount} ${vName}** for 2 minutes, then ${hydratedCarbInstruction!.charAt(0).toLowerCase() + hydratedCarbInstruction!.slice(1)}`
                : `Toss in **${vAmount} ${vName}** ${cName ? `and **${cAmount} ${cName}** ` : ""}with a splash of water, cover, and steam-fry for 4 minutes until vegetables are crisp-tender and protein is cooked through.`,
              timerSeconds: isRawCarb ? 360 : 240,
              sensoryCue: {
                type: "sight",
                cueText: "Vibrant bright colors and steam circulating under the lid.",
              },
            },
            {
              stepNumber: 4,
              instruction: `Season with **Salt & Pepper to taste** and serve immediately hot from the skillet.`,
            },
          ];

  const lazyTier: TierData = {
    id: "lazy",
    title: isEggPrimary ? "1-Skillet Soft-Set Scramble" : "1-Skillet Fast Sear & Toss",
    badge: "1-Pan Fast",
    description: "Steam-sear everything in one pan for maximum speed and zero hassle.",
    timeMinutes: 15,
    timeEstimate: "15 min",
    equipment: ["1 Skillet"],
    keyTechnique: isEggPrimary ? "Gentle Custard Set" : "Steam-Sauté",
    ingredients: baseIngredients,
    steps: lazySteps,
    nutrition: { calories: 420, proteinG: 34, carbsG: cName ? 38 : 12, fatG: 16 },
  };

  const basicSteps: CookingStep[] =
    isEggPrimary || isMeltingCheesePrimary || isReadyOrCuredPrimary || isLegumePrimary
      ? lazySteps.map((s, idx) => ({ ...s, stepNumber: idx + 1 }))
      : [
          {
            stepNumber: 1,
            instruction: `${isGroundOrPlantRaw ? "" : `Pat **${pName}** dry with a clean towel. `}Heat **1 tbsp Cooking Oil** in a heavy skillet over medium-high heat.`,
            timerSeconds: 60,
          },
          {
            stepNumber: 2,
            instruction: `Add **${pAmount} ${pName}** and ${isGroundOrPlantRaw ? "brown evenly" : "sear without moving"} for 4 minutes to establish a deep golden fond crust.`,
            timerSeconds: 240,
            sensoryCue: {
              type: "sight",
              cueText: "Deep golden-brown fond crust developed on the pan base.",
            },
          },
          {
            stepNumber: 3,
            instruction: `Push to one side and add **${vAmount} ${vName}** to the hot skillet, sautéing for 3 minutes until tender-crisp.`,
            timerSeconds: 180,
          },
          {
            stepNumber: 4,
            instruction:
              hydratedCarbInstruction ||
              `Toss all ingredients together over medium heat for 2 minutes to coat in rich pan drippings.`,
            timerSeconds: isRawCarb ? 360 : 120,
          },
          {
            stepNumber: 5,
            instruction: `Finish with **Salt & Pepper to taste** and serve immediately.`,
          },
        ];

  const basicTier: TierData = {
    id: "basic",
    title: isEggPrimary ? "Staged Custardy Skillet Frittata" : "Staged Pan-Sear with Fond Glaze",
    badge: "Staged 20m",
    description: isEggPrimary
      ? "Sauté vegetables until crisp-tender, then fold gently with beaten eggs."
      : "Sear protein for deep fond browning, then glaze vegetables with savory pan juices.",
    timeMinutes: 20,
    timeEstimate: "20 min",
    equipment: ["1 Skillet"],
    keyTechnique: isEggPrimary ? "Low-Heat Custard Control" : "Staged Fond Glaze",
    ingredients: JSON.parse(JSON.stringify(lazyTier.ingredients)),
    steps: basicSteps,
    nutrition: { calories: 460, proteinG: 36, carbsG: cName ? 40 : 14, fatG: 18 },
  };

  const isSliceableWholeMeat =
    !isEggPrimary &&
    !isMeltingCheesePrimary &&
    !isReadyOrCuredPrimary &&
    !isLegumePrimary &&
    !isGroundOrPlantRaw &&
    /^(chicken|turkey|beef|steak|pork|lamb|duck|salmon|fish)/i.test(pName);

  const chefSteps: CookingStep[] =
    isEggPrimary || isMeltingCheesePrimary || isReadyOrCuredPrimary || isLegumePrimary
      ? [
          {
            stepNumber: 1,
            instruction: `Mise en place: prep **${vAmount} ${vName}** and stage **${pAmount} ${pName}**${cName ? ` with **${cAmount} ${cName}**` : ""} beside the stove.`,
            timerSeconds: 90,
          },
          ...basicSteps.slice(0, -1).map((s, idx) => ({ ...s, stepNumber: idx + 2 })),
          {
            stepNumber: basicSteps.length + 1,
            instruction: `Let stand off direct heat for 1 minute, adjust **Salt & Pepper to taste**, and plate hot.`,
            timerSeconds: 60,
          },
        ]
      : [
          {
            stepNumber: 1,
            instruction: `${isGroundOrPlantRaw ? "" : `Pat **${pName}** thoroughly dry. `}Heat **1 tbsp Cooking Oil** in a skillet over high heat.`,
            timerSeconds: 60,
          },
          {
            stepNumber: 2,
            instruction: `${isGroundOrPlantRaw ? `Sear **${pAmount} ${pName}** for 4 minutes` : `Hard sear **${pAmount} ${pName}** for 4 minutes per side`} until rich brown fond builds. Transfer protein to rest.`,
            timerSeconds: isGroundOrPlantRaw ? 240 : 480,
            sensoryCue: { type: "smell", cueText: "Intense caramelized savory aroma." },
          },
          {
            stepNumber: 3,
            instruction: isRawCarb
              ? `Add **${vAmount} ${vName}** for 2 minutes, then ${hydratedCarbInstruction!.charAt(0).toLowerCase() + hydratedCarbInstruction!.slice(1)}`
              : `Add **${vAmount} ${vName}** to the pan fond with 2 tbsp water to deglaze and capture savory drippings.`,
            timerSeconds: isRawCarb ? 360 : 180,
          },
          {
            stepNumber: 4,
            instruction: `${isSliceableWholeMeat ? `Slice rested **${pName}**` : `Return **${pName}**`}, return to pan${cName && !isRawCarb ? ` with **${cAmount} ${cName}**` : ""}, and toss to coat in fond.`,
            timerSeconds: 120,
          },
          {
            stepNumber: 5,
            instruction: `Season with **Salt & Pepper to taste** and plate immediately.`,
          },
        ];

  const chefTier: TierData = {
    id: "chef",
    title: isEggPrimary ? "Artisan Folded Pan Custard" : "Crisp-Seared Pan Emulsion",
    badge: "Chef 25m",
    description: isEggPrimary
      ? "Gentle thermal staging for velvety eggs and caramelized vegetables."
      : "Crisp sear with fond reduction, resting phase, and mounting a light pan emulsion.",
    timeMinutes: 25,
    timeEstimate: "25 min",
    equipment: ["1 Skillet", "1 Tongs"],
    keyTechnique: isEggPrimary ? "Custard Control" : "Pan Deglaze & Rest",
    ingredients: JSON.parse(JSON.stringify(lazyTier.ingredients)),
    steps: chefSteps,
    nutrition: { calories: 490, proteinG: 38, carbsG: cName ? 40 : 14, fatG: 20 },
  };

  return {
    id: `rescue-a-${Date.now()}`,
    title,
    subtitle,
    shortDescription: subtitle,
    archetype,
    flavorProfile: "herb-garlic",
    vibeTags: ["Quick", "Rescue", "Healthy", "Pan-Sear"],
    servings,
    source: "offline_template",
    provenance: "offline_archetype",
    tiers: {
      lazy: lazyTier,
      basic: basicTier,
      chef: chefTier,
    },
  };
}

/**
 * Synthesizes Scenario B: "Cooked leftover plus one fresh item"
 * Skillet reheat-toss with USDA warm-through protocol (74°C / 165°F) in 15 minutes.
 */
export function synthesizeScenarioBDish(
  declared: PantryItem[],
  pantry: PantryItem[],
  servings: number = 2,
): DishConcept {
  // Leftover item (e.g. Cooked Rice, Roast Chicken, Cooked Pasta)
  let leftoverItem =
    declared.find((p) => /cooked|leftover|roast|baked|boiled/i.test(p.name)) || declared[0];
  let freshItem =
    declared.find((p) => p !== leftoverItem) || pantry.find((p) => p !== leftoverItem);

  if (!leftoverItem) leftoverItem = { name: "Cooked Leftovers", amount: "300g" };
  if (!freshItem) freshItem = { name: "Fresh Greens", amount: "100g" };

  const leftoverName = sanitizeDisplayName(leftoverItem.name);
  const leftoverAmount = resolveRecipePortion("250g", leftoverItem.amount);
  const freshName = sanitizeDisplayName(freshItem.name);
  const freshAmount = resolveRecipePortion("100g", freshItem.amount);

  const title = `15-Minute Skillet Reheat-Toss: ${leftoverName} with Fresh ${freshName}`;
  const subtitle = `Safe, sizzling pan reheat bringing yesterday's ${leftoverName} to life with vibrant ${freshName}`;

  const lazyTier: TierData = {
    id: "lazy",
    title: "15-Minute Skillet Reheat-Toss",
    badge: "1-Skillet Warm-Through",
    description:
      "Reheat leftover base until steaming hot, folding fresh ingredients in at the end.",
    timeMinutes: 15,
    timeEstimate: "15 min",
    equipment: ["1 Skillet"],
    keyTechnique: "Skillet Reheat-Toss",
    ingredients: [
      { name: leftoverName, amount: leftoverAmount, status: "HAVE", substitutes: [] },
      { name: freshName, amount: freshAmount, status: "HAVE", substitutes: [] },
      {
        name: "Cooking Oil",
        amount: "1 tbsp",
        status: "ASSUMED_STAPLE",
        substitutes: ["Butter (15g)", "Olive Oil (1 tbsp)"],
      },
      { name: "Salt & Pepper", amount: "to taste", status: "ASSUMED_STAPLE", substitutes: [] },
    ],
    steps: [
      {
        stepNumber: 1,
        instruction: `Warm **1 tbsp Cooking Oil** in a wide skillet over medium heat for 60 seconds.`,
        timerSeconds: 60,
      },
      {
        stepNumber: 2,
        instruction: `Add **${leftoverAmount} ${leftoverName}** to the skillet. Spread evenly and heat, stirring occasionally, until piping hot and steaming throughout (minimum 74°C / 165°F for at least 2 minutes).`,
        timerSeconds: 420,
        safetyCheck: REHEAT_SAFETY_CHECK,
        safetyGate: REHEAT_SAFETY_GATE,
        sensoryCue: {
          type: "sight",
          cueText: "Vigorous steam rising across the entire skillet surface.",
        },
      },
      {
        stepNumber: 3,
        instruction: `Fold in **${freshAmount} ${freshName}** during the final 1–2 minutes of cooking just until wilted and vibrant.`,
        timerSeconds: 90,
        sensoryCue: {
          type: "sight",
          cueText: "Leaves turn bright emerald green without turning soggy.",
        },
      },
      {
        stepNumber: 4,
        instruction: `Season with **Salt & Pepper to taste** and serve immediately.`,
      },
    ],
    nutrition: { calories: 390, proteinG: 22, carbsG: 45, fatG: 14 },
  };

  const basicTier: TierData = {
    id: "basic",
    title: "Crisped Leftover Pan Reheat",
    badge: "Crisped Reheat 18m",
    description:
      "Develop crisp texture on the leftover starch/protein before wilting fresh greens.",
    timeMinutes: 18,
    timeEstimate: "18 min",
    equipment: ["1 Skillet"],
    keyTechnique: "Skillet Crisp & Fold",
    ingredients: JSON.parse(JSON.stringify(lazyTier.ingredients)),
    steps: [
      {
        stepNumber: 1,
        instruction: `Heat **1 tbsp Cooking Oil** in a wide skillet over medium-high heat until hot.`,
        timerSeconds: 60,
      },
      {
        stepNumber: 2,
        instruction: `Spread **${leftoverAmount} ${leftoverName}** in an even layer. Let sizzle undisturbed for 4 minutes to form crispy golden edges, then toss thoroughly.`,
        timerSeconds: 300,
        sensoryCue: { type: "sound", cueText: "Crackling sizzle as edges crisp up." },
      },
      {
        stepNumber: 3,
        instruction: `Continue heating, stirring continuously, until steaming hot throughout to at least 74°C (165°F).`,
        timerSeconds: 240,
        safetyCheck: REHEAT_SAFETY_CHECK,
        safetyGate: REHEAT_SAFETY_GATE,
      },
      {
        stepNumber: 4,
        instruction: `Fold in **${freshAmount} ${freshName}** and remove from heat, letting carryover steam gently wilt the greens.`,
        timerSeconds: 60,
      },
      {
        stepNumber: 5,
        instruction: `Season with **Salt & Pepper to taste** and serve immediately.`,
      },
    ],
    nutrition: { calories: 420, proteinG: 24, carbsG: 46, fatG: 16 },
  };

  const chefTier: TierData = {
    id: "chef",
    title: "Glazed Reheat & Emulsion",
    badge: "Glazed Reheat 22m",
    description: "High-heat crisping with an aromatic splash reduction and fresh herb finish.",
    timeMinutes: 22,
    timeEstimate: "22 min",
    equipment: ["1 Skillet"],
    keyTechnique: "Pan Glazing",
    ingredients: JSON.parse(JSON.stringify(lazyTier.ingredients)),
    steps: JSON.parse(JSON.stringify(basicTier.steps)),
    nutrition: { calories: 440, proteinG: 25, carbsG: 46, fatG: 18 },
  };

  return {
    id: `rescue-b-${Date.now()}`,
    title,
    subtitle,
    shortDescription: subtitle,
    archetype: "toss",
    flavorProfile: "homestyle-savory",
    vibeTags: ["Leftover Rescue", "Fast", "Warm-Through", "15m"],
    servings,
    source: "offline_template",
    provenance: "offline_archetype",
    tiers: {
      lazy: lazyTier,
      basic: basicTier,
      chef: chefTier,
    },
  };
}

/**
 * Synthesizes Scenario C: "Food, but nothing forms a meal"
 * One-pan synthesis (frittata / skillet toss / fried rice) from pantry odds & ends.
 */
export function synthesizeScenarioCDish(
  declared: PantryItem[],
  pantry: PantryItem[],
  servings: number = 2,
): DishConcept {
  // Check available base
  const hasEggs =
    declared.some((p) => /egg/i.test(p.name)) || pantry.some((p) => /egg/i.test(p.name));
  const hasRice =
    declared.some((p) => /rice/i.test(p.name)) || pantry.some((p) => /rice/i.test(p.name));
  const hasPasta =
    declared.some((p) => /pasta|noodle|spaghetti/i.test(p.name)) ||
    pantry.some((p) => /pasta|noodle|spaghetti/i.test(p.name));
  const hasBeans =
    declared.some((p) => /bean|chickpea|lentil/i.test(p.name)) ||
    pantry.some((p) => /bean|chickpea|lentil/i.test(p.name));

  // Determine dish identity
  let title = "One-Pan Pantry Synthesis Skillet";
  let subtitle = "Clever one-pan meal uniting whatever odds and ends you have on hand";
  let archetype: "hash" | "toss" = "toss";
  let primaryItemName = sanitizeDisplayName(declared[0]?.name || "Eggs");
  const secondaryItemName =
    declared.length > 1 && declared[1]?.name ? sanitizeDisplayName(declared[1].name) : undefined;

  if (hasEggs) {
    title = secondaryItemName
      ? `Emergency Skillet Frittata with ${secondaryItemName}`
      : "Emergency Skillet Frittata";
    subtitle = "Fluffy, savory skillet eggs cooked gently into a complete, comforting meal";
    archetype = "hash";
    primaryItemName = "Eggs";
  } else if (hasRice) {
    title = secondaryItemName
      ? `One-Pan Golden Fried Rice with ${secondaryItemName}`
      : "One-Pan Golden Fried Rice";
    subtitle = "High-heat skillet fried rice incorporating savory seasonings";
    archetype = "toss";
    primaryItemName = "Rice";
  } else if (hasPasta) {
    title = secondaryItemName
      ? `Midnight Pantry Pasta Toss with ${secondaryItemName}`
      : "Midnight Pantry Pasta Toss";
    subtitle = "Quick skillet pasta with olive oil, aromatics, and savory pantry bits";
    archetype = "toss";
    primaryItemName = "Pasta";
  } else if (hasBeans) {
    title = secondaryItemName
      ? `Warm Rustic Bean Skillet with ${secondaryItemName}`
      : "Warm Rustic Bean Skillet";
    subtitle = "Hearty, comforting sautéed beans seasoned with warm pantry aromatics";
    archetype = "hash";
    primaryItemName = "Canned Beans";
  }

  const matchedCarbEntry =
    declared.find((p) => /rice|pasta|noodle|spaghetti/i.test(p.name)) ||
    pantry.find((p) => /rice|pasta|noodle|spaghetti/i.test(p.name));
  const isRawRiceC =
    !hasEggs && hasRice && !(matchedCarbEntry && isReadyOrFlatbreadStarch(matchedCarbEntry.name));
  const isRawPastaC =
    !hasEggs &&
    !hasRice &&
    hasPasta &&
    !(matchedCarbEntry && isReadyOrFlatbreadStarch(matchedCarbEntry.name));

  const lazyTier: TierData = {
    id: "lazy",
    title: "1-Skillet Emergency Synthesis",
    badge: "1-Pan Odds",
    description: "Combine all available pantry odds into a cohesive, comforting 15-minute meal.",
    timeMinutes: 15,
    timeEstimate: "15 min",
    equipment: ["1 Skillet"],
    keyTechnique: archetype === "hash" ? "Pan Set" : "Skillet Toss",
    ingredients: [
      { name: primaryItemName, amount: "250g", status: "HAVE", substitutes: [] },
      ...(secondaryItemName && secondaryItemName !== primaryItemName
        ? [{ name: secondaryItemName, amount: "100g", status: "HAVE" as const, substitutes: [] }]
        : []),
      {
        name: "Cooking Oil",
        amount: "1 tbsp",
        status: "ASSUMED_STAPLE",
        substitutes: ["Butter (15g)"],
      },
      { name: "Salt & Pepper", amount: "to taste", status: "ASSUMED_STAPLE", substitutes: [] },
    ],
    steps: [
      {
        stepNumber: 1,
        instruction: `Heat **1 tbsp Cooking Oil** in a nonstick skillet over medium heat.`,
        timerSeconds: 60,
      },
      {
        stepNumber: 2,
        instruction: `Add **${primaryItemName}** ${secondaryItemName && secondaryItemName !== primaryItemName ? `and **${secondaryItemName}** ` : ""}to the skillet, spreading evenly.`,
        timerSeconds: 180,
      },
      {
        stepNumber: 3,
        instruction: isRawRiceC
          ? `Add enough water or broth to cover (about 2 cups liquid per cup of **${primaryItemName}**), cover tightly, and simmer over low heat for 12 minutes until liquid is absorbed and tender.`
          : isRawPastaC
            ? `Add enough water or broth to cover **${primaryItemName}**, cover, and simmer over medium-low heat for 8 minutes until al dente and glossy.`
            : archetype === "hash"
              ? `Lower heat to medium-low, cover, and let cook gently for 6–8 minutes until set and fragrant.`
              : `Toss vigorously over medium-high heat for 5 minutes until hot, aromatic, and lightly caramelized.`,
        timerSeconds: isRawRiceC ? 720 : isRawPastaC ? 480 : 360,
        sensoryCue: {
          type: "smell",
          cueText: "Savory aromas blending into a unified, comforting dish.",
        },
      },
      {
        stepNumber: 4,
        instruction: `Season with **Salt & Pepper to taste** and serve directly from the skillet.`,
      },
    ],
    nutrition: { calories: 380, proteinG: 20, carbsG: 32, fatG: 18 },
  };

  const basicTier: TierData = {
    id: "basic",
    title: "Staged Pantry Synthesis",
    badge: "Basic 20m",
    description: "Sauté aromatics first to build depth before folding in pantry staples.",
    timeMinutes: 20,
    timeEstimate: "20 min",
    equipment: ["1 Skillet"],
    keyTechnique: "Staged Sauté",
    ingredients: JSON.parse(JSON.stringify(lazyTier.ingredients)),
    steps: [
      {
        stepNumber: 1,
        instruction: `Heat **1 tbsp Cooking Oil** in a skillet over medium heat until shimmering.`,
        timerSeconds: 60,
      },
      {
        stepNumber: 2,
        instruction: `Sauté any aromatics or firm odds for 3 minutes until softened and fragrant.`,
        timerSeconds: 180,
      },
      {
        stepNumber: 3,
        instruction: isRawRiceC
          ? `Add **${primaryItemName}** with enough water or broth to cover (about 2 cups per cup), cover, and simmer over low heat for 12 minutes until tender and absorbed.`
          : isRawPastaC
            ? `Add **${primaryItemName}** with enough water or broth to cover, cover, and simmer over medium-low heat for 8 minutes until al dente and the starchy sauce thickens.`
            : `Add **${primaryItemName}** and cook over medium heat for 6 minutes, stirring to harmonize flavors.`,
        timerSeconds: isRawRiceC ? 720 : isRawPastaC ? 480 : 360,
      },
      {
        stepNumber: 4,
        instruction: `Season with **Salt & Pepper to taste** and serve immediately.`,
      },
    ],
    nutrition: { calories: 410, proteinG: 22, carbsG: 35, fatG: 20 },
  };

  const chefTier: TierData = {
    id: "chef",
    title: "Crisp-Bottom Fond Synthesis",
    badge: "Chef 25m",
    description: "Build a crisp golden bottom crust with a savory pan deglaze.",
    timeMinutes: 25,
    timeEstimate: "25 min",
    equipment: ["1 Skillet"],
    keyTechnique: "Crisp Crust & Fold",
    ingredients: JSON.parse(JSON.stringify(lazyTier.ingredients)),
    steps: JSON.parse(JSON.stringify(basicTier.steps)),
    nutrition: { calories: 430, proteinG: 23, carbsG: 35, fatG: 22 },
  };

  return {
    id: `rescue-c-${Date.now()}`,
    title,
    subtitle,
    shortDescription: subtitle,
    archetype,
    flavorProfile: "homestyle-savory",
    vibeTags: ["Pantry Odds", "Zero-Waste", "Fast", "One-Pan"],
    servings,
    source: "offline_template",
    provenance: "offline_archetype",
    tiers: {
      lazy: lazyTier,
      basic: basicTier,
      chef: chefTier,
    },
  };
}
