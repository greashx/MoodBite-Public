import test, { describe } from "node:test";
import assert from "node:assert/strict";

// Mock localStorage & window for Node test environment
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
  isCondiment,
  isMealBase,
  generateDinnerRescue,
  applyRescueSubstitution,
  reconcileRescueDepletion,
  REHEAT_SAFETY_GATE,
  REHEAT_SAFETY_CHECK,
} from "../src/lib/moodbite/dinnerRescueEngine.js";
import { annotateTierWithSafety, STANDARD_SAFETY_GATES } from "../src/lib/moodbite/foodSafety.js";
import type { DishConcept, TierData, PantryItem } from "../src/lib/moodbite/types.js";

describe("Adversarial Deep Stress Suite — Challenger M1-It4", () => {
  describe("1. Condiment vs Meal Base Boundary Stress", () => {
    test("recognizes pepper variations correctly", () => {
      // Vegetables that contain 'pepper'
      assert.strictEqual(isCondiment("Bell Pepper"), false);
      assert.strictEqual(isMealBase("Bell Pepper"), true);

      assert.strictEqual(isCondiment("Green Bell Pepper"), false);
      assert.strictEqual(isMealBase("Green Bell Pepper"), true);

      assert.strictEqual(isCondiment("Red Bell Pepper"), false);
      assert.strictEqual(isMealBase("Red Bell Pepper"), true);

      assert.strictEqual(isCondiment("Sweet Pepper"), false);
      assert.strictEqual(isMealBase("Sweet Pepper"), true);

      assert.strictEqual(isCondiment("Chili Pepper"), false);
      assert.strictEqual(isMealBase("Chili Pepper"), true);

      // Standalone seasonings and pepper condiments
      assert.strictEqual(isCondiment("Pepper"), true);
      assert.strictEqual(isMealBase("Pepper"), false);

      assert.strictEqual(isCondiment("Black Pepper"), true);
      assert.strictEqual(isMealBase("Black Pepper"), false);

      assert.strictEqual(isCondiment("White Pepper"), true);
      assert.strictEqual(isMealBase("White Pepper"), false);

      assert.strictEqual(isCondiment("Ground Pepper"), true);
      assert.strictEqual(isMealBase("Ground Pepper"), false);

      assert.strictEqual(isCondiment("Peppercorn"), true);
      assert.strictEqual(isMealBase("Peppercorn"), false);

      assert.strictEqual(isCondiment("Chili Powder"), true);
      assert.strictEqual(isMealBase("Chili Powder"), false);
    });

    test("recognizes oil variations correctly", () => {
      // Standalone oil
      assert.strictEqual(isCondiment("Oil"), true);
      assert.strictEqual(isMealBase("Oil"), false);

      assert.strictEqual(isCondiment("Olive Oil"), true);
      assert.strictEqual(isMealBase("Olive Oil"), false);

      assert.strictEqual(isCondiment("Vegetable Oil"), true);
      assert.strictEqual(isMealBase("Vegetable Oil"), false);

      assert.strictEqual(isCondiment("Canola Oil"), true);
      assert.strictEqual(isMealBase("Canola Oil"), false);

      assert.strictEqual(isCondiment("Cooking Oil"), true);
      assert.strictEqual(isMealBase("Cooking Oil"), false);

      assert.strictEqual(isCondiment("Sesame Oil"), true);
      assert.strictEqual(isMealBase("Sesame Oil"), false);

      assert.strictEqual(isCondiment("Chili Oil"), true);
      assert.strictEqual(isMealBase("Chili Oil"), false);

      // Whole foods containing 'oil' substring (e.g. boiled, broiled)
      assert.strictEqual(isCondiment("Boiled Eggs"), false);
      assert.strictEqual(isMealBase("Boiled Eggs"), true);

      assert.strictEqual(isCondiment("Broiled Chicken"), false);
      assert.strictEqual(isMealBase("Broiled Chicken"), true);

      assert.strictEqual(isCondiment("Boiled Potatoes"), false);
      assert.strictEqual(isMealBase("Boiled Potatoes"), true);
    });

    test("recognizes BBQ variations correctly", () => {
      // Condiment BBQ
      assert.strictEqual(isCondiment("BBQ"), true);
      assert.strictEqual(isMealBase("BBQ"), false);

      assert.strictEqual(isCondiment("BBQ Sauce"), true);
      assert.strictEqual(isMealBase("BBQ Sauce"), false);

      assert.strictEqual(isCondiment("Barbecue Sauce"), true);
      assert.strictEqual(isMealBase("Barbecue Sauce"), false);

      // Meal base foods containing 'bbq'
      assert.strictEqual(isCondiment("BBQ Chicken"), false);
      assert.strictEqual(isMealBase("BBQ Chicken"), true);

      assert.strictEqual(isCondiment("BBQ Pork"), false);
      assert.strictEqual(isMealBase("BBQ Pork"), true);
    });

    test("recognizes seasonings with 'powder', 'dressing', or 'sauce' as non-meal-bases", () => {
      assert.strictEqual(isMealBase("Onion Powder"), false);
      assert.strictEqual(isMealBase("Garlic Powder"), false);
      assert.strictEqual(isMealBase("Salad Dressing"), false);
      assert.strictEqual(isMealBase("Tomato Sauce"), false);
    });
  });

  describe("2. Scenario C Rescue Generation & Gating Oracles", () => {
    test("blocks purely condiment combinations with actionable guidance", () => {
      const purelyCondiments = [
        ["Salt", "Pepper", "Olive Oil"],
        ["Ketchup", "Mustard", "Relish", "BBQ"],
        ["Soy Sauce", "Sesame Oil", "Garlic Powder", "Chili Powder"],
        ["Vinegar", "Salad Dressing", "Oregano"],
      ];

      for (const pills of purelyCondiments) {
        const res = generateDinnerRescue({
          scenario: "scenario_c",
          selectedPills: pills,
          pantryItems: [],
        });
        assert.strictEqual(
          res.preflightGate.gate,
          "BLOCKED",
          `Expected ${pills.join(", ")} to be BLOCKED, got ${res.preflightGate.gate}`,
        );
        assert.strictEqual(res.preflightGate.badgeText, "🔴 BLOCKED");
        assert.ok(res.preflightGate.headline.includes("Missing Meal Base"));
      }
    });

    test("allows valid odds-and-ends with at least 1 meal base to pass cleanly", () => {
      const oddsAndEnds = [
        ["Bell Pepper", "Olive Oil"],
        ["Boiled Eggs", "Soy Sauce"],
        ["Canned Beans", "Black Pepper", "Olive Oil"],
        ["Pasta", "Butter", "Garlic Powder"],
        ["Cheese", "Tortilla", "Hot Sauce"],
      ];

      for (const pills of oddsAndEnds) {
        const res = generateDinnerRescue({
          scenario: "scenario_c",
          selectedPills: pills,
          pantryItems: [{ name: pills[0]! }, { name: pills[1]! }],
        });
        assert.ok(
          res.preflightGate.gate === "READY" || res.preflightGate.gate === "CONDITIONAL",
          `Expected ${pills.join(", ")} to be READY or CONDITIONAL, got ${res.preflightGate.gate}`,
        );
        assert.ok(
          res.timeMinutes >= 15 && res.timeMinutes <= 25,
          `Time ${res.timeMinutes} outside 15-25m`,
        );
      }
    });
  });

  describe("3. Scenario B Reheating Safety Gate Oracles", () => {
    test("attaches 74°C reheating safety gate to all tiers", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_b",
        selectedPills: ["Cooked Rice", "Broccoli"],
        pantryItems: [{ name: "Cooked Rice" }, { name: "Broccoli" }],
      });

      const lazyTier = res.recipe.tiers.lazy;
      assert.ok(lazyTier, "Lazy tier must exist for Scenario B");

      const hasReheatGate = lazyTier.steps.some((s) => s.safetyGate?.hazard === "reheating");
      assert.strictEqual(hasReheatGate, true, "Lazy tier must attach reheating safety gate");

      const reheatStep = lazyTier.steps.find((s) => s.safetyGate?.hazard === "reheating");
      assert.strictEqual(reheatStep?.safetyGate?.targetCelsius, 74);
      assert.strictEqual(reheatStep?.safetyCheck?.internalTempC, 74);
    });
  });

  describe("4. Single-Step Tier Safety Gate Preservation Oracle", () => {
    test("preserves biological pork safety gate on 1-step recipes without being overwritten by cross_contamination", () => {
      const rawTier: any = {
        id: "lazy",
        title: "Quick Pork Chop",
        timeMinutes: 15,
        ingredients: [{ name: "Pork Chops", amount: "250g", status: "HAVE", substitutes: [] }],
        steps: [
          {
            stepNumber: 1,
            instruction: "Sear pork chops until internal temp reaches 63°C.",
            timerSeconds: 300,
          },
        ],
      };

      const annotated = annotateTierWithSafety(rawTier);
      assert.strictEqual(annotated.steps.length, 1);
      assert.strictEqual(annotated.steps[0]?.safetyCheck?.appliesTo, "pork");
      assert.strictEqual(annotated.steps[0]?.safetyGate?.hazard, "pork");
      assert.strictEqual(annotated.steps[0]?.safetyGate?.targetCelsius, 63);
      assert.strictEqual(annotated.steps[0]?.safetyGate?.restSeconds, 180);
    });

    test("preserves biological poultry safety gate on 1-step recipes without being overwritten", () => {
      const rawTier: any = {
        id: "lazy",
        title: "Quick Chicken Cutlet",
        timeMinutes: 15,
        ingredients: [{ name: "Chicken Breast", amount: "250g", status: "HAVE", substitutes: [] }],
        steps: [
          {
            stepNumber: 1,
            instruction: "Cook chicken cutlet until internal temp reaches 74°C.",
            timerSeconds: 300,
          },
        ],
      };

      const annotated = annotateTierWithSafety(rawTier);
      assert.strictEqual(annotated.steps.length, 1);
      assert.strictEqual(annotated.steps[0]?.safetyCheck?.appliesTo, "poultry");
      assert.strictEqual(annotated.steps[0]?.safetyGate?.hazard, "raw_poultry");
      assert.strictEqual(annotated.steps[0]?.safetyGate?.targetCelsius, 74);
    });
  });

  describe("5. 1-Tap Substitution & Depletion Oracles", () => {
    test("handles regex characters in substitution without throw or corrupting state", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Broccoli" }],
      });

      // Substitute Chicken Breast with Tofu (Firm / Organic)
      const updated = applyRescueSubstitution(
        res.recipe,
        "Chicken Breast",
        "Tofu (Firm / [Organic])",
        [{ name: "Tofu (Firm / [Organic])" }, { name: "Broccoli" }],
      );

      assert.ok(updated.recipe.title.includes("Tofu (Firm / [Organic])"));
      const lazy = updated.recipe.tiers.lazy;
      assert.ok(lazy);
      assert.strictEqual(
        lazy.steps.some((s) => s.instruction.includes("Chicken Breast")),
        false,
      );
    });

    test("reconciles depletion with case-insensitive and empty sets", () => {
      const initialPantry: PantryItem[] = [
        { name: "Olive Oil" },
        { name: "Chicken Breast" },
        { name: "Broccoli" },
      ];

      const depleted = reconcileRescueDepletion(initialPantry, {
        "chicken breast": "all",
        BROCCOLI: "still_have",
        "olive oil": "unsure",
      });

      assert.strictEqual(depleted.length, 2);
      assert.strictEqual(
        depleted.some((i) => i.name === "Chicken Breast"),
        false,
      );
      assert.strictEqual(
        depleted.some((i) => i.name === "Broccoli"),
        true,
      );
      assert.strictEqual(
        depleted.some((i) => i.name === "Olive Oil"),
        true,
      );
    });
  });
});
