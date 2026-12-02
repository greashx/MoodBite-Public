import test, { describe } from "node:test";
import assert from "node:assert";

import {
  toCanonicalTier,
  fromCanonicalTier,
  initCookState,
  updateCookState,
  calculateTierTransition,
  applyTransitionPlan,
  identifyPreservedElements,
} from "@/lib/moodbite/adaptiveEngine";

import {
  getPreflightChecklist,
  getSubstituteSuggestions,
  resolveSubstituteInDish,
  dropNonCriticalAccentInDish,
  auditAndReconcileDish,
} from "@/lib/moodbite/pantryPreflightEngine";

import {
  recordCookingStart,
  recordCookingComplete,
  recordTierTransitionEvent,
  recordSymptomEvent,
  recordPreflightCheckEvent,
  getTransitionsMetrics,
  getRecoveryMetrics,
  getPreflightMetrics,
  getTelemetryMetrics,
  clearTelemetry,
} from "@/lib/moodbite/telemetry";

import {
  type DishConcept,
  type TierData,
  type CookState,
  type SymptomEvent,
} from "@/lib/moodbite/types";

function buildTestDish(overrides: Partial<DishConcept> = {}): DishConcept {
  const lazyTier: TierData = {
    id: "lazy",
    title: "Lazy Skillet Chicken",
    badge: "1-Vessel",
    description: "One-skillet toss",
    timeMinutes: 12,
    timeEstimate: "12 min",
    equipment: ["1 Skillet"],
    keyTechnique: "Sear and dump",
    ingredients: [
      { name: "Chicken Breast", amount: "200g", status: "HAVE", substitutes: ["Tofu", "Pork"] },
      { name: "Pasta", amount: "150g", status: "HAVE", substitutes: ["Rice"] },
      { name: "Olive Oil", amount: "1 tbsp", status: "ASSUMED_STAPLE", substitutes: [] },
      { name: "Salt", amount: "1 tsp", status: "ASSUMED_STAPLE", substitutes: [] },
    ],
    steps: [
      {
        stepNumber: 1,
        instruction: "Sear **Chicken Breast** in skillet for 6 minutes.",
        timerSeconds: 360,
      },
      {
        stepNumber: 2,
        instruction: "Add pasta and 1 cup water, simmer to finish.",
        timerSeconds: 360,
      },
    ],
  };

  const basicTier: TierData = {
    id: "basic",
    title: "Basic Pan-Seared Chicken",
    badge: "Balanced 2-Pan",
    description: "Standard skillet cooking",
    timeMinutes: 20,
    timeEstimate: "20 min",
    equipment: ["1 Skillet", "1 Pot"],
    keyTechnique: "Pan-sear & sauce",
    ingredients: [
      { name: "Chicken Breast", amount: "200g", status: "HAVE", substitutes: ["Tofu"] },
      { name: "Pasta", amount: "150g", status: "HAVE", substitutes: [] },
      { name: "Lemon Juice", amount: "1 tbsp", status: "HAVE", substitutes: ["Vinegar"] },
      { name: "Olive Oil", amount: "1 tbsp", status: "ASSUMED_STAPLE", substitutes: [] },
      { name: "Salt", amount: "1 tsp", status: "ASSUMED_STAPLE", substitutes: [] },
    ],
    steps: [
      { stepNumber: 1, instruction: "Boil **Pasta** in pot for 8 minutes.", timerSeconds: 480 },
      {
        stepNumber: 2,
        instruction: "Sear **Chicken Breast** in skillet until golden.",
        timerSeconds: 360,
      },
      {
        stepNumber: 3,
        instruction: "Deglaze pan with **Lemon Juice** and combine with pasta.",
        timerSeconds: 120,
      },
    ],
  };

  const chefTier: TierData = {
    id: "chef",
    title: "Chef Glazed Chicken Fond Reduction",
    badge: "Artisanal Multitask",
    description: "Multi-pan reduction and fond emulsification",
    timeMinutes: 35,
    timeEstimate: "35 min",
    equipment: ["1 Skillet", "1 Pot", "1 Saucepan", "Prep Bowls"],
    keyTechnique: "Slow fond reduction & glaze",
    ingredients: [
      ...basicTier.ingredients,
      { name: "Fresh Parsley", amount: "2 tbsp", status: "OPTIONAL_ACCENT", substitutes: [] },
    ],
    steps: [
      {
        stepNumber: 1,
        instruction: "Boil **Pasta** in pot, reserving starchy cooking water.",
        timerSeconds: 480,
      },
      {
        stepNumber: 2,
        instruction: "Sear **Chicken Breast** in skillet with fond development.",
        timerSeconds: 420,
      },
      {
        stepNumber: 3,
        instruction: "Slowly reduce wine and aromatics over 15 minutes to form a glaze.",
        timerSeconds: 900,
      },
      {
        stepNumber: 4,
        instruction: "Emulsify butter into reduction off flame and mount pasta.",
        timerSeconds: 180,
      },
    ],
  };

  return {
    id: "test-dish-carbonara-101",
    generationId: "gen_test_adaptive_456",
    title: "Pan-Seared Citrus Chicken with Pasta",
    subtitle: "Bright pan fond and tender chicken",
    shortDescription: "A balanced savory meal",
    keyFlavorAnchor: "Bright lemon acid & savory chicken fond",
    archetype: "toss",
    servings: 2,
    vibeTags: ["Savory", "Bright"],
    tiers: {
      lazy: lazyTier,
      basic: basicTier,
      chef: chefTier,
    },
    ...overrides,
  };
}

