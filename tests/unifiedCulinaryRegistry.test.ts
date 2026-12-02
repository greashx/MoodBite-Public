import { test, describe } from "node:test";
import assert from "node:assert";
import { INGREDIENT_TRANSLATIONS } from "../src/lib/i18n/dictionaryIngredients";
import {
  resolveCulinaryItem,
  hasExplicitRegistryEntry,
  getIngredientPhysics,
  matchIngredient12D,
} from "../src/lib/moodbite/engine";
import { matchCulinaryNode } from "../src/lib/moodbite/culinaryGraph";
import { isCondiment, isMealBase } from "../src/lib/moodbite/dinnerRescuePlaybooks";

describe("Unified Culinary Registry & Category Inheritance (Wave 2)", () => {
  test("100% of dictionary ingredients resolve explicitly across registry, 12D, and 5D graph", () => {
    const keys = Object.keys(INGREDIENT_TRANSLATIONS);
    assert.ok(keys.length >= 130, `Expected >= 130 dictionary keys, got ${keys.length}`);

    const missingRegistry: string[] = [];
    const missing12D: string[] = [];
    const missing5D: string[] = [];

    for (const key of keys) {
      const reg = resolveCulinaryItem(key);
      if (!reg || !reg.isExplicitEntry) {
        missingRegistry.push(key);
      }
      if (!matchIngredient12D(key)) {
        missing12D.push(key);
      }
      if (!matchCulinaryNode(key)) {
        missing5D.push(key);
      }
      const term = INGREDIENT_TRANSLATIONS[key]!;
      assert.ok(
        hasExplicitRegistryEntry(term.ru) || resolveCulinaryItem(term.ru) !== null,
        `RU term "${term.ru}" for "${key}" should resolve cleanly`,
      );
      assert.ok(
        hasExplicitRegistryEntry(term.de) || resolveCulinaryItem(term.de) !== null,
        `DE term "${term.de}" for "${key}" should resolve cleanly`,
      );
    }

    assert.deepStrictEqual(missingRegistry, [], "Missing explicit registry mappings");
    assert.deepStrictEqual(missing12D, [], "Missing 12D vector mappings");
    assert.deepStrictEqual(missing5D, [], "Missing 5D culinary graph mappings");
  });

  test("collision guards protect overlapping culinary terms", () => {
    // egg vs eggplant vs egg noodles
    const egg = resolveCulinaryItem("eggs");
    const eggplant = resolveCulinaryItem("eggplant");
    const eggNoodle = resolveCulinaryItem("egg noodles");
    assert.strictEqual(egg?.categoryId, "avian_egg");
    assert.strictEqual(eggplant?.categoryId, "tender_fruiting_veg");
    assert.strictEqual(eggplant?.legacy12DNodeId, "zucchini_eggplant");
    assert.strictEqual(eggNoodle?.categoryId, "boil_pasta");
    assert.strictEqual(matchIngredient12D("eggplant")?.id, "zucchini_eggplant");
    assert.strictEqual(matchIngredient12D("egg noodles")?.id, "pasta_noodles");

    // rice vs rice vinegar vs cauliflower rice vs rice noodles
    assert.strictEqual(resolveCulinaryItem("jasmine rice")?.categoryId, "absorption_grain");
    assert.strictEqual(resolveCulinaryItem("rice vinegar")?.categoryId, "bright_acid");
    assert.strictEqual(matchIngredient12D("rice vinegar")?.id, "rice_vinegar");
    assert.strictEqual(resolveCulinaryItem("cauliflower rice")?.categoryId, "riced_crucifer");
    assert.strictEqual(matchIngredient12D("cauliflower rice")?.id, "broccoli_cauliflower");
    assert.strictEqual(resolveCulinaryItem("rice noodles")?.categoryId, "quick_pasta_noodle");

    // salmon vs canned/smoked salmon
    assert.strictEqual(resolveCulinaryItem("salmon fillet")?.categoryId, "skin_on_fish");
    assert.strictEqual(resolveCulinaryItem("canned salmon")?.categoryId, "canned_seafood_rte");
    assert.strictEqual(resolveCulinaryItem("smoked salmon")?.categoryId, "canned_seafood_rte");

    // butter vs butternut squash vs peanut butter
    assert.strictEqual(resolveCulinaryItem("butter")?.categoryId, "finishing_fat_emulsifier");
    assert.strictEqual(resolveCulinaryItem("butternut squash")?.categoryId, "dense_root_veg");
    assert.strictEqual(resolveCulinaryItem("peanut butter")?.categoryId, "cold_emulsion_dip");

    // black pepper vs bell pepper
    assert.strictEqual(resolveCulinaryItem("black pepper")?.categoryId, "dry_bloom_spice");
    assert.strictEqual(resolveCulinaryItem("bell pepper")?.categoryId, "tender_fruiting_veg");
    assert.strictEqual(isCondiment("black pepper"), true);
    assert.strictEqual(isCondiment("bell pepper"), false);
    assert.strictEqual(isMealBase("bell pepper"), true);

    // tea vs steak
    assert.strictEqual(resolveCulinaryItem("tea"), null);
    assert.strictEqual(matchIngredient12D("tea"), null);
    assert.strictEqual(resolveCulinaryItem("beef sirloin")?.categoryId, "whole_red_meat");

    // black beans vs green beans
    assert.strictEqual(resolveCulinaryItem("black beans")?.categoryId, "cooked_legume");
    assert.strictEqual(resolveCulinaryItem("green beans")?.categoryId, "tender_fruiting_veg");
  });

  test("inherited physics enforce USDA temps and burn thresholds", () => {
    assert.strictEqual(getIngredientPhysics("Chicken Breast").minSafeTempC, 74);
    assert.strictEqual(getIngredientPhysics("Salmon Fillet").minSafeTempC, 63);
    assert.strictEqual(getIngredientPhysics("Garlic").burnThresholdSec, 60);
    assert.strictEqual(getIngredientPhysics("Halloumi").role, "protein");
    assert.strictEqual(getIngredientPhysics("Quinoa").role, "starch_simmer");
  });
});
