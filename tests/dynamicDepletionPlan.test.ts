import test, { describe, beforeEach } from "node:test";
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
  parseQuantity,
  subtractQuantities,
  calculateUpdatedPantry,
  resolveRecipePortion,
} from "@/utils/quantityDeduction";
import { auditPlanFeasibility, replanNight, fridgePlanService } from "@/services/fridgePlanService";
import { LocalRepository } from "@/services/localRepository";
import type { PantryItem, DishConcept, TierData } from "@/lib/moodbite/types";
import type { ThreeNightPlan } from "@/lib/moodbite/fridgePlanTypes";
import { createInitialCookSession } from "@/lib/moodbite/cookSessionEngine";

function buildTestDish(
  title: string,
  ingredients: Array<{ name: string; amount: string }>,
): DishConcept {
  const basicTier: TierData = {
    id: "basic",
    title,
    badge: "Balanced",
    description: `A delicious ${title}`,
    timeMinutes: 20,
    timeEstimate: "20 min",
    keyTechnique: "Pan-sear",
    equipment: ["Stovetop"],
    ingredients: ingredients.map((ing) => ({
      name: ing.name,
      amount: ing.amount,
      status: "HAVE",
      substitutes: [],
    })),
    steps: [{ stepNumber: 1, instruction: `Cook ${title}` }],
  };

  return {
    title,
    subtitle: `Fresh ${title}`,
    archetype: "pan-sear",
    servings: 2,
    vibeTags: ["quick"],
    tiers: {
      lazy: { ...basicTier, id: "lazy" },
      basic: basicTier,
      chef: { ...basicTier, id: "chef" },
    },
  };
}

