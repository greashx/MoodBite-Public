import test, { describe } from "node:test";
import assert from "node:assert";
import { createApp, toWebHandler } from "h3";

// Storage mock for node test runner environment
const store = new Map<string, string>();
const mockStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => store.set(key, String(value)),
  removeItem: (key: string) => store.delete(key),
  clear: () => store.clear(),
  key: (index: number) => Array.from(store.keys())[index] ?? null,
  get length() {
    return store.size;
  },
};
Object.defineProperty(globalThis, "localStorage", {
  value: mockStorage,
  configurable: true,
  writable: true,
});
(globalThis as any).window = globalThis;

import {
  calculatePantryFlavorVector,
  calculateFlavorDeficits,
  verifyStructuralBinding,
  generateCulinaryBlueprint,
  CULINARY_GRAPH,
  PAIRING_ADJACENCY_MATRIX,
  getPairingAffinity,
  calculatePantryPairingCoherence,
  findCulinaryBridge,
  matchCulinaryNode,
} from "../src/lib/moodbite/culinaryGraph";

import {
  synthesizeStepSensoryAnchors,
  synthesizeRescueHooks,
  stepsToStepNodes,
  stepNodesToSteps,
} from "../src/lib/moodbite/postRecoveryEngine";

import { auditAndReconcileDish } from "../src/lib/moodbite/pantryPreflightEngine";
import type {
  CookingStep,
  StepNode,
  DishConcept,
  PantryItem,
  TierData,
} from "../src/lib/moodbite/types";

function createMockTier(
  id: "lazy" | "basic" | "chef",
  title: string,
  steps: CookingStep[],
): TierData {
  return {
    id,
    title,
    badge: id === "lazy" ? "1-Pan" : id === "basic" ? "2-Pan" : "Chef",
    description: "Balanced weeknight cooking.",
    timeMinutes: 20,
    timeEstimate: "20 min",
    equipment: ["1 Pan"],
    keyTechnique: "Pan sear and toss",
    ingredients: [
      { name: "Pork Chop", amount: "250g", status: "HAVE", substitutes: [] },
      { name: "Olive Oil", amount: "1 tbsp", status: "HAVE", substitutes: [] },
      { name: "Dijon Mustard", amount: "1 tsp", status: "HAVE", substitutes: [] },
    ],
    steps,
  };
}

