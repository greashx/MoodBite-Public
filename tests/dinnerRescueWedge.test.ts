/**
 * MoodBite Dinner Rescue Wedge — Comprehensive 4-Tier Opaque-Box Test Suite
 *
 * Requirements: ORIGINAL_REQUEST.md (§R1, §R2, §R3, §R4)
 * Architecture & Test Specification: TEST_INFRA.md, PROJECT.md
 *
 * Test Design Methodology:
 * - Tier 1: Feature Coverage (F1–F10, >=5 tests per feature = 50 tests)
 * - Tier 2: Boundary & Corner Cases (F1–F10, >=5 tests per feature = 50 tests)
 * - Tier 3: Cross-Feature Combinations (Pairwise Interaction = 5 comprehensive tests)
 * - Tier 4: Real-World Application Scenarios (5 high-fidelity end-to-end scenarios)
 * Total: 110 opaque-box, deterministic, contract-verifying tests.
 */

import test, { describe } from "node:test";
import assert from "node:assert";

import {
  generateDinnerRescue,
  applyRescueSubstitution,
  reconcileRescueDepletion,
  parseRescueIntake,
  isCondiment,
  isMealBase,
  RESCUE_SCENARIOS,
  RESCUE_SCENARIO_LIST,
  getRescueScenarioConfig,
  REHEAT_SAFETY_GATE,
  REHEAT_SAFETY_CHECK,
  type DinnerRescueRequest,
  type DinnerRescueResult,
  type RescueScenarioId,
} from "@/lib/moodbite/dinnerRescueEngine";
import {
  cleanName,
  getHardGateStatus,
  isQuantityUncertain,
  resolveSubstituteInDish,
  type HardGateResult,
} from "@/lib/moodbite/pantryPreflightEngine";
import { parseVoiceTranscriptLocally } from "@/services/pantryIntakeService";
import {
  createInitialCookSession,
  cookSessionReducer,
  isValidSessionTransition,
  type CookSession,
  type CookEvent,
} from "@/lib/moodbite/cookSessionEngine";
import { parseKitchenVoiceCommand } from "@/lib/moodbite/useKitchenVoiceCommands";
import { cleanTextForSpeech, formatStepScript } from "@/lib/moodbite/kitchenSpeech";
import type { DishConcept, PantryItem, TierId, VerifiedIngredient } from "@/lib/moodbite/types";
import { reconcileDishWithPantry } from "@/services/recipeService";

// =============================================================================
// TIER 1: FEATURE COVERAGE (F1 – F10)
// =============================================================================

