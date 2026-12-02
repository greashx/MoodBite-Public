import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { resolveCookingSteps } from "../src/components/moodbite/cookingModeHelpers";
import { transformTierGraph } from "../src/lib/moodbite/postRecoveryEngine";
import type { DishConcept, TierData, CookingStep, StepNode } from "../src/lib/moodbite/types";

test("Cooking Mode Recipe Step Resolution & Placeholder Eradication", async (t) => {
  const sampleSteps: CookingStep[] = [
    {
      stepNumber: 1,
      instruction: "Heat sesame oil in a cast iron skillet over medium-high heat until shimmering.",
      timerSeconds: 120,
    },
    {
      stepNumber: 2,
      instruction:
        "Sear seasoned chicken breast undisturbed for 4 minutes until golden crust forms.",
      timerSeconds: 240,
    },
    {
      stepNumber: 3,
      instruction: "Toss with steamed broccoli florets and drizzle savory soy reduction to finish.",
    },
  ];

  const sampleNodes: StepNode[] = [
    {
      id: "node_1",
      action: "prep",
      instruction: "Preheat oven to 400°F and prepare baking sheet with parchment.",
      inputs: [],
      stateChanges: [],
      heatLevel: "off",
      track: "prep",
    },
    {
      id: "node_2",
      action: "sear",
      instruction: "Roast seasoned vegetables for 20 minutes until caramelized edges appear.",
      inputs: [],
      stateChanges: [],
      heatLevel: "medium_high",
      track: "oven",
    },
  ];

  await t.test("1. Directly returns candidate tier when it already contains valid steps", () => {
    const tier: TierData = {
      id: "lazy",
      title: "One-Pan Skillet Chicken",
      badge: "Lazy",
      description: "Minimal dish",
      timeMinutes: 15,
      timeEstimate: "15 min",
      equipment: ["1 Skillet"],
      keyTechnique: "High sear",
      ingredients: [],
      steps: sampleSteps,
    };

    const result = resolveCookingSteps(tier, null);
    assert.strictEqual(result.tier.id, "lazy");
    assert.strictEqual(result.steps.length, 3);
    assert.strictEqual(result.steps[0]?.instruction, sampleSteps[0]?.instruction);
  });

  await t.test(
    "2. Converts stepNodes to steps when candidate tier has stepNodes but empty steps",
    () => {
      const tier: TierData = {
        id: "basic",
        title: "Roasted Sheet Pan Medley",
        badge: "Basic",
        description: "Balanced dinner",
        timeMinutes: 25,
        timeEstimate: "25 min",
        equipment: ["1 Baking Sheet"],
        keyTechnique: "Roasting",
        ingredients: [],
        steps: [],
        stepNodes: sampleNodes,
      };

      const result = resolveCookingSteps(tier, null);
      assert.strictEqual(result.tier.id, "basic");
      assert.strictEqual(result.steps.length, 2);
      assert.strictEqual(result.steps[0]?.instruction, sampleNodes[0]?.instruction);
      assert.strictEqual(result.steps[1]?.instruction, sampleNodes[1]?.instruction);
    },
  );

  await t.test(
    "3. Resolves steps from dish.tiers matching candidate tier id when candidate tier instance is empty",
    () => {
      const emptyTierInstance: TierData = {
        id: "chef",
        title: "Chef Chicken",
        badge: "Chef",
        description: "Elevated",
        timeMinutes: 45,
        timeEstimate: "45 min",
        equipment: ["2 Skillets"],
        keyTechnique: "Sous vide & sear",
        ingredients: [],
        steps: [],
      };

      const dish: DishConcept = {
        id: "dish-1",
        title: "Pan-Seared Citrus Chicken",
        shortDescription: "Crispy chicken with bright pan sauce",
        archetype: "pan-sear",
        servings: 2,
        vibeTags: ["crispy", "savory"],
        tiers: {
          lazy: {
            id: "lazy",
            title: "Lazy Chicken",
            badge: "Lazy",
            description: "",
            timeMinutes: 15,
            timeEstimate: "15 min",
            equipment: ["1 Pan"],
            keyTechnique: "",
            ingredients: [],
            steps: [],
          },
          basic: {
            id: "basic",
            title: "Basic Chicken",
            badge: "Basic",
            description: "",
            timeMinutes: 25,
            timeEstimate: "25 min",
            equipment: ["1 Pan"],
            keyTechnique: "",
            ingredients: [],
            steps: [],
          },
          chef: {
            id: "chef",
            title: "Chef Chicken Hydrated",
            badge: "Chef",
            description: "",
            timeMinutes: 45,
            timeEstimate: "45 min",
            equipment: ["2 Skillets"],
            keyTechnique: "Sous vide & sear",
            ingredients: [],
            steps: sampleSteps,
          },
        },
      };

      const result = resolveCookingSteps(emptyTierInstance, dish);
      assert.strictEqual(result.tier.id, "chef");
      assert.strictEqual(result.steps.length, 3);
      assert.strictEqual(result.steps[1]?.instruction, sampleSteps[1]?.instruction);
    },
  );

  await t.test(
    "4. Falls back to hydrated alternate tier (e.g., lazy) when selected tier is an unhydrated stub",
    () => {
      const unhydratedBasicTier: TierData = {
        id: "basic",
        title: "Stub Basic",
        badge: "Basic",
        description: "",
        timeMinutes: 20,
        timeEstimate: "20 min",
        equipment: ["1 Skillet"],
        keyTechnique: "",
        ingredients: [],
        steps: [],
      };

      const dish: DishConcept = {
        id: "dish-2",
        title: "Garlic Butter Steak Bites",
        shortDescription: "Juicy tender steak bites in browned butter garlic sauce",
        archetype: "pan-sear",
        servings: 2,
        vibeTags: ["savory"],
        tiers: {
          lazy: {
            id: "lazy",
            title: "Garlic Butter Steak Bites (Lazy)",
            badge: "Lazy",
            description: "",
            timeMinutes: 12,
            timeEstimate: "12 min",
            equipment: ["1 Skillet"],
            keyTechnique: "Quick brown",
            ingredients: [],
            steps: sampleSteps,
          },
          basic: {
            id: "basic",
            title: "Stub Basic",
            badge: "Basic",
            description: "",
            timeMinutes: 20,
            timeEstimate: "20 min",
            equipment: ["1 Skillet"],
            keyTechnique: "",
            ingredients: [],
            steps: [], // Stub with 0 steps
          },
          chef: {
            id: "chef",
            title: "Stub Chef",
            badge: "Chef",
            description: "",
            timeMinutes: 35,
            timeEstimate: "35 min",
            equipment: ["1 Skillet"],
            keyTechnique: "",
            ingredients: [],
            steps: [],
          },
        },
      };

      const result = resolveCookingSteps(unhydratedBasicTier, dish);
      assert.strictEqual(
        result.tier.id,
        "lazy",
        "Should fallback to tier with actual steps (lazy)",
      );
      assert.strictEqual(result.steps.length, 3);
      assert.strictEqual(result.steps[0]?.instruction, sampleSteps[0]?.instruction);
    },
  );

  await t.test("5. Falls back to top-level dish.steps when tiers are absent or empty", () => {
    const dishWithTopLevelSteps = {
      id: "dish-3",
      title: "Simple Scrambled Eggs",
      shortDescription: "Fluffy scrambled eggs with chives",
      archetype: "pan-sear",
      servings: 1,
      vibeTags: ["comfort"],
      steps: sampleSteps,
    } as unknown as DishConcept;

    const result = resolveCookingSteps(null, dishWithTopLevelSteps);
    assert.strictEqual(result.steps.length, 3);
    assert.strictEqual(result.steps[0]?.instruction, sampleSteps[0]?.instruction);
  });

  await t.test(
    "6. transformTierGraph preserves source steps when switching to unhydrated target tier",
    () => {
      const currentTier: TierData = {
        id: "chef",
        title: "Crispy Salmon",
        badge: "Chef",
        description: "Complex pan sear",
        timeMinutes: 30,
        timeEstimate: "30 min",
        equipment: ["Pan"],
        keyTechnique: "Basting",
        ingredients: [],
        steps: sampleSteps,
      };

      const unhydratedLazyTier: TierData = {
        id: "lazy",
        title: "Crispy Salmon (Lazy)",
        badge: "Lazy",
        description: "Quick version",
        timeMinutes: 15,
        timeEstimate: "15 min",
        equipment: ["Pan"],
        keyTechnique: "Quick sear",
        ingredients: [],
        steps: [], // Unhydrated target
      };

      const allTiers = {
        lazy: unhydratedLazyTier,
        basic: { ...unhydratedLazyTier, id: "basic" as const },
        chef: currentTier,
      };

      const transformed = transformTierGraph(currentTier, "lazy", allTiers);

      assert.ok(
        transformed.transformedTier.steps && transformed.transformedTier.steps.length > 0,
        "Transformed tier must retain steps rather than wiping out to empty array",
      );
      assert.strictEqual(
        transformed.transformedTier.steps.length,
        sampleSteps.length,
        "Should carry forward steps from source tier",
      );
    },
  );

  await t.test(
    "7. Codebase verification: 'Cook your ingredients according to the recipe' placeholder is completely eradicated",
    () => {
      const srcDir = path.resolve(process.cwd(), "src");

      function scanFiles(dir: string): string[] {
        let results: string[] = [];
        const list = fs.readdirSync(dir);
        for (const file of list) {
          const filePath = path.join(dir, file);
          const stat = fs.statSync(filePath);
          if (stat.isDirectory()) {
            results = results.concat(scanFiles(filePath));
          } else if (file.endsWith(".ts") || file.endsWith(".tsx")) {
            results.push(filePath);
          }
        }
        return results;
      }

      const files = scanFiles(srcDir);
      for (const file of files) {
        const content = fs.readFileSync(file, "utf-8");
        assert.ok(
          !content.includes("Cook your ingredients according to the recipe"),
          `File ${file} still contains forbidden dummy placeholder string!`,
        );
      }
    },
  );
});
