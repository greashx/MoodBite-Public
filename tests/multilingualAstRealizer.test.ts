import { test, describe } from "node:test";
import assert from "node:assert";
import { getOfflineRecipe, ALL_DISH_ARCHETYPES } from "../src/lib/moodbite/engine";
import { localizeDishConcept } from "../src/lib/i18n/dictionaryHelpers";
import { inflectRu, formatLocalizedBoldList } from "../src/lib/i18n/morphology";
import type { AppLanguage } from "../src/lib/i18n/types";
import type { DishArchetype, PantryItem } from "../src/lib/moodbite/types";

const LEAKED_ENGLISH_PROSE_REGEX =
  /\b(preheat|skillet|air fryer|sheet pan|microwave bowl|instant pot|stir in|fold in|over medium|over high|until tender|until golden|internal|seconds|minutes|al dente|to taste)\b/i;

function fixtureForArchetype(archetype: DishArchetype): { pantry: PantryItem[]; vibeText: string } {
  switch (archetype) {
    case "frittata":
      return {
        pantry: [
          { name: "Eggs", amount: "4" },
          { name: "Spinach", amount: "100g" },
          { name: "Feta", amount: "80g" },
        ],
        vibeText: "frittata",
      };
    case "skillet-omelet":
      return {
        pantry: [
          { name: "Eggs", amount: "3" },
          { name: "Mushrooms", amount: "120g" },
          { name: "Butter", amount: "1 tbsp" },
        ],
        vibeText: "omelet",
      };
    case "composed-bowl":
      return {
        pantry: [
          { name: "Chickpeas", amount: "400g" },
          { name: "Cucumber", amount: "1 medium" },
          { name: "Feta", amount: "100g" },
          { name: "Lemon", amount: "1" },
          { name: "Olive Oil", amount: "2 tbsp" },
        ],
        vibeText: "bowl fresh light",
      };
    case "handheld-wrap":
      return {
        pantry: [
          { name: "Tortillas", amount: "4" },
          { name: "Black Beans", amount: "400g" },
          { name: "Cheddar", amount: "120g" },
        ],
        vibeText: "quesadilla wrap",
      };
    case "baked-gratin":
      return {
        pantry: [
          { name: "Potatoes", amount: "500g" },
          { name: "Heavy Cream", amount: "150ml" },
          { name: "Cheddar", amount: "120g" },
          { name: "Garlic", amount: "2 cloves" },
        ],
        vibeText: "baked gratin",
      };
    case "broth":
      return {
        pantry: [
          { name: "Chicken Thighs", amount: "350g" },
          { name: "Broth", amount: "500ml" },
          { name: "Carrots", amount: "150g" },
          { name: "Garlic", amount: "2 cloves" },
        ],
        vibeText: "broth soup",
      };
    case "hash":
      return {
        pantry: [
          { name: "Potatoes", amount: "400g" },
          { name: "Bacon", amount: "150g" },
          { name: "Onion", amount: "1 medium" },
        ],
        vibeText: "crispy hash",
      };
    case "braise":
      return {
        pantry: [
          { name: "Chickpeas", amount: "400g" },
          { name: "Coconut Milk", amount: "250ml" },
          { name: "Ginger", amount: "15g" },
          { name: "Garlic", amount: "2 cloves" },
        ],
        vibeText: "cozy curry braise",
      };
    case "toss":
      return {
        pantry: [
          { name: "Spaghetti", amount: "250g" },
          { name: "Garlic", amount: "4 cloves" },
          { name: "Olive Oil", amount: "2 tbsp" },
        ],
        vibeText: "pasta toss",
      };
    case "pan-sear":
    default:
      return {
        pantry: [
          { name: "Salmon Fillet", amount: "350g" },
          { name: "Butter", amount: "1 tbsp" },
          { name: "Garlic", amount: "2 cloves" },
          { name: "Lemon", amount: "1" },
        ],
        vibeText: "pan-sear",
      };
  }
}

