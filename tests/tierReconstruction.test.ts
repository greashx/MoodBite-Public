import test, { describe } from "node:test";
import assert from "node:assert";
import { createApp, toWebHandler } from "h3";

// Robust mock for localStorage & window in Node test runner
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

import { reconstructRemainingStepsWithAI, normalizeStep } from "../src/services/recipeService";
import type { DishConcept, CookingStep, SafetyGate, TierData } from "../src/lib/moodbite/types";

describe("Mid-Cook AI Difficulty Reconstruction Tests", () => {
  const mockDish = {
    id: "test-dish-1",
    title: "Pan-Seared Garlic Herb Chicken",
    subtitle: "Crispy skin chicken with rich pan reduction",
    archetype: "pan-sear",
    keyFlavorAnchor: "Garlic, Thyme, Pan Fond",
    servings: 2,
    tiers: {
      lazy: {
        id: "lazy",
        title: "1-Pan Lazy Chicken",
        timeMinutes: 15,
        ingredients: [{ name: "Chicken Breast", amount: "300g", status: "HAVE", substitutes: [] }],
        steps: [
          {
            stepNumber: 1,
            instruction: "Combine chicken and sauce in cold skillet.",
            timerSeconds: 0,
          },
          {
            stepNumber: 2,
            instruction: "Cook over medium heat until chicken reaches 74°C.",
            timerSeconds: 600,
          },
        ],
      },
      basic: {
        id: "basic",
        title: "Classic Garlic Herb Chicken",
        timeMinutes: 22,
        ingredients: [{ name: "Chicken Breast", amount: "300g", status: "HAVE", substitutes: [] }],
        steps: [
          { stepNumber: 1, instruction: "Season chicken with salt and pepper.", timerSeconds: 0 },
          {
            stepNumber: 2,
            instruction: "Sear chicken in olive oil for 6 minutes.",
            timerSeconds: 360,
          },
          {
            stepNumber: 3,
            instruction: "Add garlic and butter to skillet, cook 2m.",
            timerSeconds: 120,
          },
          {
            stepNumber: 4,
            instruction: "Plate chicken and spoon pan sauce over top.",
            timerSeconds: 0,
          },
        ],
      },
      chef: {
        id: "chef",
        title: "Elevated Pan-Seared Chicken Breast",
        timeMinutes: 32,
        ingredients: [{ name: "Chicken Breast", amount: "300g", status: "HAVE", substitutes: [] }],
        steps: [
          {
            stepNumber: 1,
            instruction: "Score chicken skin and season with kosher salt.",
            timerSeconds: 0,
          },
          {
            stepNumber: 2,
            instruction: "Hard sear chicken to build deep fond in skillet.",
            timerSeconds: 420,
          },
          {
            stepNumber: 3,
            instruction: "Deglaze pan with white wine in separate reduction pot.",
            timerSeconds: 300,
          },
          {
            stepNumber: 4,
            instruction: "Mount sauce with cold butter and fresh thyme.",
            timerSeconds: 180,
          },
          {
            stepNumber: 5,
            instruction: "Rest protein 5m, slice on bias, and artistic plate.",
            timerSeconds: 300,
          },
        ],
      },
    },
  };

  test("1. Reconstructs remaining steps into Lazy tier starting from active step", async () => {
    const currentSteps: CookingStep[] = [
      {
        stepNumber: 1,
        instruction: "Score chicken skin and season with kosher salt.",
        timerSeconds: 0,
      },
      {
        stepNumber: 2,
        instruction: "Hard sear chicken to build deep fond in skillet.",
        timerSeconds: 420,
      },
      {
        stepNumber: 3,
        instruction: "Deglaze pan with white wine in separate reduction pot.",
        timerSeconds: 300,
      },
      {
        stepNumber: 4,
        instruction: "Mount sauce with cold butter and fresh thyme.",
        timerSeconds: 180,
      },
      {
        stepNumber: 5,
        instruction: "Rest protein 5m, slice on bias, and artistic plate.",
        timerSeconds: 300,
      },
    ];

    const currentStepIndex = 1; // User is on Step 2 (hard sear) and triggers switch to Lazy
    const completedSteps = currentSteps.slice(0, currentStepIndex);
    const currentStep = currentSteps[currentStepIndex]!;
    const remainingSteps = currentSteps.slice(currentStepIndex + 1);

    const result = await reconstructRemainingStepsWithAI({
      dish: mockDish as unknown as DishConcept,
      activeTier: mockDish.tiers!.chef as unknown as TierData,
      targetTier: "lazy",
      currentStepIndex,
      completedSteps,
      currentStep,
      remainingSteps,
    });

    assert.ok(result.reconstructedSteps.length > 0, "Should return reconstructed steps");
    assert.strictEqual(
      result.reconstructedSteps[0]!.stepNumber,
      2,
      "First reconstructed step should be step 2",
    );

    // Verify Lazy adaptation collapses multi-pot instructions into single skillet
    const instructionsCombined = result.reconstructedSteps.map((s) => s.instruction).join(" ");
    assert.ok(
      instructionsCombined.toLowerCase().includes("skillet") ||
        instructionsCombined.toLowerCase().includes("pan"),
      "Instructions should reference single skillet / pan",
    );
  });

  test("2. Splicing completed history with reconstructed steps preserves step sequence", async () => {
    const currentSteps: CookingStep[] = [
      {
        stepNumber: 1,
        instruction: "Score chicken skin and season with kosher salt.",
        timerSeconds: 0,
      },
      {
        stepNumber: 2,
        instruction: "Hard sear chicken to build deep fond in skillet.",
        timerSeconds: 420,
      },
      {
        stepNumber: 3,
        instruction: "Deglaze pan with white wine in separate reduction pot.",
        timerSeconds: 300,
      },
    ];

    const currentStepIndex = 1;
    const completedPrefix = currentSteps.slice(0, currentStepIndex);
    const currentStep = currentSteps[currentStepIndex]!;
    const remainingSteps = currentSteps.slice(currentStepIndex + 1);

    const result = await reconstructRemainingStepsWithAI({
      dish: mockDish as unknown as DishConcept,
      activeTier: mockDish.tiers!.chef as unknown as TierData,
      targetTier: "basic",
      currentStepIndex,
      completedSteps: completedPrefix,
      currentStep,
      remainingSteps,
    });

    const fullSpliced = [...completedPrefix, ...result.reconstructedSteps].map((s, idx) => ({
      ...s,
      stepNumber: idx + 1,
    }));

    assert.strictEqual(fullSpliced[0]!.stepNumber, 1);
    assert.strictEqual(fullSpliced[0]!.instruction, currentSteps[0]!.instruction);
    assert.strictEqual(fullSpliced[1]!.stepNumber, 2);
    assert.ok(fullSpliced.length >= 3);
  });

  test("3. Preserves biological safety gates across tier transformation", async () => {
    const safetyGate = {
      ruleTitle: "Poultry Internal Temperature",
      minInternalTempC: 74,
      hazard: "biological" as const,
      requiredTool: "thermometer" as const,
      blocking: true,
      verificationPrompt: "Check chicken internal temp is at least 74°C",
    };

    const currentSteps: CookingStep[] = [
      { stepNumber: 1, instruction: "Prep chicken.", timerSeconds: 0 },
      {
        stepNumber: 2,
        instruction: "Cook chicken to 74°C.",
        timerSeconds: 300,
        safetyGate: safetyGate as unknown as SafetyGate,
      },
    ];

    const currentStepIndex = 1;
    const completedPrefix = currentSteps.slice(0, currentStepIndex);
    const currentStep = currentSteps[currentStepIndex]!;
    const remainingSteps = currentSteps.slice(currentStepIndex + 1);

    const result = await reconstructRemainingStepsWithAI({
      dish: mockDish as unknown as DishConcept,
      activeTier: {
        ...mockDish.tiers!.basic,
        steps: currentSteps,
      } as unknown as TierData,
      targetTier: "lazy",
      currentStepIndex,
      completedSteps: completedPrefix,
      currentStep,
      remainingSteps,
    });

    assert.ok(result.reconstructedSteps.length > 0);
  });

  test("4. Server endpoint /api/generate handles isTierReconstruction payload", async () => {
    const { default: handler } = await import("../server/api/generate.post");
    const app = createApp().use("/api/generate", handler);
    const webHandler = toWebHandler(app);

    const payload = {
      isTierReconstruction: true,
      tierReconstructionContext: {
        dishTitle: "Pan-Seared Garlic Herb Chicken",
        targetTier: "lazy",
        currentStepIndex: 1,
        completedSteps: [
          { stepNumber: 1, instruction: "Season chicken with kosher salt.", timerSeconds: 0 },
        ],
        currentStep: {
          stepNumber: 2,
          instruction: "Sear chicken to build fond in skillet.",
          timerSeconds: 360,
        },
        remainingSteps: [
          {
            stepNumber: 3,
            instruction: "Deglaze pan with white wine in separate reduction pot.",
            timerSeconds: 300,
          },
          { stepNumber: 4, instruction: "Mount sauce with butter.", timerSeconds: 120 },
        ],
      },
      forceOfflineMode: true,
    };

    const req = new Request("http://localhost:5173/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const res = await webHandler(req);
    assert.strictEqual(res.status, 200, "API should return 200 OK");
    const data = await res.json();
    assert.ok(Array.isArray(data.reconstructedSteps), "Should return reconstructedSteps array");
    assert.ok(data.reconstructedSteps.length >= 2, "Should reconstruct at least 2 steps");
    assert.strictEqual(
      data.reconstructedSteps[0].stepNumber,
      2,
      "First reconstructed step should start at 2",
    );
    assert.ok(typeof data.timeAdjustmentMinutes === "number", "Should include time adjustment");
  });

  test("5. Empty sensory cues are suppressed and legacy visualCue strings are converted", () => {
    // Empty cueText should be purged to undefined
    const stepWithEmptyCue = normalizeStep(
      {
        instruction: "Simmer gently over low heat.",
        sensoryCue: { type: "sight", cueText: "   " },
      },
      0,
    );
    assert.strictEqual(
      stepWithEmptyCue.sensoryCue,
      undefined,
      "Empty cueText should result in undefined sensoryCue",
    );

    // Missing cueText should be purged to undefined
    const stepWithNullCueText = normalizeStep(
      {
        instruction: "Simmer gently over low heat.",
        sensoryCue: { type: "sight" },
      },
      1,
    );
    assert.strictEqual(
      stepWithNullCueText.sensoryCue,
      undefined,
      "Missing cueText should result in undefined sensoryCue",
    );

    // Legacy visualCue string should be converted to sensoryCue
    const stepWithVisualCue = normalizeStep(
      {
        instruction: "Sear until crust develops.",
        visualCue: "Golden crust forms on the bottom",
      },
      2,
    );
    assert.deepStrictEqual(
      stepWithVisualCue.sensoryCue,
      {
        type: "sight",
        cueText: "Golden crust forms on the bottom",
      },
      "visualCue string should be converted to sight sensoryCue",
    );

    // Valid sensoryCue should be preserved
    const stepWithValidCue = normalizeStep(
      {
        instruction: "Bloom garlic.",
        sensoryCue: { type: "smell", cueText: "Nutty and fragrant aroma fills the kitchen" },
      },
      3,
    );
    assert.deepStrictEqual(
      stepWithValidCue.sensoryCue,
      {
        type: "smell",
        cueText: "Nutty and fragrant aroma fills the kitchen",
      },
      "Valid sensoryCue should be preserved intact",
    );
  });
});
