import test, { describe } from "node:test";
import assert from "node:assert";

// Mock localStorage for Node environment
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
  REHEAT_SAFETY_GATE,
  REHEAT_SAFETY_CHECK,
  type DinnerRescueRequest,
  type DinnerRescueResult,
} from "../src/lib/moodbite/dinnerRescueEngine";
import { parseVoiceTranscriptLocally } from "../src/services/pantryIntakeService";
import type { PantryItem } from "../src/lib/moodbite/types";

describe("Adversarial Empirical Challenge Suite: Iteration 2", () => {
  // =========================================================================
  // Section 1: Scenario A Safety Gates (Poultry 74°C, Mince 71°C, Fish 63°C, Pork 63°C)
  // =========================================================================
  describe("Section 1: Scenario A Biological Safety Gates", () => {
    test("Poultry attaches 74°C (165°F) safety gate and check", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
      });

      const poultryGateFound = [
        res.recipe.tiers.lazy,
        res.recipe.tiers.basic,
        res.recipe.tiers.chef,
      ].some((tier) =>
        tier.steps.some(
          (s) =>
            (s.safetyGate?.hazard === "raw_poultry" && s.safetyGate?.targetCelsius === 74) ||
            (s.safetyCheck?.appliesTo === "poultry" && s.safetyCheck?.internalTempC === 74),
        ),
      );
      assert.ok(
        poultryGateFound,
        "Poultry biological gate (74°C / 165°F) must be present in steps",
      );
    });

    test("Ground Meat attaches 71°C (160°F) safety gate and check", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Ground Beef", "Onion"],
      });

      const groundMeatGateFound = [
        res.recipe.tiers.lazy,
        res.recipe.tiers.basic,
        res.recipe.tiers.chef,
      ].some((tier) =>
        tier.steps.some(
          (s) =>
            (s.safetyGate?.hazard === "ground_meat" && s.safetyGate?.targetCelsius === 71) ||
            (s.safetyCheck?.appliesTo === "mince" && s.safetyCheck?.internalTempC === 71),
        ),
      );
      assert.ok(
        groundMeatGateFound,
        "Ground meat biological gate (71°C / 160°F) must be present in steps",
      );
    });

    test("Fish / Seafood attaches 63°C (145°F) safety gate and check", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Salmon Fillet", "Zucchini"],
      });

      const fishGateFound = [
        res.recipe.tiers.lazy,
        res.recipe.tiers.basic,
        res.recipe.tiers.chef,
      ].some((tier) =>
        tier.steps.some(
          (s) =>
            (s.safetyGate?.hazard === "fish" && s.safetyGate?.targetCelsius === 63) ||
            (s.safetyCheck?.appliesTo === "seafood" && s.safetyCheck?.internalTempC === 63),
        ),
      );
      assert.ok(
        fishGateFound,
        "Fish / Seafood biological gate (63°C / 145°F) must be present in steps",
      );
    });

    test("Pork attaches 63°C (145°F) + mandatory 3 min rest safety gate", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Pork Chops", "Carrots"],
      });

      const porkGateFound = [
        res.recipe.tiers.lazy,
        res.recipe.tiers.basic,
        res.recipe.tiers.chef,
      ].some((tier) =>
        tier.steps.some(
          (s) =>
            s.safetyGate?.hazard === "pork" &&
            s.safetyGate?.targetCelsius === 63 &&
            s.safetyGate?.restSeconds === 180,
        ),
      );
      assert.ok(porkGateFound, "Pork biological gate (63°C + 180s rest) must be present in steps");
    });
  });

  // =========================================================================
  // Section 2: Scenario B Leftover Warm-Through Protocol (74°C)
  // =========================================================================
  describe("Section 2: Scenario B Leftover Warm-Through Protocol", () => {
    test("Scenario B recommendation attaches 74°C reheat safety gate", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_b",
        selectedPills: ["Cooked Rice", "Spinach"],
      });

      assert.strictEqual(res.recommendedTierId, "lazy");
      assert.strictEqual(res.timeMinutes, 15);

      const lazyStep = res.recipe.tiers.lazy.steps.find(
        (s) => s.safetyGate?.hazard === "reheating",
      );
      assert.ok(lazyStep, "Lazy tier step must have reheat safety gate");
      assert.strictEqual(lazyStep?.safetyGate?.targetCelsius, 74);
      assert.strictEqual(lazyStep?.safetyGate?.targetFahrenheit, 165);
      assert.strictEqual(lazyStep?.safetyGate?.blocking, true);
    });

    test("Scenario B preserves 74°C reheat safety gate after 1-tap substitution", () => {
      const initial = generateDinnerRescue({
        scenario: "scenario_b",
        selectedPills: ["Cooked Rice", "Spinach"],
      });

      const updated = applyRescueSubstitution(initial.recipe, "Spinach", "Kale", [
        { name: "Cooked Rice" },
        { name: "Kale" },
      ]);

      const lazyStep = updated.recipe.tiers.lazy.steps.find(
        (s) => s.safetyGate?.hazard === "reheating",
      );
      assert.ok(lazyStep, "After substitution, Lazy tier step must retain reheat safety gate");
      assert.strictEqual(lazyStep?.safetyGate?.targetCelsius, 74);
    });
  });

  // =========================================================================
  // Section 3: Time Bounds (15–25m) Invariant
  // =========================================================================
  describe("Section 3: Time Bounds (15–25m) Invariant", () => {
    const scenarios: Array<{ scenario: any; pills: string[] }> = [
      { scenario: "scenario_a", pills: ["Chicken Breast", "Broccoli"] },
      { scenario: "scenario_a", pills: ["Salmon Fillet", "Zucchini", "Rice"] },
      { scenario: "scenario_b", pills: ["Cooked Pasta", "Tomatoes"] },
      { scenario: "scenario_b", pills: ["Roast Chicken", "Lemon"] },
      { scenario: "scenario_c", pills: ["Eggs", "Cheese"] },
      { scenario: "scenario_c", pills: ["Rice", "Soy Sauce"] },
      { scenario: "scenario_c", pills: ["Canned Beans", "Canned Tomatoes"] },
    ];

    for (const sc of scenarios) {
      test(`Time bound [15, 25] for ${sc.scenario} (${sc.pills.join(", ")})`, () => {
        const res = generateDinnerRescue({
          scenario: sc.scenario,
          selectedPills: sc.pills,
        });

        assert.ok(
          res.timeMinutes >= 15 && res.timeMinutes <= 25,
          `res.timeMinutes ${res.timeMinutes} outside 15-25m`,
        );
        for (const tierId of ["lazy", "basic", "chef"] as const) {
          const tier = res.recipe.tiers[tierId];
          assert.ok(
            tier.timeMinutes >= 15 && tier.timeMinutes <= 25,
            `${tierId} tier time ${tier.timeMinutes} outside 15-25m`,
          );
        }
      });
    }
  });

  // =========================================================================
  // Section 4: Post-Cook Depletion & 'still_have' Preservation
  // =========================================================================
  describe("Section 4: Post-Cook Depletion Reconciliation", () => {
    test("Deducts 'all' while preserving 'still_have' and 'unsure'", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "500g" },
        { name: "Broccoli", amount: "200g" },
        { name: "Olive Oil", amount: "1 bottle" },
        { name: "Salt" },
      ];

      const depletions = {
        "Chicken Breast": "all" as const,
        Broccoli: "still_have" as const,
        "Olive Oil": "unsure" as const,
      };

      const updated = reconcileRescueDepletion(pantry, depletions);

      assert.strictEqual(
        updated.some((p) => p.name === "Chicken Breast"),
        false,
        "Chicken Breast should be deducted",
      );
      assert.strictEqual(
        updated.some((p) => p.name === "Broccoli"),
        true,
        "Broccoli should be preserved",
      );
      assert.strictEqual(
        updated.some((p) => p.name === "Olive Oil"),
        true,
        "Olive Oil should be preserved",
      );
      assert.strictEqual(
        updated.some((p) => p.name === "Salt"),
        true,
        "Salt should be preserved",
      );
      assert.strictEqual(updated.length, 3);
    });
  });

  // =========================================================================
  // Section 5: Scenario C Condiment-Only Gate & Edge Cases (Adversarial)
  // =========================================================================
  describe("Section 5: Scenario C Condiment Gate & Edge Cases", () => {
    test("Condiments only: Soy Sauce + Mustard -> BLOCKED", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Soy Sauce", "Mustard"],
      });
      assert.strictEqual(res.preflightGate.gate, "BLOCKED");
      assert.strictEqual(res.preflightGate.badgeText, "🔴 BLOCKED");
    });

    test("Condiments only: Ketchup + Hot Sauce + Mayonnaise -> BLOCKED", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Ketchup", "Hot Sauce", "Mayonnaise"],
      });
      assert.strictEqual(res.preflightGate.gate, "BLOCKED");
      assert.strictEqual(res.preflightGate.badgeText, "🔴 BLOCKED");
    });

    test("Condiments only: Mustard + Mayonnaise + Ketchup + Relish -> BLOCKED", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Mustard", "Mayonnaise", "Ketchup", "Relish"],
      });
      assert.strictEqual(res.preflightGate.gate, "BLOCKED");
      assert.strictEqual(res.preflightGate.badgeText, "🔴 BLOCKED");
    });

    test("Condiments only: Vinegar + Olive Oil + Black Pepper -> BLOCKED", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Vinegar", "Olive Oil", "Black Pepper"],
      });
      assert.strictEqual(res.preflightGate.gate, "BLOCKED");
      assert.strictEqual(res.preflightGate.badgeText, "🔴 BLOCKED");
    });

    test("Condiments only: Salt + Pepper -> BLOCKED", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Salt", "Pepper"],
      });
      assert.strictEqual(res.preflightGate.gate, "BLOCKED");
      assert.strictEqual(res.preflightGate.badgeText, "🔴 BLOCKED");
    });

    test("Condiments only: Mustard + Onion Powder -> BLOCKED", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Mustard", "Onion Powder"],
      });
      assert.strictEqual(res.preflightGate.gate, "BLOCKED");
      assert.strictEqual(res.preflightGate.badgeText, "🔴 BLOCKED");
    });

    test("Empty intake generates BLOCKED preflight gate without crash", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: [],
        voiceTranscript: "",
      });
      assert.strictEqual(res.preflightGate.gate, "BLOCKED");
      assert.strictEqual(res.preflightGate.badgeText, "🔴 BLOCKED");
    });

    test("Punctuation-only intake empirical check", () => {
      const parsed = parseVoiceTranscriptLocally("...,,,;;;");
      console.log(
        `[CHALLENGE DIAGNOSTIC] parseVoiceTranscriptLocally('...,,,;;;') returned:`,
        JSON.stringify(parsed),
      );
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: [],
        voiceTranscript: "...,,,;;;",
      });
      console.log(
        `[CHALLENGE DIAGNOSTIC] Result gate for punctuation transcript: ${res.preflightGate.gate}, title: ${res.recipe.title}`,
      );
    });
  });
});
