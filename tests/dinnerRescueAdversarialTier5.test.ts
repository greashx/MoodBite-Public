import test, { describe } from "node:test";
import assert from "node:assert";

// Robust in-memory mock for localStorage & window in Node test runner
const memoryStore = new Map<string, string>();
const mockStorage = {
  getItem: (key: string) => memoryStore.get(key) ?? null,
  setItem: (key: string, value: string) => memoryStore.set(key, String(value)),
  removeItem: (key: string) => memoryStore.delete(key),
  clear: () => memoryStore.clear(),
  key: (index: number) => Array.from(memoryStore.keys())[index] ?? null,
  get length() {
    return memoryStore.size;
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
  getHardGateStatus,
  type DinnerRescueRequest,
  type DinnerRescueResult,
  type RescueScenarioId,
} from "../src/lib/moodbite/dinnerRescueEngine";
import { reconcileDishWithPantry } from "../src/services/recipeService";
import { parseVoiceTranscriptLocally } from "../src/services/pantryIntakeService";
import { LocalRepository } from "../src/services/localRepository";
import { createInitialCookSession } from "../src/lib/moodbite/cookSessionEngine";
import type { DishConcept, PantryItem, TierId } from "../src/lib/moodbite/types";

describe("Tier 5 Adversarial Hardening & Stress Testing: Dinner Rescue Wedge", () => {
  // =========================================================================
  // 1. Rapid Switching Across Scenarios A, B, and C
  // =========================================================================
  describe("Objective 1: Rapid Scenario Switching & Cross-Scenario Resilience", () => {
    test("Rapid sequential switching A -> B -> C -> A preserves data integrity and bounds", () => {
      const scenarios: RescueScenarioId[] = [
        "scenario_a",
        "scenario_b",
        "scenario_c",
        "scenario_a",
        "scenario_c",
        "scenario_b",
      ];
      const sharedPills = ["Eggs", "Spinach", "Tomatoes"];

      for (let i = 0; i < scenarios.length; i++) {
        const scenario = scenarios[i]!;
        const res = generateDinnerRescue({
          scenario,
          selectedPills: sharedPills,
          pantryItems: sharedPills.map((name) => ({ name })),
        });

        assert.strictEqual(res.scenario, scenario);
        assert.ok(res.recipe, `Recipe must exist for ${scenario}`);
        assert.ok(
          res.timeMinutes >= 15 && res.timeMinutes <= 25,
          `timeMinutes ${res.timeMinutes} for ${scenario} out of range [15, 25]`,
        );

        // Scenario B must have reheat safety gate
        if (scenario === "scenario_b") {
          const hasReheat = res.recipe.tiers.lazy.steps.some(
            (s) => s.safetyGate?.hazard === "reheating" || s.safetyCheck?.appliesTo === "reheating",
          );
          assert.ok(hasReheat, "Scenario B must enforce reheat safety gate");
        }
      }
    });

    test("Switching scenario with mismatched pills gracefully synthesizes fallback without crash", () => {
      // Pills typical for Scenario A provided to Scenario B
      const resB = generateDinnerRescue({
        scenario: "scenario_b",
        selectedPills: ["Salmon Fillet", "Zucchini"],
        pantryItems: [{ name: "Salmon Fillet" }, { name: "Zucchini" }],
      });
      assert.strictEqual(resB.scenario, "scenario_b");
      assert.ok(resB.recipe.title.includes("Salmon") || resB.recipe.title.includes("Zucchini"));
      assert.ok(resB.timeMinutes >= 15 && resB.timeMinutes <= 25);

      // Pills typical for Scenario C provided to Scenario A
      const resA = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Canned Chickpeas", "Hot Sauce"],
        pantryItems: [{ name: "Canned Chickpeas" }, { name: "Hot Sauce" }],
      });
      assert.strictEqual(resA.scenario, "scenario_a");
      assert.ok(resA.recipe.title.length > 0);
      assert.ok(resA.timeMinutes >= 15 && resA.timeMinutes <= 25);
    });

    test("High-frequency scenario toggling loop (100 rapid alternations)", () => {
      for (let i = 0; i < 100; i++) {
        const scen: RescueScenarioId =
          i % 3 === 0 ? "scenario_a" : i % 3 === 1 ? "scenario_b" : "scenario_c";
        const result = generateDinnerRescue({
          scenario: scen,
          selectedPills: ["Chicken Breast", "Broccoli", "Rice"],
          pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Rice" }],
        });
        assert.strictEqual(result.scenario, scen);
        assert.ok(result.recipe.tiers.lazy.steps.length >= 3);
      }
    });
  });

  // =========================================================================
  // 2. Rapid Addition and Removal of Pills (Sub-3-Click Boundaries & 15+ Pills)
  // =========================================================================
  describe("Objective 2: Pill Selection Boundaries & Extreme Volumes", () => {
    test("0 pills + no text triggers deterministic BLOCKED gate with clear guidance", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: [],
        pantryItems: [],
      });
      assert.strictEqual(res.preflightGate.gate, "BLOCKED");
      assert.strictEqual(res.preflightGate.badgeText, "🔴 BLOCKED");
      assert.ok(
        res.preflightGate.detail.toLowerCase().includes("select") ||
          res.preflightGate.detail.toLowerCase().includes("at least one"),
      );
    });

    test("Single pill edge: Scenario A without veg is BLOCKED; Scenario C with staple is READY", () => {
      // Scenario A requires Protein + Veg; 1 pill Tofu means Broccoli is missing without substitute
      const resA = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Tofu"],
        pantryItems: [{ name: "Tofu" }],
      });
      assert.strictEqual(resA.scenario, "scenario_a");
      assert.ok(resA.recipe.title.includes("Tofu"));
      assert.ok(resA.timeMinutes >= 15 && resA.timeMinutes <= 25);
      assert.strictEqual(resA.preflightGate.gate, "BLOCKED");

      // Scenario C with staple pill (Eggs) and cooking fat is self-sufficient
      const resC = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Eggs"],
        pantryItems: [{ name: "Eggs" }, { name: "Butter" }],
      });
      assert.strictEqual(resC.scenario, "scenario_c");
      assert.ok(resC.recipe.title.includes("Eggs") || resC.recipe.title.includes("Frittata"));
      assert.ok(resC.timeMinutes >= 15 && resC.timeMinutes <= 25);
      assert.strictEqual(resC.preflightGate.gate, "READY");
    });

    test("Exactly 2 pills (Sub-3-click optimal flow: 2 taps + 1 rescue button)", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Pork Chops", "Bell Pepper"],
        pantryItems: [{ name: "Pork Chops" }, { name: "Bell Pepper" }],
      });
      assert.strictEqual(res.preflightGate.gate, "READY");
      assert.ok(res.recipe.title.includes("Pork"));
      assert.ok(
        res.recipe.title.includes("Bell Pepper") ||
          (res.recipe.subtitle?.includes("Bell Pepper") ?? false),
      );
    });

    test("Extreme pill overload (25+ pills selected simultaneously)", () => {
      const largePillList = [
        "Chicken Breast",
        "Ground Beef",
        "Pork Chops",
        "Tofu",
        "Eggs",
        "Salmon Fillet",
        "Broccoli",
        "Bell Pepper",
        "Carrots",
        "Zucchini",
        "Spinach",
        "Onion",
        "Cooked Rice",
        "Cooked Pasta",
        "Roast Chicken",
        "Boiled Potatoes",
        "Fresh Herbs",
        "Lemon",
        "Tomatoes",
        "Green Onion",
        "Canned Chickpeas",
        "Canned Tomatoes",
        "Pasta",
        "Black Beans",
        "Cheese",
        "Bread",
        "Rice",
        "Butter",
        "Olive Oil",
        "Garlic",
      ];

      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: largePillList,
        pantryItems: largePillList.map((name) => ({ name })),
      });

      assert.ok(res.recipe);
      assert.ok(res.timeMinutes >= 15 && res.timeMinutes <= 25);
      assert.strictEqual(res.preflightGate.gate, "READY");
      // All tiers must be stable and properly constructed
      assert.ok(res.recipe.tiers.lazy.ingredients.length >= 2);
      assert.ok(res.recipe.tiers.basic.steps.length >= 3);
    });

    test("Case-variant and whitespace-padded pills are cleanly deduplicated", () => {
      const dirtyPills = [
        "chicken breast",
        "  Chicken Breast  ",
        "CHICKEN BREAST",
        "Broccoli",
        "  broccoli ",
      ];
      const parsed = parseRescueIntake({
        scenario: "scenario_a",
        selectedPills: dirtyPills,
      });

      // Should normalize and deduplicate down to 2 distinct items
      assert.strictEqual(parsed.declaredItems.length, 2);
      const names = parsed.declaredItems.map((i) => i.name.toLowerCase());
      assert.ok(names.includes("chicken breast"));
      assert.ok(names.includes("broccoli"));
    });

    test("Pills with special characters and symbols (Unicode, dashes, accents)", () => {
      const exoticPills = ["Jalapeño", "Crème Fraîche", "Portobello-Mushroom", "Tofu (Extra-Firm)"];
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: exoticPills,
        pantryItems: exoticPills.map((name) => ({ name })),
      });

      assert.ok(res.recipe);
      assert.ok(res.timeMinutes >= 15 && res.timeMinutes <= 25);
    });
  });

  // =========================================================================
  // 3. Voice Transcript Parsing with Conversational Noise & Accents
  // =========================================================================
  describe("Objective 3: Voice Transcript Resilience & Conversational Noise", () => {
    test("Empty, whitespace-only, or punctuation-only transcripts return empty array without throw", () => {
      assert.deepStrictEqual(parseVoiceTranscriptLocally(""), []);
      assert.deepStrictEqual(parseVoiceTranscriptLocally("   \n\t  "), []);
      assert.deepStrictEqual(parseVoiceTranscriptLocally(".,!?;;:--"), []);
    });

    test("Conversational rambling with filler prefixes is cleanly stripped", () => {
      const utterance =
        "I have got some chicken and in the fridge there is broccoli and also two eggs";
      const items = parseVoiceTranscriptLocally(utterance);

      const names = items.map((i) => i.name.toLowerCase());
      assert.ok(
        names.some((n) => n.includes("chicken")),
        `Expected chicken in ${names}`,
      );
      assert.ok(
        names.some((n) => n.includes("broccoli")),
        `Expected broccoli in ${names}`,
      );
      assert.ok(
        names.some((n) => n.includes("egg")),
        `Expected egg in ${names}`,
      );
    });

    test("Colloquial phrases: 'we've got', 'there are', 'on the counter'", () => {
      const utterance =
        "We have got a pack of bacon, there are some mushrooms, and on the counter half an onion";
      const items = parseVoiceTranscriptLocally(utterance);

      const names = items.map((i) => i.name.toLowerCase());
      assert.ok(
        names.some((n) => n.includes("bacon")),
        `Expected bacon in ${names}`,
      );
      assert.ok(
        names.some((n) => n.includes("mushroom")),
        `Expected mushrooms in ${names}`,
      );
      assert.ok(
        names.some((n) => n.includes("onion")),
        `Expected onion in ${names}`,
      );
    });

    test("Uncertainty expressions: 'a handful of', 'some', 'a bit of', 'leftover'", () => {
      const utterance = "some spinach, a handful of cherry tomatoes, and leftover roast beef";
      const items = parseVoiceTranscriptLocally(utterance);

      const names = items.map((i) => i.name.toLowerCase());
      assert.ok(
        names.some((n) => n.includes("spinach")),
        `Expected spinach in ${names}`,
      );
      assert.ok(
        names.some((n) => n.includes("tomato")),
        `Expected tomato in ${names}`,
      );
      assert.ok(
        names.some((n) => n.includes("beef")),
        `Expected beef in ${names}`,
      );
    });

    test("Phonetic stutters and repetition: 'ch-chicken', 'um uh broccoli'", () => {
      const utterance = "um uh chicken, and like, broccoli, plus maybe carrots";
      const items = parseVoiceTranscriptLocally(utterance);

      assert.ok(items.length >= 2, `Expected at least 2 items, got ${items.length}`);
      const names = items.map((i) => i.name.toLowerCase());
      assert.ok(names.some((n) => n.includes("chicken")));
      assert.ok(names.some((n) => n.includes("broccoli")));
    });

    test("Extreme transcript length stress (10,000 characters repeated input)", () => {
      const baseChunk = "chicken breast, broccoli, rice, garlic, soy sauce, eggs, ";
      const hugeUtterance = baseChunk.repeat(200); // >10,000 characters
      const t0 = performance.now();
      const items = parseVoiceTranscriptLocally(hugeUtterance);
      const elapsed = performance.now() - t0;
      const maxMs = process.env["RUN_BENCH_TESTS"] === "true" ? 200 : 1000;

      assert.ok(elapsed < maxMs, `Execution took ${elapsed}ms, must be <${maxMs}ms`);
      assert.ok(
        items.length >= 3,
        `Expected at least 3 distinct deduplicated items, got ${items.length}`,
      );
    });

    test("Voice dump feeding directly into generateDinnerRescue", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: [],
        voiceTranscript: "I have got chicken breast, a head of broccoli, and two cloves of garlic",
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Garlic" }],
      });

      assert.strictEqual(res.scenario, "scenario_a");
      assert.ok(res.recipe.title.includes("Chicken"));
      assert.strictEqual(res.preflightGate.gate, "READY");
    });
  });

  // =========================================================================
  // 4. Preflight Status Edge Cases & Substitution Cycles
  // =========================================================================
  describe("Objective 4: Preflight Status Edge Cases & Substitution Cycling", () => {
    test("Full match yields 🟢 READY gate", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }],
      });
      assert.strictEqual(res.preflightGate.gate, "READY");
      assert.strictEqual(res.preflightGate.badgeText, "🟢 READY");
    });

    test("Missing item with in-pantry substitute yields 🟡 CONDITIONAL and resolves to 🟢 READY in 1 tap", () => {
      // Synthesize initial recipe requiring Chicken Breast and Broccoli
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }],
      });

      // Audit against a pantry that has Tofu instead of Chicken Breast
      const audited = reconcileDishWithPantry(
        initial.recipe,
        [{ name: "Tofu" }, { name: "Broccoli" }],
        "staples",
      );
      const preGate = getHardGateStatus(
        audited,
        "basic",
        [{ name: "Tofu" }, { name: "Broccoli" }],
        "staples",
      );

      assert.strictEqual(preGate.gate, "CONDITIONAL");
      assert.strictEqual(preGate.badgeText, "🟡 CONDITIONAL");
      assert.ok(preGate.hasInPantrySubstitutes);
      assert.ok(preGate.missingItemsWithPantrySubs.length > 0);

      // Perform 1-tap substitute resolution
      const sub = preGate.missingItemsWithPantrySubs[0]!;
      const resolved = applyRescueSubstitution(audited, sub.missingName, sub.substitute.name, [
        { name: "Tofu" },
        { name: "Broccoli" },
      ]);

      // Status must transition to READY
      assert.strictEqual(resolved.preflightGate.gate, "READY");
      assert.strictEqual(resolved.preflightGate.badgeText, "🟢 READY");
      assert.ok(resolved.recipe.title.includes("Tofu"));
    });

    test("Plant substitution clears stale poultry safety gate", () => {
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }],
      });

      // Verify initial has poultry gate (74°C)
      const hasInitialPoultryGate = initial.recipe.tiers.lazy.steps.some(
        (s) => s.safetyGate?.hazard === "raw_poultry" || s.safetyCheck?.appliesTo === "poultry",
      );
      assert.ok(hasInitialPoultryGate, "Chicken must have poultry safety gate");

      // Substitute with Tofu
      const swapped = applyRescueSubstitution(initial.recipe, "Chicken Breast", "Tofu", [
        { name: "Tofu" },
        { name: "Broccoli" },
      ]);

      // Verify poultry gate is stripped
      const hasPoultryGateAfter = swapped.recipe.tiers.lazy.steps.some(
        (s) => s.safetyGate?.hazard === "raw_poultry" || s.safetyCheck?.appliesTo === "poultry",
      );
      assert.strictEqual(hasPoultryGateAfter, false, "Plant substitution must clear poultry gate");
    });

    test("Animal-to-animal substitution re-annotates proper safety gate (Poultry -> Pork)", () => {
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Pork Chops" }, { name: "Broccoli" }],
      });

      const swapped = applyRescueSubstitution(initial.recipe, "Chicken Breast", "Pork Chops", [
        { name: "Pork Chops" },
        { name: "Broccoli" },
      ]);

      // Must have pork safety check (63°C)
      const hasPorkGate = swapped.recipe.tiers.lazy.steps.some(
        (s) => s.safetyGate?.targetCelsius === 63 || s.safetyCheck?.appliesTo === "pork",
      );
      assert.ok(hasPorkGate, "Pork Chops must attach pork safety gate (63°C)");
    });

    test("Condiment-only inputs in Scenario C are strictly 🔴 BLOCKED", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Soy Sauce", "Mustard", "Hot Sauce", "Ketchup"],
        pantryItems: [
          { name: "Soy Sauce" },
          { name: "Mustard" },
          { name: "Hot Sauce" },
          { name: "Ketchup" },
        ],
      });

      assert.strictEqual(res.preflightGate.gate, "BLOCKED");
      assert.strictEqual(res.preflightGate.badgeText, "🔴 BLOCKED");
      assert.ok(
        res.preflightGate.detail.toLowerCase().includes("missing") ||
          res.preflightGate.detail.toLowerCase().includes("unblock"),
      );
    });

    test("Substitutions cycle: A -> B -> A preserves consistency", () => {
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Tofu" }, { name: "Broccoli" }, { name: "Chicken Breast" }],
      });

      const swappedToTofu = applyRescueSubstitution(initial.recipe, "Chicken Breast", "Tofu", [
        { name: "Tofu" },
        { name: "Broccoli" },
      ]);
      assert.ok(swappedToTofu.recipe.title.includes("Tofu"));

      const swappedBackToChicken = applyRescueSubstitution(
        swappedToTofu.recipe,
        "Tofu",
        "Chicken Breast",
        [{ name: "Chicken Breast" }, { name: "Broccoli" }],
      );
      assert.ok(swappedBackToChicken.recipe.title.includes("Chicken"));
      assert.strictEqual(swappedBackToChicken.preflightGate.gate, "READY");
    });
  });

  // =========================================================================
  // 5. Cook Session Creation Under Corrupted or Empty Local Storage States
  // =========================================================================
  describe("Objective 5: Cook Session State Machine & Storage Resilience", () => {
    test("CookSession creates cleanly with COOKING state and activeTier", () => {
      const rescueDish = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }],
      }).recipe;

      const session = createInitialCookSession({
        recipeVersion: "v0.8",
        pantrySnapshotId: "snapshot-test-1",
        currentState: "COOKING",
        currentStepId: "step_1",
        completedStepIds: [],
        activeTier: "basic",
        dishSnapshot: rescueDish,
      });

      assert.strictEqual(session.currentState, "COOKING");
      assert.strictEqual(session.activeTier, "basic");
      assert.strictEqual(session.currentStepId, "step_1");
      assert.deepStrictEqual(session.completedStepIds, []);
      assert.strictEqual(session.dishSnapshot?.title, rescueDish.title);
    });

    test("LocalRepository handles corrupted localStorage gracefully without crashing", async () => {
      memoryStore.set("moodbite_active_cook_session", "INVALID_JSON_{{[[}}");
      memoryStore.set("moodbite_active_pantry", "{corrupted");

      // Should not throw on retrieval
      const activeSession = await LocalRepository.getActiveCookSession();
      assert.strictEqual(activeSession, null);

      const pantry = await LocalRepository.getActivePantry();
      assert.ok(Array.isArray(pantry), "Pantry fallback should be an array");

      // Saving a valid session overwrites corrupted data cleanly
      const validDish = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Eggs", "Spinach"],
        pantryItems: [{ name: "Eggs" }, { name: "Spinach" }],
      }).recipe;

      const validSession = createInitialCookSession({
        recipeVersion: "v0.8",
        pantrySnapshotId: "snap-corrupt-recovery",
        currentState: "COOKING",
        currentStepId: "step_1",
        completedStepIds: [],
        activeTier: "lazy",
        dishSnapshot: validDish,
      });

      await LocalRepository.saveCookSession(validSession);
      const retrieved = await LocalRepository.getActiveCookSession();
      assert.ok(retrieved);
      assert.strictEqual(retrieved?.currentState, "COOKING");
      assert.strictEqual(retrieved?.activeTier, "lazy");
    });

    test("Empty localStorage produces clean null session and empty array pantry", async () => {
      memoryStore.clear();

      const session = await LocalRepository.getActiveCookSession();
      assert.strictEqual(session, null);

      const pantry = await LocalRepository.getActivePantry();
      assert.deepStrictEqual(pantry, []);
    });
  });

  // =========================================================================
  // 6. Inventory Depletion with Identical, Case-Variant, or Whitespace Names
  // =========================================================================
  describe("Objective 6: Inventory Depletion Edges & Still-Have Preservation", () => {
    test("Consumed items marked 'all' are removed; 'still_have' and 'unsure' are preserved", () => {
      const currentPantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "500g" },
        { name: "Broccoli", amount: "1 head" },
        { name: "Olive Oil", amount: "500ml" },
        { name: "Garlic", amount: "3 cloves" },
      ];

      const depletions: Record<string, "all" | "still_have" | "unsure"> = {
        "Chicken Breast": "all",
        Broccoli: "still_have",
        "Olive Oil": "unsure",
        // Garlic is unmentioned in depletions map
      };

      const updated = reconcileRescueDepletion(currentPantry, depletions);

      const remainingNames = updated.map((i) => i.name);
      assert.ok(!remainingNames.includes("Chicken Breast"), "Chicken Breast should be deducted");
      assert.ok(remainingNames.includes("Broccoli"), "Broccoli marked 'still_have' must remain");
      assert.ok(remainingNames.includes("Olive Oil"), "Olive Oil marked 'unsure' must remain");
      assert.ok(remainingNames.includes("Garlic"), "Unmentioned Garlic must remain");
    });

    test("Case-variant and whitespace-padded depletion keys match correctly", () => {
      const currentPantry: PantryItem[] = [
        { name: "chicken breast" },
        { name: "  Broccoli  " },
        { name: "COOKED RICE" },
      ];

      const depletions: Record<string, "all" | "still_have" | "unsure"> = {
        "Chicken Breast": "all",
        broccoli: "all",
        "  cooked rice  ": "all",
      };

      const updated = reconcileRescueDepletion(currentPantry, depletions);
      assert.strictEqual(
        updated.length,
        0,
        "All items should be matched case-insensitively and deducted",
      );
    });

    test("Preserving pantry items when depletion list is empty", () => {
      const currentPantry: PantryItem[] = [
        { name: "Eggs", amount: "6" },
        { name: "Bread", amount: "1 loaf" },
      ];

      const updated = reconcileRescueDepletion(currentPantry, {});
      assert.strictEqual(updated.length, 2);
      assert.deepStrictEqual(updated, currentPantry);
    });

    test("Depletion keys for items not present in pantry do not corrupt active pantry", () => {
      const currentPantry: PantryItem[] = [{ name: "Tofu", amount: "250g" }];

      const depletions: Record<string, "all" | "still_have" | "unsure"> = {
        "Salmon Fillet": "all",
        Avocado: "all",
      };

      const updated = reconcileRescueDepletion(currentPantry, depletions);
      assert.strictEqual(updated.length, 1);
      assert.strictEqual(updated[0]?.name, "Tofu");
    });
  });
});
