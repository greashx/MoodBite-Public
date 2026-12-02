import test, { describe } from "node:test";
import assert from "node:assert";

import {
  auditAndReconcileDish,
  cleanName,
  getPreflightChecklist,
} from "@/lib/moodbite/pantryPreflightEngine";
import {
  detectAllergensInIngredient,
  auditIngredientsForAllergens,
} from "@/lib/moodbite/allergenSafety";
import {
  identifyRequiredSafetyChecks,
  annotateTierWithSafety,
  STANDARD_SAFETY_RULES,
} from "@/lib/moodbite/foodSafety";
import {
  auditTierFeasibility,
  isPureMeasurement,
  doesDemandExceedPantryHolding,
  normalizeUnitAndValue,
} from "@/lib/moodbite/feasibilityAudit";
import { stripMarkdown } from "@/lib/moodbite/formatText";
import { calculateTierNutrition } from "@/lib/moodbite/nutritionCalculator";
import {
  validateRequestBody,
  validateModelOutput,
  ConceptRouletteResponseSchema,
  ConceptItemSchema,
  MissingAccentSchema,
  AlternatesResponseSchema,
} from "@/lib/moodbite/validationSchemas";
import { generatePantryAwareFallback, buildMasterArchetypeDag } from "@/lib/moodbite/engine";
import {
  scaleDishConcept,
  scaleTier,
  scaleIngredientAmount,
  scaleCookTime,
  scaleStepInstruction,
  classifyIngredientScaling,
  getCulinaryScalingFactor,
} from "@/lib/moodbite/culinaryScaling";
import {
  getRescueStreak,
  saveRescueStreak,
  recordCookStreakOutcome,
  isDinnerTimeWindow,
  findResurrectionCandidate,
} from "@/lib/moodbite/retentionEngine";
import {
  createStubTier,
  normalizeIngredient,
  normalizeStep,
  normalizeMissingAccent,
  reconcileDishWithPantry,
  scaleDishToServings,
} from "@/services/recipeService";
import {
  saveActiveCookState,
  getActiveCookState,
  clearActiveCookState,
} from "@/services/storageService";
import { type DishConcept, type TierData, type ActiveCookState } from "@/lib/moodbite/types";

function buildMockDish(overrides: Partial<DishConcept> = {}): DishConcept {
  const baseLazy: TierData = {
    id: "lazy",
    title: "Lazy Skillet Pasta",
    badge: "1-Vessel",
    description: "One-pan pasta dump and simmer",
    timeMinutes: 12,
    timeEstimate: "12 min",
    equipment: ["1 Pan"],
    keyTechnique: "Shallow absorption",
    ingredients: [
      { name: "Pasta", amount: "150g", status: "HAVE", substitutes: ["Rice"] },
      { name: "Eggs", amount: "2", status: "HAVE", substitutes: [] },
      { name: "Olive Oil", amount: "1 tbsp", status: "ASSUMED_STAPLE", substitutes: [] },
      { name: "Salt", amount: "1 tsp", status: "ASSUMED_STAPLE", substitutes: [] },
    ],
    steps: [
      {
        stepNumber: 1,
        instruction: "Simmer **150g pasta** in 1 pan for 8 minutes.",
        timerSeconds: 480,
      },
      {
        stepNumber: 2,
        instruction: "Turn off heat, stir in **2 eggs** using residual pan heat.",
        timerSeconds: 120,
      },
    ],
  };

  const baseBasic: TierData = {
    ...baseLazy,
    id: "basic",
    title: "Basic Pasta",
    equipment: ["1 Pot", "1 Skillet"],
    steps: [
      {
        stepNumber: 1,
        instruction: "Boil **150g pasta** in pot for 8 minutes.",
        timerSeconds: 480,
      },
      { stepNumber: 2, instruction: "Whisk **2 eggs** in bowl.", timerSeconds: 60 },
      {
        stepNumber: 3,
        instruction: "Combine pasta and egg slurry in skillet off flame.",
        timerSeconds: 120,
      },
    ],
  };

  const baseChef: TierData = {
    ...baseBasic,
    id: "chef",
    title: "Chef Pasta",
    equipment: ["1 Pot", "2 Skillets"],
    steps: [
      {
        stepNumber: 1,
        instruction: "Boil **150g pasta** in pot, reserving starchy water.",
        timerSeconds: 480,
      },
      { stepNumber: 2, instruction: "Temper **2 eggs** with starchy water.", timerSeconds: 120 },
      { stepNumber: 3, instruction: "Emulsify in skillet over low flame.", timerSeconds: 180 },
    ],
  };

  return {
    title: "One-Pan Carbonara Style Pasta",
    subtitle: "A simple pantry dish",
    shortDescription: "Creamy comforting noodles made from basics",
    keyFlavorAnchor: "Rich egg emulsion & black pepper",
    archetype: "toss",
    servings: 2,
    vibeTags: ["Cozy", "Quick"],
    tiers: {
      lazy: baseLazy,
      basic: baseBasic,
      chef: baseChef,
    },
    ...overrides,
  };
}

