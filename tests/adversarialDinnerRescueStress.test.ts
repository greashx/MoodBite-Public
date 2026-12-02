/**
 * Adversarial Stress Test Suite for MoodBite Dinner Rescue Wedge
 * Target: src/lib/moodbite/dinnerRescueEngine.ts, tests/dinnerRescueWedge.test.ts
 *
 * Vectors tested:
 * 1. Condiment-only inputs (pure condiments e.g. ["Soy Sauce", "Mustard", "Hot Sauce"]) -> strictly evaluate to 🔴 BLOCKED.
 * 2. Legitimate whole-food ingredients containing condiment substrings (e.g. "Bell Pepper", "Boiled Eggs", "Broiled Chicken") -> must NOT be blocked.
 * 3. Large inputs: 100+ ingredient pills, very long voice transcripts (1,000+ chars), unusual punctuation / malformed / injection payloads.
 * 4. Extreme vague expressions: "some", "a handful", fractional units, missing measurements, odd units.
 * 5. Time clamping: confirm all generated recipes across all scenarios and tiers are strictly clamped to 15–25 minutes.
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
  type DinnerRescueRequest,
  type DinnerRescueResult,
  type RescueScenarioId,
} from "../src/lib/moodbite/dinnerRescueEngine";
import {
  cleanName,
  getHardGateStatus,
  isQuantityUncertain,
  type HardGateResult,
} from "../src/lib/moodbite/pantryPreflightEngine";
import { parseVoiceTranscriptLocally } from "../src/services/pantryIntakeService";
import type { DishConcept, PantryItem, VerifiedIngredient } from "../src/lib/moodbite/types";

describe("Adversarial Stress Test: Dinner Rescue Wedge", () => {
  // ===========================================================================
  // VECTOR 1: CONDIMENT-ONLY INPUTS (PURE CONDIMENTS) -> STRICTLY BLOCKED
  // ===========================================================================
  describe("Vector 1: Condiment-Only Inputs (Pure Condiments)", () => {
    const PURE_CONDIMENT_SAMPLES = [
      "Soy Sauce",
      "Tamari",
      "Teriyaki",
      "Mustard",
      "Dijon",
      "Ketchup",
      "Catsup",
      "Mayo",
      "Mayonnaise",
      "Hot Sauce",
      "Sriracha",
      "Tabasco",
      "Vinegar",
      "Balsamic",
      "Relish",
      "BBQ Sauce",
      "Barbecue Sauce",
      "Ranch",
      "Salad Dressing",
      "Worcestershire",
      "Chili Oil",
      "Sesame Oil",
      "Honey",
      "Maple Syrup",
      "Salt",
      "Black Pepper",
      "White Pepper",
      "Ground Pepper",
      "Peppercorn",
      "Chili Powder",
      "Olive Oil",
      "Vegetable Oil",
      "Canola Oil",
      "Cooking Oil",
      "Garlic Powder",
      "Onion Powder",
      "Paprika",
      "Cumin",
      "Oregano",
      "Curry Powder",
    ];

    test("V1-1: Every individual condiment sample is recognized by isCondiment and not isMealBase", () => {
      for (const cond of PURE_CONDIMENT_SAMPLES) {
        assert.strictEqual(isCondiment(cond), true, `Expected isCondiment('${cond}') to be true`);
        assert.strictEqual(isMealBase(cond), false, `Expected isMealBase('${cond}') to be false`);
      }
    });

    test("V1-2: Single condiment inputs across all scenarios strictly evaluate to 🔴 BLOCKED", () => {
      const scenarios: RescueScenarioId[] = ["scenario_a", "scenario_b", "scenario_c"];
      const testCondiments = [
        "Soy Sauce",
        "Mustard",
        "Hot Sauce",
        "Ketchup",
        "Olive Oil",
        "Black Pepper",
      ];

      for (const scenario of scenarios) {
        for (const cond of testCondiments) {
          const res = generateDinnerRescue({
            scenario,
            selectedPills: [cond],
            pantryItems: [{ name: cond }],
          });

          assert.strictEqual(
            res.preflightGate.gate,
            "BLOCKED",
            `Scenario ${scenario} with single condiment '${cond}' must be BLOCKED`,
          );
          assert.strictEqual(res.preflightGate.badgeText, "🔴 BLOCKED");
          assert.strictEqual(res.preflightGate.headline, "Missing Meal Base");
          assert.strictEqual(res.recipe.preflight?.status, "BLOCKED");
        }
      }
    });

    test("V1-3: Multi-condiment combinations strictly evaluate to 🔴 BLOCKED", () => {
      const combos = [
        ["Soy Sauce", "Mustard", "Hot Sauce"],
        ["Ketchup", "Mayonnaise", "Relish"],
        ["Olive Oil", "Balsamic", "Salt", "Black Pepper"],
        ["Sriracha", "Sesame Oil", "Soy Sauce", "Garlic Powder"],
        ["Maple Syrup", "Honey", "Dijon", "Vinegar"],
        ["Chili Powder", "Paprika", "Cumin", "Oregano", "Curry Powder"],
      ];

      for (const combo of combos) {
        const res = generateDinnerRescue({
          scenario: "scenario_c",
          selectedPills: combo,
          pantryItems: combo.map((c) => ({ name: c })),
        });

        assert.strictEqual(
          res.preflightGate.gate,
          "BLOCKED",
          `Combo [${combo.join(", ")}] must be BLOCKED`,
        );
        assert.strictEqual(res.preflightGate.badgeText, "🔴 BLOCKED");
      }
    });

    test("V1-4: Spoken voice dump containing only condiments strictly evaluates to 🔴 BLOCKED", () => {
      const transcripts = [
        "I've got soy sauce, sriracha, and some olive oil in my fridge",
        "Just some ketchup, mayonnaise, mustard, and black pepper",
        "A little bit of vinegar, salt, and garlic powder",
      ];

      for (const transcript of transcripts) {
        const res = generateDinnerRescue({
          scenario: "scenario_c",
          selectedPills: [],
          voiceTranscript: transcript,
        });

        assert.strictEqual(
          res.preflightGate.gate,
          "BLOCKED",
          `Voice transcript '${transcript}' must evaluate to BLOCKED`,
        );
        assert.strictEqual(res.preflightGate.badgeText, "🔴 BLOCKED");
      }
    });

    test("V1-5: Custom text input containing only condiments strictly evaluates to 🔴 BLOCKED", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: [],
        customText: "soy sauce, balsamic vinegar, olive oil, salt",
      });
      assert.strictEqual(res.preflightGate.gate, "BLOCKED");
      assert.strictEqual(res.preflightGate.badgeText, "🔴 BLOCKED");
    });

    test("V1-6: Empty ingredient request strictly evaluates to 🔴 BLOCKED", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: [],
      });
      assert.strictEqual(res.preflightGate.gate, "BLOCKED");
      assert.strictEqual(res.preflightGate.headline, "No Ingredients Entered");
    });
  });

  // ===========================================================================
  // VECTOR 2: LEGITIMATE WHOLE FOODS WITH CONDIMENT SUBSTRINGS -> NOT BLOCKED
  // ===========================================================================
  describe("Vector 2: Legitimate Whole-Food Ingredients with Condiment Substrings", () => {
    test("V2-1: 'Bell Pepper', 'Sweet Pepper', 'Chili Pepper' are classified as meal base, NOT condiment", () => {
      const peppers = [
        "Bell Pepper",
        "Sweet Pepper",
        "Chili Pepper",
        "green bell pepper",
        "red bell pepper",
      ];
      for (const p of peppers) {
        assert.strictEqual(isCondiment(p), false, `'${p}' must NOT be classified as condiment`);
        assert.strictEqual(isMealBase(p), true, `'${p}' MUST be classified as meal base`);
      }
    });

    test("V2-2: 'Boiled Eggs' and 'Broiled Chicken' are classified as meal base, NOT condiment", () => {
      const foods = [
        "Boiled Eggs",
        "boiled egg",
        "Hard-Boiled Eggs",
        "Broiled Chicken",
        "broiled chicken breast",
        "BBQ Chicken",
        "Pepperoni",
        "Eggplant",
      ];
      for (const f of foods) {
        assert.strictEqual(isCondiment(f), false, `'${f}' must NOT be classified as condiment`);
        assert.strictEqual(isMealBase(f), true, `'${f}' MUST be classified as meal base`);
      }
    });

    test("V2-3: Legitimate whole-food pairings containing condiment substrings are NOT blocked in Scenario A", () => {
      const pairings = [
        { protein: "Broiled Chicken", veg: "Bell Pepper" },
        { protein: "BBQ Chicken", veg: "Sweet Pepper" },
        { protein: "Pepperoni", veg: "Chili Pepper" },
        { protein: "Chicken Breast", veg: "Eggplant" },
      ];

      for (const pair of pairings) {
        const res = generateDinnerRescue({
          scenario: "scenario_a",
          selectedPills: [pair.protein, pair.veg],
          pantryItems: [
            { name: pair.protein, amount: "300g" },
            { name: pair.veg, amount: "200g" },
            { name: "Cooking Oil" },
            { name: "Salt & Pepper" },
          ],
        });

        assert.strictEqual(
          res.preflightGate.gate,
          "READY",
          `Pairing '${pair.protein}' + '${pair.veg}' should evaluate to READY, got: ${res.preflightGate.gate} (${res.preflightGate.detail})`,
        );
        assert.strictEqual(res.preflightGate.badgeText, "🟢 READY");
        assert.ok(
          res.timeMinutes >= 15 && res.timeMinutes <= 25,
          `Cooking time ${res.timeMinutes} must be clamped between 15-25 min`,
        );
      }
    });

    test("V2-4: Boiled Eggs in Scenario B (reheat) and Scenario C (synthesis) are NOT blocked", () => {
      // Scenario B: Cooked Rice + Boiled Eggs
      const resB = generateDinnerRescue({
        scenario: "scenario_b",
        selectedPills: ["Cooked Rice", "Boiled Eggs"],
        pantryItems: [
          { name: "Cooked Rice", amount: "300g" },
          { name: "Boiled Eggs", amount: "2" },
          { name: "Cooking Oil" },
        ],
      });
      assert.strictEqual(resB.preflightGate.gate, "READY");

      // Scenario C: Boiled Eggs + Cheddar Cheese
      const resC = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Boiled Eggs", "Cheddar Cheese"],
        pantryItems: [
          { name: "Boiled Eggs", amount: "3" },
          { name: "Cheddar Cheese", amount: "100g" },
          { name: "Cooking Oil" },
        ],
      });
      assert.strictEqual(resC.preflightGate.gate, "READY");
      assert.strictEqual(resC.recipe.archetype, "hash");
    });

    test("V2-5: Meal base mixed with pure condiments does NOT block (unblocks meal formation)", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Eggs", "Soy Sauce", "Mustard", "Hot Sauce"],
        pantryItems: [
          { name: "Eggs", amount: "4" },
          { name: "Soy Sauce" },
          { name: "Mustard" },
          { name: "Hot Sauce" },
          { name: "Cooking Oil" },
        ],
      });
      assert.notStrictEqual(res.preflightGate.gate, "BLOCKED");
      assert.strictEqual(res.preflightGate.gate, "READY");
    });
  });

  // ===========================================================================
  // VECTOR 3: LARGE INPUTS & ADVERSARIAL STRESS
  // ===========================================================================
  describe("Vector 3: Large Inputs & Malformed Payloads", () => {
    test("V3-1: 150+ unique ingredient pills parse and generate in sub-200ms without failure", () => {
      const largePills = Array.from({ length: 150 }, (_, i) => `Staple Item ${i}`);
      largePills.push("Chicken Breast", "Broccoli");

      const t0 = performance.now();
      const intake = parseRescueIntake({
        scenario: "scenario_a",
        selectedPills: largePills,
      });
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: largePills,
        pantryItems: largePills.map((name) => ({ name })),
      });
      const elapsed = performance.now() - t0;

      const maxMs = process.env["RUN_BENCH_TESTS"] === "true" ? 200 : 1000;
      assert.ok(elapsed < maxMs, `Large pill processing took ${elapsed}ms (expected < ${maxMs}ms)`);
      assert.ok(intake.declaredItems.length >= 150);
      assert.ok(res.recipe.title.length > 0);
      assert.ok(res.timeMinutes >= 15 && res.timeMinutes <= 25);
    });

    test("V3-2: 5,000+ character spoken transcript parses safely without stack overflow", () => {
      const items = [
        "chicken breast",
        "broccoli",
        "onion",
        "garlic",
        "bell pepper",
        "rice",
        "olive oil",
      ];
      let transcript = "";
      while (transcript.length < 5000) {
        transcript += `I have got some ${items[Math.floor(Math.random() * items.length)]}, and `;
      }
      transcript += "some salt.";

      assert.ok(transcript.length >= 5000);
      const t0 = performance.now();
      const parsed = parseVoiceTranscriptLocally(transcript);
      const elapsed = performance.now() - t0;

      assert.ok(elapsed < 1000, `Long transcript took ${elapsed}ms (expected < 1000ms)`);
      assert.ok(parsed.length > 0);
    });

    test("V3-3: Extreme unusual punctuation, emojis, markdown, and symbols handled safely", () => {
      const weirdInput =
        "🍗 ***Chicken Breast***!!! 🥦 ((Broccoli???)) ---\t[Grade A] ### @@@ $$$ %%% ^^^ &&& *** ~~~";
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: [weirdInput],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });

      assert.ok(res.recipe);
      assert.strictEqual(typeof res.recipe.title, "string");
      assert.ok(res.timeMinutes >= 15 && res.timeMinutes <= 25);
    });

    test("V3-4: HTML/XSS and SQL injection payloads handled without crashing", () => {
      const xssPill = "<script>alert('xss')</script> Chicken Breast";
      const sqlPill = "Broccoli'; DROP TABLE pantry; --";

      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: [xssPill, sqlPill],
        pantryItems: [{ name: xssPill }, { name: sqlPill }, { name: "Cooking Oil" }],
      });

      assert.ok(res.recipe, "Recipe generated safely without crashing");
      assert.strictEqual(typeof res.recipe.title, "string");
      // Note: sanitizeDisplayName removes [*_] markdown formatting but preserves input text strings
      for (const tierKey of ["lazy", "basic", "chef"] as const) {
        const tier = res.recipe.tiers[tierKey];
        assert.ok(tier.steps.length > 0);
      }
    });

    test("V3-5: Delimiter bombardment (commas, semicolons, tabs, newlines) parses cleanly", () => {
      const bombarded = ",,,,,;;;;;:::::.....\n\n\r\n\t\tChicken Breast,,,,,;;;;;\nBroccoli;;;;;";
      const parsed = parseVoiceTranscriptLocally(bombarded);
      assert.ok(parsed.length >= 2);
      assert.ok(parsed.some((p) => /chicken/i.test(p.name)));
      assert.ok(parsed.some((p) => /broccoli/i.test(p.name)));
    });
  });

  // ===========================================================================
  // VECTOR 4: EXTREME VAGUE EXPRESSIONS & UNCERTAINTY
  // ===========================================================================
  describe("Vector 4: Extreme Vague Expressions & Uncertainty", () => {
    test("V4-1: Supported vague expressions in isQuantityUncertain contract", () => {
      const supportedVagueAmounts = ["", "to taste", "as needed", "some", "uncertain", "required"];

      for (const phrase of supportedVagueAmounts) {
        const ing: VerifiedIngredient = {
          name: "Chicken Breast",
          amount: phrase,
          status: "HAVE",
          substitutes: [],
        };
        assert.strictEqual(
          isQuantityUncertain(ing),
          true,
          `Expected phrase '${phrase}' to be flagged as uncertain`,
        );
      }
    });

    test("V4-2: Fractional and complex metric units recognized as certain", () => {
      const certainAmounts = [
        "1/2 cup",
        "3/4 tsp",
        "1 1/2 tbsp",
        "250g",
        "0.5 kg",
        "2 pieces",
        "1 can",
        "400ml",
      ];

      for (const amt of certainAmounts) {
        const ing: VerifiedIngredient = {
          name: "Rice",
          amount: amt,
          status: "HAVE",
          substitutes: [],
        };
        const pantry: PantryItem[] = [{ name: "Rice", amount: amt }];
        assert.strictEqual(
          isQuantityUncertain(ing, pantry),
          false,
          `Expected amount '${amt}' to be recognized as certain`,
        );
      }
    });

    test("V4-3: Dinner rescue operates smoothly when ALL ingredients have vague amounts (without blocking)", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        customText: "a handful of chicken breast, some broccoli, a splash of oil",
        pantryItems: [
          { name: "Chicken Breast", amount: "a handful" },
          { name: "Broccoli", amount: "some" },
          { name: "Cooking Oil", amount: "a splash" },
        ],
      });

      assert.strictEqual(res.preflightGate.gate, "READY");
      // All tiers should have realistic concrete fallback amounts populated
      const lazy = res.recipe.tiers.lazy;
      assert.ok(lazy.ingredients.every((i) => i.amount && i.amount.trim().length > 0));
      assert.ok(lazy.steps.every((s) => s.instruction.length > 10));
    });

    test("V4-4: Missing/undefined amounts on pantry items never cause undefined errors", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Eggs", "Cheese"],
        pantryItems: [{ name: "Eggs" }, { name: "Cheese" }, { name: "Cooking Oil" }],
      });
      assert.ok(res.recipe);
      assert.strictEqual(res.preflightGate.gate, "READY");
      for (const tierKey of ["lazy", "basic", "chef"] as const) {
        for (const ing of res.recipe.tiers[tierKey].ingredients) {
          assert.strictEqual(typeof ing.name, "string");
          assert.strictEqual(typeof ing.amount, "string");
          assert.ok(ing.amount!.length > 0);
        }
      }
    });

    test("V4-5: Zero amounts and negative numbers in input amounts do not produce NaN nutrition", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [
          { name: "Chicken Breast", amount: "0g" },
          { name: "Broccoli", amount: "-10g" },
          { name: "Cooking Oil", amount: "0ml" },
        ],
      });

      for (const tierKey of ["lazy", "basic", "chef"] as const) {
        const nut = res.recipe.tiers[tierKey].nutrition;
        assert.ok(nut, `Tier ${tierKey} must have nutrition`);
        assert.strictEqual(Number.isNaN(nut.calories), false);
        assert.strictEqual(Number.isNaN(nut.proteinG), false);
        assert.strictEqual(Number.isNaN(nut.carbsG), false);
        assert.strictEqual(Number.isNaN(nut.fatG), false);
        assert.ok(nut.calories > 0);
      }
    });
  });

  // ===========================================================================
  // VECTOR 5: TIME CLAMPING (15–25 MINUTES INVARIANT)
  // ===========================================================================
  describe("Vector 5: Time Clamping Invariant (15–25 Minutes)", () => {
    test("V5-1: All scenarios (A, B, C) generate timeMinutes strictly within 15–25 min", () => {
      const scenarios: RescueScenarioId[] = ["scenario_a", "scenario_b", "scenario_c"];
      for (const scenario of scenarios) {
        const res = generateDinnerRescue({
          scenario,
          selectedPills:
            scenario === "scenario_a"
              ? ["Chicken Breast", "Broccoli"]
              : scenario === "scenario_b"
                ? ["Cooked Rice", "Spinach"]
                : ["Eggs", "Cheese"],
          pantryItems: [
            { name: "Chicken Breast" },
            { name: "Broccoli" },
            { name: "Cooked Rice" },
            { name: "Spinach" },
            { name: "Eggs" },
            { name: "Cheese" },
            { name: "Cooking Oil" },
          ],
        });

        assert.ok(
          res.timeMinutes >= 15 && res.timeMinutes <= 25,
          `Scenario ${scenario} recommended time ${res.timeMinutes} outside 15-25m`,
        );

        for (const tierKey of ["lazy", "basic", "chef"] as const) {
          const tier = res.recipe.tiers[tierKey];
          assert.ok(
            tier.timeMinutes >= 15 && tier.timeMinutes <= 25,
            `Scenario ${scenario} tier ${tierKey} time ${tier.timeMinutes} outside 15-25m`,
          );
          assert.strictEqual(tier.timeEstimate, `${tier.timeMinutes} min`);
        }
      }
    });

    test("V5-2: Time clamping survives 1-tap in-pantry substitutions", () => {
      const initial = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });

      const subsToTest = ["Tofu", "Pork Chops", "Salmon Fillet", "Ground Beef", "Tempeh"];
      for (const sub of subsToTest) {
        const resolved = applyRescueSubstitution(initial.recipe, "Chicken Breast", sub, [
          { name: sub },
          { name: "Broccoli" },
          { name: "Cooking Oil" },
        ]);

        assert.ok(
          resolved.timeMinutes >= 15 && resolved.timeMinutes <= 25,
          `Substitution ${sub} resulted in timeMinutes ${resolved.timeMinutes} outside 15-25m`,
        );

        for (const tierKey of ["lazy", "basic", "chef"] as const) {
          const tier = resolved.recipe.tiers[tierKey];
          assert.ok(
            tier.timeMinutes >= 15 && tier.timeMinutes <= 25,
            `Substitution ${sub} tier ${tierKey} time ${tier.timeMinutes} outside 15-25m`,
          );
        }
      }
    });

    test("V5-3: Time clamping survives chained successive substitutions", () => {
      let current = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        pantryItems: [{ name: "Chicken Breast" }, { name: "Broccoli" }, { name: "Cooking Oil" }],
      });

      const chain = [
        { from: "Chicken Breast", to: "Ground Beef" },
        { from: "Broccoli", to: "Spinach" },
        { from: "Ground Beef", to: "Tofu" },
        { from: "Spinach", to: "Zucchini" },
      ];

      for (const step of chain) {
        current = applyRescueSubstitution(current.recipe, step.from, step.to, [
          { name: step.to },
          { name: "Cooking Oil" },
        ]);

        assert.ok(
          current.timeMinutes >= 15 && current.timeMinutes <= 25,
          `Chain swap ${step.from} -> ${step.to} produced invalid timeMinutes ${current.timeMinutes}`,
        );
      }
    });

    test("V5-4: Step timers are consistent with clamped tier budgets", () => {
      const scenarios: RescueScenarioId[] = ["scenario_a", "scenario_b", "scenario_c"];
      for (const sc of scenarios) {
        const res = generateDinnerRescue({
          scenario: sc,
          selectedPills: ["Eggs", "Bread"],
          pantryItems: [{ name: "Eggs" }, { name: "Bread" }, { name: "Cooking Oil" }],
        });

        for (const tierKey of ["lazy", "basic", "chef"] as const) {
          const tier = res.recipe.tiers[tierKey];
          const activeStepTimerSeconds = tier.steps.reduce(
            (sum, s) => sum + (s.timerSeconds || 0),
            0,
          );
          const tierBudgetSeconds = tier.timeMinutes * 60;

          // Active timers must not exceed budget by more than 2 minutes of prep/transition time
          assert.ok(
            activeStepTimerSeconds <= tierBudgetSeconds + 120,
            `Scenario ${sc} ${tierKey}: step timers total ${activeStepTimerSeconds}s exceeds budget ${tierBudgetSeconds}s`,
          );
        }
      }
    });

    test("V5-5: Blocked state returns time bounded to 15m default", () => {
      const res = generateDinnerRescue({
        scenario: "scenario_c",
        selectedPills: ["Soy Sauce"],
        pantryItems: [{ name: "Soy Sauce" }],
      });
      assert.strictEqual(res.preflightGate.gate, "BLOCKED");
      assert.strictEqual(res.timeMinutes, 15);
    });
  });
});