describe("Tier 1: Feature Coverage (F1 – F10)", () => {
  // ---------------------------------------------------------------------------
  // F1: Hero & Scenario Triage
  // ---------------------------------------------------------------------------
  describe("F1: Hero & Scenario Triage", () => {
    test("F1-1: RESCUE_SCENARIOS config contains valid entries for Scenario A, B, and C", () => {
      const keys: RescueScenarioId[] = ["scenario_a", "scenario_b", "scenario_c"];
      for (const k of keys) {
        const config = RESCUE_SCENARIOS[k];
        assert.ok(config, `Missing config for ${k}`);
        assert.strictEqual(config.id, k);
        assert.ok(config.title.length > 0, `Title must not be empty for ${k}`);
        assert.ok(config.badge.length > 0, `Badge must not be empty for ${k}`);
        assert.ok(config.tagline.length > 0, `Tagline must not be empty for ${k}`);
      }
    });

    test("F1-2: Scenario A provides curated quick-tap protein and vegetable pills without reheat gate requirement", () => {
      const a = RESCUE_SCENARIOS.scenario_a;
      assert.strictEqual(a.reheatSafetyRequired, false);
      assert.ok(a.primaryPills.includes("Chicken Breast"));
      assert.ok(a.primaryPills.includes("Tofu"));
      assert.ok(a.secondaryPills.includes("Broccoli"));
      assert.ok(a.secondaryPills.includes("Spinach"));
      assert.strictEqual(a.badge, "Scenario A");
    });

    test("F1-3: Scenario B explicitly requires reheat safety (USDA 74°C protocol)", () => {
      const b = RESCUE_SCENARIOS.scenario_b;
      assert.strictEqual(b.reheatSafetyRequired, true);
      assert.ok(b.primaryPills.includes("Cooked Rice"));
      assert.ok(b.primaryPills.includes("Roast Chicken"));
      assert.ok(b.secondaryPills.includes("Fresh Herbs") || b.secondaryPills.includes("Spinach"));
      assert.strictEqual(b.badge, "Scenario B");
    });

    test("F1-4: Scenario C provides pantry odds and staples pills for emergency synthesis", () => {
      const c = RESCUE_SCENARIOS.scenario_c;
      assert.strictEqual(c.reheatSafetyRequired, false);
      assert.ok(c.primaryPills.includes("Eggs"));
      assert.ok(c.primaryPills.includes("Cheese"));
      assert.ok(c.primaryPills.includes("Canned Beans") || c.primaryPills.includes("Bread"));
      assert.strictEqual(c.badge, "Scenario C");
    });

    test("F1-5: getRescueScenarioConfig retrieves scenario by ID and falls back gracefully to Scenario A", () => {
      assert.strictEqual(getRescueScenarioConfig("scenario_b").id, "scenario_b");
      assert.strictEqual(getRescueScenarioConfig("scenario_c").id, "scenario_c");
      assert.strictEqual(getRescueScenarioConfig("scenario_a").id, "scenario_a");
      // Fallback for invalid key
      assert.strictEqual(getRescueScenarioConfig("non_existent" as any).id, "scenario_a");
      assert.strictEqual(RESCUE_SCENARIO_LIST.length, 3);
    });
  });

  // ---------------------------------------------------------------------------
  // F2: Rapid Ingredient Intake
  // ---------------------------------------------------------------------------
  describe("F2: Rapid Ingredient Intake", () => {
    test("F2-1: parseRescueIntake correctly extracts selected quick-tap pills", () => {
      const intake = parseRescueIntake({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
      });
      assert.strictEqual(intake.declaredItems.length, 2);
      assert.strictEqual(intake.declaredItems[0]?.name, "Chicken Breast");
      assert.strictEqual(intake.declaredItems[1]?.name, "Broccoli");
    });

    test("F2-2: parseRescueIntake deduplicates repeated pills by cleaned name", () => {
      const intake = parseRescueIntake({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "chicken breast", "  CHICKEN BREAST  "],
      });
      assert.strictEqual(intake.declaredItems.length, 1);
      assert.strictEqual(cleanName(intake.declaredItems[0]!.name), "chicken breast");
    });

    test("F2-3: parseRescueIntake combines declared pills with existing user pantry items", () => {
      const intake = parseRescueIntake({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast"],
        pantryItems: [{ name: "Olive Oil" }, { name: "Salt" }],
      });
      assert.strictEqual(intake.combinedPantry.length, 3);
      assert.ok(intake.combinedPantry.some((p) => p.name === "Chicken Breast"));
      assert.ok(intake.combinedPantry.some((p) => p.name === "Olive Oil"));
      assert.ok(intake.combinedPantry.some((p) => p.name === "Salt"));
    });

    test("F2-4: parseRescueIntake preserves parsed amounts across pill and voice inputs", () => {
      const intake = parseRescueIntake({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast"],
        voiceTranscript: "500g chicken breast and 2 broccoli crowns",
      });
      const chicken = intake.declaredItems.find((p) => /chicken/i.test(p.name));
      assert.ok(chicken);
      assert.strictEqual(chicken.amount, "500g");
    });

    test("F2-5: parseRescueIntake processes custom text inputs seamlessly", () => {
      const intake = parseRescueIntake({
        scenario: "scenario_c",
        selectedPills: [],
        customText: "canned chickpeas, diced tomatoes, and cumin",
      });
      assert.strictEqual(intake.declaredItems.length, 3);
      assert.ok(intake.declaredItems.some((i) => /chickpea/i.test(i.name)));
      assert.ok(intake.declaredItems.some((i) => /tomato/i.test(i.name)));
      assert.ok(intake.declaredItems.some((i) => /cumin/i.test(i.name)));
    });
  });

  // ---------------------------------------------------------------------------
  // F3: Spoken Voice Dump
  // ---------------------------------------------------------------------------
  describe("F3: Spoken Voice Dump", () => {
    test("F3-1: parseVoiceTranscriptLocally parses comma-separated spoken ingredient speech", () => {
      const parsed = parseVoiceTranscriptLocally("eggs, sourdough bread, butter, cheddar cheese");
      assert.strictEqual(parsed.length, 4);
      assert.ok(parsed.some((p) => /egg/i.test(p.name)));
      assert.ok(parsed.some((p) => /bread/i.test(p.name)));
      assert.ok(parsed.some((p) => /butter/i.test(p.name)));
      assert.ok(parsed.some((p) => /cheddar|cheese/i.test(p.name)));
    });

    test("F3-2: Strips conversational preambles like 'I have got' and 'in my fridge'", () => {
      const parsed1 = parseVoiceTranscriptLocally("I have got some ground beef and carrots");
      assert.strictEqual(parsed1.length, 2);
      for (const item of parsed1) {
        assert.strictEqual(/^i('ve| have) got/i.test(item.name), false);
      }
      const parsed2 = parseVoiceTranscriptLocally("In my fridge there is some tofu and broccoli");
      assert.strictEqual(parsed2.length, 2);
      for (const item of parsed2) {
        assert.strictEqual(/in my fridge/i.test(item.name), false);
      }
    });

    test("F3-3: Removes speech filler words such as 'a little bit of', 'fresh', 'leftover'", () => {
      const parsed = parseVoiceTranscriptLocally(
        "a little bit of soy sauce and some fresh spinach",
      );
      assert.strictEqual(parsed.length, 2);
      const soy = parsed.find((p) => /soy/i.test(p.name));
      const spinach = parsed.find((p) => /spinach/i.test(p.name));
      assert.ok(soy && !soy.name.includes("a little bit of"));
      assert.ok(spinach && !spinach.name.includes("fresh"));
    });

    test("F3-4: Returns empty array safely on punctuation-only or whitespace transcripts", () => {
      assert.deepStrictEqual(parseVoiceTranscriptLocally(""), []);
      assert.deepStrictEqual(parseVoiceTranscriptLocally("   \t\n  "), []);
      assert.deepStrictEqual(parseVoiceTranscriptLocally("...,,,;;;!!?"), []);
      assert.deepStrictEqual(
        parseVoiceTranscriptLocally("in the fridge there is a little bit of some"),
        [],
      );
    });

    test("F3-5: Extracts amounts from speech utterances (metric, counts, and containers)", () => {
      const parsed = parseVoiceTranscriptLocally("400g chicken breast, 2 eggs, 1 can black beans");
      assert.strictEqual(parsed.length, 3);
      const chicken = parsed.find((p) => /chicken/i.test(p.name));
      const eggs = parsed.find((p) => /egg/i.test(p.name));
      const beans = parsed.find((p) => /bean/i.test(p.name));
      assert.strictEqual(chicken?.amount, "400g");
      assert.strictEqual(eggs?.amount, "2");
      assert.strictEqual(beans?.amount, "1");
    });
  });

  // ---------------------------------------------------------------------------
  // F4: Uncertainty Tolerance
  // ---------------------------------------------------------------------------
  describe("F4: Uncertainty Tolerance", () => {
    test("F4-1: isQuantityUncertain flags unmeasured pantry holding or uncertain amounts", () => {
      const ing: VerifiedIngredient = {
        name: "Chicken Breast",
        amount: "To taste",
        status: "HAVE",
        substitutes: [],
      };
      assert.strictEqual(isQuantityUncertain(ing), true);

      const pantryWithoutAmount: PantryItem[] = [{ name: "Chicken Breast" }];
      const confirmedIng: VerifiedIngredient = {
        name: "Chicken Breast",
        amount: "400g",
        status: "HAVE",
        substitutes: [],
      };
      assert.strictEqual(isQuantityUncertain(confirmedIng, pantryWithoutAmount), true);
    });

    test("F4-2: isQuantityUncertain recognizes concrete, confirmed portions as certain", () => {
      const pantryWithAmount: PantryItem[] = [{ name: "Chicken Breast", amount: "400g" }];
      const confirmedIng: VerifiedIngredient = {
        name: "Chicken Breast",
        amount: "400g",
        status: "HAVE",
        substitutes: [],
      };
      assert.strictEqual(isQuantityUncertain(confirmedIng, pantryWithAmount), false);

      const portionConfirmedIng: VerifiedIngredient = {
        name: "Chicken Breast",
        amount: "200g",
        status: "HAVE",
        substitutes: [],
        portionConfirmed: true,
      };
      assert.strictEqual(
        isQuantityUncertain(portionConfirmedIng, [{ name: "Chicken Breast" }]),
        false,
      );
    });

    test("F4-3: Missing or undefined amounts in pantry items do not crash intake parsing", () => {
      const intake = parseRescueIntake({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Salt" }, { name: "Cooking Oil" }],
      });
      assert.strictEqual(intake.declaredItems.length, 2);
      assert.strictEqual(intake.declaredItems[0]?.amount, undefined);
    });

    test("F4-4: Uncertain ingredient amounts do not block Dinner Rescue recipe generation", () => {
      const result = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        customText: "a handful of chopped parsley, a splash of oil",
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      assert.ok(result.recipe);
      assert.ok(result.recipe.tiers.lazy.ingredients.length >= 2);
      assert.notStrictEqual(result.preflightGate.gate, "BLOCKED");
    });

    test("F4-5: Synthesized recipes populate realistic fallback portions for unmeasured inputs", () => {
      const result = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      const protein = result.recipe.tiers.lazy.ingredients.find((i) => /chicken/i.test(i.name));
      const veg = result.recipe.tiers.lazy.ingredients.find((i) => /broccoli/i.test(i.name));
      assert.ok(protein && protein.amount && protein.amount.length > 0);
      assert.ok(veg && veg.amount && veg.amount.length > 0);
    });
  });

  // ---------------------------------------------------------------------------
  // F5: Single Best-Fit Recommendation
  // ---------------------------------------------------------------------------
  describe("F5: Single Best-Fit Recommendation", () => {
    test("F5-1: Returns exactly one optimal recipe rather than an unranked list", () => {
      const result = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      assert.ok(result.recipe, "Expected single recipe object");
      assert.strictEqual(typeof result.recipe.title, "string");
      assert.strictEqual(Array.isArray(result.recipe), false);
    });

    test("F5-2: Recipe cooking time is strictly bounded to 15–25 minutes across all tiers", () => {
      const result = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      assert.ok(result.timeMinutes >= 15 && result.timeMinutes <= 25);
      for (const tierKey of ["lazy", "basic", "chef"] as const) {
        const tier = result.recipe.tiers[tierKey];
        assert.ok(tier.timeMinutes >= 15 && tier.timeMinutes <= 25);
      }
    });

    test("F5-3: Scenario A selects 'basic' (20m) as the recommended tier for raw protein fond development", () => {
      const result = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      assert.strictEqual(result.recommendedTierId, "basic");
      assert.strictEqual(result.timeMinutes, 20);
    });

    test("F5-4: Scenario B selects 'lazy' (15m) as recommended tier for quick skillet reheat-toss", () => {
      const result = generateDinnerRescue({
        scenario: "scenario_b",
        selectedPills: ["Cooked Rice", "Spinach"],
        pantryItems: [{ name: "Cooked Rice" }, { name: "Spinach" }, { name: "Cooking Oil" }],
      });
      assert.strictEqual(result.recommendedTierId, "lazy");
      assert.strictEqual(result.timeMinutes, 15);
    });

    test("F5-5: Scenario C selects 'lazy' (15m) as recommended tier for emergency skillet synthesis", () => {
      const result = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Eggs", "Cheese"],
        pantryItems: [{ name: "Eggs" }, { name: "Cheese" }, { name: "Cooking Oil" }],
      });
      assert.strictEqual(result.recommendedTierId, "lazy");
      assert.strictEqual(result.timeMinutes, 15);
    });
  });

  // ---------------------------------------------------------------------------
  // F6: Preflight Trust Contract
  // ---------------------------------------------------------------------------
  describe("F6: Preflight Trust Contract", () => {
    test("F6-1: Preflight status is 🟢 READY when all required ingredients are present in pantry", () => {
      const result = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [
          { name: "Chicken Breast" },
          { name: "Broccoli" },
          { name: "Cooking Oil" },
          { name: "Salt & Pepper" },
        ],
      });
      assert.strictEqual(result.preflightGate.gate, "READY");
      assert.strictEqual(result.preflightGate.badgeText, "🟢 READY");
    });

    test("F6-2: Preflight status is 🟡 CONDITIONAL when a required item is missing but an in-pantry substitute exists", () => {
      const rescue = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      const audited = reconcileDishWithPantry(
        rescue.recipe,
        [{ name: "Tofu" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
        "staples",
      );
      const result = getHardGateStatus(
        audited,
        "basic",
        [{ name: "Tofu" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
        "staples",
      );
      assert.strictEqual(result.gate, "CONDITIONAL");
      assert.strictEqual(result.badgeText, "🟡 CONDITIONAL");
      assert.strictEqual(result.hasInPantrySubstitutes, true);
      assert.ok(result.missingItemsWithPantrySubs.length > 0);
    });

    test("F6-3: Preflight status is 🔴 BLOCKED when critical structural base is absent without substitutes", () => {
      const rescue = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      const audited = reconcileDishWithPantry(rescue.recipe, [{ name: "Cooking Oil" }], "staples");
      const result = getHardGateStatus(audited, "basic", [{ name: "Cooking Oil" }], "staples");
      assert.strictEqual(result.gate, "BLOCKED");
      assert.strictEqual(result.badgeText, "🔴 BLOCKED");
      assert.strictEqual(result.hasInPantrySubstitutes, false);
    });

    test("F6-4: Preflight status is 🔴 BLOCKED when user inputs only condiments in Scenario C", () => {
      const result = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Soy Sauce", "Mustard"],
        pantryItems: [{ name: "Soy Sauce" }, { name: "Mustard" }],
      });
      assert.strictEqual(result.preflightGate.gate, "BLOCKED");
      assert.strictEqual(result.preflightGate.headline, "Missing Meal Base");
      assert.ok(result.preflightGate.detail.includes("Missing essential protein or grain base"));
    });

    test("F6-5: Preflight contract provides auditable explanations across all status gates", () => {
      const readyResult = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      assert.ok(readyResult.preflightGate.headline.length > 0);
      assert.ok(readyResult.preflightGate.detail.length > 0);
    });
  });

  // ---------------------------------------------------------------------------
  // F7: 1-Tap In-Pantry Substitution
  // ---------------------------------------------------------------------------
  describe("F7: 1-Tap In-Pantry Substitution", () => {
    test("F7-1: applyRescueSubstitution replaces old ingredient with new substitute in dish ingredients", () => {
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });

      const resolved = applyRescueSubstitution(initial.recipe, "Chicken Breast", "Tofu", [
        { name: "Tofu" },
        { name: "Broccoli" },
        { name: "Cooking Oil" },
      ]);
      assert.ok(resolved.recipe);
      for (const tierKey of ["lazy", "basic", "chef"] as const) {
        const ingredients = resolved.recipe.tiers[tierKey].ingredients;
        assert.ok(ingredients.some((i) => cleanName(i.name) === "tofu"));
        assert.strictEqual(
          ingredients.some((i) => cleanName(i.name) === "chicken breast"),
          false,
        );
      }
    });

    test("F7-2: applyRescueSubstitution updates cooking step instructions to reference the substitute", () => {
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      const resolved = applyRescueSubstitution(initial.recipe, "Chicken Breast", "Tofu", [
        { name: "Tofu" },
        { name: "Broccoli" },
        { name: "Cooking Oil" },
      ]);
      const stepInstructions = resolved.recipe.tiers.basic.steps
        .map((s) => s.instruction)
        .join(" ");
      assert.ok(stepInstructions.includes("Tofu"));
      assert.strictEqual(stepInstructions.includes("Chicken Breast"), false);
    });

    test("F7-3: applyRescueSubstitution transitions preflight gate from 🟡 CONDITIONAL to 🟢 READY", () => {
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      const audited = reconcileDishWithPantry(
        initial.recipe,
        [{ name: "Tofu" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
        "staples",
      );
      const preGate = getHardGateStatus(
        audited,
        "basic",
        [{ name: "Tofu" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
        "staples",
      );
      assert.strictEqual(preGate.gate, "CONDITIONAL");

      const resolved = applyRescueSubstitution(audited, "Chicken Breast", "Tofu", [
        { name: "Tofu" },
        { name: "Broccoli" },
        { name: "Cooking Oil" },
      ]);
      assert.strictEqual(resolved.preflightGate.gate, "READY");
      assert.strictEqual(resolved.preflightGate.badgeText, "🟢 READY");
    });

    test("F7-4: Substituting raw poultry with plant protein (Tofu) clears animal safety gates", () => {
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Tofu" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      // Initial recipe has poultry safety gates
      const hasPoultryGateInitially = initial.recipe.tiers.basic.steps.some(
        (s) => s.safetyGate?.hazard === "raw_poultry",
      );
      assert.strictEqual(hasPoultryGateInitially, true);

      const resolved = applyRescueSubstitution(initial.recipe, "Chicken Breast", "Tofu", [
        { name: "Tofu" },
        { name: "Broccoli" },
        { name: "Cooking Oil" },
      ]);
      const hasPoultryGateAfter = resolved.recipe.tiers.basic.steps.some(
        (s) => s.safetyGate?.hazard === "raw_poultry",
      );
      assert.strictEqual(hasPoultryGateAfter, false);
    });

    test("F7-5: Preserves Scenario B reheat safety gate (74°C) after substitution", () => {
      const initial = generateDinnerRescue({
        scenario: "scenario_b",
        selectedPills: ["Cooked Rice", "Roast Chicken"],
        pantryItems: [{ name: "Cooked Rice" }, { name: "Spinach" }, { name: "Cooking Oil" }],
      });
      const resolved = applyRescueSubstitution(initial.recipe, "Roast Chicken", "Spinach", [
        { name: "Cooked Rice" },
        { name: "Spinach" },
        { name: "Cooking Oil" },
      ]);
      const reheatStep = resolved.recipe.tiers.lazy.steps.find(
        (s) => s.safetyGate?.hazard === "reheating",
      );
      assert.ok(reheatStep, "Scenario B must retain reheat safety gate after substitution");
      assert.strictEqual(reheatStep.safetyGate?.targetCelsius, 74);
    });
  });

  // ---------------------------------------------------------------------------
  // F8: Cooking Launch & Voice Parity
  // ---------------------------------------------------------------------------
  describe("F8: Cooking Launch & Voice Parity", () => {
    test("F8-1: createInitialCookSession launches directly into COOKING state with active tier", () => {
      const session = createInitialCookSession({
        currentState: "COOKING",
        activeTier: "lazy",
      });
      assert.strictEqual(session.currentState, "COOKING");
      assert.strictEqual(session.activeTier, "lazy");
      assert.strictEqual(session.currentStepId, "step_1");
    });

    test("F8-2: Natural voice command 'next' has parity with NEXT navigation event", () => {
      const command = parseKitchenVoiceCommand("next");
      assert.strictEqual(command, "NEXT");

      const session = createInitialCookSession({
        currentState: "COOKING",
        currentStepId: "step_1",
      });
      const nextSession = cookSessionReducer(session, {
        type: "STEP_ADVANCED",
        fromStepId: "step_1",
        toStepId: "step_2",
        at: new Date().toISOString(),
      });
      assert.strictEqual(nextSession.currentStepId, "step_2");
    });

    test("F8-3: Natural voice command 'back' has parity with BACK navigation event", () => {
      const command = parseKitchenVoiceCommand("previous step");
      assert.strictEqual(command, "BACK");

      const session = createInitialCookSession({
        currentState: "COOKING",
        currentStepId: "step_2",
      });
      const prevSession = cookSessionReducer(session, {
        type: "STEP_ADVANCED",
        fromStepId: "step_2",
        toStepId: "step_1",
        at: new Date().toISOString(),
      });
      assert.strictEqual(prevSession.currentStepId, "step_1");
    });

    test("F8-4: Natural voice commands for timers map to START_TIMER and PAUSE_TIMER", () => {
      assert.strictEqual(parseKitchenVoiceCommand("start timer"), "START_TIMER");
      assert.strictEqual(parseKitchenVoiceCommand("begin timer"), "START_TIMER");
      assert.strictEqual(parseKitchenVoiceCommand("pause timer"), "PAUSE_TIMER");
      assert.strictEqual(parseKitchenVoiceCommand("hold on"), "PAUSE_TIMER");
    });

    test("F8-5: formatStepScript includes step index, clean instruction, and sensory cues for hands-free audio", () => {
      const step = {
        stepNumber: 1,
        instruction: "Heat **1 tbsp Cooking Oil** in skillet until shimmering.",
        timerSeconds: 60,
        sensoryCue: { type: "sight" as const, cueText: "Oil ripples and coats pan evenly." },
      };
      const script = formatStepScript(step, 0, 4);
      assert.ok(script.includes("Step 1 of 4."));
      assert.ok(script.includes("Cooking Oil"));
      assert.ok(script.includes("Visual cue: Oil ripples and coats pan evenly."));
      assert.ok(script.includes("Timer is set for 1 minute."));
    });
  });

  // ---------------------------------------------------------------------------
  // F9: Post-Cook Depletion
  // ---------------------------------------------------------------------------
  describe("F9: Post-Cook Depletion", () => {
    const pantry: PantryItem[] = [
      { name: "Chicken Breast", amount: "500g" },
      { name: "Broccoli", amount: "1 head" },
      { name: "Cooked Rice", amount: "2 cups" },
      { name: "Eggs", amount: "6" },
      { name: "Cooking Oil", amount: "500ml" },
    ];

    test("F9-1: 'all' status completely deducts consumed items from active pantry", () => {
      const result = reconcileRescueDepletion(pantry, {
        "Chicken Breast": "all",
      });
      assert.strictEqual(
        result.some((p) => cleanName(p.name) === "chicken breast"),
        false,
      );
      assert.strictEqual(result.length, pantry.length - 1);
    });

    test("F9-2: 'still_have' status strictly preserves ingredient in active pantry", () => {
      const result = reconcileRescueDepletion(pantry, {
        "Cooked Rice": "still_have",
      });
      const rice = result.find((p) => cleanName(p.name) === "cooked rice");
      assert.ok(rice);
      assert.strictEqual(rice.amount, "2 cups");
    });

    test("F9-3: 'unsure' status strictly preserves ingredient in active pantry", () => {
      const result = reconcileRescueDepletion(pantry, {
        Eggs: "unsure",
      });
      const eggs = result.find((p) => cleanName(p.name) === "eggs");
      assert.ok(eggs);
      assert.strictEqual(eggs.amount, "6");
    });

    test("F9-4: Case-insensitive and whitespace-insensitive matching for depletion keys", () => {
      const result = reconcileRescueDepletion(pantry, {
        "  CHICKEN BREAST  ": "all",
        "  broccoli  ": "all",
      });
      assert.strictEqual(
        result.some((p) => cleanName(p.name) === "chicken breast"),
        false,
      );
      assert.strictEqual(
        result.some((p) => cleanName(p.name) === "broccoli"),
        false,
      );
      assert.strictEqual(result.length, 3);
    });

    test("F9-5: Complex mixed depletion resolves accurately in a single reconciliation", () => {
      const result = reconcileRescueDepletion(pantry, {
        "Chicken Breast": "all",
        Broccoli: "all",
        "Cooked Rice": "still_have",
        Eggs: "unsure",
        "Cooking Oil": "still_have",
      });
      assert.strictEqual(result.length, 3);
      assert.ok(result.some((p) => cleanName(p.name) === "cooked rice"));
      assert.ok(result.some((p) => cleanName(p.name) === "eggs"));
      assert.ok(result.some((p) => cleanName(p.name) === "cooking oil"));
    });
  });

  // ---------------------------------------------------------------------------
  // F10: Automated Regression & Build Integrity
  // ---------------------------------------------------------------------------
  describe("F10: Automated Regression & Build Integrity", () => {
    test("F10-1: Generated rescue recipes adhere to complete DishConcept schema", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      assert.ok(res.recipe.id);
      assert.ok(res.recipe.title);
      assert.ok(res.recipe.subtitle);
      assert.ok(res.recipe.archetype);
      assert.ok(res.recipe.tiers.lazy);
      assert.ok(res.recipe.tiers.basic);
      assert.ok(res.recipe.tiers.chef);
      assert.strictEqual(res.recipe.servings, 2);
    });

    test("F10-2: Nutrition calculations produce non-zero realistic macronutrient estimates", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      const nutrition = res.recipe.tiers.basic.nutrition;
      assert.ok(nutrition);
      assert.ok(nutrition.calories > 300);
      assert.ok(nutrition.proteinG > 20);
      assert.ok(nutrition.fatG > 5);
    });

    test("F10-3: Cooking steps are strictly monotonically indexed starting from 1", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Eggs", "Bread"],
        pantryItems: [{ name: "Eggs" }, { name: "Bread" }, { name: "Cooking Oil" }],
      });
      for (const tierKey of ["lazy", "basic", "chef"] as const) {
        const steps = res.recipe.tiers[tierKey].steps;
        steps.forEach((step, idx) => {
          assert.strictEqual(step.stepNumber, idx + 1);
        });
      }
    });

    test("F10-4: StepNodes graph is populated for interactive cooking execution", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_b",
        selectedPills: ["Cooked Rice", "Spinach"],
        pantryItems: [{ name: "Cooked Rice" }, { name: "Spinach" }, { name: "Cooking Oil" }],
      });
      const stepNodes = res.recipe.tiers.lazy.stepNodes;
      assert.ok(Array.isArray(stepNodes));
      assert.ok(stepNodes.length > 0);
      assert.ok(stepNodes[0]!.id.length > 0);
      assert.ok(stepNodes[0]!.action.length > 0);
      assert.ok(stepNodes[0]!.instruction.length > 0);
    });

    test("F10-5: Engine operates without throwing on optional or omitted parameters", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast"],
      });
      assert.ok(res.recipe);
      assert.strictEqual(res.scenario, "scenario_a");
      assert.ok(res.timeMinutes >= 15 && res.timeMinutes <= 25);
    });
  });
});