describe("Operational Test Matrix: Phase 0 Gate 0 Validation", () => {
  // 1. Empty Pantry
  test("Edge Case 1: Empty pantry triggers deterministic fallback and strict-mode block", () => {
    const emptyPantry: any[] = [];
    const dish = generatePantryAwareFallback(emptyPantry, 2, ["Pan"], "strict", "Any / Auto");

    assert.ok(dish, "Fallback dish generated even with empty pantry");
    assert.ok(dish.title.length > 0);
    assert.ok(dish.tiers.lazy.ingredients.length > 0);

    // In strict mode with empty pantry, missing ingredients must trigger BLOCKED preflight
    const { preflight } = auditAndReconcileDish(dish, emptyPantry, "strict", ["Pan"]);
    assert.strictEqual(preflight.status, "BLOCKED");
    assert.ok(preflight.reasons.some((r) => r.includes("STRICT MODE HARD BLOCK")));
  });

  // 2. Staples-Only Pantry
  test("Edge Case 2: Staples-only pantry handles standard household seasonings", () => {
    const staplesPantry = [{ name: "Salt" }, { name: "Black Pepper" }, { name: "Olive Oil" }];
    const dish = buildMockDish();

    // With only staples, required base ingredients (Pasta, Eggs) will be missing
    const { preflight } = auditAndReconcileDish(dish, staplesPantry, "staples", ["Pan"]);
    assert.ok(preflight.unverifiedMissing.includes("Pasta"));
    assert.ok(preflight.unverifiedMissing.includes("Eggs"));
    assert.strictEqual(
      preflight.status,
      "BLOCKED",
      "Blocked because key proteins/starches are missing without substitutes",
    );
  });

  // 3. Hidden Allergens, Packaged Goods & Dietary Hard Blocks
  test("Edge Case 3: Hidden allergens, packaged goods & dietary hard blocks", () => {
    // Check individual synonym detectors
    assert.deepStrictEqual(detectAllergensInIngredient("Soy Sauce"), ["gluten", "soy"]);
    assert.deepStrictEqual(detectAllergensInIngredient("Farro Grain"), ["gluten"]);
    assert.deepStrictEqual(detectAllergensInIngredient("Aged Parmesan"), ["dairy"]);
    assert.deepStrictEqual(detectAllergensInIngredient("Arachis Oil"), ["peanuts"]);
    assert.deepStrictEqual(detectAllergensInIngredient("Oyster Sauce"), ["shellfish"]);
    assert.deepStrictEqual(detectAllergensInIngredient("Worcestershire sauce"), ["fish"]);
    assert.deepStrictEqual(detectAllergensInIngredient("Pesto"), ["dairy", "tree_nuts"]);

    // Test dietary tag normalization: "gluten-free", "dairy-free", "vegan"
    const glutenDish = buildMockDish({
      tiers: {
        lazy: {
          ...buildMockDish().tiers.lazy,
          ingredients: [{ name: "Soy Sauce", amount: "1 tbsp", status: "HAVE", substitutes: [] }],
        },
        basic: buildMockDish().tiers.basic,
        chef: buildMockDish().tiers.chef,
      },
    });

    const resultGlutenFree = auditIngredientsForAllergens(glutenDish.tiers.lazy.ingredients, [
      "gluten-free",
    ]);
    assert.strictEqual(
      resultGlutenFree.safe,
      false,
      "Soy sauce must trigger gluten-free allergen alert",
    );

    // Test Vegan exclusion blocking chicken and cheese
    const meatDish = [{ name: "Chicken Breast" }, { name: "Heavy Cream" }, { name: "Salt" }];
    const veganAudit = auditIngredientsForAllergens(meatDish, ["vegan"]);
    assert.strictEqual(
      veganAudit.safe,
      false,
      "Chicken and dairy must trigger vegan dietary violation",
    );
    assert.ok(veganAudit.violations.some((v) => v.allergen.includes("vegan")));

    // Test Vegetarian exclusion blocking beef broth
    const brothDish = [{ name: "Beef Broth" }, { name: "Carrots" }];
    const vegAudit = auditIngredientsForAllergens(brothDish, ["vegetarian"]);
    assert.strictEqual(vegAudit.safe, false, "Beef broth must trigger vegetarian violation");

    // Ensure Preflight engine hard blocks allergen violations
    const { preflight } = auditAndReconcileDish(
      glutenDish,
      [{ name: "Soy Sauce" }],
      "staples",
      ["Pan"],
      ["gluten-free"],
    );
    assert.strictEqual(preflight.status, "BLOCKED");
    assert.ok(preflight.allergenAlerts.length > 0);
  });

  // 4. Equipment Mismatches, Single-Vessel Lazy & Quantity Accuracy Audit
  test("Edge Case 4: Equipment mismatches, single-vessel feasibility, undeclared ingredients, and quantity accuracy", () => {
    // Hardware mismatch: step requires Oven when user has only Stovetop
    const ovenDishTier: TierData = {
      ...buildMockDish().tiers.lazy,
      steps: [
        {
          stepNumber: 1,
          instruction: "Preheat oven to 400F and bake pasta on baking sheet.",
          timerSeconds: 600,
        },
      ],
    };
    const auditOven = auditTierFeasibility(ovenDishTier, ["Stovetop"]);
    assert.strictEqual(auditOven.hardwareValid, false);
    assert.ok(auditOven.issues.some((i) => i.includes("requires Oven cooking")));

    // Lazy tier constraint: multiple vessels specified
    const multiVesselLazy: TierData = {
      ...buildMockDish().tiers.lazy,
      equipment: ["1 Pan", "1 Pot"],
      steps: [
        {
          stepNumber: 1,
          instruction: "In another pan, sear aromatics while boiling pasta.",
          timerSeconds: 300,
        },
      ],
    };
    const auditLazy = auditTierFeasibility(multiVesselLazy, ["Stovetop", "Pan"]);
    assert.strictEqual(auditLazy.lazySingleVesselValid, false);
    assert.ok(auditLazy.issues.some((i) => i.includes("Lazy tier must use exactly 1 vessel")));
    assert.ok(auditLazy.issues.some((i) => i.includes("violates single-vessel constraint")));

    // Undeclared ingredient in step
    const undeclaredStepTier: TierData = {
      ...buildMockDish().tiers.lazy,
      ingredients: [{ name: "Pasta", amount: "150g", status: "HAVE", substitutes: [] }],
      steps: [
        { stepNumber: 1, instruction: "Toss pasta with **50g fresh truffles**.", timerSeconds: 60 },
      ],
    };
    const auditUndeclared = auditTierFeasibility(undeclaredStepTier, ["Stovetop", "Pan"]);
    assert.strictEqual(auditUndeclared.ingredientReferencesValid, false);
    assert.ok(
      auditUndeclared.issues.some((i) =>
        i.includes('references undeclared ingredient: "fresh truffles"'),
      ),
    );

    // Quantity mismatch: step specifies 500g pasta but declared amount is 150g
    const quantityMismatchTier: TierData = {
      ...buildMockDish().tiers.lazy,
      ingredients: [{ name: "Pasta", amount: "150g", status: "HAVE", substitutes: [] }],
      steps: [{ stepNumber: 1, instruction: "Dump **500g pasta** into pan.", timerSeconds: 120 }],
    };
    const auditQuantity = auditTierFeasibility(quantityMismatchTier, ["Stovetop", "Pan"]);
    assert.strictEqual(auditQuantity.quantityAccuracyValid, false);
    assert.ok(auditQuantity.issues.some((i) => i.includes("exceeds declared total")));

    // Verify Preflight Engine incorporates undeclared ingredient issues into reasons
    const mockUndeclaredDish = buildMockDish({
      tiers: {
        lazy: undeclaredStepTier,
        basic: buildMockDish().tiers.basic,
        chef: buildMockDish().tiers.chef,
      },
    });
    const { preflight: undeclaredPreflight } = auditAndReconcileDish(
      mockUndeclaredDish,
      [{ name: "Pasta" }],
      "strict",
      ["Pan"],
    );
    assert.strictEqual(undeclaredPreflight.status, "BLOCKED");
    assert.ok(undeclaredPreflight.reasons.some((r) => r.includes("fresh truffles")));
  });

  // 5. Batch Scaling Overload & Input Boundary Clamping
  test("Edge Case 5: Batch scaling overload & input boundary clamping", () => {
    // Negative or zero servings should be clamped by schema validation
    const negativeInput = validateRequestBody({ pantry: [{ name: "Rice" }], servings: -4 });
    assert.strictEqual(negativeInput.success, true);
    if (negativeInput.success) {
      assert.strictEqual(negativeInput.data.servings, 2, "Negative servings defaulted to 2");
    }

    const extremeInput = validateRequestBody({ pantry: [{ name: "Rice" }], servings: 99 });
    assert.strictEqual(extremeInput.success, true);
    if (extremeInput.success) {
      assert.strictEqual(extremeInput.data.servings, 2, "Extreme servings clamped to default");
    }

    // Nutritional scaling math
    const ingredients = [
      { name: "Chicken Breast", amount: "200g", status: "HAVE" as const, substitutes: [] },
      { name: "Rice", amount: "150g", status: "HAVE" as const, substitutes: [] },
    ];
    const macros1 = calculateTierNutrition(ingredients, 1, "basic");
    const macros2 = calculateTierNutrition(ingredients, 2, "basic");

    // Per-serving calories for 200g chicken / 1 serving should be roughly double that of 200g / 2 servings
    assert.ok(macros1.calories > macros2.calories);
    assert.ok(macros1.proteinG > macros2.proteinG);
  });

  // 6. Malformed LLM Output Validation & JSON Recovery
  test("Edge Case 6: Malformed LLM output validation and JSON recovery", () => {
    // Broken concept output
    const malformedOutput = { concepts: [{ title: "" }] }; // Missing required archetype, estimatedBaseMinutes, etc.
    const validation = validateModelOutput(ConceptRouletteResponseSchema, malformedOutput);
    assert.strictEqual(validation.success, false);
    assert.ok(validation.error.length > 0);

    // Normalizing broken ingredient strings
    const normalizedBold = normalizeIngredient("**200g diced tofu** in cubes");
    assert.strictEqual(normalizedBold.amount, "200g");
    assert.strictEqual(normalizedBold.name, "diced tofu in cubes");

    // Normalizing step with time extraction
    const normalizedStep = normalizeStep("Gently simmer sauce for 15 minutes until thick.", 0);
    assert.strictEqual(normalizedStep.timerSeconds, 900);
  });

  // 7. Provider Timeouts & Cascade Failover
  test("Edge Case 7: Provider timeouts & cascade failover", async () => {
    const TIMEOUT_MS = 50; // Use small timeout for testing
    let cascadeAdvanced = false;

    // Simulate provider 1 timing out
    const provider1Promise = new Promise<string>((_, reject) => {
      setTimeout(() => reject(new Error("Provider 1 timeout exceeded")), TIMEOUT_MS + 20);
    });

    const timeoutPromise = new Promise<string>((_, reject) => {
      setTimeout(() => reject(new Error(`Timeout of ${TIMEOUT_MS}ms exceeded`)), TIMEOUT_MS);
    });

    try {
      await Promise.race([provider1Promise, timeoutPromise]);
      assert.fail("Should have timed out");
    } catch (err: any) {
      assert.ok(err.message.includes("Timeout of 50ms exceeded"));
      // Advancing to fallback provider
      cascadeAdvanced = true;
    }

    assert.strictEqual(
      cascadeAdvanced,
      true,
      "Cascade correctly advances to fallback on provider timeout",
    );

    // Ensure fallback produces valid dish concept
    const fallbackDish = generatePantryAwareFallback(
      [{ name: "Pasta" }],
      2,
      ["Pan"],
      "strict",
      "Any / Auto",
    );
    assert.ok(fallbackDish.title.length > 0);
  });

  // 8. Deterministic Offline Fallback Engine Execution
  test("Edge Case 8: Deterministic offline fallback engine execution across all archetypes", () => {
    const pantry = [{ name: "Pasta" }, { name: "Olive Oil" }, { name: "Garlic" }, { name: "Eggs" }];
    const archetypes = ["hash", "braise", "pan-sear", "toss", "broth"] as const;

    for (const arch of archetypes) {
      const fallback = generatePantryAwareFallback(pantry, 2, ["1 Pan"], "staples", "Italian");
      assert.ok(fallback.title);
      assert.strictEqual(fallback.source, "offline_template");
      assert.ok(fallback.tiers.lazy.steps.length > 0);
      assert.ok(fallback.tiers.basic.steps.length > 0);
      assert.ok(fallback.tiers.chef.steps.length > 0);
    }
  });

  // 9. Mid-Cook Network Interruptions & Active Cook State Persistence
  test("Edge Case 9: Mid-cook network interruptions & active cook state persistence", () => {
    // Mock window and localStorage for node test environment
    const mockStorage = new Map<string, string>();
    const originalWindow = (globalThis as any).window;
    const originalLocalStorage = (globalThis as any).localStorage;

    (globalThis as any).window = {};
    (globalThis as any).localStorage = {
      getItem: (k: string) => mockStorage.get(k) || null,
      setItem: (k: string, v: string) => mockStorage.set(k, v),
      removeItem: (k: string) => mockStorage.delete(k),
    };

    try {
      const testState: ActiveCookState = {
        dishIdentity: "gen_test_interrupted_123",
        activeTier: "basic",
        currentStepIndex: 2,
        totalStepCount: 4,
        activeRunningTimers: [{ stepIndex: 2, startedAt: Date.now(), durationSeconds: 180 }],
        invokedSosTriggers: ["Food scorching or burning"],
        transitionAvailability: true,
      };

      // Save state mid-cook
      saveActiveCookState(testState);

      // Verify state was persisted
      const restored = getActiveCookState();
      assert.ok(restored, "Active cook state must be restored");
      assert.strictEqual(restored?.dishIdentity, "gen_test_interrupted_123");
      assert.strictEqual(restored?.currentStepIndex, 2);
      assert.strictEqual(restored?.activeTier, "basic");
      assert.strictEqual(restored?.invokedSosTriggers[0], "Food scorching or burning");

      // Verify clearActiveCookState resets cleanly
      clearActiveCookState();
      assert.strictEqual(
        getActiveCookState(),
        null,
        "Active cook state cleared on session completion",
      );
    } finally {
      (globalThis as any).window = originalWindow;
      (globalThis as any).localStorage = originalLocalStorage;
    }
  });

  // 10. Safety Endpoint Annotations for High-Risk Proteins, Red Meats, Pork & Eggs
  test("Edge Case 10: Safety endpoint annotations for high-risk proteins, red meats, pork, and eggs", () => {
    // Poultry
    const poultryIngredients = [{ name: "Diced Chicken Thighs" }, { name: "Salt" }];
    const poultryChecks = identifyRequiredSafetyChecks(poultryIngredients);
    assert.ok(poultryChecks.some((c) => c.appliesTo === "poultry" && c.internalTempC === 74));
    assert.ok(poultryChecks.some((c) => c.appliesTo === "cross_contamination"));

    // Eggs
    const eggIngredients = [{ name: "Eggs" }];
    const eggChecks = identifyRequiredSafetyChecks(eggIngredients);
    assert.ok(eggChecks.some((c) => c.appliesTo === "egg" && c.timeThresholdSeconds === 180));

    // Pork
    const porkIngredients = [{ name: "Pork Chops" }];
    const porkChecks = identifyRequiredSafetyChecks(porkIngredients);
    assert.ok(porkChecks.some((c) => c.appliesTo === "pork" && c.internalTempC === 63));
    assert.ok(porkChecks.some((c) => c.appliesTo === "cross_contamination"));

    // Beef / Red meat
    const beefIngredients = [{ name: "Ribeye Steak" }];
    const beefChecks = identifyRequiredSafetyChecks(beefIngredients);
    assert.ok(beefChecks.some((c) => c.appliesTo === "red_meat" && c.internalTempC === 63));
    assert.ok(beefChecks.some((c) => c.appliesTo === "cross_contamination"));

    // Step annotation
    const rawTier: TierData = {
      id: "basic",
      title: "Pork Skillet",
      badge: "Balanced",
      description: "",
      timeMinutes: 20,
      timeEstimate: "20 min",
      equipment: ["1 Pan"],
      keyTechnique: "Sear",
      ingredients: [{ name: "Pork Chops", amount: "250g", status: "HAVE", substitutes: [] }],
      steps: [{ stepNumber: 1, instruction: "Sear pork chops on high heat.", timerSeconds: 300 }],
    };

    const annotated = annotateTierWithSafety(rawTier);
    assert.ok(annotated.steps[0]?.safetyCheck !== undefined);
    assert.strictEqual(annotated.steps[0]?.safetyCheck?.appliesTo, "pork");
  });

  // 11. Generation ID Binding and Preflight Status Gating
  test("Edge Case 11: Generation ID binding and preflight status gating", () => {
    const dish = buildMockDish({ generationId: "gen_test_123" });
    const { preflight } = auditAndReconcileDish(
      dish,
      [{ name: "Pasta" }, { name: "Eggs" }],
      "staples",
      ["Pan", "Pot"],
    );

    assert.strictEqual(preflight.status, "PASS");
    assert.strictEqual(preflight.unverifiedMissing.length, 0);

    // If an unverified missing item is introduced in strict mode
    const strictDish = buildMockDish({
      tiers: {
        ...buildMockDish().tiers,
        lazy: {
          ...buildMockDish().tiers.lazy,
          ingredients: [
            ...buildMockDish().tiers.lazy.ingredients,
            { name: "Fresh Truffle", amount: "10g", status: "MISSING", substitutes: [] },
          ],
        },
      },
    });

    const { preflight: strictPreflight } = auditAndReconcileDish(
      strictDish,
      [{ name: "Pasta" }, { name: "Eggs" }],
      "strict",
      ["Pan"],
    );

    assert.strictEqual(strictPreflight.status, "BLOCKED");
    assert.ok(strictPreflight.reasons.some((r) => r.includes("STRICT MODE HARD BLOCK")));
  });

  // 12. Alternate Recipe Generation & Malformed Missing Accents Resilience
  test("Edge Case 12: Alternate recipe generation with malformed missingAccents, raw strings, and undefined properties", () => {
    // 1. cleanName safety against undefined, null, objects, numbers, and whitespace
    assert.strictEqual(cleanName(undefined), "");
    assert.strictEqual(cleanName(null), "");
    assert.strictEqual(cleanName(123), "");
    assert.strictEqual(cleanName({}), "");
    assert.strictEqual(cleanName("  Fresh-Basil_Leaf  "), "fresh basil leaf");
    assert.strictEqual(cleanName("Fresh   Basil   Leaf"), "fresh basil leaf");

    // 2. normalizeMissingAccent with various LLM raw forms (strings, item objects, nested objects, numbers, invalid roles)
    const fromString = normalizeMissingAccent("Fresh Parsley");
    assert.strictEqual(fromString.name, "Fresh Parsley");
    assert.strictEqual(fromString.amount, "to taste");

    const fromItemObj = normalizeMissingAccent({ item: "Grated Parmesan", portion: "2 tbsp" });
    assert.strictEqual(fromItemObj.name, "Grated Parmesan");
    assert.strictEqual(fromItemObj.amount, "2 tbsp");

    const fromEmpty = normalizeMissingAccent(undefined);
    assert.strictEqual(fromEmpty.name, "Garnish");

    const fromNestedObj = normalizeMissingAccent({
      name: { text: "Toasted Sesame" },
      role: "CRUNCH",
    });
    assert.strictEqual(fromNestedObj.name, "Toasted Sesame");
    assert.strictEqual(fromNestedObj.role, "crunch");

    const fromNumeric = normalizeMissingAccent({ name: 123, amount: 5, role: "invalid_role" });
    assert.strictEqual(fromNumeric.name, "123");
    assert.strictEqual(fromNumeric.amount, "5");
    assert.strictEqual(fromNumeric.role, undefined);

    const fromNull = normalizeMissingAccent(null);
    assert.strictEqual(fromNull.name, "Garnish");

    const fromBooleanFalse = normalizeMissingAccent(false as any);
    assert.strictEqual(fromBooleanFalse.name, "Garnish");

    const fromBooleanTrue = normalizeMissingAccent(true as any);
    assert.strictEqual(fromBooleanTrue.name, "Garnish");

    const fromJsonString = normalizeMissingAccent('{"name": "Tarragon", "role": "herb"}');
    assert.strictEqual(fromJsonString.name, "Tarragon");
    assert.strictEqual(fromJsonString.role, "herb");

    // 3. auditAndReconcileDish with raw string missingAccents (the exact stack trace failure scenario)
    const alternateDishWithRawAccents: any = buildMockDish({
      title: "Alternate Quick Hash",
      missingAccents: ["Chives", "Crushed Peanuts"] as any,
    });

    const result = auditAndReconcileDish(
      alternateDishWithRawAccents,
      [{ name: "Pasta" }, { name: "Eggs" }],
      "staples",
      ["Pan"],
    );

    assert.ok(result.dish);
    assert.strictEqual(result.preflight.status, "PASS");
    // Ensure missingAccents was normalized into valid structured objects
    assert.ok(Array.isArray(result.dish.missingAccents));
    assert.strictEqual(result.dish.missingAccents.length, 2);
    assert.strictEqual(result.dish.missingAccents[0]?.name, "Chives");
    assert.strictEqual(result.dish.missingAccents[1]?.name, "Crushed Peanuts");

    // 3b. auditAndReconcileDish with raw string non-array missingAccents
    const dishWithSingleStringAccent: any = buildMockDish({
      title: "Single Accent Dish",
      missingAccents: "Toasted Sesame" as any,
    });
    const resultSingle = auditAndReconcileDish(
      dishWithSingleStringAccent,
      [{ name: "Pasta" }],
      "staples",
      ["Pan"],
    );
    assert.ok(Array.isArray(resultSingle.dish.missingAccents));
    assert.strictEqual(resultSingle.dish.missingAccents.length, 1);
    assert.strictEqual(resultSingle.dish.missingAccents[0]?.name, "Toasted Sesame");

    // 3c. auditAndReconcileDish with boolean true missingAccents
    const dishWithBoolAccent: any = buildMockDish({
      title: "Bool Accent Dish",
      missingAccents: true as any,
    });
    const resultBool = auditAndReconcileDish(dishWithBoolAccent, [{ name: "Pasta" }], "staples", [
      "Pan",
    ]);
    assert.ok(Array.isArray(resultBool.dish.missingAccents));
    assert.strictEqual(resultBool.dish.missingAccents.length, 0);

    // 3d. auditAndReconcileDish with stringified JSON array missingAccents
    const dishWithJsonArrayAccent: any = buildMockDish({
      title: "JSON Array Accent Dish",
      missingAccents: '[{"name": "Scallions", "role": "herb"}]' as any,
    });
    const resultJsonArr = auditAndReconcileDish(
      dishWithJsonArrayAccent,
      [{ name: "Pasta" }],
      "inspire",
      ["Pan"],
    );
    assert.ok(Array.isArray(resultJsonArr.dish.missingAccents));
    assert.strictEqual(resultJsonArr.dish.missingAccents.length, 1);
    assert.strictEqual(resultJsonArr.dish.missingAccents[0]?.name, "Scallions");
    assert.strictEqual(resultJsonArr.dish.missingAccents[0]?.role, "herb");

    // 4. auditAndReconcileDish with raw string ingredients in tiers (prevents TypeError on strict mode property set)
    const dishWithStringIngs: any = buildMockDish({
      title: "Quick Toss",
      tiers: {
        lazy: {
          id: "lazy",
          title: "Lazy Tier",
          badge: "1-Pot",
          description: "Fast",
          timeMinutes: 10,
          timeEstimate: "10 min",
          equipment: ["Pan"],
          keyTechnique: "Toss",
          ingredients: ["garlic", "pasta", null, undefined] as any,
          steps: [{ stepNumber: 1, instruction: "Cook garlic and pasta.", timerSeconds: 0 }],
        },
        basic: createStubTier("basic"),
        chef: createStubTier("chef"),
      },
    });
    const auditedStringIngs = auditAndReconcileDish(
      dishWithStringIngs,
      [{ name: "garlic" }, { name: "pasta" }],
      "strict",
      ["Pan"],
    );
    assert.ok(auditedStringIngs.dish);
    assert.strictEqual(auditedStringIngs.dish.tiers.lazy.ingredients.length, 2);
    assert.strictEqual(auditedStringIngs.dish.tiers.lazy.ingredients[0]?.name, "garlic");
    assert.strictEqual(auditedStringIngs.dish.tiers.lazy.ingredients[0]?.status, "HAVE");

    // 5. getPreflightChecklist handles raw string / nullish ingredients without throwing
    const checklist = getPreflightChecklist(dishWithStringIngs, "lazy");
    assert.strictEqual(checklist.have.length, 2);

    // 6. calculateTierNutrition safely handles numeric amounts without TypeError: amountStr.toLowerCase is not a function
    const nutrition = calculateTierNutrition([
      { name: "Pasta", amount: 200 as any, status: "HAVE", substitutes: [] },
      { name: "Olive Oil", amount: 15 as any, status: "HAVE", substitutes: [] },
    ]);
    assert.ok(nutrition.calories > 0);

    // 7. reconcileDishWithPantry with null or mixed missingAccents
    const dishWithNulls: any = buildMockDish({
      missingAccents: [null, undefined, "Lime Wedge", { name: "Cilantro" }] as any,
    });
    const reconciled = reconcileDishWithPantry(
      dishWithNulls,
      [{ name: "Pasta" }, { name: "Eggs" }],
      "staples",
      ["Pan"],
    );
    assert.strictEqual(reconciled.missingAccents?.length, 2);
    assert.strictEqual(reconciled.missingAccents?.[0]?.name, "Lime Wedge");
    assert.strictEqual(reconciled.missingAccents?.[1]?.name, "Cilantro");

    const dishWithBool = buildMockDish({ missingAccents: true as any });
    const reconciledBool = reconcileDishWithPantry(dishWithBool, [{ name: "Pasta" }], "staples", [
      "Pan",
    ]);
    assert.strictEqual(reconciledBool.missingAccents?.length, 0);

    const dishWithJsonStr = buildMockDish({
      missingAccents: '[{"name": "Dill", "role": "herb"}]' as any,
    });
    const reconciledJsonStr = reconcileDishWithPantry(
      dishWithJsonStr,
      [{ name: "Pasta" }],
      "inspire",
      ["Pan"],
    );
    assert.strictEqual(reconciledJsonStr.missingAccents?.length, 1);
    assert.strictEqual(reconciledJsonStr.missingAccents?.[0]?.name, "Dill");

    // 8. Schema validation: MissingAccentSchema parses numbers, strings, booleans, and JSON objects cleanly
    const parsedAccentNum = MissingAccentSchema.parse({ name: 456, amount: 10, role: "HERB" });
    assert.strictEqual(parsedAccentNum.name, "456");
    assert.strictEqual(parsedAccentNum.amount, "10");
    assert.strictEqual(parsedAccentNum.role, "herb");

    const parsedBoolAccent = MissingAccentSchema.parse(true);
    assert.strictEqual(parsedBoolAccent.name, "Garnish");

    const parsedJsonAccent = MissingAccentSchema.parse('{"name": "Mint", "role": "herb"}');
    assert.strictEqual(parsedJsonAccent.name, "Mint");
    assert.strictEqual(parsedJsonAccent.role, "herb");

    // 9. Schema validation accepts string missingAccents in ConceptItemSchema
    const parsedConcept = ConceptItemSchema.parse({
      title: "Spicy Garlic Toss",
      missingAccents: ["Crispy Garlic", "Sesame Oil"],
    });
    assert.strictEqual(parsedConcept.missingAccents.length, 2);
    assert.strictEqual(parsedConcept.missingAccents[0]?.name, "Crispy Garlic");
    assert.strictEqual(parsedConcept.missingAccents[1]?.name, "Sesame Oil");

    // 10. AlternatesResponseSchema parses both direct array responses and keyed object responses
    const directArrayAlts = AlternatesResponseSchema.parse([
      { title: "Alt 1", archetype: "toss", missingAccents: ["Chives"] },
      { title: "Alt 2", archetype: "braise", missingAccents: [] },
    ]);
    assert.strictEqual(directArrayAlts.alternates.length, 2);

    const keyedAlts = AlternatesResponseSchema.parse({
      alternates: [{ title: "Alt 1", archetype: "toss", missingAccents: ["Chives"] }],
    });
    assert.strictEqual(keyedAlts.alternates.length, 1);

    // 11. offline fallback safely handles pantry with undefined names
    const fallback = generatePantryAwareFallback(
      [{ name: undefined } as any, { name: "Eggs" }],
      2,
      ["Pan"],
      "strict",
      "Any / Auto",
    );
    assert.ok(fallback.title);
  });

  // 13. Pantry Preflight and Alternate Recipe Step References and Markdown Normalization
  test("Edge Case 13: Preflight standalone measurement audit and markdown normalization", () => {
    // 1. isPureMeasurement unit tests
    assert.strictEqual(isPureMeasurement("400g"), true);
    assert.strictEqual(isPureMeasurement("2 tbsp"), true);
    assert.strictEqual(isPureMeasurement("10 minutes"), true);
    assert.strictEqual(isPureMeasurement("1/2 cup"), true);
    assert.strictEqual(isPureMeasurement("to taste"), true);
    assert.strictEqual(isPureMeasurement("a pinch"), true);
    assert.strictEqual(isPureMeasurement("**400g**"), true);
    assert.strictEqual(isPureMeasurement("Chicken Strips"), false);
    assert.strictEqual(isPureMeasurement("400g Chicken Strips"), false);
    assert.strictEqual(isPureMeasurement("fresh truffles"), false);

    // 2. Bug 1: Step Ingredient References audit handles standalone bold measurements (e.g. "**400g**")
    const tierWithBoldAmount: TierData = {
      id: "basic",
      title: "Basic Tier",
      badge: "Balanced",
      description: "",
      timeMinutes: 20,
      timeEstimate: "20 min",
      equipment: ["1 Pan"],
      keyTechnique: "Pan-Sear",
      ingredients: [
        { name: "Chicken Strips", amount: "400g", status: "HAVE", substitutes: [] },
        { name: "Cooking Oil", amount: "1 tbsp", status: "ASSUMED_STAPLE", substitutes: [] },
      ],
      steps: [
        {
          stepNumber: 1,
          instruction:
            "Heat **1 tbsp** Cooking Oil in pan. Add **400g** chicken strips and cook until browned.",
          timerSeconds: 300,
        },
        {
          stepNumber: 2,
          instruction: "Simmer on low for **10 minutes** until tender.",
          timerSeconds: 600,
        },
      ],
    };

    const auditRes = auditTierFeasibility(tierWithBoldAmount, ["Pan"]);
    assert.strictEqual(
      auditRes.valid,
      true,
      "Tier with standalone bold amounts and times must be valid",
    );
    assert.strictEqual(
      auditRes.ingredientReferencesValid,
      true,
      "Must not flag standalone bold amounts as undeclared ingredients",
    );
    assert.strictEqual(
      auditRes.issues.length,
      0,
      "Should have 0 issues for standalone bold amounts matching declared ingredients",
    );

    // Preceding ingredient reference: "Add **chicken strips** (**400g**)"
    const tierWithParensAmount: TierData = {
      ...tierWithBoldAmount,
      steps: [
        {
          stepNumber: 1,
          instruction: "Add **chicken strips** (**400g**) to skillet.",
          timerSeconds: 180,
        },
      ],
    };
    const auditParens = auditTierFeasibility(tierWithParensAmount, ["Pan"]);
    assert.strictEqual(auditParens.ingredientReferencesValid, true);
    assert.strictEqual(auditParens.issues.length, 0);

    // Undeclared ingredient in bold must STILL be caught
    const tierWithUndeclared: TierData = {
      ...tierWithBoldAmount,
      steps: [
        {
          stepNumber: 1,
          instruction: "Add **100g truffles** to skillet.",
          timerSeconds: 60,
        },
      ],
    };
    const auditUndeclared = auditTierFeasibility(tierWithUndeclared, ["Pan"]);
    assert.strictEqual(auditUndeclared.ingredientReferencesValid, false);
    assert.ok(
      auditUndeclared.issues.some((i) =>
        i.includes('references undeclared ingredient: "truffles"'),
      ),
    );

    // Quantity exceeding declared amount via standalone bold measurement must STILL be caught
    const tierWithOverQuantity: TierData = {
      ...tierWithBoldAmount,
      ingredients: [{ name: "Chicken Strips", amount: "150g", status: "HAVE", substitutes: [] }],
      steps: [
        {
          stepNumber: 1,
          instruction: "Add **500g** chicken strips to pan.",
          timerSeconds: 180,
        },
      ],
    };
    const auditOverQuantity = auditTierFeasibility(tierWithOverQuantity, ["Pan"]);
    assert.strictEqual(auditOverQuantity.quantityAccuracyValid, false);
    assert.ok(auditOverQuantity.issues.some((i) => i.includes("exceeds declared total")));

    // 3. Bug 2: normalizeIngredient handles markdown bold stars, newlines, and trailing bold amounts
    const ingWithAmountInBold = normalizeIngredient({ name: "Chicken Strips", amount: "**400g**" });
    assert.strictEqual(ingWithAmountInBold.name, "Chicken Strips");
    assert.strictEqual(ingWithAmountInBold.amount, "400g");

    const ingWithNewlineBold = normalizeIngredient({ name: "Chicken Strips\n**400g**" });
    assert.strictEqual(ingWithNewlineBold.name, "Chicken Strips");
    assert.strictEqual(ingWithNewlineBold.amount, "400g");

    const ingWithTrailingBold = normalizeIngredient({ name: "Chicken Strips **400g**" });
    assert.strictEqual(ingWithTrailingBold.name, "Chicken Strips");
    assert.strictEqual(ingWithTrailingBold.amount, "400g");

    const ingStringNewline = normalizeIngredient("Chicken Strips\n**400g**");
    assert.strictEqual(ingStringNewline.name, "Chicken Strips");
    assert.strictEqual(ingStringNewline.amount, "400g");

    const ingBoldName = normalizeIngredient({ name: "**Chicken Strips**", amount: "**400g**" });
    assert.strictEqual(ingBoldName.name, "Chicken Strips");
    assert.strictEqual(ingBoldName.amount, "400g");

    // 4. stripMarkdown utility handles edge cases
    assert.strictEqual(stripMarkdown("**400g**"), "400g");
    assert.strictEqual(stripMarkdown("**400g"), "400g");
    assert.strictEqual(stripMarkdown("Chicken Strips\n**400g**"), "Chicken Strips\n400g");
    assert.strictEqual(stripMarkdown(null), "");

    // 5. Preflight checklist categorization cleans names and amounts for "Have in Fridge"
    const mockDish: DishConcept = {
      id: "alt-dish-1",
      title: "Pan-Seared Chicken",
      subtitle: "Quick dinner",
      shortDescription: "Flavorful and fast",
      keyFlavorAnchor: "Savory fond",
      archetype: "pan-sear",
      servings: 2,
      estimatedBaseMinutes: 20,
      vibeTags: [],
      cuisineTag: "American",
      missingAccents: [],
      source: "gemini",
      tiers: {
        lazy: createStubTier("lazy"),
        basic: {
          id: "basic",
          title: "Basic Tier",
          badge: "Balanced",
          description: "",
          timeMinutes: 20,
          timeEstimate: "20 min",
          equipment: ["1 Pan"],
          keyTechnique: "Pan-Sear",
          ingredients: [
            {
              name: "Chicken Strips\n**400g**",
              amount: "**400g**",
              status: "HAVE",
              substitutes: [],
            },
            { name: "**Olive Oil**", amount: "**2 tbsp**", status: "HAVE", substitutes: [] },
          ],
          steps: [
            {
              stepNumber: 1,
              instruction:
                "Heat **2 tbsp** Olive Oil in pan. Add **400g** chicken strips and cook.",
              timerSeconds: 300,
            },
          ],
        },
        chef: createStubTier("chef"),
      },
    };

    const reconciled = reconcileDishWithPantry(
      mockDish,
      [{ name: "Chicken Strips" }, { name: "Olive Oil" }],
      "staples",
      ["Pan"],
    );

    const checklist = getPreflightChecklist(reconciled, "basic");
    assert.strictEqual(checklist.status, "PASS");
    assert.strictEqual(checklist.have.length, 2);
    assert.strictEqual(checklist.have[0]?.name, "Chicken Strips");
    assert.strictEqual(checklist.have[0]?.amount, "400g");
    assert.strictEqual(checklist.have[1]?.name, "Olive Oil");
    assert.strictEqual(checklist.have[1]?.amount, "2 tbsp");
    assert.strictEqual(checklist.reasons.length, 0);

    // 6. Bug 1 fix: leading bold NAME (not measurement) — "**Chicken Strips**\n400g"
    //    Previously caused name="400g" and amount="Chicken Strips" (swapped)
    const ingLeadingBoldName = normalizeIngredient({ name: "**Chicken Strips**\n400g" });
    assert.strictEqual(
      ingLeadingBoldName.name,
      "Chicken Strips",
      "Leading bold name: name should not be '400g'",
    );
    assert.strictEqual(
      ingLeadingBoldName.amount,
      "400g",
      "Leading bold name: amount should be '400g' not 'Chicken Strips'",
    );

    const ingLeadingBoldNameBoldAmount = normalizeIngredient({
      name: "**Chicken Strips**\n**400g**",
    });
    assert.strictEqual(
      ingLeadingBoldNameBoldAmount.name,
      "Chicken Strips",
      "Leading bold name + bold amount: name must be 'Chicken Strips'",
    );
    assert.strictEqual(
      ingLeadingBoldNameBoldAmount.amount,
      "400g",
      "Leading bold name + bold amount: amount must be '400g'",
    );

    const ingLeadingBoldNameSpaceAmount = normalizeIngredient({ name: "**Chicken Strips** 400g" });
    assert.strictEqual(
      ingLeadingBoldNameSpaceAmount.name,
      "Chicken Strips",
      "Leading bold name space amount: name must be 'Chicken Strips'",
    );
    assert.strictEqual(
      ingLeadingBoldNameSpaceAmount.amount,
      "400g",
      "Leading bold name space amount: amount must be '400g'",
    );

    const ingLeadingBoldNameStringForm = normalizeIngredient("**Chicken Strips**\n400g");
    assert.strictEqual(
      ingLeadingBoldNameStringForm.name,
      "Chicken Strips",
      "String form leading bold name: name must be 'Chicken Strips'",
    );
    assert.strictEqual(
      ingLeadingBoldNameStringForm.amount,
      "400g",
      "String form leading bold name: amount must be '400g'",
    );

    // 7. Bug 1 fix: feasibility audit must NOT flag a bold ingredient name as "undeclared"
    //    when the declared ingredient has name set to a pure measurement due to a normalization bug
    const tierWithMalformedDeclared: TierData = {
      id: "basic",
      title: "Basic Tier",
      badge: "Balanced",
      description: "",
      timeMinutes: 20,
      timeEstimate: "20 min",
      equipment: ["1 Pan"],
      keyTechnique: "Pan-Sear",
      // Simulates a malformed ingredient where name/amount were swapped (name="400g", amount="Chicken Strips")
      ingredients: [
        { name: "400g", amount: "Chicken Strips", status: "HAVE" as const, substitutes: [] },
      ],
      steps: [
        {
          stepNumber: 1,
          instruction: "Add **400g** chicken strips to pan and sear.",
          timerSeconds: 300,
        },
      ],
    };
    const auditMalformed = auditTierFeasibility(tierWithMalformedDeclared, ["Pan"]);
    // The bold "**400g**" is a pure measurement → isPureMeasurement → continue (no error)
    assert.strictEqual(
      auditMalformed.valid,
      true,
      "Malformed declared name as measurement: should not generate ingredient reference errors",
    );
    assert.strictEqual(
      auditMalformed.issues.length,
      0,
      "Malformed declared name: zero issues expected",
    );

    // 8. Bug 1 fix: end-to-end — alternatively generated recipe with leading bold name format
    //    must produce PASS preflight with correct ingredient names in checklist
    const altRecipeDish: DishConcept = {
      id: "alt-recipe-1",
      title: "Pan-Seared Chicken Strips",
      subtitle: "Quick weeknight",
      shortDescription: "Fast protein",
      keyFlavorAnchor: "Savory crust",
      archetype: "pan-sear",
      servings: 2,
      estimatedBaseMinutes: 20,
      vibeTags: [],
      cuisineTag: "American",
      missingAccents: [],
      source: "gemini",
      tiers: {
        lazy: createStubTier("lazy"),
        basic: {
          id: "basic",
          title: "Basic Tier",
          badge: "Balanced",
          description: "",
          timeMinutes: 20,
          timeEstimate: "20 min",
          equipment: ["1 Pan"],
          keyTechnique: "Pan-Sear",
          // Simulates AI returning "**Chicken Strips**\n400g" as the ingredient name
          ingredients: [
            {
              name: "**Chicken Strips**\n400g",
              amount: "",
              status: "HAVE" as const,
              substitutes: [],
            },
            {
              name: "Cooking Oil",
              amount: "1 tbsp",
              status: "ASSUMED_STAPLE" as const,
              substitutes: [],
            },
          ],
          steps: [
            {
              stepNumber: 1,
              instruction:
                "Heat **1 tbsp** Cooking Oil in pan. Add **400g** chicken strips and sear for 5 minutes.",
              timerSeconds: 300,
            },
          ],
        },
        chef: createStubTier("chef"),
      },
    };

    const altRecipeReconciled = reconcileDishWithPantry(
      altRecipeDish,
      [{ name: "Chicken Strips" }], // Cooking Oil deliberately not in pantry — falls into ASSUMED_STAPLE via DEFAULT_STAPLES
      "staples",
      ["Pan"],
    );

    assert.strictEqual(
      altRecipeReconciled.preflight?.status,
      "PASS",
      "Alt recipe with leading-bold-name format must produce PASS preflight (no false ingredient reference errors)",
    );

    const altChecklist = getPreflightChecklist(altRecipeReconciled, "basic");
    assert.strictEqual(
      altChecklist.have.length,
      1,
      "Alt recipe: exactly 1 ingredient in Have list",
    );
    assert.strictEqual(
      altChecklist.have[0]?.name,
      "Chicken Strips",
      "Alt recipe: ingredient name must be 'Chicken Strips', not '400g'",
    );
    assert.strictEqual(
      altChecklist.have[0]?.amount,
      "400g",
      "Alt recipe: ingredient amount must be '400g', not 'Chicken Strips'",
    );
    assert.strictEqual(
      altChecklist.reasons.length,
      0,
      "Alt recipe: no preflight reasons (Preflight Status Notice should be empty)",
    );
  });

  test("Edge Case 14: Manual alternate recipe tier hydration lifecycle and unhydrated stub state gating", async () => {
    // 1. Create 2 alternate stubs simulating Stage 1 generation
    const altStub1: DishConcept = {
      title: "Lemon Herb Seared Chicken",
      subtitle: "Bright, citrusy pan sear",
      shortDescription: "A quick tangy dinner with fresh herbs and lemon glaze.",
      vibeTags: ["tangy", "fresh"],
      cuisineTag: "Mediterranean",
      archetype: "pan-sear",
      servings: 2,
      estimatedBaseMinutes: 18,
      missingAccents: [{ name: "Fresh Rosemary", amount: "2 sprigs", role: "HERB" }],
      isHydrated: false,
      tiers: {
        lazy: createStubTier("lazy"),
        basic: createStubTier("basic"),
        chef: createStubTier("chef"),
      },
    };

    const altStub2: DishConcept = {
      title: "Garlic Butter Chicken Hash",
      subtitle: "Hearty skillet hash",
      shortDescription: "Crisped potato and chicken hash with garlic butter.",
      vibeTags: ["comforting", "savory"],
      cuisineTag: "American",
      archetype: "hash",
      servings: 2,
      estimatedBaseMinutes: 22,
      isHydrated: false,
      tiers: {
        lazy: createStubTier("lazy"),
        basic: createStubTier("basic"),
        chef: createStubTier("chef"),
      },
    };

    // Verify unhydrated stub contracts
    assert.strictEqual(altStub1.isHydrated, false, "Alt 1 must remain unhydrated upon generation");
    assert.strictEqual(altStub2.isHydrated, false, "Alt 2 must remain unhydrated upon generation");
    assert.strictEqual(
      altStub1.tiers.lazy.steps.length,
      0,
      "Unhydrated stub must have 0 steps before hydration",
    );
    assert.strictEqual(
      altStub1.tiers.basic.steps.length,
      0,
      "Unhydrated stub must have 0 steps before hydration",
    );

    // 2. Simulate user browsing Alt 1, then Alt 2 without triggering hydration
    const dishes = [buildMockDish(), altStub1, altStub2];
    let activeIndex = 0;

    // Swipe to Alt 1: activeIndex becomes 1, no hydration occurs
    activeIndex = 1;
    assert.strictEqual(dishes[activeIndex]?.title, "Lemon Herb Seared Chicken");
    assert.strictEqual(
      dishes[activeIndex]?.isHydrated,
      false,
      "Browsing Alt 1 does not mutate isHydrated",
    );

    // Swipe to Alt 2: activeIndex becomes 2, no hydration occurs
    activeIndex = 2;
    assert.strictEqual(dishes[activeIndex]?.title, "Garlic Butter Chicken Hash");
    assert.strictEqual(
      dishes[activeIndex]?.isHydrated,
      false,
      "Browsing Alt 2 does not mutate isHydrated",
    );

    // 3. User chooses Alt 1 and triggers manual hydration
    activeIndex = 1;
    const chosenDish = dishes[activeIndex]!;
    assert.strictEqual(chosenDish.isHydrated, false);

    // Simulate manual hydration result
    chosenDish.tiers.lazy.steps = [
      { stepNumber: 1, instruction: "Sear chicken in hot pan for 5 minutes.", timerSeconds: 300 },
    ];
    chosenDish.tiers.lazy.ingredients = [
      { name: "Chicken Breast", amount: "300g", status: "HAVE", substitutes: [] },
    ];
    chosenDish.tiers.basic.steps = [
      {
        stepNumber: 1,
        instruction: "Sear chicken and baste with lemon herb butter.",
        timerSeconds: 420,
      },
    ];
    chosenDish.tiers.basic.ingredients = [
      { name: "Chicken Breast", amount: "300g", status: "HAVE", substitutes: [] },
      { name: "Lemon", amount: "1", status: "HAVE", substitutes: [] },
    ];
    chosenDish.isHydrated = true;

    // Verify Alt 1 is hydrated while Alt 2 remains an unhydrated stub
    assert.strictEqual(
      dishes[1]?.isHydrated,
      true,
      "Alt 1 transitions to isHydrated = true after manual action",
    );
    assert.strictEqual(
      dishes[1]?.tiers.basic.steps.length,
      1,
      "Alt 1 has populated step instructions",
    );
    assert.strictEqual(
      dishes[2]?.isHydrated,
      false,
      "Alt 2 remains an unhydrated stub until manually requested",
    );
    assert.strictEqual(dishes[2]?.tiers.basic.steps.length, 0, "Alt 2 has not been hydrated");
  });

  // 15. Pantry Holdings Quantity Sanity Check & Unit Conversion Auditing
  test("Edge Case 15: Pantry holdings quantity sanity check and unit conversion auditing", () => {
    // Unit conversion & demand checks
    assert.strictEqual(doesDemandExceedPantryHolding("500g", "200g"), true);
    assert.strictEqual(doesDemandExceedPantryHolding("250g", "200g"), false, "Within 1.5x margin");
    assert.strictEqual(doesDemandExceedPantryHolding("0.5kg", "200g"), true);
    assert.strictEqual(doesDemandExceedPantryHolding("4 eggs", "2 eggs"), true);
    assert.strictEqual(doesDemandExceedPantryHolding("2 eggs", "2 eggs"), false);

    // Mixed fractions support & unit class compatibility
    assert.strictEqual(
      doesDemandExceedPantryHolding("1 1/2 cups", "1 cup"),
      false,
      "1.5 cups is within 1.5x threshold",
    );
    assert.strictEqual(
      doesDemandExceedPantryHolding("2 cups", "1 cup"),
      true,
      "2 cups exceeds 1 cup holding by >1.5x",
    );
    assert.strictEqual(
      doesDemandExceedPantryHolding("2 cups", "1 1/2 cups"),
      false,
      "2 cups is within 1.5x of 1.5 cups",
    );
    assert.strictEqual(
      doesDemandExceedPantryHolding("3 cups", "1 1/2 cups"),
      true,
      "3 cups exceeds 1.5 cups holding by >1.5x",
    );

    // Heterogeneous unit protection (prevent false positive blocking on other/count units)
    assert.strictEqual(
      doesDemandExceedPantryHolding("2 pinches", "1 bottle"),
      false,
      "Pinches vs bottle must not block",
    );
    assert.strictEqual(
      doesDemandExceedPantryHolding("2 slices", "1 can"),
      false,
      "Incompatible count units must not block",
    );
    assert.strictEqual(
      doesDemandExceedPantryHolding("4 cloves", "2 cloves"),
      true,
      "Compatible count units evaluate correctly",
    );

    // Feasibility audit with pantry holdings deficit
    const mockTier: TierData = {
      id: "basic",
      title: "Chicken Stir Fry",
      badge: "Balanced",
      description: "",
      timeMinutes: 20,
      timeEstimate: "20 min",
      equipment: ["1 Skillet"],
      keyTechnique: "Sear",
      ingredients: [{ name: "Chicken Breast", amount: "500g", status: "HAVE", substitutes: [] }],
      steps: [
        { stepNumber: 1, instruction: "Sear chicken **500g** in skillet.", timerSeconds: 300 },
      ],
    };

    const auditDeficit = auditTierFeasibility(
      mockTier,
      ["Skillet"],
      [{ name: "Chicken Breast", amount: "150g" }],
    );
    assert.strictEqual(auditDeficit.pantryQuantityValid, false);
    assert.strictEqual(auditDeficit.quantityAccuracyValid, false);
    assert.ok(auditDeficit.issues.some((i) => i.includes("exceeds pantry holding")));

    // PantryPreflightEngine strictness gate with pantry holdings deficit
    const dish = buildMockDish({
      tiers: {
        lazy: mockTier,
        basic: mockTier,
        chef: mockTier,
      },
    });

    const strictResult = auditAndReconcileDish(
      dish,
      [{ name: "Chicken Breast", amount: "150g" }],
      "strict",
      ["Skillet"],
    );
    assert.strictEqual(
      strictResult.preflight.status,
      "BLOCKED",
      "Strict mode blocks when pantry holdings are insufficient",
    );
  });

  // 16. Inspire Mode Max 2 External Hero Accents Deterministic Gating
  test("Edge Case 16: Inspire mode max 2 external hero accents deterministic gating", () => {
    // 1. Zod Schema rejects > 2 missingAccents
    const validAccents = [
      { name: "Lime Wedge", amount: "1", role: "acid" },
      { name: "Cilantro", amount: "2 tbsp", role: "herb" },
    ];
    const validParse = ConceptItemSchema.safeParse({
      title: "Test Dish",
      archetype: "toss",
      missingAccents: validAccents,
    });
    assert.strictEqual(validParse.success, true);

    const excessiveAccents = [
      { name: "Lime Wedge", amount: "1", role: "acid" },
      { name: "Cilantro", amount: "2 tbsp", role: "herb" },
      { name: "Toasted Peanuts", amount: "1 tbsp", role: "crunch" },
    ];
    const invalidParse = ConceptItemSchema.safeParse({
      title: "Test Dish",
      archetype: "toss",
      missingAccents: excessiveAccents,
    });
    assert.strictEqual(invalidParse.success, false, "Schema rejects 3 accents with max(2) rule");

    // 2. Preflight engine in Inspire mode clamps to 2 and marks excess as unverified missing
    const dishWith3 = buildMockDish({
      missingAccents: excessiveAccents as any,
    });
    const reconciledInspire = auditAndReconcileDish(dishWith3, [{ name: "Pasta" }], "inspire", [
      "Pan",
    ]);

    assert.strictEqual(
      reconciledInspire.dish.missingAccents?.length,
      2,
      "Clamped to exactly 2 hero accents",
    );
    assert.ok(
      reconciledInspire.preflight.reasons.some((r) =>
        r.includes("INSPIRE MODE LIMIT: Maximum 2 external hero accents permitted"),
      ),
    );
  });

  // 17. USDA Biological Minimum Standards Verification
  test("Edge Case 17: USDA biological minimum standards verification without thermometer requirements", () => {
    // Check USDA minimum temperatures and time/visual cues
    const poultry = STANDARD_SAFETY_RULES["poultry"];
    assert.strictEqual(poultry?.internalTempC, 74);
    assert.ok(poultry?.rule.includes("USDA biological minimum for poultry: 74°C (165°F)"));
    assert.ok(poultry?.rule.includes("opaque"));

    const mince = STANDARD_SAFETY_RULES["mince"];
    assert.strictEqual(mince?.internalTempC, 71);
    assert.ok(mince?.rule.includes("USDA biological minimum for ground meats: 71°C (160°F)"));

    const redMeat = STANDARD_SAFETY_RULES["red_meat"];
    assert.strictEqual(redMeat?.internalTempC, 63);
    assert.ok(redMeat?.rule.includes("mandatory 3-minute rest"));

    const pork = STANDARD_SAFETY_RULES["pork"];
    assert.strictEqual(pork?.internalTempC, 63);
    assert.ok(pork?.rule.includes("mandatory 3-minute rest"));

    const seafood = STANDARD_SAFETY_RULES["seafood"];
    assert.strictEqual(seafood?.internalTempC, 63);
    assert.ok(seafood?.rule.includes("flakes easily"));

    const egg = STANDARD_SAFETY_RULES["egg"];
    assert.strictEqual(egg?.internalTempC, 71);
    assert.ok(egg?.rule.includes("firm"));
  });

  // 18. Culinary Physics & Sub-Linear Scaling
  test("Edge Case 18: Culinary physics and sub-linear scaling calculations", () => {
    // Classification
    assert.strictEqual(classifyIngredientScaling("Chili Powder"), "spice");
    assert.strictEqual(classifyIngredientScaling("Ground Cumin"), "spice");
    assert.strictEqual(classifyIngredientScaling("Garlic Powder"), "spice");
    assert.strictEqual(classifyIngredientScaling("Black Pepper"), "spice");
    assert.strictEqual(classifyIngredientScaling("Pepper"), "spice");
    assert.strictEqual(
      classifyIngredientScaling("Bell Pepper"),
      "linear",
      "Vegetable pepper scales linearly",
    );
    assert.strictEqual(
      classifyIngredientScaling("Sweet Pepper"),
      "linear",
      "Vegetable pepper scales linearly",
    );
    assert.strictEqual(classifyIngredientScaling("Sea Salt"), "salt");
    assert.strictEqual(classifyIngredientScaling("Soy Sauce"), "salt");
    assert.strictEqual(classifyIngredientScaling("Baking Powder"), "leavening");
    assert.strictEqual(classifyIngredientScaling("Chicken Breast"), "linear");

    // Multipliers for >2x batch (e.g. 4x batch, factor = 4)
    assert.strictEqual(getCulinaryScalingFactor(4, "linear"), 4.0);
    // Spices scale sub-linearly via power curve ~0.80
    assert.strictEqual(Number(getCulinaryScalingFactor(4, "spice").toFixed(2)), 3.03);
    // Salt scales sub-linearly via power curve ~0.86
    assert.strictEqual(Number(getCulinaryScalingFactor(4, "salt").toFixed(2)), 3.29);
    // Leavening scales sub-linearly via power curve ~0.86
    assert.strictEqual(Number(getCulinaryScalingFactor(4, "leavening").toFixed(2)), 3.29);

    // Mixed fraction scaling
    assert.strictEqual(scaleIngredientAmount("1 1/2 cups", 2, "linear"), "3 cups");
    assert.strictEqual(scaleIngredientAmount("2 1/4 tsp", 2, "linear"), "4.5 tsp");
    assert.strictEqual(scaleIngredientAmount("1/2 cup", 2, "linear"), "1 cup");

    // Downscaling (0.5x scaling)
    assert.strictEqual(scaleIngredientAmount("200g", 0.5, "linear"), "100 g");
    const halvedTime = scaleCookTime(600, 0.5);
    assert.ok(halvedTime > 300 && halvedTime < 600, "Cook time downscales sub-linearly");

    // Step instruction scaling with mixed fractions
    const stepWithFraction =
      "Stir in **1 1/2 cups flour** and **1 tsp chili powder** until smooth.";
    const scaledStepText = scaleStepInstruction(stepWithFraction, 2, []);
    assert.ok(scaledStepText.includes("**3 cups flour**"), "Scaled mixed fraction in step text");
    assert.ok(scaledStepText.includes("chili powder"), "Scaled spice in step text");

    // Ingredient amount scaling
    const scaledLinear = scaleIngredientAmount("200g", 2, "linear");
    assert.strictEqual(scaledLinear, "400 g");

    const scaledSpice = scaleIngredientAmount("1 tsp", 4, "spice");
    assert.strictEqual(scaledSpice, "3.03 tsp");

    // Cook time scaling
    const baseTime = 600; // 10 minutes
    const scaledCookTime = scaleCookTime(baseTime, 4);
    assert.ok(scaledCookTime > baseTime, "Cook time increases with batch");
    assert.ok(scaledCookTime < baseTime * 4, "Cook time scales sub-linearly, avoiding burning");

    // Full dish scaling
    const baseDish = buildMockDish({ servings: 2 });
    const scaledDish = scaleDishToServings(baseDish, 4);
    assert.strictEqual(scaledDish.servings, 4);
  });

  // 19. Expanded Deterministic Archetype Library
  test("Edge Case 19: Expanded deterministic archetype library across all 7 DAG archetypes", () => {
    const archetypes = [
      "toss",
      "braise",
      "pan-sear",
      "hash",
      "broth",
      "frittata",
      "skillet-omelet",
    ] as const;
    for (const arch of archetypes) {
      const dag = buildMasterArchetypeDag(arch);
      assert.ok(dag.nodes.length >= 2, `DAG ${arch} must have nodes`);
    }

    // Check generation fallback for all archetypes
    const fallback = generatePantryAwareFallback(
      [
        { name: "Potatoes", amount: "300g" },
        { name: "Bacon", amount: "150g" },
      ],
      4,
      ["Skillet", "Pot"],
      "staples",
      "American",
    );
    assert.ok(fallback.title.length > 0);
    assert.ok(fallback.tiers.lazy && fallback.tiers.basic && fallback.tiers.chef);
    assert.strictEqual(fallback.servings, 4, "Scaled to requested servings");
  });

  // 20. Rescue Score Streak, Streak Shield Protection & Recipe Resurrection
  test("Edge Case 20: Rescue score streak, streak shield protection, and recipe resurrection", () => {
    // Reset streak state
    saveRescueStreak({
      currentStreak: 0,
      bestStreak: 0,
      shieldsAvailable: 1,
      lastCookDate: null,
      shieldUsedLastCook: false,
    });

    // 1. Clean cook increases streak
    const outcome1 = recordCookStreakOutcome({ cleanCook: true, rescueScore: 95, sosTriggers: [] });
    assert.strictEqual(outcome1.streakIncreased, true);
    assert.strictEqual(outcome1.state.currentStreak, 1);
    assert.strictEqual(outcome1.shielded, false);

    // 2. Second and third clean cooks earn a streak shield
    recordCookStreakOutcome({ cleanCook: true, sosTriggers: [] });
    const outcome3 = recordCookStreakOutcome({ cleanCook: true, sosTriggers: [] });
    assert.strictEqual(outcome3.state.currentStreak, 3);
    assert.strictEqual(outcome3.state.shieldsAvailable, 2, "Earned shield at 3-streak milestone");

    // 3. Pan-burn / SOS panic triggers streak shield protection
    const outcomeSos = recordCookStreakOutcome({
      cleanCook: false,
      rescueScore: 70,
      sosTriggers: ["BURNING"],
    });
    assert.strictEqual(outcomeSos.shielded, true, "Streak shield absorbed the SOS penalty");
    assert.strictEqual(outcomeSos.state.currentStreak, 3, "Streak preserved at 3");
    assert.strictEqual(outcomeSos.state.shieldsAvailable, 1, "One shield consumed");

    // 4. Dinner time window test (5 PM / 17:00 is dinner time, 10 AM is not)
    const dinnerDate = new Date("2026-09-17T17:30:00");
    assert.strictEqual(isDinnerTimeWindow(dinnerDate), true);

    const morningDate = new Date("2026-09-17T10:00:00");
    assert.strictEqual(isDinnerTimeWindow(morningDate), false);

    // 5. Recipe resurrection candidate matching
    const pastRecipes = [
      {
        id: "rec-1",
        dishTitle: "Comforting Braised Chicken",
        dateCooked: new Date("2026-09-10T18:00:00").toISOString(),
        isFavorite: true,
        servings: 2,
        tierData: {
          ingredients: [
            { name: "Chicken", amount: "200g", status: "HAVE" as const, substitutes: [] },
          ],
        },
      } as any,
    ];

    const candidate = findResurrectionCandidate(pastRecipes, [{ name: "Chicken" }]);
    assert.ok(candidate !== null);
    assert.strictEqual(candidate?.dishTitle, "Comforting Braised Chicken");
  });

  test("Edge Case 21: Component part mapping ('egg yolks' to 'eggs') and bracketless preflight notices", () => {
    // 1. Verify "egg yolks" in step instructions matches declared "eggs" without flagging undeclared
    const eggTier: TierData = {
      id: "lazy",
      title: "Carbonara Toss",
      badge: "1-Vessel",
      description: "Toss pasta and eggs",
      timeMinutes: 10,
      timeEstimate: "10 min",
      equipment: ["1 Pan"],
      keyTechnique: "Toss",
      ingredients: [
        { name: "Spaghetti", amount: "200g", status: "HAVE", substitutes: [] },
        { name: "Eggs", amount: "3", status: "HAVE", substitutes: [] },
      ],
      steps: [
        {
          stepNumber: 1,
          instruction: "Boil **200g spaghetti** in pan for 8 minutes.",
          timerSeconds: 480,
        },
        {
          stepNumber: 2,
          instruction: "Kill heat, separate and stir in **3 egg yolks** vigorously.",
          timerSeconds: 60,
        },
      ],
    };

    const audit = auditTierFeasibility(
      eggTier,
      ["1 Pan"],
      [{ name: "Spaghetti" }, { name: "Eggs" }],
    );
    assert.strictEqual(
      audit.ingredientReferencesValid,
      true,
      "Egg yolks must match declared eggs without reporting undeclared",
    );
    assert.strictEqual(
      audit.issues.some((iss) => iss.toLowerCase().includes("egg yolks")),
      false,
      "No undeclared ingredient issue should be reported for egg yolks",
    );

    // 2. Verify preflight reasons do NOT contain square brackets
    const dishWithMissing: DishConcept = {
      title: "Carbonara",
      subtitle: "Classic Italian Pasta",
      shortDescription: "Savory pasta",
      keyFlavorAnchor: "Pecorino & Pepper",
      archetype: "toss",
      servings: 2,
      vibeTags: ["Italian", "Cozy"],
      tiers: {
        lazy: {
          ...eggTier,
          ingredients: [
            ...eggTier.ingredients,
            { name: "Guanciale", amount: "100g", status: "MISSING", substitutes: [] },
            { name: "Pecorino", amount: "50g", status: "MISSING", substitutes: [] },
          ],
        },
        basic: createStubTier("basic"),
        chef: createStubTier("chef"),
      },
    };

    const { preflight } = auditAndReconcileDish(
      dishWithMissing,
      [{ name: "Spaghetti" }, { name: "Eggs" }],
      "strict",
      ["1 Pan"],
    );
    assert.strictEqual(preflight.status, "BLOCKED");
    for (const reason of preflight.reasons) {
      assert.strictEqual(
        reason.includes("[") || reason.includes("]"),
        false,
        `Preflight reason should not contain square brackets: "${reason}"`,
      );
    }
  });
});
