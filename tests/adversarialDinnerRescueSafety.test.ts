/**
 * MoodBite Dinner Rescue Wedge — Adversarial Empirical Safety & Depletion Stress Suite
 *
 * Target Verification Vectors:
 * 1. Post-cook depletion (reconcileRescueDepletion): "all" deducted, "still_have"/"unsure" strictly preserved
 * 2. Case-insensitivity, whitespace tolerance, and item deduplication in depletion
 * 3. Food safety gate lifecycle: Scenario B USDA 74°C reheat gate, poultry -> plant protein gate removal, pork 63°C gate attachment
 * 4. Single-step recipe safety annotations: primary biological gates never overwritten by secondary cleaning checks
 */

import test, { describe } from "node:test";
import assert from "node:assert";

import {
  generateDinnerRescue,
  applyRescueSubstitution,
  reconcileRescueDepletion,
  REHEAT_SAFETY_GATE,
  REHEAT_SAFETY_CHECK,
  type DinnerRescueRequest,
} from "@/lib/moodbite/dinnerRescueEngine";
import {
  annotateTierWithSafety,
  identifyRequiredSafetyChecks,
  STANDARD_SAFETY_GATES,
  STANDARD_SAFETY_RULES,
} from "@/lib/moodbite/foodSafety";
import { isIngredientMatch } from "@/lib/moodbite/multiDayPlanner";
import { cleanName } from "@/lib/moodbite/pantryPreflightEngine";
import type { DishConcept, PantryItem, TierData, CookingStep } from "@/lib/moodbite/types";