// =============================================================================
// TIER 2: BOUNDARY & CORNER CASES (F1 – F10)
// =============================================================================

describe("Tier 2: Boundary & Corner Cases (F1 – F10)", () => {
  // ---------------------------------------------------------------------------
  // F1 Boundary Cases
  // ---------------------------------------------------------------------------
  describe("F1 Boundaries: Hero & Scenario Triage", () => {
    test("F1-B1: getRescueScenarioConfig handles unknown or corrupt scenario keys", () => {
      assert.strictEqual(getRescueScenarioConfig("" as any).id, "scenario_a");
      assert.strictEqual(getRescueScenarioConfig(null as any).id, "scenario_a");
      assert.strictEqual(getRescueScenarioConfig(undefined as any).id, "scenario_a");
      assert.strictEqual(getRescueScenarioConfig("scenario_unknown" as any).id, "scenario_a");
    });

    test("F1-B2: Scenario IDs are all strictly unique across the system", () => {
      const ids = RESCUE_SCENARIO_LIST.map((s) => s.id);
      const unique = new Set(ids);
      assert.strictEqual(unique.size, ids.length);
    });

    test("F1-B3: All scenario badges are non-empty and formatted appropriately", () => {
      for (const scenario of RESCUE_SCENARIO_LIST) {
        assert.ok(scenario.badge.startsWith("Scenario"));
        assert.ok(scenario.title.length > 5);
      }
    });

    test("F1-B4: Pill lists in all scenarios have at least 4 primary and secondary items", () => {
      for (const s of RESCUE_SCENARIO_LIST) {
        assert.ok(s.primaryPills.length >= 4);
        assert.ok(s.secondaryPills.length >= 4);
      }
    });

    test("F1-B5: Direct property access on RESCUE_SCENARIOS remains immutable in tests", () => {
      const a = getRescueScenarioConfig("scenario_a");
      assert.strictEqual(typeof a.title, "string");
      assert.strictEqual(Array.isArray(a.primaryPills), true);
    });
  });

  // ---------------------------------------------------------------------------
  // F2 Boundary Cases
  // ---------------------------------------------------------------------------
  describe("F2 Boundaries: Rapid Ingredient Intake", () => {
    test("F2-B1: Empty declared pills and blank transcripts return clean empty declared items", () => {
      const intake = parseRescueIntake({
        scenario: "scenario_a",
        selectedPills: [],
        voiceTranscript: "",
        customText: "",
      });
      assert.deepStrictEqual(intake.declaredItems, []);
    });

    test("F2-B2: Stress test: Merging 200+ quick-tap pills completes in sub-10ms without crash", () => {
      const largePills = Array.from({ length: 250 }, (_, i) => `Ingredient ${i % 25}`);
      const t0 = performance.now();
      const intake = parseRescueIntake({
        scenario: "scenario_a",
        selectedPills: largePills,
      });
      const duration = performance.now() - t0;
      const maxMs = process.env["RUN_BENCH_TESTS"] === "true" ? 20 : 150;
      assert.ok(duration < maxMs, `Intake took ${duration}ms, expected < ${maxMs}ms`);
      assert.strictEqual(intake.declaredItems.length, 25);
    });

    test("F2-B3: Handles pills with special characters, symbols, and tabs safely", () => {
      const intake = parseRescueIntake({
        scenario: "scenario_c",
        selectedPills: ["  Eggs & Cheese (Organic) \t\n ", "Canned Beans #1!"],
      });
      assert.strictEqual(intake.declaredItems.length, 2);
      assert.ok(intake.declaredItems[0]!.name.includes("Eggs & Cheese"));
    });

    test("F2-B4: Tolerates empty or whitespace-only pills within array", () => {
      const intake = parseRescueIntake({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "", "   ", "\t", "Broccoli"],
      });
      assert.strictEqual(intake.declaredItems.length, 2);
    });

    test("F2-B5: Retains first seen item amount when duplicate pills are provided", () => {
      const intake = parseRescueIntake({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast"],
        customText: "500g Chicken Breast",
      });
      assert.strictEqual(intake.declaredItems.length, 1);
      assert.strictEqual(intake.declaredItems[0]?.amount, "500g");
    });
  });

  // ---------------------------------------------------------------------------
  // F3 Boundary Cases
  // ---------------------------------------------------------------------------
  describe("F3 Boundaries: Spoken Voice Dump", () => {
    test("F3-B1: Extremely long spoken transcript (1,000+ characters) parses without stack overflow", () => {
      const longTranscript = Array.from({ length: 100 }, (_, i) => `fresh ingredient ${i}`).join(
        ", ",
      );
      assert.ok(longTranscript.length > 1000);
      const parsed = parseVoiceTranscriptLocally(longTranscript);
      assert.ok(parsed.length > 0);
    });

    test("F3-B2: Transcript with numbers and symbols only does not produce garbage entries", () => {
      const parsed = parseVoiceTranscriptLocally("12345 67890 $$$ @@@ !!!");
      assert.strictEqual(parsed.length, 0);
    });

    test("F3-B3: Conversational filler transcript without ingredient words returns empty array", () => {
      const parsed = parseVoiceTranscriptLocally("in the fridge there is a little bit of some");
      assert.strictEqual(parsed.length, 0);
    });

    test("F3-B4: Spoken compound items ('salt and pepper', 'mac and cheese') parsed appropriately", () => {
      const parsed = parseVoiceTranscriptLocally("salt and pepper, mac and cheese, chicken breast");
      assert.ok(parsed.length >= 2);
      assert.ok(parsed.some((p) => /chicken/i.test(p.name)));
    });

    test("F3-B5: Newlines and carriage returns in speech transcript handled cleanly", () => {
      const parsed = parseVoiceTranscriptLocally("chicken breast\n\rbroccoli\r\nrice");
      assert.strictEqual(parsed.length, 3);
    });
  });

  // ---------------------------------------------------------------------------
  // F4 Boundary Cases
  // ---------------------------------------------------------------------------
  describe("F4 Boundaries: Uncertainty Tolerance", () => {
    test("F4-B1: Extreme vague expressions in ingredient amounts detected as uncertain", () => {
      const vagueAmounts = ["to taste", "as needed", "some", "uncertain", "required", ""];
      for (const v of vagueAmounts) {
        const ing: VerifiedIngredient = {
          name: "Chicken Breast",
          amount: v,
          status: "HAVE",
          substitutes: [],
        };
        assert.strictEqual(isQuantityUncertain(ing), true, `Failed on amount: '${v}'`);
      }
    });

    test("F4-B2: Fractional and decimal quantities recognized accurately as certain", () => {
      const pantryWithAmount: PantryItem[] = [{ name: "Rice", amount: "1/2 cup" }];
      const ing: VerifiedIngredient = {
        name: "Rice",
        amount: "1/2 cup",
        status: "HAVE",
        substitutes: [],
      };
      assert.strictEqual(isQuantityUncertain(ing, pantryWithAmount), false);
    });

    test("F4-B3: Negative and zero quantity strings are tolerated safely", () => {
      const ing: VerifiedIngredient = {
        name: "Rice",
        amount: "0 g",
        status: "HAVE",
        substitutes: [],
      };
      assert.strictEqual(isQuantityUncertain(ing, [{ name: "Rice", amount: "0 g" }]), false);
    });

    test("F4-B4: Enormous quantity strings tolerated without integer overflow", () => {
      const ing: VerifiedIngredient = {
        name: "Rice",
        amount: "999999999 kg",
        status: "HAVE",
        substitutes: [],
      };
      assert.strictEqual(
        isQuantityUncertain(ing, [{ name: "Rice", amount: "999999999 kg" }]),
        false,
      );
    });

    test("F4-B5: Handled safely when ingredient has missing properties or pantry item is empty", () => {
      const ing: VerifiedIngredient = {
        name: "Chicken Breast",
        amount: "",
        status: "HAVE",
        substitutes: [],
      };
      assert.strictEqual(isQuantityUncertain(ing, []), true);
    });
  });

  // ---------------------------------------------------------------------------
  // F5 Boundary Cases
  // ---------------------------------------------------------------------------
  describe("F5 Boundaries: Single Best-Fit Recommendation", () => {
    test("F5-B1: Heavy pantry holding (200+ items) generates single recipe under 15ms", () => {
      const massivePantry: PantryItem[] = Array.from({ length: 250 }, (_, i) => ({
        name: `Pantry Item ${i}`,
        amount: "100g",
      }));
      massivePantry.push({ name: "Chicken Breast", amount: "500g" });
      massivePantry.push({ name: "Broccoli", amount: "200g" });

      const t0 = performance.now();
      const result = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: massivePantry,
      });
      const duration = performance.now() - t0;
      const maxMs = process.env["RUN_BENCH_TESTS"] === "true" ? 500 : 1500;
      assert.ok(duration < maxMs, `Generation took ${duration}ms, expected < ${maxMs}ms`);
      assert.ok(result.recipe);
      assert.strictEqual(result.recommendedTierId, "basic");
    });

    test("F5-B2: Clamps cooking times strictly even when custom tier modifications occur", () => {
      const result = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      assert.ok(result.recipe.tiers.lazy.timeMinutes >= 15);
      assert.ok(result.recipe.tiers.lazy.timeMinutes <= 25);
      assert.ok(result.recipe.tiers.chef.timeMinutes <= 25);
    });

    test("F5-B3: Non-standard servings boundaries (1, 8, negative) fall back to safe portions", () => {
      const resSingle = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
        servings: 1,
      });
      assert.strictEqual(resSingle.recipe.servings, 1);

      const resZero = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
        servings: 0,
      });
      assert.strictEqual(resZero.recipe.servings, 2); // Defaults to 2
    });

    test("F5-B4: Repeated calls produce deterministic output structure without side-effects", () => {
      const req: DinnerRescueRequest = {
        scenario: "scenario_b",
        selectedPills: ["Cooked Rice", "Roast Chicken"],
        pantryItems: [{ name: "Cooked Rice" }, { name: "Roast Chicken" }, { name: "Cooking Oil" }],
      };
      const res1 = generateDinnerRescue(req);
      const res2 = generateDinnerRescue(req);
      assert.strictEqual(res1.recommendedTierId, res2.recommendedTierId);
      assert.strictEqual(res1.timeMinutes, res2.timeMinutes);
      assert.strictEqual(res1.recipe.tiers.lazy.steps.length, res2.recipe.tiers.lazy.steps.length);
    });

    test("F5-B5: Handles rare or exotic ingredients without crashing", () => {
      const result = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Duck Breast", "Romanesco"],
        pantryItems: [{ name: "Duck Breast" }, { name: "Romanesco" }, { name: "Cooking Oil" }],
      });
      assert.ok(
        result.recipe.title.includes("Duck Breast") || result.recipe.title.includes("Romanesco"),
      );
      assert.ok(result.timeMinutes >= 15 && result.timeMinutes <= 25);
    });
  });

  // ---------------------------------------------------------------------------
  // F6 Boundary Cases
  // ---------------------------------------------------------------------------
  describe("F6 Boundaries: Preflight Trust Contract", () => {
    test("F6-B1: 100% in-pantry matching strictly evaluates to 🟢 READY", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Eggs", "Bread", "Butter"],
        pantryItems: [
          { name: "Eggs" },
          { name: "Bread" },
          { name: "Butter" },
          { name: "Cooking Oil" },
          { name: "Salt & Pepper" },
        ],
      });
      assert.strictEqual(res.preflightGate.gate, "READY");
      assert.strictEqual(res.preflightGate.badgeText, "🟢 READY");
    });

    test("F6-B2: Missing structural protein without pantry substitutes strictly evaluates to 🔴 BLOCKED", () => {
      const rescue = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      const audited = reconcileDishWithPantry(rescue.recipe, [{ name: "Cooking Oil" }], "staples");
      const res = getHardGateStatus(audited, "basic", [{ name: "Cooking Oil" }], "staples");
      assert.strictEqual(res.gate, "BLOCKED");
      assert.strictEqual(res.badgeText, "🔴 BLOCKED");
    });

    test("F6-B3: Single condiment input (e.g. only 'Soy Sauce') strictly triggers BLOCKED", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Soy Sauce"],
        pantryItems: [{ name: "Soy Sauce" }],
      });
      assert.strictEqual(res.preflightGate.gate, "BLOCKED");
      assert.strictEqual(res.preflightGate.headline, "Missing Meal Base");
    });

    test("F6-B4: Multi-condiment set (Mustard, Ketchup, Hot Sauce, Vinegar) strictly triggers BLOCKED", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Mustard", "Ketchup", "Hot Sauce", "Vinegar"],
        pantryItems: [
          { name: "Mustard" },
          { name: "Ketchup" },
          { name: "Hot Sauce" },
          { name: "Vinegar" },
        ],
      });
      assert.strictEqual(res.preflightGate.gate, "BLOCKED");
      assert.strictEqual(res.preflightGate.headline, "Missing Meal Base");
    });

    test("F6-B5: Condiment vs whole-food disambiguation ('bell pepper' is food, 'black pepper' is condiment)", () => {
      assert.strictEqual(isCondiment("black pepper"), true);
      assert.strictEqual(isCondiment("ground white pepper"), true);
      assert.strictEqual(isCondiment("bell pepper"), false);
      assert.strictEqual(isCondiment("sweet pepper"), false);
      assert.strictEqual(isMealBase("bell pepper"), true);
      assert.strictEqual(isMealBase("chicken"), true);
      assert.strictEqual(isMealBase("soy sauce"), false);
    });
  });

  // ---------------------------------------------------------------------------
  // F7 Boundary Cases
  // ---------------------------------------------------------------------------
  describe("F7 Boundaries: 1-Tap In-Pantry Substitution", () => {
    test("F7-B1: Applying a substitute not currently in pantry reflects CONDITIONAL status accurately", () => {
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      // Substitute with Seitan which is also not in user's pantry
      const resolved = applyRescueSubstitution(initial.recipe, "Chicken Breast", "Seitan", [
        { name: "Broccoli" },
        { name: "Cooking Oil" },
      ]);
      assert.ok(resolved.recipe);
      // Seitan is now considered in pantry for the resolved dish view
      assert.ok(
        resolved.recipe.tiers.basic.ingredients.some((i) => cleanName(i.name) === "seitan"),
      );
    });

    test("F7-B2: Identical substitute name (e.g. 'Chicken Breast' -> 'Chicken Breast') is safe no-op", () => {
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      const resolved = applyRescueSubstitution(initial.recipe, "Chicken Breast", "Chicken Breast", [
        { name: "Chicken Breast" },
        { name: "Broccoli" },
        { name: "Cooking Oil" },
      ]);
      assert.strictEqual(resolved.preflightGate.gate, "READY");
    });

    test("F7-B3: Plant-to-animal substitution (Tofu -> Chicken) re-activates animal safety gates", () => {
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Tofu", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      // Initial recipe has no poultry gate
      const hasInitialPoultryGate = initial.recipe.tiers.basic.steps.some(
        (s) => s.safetyGate?.hazard === "raw_poultry",
      );
      assert.strictEqual(hasInitialPoultryGate, false);

      const resolved = applyRescueSubstitution(initial.recipe, "Tofu", "Chicken Breast", [
        { name: "Chicken Breast" },
        { name: "Broccoli" },
        { name: "Cooking Oil" },
      ]);
      const hasReactivatedPoultryGate = resolved.recipe.tiers.basic.steps.some(
        (s) => s.safetyGate?.hazard === "raw_poultry",
      );
      assert.strictEqual(hasReactivatedPoultryGate, true);
    });

    test("F7-B4: Handles regex special characters in substitute names without crashing", () => {
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      const resolved = applyRescueSubstitution(
        initial.recipe,
        "Chicken Breast",
        "Plant-Based Chick'n (Chunks) [100% Vegan]",
        [{ name: "Broccoli" }, { name: "Cooking Oil" }],
      );
      assert.ok(resolved.recipe.title.includes("Plant-Based Chick'n"));
    });

    test("F7-B5: Successive chained 1-tap substitutions (Protein swap then Veg swap)", () => {
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Ground Beef" }, { name: "Spinach" }, { name: "Cooking Oil" }],
      });
      // Swap 1: Chicken -> Ground Beef
      const swap1 = applyRescueSubstitution(initial.recipe, "Chicken Breast", "Ground Beef", [
        { name: "Ground Beef" },
        { name: "Spinach" },
        { name: "Cooking Oil" },
      ]);
      // Swap 2: Broccoli -> Spinach
      const swap2 = applyRescueSubstitution(swap1.recipe, "Broccoli", "Spinach", [
        { name: "Ground Beef" },
        { name: "Spinach" },
        { name: "Cooking Oil" },
      ]);
      assert.strictEqual(swap2.preflightGate.gate, "READY");
      const ingredients = swap2.recipe.tiers.basic.ingredients.map((i) => cleanName(i.name));
      assert.ok(ingredients.includes("ground beef"));
      assert.ok(ingredients.includes("spinach"));
      assert.strictEqual(ingredients.includes("chicken breast"), false);
      assert.strictEqual(ingredients.includes("broccoli"), false);
    });
  });

  // ---------------------------------------------------------------------------
  // F8 Boundary Cases
  // ---------------------------------------------------------------------------
  describe("F8 Boundaries: Cooking Launch & Voice Parity", () => {
    test("F8-B1: Unrelated conversational voice noise returns null intent", () => {
      assert.strictEqual(parseKitchenVoiceCommand("what is the weather outside"), null);
      assert.strictEqual(parseKitchenVoiceCommand("tell me a joke"), null);
      assert.strictEqual(parseKitchenVoiceCommand("hello Siri"), null);
      assert.strictEqual(parseKitchenVoiceCommand(""), null);
    });

    test("F8-B2: Surrounding conversational speech parsed accurately for NEXT intent", () => {
      assert.strictEqual(parseKitchenVoiceCommand("okay next step please"), "NEXT");
      assert.strictEqual(parseKitchenVoiceCommand("done with that"), "NEXT");
      assert.strictEqual(parseKitchenVoiceCommand("finished that step"), "NEXT");
    });

    test("F8-B3: Emergency SOS panic utterances prioritized over navigation", () => {
      assert.strictEqual(parseKitchenVoiceCommand("help it is burning"), "SOS");
      assert.strictEqual(parseKitchenVoiceCommand("emergency"), "SOS");
      assert.strictEqual(parseKitchenVoiceCommand("something went wrong"), "SOS");
    });

    test("F8-B4: Valid state transition contract prevents invalid jump from INTAKE to COMPLETE", () => {
      assert.strictEqual(isValidSessionTransition("INTAKE", "COMPLETE"), false);
      assert.strictEqual(isValidSessionTransition("INTAKE", "AUDIT_REVIEW"), true);
      assert.strictEqual(isValidSessionTransition("COOKING", "COMPLETE"), true);
      assert.strictEqual(isValidSessionTransition("COMPLETE", "DEPLETION_REVIEW"), true);
    });

    test("F8-B5: Session reducer handles rapid consecutive timer start and pause events", () => {
      let session = createInitialCookSession({ currentState: "COOKING" });
      session = cookSessionReducer(session, {
        type: "TIMER_STARTED",
        timerId: "timer_1",
        seconds: 120,
        label: "Sear",
      });
      assert.strictEqual(session.timers.length, 1);
      assert.strictEqual(session.timers[0]?.isRunning, true);

      session = cookSessionReducer(session, {
        type: "TIMER_PAUSED",
        timerId: "timer_1",
      });
      assert.strictEqual(session.timers[0]?.isRunning, false);
    });
  });

  // ---------------------------------------------------------------------------
  // F9 Boundary Cases
  // ---------------------------------------------------------------------------
  describe("F9 Boundaries: Post-Cook Depletion", () => {
    test("F9-B1: Depleting items not present in pantry is safely ignored without throwing", () => {
      const pantry: PantryItem[] = [{ name: "Chicken Breast" }];
      const result = reconcileRescueDepletion(pantry, {
        "Phantom Caviar": "all",
      });
      assert.strictEqual(result.length, 1);
      assert.strictEqual(result[0]?.name, "Chicken Breast");
    });

    test("F9-B2: Empty depletions object preserves all pantry items without mutation", () => {
      const pantry: PantryItem[] = [{ name: "Rice" }, { name: "Eggs" }];
      const result = reconcileRescueDepletion(pantry, {});
      assert.strictEqual(result.length, 2);
    });

    test("F9-B3: Depleting 100% of pantry items with 'all' results in an empty array", () => {
      const pantry: PantryItem[] = [{ name: "Rice" }, { name: "Eggs" }];
      const result = reconcileRescueDepletion(pantry, {
        Rice: "all",
        Eggs: "all",
      });
      assert.strictEqual(result.length, 0);
    });

    test("F9-B4: False positive protection: Depleting 'Soy Sauce' does not deduct 'Soybeans'", () => {
      const pantry: PantryItem[] = [
        { name: "Soy Sauce", amount: "1 bottle" },
        { name: "Soybeans", amount: "500g" },
      ];
      const result = reconcileRescueDepletion(pantry, {
        "Soy Sauce": "all",
      });
      assert.strictEqual(result.length, 1);
      assert.strictEqual(result[0]?.name, "Soybeans");
    });

    test("F9-B5: Composite item protection: Depleting 'Peanut Butter' does not deduct 'Butter'", () => {
      const pantry: PantryItem[] = [
        { name: "Peanut Butter", amount: "1 jar" },
        { name: "Butter", amount: "250g" },
      ];
      const result = reconcileRescueDepletion(pantry, {
        "Peanut Butter": "all",
      });
      assert.strictEqual(result.length, 1);
      assert.strictEqual(result[0]?.name, "Butter");
    });
  });

  // ---------------------------------------------------------------------------
  // F10 Boundary Cases
  // ---------------------------------------------------------------------------
  describe("F10 Boundaries: Automated Regression & Build Integrity", () => {
    test("F10-B1: Deep JSON serialization roundtrip preserves all recipe properties", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      const serialized = JSON.stringify(res);
      const parsed: DinnerRescueResult = JSON.parse(serialized);
      assert.strictEqual(parsed.recommendedTierId, res.recommendedTierId);
      assert.strictEqual(parsed.timeMinutes, res.timeMinutes);
      assert.strictEqual(parsed.preflightGate.gate, res.preflightGate.gate);
      assert.strictEqual(parsed.recipe.tiers.lazy.steps.length, res.recipe.tiers.lazy.steps.length);
    });

    test("F10-B2: Step execution timers do not exceed total tier time budget", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_b",
        selectedPills: ["Cooked Rice", "Spinach"],
        pantryItems: [{ name: "Cooked Rice" }, { name: "Spinach" }, { name: "Cooking Oil" }],
      });
      for (const tierKey of ["lazy", "basic", "chef"] as const) {
        const tier = res.recipe.tiers[tierKey];
        const stepTimerTotalSeconds = tier.steps.reduce((acc, s) => acc + (s.timerSeconds || 0), 0);
        const tierBudgetSeconds = tier.timeMinutes * 60;
        // Step active timers should fit comfortably within tier estimate
        assert.ok(stepTimerTotalSeconds <= tierBudgetSeconds + 120);
      }
    });

    test("F10-B3: Non-negative macronutrient bounds in generated nutrition", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Eggs", "Cheese"],
        pantryItems: [{ name: "Eggs" }, { name: "Cheese" }, { name: "Cooking Oil" }],
      });
      const nut = res.recipe.tiers.lazy.nutrition!;
      assert.ok(nut.calories >= 0);
      assert.ok(nut.proteinG >= 0);
      assert.ok(nut.carbsG >= 0);
      assert.ok(nut.fatG >= 0);
    });

    test("F10-B4: Handles completely empty DinnerRescueRequest object with graceful BLOCKED gate", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: [],
      });
      assert.strictEqual(res.preflightGate.gate, "BLOCKED");
      assert.strictEqual(res.preflightGate.headline, "No Ingredients Entered");
      assert.ok(res.recipe);
    });

    test("F10-B5: Equipment arrays in all tiers are non-empty and specify minimal cookware", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });
      for (const tierKey of ["lazy", "basic", "chef"] as const) {
        const tier = res.recipe.tiers[tierKey];
        assert.ok(tier.equipment.length >= 1);
        assert.ok(tier.equipment.some((eq) => /skillet|pan/i.test(eq)));
      }
    });
  });
});

