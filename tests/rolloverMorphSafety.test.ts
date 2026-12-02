import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { DishConcept, PantryItem, TierData } from "@/lib/moodbite/types";
import type { ThreeNightPlan } from "@/lib/moodbite/fridgePlanTypes";
import {
  detectBatchableRolloverCandidate,
  applyDoubleBaseRolloverToDish,
  removeDoubleBaseRolloverFromDish,
  createRolloverPantryItem,
  validateRolloverItemSafety,
  generateEightMinuteMorphDish,
  applyRolloverMorphToPlan,
} from "@/lib/moodbite/rolloverMorphEngine";
import { auditAndReconcileDish, getHardGateStatus } from "@/lib/moodbite/pantryPreflightEngine";

function buildMockTier(
  id: "lazy" | "basic" | "chef",
  proteinName: string,
  proteinAmount: string,
): TierData {
  return {
    id,
    title: `${id.toUpperCase()} Skillet`,
    badge: id.toUpperCase(),
    description: "Test tier",
    timeMinutes: 20,
    timeEstimate: "20m",
    equipment: ["Stovetop"],
    keyTechnique: "Pan-sear & pan-sauce",
    ingredients: [
      { name: proteinName, amount: proteinAmount, status: "HAVE", substitutes: [] },
      { name: "Garlic", amount: "3 cloves", status: "HAVE", substitutes: [] },
      { name: "Spinach", amount: "100g", status: "HAVE", substitutes: [] },
      { name: "Cooking Oil", amount: "1 tbsp", status: "ASSUMED_STAPLE", substitutes: [] },
    ],
    steps: [
      {
        stepNumber: 1,
        instruction: `Pat ${proteinName} dry and season with salt and pepper.`,
        timerSeconds: 60,
      },
      {
        stepNumber: 2,
        instruction: `Sear ${proteinName} in hot oil over medium-high heat until cooked through.`,
        timerSeconds: 360,
      },
      {
        stepNumber: 3,
        instruction: `Deglaze pan and stir in garlic butter herb sauce, tossing to coat evenly.`,
        timerSeconds: 120,
      },
      {
        stepNumber: 4,
        instruction: `Fold in spinach until wilted and serve immediately.`,
        timerSeconds: 60,
      },
    ],
  };
}

function buildMockDish(
  proteinName: string = "Chicken Breast",
  proteinAmount: string = "350g",
): DishConcept {
  return {
    id: "test_dish_1",
    title: "Garlic Herb Pan-Seared Skillet",
    flavorProfile: "herb-garlic",
    vibeTags: ["Savory"],
    archetype: "pan-sear",
    servings: 2,
    tiers: {
      lazy: buildMockTier("lazy", proteinName, proteinAmount),
      basic: buildMockTier("basic", proteinName, proteinAmount),
      chef: buildMockTier("chef", proteinName, proteinAmount),
    },
  };
}

