import { test, describe } from "node:test";
import assert from "node:assert";
import {
  getSmartAllergenSubstitute,
  auditIngredientsForAllergens,
} from "../src/lib/moodbite/allergenSafety";
import { getFallbackSubstitutes } from "../src/lib/moodbite/ingredientSubstitutes";
import { generateVectorDagDish } from "../src/lib/moodbite/engine";

describe("Allergen-Aware Smart Substitutions & Dynamic Transformation", () => {
  test("getSmartAllergenSubstitute returns high-fidelity non-allergenic equivalents", () => {
    // 1. Gluten allergy -> Pasta converts to Rice Noodles
    const glutenPastaSub = getSmartAllergenSubstitute("Pasta", ["gluten"]);
    assert.ok(glutenPastaSub, "Must find safe substitute for pasta under gluten exclusion");
    assert.strictEqual(glutenPastaSub!.name, "Rice Noodles");

    // 2. Dairy allergy -> Butter converts to Olive Oil
    const dairyButterSub = getSmartAllergenSubstitute("Butter", ["dairy"]);
    assert.ok(dairyButterSub, "Must find safe substitute for butter under dairy exclusion");
    assert.strictEqual(dairyButterSub!.name, "Olive Oil");

    // 3. Soy allergy -> Tofu converts to Chickpeas
    const soyTofuSub = getSmartAllergenSubstitute("Firm Tofu", ["soy"]);
    assert.ok(soyTofuSub, "Must find safe substitute for tofu under soy exclusion");
    assert.strictEqual(soyTofuSub!.name, "Chickpeas");

    // 4. Soy + Gluten allergy -> Soy Sauce converts to Coconut Aminos
    const soySauceSub = getSmartAllergenSubstitute("Soy Sauce", ["soy", "gluten"]);
    assert.ok(soySauceSub, "Must find safe substitute for soy sauce under soy + gluten exclusions");
    assert.strictEqual(soySauceSub!.name, "Coconut Aminos");
  });

  test("getFallbackSubstitutes filters out user allergens from suggested pill alternatives", () => {
    // Standard suggestions for 'heavy cream' include 'Coconut Cream' and 'Cashew Cream'
    const standardSubs = getFallbackSubstitutes("heavy cream");
    assert.ok(standardSubs.length > 0);

    // If user has tree_nuts allergy, 'Cashew Cream' must be strictly excluded!
    const nutFreeSubs = getFallbackSubstitutes("heavy cream", ["tree_nuts"]);
    assert.ok(
      nutFreeSubs.every((s) => !/cashew|almond|walnut/i.test(s)),
      `Nut-free substitutes must not contain tree nuts: ${nutFreeSubs.join(", ")}`,
    );

    // If user has gluten allergy, bread substitutes must not include gluten items
    const glutenFreeBreadSubs = getFallbackSubstitutes("bread", ["gluten"]);
    assert.ok(
      glutenFreeBreadSubs.every((s) => !/naan|pita|wheat/i.test(s)),
      `Gluten-free bread substitutes must not contain wheat/pita: ${glutenFreeBreadSubs.join(", ")}`,
    );
  });

  test("Engine 3.0 dynamically transforms allergic pantry items instead of discarding whole recipes", () => {
    // User enters Chicken + Spaghetti, but has a gluten allergy
    const dish = generateVectorDagDish(
      [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Spaghetti", amount: "200g" },
        { name: "Olive Oil", amount: "1 tbsp" },
      ],
      2,
      ["1 Pan"],
      "strict",
      "Italian",
      [],
      [],
      "",
      ["gluten"], // Active gluten allergy
    );

    // Verify recipe did not drop the starch base to an empty frittata/sear:
    // It should adapt Spaghetti into Rice Noodles!
    const basicIngredients = dish.tiers.basic.ingredients.map((i) => i.name);
    assert.ok(
      basicIngredients.some((name) => /rice noodles/i.test(name)),
      `Expected Rice Noodles replacement for gluten-allergic Spaghetti, got: ${basicIngredients.join(", ")}`,
    );
    assert.ok(
      basicIngredients.every((name) => !/spaghetti|wheat|pasta/i.test(name)),
      `Dish must not contain any gluten-containing spaghetti: ${basicIngredients.join(", ")}`,
    );

    // Verify safety audit passes 100% clean
    const audit = auditIngredientsForAllergens(
      dish.tiers.basic.ingredients.map((i) => ({ name: i.name })),
      ["gluten"],
    );
    assert.strictEqual(audit.safe, true);
    assert.strictEqual(audit.violations.length, 0);
  });
});