describe("Dynamic Depletion & Adaptive 3-Night Plan", () => {
  beforeEach(() => {
    store.clear();
    fridgePlanService.clearActivePlan();
  });

  describe("Quantity Math & Deduction Parsing", () => {
    test("correctly parses quantity strings with varied units and fractions", () => {
      const g = parseQuantity("500g");
      assert.strictEqual(g?.value, 500);
      assert.strictEqual(g?.unit, "g");
      assert.strictEqual(g?.dimension, "weight");

      const kg = parseQuantity("1.5 kg");
      assert.strictEqual(kg?.value, 1.5);
      assert.strictEqual(kg?.unit, "kg");
      assert.strictEqual(kg?.normalizedValue, 1500);

      const ml = parseQuantity("250 ml");
      assert.strictEqual(ml?.value, 250);
      assert.strictEqual(ml?.unit, "ml");

      const l = parseQuantity("2 L");
      assert.strictEqual(l?.value, 2);
      assert.strictEqual(l?.unit, "l");
      assert.strictEqual(l?.normalizedValue, 2000);

      const pcs = parseQuantity("4 pcs");
      assert.strictEqual(pcs?.value, 4);
      assert.strictEqual(pcs?.unit, "pcs");

      const tbsp = parseQuantity("3 tbsp");
      assert.strictEqual(tbsp?.value, 3);
      assert.strictEqual(tbsp?.unit, "tbsp");

      const cup = parseQuantity("1/2 cup");
      assert.strictEqual(cup?.value, 0.5);
      assert.strictEqual(cup?.unit, "cup");

      const vague = parseQuantity("just a pinch");
      assert.strictEqual(vague, null);
    });

    test("subtracts quantities with identical units", () => {
      const res = subtractQuantities("500g", "250g");
      assert.strictEqual(res.remainingAmountStr, "250g");
      assert.strictEqual(res.isDepleted, false);
      assert.strictEqual(res.parsed, true);
    });

    test("subtracts quantities across compatible metric units (kg -> g, l -> ml)", () => {
      const kgToG = subtractQuantities("1kg", "300g");
      assert.strictEqual(kgToG.remainingAmountStr, "700g");
      assert.strictEqual(kgToG.isDepleted, false);

      const lToMl = subtractQuantities("1.5l", "500ml");
      assert.strictEqual(lToMl.remainingAmountStr, "1 L");
      assert.strictEqual(lToMl.isDepleted, false);

      const mlToL = subtractQuantities("500ml", "200ml");
      assert.strictEqual(mlToL.remainingAmountStr, "300ml");
      assert.strictEqual(mlToL.isDepleted, false);
    });

    test("correctly flags exhaustion when used amount equals or exceeds initial amount", () => {
      const exact = subtractQuantities("300g", "300g");
      assert.strictEqual(exact.isDepleted, true);
      assert.strictEqual(exact.remainingAmountStr, "0");

      const exceeded = subtractQuantities("200g", "350g");
      assert.strictEqual(exceeded.isDepleted, true);
      assert.strictEqual(exceeded.remainingAmountStr, "0");
    });

    test("safely handles unmeasured or non-matching units without corrupting data", () => {
      const unmeasured = subtractQuantities("a bunch", "50g");
      assert.strictEqual(unmeasured.remainingAmountStr, "a bunch");
      assert.strictEqual(unmeasured.parsed, false);
      assert.strictEqual(unmeasured.isDepleted, false);
    });

    test("resolveRecipePortion caps portion to available stock and prevents package inflation", () => {
      // Surplus stock in pantry: recipe calls for 300g, user has 900g -> returns 300g (never inflates to 900g)
      assert.strictEqual(resolveRecipePortion("300g", "900g"), "300g");

      // Deficit stock in pantry: recipe calls for 300g, user only has 180g -> caps to 180g
      assert.strictEqual(resolveRecipePortion("300g", "180g"), "180g");

      // Carb portioning: recipe calls for 250g, user has 600g -> returns 250g
      assert.strictEqual(resolveRecipePortion("250g", "600g"), "250g");

      // Count items: recipe calls for 2 pcs, user has 1 pc -> caps to 1 pc
      assert.strictEqual(resolveRecipePortion("2 pcs", "1 pc"), "1 pc");

      // Count items: recipe calls for 2 pcs, user has 6 pcs -> returns 2 pcs
      assert.strictEqual(resolveRecipePortion("2 pcs", "6 pcs"), "2 pcs");
    });
  });

  describe("Pantry Depletion Calculations (calculateUpdatedPantry)", () => {
    const pantry: PantryItem[] = [
      { name: "Chicken Breast", amount: "500g" },
      { name: "Broccoli", amount: "2 heads" },
      { name: "Olive Oil", amount: "500ml" },
      { name: "Garlic", amount: "1 bulb" },
    ];

    test("deducts specific ingredient remainder based on custom user quantity", () => {
      const updated = calculateUpdatedPantry(
        pantry,
        [
          { name: "Chicken Breast", amount: "300g" },
          { name: "Broccoli", amount: "1 head" },
        ],
        {
          "Chicken Breast": "200g",
        },
      );

      const chicken = updated.find((i) => i.name === "Chicken Breast");
      assert.ok(chicken);
      assert.strictEqual(chicken?.amount, "200g");
    });

    test("deducts accurately when user specifies custom amount used (e.g. used:300g from 900g)", () => {
      const pantry900: PantryItem[] = [{ name: "Chicken Breast", amount: "900g" }];
      const updated = calculateUpdatedPantry(
        pantry900,
        [{ name: "Chicken Breast", amount: "300g" }],
        {
          "Chicken Breast": "used:300g",
        },
      );

      const chicken = updated.find((i) => i.name === "Chicken Breast");
      assert.ok(chicken);
      // 900g - 300g = 600g remaining
      assert.strictEqual(chicken?.amount, "600g");
    });

    test("completely depletes item when custom amount used equals or exceeds pantry stock", () => {
      const pantry900: PantryItem[] = [{ name: "Chicken Breast", amount: "900g" }];
      const updated = calculateUpdatedPantry(
        pantry900,
        [{ name: "Chicken Breast", amount: "300g" }],
        {
          "Chicken Breast": "used:900g",
        },
      );

      const chicken = updated.find((i) => i.name === "Chicken Breast");
      assert.strictEqual(chicken, undefined);
    });

    test("exhausts items completely when status is 'all' or math yields 0", () => {
      const updated = calculateUpdatedPantry(pantry, [{ name: "Chicken Breast", amount: "500g" }], {
        "Chicken Breast": "all",
      });

      assert.strictEqual(
        updated.some((i) => i.name === "Chicken Breast"),
        false,
      );
      assert.strictEqual(
        updated.some((i) => i.name === "Broccoli"),
        true,
      );
    });

    test("preserves items when status is 'still_have' with automated deduction", () => {
      const updated = calculateUpdatedPantry(pantry, [{ name: "Chicken Breast", amount: "200g" }], {
        "Chicken Breast": "still_have",
      });

      const chicken = updated.find((i) => i.name === "Chicken Breast");
      assert.ok(chicken);
      assert.strictEqual(chicken?.amount, "300g");
    });

    test("halves items when status is 'half'", () => {
      const updated = calculateUpdatedPantry(
        pantry,
        [
          { name: "Chicken Breast", amount: "200g" },
          { name: "Olive Oil", amount: "50ml" },
        ],
        {
          "Chicken Breast": "half",
          "Olive Oil": "half",
        },
      );

      const chicken = updated.find((i) => i.name === "Chicken Breast");
      assert.strictEqual(chicken?.amount, "250g");

      const oil = updated.find((i) => i.name === "Olive Oil");
      assert.strictEqual(oil?.amount, "250ml");
    });
  });

  describe("LocalRepository Dynamic Pantry & Plan Feasibility Sync", () => {
    test("deducts quantities and audits the active plan upon recording session completion", async () => {
      const initialPantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "500g" },
        { name: "Broccoli", amount: "200g" },
        { name: "Rice", amount: "1kg" },
      ];
      await LocalRepository.saveActivePantry(initialPantry);

      const dish1 = buildTestDish("Pan Seared Chicken & Broccoli", [
        { name: "Chicken Breast", amount: "250g" },
        { name: "Broccoli", amount: "200g" },
      ]);
      const dish2 = buildTestDish("Broccoli Rice Bowl", [
        { name: "Broccoli", amount: "100g" },
        { name: "Rice", amount: "150g" },
      ]);
      const dish3 = buildTestDish("Chicken Fried Rice", [
        { name: "Chicken Breast", amount: "200g" },
        { name: "Rice", amount: "200g" },
      ]);

      const plan: ThreeNightPlan = {
        id: "plan-test-1",
        createdAt: new Date().toISOString(),
        pantryItemsSnapshot: initialPantry,
        vibe: "Zero-Waste Comfort",
        nights: [
          {
            nightNumber: 1,
            archetype: "Crisp & Fresh",
            dish: dish1,
            timeMinutes: 25,
            rolloverNote: "Keep leftover chicken for Night 2 soup",
            ingredientsUsed: ["Chicken Breast", "Broccoli"],
            isCompleted: false,
          },
          {
            nightNumber: 2,
            archetype: "Warm & Cozy",
            dish: dish2,
            timeMinutes: 25,
            rolloverNote: "Rice pairs well with surviving stock",
            ingredientsUsed: ["Broccoli", "Rice"],
            isCompleted: false,
          },
          {
            nightNumber: 3,
            archetype: "Hearty",
            dish: dish3,
            timeMinutes: 20,
            rolloverNote: "Finish off pantry",
            ingredientsUsed: ["Chicken Breast", "Rice"],
            isCompleted: false,
          },
        ],
        depletionPercent: 0,
        perishablesExhausted: [],
        status: "in_progress",
        activeNightIndex: 0,
      };
      await LocalRepository.saveActivePlan(plan);

      // Initialize session linked to plan
      const session = createInitialCookSession({
        id: "session-1",
        activePlan: plan,
        activeNightIndex: 0,
        dishSnapshot: plan.nights[0]?.dish,
      });
      await LocalRepository.saveCookSession(session);

      // Record Night 1 completion:
      // Chicken: 250g custom remaining
      // Broccoli: all used (exhausted)
      const result = await LocalRepository.recordSessionComplete("session-1", {
        recipeIngredients: [
          { name: "Chicken Breast", amount: "250g" },
          { name: "Broccoli", amount: "200g" },
        ],
        depletions: {
          "Chicken Breast": "250g",
          Broccoli: "all",
        },
      });

      // Verify pantry was updated
      const updatedPantry = result.updatedPantry;
      const chicken = updatedPantry.find((i) => i.name === "Chicken Breast");
      const broccoli = updatedPantry.find((i) => i.name === "Broccoli");
      assert.strictEqual(chicken?.amount, "250g");
      assert.strictEqual(broccoli, undefined); // Broccoli was completely exhausted

      // Verify active plan feasibility was audited
      const updatedPlan = result.updatedPlan;
      assert.ok(updatedPlan);
      assert.strictEqual(updatedPlan!.nights[0]!.isCompleted, true);

      // Night 2 needed Broccoli (which is now gone!), so Night 2 should be flagged depleted_early
      const night2 = updatedPlan!.nights[1];
      assert.strictEqual(night2?.feasibilityStatus, "depleted_early");
      assert.ok(night2?.missingIngredients?.includes("Broccoli"));

      // Night 3 needs Chicken Breast and Rice (both still in pantry), so Night 3 should be ready
      const night3 = updatedPlan!.nights[2];
      assert.strictEqual(night3?.feasibilityStatus, "ready");
    });
  });

  describe("Dynamic Night Re-planning (replanNight)", () => {
    test("successfully replans a depleted night using surviving inventory", async () => {
      const survivingPantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "250g" },
        { name: "Rice", amount: "800g" },
        { name: "Eggs", amount: "4 pcs" },
      ];
      await LocalRepository.saveActivePantry(survivingPantry);

      const d1 = buildTestDish("Dish 1", []);
      const d2 = buildTestDish("Old Broccoli Bowl", [{ name: "Broccoli", amount: "100g" }]);
      const d3 = buildTestDish("Dish 3", []);

      const plan: ThreeNightPlan = {
        id: "plan-test-2",
        createdAt: new Date().toISOString(),
        pantryItemsSnapshot: survivingPantry,
        vibe: "Zero-Waste Comfort",
        nights: [
          {
            nightNumber: 1,
            archetype: "Crisp",
            dish: d1,
            timeMinutes: 20,
            rolloverNote: "",
            ingredientsUsed: [],
            isCompleted: true,
          },
          {
            nightNumber: 2,
            archetype: "Warm",
            dish: d2,
            timeMinutes: 20,
            rolloverNote: "",
            ingredientsUsed: ["Broccoli"],
            isCompleted: false,
            feasibilityStatus: "depleted_early",
            missingIngredients: ["Broccoli"],
          },
          {
            nightNumber: 3,
            archetype: "Hearty",
            dish: d3,
            timeMinutes: 20,
            rolloverNote: "",
            ingredientsUsed: [],
            isCompleted: false,
            feasibilityStatus: "ready",
          },
        ],
        depletionPercent: 33,
        perishablesExhausted: ["Broccoli"],
        status: "in_progress",
        activeNightIndex: 1,
      };
      await LocalRepository.saveActivePlan(plan);

      // Re-plan Night 2 with surviving pantry (mock offline network to ensure deterministic local test execution)
      const originalFetch = globalThis.fetch;
      globalThis.fetch = async () => {
        throw new Error("Simulated offline/network timeout");
      };
      try {
        const replanned = await replanNight(2, survivingPantry, "comfort", 2, ["Stovetop"]);
        assert.ok(replanned);

        const newNight2 = replanned?.nights[1];
        assert.strictEqual(newNight2?.nightNumber, 2);
        assert.strictEqual(newNight2?.feasibilityStatus, "ready");
        assert.deepStrictEqual(newNight2?.missingIngredients, []);
        assert.ok(newNight2?.dish.title);

        // The new dish must NOT rely on the missing Broccoli!
        const mentionsBroccoli = (newNight2?.dish.tiers?.basic?.ingredients || []).some((ing) =>
          ing.name.toLowerCase().includes("broccoli"),
        );
        assert.strictEqual(mentionsBroccoli, false);

        // It must be saved in LocalRepository
        const storedPlan = LocalRepository.getActivePlanSync();
        assert.strictEqual(storedPlan?.nights[1]?.feasibilityStatus, "ready");
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  });
});
