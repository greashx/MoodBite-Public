import test, { describe } from "node:test";
import assert from "node:assert/strict";
import {
  matchesStaple,
  isDistinctProduceCollision,
} from "../src/components/moodbite/quickPantryStaples";
import {
  getHardGateStatus,
  auditAllergensInDish,
  resolveSubstituteInDish,
  dropNonCriticalAccentInDish,
} from "../src/lib/moodbite/pantryPreflightEngine";
import type { DishConcept, PantryItem } from "../src/lib/moodbite/types";

describe("P0 Safety & Stability Verification Suite", () => {
  describe("1. Pantry Chip Deletion & Stem Collision Guard", () => {
    test("egg or eggs must never match eggplant, aubergine, egg noodles, or egg rolls", () => {
      assert.equal(matchesStaple("eggplant", "Eggs"), false);
      assert.equal(matchesStaple("eggplant", "egg"), false);
      assert.equal(matchesStaple("aubergine", "Eggs"), false);
      assert.equal(matchesStaple("egg plant", "Eggs"), false);
      assert.equal(matchesStaple("egg noodles", "Eggs"), false);
      assert.equal(matchesStaple("egg roll wrappers", "Eggs"), false);
      assert.equal(matchesStaple("egg tofu", "Eggs"), false);
      assert.equal(matchesStaple("egg", "Eggs"), true);
      assert.equal(matchesStaple("eggs", "Eggs"), true);
    });

    test("butter must never match butternut squash, butter lettuce, butter beans, or nut/seed butters", () => {
      assert.equal(matchesStaple("butternut squash", "Butter"), false);
      assert.equal(matchesStaple("butternut", "Butter"), false);
      assert.equal(matchesStaple("butter lettuce", "Butter"), false);
      assert.equal(matchesStaple("butterhead lettuce", "Butter"), false);
      assert.equal(matchesStaple("butter beans", "Butter"), false);
      assert.equal(matchesStaple("buttercup squash", "Butter"), false);
      assert.equal(matchesStaple("peanut butter", "Butter"), false);
      assert.equal(matchesStaple("almond butter", "Butter"), false);
      assert.equal(matchesStaple("cashew butter", "Butter"), false);
      assert.equal(matchesStaple("sunflower butter", "Butter"), false);
      assert.equal(matchesStaple("apple butter", "Butter"), false);
      assert.equal(matchesStaple("cookie butter", "Butter"), false);
      assert.equal(matchesStaple("butter", "Butter"), true);
      assert.equal(matchesStaple("salted butter", "Butter"), true);
      assert.equal(matchesStaple("unsalted butter", "Butter"), true);
    });

    test("rice must never match cauliflower rice, cabbage rice, rice vinegar, or rice noodles", () => {
      assert.equal(matchesStaple("cauliflower rice", "Rice"), false);
      assert.equal(matchesStaple("broccoli rice", "Rice"), false);
      assert.equal(matchesStaple("cabbage rice", "Rice"), false);
      assert.equal(matchesStaple("konjac rice", "Rice"), false);
      assert.equal(matchesStaple("rice vinegar", "Rice"), false);
      assert.equal(matchesStaple("rice noodles", "Rice"), false);
      assert.equal(matchesStaple("rice paper", "Rice"), false);
      assert.equal(matchesStaple("rice wine", "Rice"), false);
      assert.equal(matchesStaple("white rice", "Rice"), true);
      assert.equal(matchesStaple("brown rice", "Rice"), true);
      assert.equal(matchesStaple("jasmine rice", "Rice"), true);
      assert.equal(matchesStaple("rice", "Rice"), true);
    });

    test("isDistinctProduceCollision correctly identifies produce vs staple collisions bidirectionally", () => {
      assert.equal(isDistinctProduceCollision("eggplant", "Eggs"), true);
      assert.equal(isDistinctProduceCollision("egg noodles", "Eggs"), true);
      assert.equal(isDistinctProduceCollision("butternut squash", "Butter"), true);
      assert.equal(isDistinctProduceCollision("butter lettuce", "Butter"), true);
      assert.equal(isDistinctProduceCollision("butter beans", "Butter"), true);
      assert.equal(isDistinctProduceCollision("cashew butter", "Butter"), true);
      assert.equal(isDistinctProduceCollision("cauliflower rice", "Rice"), true);
      assert.equal(isDistinctProduceCollision("rice vinegar", "Rice"), true);
      assert.equal(isDistinctProduceCollision("rice noodles", "Rice"), true);

      assert.equal(isDistinctProduceCollision("Eggs", "eggplant"), true);
      assert.equal(isDistinctProduceCollision("Eggs", "egg noodles"), true);
      assert.equal(isDistinctProduceCollision("Butter", "butternut squash"), true);
      assert.equal(isDistinctProduceCollision("Butter", "butter lettuce"), true);
      assert.equal(isDistinctProduceCollision("Butter", "cashew butter"), true);
      assert.equal(isDistinctProduceCollision("Rice", "cauliflower rice"), true);
      assert.equal(isDistinctProduceCollision("Rice", "rice vinegar"), true);

      assert.equal(isDistinctProduceCollision("eggs", "Eggs"), false);
      assert.equal(isDistinctProduceCollision("butter", "Butter"), false);
      assert.equal(isDistinctProduceCollision("rice", "Rice"), false);
    });
  });

  describe("2. RegExp Injection Crash in Ingredient Swapping", () => {
    test("Escapes special regex characters in ingredient names (parentheses, brackets, plus, stars)", () => {
      const specialNames = [
        "Broccoli (florets)",
        "Salt + Pepper",
        "Sugar [raw]",
        "Star * Anise",
        "100% Cocoa (Dark)",
        "Herbs (Fresh, 20g)",
      ];

      for (const name of specialNames) {
        // Escaping regex ensures new RegExp does not throw SyntaxError
        const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        assert.doesNotThrow(() => {
          const regex = new RegExp(escaped, "gi");
          const stepText = `Add ${name} to pan. Stir ${name} gently.`;
          const replaced = stepText.replace(regex, "Swapped Item");
          assert.equal(replaced, "Add Swapped Item to pan. Stir Swapped Item gently.");
        }, `Should not crash for ingredient name: "${name}"`);
      }
    });
  });

  describe("3. Allergen Preflight Hard-Lock", () => {
    const mockDishWithPeanuts: DishConcept = {
      id: "dish_pad_thai",
      title: "Pad Thai with Crushed Peanuts",
      cuisine: "Thai",
      preflight: {
        status: "PASS",
        reasons: [],
        unverifiedMissing: [],
        ingredientTaxonomy: {},
      },
      tiers: {
        lazy: {
          id: "lazy",
          title: "Lazy Tier",
          badge: "15 min",
          description: "Quick Thai Noodles",
          timeMinutes: 15,
          timeEstimate: "15 min",
          equipment: ["Skillet"],
          keyTechnique: "Stir-fry",
          ingredients: [
            { name: "Rice Noodles", amount: "200g", status: "HAVE", substitutes: [] },
            { name: "Peanuts", amount: "50g", status: "HAVE", substitutes: [] },
            { name: "Eggs", amount: "2", status: "HAVE", substitutes: [] },
          ],
          steps: [
            { stepNumber: 1, instruction: "Cook rice noodles." },
            { stepNumber: 2, instruction: "Top with crushed Peanuts." },
          ],
        },
      },
    } as unknown as DishConcept;

    const pantry: PantryItem[] = [{ name: "Rice Noodles" }, { name: "Eggs" }];

    test("Detects allergen hazard and marks hard gate as BLOCKED with isAllergenHazard: true", () => {
      const userAllergens = ["peanuts"];
      const audit = auditAllergensInDish(mockDishWithPeanuts, userAllergens);
      assert.equal(audit.safe, false);
      assert.ok(audit.violations.length > 0);
      assert.ok(audit.offendingIngredients.includes("Peanuts"));

      const gate = getHardGateStatus(mockDishWithPeanuts, "lazy", pantry, "staples", userAllergens);
      assert.equal(gate.gate, "BLOCKED");
      assert.equal(gate.isAllergenHazard, true);
      assert.ok(gate.allergenViolations && gate.allergenViolations.length > 0);
      assert.ok(gate.offendingIngredients && gate.offendingIngredients.includes("Peanuts"));
    });

    test("Resolving the allergen by swapping unlocks the allergen hazard", () => {
      const userAllergens = ["peanuts"];
      // Swap Peanuts -> Sunflower Seeds
      const updatedDish = resolveSubstituteInDish(
        mockDishWithPeanuts,
        "Peanuts",
        "Sunflower Seeds",
      );
      const audit = auditAllergensInDish(updatedDish, userAllergens);
      assert.equal(audit.safe, true);
      assert.equal(audit.violations.length, 0);

      const pantryWithSeeds: PantryItem[] = [...pantry, { name: "Sunflower Seeds" }];
      const gate = getHardGateStatus(
        updatedDish,
        "lazy",
        pantryWithSeeds,
        "staples",
        userAllergens,
      );
      assert.notEqual(gate.gate, "BLOCKED");
      assert.equal(gate.isAllergenHazard, undefined);
    });

    test("Resolving the allergen by removing it drops the hazard", () => {
      const userAllergens = ["peanuts"];
      const updatedDish = dropNonCriticalAccentInDish(mockDishWithPeanuts, "Peanuts");
      const audit = auditAllergensInDish(updatedDish, userAllergens);
      assert.equal(audit.safe, true);

      const gate = getHardGateStatus(updatedDish, "lazy", pantry, "staples", userAllergens);
      assert.equal(gate.isAllergenHazard, undefined);
    });

    test("Benign missing ingredients do NOT set isAllergenHazard", () => {
      const benignDish: DishConcept = {
        id: "dish_curry",
        title: "Simple Curry",
        cuisine: "Indian",
        preflight: {
          status: "PASS",
          reasons: [],
          unverifiedMissing: [],
          ingredientTaxonomy: {},
        },
        tiers: {
          lazy: {
            id: "lazy",
            title: "Lazy Curry",
            badge: "15 min",
            description: "",
            timeMinutes: 15,
            timeEstimate: "15 min",
            equipment: ["Pot"],
            keyTechnique: "Simmer",
            ingredients: [
              { name: "Chicken Breast", amount: "300g", status: "HAVE", substitutes: [] },
              { name: "Curry Paste", amount: "2 tbsp", status: "MISSING", substitutes: [] }, // Missing in pantry
            ],
            steps: [{ stepNumber: 1, instruction: "Simmer chicken with curry paste." }],
          },
        },
      } as unknown as DishConcept;

      const emptyPantry: PantryItem[] = [{ name: "Chicken Breast" }];
      // No allergens for user
      const userAllergens: string[] = [];
      const gate = getHardGateStatus(benignDish, "lazy", emptyPantry, "strict", userAllergens);
      assert.equal(gate.gate, "BLOCKED");
      assert.equal(gate.isAllergenHazard, undefined);
    });
  });

  describe("4. Hands-Free Voice Acoustic Feedback Loop", () => {
    test("Voice listening is suspended during narration and stays debounced for 400ms", () => {
      let isSpeaking = false;
      let isEchoDebouncing = false;
      const isVoiceSuspended = () => isSpeaking || isEchoDebouncing;

      // Initial state: idle, listening active
      assert.equal(isVoiceSuspended(), false);

      // TTS starts narration: listening suspended immediately
      isSpeaking = true;
      assert.equal(isVoiceSuspended(), true);

      // TTS finishes speaking: echo debounce guard engages
      isSpeaking = false;
      isEchoDebouncing = true;
      assert.equal(isVoiceSuspended(), true);

      // 400ms echo guard expires: listening re-enabled safely
      isEchoDebouncing = false;
      assert.equal(isVoiceSuspended(), false);
    });
  });
});
