import test from "node:test";
import assert from "node:assert/strict";
import {
  generateDish,
  generateAlternates,
  generateConceptRoulette,
} from "../src/services/recipeService";
import { isInedibleOrBizarre } from "../src/lib/moodbite/ingredientNormalizer";

test("Empty Pantry Block: Service level enforcement", async (t) => {
  await t.test("generateDish throws error when pantry is empty", async () => {
    await assert.rejects(
      async () => {
        await generateDish({
          pantry: [],
          vibeText: "Quick comforting meal",
          vibeAttributes: {},
          cuisineFilter: "Any / Auto",
          equipment: ["Skillet"],
          servings: 2,
          strictness: "strict",
        });
      },
      {
        name: "Error",
        message: /Pantry cannot be empty/i,
      },
    );
  });

  await t.test("generateDish throws error when pantry only contains inedible items", async () => {
    await assert.rejects(
      async () => {
        await generateDish({
          pantry: [
            { name: "bleach", isInedible: true },
            { name: "motor oil", isInedible: true },
          ],
          vibeText: "Quick comforting meal",
          vibeAttributes: {},
          cuisineFilter: "Any / Auto",
          equipment: ["Skillet"],
          servings: 2,
          strictness: "strict",
        });
      },
      {
        name: "Error",
        message: /Pantry cannot be empty/i,
      },
    );
  });

  await t.test("generateAlternates throws error when pantry is empty", async () => {
    await assert.rejects(
      async () => {
        await generateAlternates(
          {
            pantry: [],
            vibeText: "Quick comforting meal",
            vibeAttributes: {},
            cuisineFilter: "Any / Auto",
            equipment: ["Skillet"],
            servings: 2,
            strictness: "strict",
          },
          "Primary Dish",
        );
      },
      {
        name: "Error",
        message: /Pantry cannot be empty/i,
      },
    );
  });

  await t.test("generateConceptRoulette throws error when pantry is empty", async () => {
    await assert.rejects(
      async () => {
        await generateConceptRoulette({
          pantry: [],
          vibeText: "Quick comforting meal",
          vibeAttributes: {},
          cuisineFilter: "Any / Auto",
          equipment: ["Skillet"],
          servings: 2,
          strictness: "strict",
        });
      },
      {
        name: "Error",
        message: /Pantry cannot be empty/i,
      },
    );
  });

  await t.test("isInedibleOrBizarre correctly flags non-food and toxic objects", () => {
    assert.equal(isInedibleOrBizarre("bleach"), true);
    assert.equal(isInedibleOrBizarre("sponge"), true);
    assert.equal(isInedibleOrBizarre("eggs"), false);
    assert.equal(isInedibleOrBizarre("chicken breast"), false);
  });
});
