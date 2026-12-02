import { describe, test } from "node:test";
import assert from "node:assert";
import {
  classifyIngredient,
  isInedibleOrBizarre,
  damerauLevenshteinDistance,
  suggestIngredientCorrection,
} from "../src/lib/moodbite/ingredientNormalizer";
import {
  auditIngredientsForAllergens,
  isIngredientDietaryBlocked,
  expandCustomDietaryBlock,
  DIETARY_FAMILY_DICTIONARY,
} from "../src/lib/moodbite/allergenSafety";
import {
  auditAndReconcileDish,
  auditAllergensInDish,
} from "../src/lib/moodbite/pantryPreflightEngine";
import { reconcileDishWithPantry } from "../src/services/recipeService";
import type { DishConcept, PantryItem } from "../src/lib/moodbite/types";

describe("Ingredient Normalizer & Safety Engine", () => {
  describe("1. Damerau-Levenshtein Algorithm", () => {
    test("Calculates exact matches as distance 0", () => {
      assert.strictEqual(damerauLevenshteinDistance("chicken", "chicken"), 0);
      assert.strictEqual(damerauLevenshteinDistance("tomato", "tomato"), 0);
    });

    test("Calculates single insertion, deletion, and substitution", () => {
      assert.strictEqual(damerauLevenshteinDistance("chiken", "chicken"), 1); // deletion
      assert.strictEqual(damerauLevenshteinDistance("tometo", "tomato"), 1); // substitution
      assert.strictEqual(damerauLevenshteinDistance("onon", "onion"), 1); // deletion
    });

    test("Calculates transposition with distance 1", () => {
      assert.strictEqual(damerauLevenshteinDistance("cheif", "chief"), 1);
    });
  });

  describe("2. Inedible, Hazardous & Troll Item Taxonomy", () => {
    const inedibleInputs = [
      "bleach",
      "battery",
      "plastic",
      "dirt",
      "soap",
      "dish soap",
      "screws",
      "nails",
      "cement",
      "iphone",
      "broken glass",
      "drain cleaner",
      "motor oil",
      "cockroach",
      "cigarette butt",
      "tide pod",
    ];

    for (const item of inedibleInputs) {
      test(`Identifies "${item}" as bizarre / inedible`, () => {
        assert.strictEqual(isInedibleOrBizarre(item), true);
        const result = classifyIngredient(item);
        assert.strictEqual(result.status, "bizarre");
        assert.strictEqual(result.isInedible, true);
      });
    }

    test("Does not flag legitimate food items as inedible", () => {
      assert.strictEqual(isInedibleOrBizarre("chicken breast"), false);
      assert.strictEqual(isInedibleOrBizarre("olive oil"), false);
      assert.strictEqual(isInedibleOrBizarre("pasta"), false);
      assert.strictEqual(isInedibleOrBizarre("parmesan cheese"), false);
    });

    test("Dual-use culinary terms are valid foods and not flagged as bizarre", () => {
      const dualUseItems = [
        "Pork Butt",
        "Boston Butt",
        "Rice Paper",
        "Citric Acid",
        "Rock Salt",
        "Sponge Cake",
        "Wood Ear Mushroom",
        "Stone Fruit",
      ];
      for (const item of dualUseItems) {
        assert.strictEqual(
          isInedibleOrBizarre(item),
          false,
          `Expected "${item}" not to be inedible`,
        );
        const res = classifyIngredient(item);
        assert.strictEqual(res.status, "valid", `Expected "${item}" to be valid`);
        assert.strictEqual(res.isInedible, false);
      }
    });

    test("Flags contaminated compound terms with hazardous substances as bizarre", () => {
      const contaminated = [
        "chicken with bleach",
        "plastic wrap",
        "battery acid",
        "motor oil reduction",
        "soap salad",
      ];
      for (const item of contaminated) {
        assert.strictEqual(isInedibleOrBizarre(item), true, `Expected "${item}" to be bizarre`);
        const res = classifyIngredient(item);
        assert.strictEqual(res.status, "bizarre");
        assert.strictEqual(res.isInedible, true);
      }
    });
  });

  describe("3. Culinary Lexicon & Fuzzy Typo Classification", () => {
    test("Classifies valid pantry staples accurately", () => {
      const validCases = [
        "Chicken",
        "Tomato",
        "Garlic",
        "Onion",
        "Olive Oil",
        "Pasta",
        "Salmon",
        "Eggs",
      ];
      for (const name of validCases) {
        const result = classifyIngredient(name);
        assert.strictEqual(result.status, "valid", `Expected ${name} to be valid`);
        assert.strictEqual(result.isInedible, false);
      }
    });

    test("Detects common misspellings and suggests canonical culinary names", () => {
      const typoCases = [
        { input: "chiken", expected: "Chicken" },
        { input: "tometo", expected: "Tomato" },
        { input: "garik", expected: "Garlic" },
        { input: "onon", expected: "Onion" },
        { input: "salmn", expected: "Salmon" },
        { input: "spinch", expected: "Spinach" },
        { input: "buter", expected: "Butter" },
      ];

      for (const { input, expected } of typoCases) {
        const result = classifyIngredient(input);
        assert.strictEqual(result.status, "typo", `Expected "${input}" to be flagged as typo`);
        assert.strictEqual(
          result.suggestedCorrection,
          expected,
          `Expected suggestion "${expected}" for "${input}"`,
        );
        assert.strictEqual(suggestIngredientCorrection(input), expected);
      }
    });

    test("Classifies rare/exotic uncatalogued ingredients as unknown rather than bizarre", () => {
      const exoticItem = "Dragonfruit";
      const result = classifyIngredient(exoticItem);
      assert.strictEqual(result.status, "unknown");
      assert.strictEqual(result.isInedible, false);
    });
  });
});

