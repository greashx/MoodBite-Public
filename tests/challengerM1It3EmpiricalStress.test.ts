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
  type RescueScenarioId,
} from "../src/lib/moodbite/dinnerRescueEngine";
import { parseVoiceTranscriptLocally } from "../src/services/pantryIntakeService";
import type { PantryItem, DishConcept } from "../src/lib/moodbite/types";

describe("Challenger M1-It3 Empirical Stress Suite", () => {
  // =========================================================================
  // Group 1: Scenario C Condiment Sets Empirical Stress Testing
  // =========================================================================
  describe("Group 1: Scenario C Condiment Sets (Must be 🔴 BLOCKED)", () => {
    const requiredCondimentSets: { name: string; pills: string[] }[] = [
      {
        name: '["Vinegar", "Olive Oil", "Black Pepper"]',
        pills: ["Vinegar", "Olive Oil", "Black Pepper"],
      },
      { name: '["Salt", "Pepper"]', pills: ["Salt", "Pepper"] },
      { name: '["Mustard", "Onion Powder"]', pills: ["Mustard", "Onion Powder"] },
      {
        name: '["Soy Sauce", "Sesame Oil", "Chili Oil"]',
        pills: ["Soy Sauce", "Sesame Oil", "Chili Oil"],
      },
      { name: '["Ketchup", "Mayonnaise"]', pills: ["Ketchup", "Mayonnaise"] },
      {
        name: '["Paprika", "Garlic Powder", "Oregano", "Cumin"]',
        pills: ["Paprika", "Garlic Powder", "Oregano", "Cumin"],
      },
      { name: '["Hot Sauce", "Relish", "BBQ"]', pills: ["Hot Sauce", "Relish", "BBQ"] },
      {
        name: '["Balsamic", "Cooking Oil", "Black Pepper"]',
        pills: ["Balsamic", "Cooking Oil", "Black Pepper"],
      },
      {
        name: '["Tamari", "Teriyaki", "Sriracha", "Honey", "Maple Syrup"]',
        pills: ["Tamari", "Teriyaki", "Sriracha", "Honey", "Maple Syrup"],
      },
      {
        name: '["Salad Dressing", "Ranch", "Worcestershire"]',
        pills: ["Salad Dressing", "Ranch", "Worcestershire"],
      },
      {
        name: '["Curry Powder", "Spices", "Seasoning"]',
        pills: ["Curry Powder", "Spices", "Seasoning"],
      },
    ];

    for (const testSet of requiredCondimentSets) {
      test(`Scenario C with ${testSet.name} strictly triggers 🔴 BLOCKED gate`, () => {
        const req: DinnerRescueRequest = {
          scenario: "scenario_c",
          selectedPills: testSet.pills,
        };

        const res = generateDinnerRescue(req);

        // Assert hard gate status
        assert.strictEqual(
          res.preflightGate.gate,
          "BLOCKED",
          `Expected BLOCKED for ${testSet.name}, got ${res.preflightGate.gate}`,
        );
        assert.strictEqual(
          res.preflightGate.badgeText,
          "🔴 BLOCKED",
          `Expected badgeText '🔴 BLOCKED' for ${testSet.name}`,
        );
        assert.strictEqual(
          res.preflightGate.hasInPantrySubstitutes,
          false,
          "Condiment-only block must have hasInPantrySubstitutes === false",
        );
        assert.ok(
          res.preflightGate.headline.includes("Missing Meal Base") ||
            res.preflightGate.headline.includes("Meal Base"),
          `Headline '${res.preflightGate.headline}' should mention Meal Base for ${testSet.name}`,
        );
        assert.ok(
          res.preflightGate.detail.includes("Missing essential protein or grain base"),
          `Detail '${res.preflightGate.detail}' should explain missing protein/grain base for ${testSet.name}`,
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

    test("Scenario C condiment sets via voiceTranscript strictly trigger 🔴 BLOCKED gate", () => {
      const voiceCondiments = [
        "Vinegar, olive oil, and black pepper",
        "Just salt and pepper",
        "A little bit of mustard plus onion powder",
        "soy sauce and sriracha",
      ];

      for (const transcript of voiceCondiments) {
        const req: DinnerRescueRequest = {
          scenario: "scenario_c",
          selectedPills: [],
          voiceTranscript: transcript,
        };

        const res = generateDinnerRescue(req);
        assert.strictEqual(
          res.preflightGate.gate,
          "BLOCKED",
          `Voice '${transcript}' should be BLOCKED`,
        );
        assert.strictEqual(res.preflightGate.badgeText, "🔴 BLOCKED");
        assert.ok(res.preflightGate.detail.includes("Missing essential protein or grain base"));
      }
    });

    test("Scenario C unblocks to 🟢 READY when a meal base or staple accompanies condiments", () => {
      const unblockPairs: { pills: string[]; expectedTitle: string }[] = [
        { pills: ["Vinegar", "Olive Oil", "Black Pepper", "Rice"], expectedTitle: "Rice" },
        { pills: ["Mustard", "Onion Powder", "Canned Beans"], expectedTitle: "Bean" },
        { pills: ["Salt", "Pepper", "Eggs"], expectedTitle: "Frittata" },
        { pills: ["Olive Oil", "Black Pepper", "Pasta"], expectedTitle: "Pasta" },
      ];

      for (const pair of unblockPairs) {
        const req: DinnerRescueRequest = {
          scenario: "scenario_c",
          selectedPills: pair.pills,
        };

        const res = generateDinnerRescue(req);
        assert.strictEqual(
          res.preflightGate.gate,
          "READY",
          `Pair ${pair.pills.join("+")} should be READY`,
        );
        assert.strictEqual(res.preflightGate.badgeText, "🟢 READY");
        assert.ok(
          res.recipe.title.includes(pair.expectedTitle),
          `Title '${res.recipe.title}' should contain '${pair.expectedTitle}'`,
        );
      }
    });
  });

  // =========================================================================
  // Group 2: Plant Substitution Empirical Stress Testing
  // =========================================================================
  describe("Group 2: Plant Substitutions (Chicken Breast -> Tofu, etc.)", () => {
    test("Chicken Breast -> Tofu: title updated, no raw_poultry gate anywhere, clean steps", () => {
      const pantry: PantryItem[] = [{ name: "Tofu" }, { name: "Broccoli" }];
      const initialReq: DinnerRescueRequest = {
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: pantry,
      };

      const initial = generateDinnerRescue(initialReq);

      // Verify initial chicken dish properties
      assert.ok(
        initial.recipe.title.includes("Chicken Breast"),
        `Initial title should contain Chicken Breast, got '${initial.recipe.title}'`,
      );
      const hasInitialPoultryGate = initial.recipe.tiers.basic.steps.some(
        (s) => s.safetyGate?.hazard === "raw_poultry" || s.safetyGate?.targetCelsius === 74,
      );
      assert.ok(hasInitialPoultryGate, "Initial dish must contain raw_poultry safety gate (74°C)");

      // Perform 1-tap plant substitution: Chicken Breast -> Tofu
      const subResult = applyRescueSubstitution(initial.recipe, "Chicken Breast", "Tofu", pantry);

      // 1. Verify title updated to Tofu
      assert.ok(
        subResult.recipe.title.includes("Tofu"),
        `Updated title '${subResult.recipe.title}' must contain 'Tofu'`,
      );
      assert.strictEqual(
        subResult.recipe.title.includes("Chicken Breast"),
        false,
        `Updated title '${subResult.recipe.title}' must NOT contain 'Chicken Breast'`,
      );

      // 2. Verify subtitle and shortDescription
      if (subResult.recipe.subtitle) {
        assert.ok(subResult.recipe.subtitle.includes("Tofu"));
        assert.strictEqual(subResult.recipe.subtitle.includes("Chicken Breast"), false);
      }
      if (subResult.recipe.shortDescription) {
        assert.ok(subResult.recipe.shortDescription.includes("Tofu"));
        assert.strictEqual(subResult.recipe.shortDescription.includes("Chicken Breast"), false);
      }

      // 3. Verify ALL tiers (lazy, basic, chef):
      for (const tierId of ["lazy", "basic", "chef"] as const) {
        const tier = subResult.recipe.tiers[tierId];
        assert.ok(tier, `Tier ${tierId} must exist`);

        // Check ingredients: Tofu is present, Chicken Breast is absent
        const ingNames = tier.ingredients.map((i) => i.name.toLowerCase());
        assert.ok(
          ingNames.some((n) => n.includes("tofu")),
          `Tier ${tierId} ingredients must contain Tofu`,
        );
        assert.strictEqual(
          ingNames.some((n) => n.includes("chicken breast")),
          false,
          `Tier ${tierId} ingredients must NOT contain Chicken Breast`,
        );

        // Check steps: No instruction contains "Chicken Breast"
        for (const step of tier.steps) {
          assert.strictEqual(
            step.instruction.includes("Chicken Breast"),
            false,
            `Tier ${tierId} step #${step.stepNumber} still contains 'Chicken Breast': "${step.instruction}"`,
          );

          // Assert NO raw_poultry or poultry safety gate
          if (step.safetyGate) {
            assert.notStrictEqual(
              step.safetyGate.hazard,
              "raw_poultry",
              `Tier ${tierId} step #${step.stepNumber} has stale hazard 'raw_poultry'`,
            );
            assert.notStrictEqual(
              step.safetyGate.hazard,
              "poultry",
              `Tier ${tierId} step #${step.stepNumber} has stale hazard 'poultry'`,
            );
            assert.notStrictEqual(
              step.safetyGate.hazard,
              "cross_contamination",
              `Tier ${tierId} step #${step.stepNumber} has stale hazard 'cross_contamination'`,
            );
          }

          // Assert NO poultry safety check
          if (step.safetyCheck) {
            assert.notStrictEqual(
              step.safetyCheck.appliesTo,
              "poultry",
              `Tier ${tierId} step #${step.stepNumber} has stale safetyCheck appliesTo 'poultry'`,
            );
          }
        }

        // Check stepNodes
        if (tier.stepNodes && tier.stepNodes.length > 0) {
          for (const node of tier.stepNodes) {
            assert.strictEqual(
              node.instruction.includes("Chicken Breast"),
              false,
              `Tier ${tierId} stepNode '${node.id}' instruction contains 'Chicken Breast'`,
            );
            if (node.safetyGate) {
              assert.notStrictEqual(node.safetyGate.hazard, "raw_poultry");
              assert.notStrictEqual(node.safetyGate.hazard, "poultry");
              assert.notStrictEqual(node.safetyGate.hazard, "cross_contamination");
            }
          }
        }
      }

      // 4. Verify preflight gate status: 🟢 READY
      assert.strictEqual(subResult.preflightGate.gate, "READY");
      assert.strictEqual(subResult.preflightGate.badgeText, "🟢 READY");

      // 5. Verify cooking time bounds: 15–25m
      assert.ok(subResult.timeMinutes >= 15 && subResult.timeMinutes <= 25);
    });

    test("Ground Beef -> Tofu: title updated, no ground_meat / mince gate", () => {
      const pantry: PantryItem[] = [{ name: "Tofu" }, { name: "Onion" }];
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Ground Beef", "Onion"],
        pantryItems: pantry,
      });

      const subResult = applyRescueSubstitution(initial.recipe, "Ground Beef", "Tofu", pantry);

      assert.ok(subResult.recipe.title.includes("Tofu"));
      assert.strictEqual(subResult.recipe.title.includes("Ground Beef"), false);

      for (const tierId of ["lazy", "basic", "chef"] as const) {
        const tier = subResult.recipe.tiers[tierId];
        for (const step of tier.steps) {
          assert.strictEqual(step.instruction.includes("Ground Beef"), false);
          if (step.safetyGate) {
            assert.notStrictEqual(step.safetyGate.hazard, "ground_meat");
            assert.notStrictEqual(step.safetyGate.hazard, "mince");
            assert.notStrictEqual(step.safetyGate.hazard, "cross_contamination");
          }
        }
      }
      assert.strictEqual(subResult.preflightGate.gate, "READY");
    });

    test("Salmon Fillet -> Tofu: title updated, no seafood / fish gate", () => {
      const pantry: PantryItem[] = [{ name: "Tofu" }, { name: "Zucchini" }];
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Salmon Fillet", "Zucchini"],
        pantryItems: pantry,
      });

      const subResult = applyRescueSubstitution(initial.recipe, "Salmon Fillet", "Tofu", pantry);

      assert.ok(subResult.recipe.title.includes("Tofu"));
      assert.strictEqual(subResult.recipe.title.includes("Salmon Fillet"), false);

      for (const tierId of ["lazy", "basic", "chef"] as const) {
        const tier = subResult.recipe.tiers[tierId];
        for (const step of tier.steps) {
          assert.strictEqual(step.instruction.includes("Salmon Fillet"), false);
          if (step.safetyGate) {
            assert.notStrictEqual(step.safetyGate.hazard, "fish");
            assert.notStrictEqual(step.safetyGate.hazard, "seafood");
          }
        }
      }
      assert.strictEqual(subResult.preflightGate.gate, "READY");
    });

    test("Pork Chops -> Tofu: title updated, no pork gate or mandatory rest", () => {
      const pantry: PantryItem[] = [{ name: "Tofu" }, { name: "Carrots" }];
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Pork Chops", "Carrots"],
        pantryItems: pantry,
      });

      const subResult = applyRescueSubstitution(initial.recipe, "Pork Chops", "Tofu", pantry);

      assert.ok(subResult.recipe.title.includes("Tofu"));
      assert.strictEqual(subResult.recipe.title.includes("Pork Chops"), false);

      for (const tierId of ["lazy", "basic", "chef"] as const) {
        const tier = subResult.recipe.tiers[tierId];
        for (const step of tier.steps) {
          assert.strictEqual(step.instruction.includes("Pork Chops"), false);
          if (step.safetyGate) {
            assert.notStrictEqual(step.safetyGate.hazard, "pork");
            assert.notStrictEqual(step.safetyGate.hazard, "raw_pork");
          }
        }
      }
      assert.strictEqual(subResult.preflightGate.gate, "READY");
    });

    test("Chicken Breast -> Canned Beans (Plant/Legume substitution): title updated, no poultry gate", () => {
      const pantry: PantryItem[] = [{ name: "Canned Beans" }, { name: "Broccoli" }];
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: pantry,
      });

      const subResult = applyRescueSubstitution(
        initial.recipe,
        "Chicken Breast",
        "Canned Beans",
        pantry,
      );

      assert.ok(subResult.recipe.title.includes("Canned Beans"));
      assert.strictEqual(subResult.recipe.title.includes("Chicken Breast"), false);

      for (const tierId of ["lazy", "basic", "chef"] as const) {
        const tier = subResult.recipe.tiers[tierId];
        for (const step of tier.steps) {
          assert.strictEqual(step.instruction.includes("Chicken Breast"), false);
          if (step.safetyGate) {
            assert.notStrictEqual(step.safetyGate.hazard, "raw_poultry");
            assert.notStrictEqual(step.safetyGate.hazard, "poultry");
          }
        }
      }
      assert.strictEqual(subResult.preflightGate.gate, "READY");
    });
  });

  // =========================================================================
  // Group 3: Punctuation-Only Spoken Utterances & Malformed Inputs
  // =========================================================================
  describe("Group 3: Punctuation-Only Spoken Utterances & Extreme Voice Inputs", () => {
    test("parseVoiceTranscriptLocally returns [] for punctuation, symbols, and whitespace", () => {
      const weirdUtterances = [
        "",
        "   ",
        "\t\n\r",
        "...",
        "???",
        "!!!",
        ",,,,;;;;",
        "---___---",
        ".,.,.,.,",
        "?!?...!?!",
        "!@#$%^&*()_+-=[]{}|;':\",./<>?",
        "  ...   ???   !!!  ",
      ];

      for (const utterance of weirdUtterances) {
        const parsed = parseVoiceTranscriptLocally(utterance);
        assert.deepStrictEqual(
          parsed,
          [],
          `Expected [] for '${utterance}', got: ${JSON.stringify(parsed)}`,
        );
      }
    });

    test("Dinner rescue with punctuation-only voiceTranscript and no pills triggers 🔴 BLOCKED", () => {
      const punctuationCases = ["...", "???!!!", "...,,,;;;---", "!@#$%^&*()"];

      for (const punc of punctuationCases) {
        for (const scenario of ["scenario_a", "scenario_b", "scenario_c"] as const) {
          const res = generateDinnerRescue({
            scenario,
            selectedPills: [],
            voiceTranscript: punc,
          });

          assert.strictEqual(
            res.preflightGate.gate,
            "BLOCKED",
            `Scenario ${scenario} with '${punc}' must be BLOCKED`,
          );
          assert.strictEqual(res.preflightGate.badgeText, "🔴 BLOCKED");
          assert.ok(
            res.preflightGate.headline.includes("No Ingredients") ||
              res.preflightGate.headline.includes("Missing"),
            `Headline should be informative: ${res.preflightGate.headline}`,
          );
        }
      }
    });

    test("Dinner rescue with punctuation-only customText triggers 🔴 BLOCKED", () => {
      const punc = "...,,,;;;---";
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: [],
        customText: punc,
      });

      assert.strictEqual(res.preflightGate.gate, "BLOCKED");
      assert.strictEqual(res.preflightGate.badgeText, "🔴 BLOCKED");
      assert.strictEqual(res.recipe.preflight?.status, "BLOCKED");
    });

    test("Punctuation-only voiceTranscript does NOT wipe out selectedPills", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        voiceTranscript: "...,,,???!!!",
      });

      assert.strictEqual(res.preflightGate.gate, "READY");
      assert.ok(res.recipe.title.includes("Chicken Breast"));
      assert.ok(res.recipe.title.includes("Broccoli"));
    });

    test("Voice transcript with heavy punctuation around valid words parses correctly", () => {
      const noisyTranscript = "...chicken breast... ,,, fresh broccoli???";
      const parsed = parseVoiceTranscriptLocally(noisyTranscript);

      assert.ok(parsed.length >= 2, `Expected at least 2 items, got ${parsed.length}`);
      const names = parsed.map((p) => p.name.toLowerCase());
      assert.ok(
        names.some((n) => n.includes("chicken")),
        "Should parse chicken",
      );
      assert.ok(
        names.some((n) => n.includes("broccoli")),
        "Should parse broccoli",
      );
    });
  });
});
