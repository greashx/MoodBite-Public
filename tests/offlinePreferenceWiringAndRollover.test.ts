import { describe, test, beforeEach, afterEach } from "node:test";
import assert from "node:assert";
import type { PantryItem } from "@/lib/moodbite/types";
import { DEFAULT_PREFERENCES, clearPreferences, setPreferences } from "@/services/storageService";
import {
  generateDish,
  generateConceptRoulette,
  generateAlternates,
} from "@/services/recipeService";
import { getFallbackThreeNightPlan } from "@/services/fridgePlanService";
import { buildThreeNightPlanFallback } from "../server/handlers/offlineFallbackHandler";
import { ConceptItemSchema } from "@/lib/moodbite/validationSchemas";

describe("Wave 1: Offline Preference Wiring, Schema Sync & Unified 3-Night Rollover Planner", () => {
  beforeEach(() => {
    clearPreferences();
    setPreferences({ ...DEFAULT_PREFERENCES, forceOfflineMode: true });
  });

  afterEach(() => {
    clearPreferences();
  });

  test("1. ConceptItemSchema accepts all 10 DishArchetype values including frittata, skillet-omelet, composed-bowl, handheld-wrap, baked-gratin", () => {
    const archetypes = [
      "hash",
      "braise",
      "pan-sear",
      "toss",
      "broth",
      "frittata",
      "skillet-omelet",
      "composed-bowl",
      "handheld-wrap",
      "baked-gratin",
    ] as const;

    for (const arch of archetypes) {
      const parsed = ConceptItemSchema.safeParse({
        title: `Test ${arch} Dish`,
        archetype: arch,
      });
      assert.strictEqual(parsed.success, true, `Schema must accept ${arch}`);
      if (parsed.success) {
        assert.strictEqual(parsed.data.archetype, arch);
      }
    }
  });

  test("2. generateDish, generateConceptRoulette, and generateAlternates honor user taste memory & dislikedIngredients offline", async () => {
    setPreferences({
      ...DEFAULT_PREFERENCES,
      forceOfflineMode: true,
      pantryMemoryEnabled: true,
      dislikedIngredients: ["Broccoli"],
      cuisineAffinity: { Indian: 6 },
      archetypeAffinity: { braise: 5 },
      alwaysAssumeStaples: ["Salt"],
    });

    const pantry: PantryItem[] = [
      { name: "Chicken Breast", amount: "300g" },
      { name: "Rice", amount: "200g" },
      { name: "Broccoli", amount: "150g" },
      { name: "Spinach", amount: "100g" },
    ];

    const dish = await generateDish({
      pantry,
      vibeText: "",
      vibeAttributes: {},
      equipment: ["1 Pan"],
      servings: 2,
      strictness: "staples",
    });

    assert.ok(
      (dish.cuisineTag || "").toLowerCase().includes("indian"),
      `Expected Indian cuisine affinity boost in offline generateDish, got: ${dish.cuisineTag}`,
    );
    const basicIngs = dish.tiers.basic.ingredients.map((i) => i.name.toLowerCase());
    assert.strictEqual(
      basicIngs.some((n) => n.includes("broccoli")),
      false,
      "Disliked ingredient Broccoli must be excluded offline",
    );
    assert.strictEqual(
      basicIngs.some((n) => n.includes("olive oil")),
      false,
      "Omitted olive oil from alwaysAssumeStaples must not be injected",
    );

    const roulette = await generateConceptRoulette({
      pantry,
      vibeText: "",
      vibeAttributes: {},
      equipment: ["1 Pan"],
      servings: 2,
      strictness: "staples",
    });
    assert.strictEqual(roulette.length, 3);
    for (const c of roulette) {
      const names = c.tiers.basic.ingredients.map((i) => i.name.toLowerCase());
      assert.strictEqual(
        names.some((n) => n.includes("broccoli")),
        false,
      );
    }

    const alternates = await generateAlternates(
      {
        pantry,
        vibeText: "",
        vibeAttributes: {},
        equipment: ["1 Pan"],
        servings: 2,
        strictness: "staples",
      },
      dish.title,
    );
    assert.strictEqual(alternates.length, 2);
    for (const alt of alternates) {
      const names = alt.tiers.basic.ingredients.map((i) => i.name.toLowerCase());
      assert.strictEqual(
        names.some((n) => n.includes("broccoli")),
        false,
      );
    }
  });

  test("3. Unified client & server 3-night offline planner honor urgency routing and support optional rollover morph chaining", () => {
    const pantry: PantryItem[] = [
      { name: "Chicken Breast", amount: "800g" },
      { name: "Spinach", amount: "200g" },
      { name: "Rice", amount: "400g" },
      { name: "Garlic", amount: "4 cloves" },
    ];

    const clientPlanNoMorph = getFallbackThreeNightPlan(
      pantry,
      "Zero-Waste",
      2,
      ["Stovetop"],
      "basic",
      false,
    );
    assert.strictEqual(clientPlanNoMorph.nights.length, 3);
    assert.ok(!clientPlanNoMorph.rolloverMorphEnabled);

    const clientMorphPlan = getFallbackThreeNightPlan(
      pantry,
      "Zero-Waste",
      2,
      ["Stovetop"],
      "basic",
      true,
    );
    assert.strictEqual(clientMorphPlan.rolloverMorphEnabled, true);
    assert.ok(clientMorphPlan.nights[0]?.producesRollover);
    assert.ok(
      clientMorphPlan.nights[0]?.dish.tiers.basic.steps.some((s) => s.isRolloverReserve === true),
      "Night 1 must inject pre-sauce rollover reserve step when enableRolloverMorph is true",
    );
    assert.ok(clientMorphPlan.nights[1]?.consumesRollover);
    assert.ok(
      clientMorphPlan.nights[1]?.dish.tiers.basic.steps.some(
        (s) => s.safetyGate?.hazard === "reheating" && s.safetyGate?.targetCelsius === 74,
      ),
      "Night 2 rollover morph must enforce 74C reheating safety gate",
    );

    const serverMorphPlan = buildThreeNightPlanFallback(
      pantry,
      2,
      ["Stovetop"],
      "staples",
      "Any / Auto",
      "basic",
      "en",
      "Zero-Waste",
      [],
      [],
      undefined,
      undefined,
      true,
    );
    assert.strictEqual(serverMorphPlan.rolloverMorphEnabled, true);
    assert.strictEqual(serverMorphPlan.nights.length, 3);
    assert.ok(serverMorphPlan.nights[0]?.producesRollover);
    assert.ok(serverMorphPlan.nights[1]?.consumesRollover);
  });
});
