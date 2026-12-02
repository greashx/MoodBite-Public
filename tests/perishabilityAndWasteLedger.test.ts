import test, { describe, beforeEach } from "node:test";
import assert from "node:assert";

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
  classifyShelfLifeBucket,
  assessItemPerishability,
  computeUrgencyWeightedPortions,
  cycleFreshnessModifier,
  evaluatePeakRescueNudge,
  dismissPeakRescueNudgeForToday,
} from "../src/lib/moodbite/perishabilityEngine";
import {
  estimateCookRescueValue,
  formatRescuedCurrency,
  formatRescuedWeight,
  recordWasteLedgerCook,
  getWasteLedgerSummary,
  clearWasteLedger,
} from "../src/lib/moodbite/wasteLedgerEngine";
import { getFallbackThreeNightPlan } from "../src/services/fridgePlanService";
import type { PantryItem } from "../src/lib/moodbite/types";

describe("Phase 1 Moat: Biological Decay Curves & Money Rescued Ledger", () => {
  beforeEach(() => {
    store.clear();
    clearWasteLedger();
  });

  test("1. Classifies English, Russian, and German ingredients into accurate biological shelf-life buckets", () => {
    assert.strictEqual(classifyShelfLifeBucket("Salmon"), "critical_48h");
    assert.strictEqual(classifyShelfLifeBucket("Лосось"), "critical_48h");
    assert.strictEqual(classifyShelfLifeBucket("Lachs"), "critical_48h");
    assert.strictEqual(classifyShelfLifeBucket("Cilantro"), "critical_48h");

    // Canned fish should be shelf-stable hardy, not raw 48h critical!
    assert.strictEqual(classifyShelfLifeBucket("Canned Tuna"), "hardy_14d");

    assert.strictEqual(classifyShelfLifeBucket("Spinach"), "high_4d");
    assert.strictEqual(classifyShelfLifeBucket("Chicken Breast"), "high_4d");

    assert.strictEqual(classifyShelfLifeBucket("Potatoes"), "hardy_14d");
    assert.strictEqual(classifyShelfLifeBucket("Cabbage"), "hardy_14d");
  });

  test("2. Evaluates urgency curves, frozen 10x extension, use_tonight pin, and 72h rollover expiry", () => {
    const now = Date.parse("2026-11-03T18:00:00Z");

    const frozenShrimp: PantryItem = {
      name: "Shrimp",
      amount: "300g",
      freshness: "frozen",
      addedAt: "2026-11-01T18:00:00Z",
    };
    const frozenAssess = assessItemPerishability(frozenShrimp, now);
    assert.strictEqual(frozenAssess.badgeType, "frozen");
    assert.ok(frozenAssess.urgencyScore <= 0.15, "Frozen items must remain low urgency");

    const tonightSpinach: PantryItem = {
      name: "Spinach",
      amount: "150g",
      freshness: "use_tonight",
    };
    assert.strictEqual(assessItemPerishability(tonightSpinach, now).urgencyScore, 1.0);

    const expiredRollover: PantryItem = {
      name: "Seared Chicken (Cooked)",
      amount: "200g",
      itemState: "cooked_rollover",
      cookedAt: "2026-10-30T12:00:00Z",
      expiresAt: "2026-11-02T12:00:00Z",
    };
    const expAssess = assessItemPerishability(expiredRollover, now);
    assert.strictEqual(expAssess.isExpiredRollover, true);
    assert.strictEqual(expAssess.badgeType, "expired_rollover");

    assert.strictEqual(cycleFreshnessModifier(undefined), "use_tonight");
    assert.strictEqual(cycleFreshnessModifier("use_tonight"), "frozen");
    assert.strictEqual(cycleFreshnessModifier("frozen"), "fresh");
  });

  test("3. Routes critical 48h items 100% to Night 1 while holding hardy stock for Nights 2 & 3", () => {
    const mixedPantry: PantryItem[] = [
      { name: "Salmon", amount: "300g" },
      { name: "Cilantro", amount: "1 bunch" },
      { name: "Chicken Breast", amount: "400g" },
      { name: "Chickpeas", amount: "400g" },
      { name: "Potatoes", amount: "600g" },
    ];

    const routed = computeUrgencyWeightedPortions(mixedPantry);
    assert.strictEqual(routed.hasUrgencyRouting, true);
    assert.ok(routed.urgentNight1Items.includes("Salmon"));
    assert.ok(routed.urgentNight1Items.includes("Cilantro"));

    // Salmon must be 100% consumed on Night 1 and absent from Night 2 & Night 3!
    assert.strictEqual(routed.night1Portions.find((p) => p.name === "Salmon")?.amount, "300g");
    assert.strictEqual(
      routed.night2Portions.find((p) => p.name === "Salmon"),
      undefined,
    );
    assert.strictEqual(
      routed.night3Portions.find((p) => p.name === "Salmon"),
      undefined,
    );

    // Fallback 3-night plan honors urgency routing
    const plan = getFallbackThreeNightPlan(mixedPantry, "Zero-Waste", 2, ["Stovetop"]);
    assert.ok(plan.nights[0]?.ingredientsUsed.includes("Salmon"));
    assert.ok(!plan.nights[2]?.ingredientsUsed.includes("Salmon"));
    assert.ok(plan.nights[2]?.ingredientsUsed.includes("Potatoes"));
  });

  test("4. Waste Ledger excludes assumed staples, computes realistic value, and formats USD/EUR/RUB/GBP", () => {
    const estimate = estimateCookRescueValue(
      [
        { name: "Salmon", amount: "300g", status: "HAVE" },
        { name: "Spinach", amount: "150g", status: "HAVE" },
        { name: "Salt", amount: "1 tsp", status: "ASSUMED_STAPLE" },
        { name: "Olive Oil", amount: "2 tbsp", status: "HAVE" },
        { name: "Water", amount: "200ml", status: "HAVE" },
      ],
      {
        Salmon: "recipe",
        Spinach: "recipe",
        Salt: "recipe",
        "Olive Oil": "recipe",
        Water: "recipe",
      },
      [
        { name: "Salmon", amount: "300g" },
        { name: "Spinach", amount: "150g" },
      ],
    );

    assert.strictEqual(estimate.gramsRescued, 450);
    assert.ok(estimate.valueSavedUsd >= 6.5 && estimate.valueSavedUsd <= 8.0);
    assert.deepStrictEqual(estimate.rescuedItems, ["Salmon", "Spinach"]);

    // Regional currency formatting
    assert.ok(formatRescuedCurrency(10, "en", "auto").startsWith("$10.00"));
    assert.ok(formatRescuedCurrency(10, "de", "auto").includes("€"));
    assert.ok(formatRescuedCurrency(10, "ru", "auto").includes("₽"));
    assert.strictEqual(formatRescuedCurrency(10, "en", "GBP"), "£7.90");
    assert.strictEqual(formatRescuedWeight(1450, "en"), "1.5 kg");

    recordWasteLedgerCook("Crispy Pan Salmon", estimate, "2026-11-03T19:00:00Z");
    const summary = getWasteLedgerSummary(new Date("2026-11-15T12:00:00Z"));
    assert.strictEqual(summary.monthMealsCount, 1);
    assert.strictEqual(summary.monthGramsRescued, 450);
    assert.strictEqual(summary.monthHighUrgencySaved, 1);
  });

  test("5. 5:30 PM Peak-Window nudge triggers once during dinner window and respects dismissal", () => {
    const pantry: PantryItem[] = [{ name: "Shrimp", amount: "250g" }];
    const evening = new Date("2026-11-03T17:45:00");
    const morning = new Date("2026-11-03T09:15:00");

    assert.strictEqual(evaluatePeakRescueNudge(pantry, morning).shouldTrigger, false);
    const nudge = evaluatePeakRescueNudge(pantry, evening);
    assert.strictEqual(nudge.shouldTrigger, true);
    assert.ok(nudge.headline.includes("Shrimp"));

    dismissPeakRescueNudgeForToday(evening);
    assert.strictEqual(evaluatePeakRescueNudge(pantry, evening).shouldTrigger, false);
  });
});