describe("P1 Feature 1: Adaptive Mid-Cook Tier Transitions (Execution-State Engine)", () => {
  test("Canonical tier normalization", () => {
    assert.strictEqual(toCanonicalTier("lazy"), "LAZY");
    assert.strictEqual(toCanonicalTier("BASIC"), "BASIC");
    assert.strictEqual(toCanonicalTier("chef"), "CHEF");
    assert.strictEqual(fromCanonicalTier("LAZY"), "lazy");
    assert.strictEqual(fromCanonicalTier("CHEF"), "chef");
    assert.strictEqual(fromCanonicalTier("BASIC"), "basic");
  });

  test("CookState initializes with complete execution graph metadata", () => {
    const dish = buildTestDish();
    const cookState = initCookState(dish, "CHEF");

    assert.strictEqual(cookState.dishId, "test-dish-carbonara-101");
    assert.strictEqual(cookState.generationId, "gen_test_adaptive_456");
    assert.strictEqual(cookState.tier, "CHEF");
    assert.strictEqual(cookState.completedSteps.length, 0);
    assert.ok(cookState.activeIngredients.includes("Chicken Breast"));
    assert.ok(cookState.vesselState.length >= 2);
    assert.ok(cookState.timers.length > 0);
  });

  test("Trigger Scenario 1: Hardware constraints convert parallel tasks to sequential single-vessel steps", () => {
    const dish = buildTestDish();
    const state: CookState = {
      dishId: dish.id!,
      generationId: dish.generationId!,
      tier: "CHEF",
      completedSteps: [dish.tiers.chef.steps[0]!.instruction],
      activeIngredients: ["Chicken Breast", "Pasta"],
      vesselState: ["1 Skillet", "1 Pot"],
      timers: [],
    };

    const plan = calculateTierTransition(state, "LAZY", "EQUIPMENT", dish);

    assert.strictEqual(plan.newTier, "LAZY");
    assert.strictEqual(plan.reason, "EQUIPMENT");
    assert.ok(plan.vesselsSavedCount && plan.vesselsSavedCount >= 1);
    assert.ok(plan.stoveActionAdvice && plan.stoveActionAdvice.includes("single active pan"));

    // Verify converted sequential steps
    assert.ok(plan.modifiedSteps.length >= 2);
    assert.strictEqual(plan.modifiedSteps[0]?.action, "REPLACE");
    assert.ok(
      plan.modifiedSteps[0]?.modifiedStep.instruction.includes("Sequential Single-Pan Sear"),
    );
    assert.ok(
      plan.modifiedSteps[1]?.modifiedStep.instruction.includes("Single-Vessel Fond Emulsion"),
    );

    // Verify preserved elements: core flavor and protein
    assert.ok(plan.preservedElements.some((e) => e.includes("lemon") || e.includes("fond")));
    assert.ok(plan.preservedElements.some((e) => e.toLowerCase().includes("chicken")));
  });

  test("Trigger Scenario 2: Time drift downgrades complex reduction to rapid pan sauce with time saved", () => {
    const dish = buildTestDish();
    const state: CookState = {
      dishId: dish.id!,
      generationId: dish.generationId!,
      tier: "CHEF",
      completedSteps: [
        dish.tiers.chef.steps[0]!.instruction,
        dish.tiers.chef.steps[1]!.instruction,
      ],
      activeIngredients: ["Chicken Breast", "Pasta", "Lemon Juice"],
      vesselState: ["1 Skillet", "1 Pot", "1 Saucepan"],
      timers: [],
    };

    const plan = calculateTierTransition(state, "BASIC", "TIME", dish);

    assert.strictEqual(plan.newTier, "BASIC");
    assert.strictEqual(plan.reason, "TIME");
    assert.ok(plan.estimatedTimeSavedMinutes && plan.estimatedTimeSavedMinutes >= 8);

    // Modified reduction step into rapid pan sauce
    const sauceStep = plan.modifiedSteps.find((s) =>
      s.modifiedStep.instruction.includes("Rapid Pan Sauce Shortcut"),
    );
    assert.ok(sauceStep, "Must inject rapid pan sauce shortcut delta");
    assert.strictEqual(sauceStep?.action, "REPLACE");
    assert.ok(sauceStep?.timeSavedSeconds && sauceStep.timeSavedSeconds >= 300);

    // Preserved flavor anchor
    assert.ok(plan.preservedElements.includes(dish.keyFlavorAnchor!));
  });

  test("Trigger Scenario 3: Physical failure (BURNING) applies localized scorched fond delta", () => {
    const dish = buildTestDish();
    const state: CookState = {
      dishId: dish.id!,
      generationId: dish.generationId!,
      tier: "BASIC",
      completedSteps: [dish.tiers.basic.steps[0]!.instruction],
      activeIngredients: ["Chicken Breast", "Pasta"],
      vesselState: ["1 Skillet"],
      timers: [],
      detectedProblem: "BURNING",
    };

    const plan = calculateTierTransition(state, "LAZY", "RECOVERY", dish);

    assert.strictEqual(plan.reason, "RECOVERY");
    assert.ok(plan.stoveActionAdvice?.includes("KILL HEAT IMMEDIATELY"));
    const burnRescue = plan.modifiedSteps.find((s) =>
      s.modifiedStep.instruction.includes("Scorched Pan Rescue Delta"),
    );
    assert.ok(burnRescue);
    assert.ok(burnRescue?.modifiedStep.instruction.includes("DO NOT scrape charred black carbon"));
  });

  test("Trigger Scenario 3: Physical failure (BROKEN_SAUCE) applies off-heat emulsion delta", () => {
    const dish = buildTestDish();
    const state: CookState = {
      dishId: dish.id!,
      generationId: dish.generationId!,
      tier: "BASIC",
      completedSteps: [dish.tiers.basic.steps[0]!.instruction],
      activeIngredients: ["Chicken Breast", "Pasta"],
      vesselState: ["1 Skillet"],
      timers: [],
      detectedProblem: "BROKEN_SAUCE",
    };

    const plan = calculateTierTransition(state, "BASIC", "RECOVERY", dish);
    const emulsionRescue = plan.modifiedSteps.find((s) =>
      s.modifiedStep.instruction.includes("Broken Sauce Emulsion Delta"),
    );
    assert.ok(emulsionRescue);
    assert.ok(emulsionRescue?.modifiedStep.instruction.includes("ice-cold water or cream"));
  });

  test("applyTransitionPlan seamlessly updates steps while preserving completed step prefix", () => {
    const dish = buildTestDish();
    const currentTier = dish.tiers.chef;
    const plan = calculateTierTransition(
      {
        dishId: dish.id!,
        generationId: dish.generationId!,
        tier: "CHEF",
        completedSteps: [currentTier.steps[0]!.instruction],
        activeIngredients: ["Chicken Breast"],
        vesselState: ["1 Skillet"],
        timers: [],
      },
      "LAZY",
      "EQUIPMENT",
      dish,
    );

    const { updatedTier, nextStepIndex } = applyTransitionPlan(currentTier, plan, 1);

    assert.strictEqual(updatedTier.id, "lazy");
    assert.strictEqual(nextStepIndex, 1);
    // Completed prefix preserved
    assert.strictEqual(updatedTier.steps[0]?.instruction, currentTier.steps[0]?.instruction);
    // Renumbered sequentially
    updatedTier.steps.forEach((step, idx) => {
      assert.strictEqual(step.stepNumber, idx + 1);
    });
  });

  test("applyTransitionPlan preserves subsequent steps during localized recovery deltas", () => {
    const dish = buildTestDish();
    // 5-step recipe: Boil Pasta, Sear Chicken, Sauté Veggies, Deglaze Sauce, Garnish & Plate
    const fiveStepTier: TierData = {
      ...dish.tiers.basic,
      steps: [
        { stepNumber: 1, instruction: "Boil Pasta in pot.", timerSeconds: 480 },
        { stepNumber: 2, instruction: "Sear Chicken in skillet.", timerSeconds: 360 },
        {
          stepNumber: 3,
          instruction: "Sauté aromatics and make emulsion sauce.",
          timerSeconds: 180,
        },
        { stepNumber: 4, instruction: "Combine pasta and chicken with sauce.", timerSeconds: 120 },
        { stepNumber: 5, instruction: "Garnish with parsley and plate.", timerSeconds: 60 },
      ],
    };

    // Test BROKEN_SAUCE recovery on step 3 (currentStepIndex = 2)
    const saucePlan = calculateTierTransition(
      {
        dishId: dish.id!,
        generationId: dish.generationId!,
        tier: "BASIC",
        completedSteps: [fiveStepTier.steps[0]!.instruction, fiveStepTier.steps[1]!.instruction],
        activeIngredients: ["Chicken Breast", "Pasta"],
        vesselState: ["1 Skillet"],
        timers: [],
        detectedProblem: "BROKEN_SAUCE",
      },
      "BASIC",
      "RECOVERY",
      dish,
    );

    const resSauce = applyTransitionPlan(fiveStepTier, saucePlan, 2);
    // Must have 5 steps: step 1, 2 preserved, step 3 replaced with broken sauce delta, step 4, 5 preserved!
    assert.strictEqual(
      resSauce.updatedTier.steps.length,
      5,
      "Subsequent steps must not be truncated!",
    );
    assert.strictEqual(resSauce.updatedTier.steps[0]?.instruction, "Boil Pasta in pot.");
    assert.strictEqual(resSauce.updatedTier.steps[1]?.instruction, "Sear Chicken in skillet.");
    assert.ok(resSauce.updatedTier.steps[2]?.instruction.includes("Broken Sauce Emulsion Delta"));
    assert.strictEqual(
      resSauce.updatedTier.steps[3]?.instruction,
      "Combine pasta and chicken with sauce.",
    );
    assert.strictEqual(
      resSauce.updatedTier.steps[4]?.instruction,
      "Garnish with parsley and plate.",
    );

    // Test BURNING recovery on step 3 (currentStepIndex = 2)
    const burnPlan = calculateTierTransition(
      {
        dishId: dish.id!,
        generationId: dish.generationId!,
        tier: "BASIC",
        completedSteps: [fiveStepTier.steps[0]!.instruction, fiveStepTier.steps[1]!.instruction],
        activeIngredients: ["Chicken Breast", "Pasta"],
        vesselState: ["1 Skillet"],
        timers: [],
        detectedProblem: "BURNING",
      },
      "BASIC",
      "RECOVERY",
      dish,
    );

    const resBurn = applyTransitionPlan(fiveStepTier, burnPlan, 2);
    // Must have 6 steps: step 1, 2 preserved, step 3 replaced with scorched pan delta, gentle low-heat finish inserted, step 4, 5 preserved!
    assert.strictEqual(
      resBurn.updatedTier.steps.length,
      6,
      "Subsequent steps must be preserved after burning recovery!",
    );
    assert.strictEqual(resBurn.updatedTier.steps[0]?.instruction, "Boil Pasta in pot.");
    assert.strictEqual(resBurn.updatedTier.steps[1]?.instruction, "Sear Chicken in skillet.");
    assert.ok(resBurn.updatedTier.steps[2]?.instruction.includes("Scorched Pan Rescue Delta"));
    assert.ok(resBurn.updatedTier.steps[3]?.instruction.includes("Gentle Low-Heat Finish"));
    assert.strictEqual(
      resBurn.updatedTier.steps[4]?.instruction,
      "Combine pasta and chicken with sauce.",
    );
    assert.strictEqual(
      resBurn.updatedTier.steps[5]?.instruction,
      "Garnish with parsley and plate.",
    );

    // Test TOO_SALTY recovery on step 3 (currentStepIndex = 2)
    const saltPlan = calculateTierTransition(
      {
        dishId: dish.id!,
        generationId: dish.generationId!,
        tier: "BASIC",
        completedSteps: [fiveStepTier.steps[0]!.instruction, fiveStepTier.steps[1]!.instruction],
        activeIngredients: ["Chicken Breast", "Pasta"],
        vesselState: ["1 Skillet"],
        timers: [],
        detectedProblem: "TOO_SALTY",
      },
      "BASIC",
      "RECOVERY",
      dish,
    );

    const resSalt = applyTransitionPlan(fiveStepTier, saltPlan, 2);
    // Must have 6 steps: step 1, 2, 3 kept, salinity rebalance inserted after step 3, step 4, 5 preserved!
    assert.strictEqual(
      resSalt.updatedTier.steps.length,
      6,
      "Subsequent steps must be preserved after salt rebalance!",
    );
    assert.strictEqual(resSalt.updatedTier.steps[0]?.instruction, "Boil Pasta in pot.");
    assert.strictEqual(resSalt.updatedTier.steps[1]?.instruction, "Sear Chicken in skillet.");
    assert.strictEqual(
      resSalt.updatedTier.steps[2]?.instruction,
      "Sauté aromatics and make emulsion sauce.",
    );
    assert.ok(resSalt.updatedTier.steps[3]?.instruction.includes("Salinity Rebalance Delta"));
    assert.strictEqual(
      resSalt.updatedTier.steps[4]?.instruction,
      "Combine pasta and chicken with sauce.",
    );
    assert.strictEqual(
      resSalt.updatedTier.steps[5]?.instruction,
      "Garnish with parsley and plate.",
    );
  });

  test("applyTransitionPlan handles boundary conditions smoothly (step 0, last step, empty steps)", () => {
    const dish = buildTestDish();
    const fourStepTier = dish.tiers.chef; // 4 steps

    // 1. Boundary: First step (currentStepIndex = 0)
    const startPlan = calculateTierTransition(
      initCookState(dish, "CHEF", undefined, "BURNING"),
      "BASIC",
      "RECOVERY",
      dish,
    );
    const startRes = applyTransitionPlan(fourStepTier, startPlan, 0);
    assert.strictEqual(startRes.nextStepIndex, 0);
    assert.ok(startRes.updatedTier.steps.length >= 4);
    assert.ok(startRes.updatedTier.steps[0]?.instruction.includes("Scorched Pan Rescue Delta"));

    // 2. Boundary: Last step (currentStepIndex = 3)
    const lastPlan = calculateTierTransition(
      {
        dishId: dish.id!,
        generationId: dish.generationId!,
        tier: "CHEF",
        completedSteps: fourStepTier.steps.slice(0, 3).map((s) => s.instruction),
        activeIngredients: ["Chicken Breast"],
        vesselState: ["1 Skillet"],
        timers: [],
        detectedProblem: "BROKEN_SAUCE",
      },
      "CHEF",
      "RECOVERY",
      dish,
    );
    const lastRes = applyTransitionPlan(fourStepTier, lastPlan, 3);
    assert.strictEqual(lastRes.nextStepIndex, 3);
    assert.strictEqual(lastRes.updatedTier.steps.length, 4);
    assert.ok(lastRes.updatedTier.steps[3]?.instruction.includes("Broken Sauce Emulsion Delta"));

    // 3. Boundary: Empty steps tier
    const emptyTier: TierData = { ...fourStepTier, steps: [] };
    const emptyRes = applyTransitionPlan(emptyTier, startPlan, 0);
    assert.strictEqual(emptyRes.nextStepIndex, 0);
    assert.ok(emptyRes.updatedTier.steps.length > 0);
  });
});