// =============================================================================
// VECTOR 1: Post-cook Depletion (reconcileRescueDepletion)
// =============================================================================
describe("Vector 1: Post-cook Depletion (reconcileRescueDepletion)", () => {
  const samplePantry: PantryItem[] = [
    { name: "Chicken Breast", amount: "500g" },
    { name: "Broccoli", amount: "2 heads" },
    { name: "Cooked Rice", amount: "3 cups" },
    { name: "Eggs", amount: "12 count" },
    { name: "Olive Oil", amount: "750ml" },
    { name: "Salt", amount: "1 shaker" },
  ];

  test("V1-1: Items marked 'all' are completely removed from inventory", () => {
    const result = reconcileRescueDepletion(samplePantry, {
      "Chicken Breast": "all",
      Broccoli: "all",
    });
    assert.strictEqual(result.length, 4);
    assert.strictEqual(
      result.some((i) => cleanName(i.name) === "chicken breast"),
      false,
    );
    assert.strictEqual(
      result.some((i) => cleanName(i.name) === "broccoli"),
      false,
    );
  });

  test("V1-2: Items marked 'still_have' are strictly preserved with amount and attributes intact", () => {
    const result = reconcileRescueDepletion(samplePantry, {
      "Cooked Rice": "still_have",
      "Olive Oil": "still_have",
    });
    const rice = result.find((i) => cleanName(i.name) === "cooked rice");
    const oil = result.find((i) => cleanName(i.name) === "olive oil");
    assert.ok(rice, "Cooked Rice must be preserved");
    assert.strictEqual(rice.amount, "3 cups");
    assert.ok(oil, "Olive Oil must be preserved");
    assert.strictEqual(oil.amount, "750ml");
    assert.strictEqual(result.length, samplePantry.length);
  });

  test("V1-3: Items marked 'unsure' are strictly preserved without leaking or deletion", () => {
    const result = reconcileRescueDepletion(samplePantry, {
      Eggs: "unsure",
      Salt: "unsure",
    });
    const eggs = result.find((i) => cleanName(i.name) === "eggs");
    const salt = result.find((i) => cleanName(i.name) === "salt");
    assert.ok(eggs, "Eggs must be preserved");
    assert.strictEqual(eggs.amount, "12 count");
    assert.ok(salt, "Salt must be preserved");
    assert.strictEqual(salt.amount, "1 shaker");
    assert.strictEqual(result.length, samplePantry.length);
  });

  test("V1-4: Mixed depletion handles 'all', 'still_have', and 'unsure' simultaneously without crosstalk", () => {
    const result = reconcileRescueDepletion(samplePantry, {
      "Chicken Breast": "all",
      Broccoli: "still_have",
      "Cooked Rice": "unsure",
      Eggs: "all",
      "Olive Oil": "still_have",
      Salt: "unsure",
    });
    assert.strictEqual(result.length, 4);
    // Depleted items
    assert.strictEqual(
      result.some((i) => cleanName(i.name) === "chicken breast"),
      false,
    );
    assert.strictEqual(
      result.some((i) => cleanName(i.name) === "eggs"),
      false,
    );
    // Preserved items
    assert.ok(result.some((i) => cleanName(i.name) === "broccoli"));
    assert.ok(result.some((i) => cleanName(i.name) === "cooked rice"));
    assert.ok(result.some((i) => cleanName(i.name) === "olive oil"));
    assert.ok(result.some((i) => cleanName(i.name) === "salt"));
  });

  test("V1-5: Depletion of non-existent items does not mutate or drop any existing pantry items", () => {
    const result = reconcileRescueDepletion(samplePantry, {
      "Wagyu Beef": "all",
      "Truffle Oil": "all",
      Caviar: "still_have",
    });
    assert.strictEqual(result.length, samplePantry.length);
    for (const original of samplePantry) {
      assert.ok(result.some((i) => i.name === original.name && i.amount === original.amount));
    }
  });

  test("V1-6: Empty pantry or empty depletion map returns safe arrays", () => {
    assert.deepStrictEqual(reconcileRescueDepletion([], { Chicken: "all" }), []);
    const resNoDepletions = reconcileRescueDepletion(samplePantry, {});
    assert.strictEqual(resNoDepletions.length, samplePantry.length);
  });

  test("V1-7: Composite item protection ensures distinct items are not accidentally deleted", () => {
    const pantryWithComposites: PantryItem[] = [
      { name: "Butter", amount: "200g" },
      { name: "Peanut Butter", amount: "1 jar" },
      { name: "Potato", amount: "5 pcs" },
      { name: "Sweet Potato", amount: "3 pcs" },
      { name: "Soy Sauce", amount: "1 bottle" },
      { name: "Soybeans", amount: "400g" },
    ];

    // Depleting base "Butter" must not deplete "Peanut Butter"
    const r1 = reconcileRescueDepletion(pantryWithComposites, { Butter: "all" });
    assert.ok(
      r1.some((i) => i.name === "Peanut Butter"),
      "Peanut Butter must not be deleted",
    );
    assert.strictEqual(
      r1.some((i) => i.name === "Butter"),
      false,
    );

    // Depleting "Peanut Butter" must not deplete "Butter"
    const r2 = reconcileRescueDepletion(pantryWithComposites, { "Peanut Butter": "all" });
    assert.ok(
      r2.some((i) => i.name === "Butter"),
      "Butter must not be deleted",
    );
    assert.strictEqual(
      r2.some((i) => i.name === "Peanut Butter"),
      false,
    );

    // Depleting "Soy Sauce" must not deplete "Soybeans"
    const r3 = reconcileRescueDepletion(pantryWithComposites, { "Soy Sauce": "all" });
    assert.ok(
      r3.some((i) => i.name === "Soybeans"),
      "Soybeans must not be deleted",
    );
    assert.strictEqual(
      r3.some((i) => i.name === "Soy Sauce"),
      false,
    );
  });
});