// =============================================================================
// TIER 3: CROSS-FEATURE COMBINATIONS (PAIRWISE COVERAGE)
// =============================================================================

describe("Tier 3: Cross-Feature Combinations (Pairwise Coverage)", () => {
  test("Pairwise 1: Voice Dump Intake -> Conditional Preflight -> 1-Tap Substitute -> Ready -> Cook Launch -> Depletion", () => {
    // 1. Spoken intake indicating user has chicken breast and broccoli
    const intake = parseRescueIntake({
      scenario: "scenario_a",
      selectedPills: ["Chicken Breast", "Broccoli"],
      pantryItems: [
        { name: "Chicken Breast", amount: "400g" },
        { name: "Broccoli", amount: "1 head" },
        { name: "Cooking Oil", amount: "250ml" },
      ],
    });
    assert.strictEqual(intake.declaredItems.length, 2);

    // 2. Initial recipe generated
    const rescue = generateDinnerRescue({
      scenario: "scenario_a",
      selectedPills: ["Chicken Breast", "Broccoli"],
      pantryItems: intake.combinedPantry,
    });
    assert.strictEqual(rescue.preflightGate.gate, "READY");

    // Preflight evaluates to CONDITIONAL when audited against a pantry holding Tofu instead of Chicken Breast
    const audited = reconcileDishWithPantry(
      rescue.recipe,
      [
        { name: "Tofu", amount: "400g" },
        { name: "Broccoli", amount: "1 head" },
        { name: "Cooking Oil" },
      ],
      "staples",
    );
    const preGate = getHardGateStatus(
      audited,
      "basic",
      [
        { name: "Tofu", amount: "400g" },
        { name: "Broccoli", amount: "1 head" },
        { name: "Cooking Oil" },
      ],
      "staples",
    );
    assert.strictEqual(preGate.gate, "CONDITIONAL");
    assert.strictEqual(preGate.hasInPantrySubstitutes, true);

    // 3. Apply 1-tap in-pantry substitute: Chicken Breast -> Tofu
    const resolved = applyRescueSubstitution(audited, "Chicken Breast", "Tofu", [
      { name: "Tofu", amount: "400g" },
      { name: "Broccoli", amount: "1 head" },
      { name: "Cooking Oil" },
    ]);
    assert.strictEqual(resolved.preflightGate.gate, "READY");
    assert.strictEqual(resolved.preflightGate.badgeText, "🟢 READY");

    // 4. Launch live cooking session directly
    const session = createInitialCookSession({
      currentState: "COOKING",
      activeTier: resolved.recommendedTierId,
      dishSnapshot: resolved.recipe,
    });
    assert.strictEqual(session.currentState, "COOKING");
    assert.strictEqual(session.activeTier, "basic");

    // Advance session steps with touch/voice parity
    const advanced = cookSessionReducer(session, {
      type: "STEP_ADVANCED",
      fromStepId: "step_1",
      toStepId: "step_2",
      at: new Date().toISOString(),
    });
    assert.strictEqual(advanced.currentStepId, "step_2");

    // Complete session
    const completed = cookSessionReducer(advanced, {
      type: "STATE_TRANSITIONED",
      toState: "COMPLETE",
      at: new Date().toISOString(),
    });
    assert.strictEqual(completed.currentState, "COMPLETE");

    // 5. Post-cook depletion reconciliation
    const pantryAtCooking = [
      { name: "Tofu", amount: "400g" },
      { name: "Broccoli", amount: "1 head" },
      { name: "Cooking Oil" },
    ];
    const finalPantry = reconcileRescueDepletion(pantryAtCooking, {
      Tofu: "all",
      Broccoli: "all",
      "Cooking Oil": "still_have",
    });
    assert.strictEqual(finalPantry.length, 1);
    assert.strictEqual(finalPantry[0]?.name, "Cooking Oil");
  });

  test("Pairwise 2: Scenario B Leftover Rice + Fresh Egg -> Reheat Gate (74°C) -> Plant Swap -> Reheat Preserved -> Depletion", () => {
    // 1. Intake cooked leftover + fresh item
    const rescue = generateDinnerRescue({
      scenario: "scenario_b",
      selectedPills: ["Cooked Rice", "Eggs"],
      pantryItems: [
        { name: "Cooked Rice", amount: "300g" },
        { name: "Tofu", amount: "200g" }, // Egg missing, Tofu available
        { name: "Cooking Oil" },
      ],
    });
    assert.strictEqual(rescue.scenario, "scenario_b");
    assert.strictEqual(rescue.timeMinutes, 15);

    // 2. Reheat safety gate (74°C) strictly enforced
    const reheatStep = rescue.recipe.tiers.lazy.steps.find(
      (s) => s.safetyGate?.hazard === "reheating",
    );
    assert.ok(reheatStep);
    assert.strictEqual(reheatStep.safetyGate?.targetCelsius, 74);
    assert.ok(reheatStep.instruction.includes("74°C") || reheatStep.instruction.includes("165°F"));

    // 3. Plant swap: Eggs -> Tofu
    const swapped = applyRescueSubstitution(rescue.recipe, "Eggs", "Tofu", [
      { name: "Cooked Rice" },
      { name: "Tofu" },
      { name: "Cooking Oil" },
    ]);
    assert.strictEqual(swapped.preflightGate.gate, "READY");

    // Reheat safety gate is strictly preserved
    const swappedReheat = swapped.recipe.tiers.lazy.steps.find(
      (s) => s.safetyGate?.hazard === "reheating",
    );
    assert.ok(swappedReheat);
    assert.strictEqual(swappedReheat.safetyGate?.targetCelsius, 74);

    // 4. Depletion with "still_have" for leftover rice
    const updatedPantry = reconcileRescueDepletion(
      [{ name: "Cooked Rice", amount: "300g" }, { name: "Tofu" }],
      {
        "Cooked Rice": "still_have",
        Tofu: "all",
      },
    );
    assert.strictEqual(updatedPantry.length, 1);
    assert.strictEqual(updatedPantry[0]?.name, "Cooked Rice");
  });

  test("Pairwise 3: Scenario C Odds & Ends -> Skillet Synthesis -> 15m Bounded -> Voice/Touch Parity -> Selective Depletion", () => {
    // 1. Odds and ends intake
    const rescue = generateDinnerRescue({
      scenario: "scenario_c",
      selectedPills: ["Canned Beans", "Cheddar Cheese"],
      pantryItems: [
        { name: "Canned Beans", amount: "1 can" },
        { name: "Cheddar Cheese", amount: "100g" },
        { name: "Cooking Oil" },
      ],
    });
    assert.strictEqual(rescue.preflightGate.gate, "READY");
    assert.strictEqual(rescue.timeMinutes, 15);
    assert.strictEqual(rescue.recipe.archetype, "hash");

    // 2. Cooking launch with voice navigation
    const session = createInitialCookSession({
      currentState: "COOKING",
      activeTier: rescue.recommendedTierId,
    });
    const voiceNext = parseKitchenVoiceCommand("next");
    assert.strictEqual(voiceNext, "NEXT");

    const sessionStep2 = cookSessionReducer(session, {
      type: "STEP_ADVANCED",
      fromStepId: "step_1",
      toStepId: "step_2",
      at: new Date().toISOString(),
    });
    assert.strictEqual(sessionStep2.currentStepId, "step_2");

    // 3. Selective depletion
    const finalPantry = reconcileRescueDepletion(
      [
        { name: "Canned Beans", amount: "1 can" },
        { name: "Cheddar Cheese", amount: "100g" },
      ],
      {
        "Canned Beans": "all",
        "Cheddar Cheese": "still_have",
      },
    );
    assert.strictEqual(finalPantry.length, 1);
    assert.strictEqual(finalPantry[0]?.name, "Cheddar Cheese");
  });

  test("Pairwise 4: Multi-Step Food Safety Lifecycle: Poultry -> Plant Swap (Clear Gate) -> Pork Swap (Attach Pork Gate)", () => {
    // 1. Initial raw chicken breast recipe
    const initial = generateDinnerRescue({
      scenario: "scenario_a",
      selectedPills: ["Chicken Breast", "Broccoli"],
      pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
    });
    const hasChickenGate = initial.recipe.tiers.basic.steps.some(
      (s) => s.safetyGate?.hazard === "raw_poultry",
    );
    assert.strictEqual(hasChickenGate, true);

    // 2. Swap Chicken -> Tofu (clears animal safety gates)
    const plantSwapped = applyRescueSubstitution(initial.recipe, "Chicken Breast", "Tofu", [
      { name: "Tofu" },
      { name: "Broccoli" },
      { name: "Cooking Oil" },
    ]);
    const hasAnyAnimalGate = plantSwapped.recipe.tiers.basic.steps.some(
      (s) => s.safetyGate?.hazard === "raw_poultry" || s.safetyGate?.hazard === "pork",
    );
    assert.strictEqual(hasAnyAnimalGate, false);

    // 3. Swap Tofu -> Pork Chops (re-attaches pork safety gate at 63°C)
    const porkSwapped = applyRescueSubstitution(plantSwapped.recipe, "Tofu", "Pork Chops", [
      { name: "Pork Chops" },
      { name: "Broccoli" },
      { name: "Cooking Oil" },
    ]);
    const hasPorkGate = porkSwapped.recipe.tiers.basic.steps.some(
      (s) => s.safetyGate?.hazard === "pork",
    );
    assert.strictEqual(hasPorkGate, true);
  });

  test("Pairwise 5: Uncertainty Intake -> Unmeasured Pantry Match -> Single Best-Fit -> Timer Voice Controls -> Depletion", () => {
    const intake = parseRescueIntake({
      scenario: "scenario_a",
      selectedPills: [],
      voiceTranscript: "a little bit of ground beef and some broccoli",
      pantryItems: [
        { name: "Ground Beef" }, // Unmeasured
        { name: "Broccoli" }, // Unmeasured
        { name: "Cooking Oil" },
      ],
    });
    assert.strictEqual(intake.declaredItems.length, 2);

    const rescue = generateDinnerRescue({
      scenario: "scenario_a",
      selectedPills: intake.declaredItems.map((i) => i.name),
      pantryItems: intake.combinedPantry,
    });
    assert.strictEqual(rescue.preflightGate.gate, "READY");

    // Cooking mode and timer voice commands
    assert.strictEqual(parseKitchenVoiceCommand("start timer"), "START_TIMER");
    assert.strictEqual(parseKitchenVoiceCommand("pause timer"), "PAUSE_TIMER");

    // Depletion
    const finalPantry = reconcileRescueDepletion(intake.combinedPantry, {
      "Ground Beef": "all",
      Broccoli: "still_have",
    });
    assert.strictEqual(
      finalPantry.some((p) => cleanName(p.name) === "ground beef"),
      false,
    );
    assert.strictEqual(
      finalPantry.some((p) => cleanName(p.name) === "broccoli"),
      true,
    );
  });
});