describe("P1 Feature 3: Auditable Pantry Preflight UX (Visible Validation Gate)", () => {
  test("Preflight categorizes ingredients into Have, Staples Assumed, Missing Required, and Optional Accents", () => {
    const dish = buildTestDish();
    const checklist = getPreflightChecklist(dish, "chef");

    assert.ok(checklist.have.some((i) => i.name === "Chicken Breast" || i.name === "Pasta"));
    assert.ok(checklist.assumedStaples.some((i) => i.name === "Olive Oil" || i.name === "Salt"));
    assert.ok(checklist.optionalAccents.some((i) => i.name === "Fresh Parsley"));
  });

  test("Substitute resolution swaps ingredient across all tiers and step instructions", () => {
    const dish = buildTestDish();
    const updated = resolveSubstituteInDish(dish, "Chicken Breast", "Extra Firm Tofu");

    // Check ingredients in basic tier
    const basicIngs = updated.tiers.basic.ingredients.map((i) => i.name);
    assert.ok(basicIngs.includes("Extra Firm Tofu"));
    assert.ok(!basicIngs.includes("Chicken Breast"));

    // Check steps instruction updated
    const basicStep = updated.tiers.basic.steps[1]?.instruction || "";
    assert.ok(basicStep.includes("Extra Firm Tofu"));
    assert.ok(!basicStep.includes("Chicken Breast"));
  });

  test("resolveSubstituteInDish only replaces exact matching ingredient, not substrings", () => {
    const dish = buildTestDish();
    // Add Eggplant and Olive Oil
    dish.tiers.basic.ingredients.push({
      name: "Eggplant",
      amount: "1 medium",
      status: "HAVE",
      substitutes: [],
    });
    dish.tiers.basic.ingredients.push({
      name: "Egg",
      amount: "2 large",
      status: "MISSING",
      substitutes: ["Tofu"],
    });

    const updated = resolveSubstituteInDish(dish, "Egg", "Silken Tofu");
    const basicIngNames = updated.tiers.basic.ingredients.map((i) => i.name);

    // "Egg" must be replaced with "Silken Tofu", but "Eggplant" MUST remain "Eggplant"
    assert.ok(basicIngNames.includes("Silken Tofu"));
    assert.ok(!basicIngNames.includes("Egg"));
    assert.ok(
      basicIngNames.includes("Eggplant"),
      "Eggplant must NOT be mutated when substituting Egg!",
    );
  });

  test("Drop non-critical removes optional accent from dish without breaking core tiers", () => {
    const dish = buildTestDish();
    const updated = dropNonCriticalAccentInDish(dish, "Fresh Parsley");

    const chefIngs = updated.tiers.chef.ingredients.map((i) => i.name);
    assert.ok(!chefIngs.includes("Fresh Parsley"));
  });

  test("dropNonCriticalAccentInDish only drops exact matching accent, preserving other ingredients", () => {
    const dish = buildTestDish();
    dish.tiers.basic.ingredients.push({
      name: "Rice",
      amount: "150g",
      status: "HAVE",
      substitutes: [],
    });
    dish.tiers.basic.ingredients.push({
      name: "Ice",
      amount: "4 cubes",
      status: "OPTIONAL_ACCENT",
      substitutes: [],
    });

    const updated = dropNonCriticalAccentInDish(dish, "Ice");
    const ingNames = updated.tiers.basic.ingredients.map((i) => i.name);

    assert.ok(!ingNames.includes("Ice"));
    assert.ok(ingNames.includes("Rice"), "Rice must NOT be dropped when dropping Ice!");
  });

  test("dropNonCriticalAccentInDish handles string missingAccents and drops the correct accent without error", () => {
    const dish = buildTestDish({
      missingAccents: ["Fresh Parsley", "Chives"] as any,
    });
    dish.tiers.basic.ingredients.push({
      name: "Fresh Parsley",
      amount: "to taste",
      status: "OPTIONAL_ACCENT",
      substitutes: [],
    });

    const updated = dropNonCriticalAccentInDish(dish, "Fresh Parsley");
    assert.strictEqual(updated.missingAccents?.length, 1);
    const remaining = updated.missingAccents?.[0];
    const remName = typeof remaining === "string" ? remaining : remaining?.name;
    assert.strictEqual(remName, "Chives");
  });

  test("identifyPreservedElements safely handles ingredients missing name, numbers, and nullish values", () => {
    const dish = buildTestDish({
      tiers: {
        basic: {
          id: "basic",
          title: "Basic",
          badge: "Vessel",
          description: "",
          timeMinutes: 20,
          timeEstimate: "20 min",
          equipment: ["Pan"],
          keyTechnique: "Sear",
          ingredients: [{ amount: "2" }, null, undefined, "Chicken Breast"] as any,
          steps: [],
        },
      } as any,
    });

    const elements = identifyPreservedElements(dish, { activeIngredients: [] } as any);
    assert.ok(elements.length >= 2);
    assert.strictEqual(elements[1], "Chicken Breast");
  });

  test("resolveSubstituteInDish and dropNonCriticalAccentInDish update preflight status from REPAIRABLE to PASS when all missing items are resolved", () => {
    const dish = buildTestDish({
      preflight: {
        status: "REPAIRABLE",
        reasons: ["Missing 1 ingredient with substitute available: Lemon Juice"],
        ingredientTaxonomy: {
          "Lemon Juice": "MISSING",
        },
        unverifiedMissing: ["Lemon Juice"],
        allergenAlerts: [],
        safetyChecks: [],
        tierFeasibility: {
          lazy: { valid: true, issues: [] },
          basic: { valid: true, issues: [] },
          chef: { valid: true, issues: [] },
        },
      },
    });

    const updated = resolveSubstituteInDish(dish, "Lemon Juice", "Vinegar");
    assert.strictEqual(updated.preflight?.status, "PASS");
    assert.strictEqual(updated.preflight?.unverifiedMissing.length, 0);
  });

  test("Substitute suggestions provide in-pantry detection and culinary rationale", () => {
    const pantry = [{ name: "Apple Cider Vinegar" }, { name: "Olive Oil" }];
    const suggestions = getSubstituteSuggestions("Lemon Juice", pantry);

    assert.ok(suggestions.length > 0);
    const vinegarSub = suggestions.find((s) => s.name.toLowerCase().includes("vinegar"));
    assert.ok(vinegarSub);
    assert.ok(
      vinegarSub?.isInPantry,
      "Apple cider vinegar in pantry should be detected as in-pantry substitute",
    );
    assert.ok(vinegarSub?.rationale.includes("acidity"), "Must include culinary rationale");
  });
});