// =============================================================================
// VECTOR 2: Case-Insensitivity & Item Deduplication in Depletion
// =============================================================================
describe("Vector 2: Case-Insensitivity & Item Deduplication in Depletion", () => {
  test("V2-1: Case variations ('CHICKEN', 'chicken', 'ChIcKeN') all successfully match and deplete", () => {
    const pantry: PantryItem[] = [{ name: "Chicken Breast" }, { name: "Broccoli Florets" }];
    const r1 = reconcileRescueDepletion(pantry, { "CHICKEN BREAST": "all" });
    assert.strictEqual(r1.length, 1);
    assert.strictEqual(r1[0]!.name, "Broccoli Florets");

    const r2 = reconcileRescueDepletion(pantry, { "cHiCkEn BrEaSt": "all" });
    assert.strictEqual(r2.length, 1);
    assert.strictEqual(r2[0]!.name, "Broccoli Florets");
  });

  test("V2-2: Whitespace and newline variations in depletion keys match correctly", () => {
    const pantry: PantryItem[] = [{ name: "Chicken Breast" }, { name: "Broccoli" }];
    const r = reconcileRescueDepletion(pantry, {
      "   Chicken    Breast   ": "all",
      "\tBroccoli\n": "still_have",
    });
    assert.strictEqual(r.length, 1);
    assert.strictEqual(r[0]!.name, "Broccoli");
  });

  test("V2-3: Deduplication in active pantry: 'all' removes ALL duplicate copies", () => {
    const pantryWithDuplicates: PantryItem[] = [
      { name: "Chicken Breast", amount: "300g" },
      { name: "chicken breast", amount: "200g" },
      { name: "CHICKEN BREAST", amount: "500g" },
      { name: "Broccoli", amount: "1 head" },
    ];
    const result = reconcileRescueDepletion(pantryWithDuplicates, {
      "chicken breast": "all",
    });
    assert.strictEqual(result.length, 1);
    assert.strictEqual(result[0]!.name, "Broccoli");
  });

  test("V2-4: Deduplication in active pantry: 'still_have' preserves all instances without leaking or dropping", () => {
    const pantryWithDuplicates: PantryItem[] = [
      { name: "Eggs", amount: "6 count" },
      { name: "eggs", amount: "12 count" },
      { name: "Tofu", amount: "1 block" },
    ];
    const result = reconcileRescueDepletion(pantryWithDuplicates, {
      Eggs: "still_have",
    });
    assert.strictEqual(result.length, 3);
    const eggCount = result.filter((i) => cleanName(i.name) === "eggs").length;
    assert.strictEqual(eggCount, 2);
  });

  test("V2-5: Plural and singular variation handling in depletion matching", () => {
    const pantry: PantryItem[] = [
      { name: "Carrots", amount: "1 bag" },
      { name: "Egg", amount: "1 pc" },
      { name: "Tomato", amount: "2 pcs" },
    ];
    const result = reconcileRescueDepletion(pantry, {
      Carrot: "all", // Singular matches plural
      Eggs: "all", // Plural matches singular
      Tomatoes: "still_have",
    });
    assert.strictEqual(result.length, 1);
    assert.strictEqual(result[0]!.name, "Tomato");
  });
});