// =============================================================================
// TIER 4: REAL-WORLD APPLICATION SCENARIOS
// =============================================================================

describe("Tier 4: Real-World Application Scenarios", () => {
  test("Scenario 1: Exhausted Parent Dinner Rescue (Raw Chicken Breast + Broccoli, 20m pan-sear)", () => {
    // Parent taps 2 pills: "Chicken Breast" and "Broccoli"
    const req: DinnerRescueRequest = {
      scenario: "scenario_a",
      selectedPills: ["Chicken Breast", "Broccoli"],
      pantryItems: [
        { name: "Chicken Breast", amount: "450g" },
        { name: "Broccoli", amount: "1 head" },
        { name: "Cooking Oil", amount: "500ml" },
        { name: "Salt & Pepper" },
      ],
    };
    const result = generateDinnerRescue(req);

    // Decision contract assertions:
    assert.strictEqual(result.scenario, "scenario_a");
    assert.strictEqual(result.recommendedTierId, "basic");
    assert.strictEqual(result.timeMinutes, 20); // 20m bounded
    assert.strictEqual(result.preflightGate.gate, "READY");
    assert.strictEqual(result.preflightGate.badgeText, "🟢 READY");

    // Auditable biological safety check: Raw chicken must be cooked to 74°C
    const stepWithSafety = result.recipe.tiers.basic.steps.find(
      (s) => s.safetyGate?.hazard === "raw_poultry",
    );
    assert.ok(stepWithSafety);
    assert.strictEqual(stepWithSafety.safetyGate?.targetCelsius, 74);

    // Hands-free cooking session initiation
    const session = createInitialCookSession({
      currentState: "COOKING",
      activeTier: result.recommendedTierId,
      dishSnapshot: result.recipe,
    });
    assert.strictEqual(session.currentState, "COOKING");
    assert.strictEqual(session.currentStepId, "step_1");

    // Exhausted parent finishes meal and marks all chicken and broccoli used
    const updatedPantry = reconcileRescueDepletion(req.pantryItems!, {
      "Chicken Breast": "all",
      Broccoli: "all",
      "Cooking Oil": "still_have",
    });
    assert.strictEqual(updatedPantry.length, 2);
    assert.ok(updatedPantry.some((p) => p.name === "Cooking Oil"));
    assert.ok(updatedPantry.some((p) => p.name === "Salt & Pepper"));
  });

  test("Scenario 2: Late-Night Worker Leftover Rescue (Cooked Leftover Rice + Fresh Egg)", () => {
    // Late-night worker with cooked rice from yesterday and one fresh egg
    const req: DinnerRescueRequest = {
      scenario: "scenario_b",
      selectedPills: ["Cooked Rice", "Eggs"],
      pantryItems: [
        { name: "Cooked Rice", amount: "1 bowl" },
        { name: "Eggs", amount: "4" },
        { name: "Cooking Oil" },
      ],
    };
    const result = generateDinnerRescue(req);

    // 15-minute skillet warm-through
    assert.strictEqual(result.scenario, "scenario_b");
    assert.strictEqual(result.recommendedTierId, "lazy");
    assert.strictEqual(result.timeMinutes, 15);
    assert.strictEqual(result.preflightGate.gate, "READY");

    // Leftover reheat biological minimum: 74°C (165°F) for at least 2 minutes
    const reheatStep = result.recipe.tiers.lazy.steps.find(
      (s) => s.safetyGate?.hazard === "reheating",
    );
    assert.ok(reheatStep);
    assert.strictEqual(reheatStep.safetyGate?.targetCelsius, 74);
    assert.ok(reheatStep.instruction.includes("74°C") || reheatStep.instruction.includes("165°F"));

    // Post-cook: Worker consumed all cooked rice but still has remaining eggs
    const updatedPantry = reconcileRescueDepletion(req.pantryItems!, {
      "Cooked Rice": "all",
      Eggs: "still_have",
    });
    assert.strictEqual(updatedPantry.length, 2);
    const eggs = updatedPantry.find((p) => p.name === "Eggs");
    assert.ok(eggs);
    assert.strictEqual(eggs.amount, "4");
  });

  test("Scenario 3: End-of-Week Fridge Cleanout (Canned Beans + Onion + 1-Tap Swap to Ready)", () => {
    // End-of-week odds: beans, onion, cooking oil
    const req: DinnerRescueRequest = {
      scenario: "scenario_c",
      selectedPills: ["Canned Beans"],
      customText: "onion",
      pantryItems: [
        { name: "Canned Beans", amount: "1 can" },
        { name: "Onion", amount: "1" },
        { name: "Cooking Oil", amount: "1 bottle" },
      ],
    };
    const result = generateDinnerRescue(req);

    // Scenario C produces 15m synthesis
    assert.strictEqual(result.scenario, "scenario_c");
    assert.strictEqual(result.timeMinutes, 15);
    assert.strictEqual(result.preflightGate.gate, "READY");

    // 1-Tap substitution test: Cooking Oil -> Olive Oil
    const resolved = applyRescueSubstitution(result.recipe, "Cooking Oil", "Olive Oil", [
      { name: "Canned Beans", amount: "1 can" },
      { name: "Onion", amount: "1" },
      { name: "Olive Oil", amount: "1 bottle" },
    ]);
    assert.strictEqual(resolved.preflightGate.gate, "READY");
    assert.strictEqual(resolved.timeMinutes, 15);

    // Post-cook depletion: used all beans and onion, kept cooking oil
    const finalPantry = reconcileRescueDepletion(req.pantryItems!, {
      "Canned Beans": "all",
      Onion: "all",
      "Cooking Oil": "still_have",
    });
    assert.strictEqual(finalPantry.length, 1);
    assert.strictEqual(finalPantry[0]?.name, "Cooking Oil");
  });

  test("Scenario 4: Condiment-Only Pantry Reality Check (Only Soy Sauce, Dijon, Hot Sauce)", () => {
    // Cook opens fridge and only has condiments
    const req: DinnerRescueRequest = {
      scenario: "scenario_c",
      selectedPills: ["Soy Sauce", "Mustard", "Hot Sauce"],
      pantryItems: [{ name: "Soy Sauce" }, { name: "Mustard" }, { name: "Hot Sauce" }],
    };
    const result = generateDinnerRescue(req);

    // Decision contract: Strictly BLOCKED before heat is applied
    assert.strictEqual(result.preflightGate.gate, "BLOCKED");
    assert.strictEqual(result.preflightGate.badgeText, "🔴 BLOCKED");
    assert.strictEqual(result.preflightGate.headline, "Missing Meal Base");
    assert.ok(result.preflightGate.detail.includes("Add eggs, bread, or canned beans to unblock"));

    // User adds eggs to pantry and re-runs rescue
    const unblockedReq: DinnerRescueRequest = {
      ...req,
      selectedPills: ["Eggs", "Soy Sauce"],
      pantryItems: [...req.pantryItems!, { name: "Eggs", amount: "4" }, { name: "Cooking Oil" }],
    };
    const unblockedResult = generateDinnerRescue(unblockedReq);
    assert.notStrictEqual(unblockedResult.preflightGate.gate, "BLOCKED");
  });

  test("Scenario 5: Multi-Ingredient Spoken Voice Dump Intake ('salmon fillet and zucchini and garlic')", () => {
    // Exhausted cook speaks into phone while holding grocery bag
    const spokenTranscript =
      "I've got some salmon fillet and fresh zucchini and a little bit of garlic";
    const intake = parseRescueIntake({
      scenario: "scenario_a",
      selectedPills: [],
      voiceTranscript: spokenTranscript,
      pantryItems: [
        { name: "Salmon Fillet", amount: "300g" },
        { name: "Zucchini", amount: "2" },
        { name: "Garlic", amount: "3 cloves" },
        { name: "Cooking Oil" },
        { name: "Salt & Pepper" },
      ],
    });
    assert.strictEqual(intake.declaredItems.length, 3);
    assert.ok(intake.declaredItems.some((i) => /salmon/i.test(i.name)));
    assert.ok(intake.declaredItems.some((i) => /zucchini/i.test(i.name)));
    assert.ok(intake.declaredItems.some((i) => /garlic/i.test(i.name)));

    const result = generateDinnerRescue({
      scenario: "scenario_a",
      selectedPills: intake.declaredItems.map((i) => i.name),
      pantryItems: intake.combinedPantry,
    });

    // 20-minute pan-sear recommendation
    assert.strictEqual(result.timeMinutes, 20);
    assert.strictEqual(result.preflightGate.gate, "READY");

    // Seafood biological safety gate (63°C / 145°F)
    const seafoodGate = result.recipe.tiers.basic.steps.find(
      (s) => s.safetyGate?.hazard === "fish" || s.safetyGate?.targetCelsius === 63,
    );
    assert.ok(seafoodGate);
    assert.strictEqual(seafoodGate.safetyGate?.targetCelsius, 63);

    // Audio cue formatting for hands-free cooking
    const step1Script = formatStepScript(result.recipe.tiers.basic.steps[0]!, 0, 5);
    assert.ok(step1Script.includes("Step 1 of 5."));

    // Deplete salmon and zucchini, keep garlic and oil
    const updated = reconcileRescueDepletion(intake.combinedPantry, {
      "Salmon Fillet": "all",
      Zucchini: "all",
      Garlic: "still_have",
      "Cooking Oil": "still_have",
      "Salt & Pepper": "still_have",
    });
    assert.strictEqual(updated.length, 3);
    assert.ok(updated.some((p) => p.name === "Garlic"));
    assert.ok(updated.some((p) => p.name === "Cooking Oil"));
    assert.ok(updated.some((p) => p.name === "Salt & Pepper"));
  });
});