describe("Engine 2.0 Revamp: Graph Flavor Vectors & Binding Pre-Gating", () => {
  test("1. CULINARY_GRAPH ontology contains expected flavor vectors and binding agents", () => {
    assert.ok(CULINARY_GRAPH["olive_oil"], "Olive oil exists in flavor graph");
    assert.strictEqual(CULINARY_GRAPH["olive_oil"]!.flavorVector.fat, 1.0);
    assert.ok(CULINARY_GRAPH["egg"]!.roles.includes("binder"), "Egg is registered as binder");
    assert.ok(
      CULINARY_GRAPH["butter"]!.roles.includes("emulsifier"),
      "Butter is registered as emulsifier",
    );
  });

  test("2. calculatePantryFlavorVector evaluates 5-axis profile correctly", () => {
    const pantry: PantryItem[] = [
      { name: "Olive Oil", amount: "2 tbsp" },
      { name: "Lemon Juice", amount: "1 tbsp" },
      { name: "Parmesan Cheese", amount: "50g" },
      { name: "Chili Flakes", amount: "1 tsp" },
      { name: "Panko Breadcrumbs", amount: "30g" },
    ];
    const vector = calculatePantryFlavorVector(pantry);
    assert.ok(vector.fat > 0.4, "Fat score should be prominent from olive oil & parmesan");
    assert.ok(vector.acid > 0.4, "Acid score should be prominent from lemon juice");
    assert.ok(vector.salt > 0.4, "Salt score should be prominent from parmesan");
    assert.ok(vector.heat > 0.4, "Heat score should be prominent from chili flakes");
    assert.ok(vector.crunch > 0.4, "Crunch score should be prominent from panko");
  });

  test("3. calculateFlavorDeficits identifies lacking dimensions and recommends high-ROI accents", () => {
    // Only fat and protein, completely missing acid and crunch
    const flatPantry: PantryItem[] = [
      { name: "Chicken Breast", amount: "300g" },
      { name: "Butter", amount: "2 tbsp" },
      { name: "Salt", amount: "1 tsp" },
    ];
    const vector = calculatePantryFlavorVector(flatPantry);
    const deficits = calculateFlavorDeficits(vector);

    assert.ok(deficits.acid > 0.3, "Deficits should detect missing acid axis");
    assert.ok(deficits.crunch > 0.3, "Deficits should detect missing crunch axis");

    const blueprint = generateCulinaryBlueprint(flatPantry, "inspire");
    assert.ok(
      blueprint.recommendedAccents.length > 0,
      "Blueprint should suggest finishing accents to balance dish",
    );
    const acidAccent = blueprint.recommendedAccents.find((a) => a.role === "acid");
    assert.ok(acidAccent, "Should recommend an acid accent like lemon or vinegar");
  });

  test("4. verifyStructuralBinding detects un-emulsified pan sauces and recommends binder", () => {
    const pantry: PantryItem[] = [
      { name: "Chicken Breast", amount: "300g" },
      { name: "Water", amount: "100ml" },
    ];

    const report = verifyStructuralBinding(pantry, "toss");
    assert.strictEqual(
      report.passes,
      false,
      "Pan sauce without fat or binder should fail structural binding",
    );
    assert.strictEqual(report.hasEmulsifier, false);
    assert.ok(report.requiredMechanism, "Should provide an emulsifier mechanism");

    // Add butter to pantry to fix emulsion
    const fixedPantry: PantryItem[] = [...pantry, { name: "Butter", amount: "2 tbsp" }];
    const fixedReport = verifyStructuralBinding(fixedPantry, "toss");
    assert.strictEqual(fixedReport.passes, true, "Adding butter resolves emulsion requirement");
  });

  test("5. generateCulinaryBlueprint produces rigorous physical cooking rules", () => {
    const pantry: PantryItem[] = [
      { name: "Pork Chop", amount: "250g" },
      { name: "Garlic", amount: "2 cloves" },
      { name: "Olive Oil", amount: "1 tbsp" },
    ];
    const blueprint = generateCulinaryBlueprint(pantry, "inspire", "Any / Auto");

    assert.ok(
      blueprint.requiredAcidSlot && blueprint.requiredAcidSlot.length > 0,
      "Acid slot requirement specified",
    );
    assert.ok(
      blueprint.emulsifierMechanism && blueprint.emulsifierMechanism.length > 0,
      "Emulsifier mechanism specified",
    );
    assert.ok(
      blueprint.textureContrastRule && blueprint.textureContrastRule.length > 0,
      "Texture contrast rule specified",
    );
    assert.ok(
      blueprint.flavorDeficitTriage && blueprint.flavorDeficitTriage.length > 0,
      "Flavor deficit triage specified",
    );
    assert.ok(blueprint.recommendedAccents.length > 0, "Recommended accents populated");
  });

  test("6. auditAndReconcileDish populates flavorVector and bindingReport on DishConcept", () => {
    const steps: CookingStep[] = [
      { stepNumber: 1, instruction: "Sear pork in oil.", timerSeconds: 300 },
      {
        stepNumber: 2,
        instruction: "Whisk Dijon mustard into pan juices for emulsion.",
        timerSeconds: 120,
      },
    ];

    const dish: DishConcept = {
      id: "dish-reconcile",
      title: "Skillet Pork with Pan Fond",
      vibeTags: ["Savory", "Seared"],
      archetype: "pan-sear",
      servings: 2,
      tiers: {
        lazy: createMockTier("lazy", "Quick Pork", steps),
        basic: createMockTier("basic", "Skillet Pork", steps),
        chef: createMockTier("chef", "Elevated Pork", steps),
      },
    };
    const pantry: PantryItem[] = [
      { name: "Pork Chop", amount: "250g" },
      { name: "Olive Oil", amount: "1 tbsp" },
      { name: "Dijon Mustard", amount: "1 tsp" },
    ];

    const result = auditAndReconcileDish(dish, pantry, "strict", ["1 Pan"], []);
    assert.ok(result.dish.flavorVector, "DishConcept must include flavorVector");
    assert.ok(result.dish.bindingReport, "DishConcept must include bindingReport");
    assert.strictEqual(result.dish.bindingReport.passes, true);
  });

  test("7. matchCulinaryNode respects word boundaries and avoids false substring collisions", () => {
    // "ice" should NOT falsely match "rice"
    assert.strictEqual(matchCulinaryNode("ice"), null, "'ice' should not match 'rice'");
    // "pea" should NOT falsely match "peanuts" (nuts_seeds)
    assert.strictEqual(matchCulinaryNode("pea"), null, "'pea' should not match 'peanuts'");
    // "jasmine rice" should match "rice"
    const riceNode = matchCulinaryNode("jasmine rice");
    assert.ok(riceNode, "jasmine rice must match");
    assert.strictEqual(riceNode!.id, "rice");
    // "extra virgin olive oil" should match "olive_oil"
    const oilNode = matchCulinaryNode("extra virgin olive oil");
    assert.ok(oilNode, "extra virgin olive oil must match");
    assert.strictEqual(oilNode!.id, "olive_oil");
  });

  test("8. defensively handles empty, null, undefined, and uncataloged exotic ingredients", () => {
    // Null and undefined safety
    const nullVector = calculatePantryFlavorVector(null);
    assert.strictEqual(nullVector.fat, 0.3);
    assert.strictEqual(nullVector.acid, 0.0);
    assert.strictEqual(calculatePantryPairingCoherence(undefined), 1.0);

    const nullBinding = verifyStructuralBinding(null, "pan-sear");
    assert.strictEqual(nullBinding.passes, true);

    const nullBlueprint = generateCulinaryBlueprint(null, "strict");
    assert.ok(
      nullBlueprint.flavorDeficitTriage,
      "Blueprint must synthesize triage even for null pantry",
    );

    // Uncataloged exotic items
    const exoticPantry: PantryItem[] = [
      { name: "Dragonfruit", amount: "1" },
      { name: "Yuzu Kosho", amount: "1 tsp" },
    ];
    const exoticBlueprint = generateCulinaryBlueprint(exoticPantry, "inspire");
    assert.ok(
      exoticBlueprint.flavorDeficitTriage,
      "Exotic pantry must synthesize valid triage rule",
    );
    assert.ok(exoticBlueprint.pairingCoherence <= 1.0, "Pairing coherence is bounded");
  });
});