describe("Native Multilingual AST Realizers & Morphology (Wave 5)", () => {
  test("Russian morphology inflects high-frequency ingredients across acc/gen/ins cases", () => {
    assert.strictEqual(inflectRu("Chicken Breast", "acc"), "Куриную грудку");
    assert.strictEqual(inflectRu("Salt", "ins"), "Солью");
    assert.strictEqual(inflectRu("Olive Oil", "ins"), "Оливковым маслом");
    assert.strictEqual(
      formatLocalizedBoldList(["Garlic", "Onion"], "ru", "acc"),
      "**Чеснок** и **Лук**",
    );
  });

  test("all 10 archetypes and 3 tiers realize natively in EN, RU, and DE with 0 leaked English", () => {
    const languages: AppLanguage[] = ["en", "ru", "de"];
    for (const archetype of ALL_DISH_ARCHETYPES) {
      const { pantry, vibeText } = fixtureForArchetype(archetype);
      for (const lang of languages) {
        const dish = getOfflineRecipe({ pantry, vibeText, servings: 2, language: lang });
        assert.strictEqual(dish.localizedAtSource, lang);
        assert.ok(dish.title.length > 3);

        for (const tierId of ["lazy", "basic", "chef"] as const) {
          const tier = dish.tiers[tierId];
          assert.ok(tier.steps.length >= 1, `${archetype}/${lang}/${tierId} has steps`);
          assert.ok(tier.astSnapshot, `${archetype}/${lang}/${tierId} embeds astSnapshot`);

          if (lang === "ru" || lang === "de") {
            assert.strictEqual(
              LEAKED_ENGLISH_PROSE_REGEX.test(tier.description),
              false,
              `Leaked English in ${archetype}/${lang}/${tierId} description: ${tier.description}`,
            );
            for (const step of tier.steps) {
              assert.strictEqual(
                LEAKED_ENGLISH_PROSE_REGEX.test(step.instruction),
                false,
                `Leaked English in ${archetype}/${lang}/${tierId} step: ${step.instruction}`,
              );
              if (lang === "ru") {
                assert.ok(
                  /[\u0400-\u04FF]/.test(step.instruction),
                  `Expected Cyrillic in ${archetype}/ru/${tierId} step: ${step.instruction}`,
                );
              }
              if (step.sensoryCue) {
                assert.strictEqual(
                  LEAKED_ENGLISH_PROSE_REGEX.test(step.sensoryCue.cueText),
                  false,
                  `Leaked English in sensoryCue (${lang}): ${step.sensoryCue.cueText}`,
                );
              }
            }
          }
        }
      }
    }
  });

  test("all 5 appliance modes realize natively without English leakage in RU and DE", () => {
    const equipmentModes: string[][] = [
      ["1 Pan"],
      ["Air Fryer"],
      ["Sheet Pan"],
      ["Microwave"],
      ["Instant Pot"],
    ];
    const pantry: PantryItem[] = [
      { name: "Chicken Breast", amount: "350g" },
      { name: "Potatoes", amount: "300g" },
      { name: "Garlic", amount: "2 cloves" },
      { name: "Broth", amount: "200ml" },
    ];

    for (const equipment of equipmentModes) {
      for (const lang of ["ru", "de"] as const) {
        const dish = getOfflineRecipe({ pantry, equipment, language: lang });
        for (const step of dish.tiers.basic.steps) {
          assert.strictEqual(
            LEAKED_ENGLISH_PROSE_REGEX.test(step.instruction),
            false,
            `Appliance=${equipment.join(",")} ${lang} leaked English: ${step.instruction}`,
          );
        }
      }
    }
  });

  test("lossless EN -> RU -> DE -> EN round-trip preserves exact AST fidelity and safety temps", () => {
    const dishEn = getOfflineRecipe({
      pantry: [
        { name: "Chicken Breast", amount: "350g" },
        { name: "Garlic", amount: "3 cloves" },
        { name: "Spinach", amount: "100g" },
        { name: "Olive Oil", amount: "1 tbsp" },
      ],
      language: "en",
    });

    const dishRu = localizeDishConcept(dishEn, "ru");
    const dishDe = localizeDishConcept(dishRu, "de");
    const dishBackEn = localizeDishConcept(dishDe, "en");

    assert.strictEqual(dishRu.localizedAtSource, "ru");
    assert.strictEqual(dishDe.localizedAtSource, "de");
    assert.strictEqual(dishBackEn.localizedAtSource, "en");
    assert.strictEqual(dishBackEn.tiers.chef.steps.length, dishEn.tiers.chef.steps.length);
    assert.strictEqual(
      dishBackEn.tiers.chef.steps[0]?.instruction,
      dishEn.tiers.chef.steps[0]?.instruction,
    );
    assert.ok(dishBackEn.tiers.basic.steps.some((s) => s.instruction.includes("74°C")));
    assert.ok(dishRu.tiers.basic.steps.some((s) => s.instruction.includes("74°C")));
    assert.ok(dishDe.tiers.basic.steps.some((s) => s.instruction.includes("74°C")));
  });
});
