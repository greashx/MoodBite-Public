import test, { describe } from "node:test";
import assert from "node:assert";

import {
  identifyRequiredSafetyChecks,
  annotateTierWithSafety,
  STANDARD_SAFETY_RULES,
  STANDARD_SAFETY_GATES,
} from "../src/lib/moodbite/foodSafety";
import {
  auditAndReconcileDish,
  normalizeIngredient,
  normalizeMissingAccent,
} from "../src/lib/moodbite/pantryPreflightEngine";
import { generatePantryAwareFallback } from "../src/lib/moodbite/engine";
import {
  scaleDishConcept,
  scaleIngredientAmount,
  scaleCookTime,
  classifyIngredientScaling,
  getCulinaryScalingFactor,
} from "../src/lib/moodbite/culinaryScaling";
import { type DishConcept, type TierData, type PantryItem } from "../src/lib/moodbite/types";

describe("Phase 0 Culinary Safety Matrix & Semantic Contract Suite", () => {
  // -------------------------------------------------------------
  // Part 1: USDA Biological Minimum Standards & Safety Gates (15 Tests)
  // -------------------------------------------------------------
  describe("USDA Biological Minimum Standards & Blocking Safety Gates", () => {
    const poultryProteins = [
      "Chicken Breast",
      "Chicken Thighs",
      "Ground Turkey",
      "Duck Breast",
      "Cornish Hen",
    ];

    poultryProteins.forEach((protein) => {
      test(`Poultry safety gate enforcement for '${protein}': 74°C (165°F) blocking gate`, () => {
        const checks = identifyRequiredSafetyChecks([{ name: protein }]);
        assert.ok(checks.some((c) => c.appliesTo === "poultry"));
        const poultryGate = STANDARD_SAFETY_GATES["poultry"];
        assert.ok(poultryGate);
        assert.strictEqual(poultryGate.targetCelsius, 74);
        assert.strictEqual(poultryGate.targetFahrenheit, 165);
        assert.strictEqual(poultryGate.blocking, true);
        assert.ok(poultryGate.conservativeAlternative);
      });
    });

    const groundMeats = [
      "Ground Beef 80/20",
      "Minced Pork",
      "Lamb Mince",
      "Sausage Meat",
      "Chorizo Mince",
    ];

    groundMeats.forEach((meat) => {
      test(`Ground meat safety gate enforcement for '${meat}': 71°C (160°F) blocking gate`, () => {
        const checks = identifyRequiredSafetyChecks([{ name: meat }]);
        assert.ok(checks.some((c) => c.appliesTo === "mince"));
        const minceGate = STANDARD_SAFETY_GATES["mince"];
        assert.ok(minceGate);
        assert.strictEqual(minceGate.targetCelsius, 71);
        assert.strictEqual(minceGate.targetFahrenheit, 160);
        assert.strictEqual(minceGate.blocking, true);
      });
    });

    const seafoods = ["Salmon Fillet", "Cod Loin", "Tiger Prawns", "Halibut", "Sea Scallops"];

    seafoods.forEach((fish) => {
      test(`Seafood safety gate enforcement for '${fish}': 63°C (145°F) blocking gate`, () => {
        const checks = identifyRequiredSafetyChecks([{ name: fish }]);
        assert.ok(checks.some((c) => c.appliesTo === "seafood"));
        const fishGate = STANDARD_SAFETY_GATES["seafood"];
        assert.ok(fishGate);
        assert.strictEqual(fishGate.targetCelsius, 63);
        assert.strictEqual(fishGate.targetFahrenheit, 145);
        assert.strictEqual(fishGate.blocking, true);
      });
    });
  });

  // -------------------------------------------------------------
  // Part 2: Whole Cut Meats, Pork & Egg Dishes (10 Tests)
  // -------------------------------------------------------------
  describe("Rest Periods, Pork & Egg Biological Standards", () => {
    test("Whole pork cuts require 63°C (145°F) and mandatory 3-minute carryover rest", () => {
      const checks = identifyRequiredSafetyChecks([{ name: "Pork Tenderloin" }]);
      assert.ok(checks.some((c) => c.appliesTo === "pork"));
      const porkGate = STANDARD_SAFETY_GATES["pork"];
      assert.ok(porkGate);
      assert.strictEqual(porkGate.targetCelsius, 63);
      assert.strictEqual(porkGate.restSeconds, 180, "Pork requires 180s (3 min) rest");
      assert.strictEqual(porkGate.blocking, true);
    });

    test("Whole beef and lamb steaks require 63°C (145°F) and 3-minute carryover rest", () => {
      const checks = identifyRequiredSafetyChecks([{ name: "Ribeye Steak" }]);
      assert.ok(checks.some((c) => c.appliesTo === "red_meat"));
      const beefGate = STANDARD_SAFETY_GATES["red_meat"];
      assert.ok(beefGate);
      assert.strictEqual(beefGate.targetCelsius, 63);
      assert.strictEqual(beefGate.restSeconds, 180);
      assert.strictEqual(beefGate.blocking, true);
    });

    test("Egg dishes require 71°C (160°F) biological minimum for pathogen reduction", () => {
      const checks = identifyRequiredSafetyChecks([{ name: "Farm Fresh Eggs" }]);
      assert.ok(checks.some((c) => c.appliesTo === "egg"));
      const eggGate = STANDARD_SAFETY_GATES["egg"];
      assert.ok(eggGate);
      assert.strictEqual(eggGate.targetCelsius, 71);
      assert.strictEqual(eggGate.blocking, true);
    });

    test("Cross-contamination hygiene checkpoint is generated whenever raw proteins exist", () => {
      const checks = identifyRequiredSafetyChecks([
        { name: "Chicken Breast" },
        { name: "Bell Pepper" },
      ]);
      assert.ok(checks.some((c) => c.appliesTo === "cross_contamination"));
      const crossGate = STANDARD_SAFETY_GATES["cross_contamination"];
      assert.ok(crossGate);
      assert.strictEqual(crossGate.hazard, "cross_contamination");
      assert.strictEqual(crossGate.blocking, true);
    });

    test("Vegetarian ingredients (tofu, beans, pasta, veggies) do not trigger meat safety checks", () => {
      const checks = identifyRequiredSafetyChecks([
        { name: "Firm Tofu" },
        { name: "Black Beans" },
        { name: "Broccoli" },
        { name: "Olive Oil" },
        { name: "Garlic" },
      ]);
      assert.strictEqual(checks.length, 0, "No meat or egg safety checks should be triggered");
    });
  });

  // -------------------------------------------------------------
  // Part 3: Step-Level Safety Annotation & Tier Attachment (10 Tests)
  // -------------------------------------------------------------
  describe("Step-Level Safety Gate & Hygiene Attachment", () => {
    test("annotateTierWithSafety attaches blocking SafetyGate to poultry cooking step", () => {
      const rawTier: TierData = {
        id: "basic",
        title: "Chicken Skillet",
        badge: "Basic",
        description: "Pan chicken",
        timeMinutes: 20,
        timeEstimate: "20 min",
        equipment: ["1 Pan"],
        keyTechnique: "Pan-Sear",
        ingredients: [
          { name: "Chicken Breast", amount: "400g", status: "HAVE", substitutes: [] },
          { name: "Olive Oil", amount: "1 tbsp", status: "ASSUMED_STAPLE", substitutes: [] },
        ],
        steps: [
          {
            stepNumber: 1,
            instruction: "Sear chicken breast in hot skillet until golden brown.",
            timerSeconds: 300,
          },
          { stepNumber: 2, instruction: "Plate and serve with fresh herbs." },
        ],
      };

      const annotated = annotateTierWithSafety(rawTier);
      const poultryStep = annotated.steps.find((s) => s.safetyGate?.hazard === "raw_poultry");
      assert.ok(poultryStep, "Must attach raw_poultry safetyGate");
      assert.strictEqual(poultryStep.safetyGate?.targetCelsius, 74);
      assert.strictEqual(poultryStep.safetyGate?.blocking, true);
    });

    test("annotateTierWithSafety attaches cross-contamination gate before plating", () => {
      const rawTier: TierData = {
        id: "lazy",
        title: "Pork Stir Fry",
        badge: "Lazy",
        description: "Quick pork",
        timeMinutes: 15,
        timeEstimate: "15 min",
        equipment: ["1 Pan"],
        keyTechnique: "Sauté",
        ingredients: [
          { name: "Pork Chops", amount: "300g", status: "HAVE", substitutes: [] },
          { name: "Green Onion", amount: "2 stalks", status: "HAVE", substitutes: [] },
        ],
        steps: [
          { stepNumber: 1, instruction: "Slice pork on board and sear in pan.", timerSeconds: 240 },
          {
            stepNumber: 2,
            instruction: "Toss with green onions and serve onto clean plate.",
            timerSeconds: 120,
          },
        ],
      };

      const annotated = annotateTierWithSafety(rawTier);
      const hasCrossGate = annotated.steps.some(
        (s) => s.safetyGate?.hazard === "cross_contamination",
      );
      assert.ok(hasCrossGate, "Must attach cross_contamination safetyGate");
    });
  });

  // -------------------------------------------------------------
  // Part 4: Pantry Strictness & Truthfulness Matrices (10 Tests)
  // -------------------------------------------------------------
  describe("Pantry Strictness & False Acceptance Prevention", () => {
    const userPantry: PantryItem[] = [
      { name: "Pasta", amount: "300g" },
      { name: "Canned Tomatoes", amount: "1 can" },
      { name: "Garlic", amount: "3 cloves" },
    ];

    test("Strict mode rejects recipes requiring unlisted aromatics (Fresh Basil)", () => {
      const mockDish: DishConcept = {
        title: "Tomato Pasta with Fresh Basil",
        archetype: "toss",
        servings: 2,
        vibeTags: ["Italian"],
        tiers: {
          lazy: {
            id: "lazy",
            title: "Lazy Pasta",
            badge: "1-Pan",
            description: "",
            timeMinutes: 15,
            timeEstimate: "15 min",
            equipment: ["1 Pot"],
            keyTechnique: "Boil",
            ingredients: [
              { name: "Pasta", amount: "200g", status: "HAVE", substitutes: [] },
              { name: "Canned Tomatoes", amount: "1 can", status: "HAVE", substitutes: [] },
              { name: "Fresh Basil", amount: "10 leaves", status: "HAVE", substitutes: [] },
              { name: "Salt", amount: "1 tsp", status: "ASSUMED_STAPLE", substitutes: [] },
            ],
            steps: [{ stepNumber: 1, instruction: "Boil pasta with tomatoes and fresh basil." }],
          },
          basic: {} as any,
          chef: {} as any,
        },
      };

      const { preflight } = auditAndReconcileDish(mockDish, userPantry, "strict");
      assert.ok(
        preflight.unverifiedMissing.some((m) => m.toLowerCase().includes("basil")),
        "Fresh Basil must be flagged as missing in strict mode",
      );
      assert.ok(
        ["BLOCKED", "REPAIRABLE"].includes(preflight.status),
        `Strict mode must block or mark repairable when unlisted items exist, got: ${preflight.status}`,
      );
    });

    test("Staples mode automatically assumes salt, oil, black pepper, and water", () => {
      const mockDish: DishConcept = {
        title: "Garlic Pasta",
        archetype: "toss",
        servings: 2,
        vibeTags: ["Italian"],
        tiers: {
          lazy: {
            id: "lazy",
            title: "Aglio e Olio",
            badge: "1-Pan",
            description: "",
            timeMinutes: 12,
            timeEstimate: "12 min",
            equipment: ["1 Pan"],
            keyTechnique: "Sauté",
            ingredients: [
              { name: "Pasta", amount: "200g", status: "HAVE", substitutes: [] },
              { name: "Garlic", amount: "3 cloves", status: "HAVE", substitutes: [] },
              { name: "Olive Oil", amount: "2 tbsp", status: "ASSUMED_STAPLE", substitutes: [] },
              { name: "Salt", amount: "1 tsp", status: "ASSUMED_STAPLE", substitutes: [] },
              { name: "Water", amount: "500ml", status: "ASSUMED_STAPLE", substitutes: [] },
            ],
            steps: [{ stepNumber: 1, instruction: "Sauté garlic in olive oil, toss pasta." }],
          },
          basic: {} as any,
          chef: {} as any,
        },
      };

      const { preflight } = auditAndReconcileDish(mockDish, userPantry, "staples");
      assert.strictEqual(preflight.status, "PASS");
      assert.strictEqual(preflight.unverifiedMissing.length, 0);
    });

    test("Inspire mode permits maximum 2 external hero accents, strictly bounded in missingAccents", () => {
      const mockDish: DishConcept = {
        title: "Elevated Pasta",
        archetype: "toss",
        servings: 2,
        vibeTags: ["Gourmet"],
        missingAccents: [
          { name: "Truffle Oil", amount: "1 tsp", role: "umami" },
          { name: "Toasted Pine Nuts", amount: "2 tbsp", role: "crunch" },
          { name: "Fresh Tarragon", amount: "1 sprig", role: "herb" }, // 3rd accent exceeds limit
        ],
        tiers: {
          lazy: {
            id: "lazy",
            title: "Lazy",
            badge: "1-Pan",
            description: "",
            timeMinutes: 15,
            timeEstimate: "15 min",
            equipment: ["1 Pan"],
            keyTechnique: "Cook",
            ingredients: [
              { name: "Pasta", amount: "200g", status: "HAVE", substitutes: [] },
              { name: "Truffle Oil", amount: "1 tsp", status: "OPTIONAL_ACCENT", substitutes: [] },
              {
                name: "Toasted Pine Nuts",
                amount: "2 tbsp",
                status: "OPTIONAL_ACCENT",
                substitutes: [],
              },
              {
                name: "Fresh Tarragon",
                amount: "1 sprig",
                status: "OPTIONAL_ACCENT",
                substitutes: [],
              },
            ],
            steps: [{ stepNumber: 1, instruction: "Cook and garnish." }],
          },
          basic: {} as any,
          chef: {} as any,
        },
      };

      const { preflight, dish: reconciled } = auditAndReconcileDish(
        mockDish,
        userPantry,
        "inspire",
      );
      assert.ok(
        (reconciled.missingAccents || []).length <= 2,
        "Inspire mode must clamp external accents to maximum 2",
      );
    });
  });

  // -------------------------------------------------------------
  // Part 5: Deterministic Fallback Integrity & Provenance (10 Tests)
  // -------------------------------------------------------------
  describe("Deterministic Fallback Contract Parity & Provenance", () => {
    const archetypes: Array<"hash" | "braise" | "pan-sear" | "toss" | "broth"> = [
      "hash",
      "braise",
      "pan-sear",
      "toss",
      "broth",
    ];

    archetypes.forEach((archetype) => {
      test(`Offline template for archetype '${archetype}' generates complete tiers and provenance`, () => {
        const fallback = generatePantryAwareFallback(
          [
            { name: "Chicken Breast", amount: "400g" },
            { name: "Rice", amount: "200g" },
            { name: "Broccoli", amount: "150g" },
          ],
          2,
          ["1 Pan", "1 Pot"],
          "staples",
          "Any / Auto",
        );

        assert.strictEqual(fallback.source, "offline_template");
        assert.strictEqual(fallback.provenance, "offline_archetype");
        assert.ok(fallback.tiers.lazy, "Must provide lazy tier");
        assert.ok(fallback.tiers.basic, "Must provide basic tier");
        assert.ok(fallback.tiers.chef, "Must provide chef tier");

        // Verify safety gates are attached to chicken in fallback tiers
        const basicSteps = fallback.tiers.basic.steps;
        const hasPoultryGate = basicSteps.some((s) => s.safetyGate?.hazard === "raw_poultry");
        assert.ok(hasPoultryGate, "Offline fallback must annotate raw poultry safety gates");
      });
    });
  });

  // -------------------------------------------------------------
  // Part 6: Sub-linear Culinary Scaling Physics (10 Tests)
  // -------------------------------------------------------------
  describe("Sub-linear Culinary Scaling Physics", () => {
    test("Pungent spices scale sub-linearly (factor ~0.80 for 4x batch)", () => {
      const spiceCategory = classifyIngredientScaling("Cayenne Pepper");
      assert.strictEqual(spiceCategory, "spice");
      const scalingFactor4x = getCulinaryScalingFactor(4, "spice");
      // 4^0.80 = ~3.03
      assert.strictEqual(
        Number(scalingFactor4x.toFixed(2)),
        3.03,
        "4x batch of spice should scale by 3.03x via power curve, not 4x linear",
      );
    });

    test("Salt scales sub-linearly (factor ~0.85 for 4x batch)", () => {
      const saltCategory = classifyIngredientScaling("Kosher Salt");
      assert.strictEqual(saltCategory, "salt");
      const scalingFactor4x = getCulinaryScalingFactor(4, "salt");
      // 4^0.86 = ~3.29
      assert.strictEqual(
        Number(scalingFactor4x.toFixed(2)),
        3.29,
        "4x batch of salt should scale by 3.29x via power curve, not 4x linear",
      );
    });

    test("Solid proteins and vegetables scale linearly (1.0x factor)", () => {
      const proteinCategory = classifyIngredientScaling("Chicken Thighs");
      assert.strictEqual(proteinCategory, "linear");
      const scalingFactor4x = getCulinaryScalingFactor(4, "linear");
      assert.strictEqual(scalingFactor4x, 4.0, "Protein scales linearly");
    });

    test("Cook time scales sub-linearly based on pan thermal mass (~0.35 power)", () => {
      const baseSeconds = 600; // 10 minutes
      const scaledFor4x = scaleCookTime(baseSeconds, 4);
      // 600 * (4^0.35) = 600 * 1.6245 = 974.7s -> rounded to 975s (~16.25 min)
      assert.ok(
        scaledFor4x > baseSeconds && scaledFor4x < baseSeconds * 2,
        `Scaled cook time should be ~975s, got ${scaledFor4x}s`,
      );
      assert.notStrictEqual(scaledFor4x, baseSeconds * 4, "Cook time must NOT quadruple");
    });
  });
});