describe("Engine 2.0 Revamp: Concurrent Multi-Track Execution Graph & Sensory Anchors", () => {
  test("1. synthesizeStepSensoryAnchors generates acoustic, visual, and tactile benchmarks", () => {
    const step: CookingStep = {
      stepNumber: 1,
      instruction: "Sear chicken in hot skillet over medium-high heat until golden brown.",
      timerSeconds: 300,
    };
    const anchors = synthesizeStepSensoryAnchors(step);
    assert.strictEqual(
      anchors.length,
      3,
      "Must generate 3 sensory anchors (visual, acoustic, tactile)",
    );
    const types = anchors.map((a) => a.type);
    assert.ok(types.includes("visual"), "Must have visual anchor");
    assert.ok(types.includes("acoustic"), "Must have acoustic anchor");
    assert.ok(types.includes("tactile"), "Must have tactile anchor");
    anchors.forEach((a) => {
      assert.ok(a.anchorText.length > 0, "Anchor text must not be empty");
      assert.ok((a.targetBenchmark || "").length > 0, "Benchmark must not be empty");
    });
  });

  test("2. synthesizeRescueHooks generates proactive kitchen rescue hooks", () => {
    const step: CookingStep = {
      stepNumber: 1,
      instruction: "Reduce pan sauce rapidly over high heat with butter.",
    };
    const hooks = synthesizeRescueHooks(step);
    assert.ok(hooks.length >= 1, "Must generate at least 1 rescue hook");
    hooks.forEach((h) => {
      assert.ok(h.trigger.length > 0, "Rescue hook trigger must not be empty");
      assert.ok(h.action.length > 0, "Rescue hook action must not be empty");
    });
  });

  test("3. stepsToStepNodes assigns concurrent tracks, sensory anchors, and rescue hooks", () => {
    const steps: CookingStep[] = [
      { stepNumber: 1, instruction: "Finely dice shallots and mince garlic.", timerSeconds: 120 },
      {
        stepNumber: 2,
        instruction: "Sear steak in cast iron skillet over high heat.",
        timerSeconds: 360,
      },
      {
        stepNumber: 3,
        instruction: "Boil potatoes in salted water in saucepan.",
        timerSeconds: 600,
      },
      {
        stepNumber: 4,
        instruction: "Rest steak on warm board and assemble plates.",
        timerSeconds: 180,
      },
    ];

    const stepNodes = stepsToStepNodes(steps);
    assert.strictEqual(stepNodes.length, 4);

    // Node 1: Prep track
    assert.strictEqual(stepNodes[0]!.track, "prep");
    // Node 2: Burner 1 (sear)
    assert.strictEqual(stepNodes[1]!.track, "burner_1");
    // Node 3: Burner 2 (boil saucepan)
    assert.strictEqual(stepNodes[2]!.track, "burner_2");
    // Node 4: Assembly track
    assert.strictEqual(stepNodes[3]!.track, "assembly");

    // Concurrency detection
    assert.ok(
      stepNodes[1]!.parallelWith?.includes("3"),
      "Burner 1 should run parallel with Burner 2",
    );

    // Round-trip conversion back to CookingStep
    const recoveredSteps = stepNodesToSteps(stepNodes);
    assert.strictEqual(recoveredSteps.length, 4);
    assert.strictEqual(recoveredSteps[0]!.track, "prep");
    assert.strictEqual(recoveredSteps[1]!.track, "burner_1");
    assert.ok(recoveredSteps[1]!.sensoryAnchors && recoveredSteps[1]!.sensoryAnchors.length >= 2);
    assert.ok(recoveredSteps[1]!.rescueHooks && recoveredSteps[1]!.rescueHooks.length >= 1);
  });
});
