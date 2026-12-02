import test, { describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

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

import { replanNight, fridgePlanService } from "@/services/fridgePlanService";
import { LocalRepository } from "@/services/localRepository";
import type { PantryItem, DishConcept, TierData } from "@/lib/moodbite/types";
import type { ThreeNightPlan } from "@/lib/moodbite/fridgePlanTypes";

function createMockDish(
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
    keyTechnique: "Skillet sear",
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
    id: `dish_${title.toLowerCase().replace(/\s+/g, "_")}`,
    title,
    subtitle: `Fresh ${title}`,
    archetype: "pan-sear",
    servings: 2,
    vibeTags: ["quick", "zero-waste"],
    tiers: {
      lazy: { ...basicTier, id: "lazy", timeMinutes: 15 },
      basic: basicTier,
      chef: { ...basicTier, id: "chef", timeMinutes: 30 },
    },
  };
}

describe("multiNightPlanQuality: Replan, Ghost Portions, Feasibility & Jump Tabs", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    store.clear();
    fridgePlanService.clearActivePlan();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  function setupBaselinePlan(): ThreeNightPlan {
    const d1 = createMockDish("Night 1 Pan-Seared Chicken", [
      { name: "Chicken Breast", amount: "330g" },
      { name: "Broccoli", amount: "150g" },
    ]);
    const d2 = createMockDish("Night 2 Herb Butter Chicken", [
      { name: "Chicken Breast", amount: "330g" },
      { name: "Broccoli", amount: "75g" },
      { name: "Garlic", amount: "2 cloves" },
    ]);
    const d3 = createMockDish("Night 3 Chicken Finale", [
      { name: "Chicken Breast", amount: "340g" },
      { name: "Rice", amount: "200g" },
    ]);

    const plan: ThreeNightPlan = {
      id: "plan-quality-test-1",
      createdAt: new Date().toISOString(),
      pantryItemsSnapshot: [
        { name: "Chicken Breast", amount: "1 kg" },
        { name: "Broccoli", amount: "300g" },
        { name: "Rice", amount: "500g" },
      ],
      vibe: "Zero-Waste Comfort",
      energyLevel: "basic",
      equipment: ["Stovetop"],
      nights: [
        {
          nightNumber: 1,
          dish: d1,
          timeMinutes: 20,
          archetype: "glazed-skillet",
          rolloverNote: "Cook 1/3 chicken tonight.",
          ingredientsUsed: ["Chicken Breast", "Broccoli"],
          portionDetails: [
            { name: "Chicken Breast", amount: "330g" },
            { name: "Broccoli", amount: "150g" },
          ],
          isCompleted: true,
        },
        {
          nightNumber: 2,
          dish: d2,
          timeMinutes: 20,
          archetype: "grain-bowl",
          rolloverNote: "Use second 1/3 chicken; save remaining for Night 3.",
          ingredientsUsed: ["Chicken Breast", "Broccoli", "Garlic"],
          portionDetails: [
            { name: "Chicken Breast", amount: "330g" },
            { name: "Broccoli", amount: "75g" },
          ],
          isCompleted: false,
          feasibilityStatus: "ready",
          missingIngredients: [],
        },
        {
          nightNumber: 3,
          dish: d3,
          timeMinutes: 20,
          archetype: "crispy-hash",
          rolloverNote: "Cook final 1/3 chicken portion.",
          ingredientsUsed: ["Chicken Breast", "Rice"],
          portionDetails: [
            { name: "Chicken Breast", amount: "340g" },
            { name: "Rice", amount: "200g" },
          ],
          isCompleted: false,
          feasibilityStatus: "ready",
          missingIngredients: [],
        },
      ],
      depletionPercent: 33,
      perishablesExhausted: ["Chicken Breast"],
      status: "in_progress",
      activeNightIndex: 1,
    };

    fridgePlanService.saveActivePlan(plan);
    return plan;
  }

  test("1. Ghost Portion Elimination: replanNight clears stale leftovers and maps new portions", async () => {
    setupBaselinePlan();

    // Surviving pantry has Eggs and Jasmine Rice (no chicken, no broccoli)
    const survivingPantry: PantryItem[] = [
      { name: "Eggs", amount: "4 pcs" },
      { name: "Jasmine Rice", amount: "300g" },
      { name: "Scallions", amount: "2 stalks" },
    ];

    // Mock API to return an Egg Fried Rice recipe
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          title: "Golden Egg Fried Rice",
          subtitle: "Savory scallion egg fried rice",
          archetype: "grain-bowl",
          timeMinutes: 15,
          portionDetails: [
            { name: "Eggs", amount: "3 pcs" },
            { name: "Jasmine Rice", amount: "200g" },
            { name: "Scallions", amount: "2 stalks" },
          ],
          tiers: {
            basic: {
              id: "basic",
              title: "Golden Egg Fried Rice",
              timeMinutes: 15,
              ingredients: [
                { name: "Eggs", amount: "3 pcs" },
                { name: "Jasmine Rice", amount: "200g" },
                { name: "Scallions", amount: "2 stalks" },
              ],
              steps: [{ stepNumber: 1, instruction: "Scramble eggs and fold with rice." }],
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    const updatedPlan = await replanNight(2, survivingPantry, "Speedy", 2, ["Stovetop"]);
    assert.ok(updatedPlan);

    const night2 = updatedPlan.nights[1]!;
    assert.strictEqual(night2.dish.title, "Golden Egg Fried Rice");

    // CRITICAL: Old chicken and broccoli portion details MUST NOT persist!
    assert.ok(night2.portionDetails, "portionDetails should be populated");
    const oldChicken = night2.portionDetails?.find((p) => /chicken/i.test(p.name));
    const oldBroccoli = night2.portionDetails?.find((p) => /broccoli/i.test(p.name));
    assert.strictEqual(oldChicken, undefined, "Stale chicken portion must be removed");
    assert.strictEqual(oldBroccoli, undefined, "Stale broccoli portion must be removed");

    // Verify new portions are mapped cleanly
    const eggPortion = night2.portionDetails?.find((p) => /egg/i.test(p.name));
    const ricePortion = night2.portionDetails?.find((p) => /rice/i.test(p.name));
    assert.ok(eggPortion, "Egg portion must be present");
    assert.strictEqual(eggPortion?.amount, "3 pcs");
    assert.ok(ricePortion, "Rice portion must be present");
    assert.strictEqual(ricePortion?.amount, "200g");
  });

  test("2. Feasibility Status & Missing Ingredients: Flags depleted_early when ingredients are absent", async () => {
    setupBaselinePlan();

    // Surviving pantry has ONLY Rice (missing fresh Salmon and Bok Choy)
    const survivingPantry: PantryItem[] = [{ name: "Rice", amount: "250g" }];

    // Mock API returning a dish requiring Salmon Fillet and Bok Choy
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          title: "Seared Salmon & Crisp Bok Choy",
          subtitle: "Glazed salmon bowl",
          archetype: "glazed-skillet",
          tiers: {
            basic: {
              id: "basic",
              title: "Seared Salmon & Crisp Bok Choy",
              timeMinutes: 20,
              ingredients: [
                { name: "Salmon Fillet", amount: "200g" },
                { name: "Bok Choy", amount: "100g" },
                { name: "Rice", amount: "150g" },
              ],
              steps: [{ stepNumber: 1, instruction: "Sear salmon and steam bok choy." }],
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    const updatedPlan = await replanNight(2, survivingPantry, "Healthy", 2, ["Stovetop"]);
    assert.ok(updatedPlan);

    const night2 = updatedPlan.nights[1]!;
    // Feasibility status must NOT be blindly hardcoded to 'ready'!
    assert.strictEqual(night2.feasibilityStatus, "depleted_early");
    assert.ok(
      night2.missingIngredients && night2.missingIngredients.length > 0,
      "missingIngredients must not be empty",
    );
    const hasSalmon = night2.missingIngredients?.some((m) => /salmon/i.test(m));
    const hasBokChoy = night2.missingIngredients?.some((m) => /bok choy/i.test(m));
    assert.ok(hasSalmon, "Missing Salmon Fillet should be identified");
    assert.ok(hasBokChoy, "Missing Bok Choy should be identified");

    // Rice is in pantry, so it should NOT be in missingIngredients
    const hasRice = night2.missingIngredients?.some((m) => /rice/i.test(m));
    assert.strictEqual(hasRice, false, "In-stock Rice must not be in missingIngredients");
  });

  test("3. Feasibility Status: Sets 'ready' and empty missingIngredients when all items are in pantry", async () => {
    setupBaselinePlan();

    const survivingPantry: PantryItem[] = [
      { name: "Tofu", amount: "300g" },
      { name: "Mushrooms", amount: "150g" },
      { name: "Soy Sauce", amount: "2 tbsp" },
    ];

    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          title: "Crispy Sesame Tofu Skillet",
          archetype: "glazed-skillet",
          tiers: {
            basic: {
              id: "basic",
              title: "Crispy Sesame Tofu Skillet",
              timeMinutes: 18,
              ingredients: [
                { name: "Tofu", amount: "300g" },
                { name: "Mushrooms", amount: "150g" },
                { name: "Soy Sauce", amount: "2 tbsp", status: "ASSUMED_STAPLE" },
              ],
              steps: [{ stepNumber: 1, instruction: "Pan-fry tofu cubes." }],
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    const updatedPlan = await replanNight(2, survivingPantry, "Vegetarian", 2, ["Stovetop"]);
    assert.ok(updatedPlan);

    const night2 = updatedPlan.nights[1]!;
    assert.strictEqual(night2.feasibilityStatus, "ready");
    assert.deepStrictEqual(night2.missingIngredients, []);
    assert.strictEqual(night2.dish.title, "Crispy Sesame Tofu Skillet");
  });

  test("4. Offline Fallback & Portion Extraction: Derives portionDetails cleanly from tier ingredients", async () => {
    setupBaselinePlan();

    // Cause fetch to throw so it uses offline fallback template
    globalThis.fetch = async () => {
      throw new Error("Simulated offline/network timeout");
    };

    const survivingPantry: PantryItem[] = [
      { name: "Eggs", amount: "6 pcs" },
      { name: "Potatoes", amount: "400g" },
    ];

    const updatedPlan = await replanNight(2, survivingPantry, "Homestyle", 2, ["Stovetop"]);
    assert.ok(updatedPlan);

    const night2 = updatedPlan.nights[1]!;
    assert.ok(night2.dish.title);
    assert.notStrictEqual(night2.dish.title, "Night 2 Herb Butter Chicken");

    // Stale chicken/broccoli portions must be eliminated
    assert.ok(night2.portionDetails && night2.portionDetails.length > 0);
    const hasChicken = night2.portionDetails?.some((p) => /chicken/i.test(p.name));
    assert.strictEqual(hasChicken, false, "Offline replan must not retain old chicken portion");

    // Reconciled preflight metadata should be attached to dish
    assert.ok(
      night2.dish.preflight,
      "preflight audit should be attached via reconcileDishWithPantry",
    );
  });

  test("5. Dynamic Jump Tab Descriptor: Title reflects newly re-planned dish", async () => {
    setupBaselinePlan();

    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          title: "Speedy Shakshuka Skillet",
          archetype: "glazed-skillet",
          tiers: {
            basic: {
              id: "basic",
              title: "Speedy Shakshuka Skillet",
              timeMinutes: 15,
              ingredients: [{ name: "Eggs", amount: "3 pcs" }],
              steps: [{ stepNumber: 1, instruction: "Poach eggs in spiced sauce." }],
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    const updatedPlan = await replanNight(2, [{ name: "Eggs", amount: "3 pcs" }]);
    assert.ok(updatedPlan);

    // Verify title for jump tab aria-label and tooltip: `Jump to Night 2: [Title]`
    const jumpTabTitle = `Jump to Night 2: ${updatedPlan.nights[1]?.dish?.title || "Dinner"}`;
    assert.strictEqual(jumpTabTitle, "Jump to Night 2: Speedy Shakshuka Skillet");
    assert.ok(
      !jumpTabTitle.includes("Herb Butter Chicken"),
      "Old dish title must not appear in jump tab",
    );
  });

  test("6. Tier Ingredient Portion Derivation: Maps portions when API returns no root portionDetails", async () => {
    setupBaselinePlan();

    // API response without root portionDetails
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          title: "Crispy Garlic Tofu",
          archetype: "pan-sear",
          tiers: {
            basic: {
              id: "basic",
              title: "Crispy Garlic Tofu",
              timeMinutes: 18,
              ingredients: [
                { name: "Firm Tofu", amount: "300g", status: "HAVE" },
                { name: "Soy Sauce", amount: "2 tbsp", status: "ASSUMED_STAPLE" },
              ],
              steps: [{ stepNumber: 1, instruction: "Sear tofu cubes." }],
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    const survivingPantry: PantryItem[] = [{ name: "Firm Tofu", amount: "300g" }];
    const updatedPlan = await replanNight(2, survivingPantry, "Crispy", 2, ["Stovetop"]);
    assert.ok(updatedPlan);

    const night2 = updatedPlan.nights[1]!;
    assert.strictEqual(night2.dish.title, "Crispy Garlic Tofu");
    assert.ok(night2.portionDetails, "portionDetails should be derived from tier ingredients");
    assert.strictEqual(night2.portionDetails.length, 2);
    assert.strictEqual(night2.portionDetails[0]?.name, "Firm Tofu");
    assert.strictEqual(night2.portionDetails[0]?.amount, "300g");

    // Stale chicken must NOT persist
    const oldChicken = night2.portionDetails.find((p) => /chicken/i.test(p.name));
    assert.strictEqual(oldChicken, undefined);
  });

  test("7. Night 1 and Night 3 Re-planning: targetIndex routes properly to any night", async () => {
    setupBaselinePlan();

    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          title: "Finale Veggie Stir-Fry",
          archetype: "toss",
          tiers: {
            basic: {
              id: "basic",
              title: "Finale Veggie Stir-Fry",
              timeMinutes: 12,
              ingredients: [{ name: "Snap Peas", amount: "200g" }],
              steps: [{ stepNumber: 1, instruction: "Toss snap peas." }],
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    // Replan Night 3
    const updatedPlan = await replanNight(3, [{ name: "Snap Peas", amount: "200g" }]);
    assert.ok(updatedPlan);

    const night3 = updatedPlan.nights[2]!;
    assert.strictEqual(night3.nightNumber, 3);
    assert.strictEqual(night3.dish.title, "Finale Veggie Stir-Fry");
    assert.strictEqual(night3.feasibilityStatus, "ready");
    assert.deepStrictEqual(night3.missingIngredients, []);
    assert.ok(!night3.portionDetails?.some((p) => /chicken/i.test(p.name)));
  });

  test("8. Empty Surviving Pantry: Flags all non-staple items as missing with depleted_early", async () => {
    setupBaselinePlan();

    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          title: "Steak & Asparagus",
          archetype: "pan-sear",
          tiers: {
            basic: {
              id: "basic",
              title: "Steak & Asparagus",
              timeMinutes: 20,
              ingredients: [
                { name: "Flank Steak", amount: "400g" },
                { name: "Asparagus", amount: "150g" },
                { name: "Salt", amount: "pinch", status: "ASSUMED_STAPLE" },
              ],
              steps: [{ stepNumber: 1, instruction: "Sear steak." }],
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    // Pantry is completely empty!
    const updatedPlan = await replanNight(2, []);
    assert.ok(updatedPlan);

    const night2 = updatedPlan.nights[1]!;
    assert.strictEqual(night2.feasibilityStatus, "depleted_early");
    assert.ok(night2.missingIngredients?.some((m) => /steak/i.test(m)));
    assert.ok(night2.missingIngredients?.some((m) => /asparagus/i.test(m)));
    // Salt is ASSUMED_STAPLE so it should NOT be flagged as missing
    assert.strictEqual(
      night2.missingIngredients?.some((m) => /salt/i.test(m)),
      false,
    );
  });

  test("9. Missing Ingredients Deduplication: No duplicate entries", async () => {
    setupBaselinePlan();

    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          title: "Double Mushroom Pasta",
          archetype: "pasta-emulsion",
          tiers: {
            basic: {
              id: "basic",
              title: "Double Mushroom Pasta",
              timeMinutes: 20,
              ingredients: [
                { name: "Cremini Mushrooms", amount: "200g" },
                { name: "Cremini Mushrooms", amount: "100g" }, // duplicate entry in tier
              ],
              steps: [{ stepNumber: 1, instruction: "Saute mushrooms." }],
            },
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    const updatedPlan = await replanNight(2, []);
    assert.ok(updatedPlan);

    const night2 = updatedPlan.nights[1]!;
    assert.strictEqual(night2.feasibilityStatus, "depleted_early");
    const mushroomCount = night2.missingIngredients?.filter((m) =>
      /cremini mushrooms/i.test(m),
    ).length;
    assert.strictEqual(mushroomCount, 1, "Missing ingredients list must not contain duplicates");
  });

  test("10. Carousel Code Verification: ThreeNightPlanModal prevents mobile card clipping", () => {
    const modalPath = path.resolve(
      process.cwd(),
      "src/components/moodbite/ThreeNightPlanModal.tsx",
    );
    assert.ok(fs.existsSync(modalPath), "ThreeNightPlanModal.tsx must exist");
    const code = fs.readFileSync(modalPath, "utf-8");

    // Must enforce w-full min-w-full on mobile, transitioning to lg:w-auto lg:min-w-0 for 3-col grid
    assert.match(
      code,
      /w-full\s+min-w-full\s+lg:w-auto\s+lg:min-w-0\s+shrink-0\s+snap-center/,
      "Card must use w-full min-w-full on mobile to prevent neighboring card text bleeding",
    );

    // Carousel container must use snap-x snap-mandatory scroll-smooth and gap-4 lg:gap-3
    assert.match(
      code,
      /snap-x\s+snap-mandatory/,
      "Carousel container must enforce snap-x snap-mandatory",
    );
    assert.match(
      code,
      /gap-4\s+lg:gap-3/,
      "Carousel container must have gap-4 on mobile and lg:gap-3 on desktop",
    );

    // Jump tab buttons and descriptors must have dynamic titles matching 'Jump to Night'
    assert.match(
      code,
      /aria-label=\{`Jump to Night \$\{night\.nightNumber\}: \$\{night\.dish\?\.title \|\| "Dinner"\}`\}/,
      "Jump tab button must have dynamic aria-label",
    );
    assert.match(
      code,
      /title=\{`Jump to Night \$\{night\.nightNumber\}: \$\{night\.dish\?\.title \|\| "Dinner"\}`\}/,
      "Jump tab button must have dynamic title tooltip",
    );
  });
});
