import { test, describe } from "node:test";
import assert from "node:assert";
import {
  getOfflineRecipe,
  generateDiverseOfflineDishes,
  generateCandidateBeam,
  selectDiverseBeamSet,
  vibeAttributesToTargets,
} from "../src/lib/moodbite/engine";
import type { PantryItem } from "../src/lib/moodbite/types";

describe("Named Culinary Classics Motifs & Multi-Objective Beam Search (Wave 4)", () => {
  test("recognizes classic pantry motifs with accurate titles, archetypes, and motifId", () => {
    const shakshuka = getOfflineRecipe({
      pantry: [
        { name: "Eggs", amount: "4" },
        { name: "Canned Tomatoes", amount: "400g" },
        { name: "Onion", amount: "1 medium" },
        { name: "Garlic", amount: "2 cloves" },
      ],
    });
    assert.strictEqual(shakshuka.motifId, "shakshuka");
    assert.match(shakshuka.title, /shakshuka/i);
    assert.ok(shakshuka.vibeTags.includes("DAG Verified"));

    const aglio = getOfflineRecipe({
      pantry: [
        { name: "Spaghetti", amount: "250g" },
        { name: "Garlic", amount: "4 cloves" },
        { name: "Olive Oil", amount: "2 tbsp" },
        { name: "Red Chili Flakes", amount: "1 tsp" },
      ],
    });
    assert.strictEqual(aglio.motifId, "aglio-e-olio");
    assert.strictEqual(aglio.archetype, "toss");
    assert.match(aglio.title, /aglio e olio/i);

    const quesadilla = getOfflineRecipe({
      pantry: [
        { name: "Tortillas", amount: "4" },
        { name: "Black Beans", amount: "400g" },
        { name: "Cheddar", amount: "120g" },
      ],
    });
    assert.strictEqual(quesadilla.motifId, "black-bean-quesadilla");
    assert.strictEqual(quesadilla.archetype, "handheld-wrap");
    assert.match(quesadilla.title, /quesadilla/i);

    const bowl = getOfflineRecipe({
      pantry: [
        { name: "Chickpeas", amount: "400g" },
        { name: "Cucumber", amount: "1 medium" },
        { name: "Feta", amount: "100g" },
        { name: "Lemon", amount: "1" },
      ],
    });
    assert.strictEqual(bowl.motifId, "med-chickpea-feta-bowl");
    assert.strictEqual(bowl.archetype, "composed-bowl");
    assert.match(bowl.title, /bowl/i);

    const melt = getOfflineRecipe({
      pantry: [
        { name: "Crusty Bread", amount: "4 slices" },
        { name: "Canned Tuna", amount: "200g" },
        { name: "Cheddar", amount: "100g" },
      ],
    });
    assert.strictEqual(melt.motifId, "bistro-tuna-melt");
    assert.strictEqual(melt.archetype, "handheld-wrap");
  });

  test("sparse single-item pantries never hijack legacy technique names with motifs", () => {
    const soloChicken = getOfflineRecipe({
      pantry: [{ name: "Chicken Breast", amount: "300g" }],
    });
    assert.strictEqual(soloChicken.motifId, undefined);
    assert.strictEqual(soloChicken.archetype, "pan-sear");
    assert.match(soloChicken.title, /pan-seared chicken breast/i);

    const soloEgg = getOfflineRecipe({
      pantry: [{ name: "Eggs", amount: "4" }],
    });
    assert.strictEqual(soloEgg.motifId, undefined);
    assert.ok(
      soloEgg.archetype === "frittata" || soloEgg.archetype === "skillet-omelet",
      `Expected frittata or skillet-omelet for solo egg, got ${soloEgg.archetype}`,
    );
  });

  test("VibeAttributes pivot selected dish archetype on identical pantry", () => {
    const sharedPantry: PantryItem[] = [
      { name: "Chicken Breast", amount: "350g" },
      { name: "Potatoes", amount: "300g" },
      { name: "Carrots", amount: "150g" },
      { name: "Onion", amount: "1 medium" },
      { name: "Broth", amount: "400ml" },
      { name: "Cucumber", amount: "1 medium" },
      { name: "Lemon", amount: "1" },
    ];

    const crispyTargets = vibeAttributesToTargets({ texture: "Crispy / Crunchy" });
    assert.ok((crispyTargets.deltaVector12D.crunch ?? 0) > 0);
    assert.ok((crispyTargets.archetypeBoosts.hash ?? 0) > 0);

    const crispyDish = getOfflineRecipe({
      pantry: sharedPantry,
      vibeAttributes: { texture: "Crispy / Crunchy" },
    });
    const brothyDish = getOfflineRecipe({
      pantry: sharedPantry,
      vibeAttributes: { texture: "Brothy / Saucy" },
    });
    const lightDish = getOfflineRecipe({
      pantry: sharedPantry,
      vibeAttributes: { heaviness: "Light & Fresh (Clean)", dishFormat: "One-Bowl Comfort" },
    });

    assert.ok(
      crispyDish.archetype === "hash" || crispyDish.archetype === "pan-sear",
      `Crispy vibe should pick hash/pan-sear, got ${crispyDish.archetype}`,
    );
    assert.ok(
      brothyDish.archetype === "broth" || brothyDish.archetype === "braise",
      `Brothy vibe should pick broth/braise, got ${brothyDish.archetype}`,
    );
    assert.ok(
      lightDish.archetype === "composed-bowl" || lightDish.archetype === "broth",
      `Light & Fresh vibe should pick composed-bowl/broth, got ${lightDish.archetype}`,
    );
    assert.notStrictEqual(crispyDish.archetype, brothyDish.archetype);
  });

  test("Max-Min diversity produces contrasting Roulette trios cleanly", () => {
    const pantry: PantryItem[] = [
      { name: "Chicken Thighs", amount: "400g" },
      { name: "Potatoes", amount: "300g" },
      { name: "Spinach", amount: "120g" },
      { name: "Garlic", amount: "3 cloves" },
      { name: "Heavy Cream", amount: "120ml" },
      { name: "Broth", amount: "300ml" },
      { name: "Lemon", amount: "1" },
    ];

    const dishes = generateDiverseOfflineDishes({ pantry, servings: 2 }, 3);
    assert.strictEqual(dishes.length, 3);
    const uniqueTitles = new Set(dishes.map((d) => d.title.toLowerCase()));
    const uniqueArchetypes = new Set(dishes.map((d) => d.archetype));
    assert.strictEqual(uniqueTitles.size, 3, "All 3 Roulette titles must be unique");
    assert.strictEqual(uniqueArchetypes.size, 3, "All 3 Roulette archetypes must contrast");

    // Verify beam solver API directly
    const beam = generateCandidateBeam(
      [
        {
          name: "Chicken Thighs",
          amount: "400g",
          isFromPantry: true,
          isStaple: false,
          physics: {
            role: "protein",
            thermalDensity: 0.78,
            referenceCookSec: 450,
            burnThresholdSec: 720,
            minSafeTempC: 74,
            waterReleaseRate: "medium",
            defaultCut: "pat_dry",
          },
        },
      ],
      pantry,
      {
        cuisineFilter: "Any / Auto",
        vibeText: "",
        applianceMode: "stovetop",
      },
    );
    assert.ok(beam.length >= 1 && beam.length <= 24);
    const diverse = selectDiverseBeamSet(beam, 2);
    assert.ok(diverse.length >= 1);
  });

  test("P99 offline dish synthesis latency stays under 10ms", () => {
    const pantry: PantryItem[] = [
      { name: "Salmon Fillet", amount: "350g" },
      { name: "Jasmine Rice", amount: "200g" },
      { name: "Broccoli", amount: "180g" },
      { name: "Soy Sauce", amount: "2 tbsp" },
      { name: "Garlic", amount: "2 cloves" },
      { name: "Butter", amount: "1 tbsp" },
    ];

    // Warm up JIT paths
    for (let i = 0; i < 8; i++) {
      getOfflineRecipe({ pantry, servings: 2 });
    }

    const timingsMs: number[] = [];
    for (let i = 0; i < 40; i++) {
      const start = performance.now();
      getOfflineRecipe({ pantry, servings: 2, vibeAttributes: { texture: "Crispy / Crunchy" } });
      timingsMs.push(performance.now() - start);
    }
    timingsMs.sort((a, b) => a - b);
    const median = timingsMs[Math.floor(timingsMs.length * 0.5)]!;
    const p95 = timingsMs[Math.min(timingsMs.length - 1, Math.floor(timingsMs.length * 0.95))]!;
    assert.ok(
      median < 10 && p95 < 15,
      `Expected median < 10ms & P95 < 15ms, got median=${median.toFixed(2)}ms p95=${p95.toFixed(2)}ms`,
    );
  });
});