describe("Dietary Restrictions & Custom Hard Blocks Engine", () => {
  describe("1. Extended Presets & Family Synonym Expansion", () => {
    test("Pork-Free detects pork derivatives and prepared cuts", () => {
      const result = auditIngredientsForAllergens(
        [{ name: "Smoked Bacon" }, { name: "Prosciutto" }, { name: "Pork Chop" }],
        ["pork-free"],
      );
      assert.strictEqual(result.safe, false);
      assert.strictEqual(result.violations.length, 3);
    });

    test("Alcohol-Free detects wines, spirits, and cooking alcohols", () => {
      const result = auditIngredientsForAllergens(
        [{ name: "Dry White Wine" }, { name: "Mirin" }, { name: "Dark Rum" }, { name: "Beer" }],
        ["alcohol-free"],
      );
      assert.strictEqual(result.safe, false);
      assert.strictEqual(result.violations.length, 4);
    });

    test("Mushroom-Free detects multiple fungal varieties", () => {
      const result = auditIngredientsForAllergens(
        [
          { name: "Shiitake" },
          { name: "Cremini Mushroom" },
          { name: "Portobello" },
          { name: "Black Truffle" },
        ],
        ["mushroom-free"],
      );
      assert.strictEqual(result.safe, false);
      assert.strictEqual(result.violations.length, 4);
    });

    test("Cilantro-Free detects fresh cilantro and coriander leaves", () => {
      const result = auditIngredientsForAllergens(
        [{ name: "Fresh Cilantro" }, { name: "Coriander Leaves" }],
        ["cilantro-free"],
      );
      assert.strictEqual(result.safe, false);
      assert.strictEqual(result.violations.length, 2);
    });

    test("Low-FODMAP / Allium-Free detects garlic, onions, shallots, and scallions", () => {
      const result = auditIngredientsForAllergens(
        [
          { name: "Garlic Cloves" },
          { name: "Red Onion" },
          { name: "Shallot" },
          { name: "Scallions" },
        ],
        ["allium-free"],
      );
      assert.strictEqual(result.safe, false);
      assert.strictEqual(result.violations.length, 4);
    });

    test("Nightshades-Free detects tomatoes, potatoes, eggplants, and peppers", () => {
      const result = auditIngredientsForAllergens(
        [{ name: "Roma Tomato" }, { name: "Eggplant" }, { name: "Bell Pepper" }],
        ["nightshades"],
      );
      assert.strictEqual(result.safe, false);
      assert.strictEqual(result.violations.length, 3);
    });

    test("Caffeine-Free detects coffee, espresso, and matcha", () => {
      const result = auditIngredientsForAllergens(
        [{ name: "Espresso" }, { name: "Matcha Powder" }],
        ["caffeine-free"],
      );
      assert.strictEqual(result.safe, false);
      assert.strictEqual(result.violations.length, 2);
    });
  });

  describe("2. Arbitrary Custom Dietary Blocks", () => {
    test("Blocks custom arbitrary ingredient (e.g. Truffle)", () => {
      const result = auditIngredientsForAllergens(
        [{ name: "Black Truffle" }, { name: "Truffle Oil" }, { name: "Parmesan" }],
        [],
        ["Truffle"],
      );
      assert.strictEqual(result.safe, false);
      assert.strictEqual(result.violations.length, 2);
      assert.ok(result.violations.some((v) => v.ingredient === "Black Truffle"));
      assert.ok(result.violations.some((v) => v.ingredient === "Truffle Oil"));
    });

    test("Blocks custom arbitrary ingredient (e.g. Avocado)", () => {
      const result = auditIngredientsForAllergens(
        [{ name: "Sliced Avocado" }, { name: "Fresh Tomatoes" }],
        [],
        ["Avocado"],
      );
      assert.strictEqual(result.safe, false);
      assert.strictEqual(result.violations.length, 1);
      assert.strictEqual(result.violations[0]?.ingredient, "Sliced Avocado");
    });

    test("Helper isIngredientDietaryBlocked returns correct boolean", () => {
      assert.strictEqual(isIngredientDietaryBlocked("White Wine", ["alcohol-free"], []), true);
      assert.strictEqual(isIngredientDietaryBlocked("Olive Oil", ["alcohol-free"], []), false);
      assert.strictEqual(isIngredientDietaryBlocked("Black Truffle", [], ["Truffle"]), true);
      assert.strictEqual(isIngredientDietaryBlocked("Chicken", [], ["Truffle"]), false);
    });

    test("Word boundaries prevent false-positive family expansion (kale!=ale, ginger!=gin, steak!=tea, chamomile!=ham)", () => {
      // Blocking 'kale' must not block alcohol (wine, beer)
      assert.strictEqual(isIngredientDietaryBlocked("White Wine", [], ["Kale"]), false);
      assert.strictEqual(isIngredientDietaryBlocked("Beer", [], ["Kale"]), false);
      assert.strictEqual(isIngredientDietaryBlocked("Fresh Kale", [], ["Kale"]), true);

      // Blocking 'ginger' must not block alcohol (gin, beer)
      assert.strictEqual(isIngredientDietaryBlocked("Dry Gin", [], ["Ginger"]), false);
      assert.strictEqual(isIngredientDietaryBlocked("Ginger Root", [], ["Ginger"]), true);

      // Blocking 'steak' must not block caffeine (tea)
      assert.strictEqual(isIngredientDietaryBlocked("Green Tea", [], ["Steak"]), false);
      assert.strictEqual(isIngredientDietaryBlocked("Ribeye Steak", [], ["Steak"]), true);

      // Blocking 'chamomile' must not block pork (ham)
      assert.strictEqual(isIngredientDietaryBlocked("Smoked Ham", [], ["Chamomile"]), false);
      assert.strictEqual(isIngredientDietaryBlocked("Chamomile Tea", [], ["Chamomile"]), true);
    });
  });

  describe("3. Preflight & Recipe Engine Exclusion Enforcement", () => {
    const dummyDish: DishConcept = {
      title: "Garlic Butter Pasta with Mushrooms",
      archetype: "toss",
      vibeTags: ["Comforting"],
      servings: 2,
      tiers: {
        lazy: {
          id: "lazy",
          title: "Lazy Tier",
          badge: "1-Vessel",
          description: "Quick pasta",
          timeMinutes: 10,
          timeEstimate: "10 min",
          equipment: ["1 Pot"],
          keyTechnique: "Boil and toss",
          ingredients: [
            { name: "Pasta", amount: "200g", status: "HAVE", substitutes: [] },
            { name: "Garlic", amount: "2 cloves", status: "HAVE", substitutes: [] },
            { name: "Butter", amount: "2 tbsp", status: "HAVE", substitutes: [] },
            { name: "Shiitake Mushroom", amount: "100g", status: "HAVE", substitutes: [] },
          ],
          steps: [{ stepNumber: 1, instruction: "Cook pasta with garlic and mushrooms." }],
        },
        basic: {
          id: "basic",
          title: "Basic Tier",
          badge: "Balanced",
          description: "Standard pasta",
          timeMinutes: 20,
          timeEstimate: "20 min",
          equipment: ["1 Pot", "1 Pan"],
          keyTechnique: "Sear fond",
          ingredients: [
            { name: "Pasta", amount: "200g", status: "HAVE", substitutes: [] },
            { name: "Garlic", amount: "2 cloves", status: "HAVE", substitutes: [] },
            { name: "Butter", amount: "2 tbsp", status: "HAVE", substitutes: [] },
          ],
          steps: [{ stepNumber: 1, instruction: "Boil pasta and sear aromatics." }],
        },
        chef: {
          id: "chef",
          title: "Chef Tier",
          badge: "Elevated",
          description: "Elevated pasta",
          timeMinutes: 30,
          timeEstimate: "30 min",
          equipment: ["1 Pot", "2 Pans"],
          keyTechnique: "Emulsion",
          ingredients: [
            { name: "Pasta", amount: "200g", status: "HAVE", substitutes: [] },
            { name: "Garlic", amount: "2 cloves", status: "HAVE", substitutes: [] },
            { name: "Butter", amount: "2 tbsp", status: "HAVE", substitutes: [] },
          ],
          steps: [{ stepNumber: 1, instruction: "Emulsify sauce and garnish." }],
        },
      },
    };

    test("Inedible pantry items do not satisfy preflight requirements", () => {
      const pantryWithTroll: PantryItem[] = [
        { name: "Bleach", amount: "1 bottle", isInedible: true },
        { name: "Plastic Wrap", amount: "1 roll", isInedible: true },
        { name: "Pasta", amount: "500g" },
      ];

      const { preflight } = auditAndReconcileDish(
        dummyDish,
        pantryWithTroll,
        "strict",
        ["1 Pot"],
        [],
      );

      // Garlic and Butter are not in pantry, Bleach and Plastic Wrap do NOT satisfy them
      assert.strictEqual(preflight.ingredientTaxonomy["Pasta"], "HAVE");
      assert.strictEqual(preflight.ingredientTaxonomy["Garlic"], "MISSING");
      assert.strictEqual(preflight.status, "BLOCKED");
    });

    test("Dietary block triggers preflight BLOCKED status", () => {
      const cleanPantry: PantryItem[] = [
        { name: "Pasta", amount: "500g" },
        { name: "Garlic", amount: "5 cloves" },
        { name: "Butter", amount: "200g" },
        { name: "Shiitake Mushroom", amount: "200g" },
      ];

      // Audit with Mushroom-Free exclusion
      const { preflight } = auditAndReconcileDish(
        dummyDish,
        cleanPantry,
        "staples",
        ["1 Pot", "1 Pan"],
        ["mushroom-free"],
        undefined,
        [],
      );

      assert.strictEqual(preflight.status, "BLOCKED");
      assert.ok(preflight.allergenAlerts.some((a) => a.toLowerCase().includes("mushroom")));
    });

    test("Custom dietary block (e.g. Shiitake) triggers preflight BLOCKED status", () => {
      const cleanPantry: PantryItem[] = [
        { name: "Pasta", amount: "500g" },
        { name: "Garlic", amount: "5 cloves" },
        { name: "Butter", amount: "200g" },
        { name: "Shiitake Mushroom", amount: "200g" },
      ];

      const { preflight } = auditAndReconcileDish(
        dummyDish,
        cleanPantry,
        "staples",
        ["1 Pot", "1 Pan"],
        [],
        undefined,
        ["Shiitake"],
      );

      assert.strictEqual(preflight.status, "BLOCKED");
      assert.ok(preflight.allergenAlerts.some((a) => a.toLowerCase().includes("shiitake")));
    });

    test("reconcileDishWithPantry excludes inedible items and respects customDietaryBlocks", () => {
      const pantry: PantryItem[] = [{ name: "Battery", isInedible: true }, { name: "Pasta" }];

      const reconciled = reconcileDishWithPantry(
        dummyDish,
        pantry,
        "strict",
        ["Stovetop"],
        [],
        ["Shiitake"],
      );

      assert.ok(reconciled.preflight);
      assert.strictEqual(reconciled.preflight.status, "BLOCKED");
    });
  });
});
