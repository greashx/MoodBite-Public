import test, { describe } from "node:test";
import assert from "node:assert";

// Robust mock for localStorage & window in Node test runner
const store = new Map<string, string>();
const mockStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => store.set(key, String(value)),
  removeItem: (key: string) => store.delete(key),
  clear: () => store.clear(),
  key: (index: number) => Array.from(store.keys())[index] ?? null,
  get length() {
    return store.size;
  },
};

Object.defineProperty(globalThis, "localStorage", {
  value: mockStorage,
  configurable: true,
  writable: true,
});
(globalThis as any).window = globalThis;

import {
  generateDinnerRescue,
  applyRescueSubstitution,
  reconcileRescueDepletion,
  parseRescueIntake,
  isCondiment,
  isMealBase,
  RESCUE_SCENARIOS,
  type DinnerRescueRequest,
  type DinnerRescueResult,
} from "../src/lib/moodbite/dinnerRescueEngine";
import { STANDARD_SAFETY_GATES, annotateTierWithSafety } from "../src/lib/moodbite/foodSafety";
import type { PantryItem, DishConcept, TierData } from "../src/lib/moodbite/types";

describe("Challenger M1-It4 Empirical Stress Suite: Substring Precision, Meal Bases, Condiments & Plant Substitutions", () => {
  // =========================================================================
  // Challenge 1: Substring Precision & Meal Base Resolution
  // =========================================================================
  describe("Challenge 1: Substring Precision & Meal Base Resolution", () => {
    test("isMealBase returns true for all specified whole foods and variants", () => {
      const positiveBases = [
        "Bell Pepper",
        "Sweet Pepper",
        "Chili Pepper",
        "Boiled Eggs",
        "Boiled Egg",
        "Broiled Chicken",
        "BBQ Chicken",
        "Pepperoni",
        // Case variants
        "bell pepper",
        "SWEET PEPPER",
        "  chili pepper  ",
        "bOiLeD eGgS",
        // Compound whole food forms
        "Red Bell Pepper",
        "Green Bell Pepper",
        "Yellow Sweet Pepper",
        "Fresh Chili Pepper",
        "Hard Boiled Eggs",
        "Crispy Broiled Chicken",
        "Smoked BBQ Chicken",
        "Spicy Pepperoni",
        // Additional staples and proteins
        "Chicken",
        "Tofu",
        "Rice",
        "Pasta",
        "Eggs",
        "Broccoli",
        "Potatoes",
        "Canned Beans",
        "Chickpeas",
        "Salmon",
      ];

      for (const base of positiveBases) {
        assert.strictEqual(isMealBase(base), true, `isMealBase("${base}") should return true`);
      }
    });

    test("isMealBase returns false for seasonings, powders, and pure condiments", () => {
      const nonBases = [
        "Onion Powder",
        "Garlic Powder",
        "Chili Powder",
        "Curry Powder",
        "Italian Seasoning",
        "Taco Seasoning",
        "Salad Dressing",
        "Ranch Dressing",
        "Tomato Sauce",
        "BBQ Sauce",
        "Soy Sauce",
        "Mustard",
        "Olive Oil",
        "Black Pepper",
        "Salt",
        "Pepper",
        "Oil",
        "BBQ",
        "Vinegar",
        "Hot Sauce",
      ];

      for (const item of nonBases) {
        assert.strictEqual(isMealBase(item), false, `isMealBase("${item}") should return false`);
      }
    });

    test("isCondiment correctly rejects whole foods containing 'pepper', 'oil', or 'bbq'", () => {
      const nonCondiments = [
        "Bell Pepper",
        "Sweet Pepper",
        "Chili Pepper",
        "Red Bell Pepper",
        "Green Sweet Pepper",
        "Fresh Chili Pepper",
        "Boiled Eggs",
        "Boiled Potatoes",
        "Broiled Chicken",
        "Broiled Salmon",
        "BBQ Chicken",
        "BBQ Pulled Pork",
        "Pepperoni",
        "Chicken Breast",
        "Broccoli",
        "Rice",
      ];

      for (const item of nonCondiments) {
        assert.strictEqual(
          isCondiment(item),
          false,
          `isCondiment("${item}") must return false (not a condiment)`,
        );
      }
    });

    test("isCondiment correctly identifies true condiments and bare seasoning words", () => {
      const condiments = [
        "Vinegar",
        "Olive Oil",
        "Vegetable Oil",
        "Canola Oil",
        "Cooking Oil",
        "Sesame Oil",
        "Chili Oil",
        "Black Pepper",
        "White Pepper",
        "Ground Pepper",
        "Peppercorn",
        "Chili Powder",
        "Garlic Powder",
        "Onion Powder",
        "Paprika",
        "Cumin",
        "Oregano",
        "Seasoning",
        "Spices",
        "Curry Powder",
        "Soy Sauce",
        "Mustard",
        "Ketchup",
        "Mayonnaise",
        "Hot Sauce",
        "Relish",
        "BBQ Sauce",
        "Barbecue Sauce",
        "Ranch",
        "Salad Dressing",
        "Dressing",
        "Worcestershire",
        "Honey",
        "Maple Syrup",
        "Salt",
        // Standalone bare keywords
        "Pepper",
        "pepper",
        "Oil",
        "oil",
        "BBQ",
        "bbq",
      ];

      for (const cond of condiments) {
        assert.strictEqual(isCondiment(cond), true, `isCondiment("${cond}") must return true`);
      }
    });

    test("Scenario C with ['Bell Pepper', 'Olive Oil'] returns 🟢 READY (resolves substring collision)", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Bell Pepper", "Olive Oil"],
      });

      assert.strictEqual(
        res.preflightGate.gate,
        "READY",
        `Expected gate 'READY', got '${res.preflightGate.gate}'`,
      );
      assert.strictEqual(
        res.preflightGate.badgeText,
        "🟢 READY",
        `Expected badgeText '🟢 READY', got '${res.preflightGate.badgeText}'`,
      );
      assert.notStrictEqual(
        res.recipe.title,
        "Meal Base Required",
        "Recipe title must not be 'Meal Base Required'",
      );
      assert.notStrictEqual(
        res.recipe.preflight?.status,
        "BLOCKED",
        "Preflight status must not be BLOCKED",
      );
      assert.ok(
        res.timeMinutes >= 15 && res.timeMinutes <= 25,
        `Cooking time ${res.timeMinutes} must be 15-25 min`,
      );
    });

    test("Scenario C with odd staples ['Sweet Pepper', 'Black Pepper', 'Olive Oil'] returns 🟢 READY", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Sweet Pepper", "Black Pepper", "Olive Oil"],
      });

      assert.strictEqual(res.preflightGate.gate, "READY");
      assert.strictEqual(res.preflightGate.badgeText, "🟢 READY");
    });

    test("Scenario C with ['Boiled Eggs', 'Salt', 'Black Pepper'] returns 🟢 READY", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Boiled Eggs", "Salt", "Black Pepper"],
      });

      assert.strictEqual(res.preflightGate.gate, "READY");
      assert.strictEqual(res.preflightGate.badgeText, "🟢 READY");
    });

    test("Scenario C with ['BBQ Chicken', 'Olive Oil'] returns 🟢 READY", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["BBQ Chicken", "Olive Oil"],
      });

      assert.strictEqual(res.preflightGate.gate, "READY");
      assert.strictEqual(res.preflightGate.badgeText, "🟢 READY");
    });
  });

  // =========================================================================
  // Challenge 2: Condiment-Only Sets Strictly 🔴 BLOCKED
  // =========================================================================
  describe("Challenge 2: Condiment-Only Sets Strictly 🔴 BLOCKED", () => {
    const requiredCondimentSets = [
      { name: "Vinegar, Olive Oil, Black Pepper", pills: ["Vinegar", "Olive Oil", "Black Pepper"] },
      { name: "Salt, Pepper", pills: ["Salt", "Pepper"] },
      { name: "Hot Sauce, Relish, BBQ", pills: ["Hot Sauce", "Relish", "BBQ"] },
      { name: "Mustard, Onion Powder", pills: ["Mustard", "Onion Powder"] },
      {
        name: "Garlic Powder, Soy Sauce, Sesame Oil",
        pills: ["Garlic Powder", "Soy Sauce", "Sesame Oil"],
      },
      {
        name: "Curry Powder, Cumin, Paprika, Oregano",
        pills: ["Curry Powder", "Cumin", "Paprika", "Oregano"],
      },
      {
        name: "Ketchup, Mayo, Ranch, Salad Dressing",
        pills: ["Ketchup", "Mayo", "Ranch", "Salad Dressing"],
      },
      { name: "Single bare 'Olive Oil'", pills: ["Olive Oil"] },
      { name: "Single bare 'Pepper'", pills: ["Pepper"] },
      { name: "Single bare 'BBQ'", pills: ["BBQ"] },
    ];

    for (const testSet of requiredCondimentSets) {
      test(`Condiment set [${testSet.name}] evaluates strictly to 🔴 BLOCKED`, () => {
        const res = generateDinnerRescue({
          scenario: "scenario_c",
          selectedPills: testSet.pills,
        });

        assert.strictEqual(
          res.preflightGate.gate,
          "BLOCKED",
          `Expected BLOCKED for [${testSet.name}], got ${res.preflightGate.gate}`,
        );
        assert.strictEqual(
          res.preflightGate.badgeText,
          "🔴 BLOCKED",
          `Expected badge '🔴 BLOCKED' for [${testSet.name}]`,
        );
        assert.strictEqual(
          res.preflightGate.hasInPantrySubstitutes,
          false,
          "Condiment-only block must have hasInPantrySubstitutes === false",
        );
        assert.ok(
          res.preflightGate.headline.includes("Missing Meal Base") ||
            res.preflightGate.headline.includes("Meal Base"),
          `Headline '${res.preflightGate.headline}' must reference missing meal base`,
        );
        assert.ok(
          res.preflightGate.detail.includes("Missing essential protein or grain base"),
          `Detail '${res.preflightGate.detail}' must provide functional explanation`,
        );
        assert.strictEqual(
          res.recipe.preflight?.status,
          "BLOCKED",
          "DishConcept preflight status must be BLOCKED",
        );
        assert.strictEqual(
          res.recipe.title,
          "Meal Base Required",
          `Recipe title should be 'Meal Base Required', got '${res.recipe.title}'`,
        );
      });
    }

    test("Voice transcript condiment-only input strictly evaluates to 🔴 BLOCKED", () => {
      const voiceInputs = [
        "Vinegar, olive oil, and black pepper",
        "Just salt and pepper",
        "Mustard and onion powder",
        "Hot sauce, relish, and BBQ",
        "Soy sauce and sriracha",
      ];

      for (const transcript of voiceInputs) {
        const res = generateDinnerRescue({
          scenario: "scenario_c",
          selectedPills: [],
          voiceTranscript: transcript,
        });

        assert.strictEqual(
          res.preflightGate.gate,
          "BLOCKED",
          `Voice input '${transcript}' must be BLOCKED`,
        );
        assert.strictEqual(res.preflightGate.badgeText, "🔴 BLOCKED");
      }
    });
  });

  // =========================================================================
  // Challenge 3: Plant Substitutions Clearing Animal Safety Gates
  // =========================================================================
  describe("Challenge 3: Plant Substitutions Clearing Animal Safety Gates", () => {
    test("Chicken Breast -> Tofu completely clears raw poultry and animal safety gates", () => {
      const pantry: PantryItem[] = [{ name: "Tofu" }, { name: "Broccoli" }];
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: pantry,
      });

      // Verify initial chicken dish had poultry safety gate
      const initialHasPoultry = initial.recipe.tiers.basic.steps.some(
        (s) => s.safetyGate?.hazard === "raw_poultry" || s.safetyGate?.targetCelsius === 74,
      );
      assert.ok(initialHasPoultry, "Initial Chicken dish must have raw_poultry gate");

      // Apply 1-tap substitution: Chicken Breast -> Tofu
      const substituted = applyRescueSubstitution(initial.recipe, "Chicken Breast", "Tofu", pantry);

      // Verify Preflight transition
      assert.strictEqual(
        substituted.preflightGate.gate,
        "READY",
        `Substituted dish preflight gate should be READY, got '${substituted.preflightGate.gate}'`,
      );
      assert.strictEqual(substituted.preflightGate.badgeText, "🟢 READY");

      // Verify title updated
      assert.ok(
        substituted.recipe.title.includes("Tofu"),
        `Title '${substituted.recipe.title}' must contain 'Tofu'`,
      );
      assert.strictEqual(
        substituted.recipe.title.includes("Chicken Breast"),
        false,
        `Title '${substituted.recipe.title}' must NOT contain 'Chicken Breast'`,
      );

      // Verify all tiers (lazy, basic, chef)
      const ANIMAL_HAZARDS = new Set([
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

      for (const tierId of ["lazy", "basic", "chef"] as const) {
        const tier = substituted.recipe.tiers[tierId];
        assert.ok(tier, `Tier ${tierId} must exist`);

        // Check ingredients
        const ingNames = tier.ingredients.map((i) => i.name.toLowerCase());
        assert.ok(
          ingNames.some((n) => n.includes("tofu")),
          `Tier ${tierId} ingredients must include Tofu`,
        );
        assert.strictEqual(
          ingNames.some((n) => n.includes("chicken breast")),
          false,
          `Tier ${tierId} ingredients must NOT include Chicken Breast`,
        );

        // Check steps: NO animal safety gates or animal checks
        for (const step of tier.steps) {
          if (step.safetyGate) {
            assert.strictEqual(
              ANIMAL_HAZARDS.has(step.safetyGate.hazard),
              false,
              `Tier ${tierId} step #${step.stepNumber} has stale animal hazard: ${step.safetyGate.hazard}`,
            );
            assert.notStrictEqual(
              step.safetyGate.targetCelsius,
              74,
              `Tier ${tierId} step #${step.stepNumber} retained poultry 74°C target`,
            );
          }
          if (step.safetyCheck) {
            assert.notStrictEqual(
              step.safetyCheck.appliesTo,
              "poultry",
              `Tier ${tierId} step #${step.stepNumber} has stale poultry safetyCheck`,
            );
            assert.notStrictEqual(
              step.safetyCheck.appliesTo,
              "cross_contamination",
              `Tier ${tierId} step #${step.stepNumber} has stale cross_contamination safetyCheck`,
            );
          }
          assert.strictEqual(
            step.instruction.includes("Chicken Breast"),
            false,
            `Tier ${tierId} step #${step.stepNumber} retained 'Chicken Breast' in instruction`,
          );
        }

        // Check stepNodes
        if (tier.stepNodes) {
          for (const node of tier.stepNodes) {
            if (node.safetyGate) {
              assert.strictEqual(
                ANIMAL_HAZARDS.has(node.safetyGate.hazard),
                false,
                `Tier ${tierId} stepNode has stale animal hazard: ${node.safetyGate.hazard}`,
              );
            }
            assert.strictEqual(
              node.instruction.includes("Chicken Breast"),
              false,
              `Tier ${tierId} stepNode retained 'Chicken Breast'`,
            );
          }
        }
      }
    });

    test("Pork Chops -> Chickpeas clears pork thermal gate (63°C + 180s rest)", () => {
      const pantry: PantryItem[] = [{ name: "Chickpeas" }, { name: "Carrots" }];
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Pork Chops", "Carrots"],
        pantryItems: pantry,
      });

      // Initial dish has pork gate with 63°C and 180s rest
      const initialPorkStep = initial.recipe.tiers.basic.steps.find(
        (s) => s.safetyGate?.hazard === "pork",
      );
      assert.ok(initialPorkStep, "Initial dish must have pork safety gate");
      assert.strictEqual(initialPorkStep.safetyGate?.restSeconds, 180);

      // Substitute Pork Chops -> Chickpeas
      const substituted = applyRescueSubstitution(
        initial.recipe,
        "Pork Chops",
        "Chickpeas",
        pantry,
      );

      assert.strictEqual(substituted.preflightGate.gate, "READY");

      // Verify no pork gate or rest requirement in substituted tiers
      for (const tierId of ["lazy", "basic", "chef"] as const) {
        const tier = substituted.recipe.tiers[tierId];
        for (const step of tier.steps) {
          assert.notStrictEqual(
            step.safetyGate?.hazard,
            "pork",
            `Tier ${tierId} retained pork safety gate`,
          );
          assert.notStrictEqual(
            step.safetyGate?.restSeconds,
            180,
            `Tier ${tierId} retained 180s rest time`,
          );
        }
      }
    });

    test("Animal-to-animal substitution: Chicken Breast -> Pork Chops updates to pork safety gate", () => {
      const pantry: PantryItem[] = [{ name: "Pork Chops" }, { name: "Broccoli" }];
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: pantry,
      });

      const substituted = applyRescueSubstitution(
        initial.recipe,
        "Chicken Breast",
        "Pork Chops",
        pantry,
      );

      // In basic tier, safety gate should now be pork (63°C + 180s rest)
      const basicTier = substituted.recipe.tiers.basic;
      const porkStep = basicTier.steps.find((s) => s.safetyGate?.hazard === "pork");
      assert.ok(porkStep, "Substituted animal-to-animal dish must have pork safety gate");
      assert.strictEqual(porkStep.safetyGate?.targetCelsius, 63);
      assert.strictEqual(porkStep.safetyGate?.restSeconds, 180);

      // Must NOT retain poultry 74°C gate
      const poultryStep = basicTier.steps.find((s) => s.safetyGate?.hazard === "raw_poultry");
      assert.strictEqual(poultryStep, undefined, "Must NOT retain raw_poultry gate");
    });

    test("Scenario B plant substitution preserves leftover reheat safety gate (74°C)", () => {
      const pantry: PantryItem[] = [{ name: "Tofu" }, { name: "Spinach" }];
      const initial = generateDinnerRescue({
        scenario: "scenario_b",
        selectedPills: ["Cooked Chicken", "Spinach"],
        pantryItems: pantry,
      });

      const substituted = applyRescueSubstitution(initial.recipe, "Cooked Chicken", "Tofu", pantry);

      // Reheat safety gate MUST still be present in basic tier
      const reheatStep = substituted.recipe.tiers.basic.steps.find(
        (s) => s.safetyGate?.hazard === "reheating" || s.safetyCheck?.appliesTo === "reheating",
      );
      assert.ok(
        reheatStep,
        "Scenario B must retain leftover reheat safety gate even with plant substitution",
      );
      assert.strictEqual(reheatStep.safetyGate?.targetCelsius, 74);
    });
  });

  // =========================================================================
  // Challenge 4: Single-Step Safety Gate Guard & Edge Case Resilience
  // =========================================================================
  describe("Challenge 4: Single-Step Safety Gate Guard & Edge Case Resilience", () => {
    test("annotateTierWithSafety on single-step tier does not overwrite primary safety check", () => {
      const rawTier: any = {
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

      const result = annotateTierWithSafety(rawTier);

      assert.strictEqual(result.steps.length, 1);
      assert.ok(result.steps[0]?.safetyCheck !== undefined);
      assert.strictEqual(
        result.steps[0]?.safetyCheck?.appliesTo,
        "pork",
        "Step 0 safety check must remain 'pork' and NOT be overwritten by cross_contamination",
      );
      assert.strictEqual(result.steps[0]?.safetyGate?.hazard, "pork");
      assert.strictEqual(result.steps[0]?.safetyGate?.targetCelsius, 63);
      assert.strictEqual(result.steps[0]?.safetyGate?.restSeconds, 180);
    });

    test("Case sensitivity and extra whitespace tolerance for pills and pantry items", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["  bElL pEpPeR  ", "  oLiVe OiL  "],
      });

      assert.strictEqual(res.preflightGate.gate, "READY");
      assert.strictEqual(res.preflightGate.badgeText, "🟢 READY");
    });
  });
});