// =============================================================================
// VECTOR 3: Food Safety Gate Lifecycle
// =============================================================================
describe("Vector 3: Food Safety Gate Lifecycle", () => {
  test("V3-1a: Scenario B with Roast Chicken retains 74°C reheating gate without raw poultry annotation", () => {
    const rescue = generateDinnerRescue({
      scenario: "scenario_b",
      selectedPills: ["Cooked Rice", "Roast Chicken"],
      pantryItems: [
        { name: "Cooked Rice", amount: "300g" },
        { name: "Roast Chicken", amount: "150g" },
        { name: "Cooking Oil" },
      ],
    });
    const step2 = rescue.recipe.tiers.lazy.steps[1]!;
    const step3 = rescue.recipe.tiers.lazy.steps[2]!;

    // Check if reheating gate survived
    const hasReheatGate = rescue.recipe.tiers.lazy.steps.some(
      (s) => s.safetyGate?.hazard === "reheating",
    );
    assert.strictEqual(
      hasReheatGate,
      true,
      "Scenario B must retain 74°C reheating gate when leftover contains chicken",
    );
    assert.strictEqual(step2.safetyGate?.hazard, "reheating");
    assert.strictEqual(step2.safetyGate?.targetCelsius, 74);
    assert.strictEqual(
      step3.safetyGate?.hazard,
      undefined,
      "Cooked Roast Chicken must NOT receive raw poultry safety gate",
    );
  });

  test("V3-1b: Scenario B with Cooked Salmon retains 74°C reheating gate without seafood overwrite", () => {
    const rescue = generateDinnerRescue({
      scenario: "scenario_b",
      selectedPills: ["Cooked Rice", "Cooked Salmon"],
      pantryItems: [
        { name: "Cooked Rice", amount: "300g" },
        { name: "Cooked Salmon", amount: "150g" },
        { name: "Cooking Oil" },
      ],
    });
    const step2 = rescue.recipe.tiers.lazy.steps[1]!;
    const step3 = rescue.recipe.tiers.lazy.steps[2]!;
    const hasReheatGate = rescue.recipe.tiers.lazy.steps.some(
      (s) => s.safetyGate?.hazard === "reheating",
    );
    assert.strictEqual(
      hasReheatGate,
      true,
      "Scenario B must retain 74°C reheating gate when leftover contains salmon",
    );
    assert.strictEqual(step2.safetyGate?.hazard, "reheating");
    assert.strictEqual(step2.safetyGate?.targetCelsius, 74);
    assert.strictEqual(
      step3.safetyGate?.hazard,
      undefined,
      "Cooked Salmon must NOT receive seafood safety gate",
    );
  });

  test("V3-1c: Scenario B with Roast Pork retains 74°C reheating gate without pork overwrite", () => {
    const rescue = generateDinnerRescue({
      scenario: "scenario_b",
      selectedPills: ["Cooked Rice", "Roast Pork"],
      pantryItems: [
        { name: "Cooked Rice", amount: "300g" },
        { name: "Roast Pork", amount: "150g" },
        { name: "Cooking Oil" },
      ],
    });
    const step2 = rescue.recipe.tiers.lazy.steps[1]!;
    const step3 = rescue.recipe.tiers.lazy.steps[2]!;
    const hasReheatGate = rescue.recipe.tiers.lazy.steps.some(
      (s) => s.safetyGate?.hazard === "reheating",
    );
    assert.strictEqual(
      hasReheatGate,
      true,
      "Scenario B must retain 74°C reheating gate when leftover contains pork",
    );
    assert.strictEqual(step2.safetyGate?.hazard, "reheating");
    assert.strictEqual(step2.safetyGate?.targetCelsius, 74);
    assert.strictEqual(
      step3.safetyGate?.hazard,
      undefined,
      "Roast Pork must NOT receive pork safety gate",
    );
  });

  test("V3-1d: Scenario B with non-meat leftovers (Cooked Rice + Fresh Greens) correctly retains 74°C reheating gate", () => {
    const rescue = generateDinnerRescue({
      scenario: "scenario_b",
      selectedPills: ["Cooked Rice", "Fresh Greens"],
      pantryItems: [
        { name: "Cooked Rice", amount: "300g" },
        { name: "Fresh Greens", amount: "100g" },
        { name: "Cooking Oil" },
      ],
    });
    const reheatStep = rescue.recipe.tiers.lazy.steps.find(
      (s) => s.safetyGate?.hazard === "reheating",
    );
    assert.ok(reheatStep, "Scenario B non-meat leftover retains reheating safety gate");
    assert.strictEqual(reheatStep.safetyGate?.targetCelsius, 74);
  });

  test("V3-2: Scenario B USDA 74°C reheat safety gate persists after single ingredient substitution", () => {
    const rescue = generateDinnerRescue({
      scenario: "scenario_b",
      selectedPills: ["Cooked Rice", "Roast Chicken"],
      pantryItems: [
        { name: "Cooked Rice", amount: "300g" },
        { name: "Fresh Greens", amount: "100g" },
        { name: "Cooking Oil" },
      ],
    });
    // Substitute Roast Chicken with Fresh Greens
    const substituted = applyRescueSubstitution(rescue.recipe, "Roast Chicken", "Fresh Greens", [
      { name: "Cooked Rice" },
      { name: "Fresh Greens" },
      { name: "Cooking Oil" },
    ]);
    const reheatStep = substituted.recipe.tiers.lazy.steps.find(
      (s) => s.safetyGate?.hazard === "reheating",
    );
    assert.ok(reheatStep, "Reheat gate must persist in lazy tier after substitution");
    assert.strictEqual(reheatStep.safetyGate?.targetCelsius, 74);
    assert.strictEqual(reheatStep.safetyGate?.hazard, "reheating");

    // Also check basic and chef tiers
    const basicReheat = substituted.recipe.tiers.basic.steps.find(
      (s) => s.safetyGate?.hazard === "reheating",
    );
    assert.ok(basicReheat, "Reheat gate must persist in basic tier after substitution");
    assert.strictEqual(basicReheat.safetyGate?.targetCelsius, 74);
  });

  test("V3-3: Scenario B USDA 74°C reheat gate persists after successive substitutions", () => {
    const rescue = generateDinnerRescue({
      scenario: "scenario_b",
      selectedPills: ["Cooked Pasta", "Roast Chicken"],
      pantryItems: [
        { name: "Cooked Pasta" },
        { name: "Cooked Rice" },
        { name: "Spinach" },
        { name: "Cooking Oil" },
      ],
    });
    // First swap: Roast Chicken -> Spinach
    const swap1 = applyRescueSubstitution(rescue.recipe, "Roast Chicken", "Spinach", [
      { name: "Cooked Pasta" },
      { name: "Spinach" },
      { name: "Cooking Oil" },
    ]);
    // Second swap: Cooked Pasta -> Cooked Rice
    const swap2 = applyRescueSubstitution(swap1.recipe, "Cooked Pasta", "Cooked Rice", [
      { name: "Cooked Rice" },
      { name: "Spinach" },
      { name: "Cooking Oil" },
    ]);
    const reheatStep = swap2.recipe.tiers.lazy.steps.find(
      (s) => s.safetyGate?.hazard === "reheating",
    );
    assert.ok(reheatStep, "Reheat gate must persist through successive substitutions");
    assert.strictEqual(reheatStep.safetyGate?.targetCelsius, 74);
  });

  test("V3-4: Substituting raw poultry with plant protein cleanly removes the raw poultry 74°C gate", () => {
    const initial = generateDinnerRescue({
      scenario: "scenario_a",
      selectedPills: ["Chicken Breast", "Broccoli"],
      pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
    });
    // Verify initial poultry gate
    const hasInitialPoultryGate = initial.recipe.tiers.basic.steps.some(
      (s) => s.safetyGate?.hazard === "raw_poultry",
    );
    assert.strictEqual(hasInitialPoultryGate, true, "Initial recipe must contain raw_poultry gate");

    // Substitute with Tofu
    const substituted = applyRescueSubstitution(initial.recipe, "Chicken Breast", "Tofu", [
      { name: "Tofu" },
      { name: "Broccoli" },
      { name: "Cooking Oil" },
    ]);

    // Verify raw poultry gate is completely removed from all tiers
    for (const tierKey of ["lazy", "basic", "chef"] as const) {
      const tier = substituted.recipe.tiers[tierKey];
      const poultryGate = tier.steps.find(
        (s) =>
          s.safetyGate?.hazard === "raw_poultry" || (s.safetyGate?.hazard as any) === "poultry",
      );
      assert.strictEqual(
        poultryGate,
        undefined,
        `${tierKey} tier must NOT contain poultry safety gate after plant substitution`,
      );
      const crossGate = tier.steps.find((s) => s.safetyGate?.hazard === "cross_contamination");
      assert.strictEqual(
        crossGate,
        undefined,
        `${tierKey} tier must NOT contain cross_contamination gate for plant protein`,
      );
    }
  });

  test("V3-5: Swapping to pork attaches the 63°C pork safety gate with mandatory 3-min rest", () => {
    const initial = generateDinnerRescue({
      scenario: "scenario_a",
      selectedPills: ["Chicken Breast", "Broccoli"],
      pantryItems: [{ name: "Pork Chops" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
    });

    const substituted = applyRescueSubstitution(initial.recipe, "Chicken Breast", "Pork Chops", [
      { name: "Pork Chops" },
      { name: "Broccoli" },
      { name: "Cooking Oil" },
    ]);

    // Verify pork gate attached across tiers
    for (const tierKey of ["lazy", "basic", "chef"] as const) {
      const tier = substituted.recipe.tiers[tierKey];
      const porkGate = tier.steps.find((s) => s.safetyGate?.hazard === "pork");
      assert.ok(porkGate, `${tierKey} tier must have pork safety gate`);
      assert.strictEqual(porkGate.safetyGate?.targetCelsius, 63);
      assert.strictEqual(porkGate.safetyGate?.targetFahrenheit, 145);
      assert.strictEqual(
        porkGate.safetyGate?.restSeconds,
        180,
        "Pork gate must have 180s restSeconds",
      );
      assert.strictEqual(porkGate.safetyGate?.blocking, true);
    }
  });

  test("V3-6: Multi-transition lifecycle: Poultry (74°C) -> Plant (No Gate) -> Pork (63°C + Rest)", () => {
    // 1. Initial poultry
    const step1 = generateDinnerRescue({
      scenario: "scenario_a",
      selectedPills: ["Chicken Breast", "Broccoli"],
      pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
    });
    assert.ok(step1.recipe.tiers.basic.steps.some((s) => s.safetyGate?.hazard === "raw_poultry"));

    // 2. Transition to Plant (Tofu)
    const step2 = applyRescueSubstitution(step1.recipe, "Chicken Breast", "Tofu", [
      { name: "Tofu" },
      { name: "Broccoli" },
      { name: "Cooking Oil" },
    ]);
    assert.strictEqual(
      step2.recipe.tiers.basic.steps.some((s) => s.safetyGate !== undefined),
      false,
    );

    // 3. Transition to Pork Loin
    const step3 = applyRescueSubstitution(step2.recipe, "Tofu", "Pork Loin", [
      { name: "Pork Loin" },
      { name: "Broccoli" },
      { name: "Cooking Oil" },
    ]);
    const porkGate = step3.recipe.tiers.basic.steps.find((s) => s.safetyGate?.hazard === "pork");
    assert.ok(porkGate, "Pork gate must be cleanly attached");
    assert.strictEqual(porkGate.safetyGate?.targetCelsius, 63);
    assert.strictEqual(porkGate.safetyGate?.restSeconds, 180);
  });
});

// =============================================================================
// VECTOR 4: Single-Step Recipe Safety Annotations
// =============================================================================
describe("Vector 4: Single-Step Recipe Safety Annotations", () => {
  test("V4-1: Single-step recipe with poultry retains 74°C biological gate, NEVER overwritten by cross_contamination", () => {
    const singleStepTier: TierData = {
      id: "lazy",
      title: "1-Step Quick Chicken",
      badge: "Fast",
      description: "Quick single pan meal",
      timeMinutes: 15,
      timeEstimate: "15 min",
      equipment: ["1 Skillet"],
      keyTechnique: "Sear",
      ingredients: [
        { name: "Chicken Breast", amount: "300g", status: "HAVE", substitutes: [] },
        { name: "Salt", amount: "to taste", status: "ASSUMED_STAPLE", substitutes: [] },
      ],
      steps: [
        {
          stepNumber: 1,
          instruction: "Sear chicken breast in hot skillet until golden and thoroughly cooked.",
          timerSeconds: 600,
        },
      ],
    };

    const annotated = annotateTierWithSafety(singleStepTier);
    assert.strictEqual(annotated.steps.length, 1);
    const step = annotated.steps[0]!;

    // PRIMARY BIOLOGICAL GATE MUST BE PRESENT
    assert.ok(step.safetyGate, "Step 1 must have a safetyGate");
    assert.strictEqual(
      step.safetyGate?.hazard,
      "raw_poultry",
      "Gate must be raw_poultry, NOT cross_contamination",
    );
    assert.strictEqual(step.safetyGate?.targetCelsius, 74);
    assert.strictEqual(step.safetyGate?.blocking, true);
    assert.ok(step.safetyCheck, "Step 1 must have safetyCheck");
    assert.strictEqual(step.safetyCheck?.appliesTo, "poultry");
  });

  test("V4-2: Single-step recipe with mince retains 71°C biological gate, NEVER overwritten by cross_contamination", () => {
    const singleStepTier: TierData = {
      id: "lazy",
      title: "1-Step Quick Ground Beef",
      badge: "Fast",
      description: "Quick single pan meal",
      timeMinutes: 15,
      timeEstimate: "15 min",
      equipment: ["1 Skillet"],
      keyTechnique: "Sauté",
      ingredients: [{ name: "Ground Beef", amount: "300g", status: "HAVE", substitutes: [] }],
      steps: [
        {
          stepNumber: 1,
          instruction: "Sauté minced beef in skillet until browned and bubbling juices run clear.",
          timerSeconds: 480,
        },
      ],
    };

    const annotated = annotateTierWithSafety(singleStepTier);
    assert.strictEqual(annotated.steps.length, 1);
    const step = annotated.steps[0]!;

    assert.ok(step.safetyGate, "Step 1 must have a safetyGate");
    assert.strictEqual(
      step.safetyGate?.hazard,
      "ground_meat",
      "Gate must be ground_meat, NOT cross_contamination",
    );
    assert.strictEqual(step.safetyGate?.targetCelsius, 71);
  });

  test("V4-3: Single-step recipe with seafood retains 63°C biological gate, NEVER overwritten by cross_contamination", () => {
    const singleStepTier: TierData = {
      id: "lazy",
      title: "1-Step Quick Salmon",
      badge: "Fast",
      description: "Quick single pan meal",
      timeMinutes: 15,
      timeEstimate: "15 min",
      equipment: ["1 Skillet"],
      keyTechnique: "Pan-Sear",
      ingredients: [{ name: "Salmon Fillet", amount: "200g", status: "HAVE", substitutes: [] }],
      steps: [
        {
          stepNumber: 1,
          instruction: "Sear fish fillet in butter until opaque throughout and flaking easily.",
          timerSeconds: 300,
        },
      ],
    };

    const annotated = annotateTierWithSafety(singleStepTier);
    assert.strictEqual(annotated.steps.length, 1);
    const step = annotated.steps[0]!;

    assert.ok(step.safetyGate, "Step 1 must have a safetyGate");
    assert.strictEqual(
      step.safetyGate?.hazard,
      "fish",
      "Gate must be fish, NOT cross_contamination",
    );
    assert.strictEqual(step.safetyGate?.targetCelsius, 63);
  });

  test("V4-4: Single-step recipe with pork retains 63°C biological gate + rest, NEVER overwritten by cross_contamination", () => {
    const singleStepTier: TierData = {
      id: "lazy",
      title: "1-Step Pork Chops",
      badge: "Fast",
      description: "Quick pork chops",
      timeMinutes: 15,
      timeEstimate: "15 min",
      equipment: ["1 Skillet"],
      keyTechnique: "Pan-Sear",
      ingredients: [{ name: "Pork Chops", amount: "300g", status: "HAVE", substitutes: [] }],
      steps: [
        {
          stepNumber: 1,
          instruction:
            "Cook pork chops 4 minutes per side until gently firm, then rest covered 3 minutes.",
          timerSeconds: 480,
        },
      ],
    };

    const annotated = annotateTierWithSafety(singleStepTier);
    assert.strictEqual(annotated.steps.length, 1);
    const step = annotated.steps[0]!;

    assert.ok(step.safetyGate, "Step 1 must have a safetyGate");
    assert.strictEqual(
      step.safetyGate?.hazard,
      "pork",
      "Gate must be pork, NOT cross_contamination",
    );
    assert.strictEqual(step.safetyGate?.targetCelsius, 63);
    assert.strictEqual(step.safetyGate?.restSeconds, 180);
  });

  test("V4-5: Single-step recipe without keyword match in instruction still gets primary biological gate on step 1", () => {
    const singleStepTier: TierData = {
      id: "lazy",
      title: "1-Step Generic Cook",
      badge: "Fast",
      description: "Cooking protein",
      timeMinutes: 15,
      timeEstimate: "15 min",
      equipment: ["1 Skillet"],
      keyTechnique: "Cook",
      ingredients: [{ name: "Chicken Breast", amount: "300g", status: "HAVE", substitutes: [] }],
      steps: [
        {
          stepNumber: 1,
          instruction: "Cook protein thoroughly over medium-high heat until done.",
          timerSeconds: 600,
        },
      ],
    };

    const annotated = annotateTierWithSafety(singleStepTier);
    assert.strictEqual(annotated.steps.length, 1);
    const step = annotated.steps[0]!;

    // Fallback attaches primary biological check
    assert.ok(step.safetyGate, "Step 1 must have safetyGate attached via fallback");
    assert.strictEqual(
      step.safetyGate?.hazard,
      "raw_poultry",
      "Fallback must attach primary biological gate, not cross_contamination",
    );
    assert.strictEqual(step.safetyGate?.targetCelsius, 74);
  });

  test("V4-6: Multi-step recipe assigns primary biological gate to cooking step and cross_contamination to prep/secondary step", () => {
    const twoStepTier: TierData = {
      id: "basic",
      title: "2-Step Chicken Dinner",
      badge: "Basic",
      description: "Prep then cook",
      timeMinutes: 20,
      timeEstimate: "20 min",
      equipment: ["1 Skillet", "1 Board"],
      keyTechnique: "Staged",
      ingredients: [
        { name: "Chicken Breast", amount: "400g", status: "HAVE", substitutes: [] },
        { name: "Broccoli", amount: "150g", status: "HAVE", substitutes: [] },
      ],
      steps: [
        {
          stepNumber: 1,
          instruction: "Slice raw chicken breast on clean cutting board.",
          timerSeconds: 120,
        },
        {
          stepNumber: 2,
          instruction:
            "Sear sliced chicken breast in skillet until golden and completely cooked through.",
          timerSeconds: 480,
        },
      ],
    };

    const annotated = annotateTierWithSafety(twoStepTier);
    assert.strictEqual(annotated.steps.length, 2);

    // Step 1: Prep handling gets cross_contamination gate
    assert.strictEqual(annotated.steps[0]!.safetyGate?.hazard, "cross_contamination");
    assert.strictEqual(
      annotated.steps[0]!.safetyGate?.ruleTitle,
      "Food Safety Gate: Sanitize Raw Protein Tools",
    );

    // Step 2: Cooking step gets biological poultry gate
    assert.strictEqual(annotated.steps[1]!.safetyGate?.hazard, "raw_poultry");
    assert.strictEqual(annotated.steps[1]!.safetyGate?.targetCelsius, 74);
  });
});