describe('Phase 2 Moat: "Cook Once, Morph Twice" Rollover Architecture', () => {
  it("1. Detects batchable proteins, flags >600g pan-crowding physics, and strictly excludes delicate seafood", () => {
    const chickenDish = buildMockDish("Chicken Breast", "350g");
    const pantry: PantryItem[] = [
      { name: "Chicken Breast", amount: "800g" },
      { name: "Garlic", amount: "1 bulb" },
      { name: "Spinach", amount: "200g" },
    ];

    const candidate = detectBatchableRolloverCandidate(chickenDish, pantry);
    assert.ok(candidate, "Expected Chicken Breast to be batchable");
    assert.equal(candidate.doubledAmount, "700g");
    assert.equal(candidate.reservedCookedName, "Cooked Chicken Breast");
    assert.equal(
      candidate.panCrowdingBatched,
      true,
      "700g doubled protein must trigger 2-batch sear warning",
    );

    const salmonDish = buildMockDish("Salmon Fillet", "300g");
    const salmonPantry: PantryItem[] = [{ name: "Salmon Fillet", amount: "700g" }];
    const seafoodCandidate = detectBatchableRolloverCandidate(salmonDish, salmonPantry);
    assert.equal(
      seafoodCandidate,
      null,
      "Delicate seafood must never be offered for rollover reheating",
    );
  });

  it("2. Doubles base ingredient, injects neutral reserve step strictly BEFORE saucing, and reverts cleanly", () => {
    const baseDish = buildMockDish("Chicken Breast", "350g");
    const pantry: PantryItem[] = [{ name: "Chicken Breast", amount: "800g" }];

    const staged = applyDoubleBaseRolloverToDish(baseDish, pantry);
    assert.ok(staged.rolloverStaging, "rolloverStaging metadata should be populated");
    assert.equal(staged.tiers.basic.ingredients[0]?.amount, "700g");

    const basicSteps = staged.tiers.basic.steps;
    const reserveIdx = basicSteps.findIndex((s) => s.isRolloverReserve === true);
    const sauceIdx = basicSteps.findIndex(
      (s) => /deglaze|sauce/i.test(s.instruction) && !s.isRolloverReserve,
    );
    const searIdx = basicSteps.findIndex((s) => /sear chicken breast/i.test(s.instruction));

    assert.ok(reserveIdx > searIdx, "Reserve step must occur AFTER base cooking");
    assert.ok(reserveIdx < sauceIdx, "Reserve step must occur STRICTLY BEFORE saucing/deglazing");
    assert.match(basicSteps[searIdx]!.instruction, /2 quick batches/i);

    const reverted = removeDoubleBaseRolloverFromDish(staged);
    assert.equal(reverted.rolloverStaging, undefined);
    assert.equal(reverted.tiers.basic.ingredients[0]?.amount, "350g");
    assert.equal(
      reverted.tiers.basic.steps.some((s) => s.isRolloverReserve),
      false,
    );
  });

  it("3. Synthesizes 8–10m contrasting Morph Dish with mandatory 74°C / 165°F REHEAT_SAFETY_GATE across ALL 3 tiers", () => {
    const now = Date.now();
    const stagingDish = applyDoubleBaseRolloverToDish(buildMockDish("Chicken Breast", "250g"), [
      { name: "Chicken Breast", amount: "600g" },
    ]);
    const rolloverItem = createRolloverPantryItem(
      stagingDish.rolloverStaging!,
      stagingDish.title,
      now - 20 * 3_600_000, // Cooked 20h ago (well inside 72h limit)
    );

    const pantry: PantryItem[] = [
      rolloverItem,
      { name: "Bell Pepper", amount: "1 pc" },
      { name: "Spinach", amount: "100g" },
    ];

    const morphDish = generateEightMinuteMorphDish(rolloverItem, pantry, 2, ["Stovetop"], now);
    assert.equal(
      morphDish.flavorProfile,
      "soy-ginger",
      "Should contrast against herb-garlic Night 1",
    );
    assert.equal(morphDish.tiers.lazy.timeMinutes, 8);
    assert.ok(morphDish.tiers.chef.timeMinutes <= 10);

    for (const tierKey of ["lazy", "basic", "chef"] as const) {
      const tier = morphDish.tiers[tierKey];
      const reheatStep = tier.steps.find((s) => s.safetyGate?.hazard === "reheating");
      assert.ok(reheatStep, `Expected reheating safetyGate in ${tierKey} tier`);
      assert.equal(reheatStep.safetyGate?.targetCelsius, 74);
      assert.equal(reheatStep.safetyGate?.targetFahrenheit, 165);
      assert.equal(reheatStep.safetyGate?.blocking, true);
    }

    // Reconcile through pantryPreflightEngine: should PASS and NOT misclassify "Cooked Chicken Breast" as raw cross-contamination
    const { preflight } = auditAndReconcileDish(morphDish, pantry, "staples", ["Stovetop"]);
    assert.equal(preflight.status, "PASS");
    assert.equal(
      preflight.safetyChecks.some((c) => c.appliesTo === "cross_contamination"),
      false,
      "Cooked rollover protein should not trigger raw meat cross-contamination warning",
    );
    assert.equal(
      preflight.safetyChecks.some((c) => c.appliesTo === "reheating"),
      true,
      "Reheating safety check must be retained through preflight reconciliation",
    );
  });

  it("4. Hard-blocks expired cooked_rollover items (>72h USDA safety limit) in preflight and hard gate", () => {
    const now = Date.now();
    const expiredRollover: PantryItem = {
      name: "Cooked Chicken Breast",
      amount: "250g",
      itemState: "cooked_rollover",
      addedAt: new Date(now - 75 * 3_600_000).toISOString(),
      cookedAt: new Date(now - 75 * 3_600_000).toISOString(),
      expiresAt: new Date(now - 3 * 3_600_000).toISOString(),
      sourceDishTitle: "Garlic Herb Skillet",
    };

    const safety = validateRolloverItemSafety(expiredRollover, now);
    assert.equal(safety.safe, false);
    assert.match(safety.reason || "", /72-Hour/i);

    const morphDish = generateEightMinuteMorphDish(
      expiredRollover,
      [expiredRollover],
      2,
      ["Stovetop"],
      now,
    );
    assert.equal(morphDish.preflight?.status, "BLOCKED");

    const hardGate = getHardGateStatus(morphDish, "lazy", [expiredRollover], "staples", []);
    assert.equal(hardGate.gate, "BLOCKED");
    assert.match(hardGate.headline, /Expired Cooked Rollover/i);
  });

  it("5. Chains Night 1 (2x Base) -> Night 2 (8m Contrasting Morph) inside a 3-Night Fridge Plan", () => {
    const pantry: PantryItem[] = [
      { name: "Chicken Breast", amount: "700g" },
      { name: "Spinach", amount: "200g" },
      { name: "Potatoes", amount: "500g" },
    ];
    const mockPlan: ThreeNightPlan = {
      id: "plan_morph_1",
      createdAt: new Date().toISOString(),
      pantryItemsSnapshot: pantry,
      vibe: "Balanced",
      nights: [
        {
          nightNumber: 1,
          dish: buildMockDish("Chicken Breast", "250g"),
          timeMinutes: 20,
          archetype: "pan-sear",
          rolloverNote: "Night 1 dinner",
          ingredientsUsed: ["Chicken Breast", "Spinach"],
          portionDetails: [{ name: "Chicken Breast", amount: "250g" }],
          isCompleted: false,
        },
        {
          nightNumber: 2,
          dish: buildMockDish("Chicken Breast", "250g"),
          timeMinutes: 22,
          archetype: "braise",
          rolloverNote: "Night 2 dinner",
          ingredientsUsed: ["Chicken Breast"],
          isCompleted: false,
        },
        {
          nightNumber: 3,
          dish: buildMockDish("Potatoes", "400g"),
          timeMinutes: 25,
          archetype: "hash",
          rolloverNote: "Night 3 dinner",
          ingredientsUsed: ["Potatoes"],
          isCompleted: false,
        },
      ],
      perishablesExhausted: ["Chicken Breast", "Spinach", "Potatoes"],
      depletionPercent: 100,
      activeNightIndex: 0,
      status: "in_progress",
    };

    const morphedPlan = applyRolloverMorphToPlan(mockPlan, pantry);
    assert.equal(morphedPlan.rolloverMorphEnabled, true);
    assert.equal(
      morphedPlan.nights[0]?.producesRollover?.reservedCookedName,
      "Cooked Chicken Breast",
    );
    assert.equal(morphedPlan.nights[1]?.timeMinutes, 8);
    assert.equal(morphedPlan.nights[1]?.consumesRollover?.fromNight, 1);
    assert.ok(
      morphedPlan.nights[1]?.dish.tiers.lazy.steps.some(
        (s) => s.safetyGate?.hazard === "reheating",
      ),
    );
  });
});