describe("P1 Instrumentation & Telemetry Requirements", () => {
  test("P1.1 Transitions: trigger rate, completion rate, SOS escalation ratio, and time saved", () => {
    clearTelemetry();

    // Session 1: Started, had transition, completed, saved 600s (10 min)
    const s1 = recordCookingStart({
      id: "s1",
      dishId: "d1",
      initialTier: "CHEF",
      finalTier: "BASIC",
    });
    recordTierTransitionEvent(
      {
        dishId: "d1",
        fromTier: "CHEF",
        toTier: "BASIC",
        reason: "TIME",
        timeSavedSeconds: 600,
        escalatedFromSos: false,
      },
      "s1",
    );
    recordCookingComplete("s1", "BASIC", 600);

    // Session 2: Started, no transition, completed
    recordCookingStart({
      id: "s2",
      dishId: "d2",
      initialTier: "LAZY",
      finalTier: "LAZY",
    });
    recordCookingComplete("s2", "LAZY", 0);

    // SOS events: 1 static, 1 escalated to transition
    recordSymptomEvent(
      {
        dishId: "d1",
        tier: "CHEF",
        symptom: "BURNING",
        context: {},
        actionTaken: "Static remedy read",
        outcome: "SAVED",
        escalatedToTransition: false,
      },
      "toss",
    );

    recordSymptomEvent(
      {
        dishId: "d1",
        tier: "CHEF",
        symptom: "BROKEN_SAUCE",
        context: {},
        actionTaken: "Escalated to live transition",
        outcome: "SAVED",
        escalatedToTransition: true,
      },
      "toss",
    );

    const metrics = getTransitionsMetrics();

    assert.strictEqual(metrics.totalCookingSessions, 2);
    assert.strictEqual(metrics.totalTransitions, 1);
    assert.strictEqual(metrics.triggerRate, 0.5); // 1 transition / 2 sessions
    assert.strictEqual(metrics.transitionCompletionRate, 1); // 1 completed / 1 transition
    assert.strictEqual(metrics.sosEscalationRatio, 0.5); // 1 escalated / 2 SOS events
    assert.strictEqual(metrics.totalTimeSavedMinutes, 10); // 600s / 60 = 10m
  });

  test("P1.2 Recovery: outcome distribution, resolution helpfulness ratings, and high-frequency failure points", () => {
    clearTelemetry();

    recordSymptomEvent(
      {
        dishId: "d1",
        tier: "BASIC",
        symptom: "BURNING",
        context: {},
        actionTaken: "Cleaned pan",
        outcome: "SAVED",
        userRating: 5,
      },
      "pan-sear",
    );

    recordSymptomEvent(
      {
        dishId: "d2",
        tier: "BASIC",
        symptom: "BURNING",
        context: {},
        actionTaken: "Cleaned pan",
        outcome: "PARTIALLY_SAVED",
        userRating: 4,
      },
      "pan-sear",
    );

    recordSymptomEvent(
      {
        dishId: "d3",
        tier: "CHEF",
        symptom: "BROKEN_SAUCE",
        context: {},
        actionTaken: "Whisked cream",
        outcome: "ABANDONED",
        userRating: 1,
      },
      "toss",
    );

    const recovery = getRecoveryMetrics();

    assert.strictEqual(recovery.totalSymptomEvents, 3);
    assert.strictEqual(recovery.outcomeDistribution.SAVED, 1);
    assert.strictEqual(recovery.outcomeDistribution.PARTIALLY_SAVED, 1);
    assert.strictEqual(recovery.outcomeDistribution.ABANDONED, 1);

    // Helpfulness ratings
    assert.strictEqual(recovery.helpfulnessRatings.totalRated, 3);
    assert.strictEqual(
      recovery.helpfulnessRatings.averageRating,
      Number(((5 + 4 + 1) / 3).toFixed(2)),
    );
    assert.strictEqual(recovery.helpfulnessRatings.distribution[5], 1);
    assert.strictEqual(recovery.helpfulnessRatings.distribution[4], 1);
    assert.strictEqual(recovery.helpfulnessRatings.distribution[1], 1);

    // Failure points by archetype
    assert.strictEqual(recovery.highFrequencyFailurePointsByArchetype["pan-sear"]?.["BURNING"], 2);
    assert.strictEqual(recovery.highFrequencyFailurePointsByArchetype["toss"]?.["BROKEN_SAUCE"], 1);
  });

  test("P1.3 Preflight: first-pass approval rate, strict-mode block frequency, substitution override rate, drop-off rate", () => {
    clearTelemetry();

    // Check 1: First pass approval (PASS, no overrides, no drop-off)
    recordPreflightCheckEvent({
      dishId: "d1",
      strictness: "staples",
      initialStatus: "PASS",
      hadMissingRequired: false,
      missingRequiredCount: 0,
      actionsApplied: [],
      passedFirstPass: true,
      blockedByStrictMode: false,
      hadSubstitutionOverride: false,
      droppedOffDueToMissing: false,
      timestamp: Date.now(),
    });

    // Check 2: Strict-mode block, user dropped off due to missing
    recordPreflightCheckEvent({
      dishId: "d2",
      strictness: "strict",
      initialStatus: "BLOCKED",
      hadMissingRequired: true,
      missingRequiredCount: 2,
      actionsApplied: ["REGENERATE"],
      passedFirstPass: false,
      blockedByStrictMode: true,
      hadSubstitutionOverride: false,
      droppedOffDueToMissing: true,
      timestamp: Date.now(),
    });

    // Check 3: Repairable with substitution override applied
    recordPreflightCheckEvent({
      dishId: "d3",
      strictness: "staples",
      initialStatus: "REPAIRABLE",
      hadMissingRequired: true,
      missingRequiredCount: 1,
      actionsApplied: ["SUBSTITUTE"],
      passedFirstPass: false,
      blockedByStrictMode: false,
      hadSubstitutionOverride: true,
      droppedOffDueToMissing: false,
      timestamp: Date.now(),
    });

    // Check 4: Another pass
    recordPreflightCheckEvent({
      dishId: "d4",
      strictness: "staples",
      initialStatus: "PASS",
      hadMissingRequired: false,
      missingRequiredCount: 0,
      actionsApplied: [],
      passedFirstPass: true,
      blockedByStrictMode: false,
      hadSubstitutionOverride: false,
      droppedOffDueToMissing: false,
      timestamp: Date.now(),
    });

    const preflight = getPreflightMetrics();

    assert.strictEqual(preflight.totalPreflights, 4);
    assert.strictEqual(preflight.firstPassApprovalRate, 0.5); // 2 passed / 4 total = 0.5
    assert.strictEqual(preflight.strictModeBlockFrequency, 0.25); // 1 blocked / 4 total = 0.25
    assert.strictEqual(preflight.substitutionOverrideRate, 0.25); // 1 override / 4 total = 0.25
    assert.strictEqual(preflight.dropOffDueToMissingRate, 0.25); // 1 dropped off / 4 total = 0.25
  });
});
