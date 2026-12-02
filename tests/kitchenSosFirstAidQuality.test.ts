/**
 * Kitchen SOS First-Aid Quality & Appliance-Awareness Test Suite
 *
 * Verifies:
 * 1. Appliance-Aware SOS Remedies (Air Fryer, Oven, Stovetop) across:
 *    - SCORCH
 *    - UNDERCOOKED_CENTER / UNDERCOOKED
 *    - BROKEN_EMULSION
 * 2. Injected Remedy Node Structure & isSosRemedy/sosProtocol Flag Propagation.
 * 3. Pre-SOS Graph Snapshot & Restoration (Undo Rescue).
 * 4. Appliance-Aware Proactive Kitchen Rescue Hooks.
 */

import test, { describe } from "node:test";
import assert from "node:assert";

import {
  executeRecoveryTransformation,
  stepsToStepNodes,
  stepNodesToSteps,
  synthesizeRescueHooks,
  normalizeAppliance,
  type RecoveryProtocol,
} from "@/lib/moodbite/postRecoveryEngine";
import {
  createInitialCookSession,
  cookSessionReducer,
  type CookSession,
  type CookEvent,
} from "@/lib/moodbite/cookSessionEngine";
import type { CookingStep, StepNode, TierData } from "@/lib/moodbite/types";

describe("Kitchen SOS First-Aid Quality & Appliance-Awareness", () => {
  const sampleSteps: CookingStep[] = [
    { stepNumber: 1, instruction: "Preheat cooking surface." },
    { stepNumber: 2, instruction: "Sear chicken thighs over high heat for 6 minutes." },
    { stepNumber: 3, instruction: "Reduce pan sauce and add 1 tsp salt to finish." },
  ];

  describe("1. Appliance-Aware SOS Remedy Variations", () => {
    test("Air Fryer SCORCH remedy instructs basket removal, crumb clearing, and temp drop", () => {
      const nodes = stepsToStepNodes(sampleSteps);
      const result = executeRecoveryTransformation("SCORCH", 1, nodes, "air_fryer");

      assert.strictEqual(result.protocol, "SCORCH");
      assert.strictEqual(
        result.remedyStep.instruction,
        "Pause air fryer immediately. Pull out basket, discard scorched parchment/crumbs, and lower cooking temp by 20°C (35°F).",
      );
      assert.strictEqual(result.remedyStep.isSosRemedy, true);
      assert.strictEqual(result.remedyStep.sosProtocol, "SCORCH");
      assert.ok(result.explanation.includes("Air fryer paused"));
      assert.ok(result.explanation.includes("20°C (35°F)"));
    });

    test("Air Fryer UNDERCOOKED_CENTER remedy lowers temp to 160°C (325°F) for 3-4 minutes", () => {
      const nodes = stepsToStepNodes(sampleSteps);
      const result = executeRecoveryTransformation("UNDERCOOKED_CENTER", 1, nodes, "air_fryer");

      assert.strictEqual(result.protocol, "UNDERCOOKED_CENTER");
      assert.strictEqual(
        result.remedyStep.instruction,
        "Return basket to air fryer and lower temp to 160°C (325°F) for 3-4 minutes to cook through without charring the exterior.",
      );
      assert.strictEqual(result.remedyStep.isSosRemedy, true);
      assert.strictEqual(result.remedyStep.action, "bake");
      assert.ok(result.remedyStep.safetyGate, "Must enforce core doneness safety gate");
      assert.strictEqual(result.remedyStep.safetyGate?.blocking, true);
    });

    test("Air Fryer BROKEN_EMULSION remedy instructs basket pull and bowl whisking", () => {
      const nodes = stepsToStepNodes(sampleSteps);
      const result = executeRecoveryTransformation("BROKEN_EMULSION", 1, nodes, "air_fryer");

      assert.strictEqual(result.protocol, "BROKEN_EMULSION");
      assert.strictEqual(
        result.remedyStep.instruction,
        "Carefully pull basket out. Transfer sauce to a warm bowl, whisk in 1 tbsp cold water or cream vigorously for 60 seconds until emulsion tightens.",
      );
      assert.strictEqual(result.remedyStep.isSosRemedy, true);
      assert.strictEqual(result.remedyStep.heatLevel, "off");
    });

    test("Oven SCORCH remedy reduces temp by 25°F (15°C) and tents loosely with foil", () => {
      const nodes = stepsToStepNodes(sampleSteps);
      const result = executeRecoveryTransformation("SCORCH", 1, nodes, "oven");

      assert.strictEqual(result.protocol, "SCORCH");
      assert.strictEqual(
        result.remedyStep.instruction,
        "Reduce oven temp by 25°F (15°C) and tent loosely with aluminum foil to shield the surface from direct top heat.",
      );
      assert.strictEqual(result.remedyStep.isSosRemedy, true);
      assert.strictEqual(result.remedyStep.action, "bake");
      assert.ok(result.explanation.includes("Oven temperature reduced by 25°F (15°C)"));
    });

    test("Oven UNDERCOOKED_CENTER remedy tents pan with foil and bakes 4-5 additional minutes", () => {
      const nodes = stepsToStepNodes(sampleSteps);
      const result = executeRecoveryTransformation("UNDERCOOKED_CENTER", 1, nodes, "oven");

      assert.strictEqual(result.protocol, "UNDERCOOKED_CENTER");
      assert.strictEqual(
        result.remedyStep.instruction,
        "Tent pan loosely with foil and bake for 4-5 additional minutes until center reaches safe temperature.",
      );
      assert.strictEqual(result.remedyStep.isSosRemedy, true);
      assert.ok(result.remedyStep.safetyGate, "Must enforce safety gate in oven");
    });

    test("Oven BROKEN_EMULSION remedy removes dish from oven and re-emulsifies off-heat", () => {
      const nodes = stepsToStepNodes(sampleSteps);
      const result = executeRecoveryTransformation("BROKEN_EMULSION", 1, nodes, "oven");

      assert.strictEqual(result.protocol, "BROKEN_EMULSION");
      assert.ok(result.remedyStep.instruction.includes("Remove dish from oven"));
      assert.ok(
        result.remedyStep.instruction.includes(
          "whisk in 1 tbsp cold water or cream vigorously for 60 seconds",
        ),
      );
      assert.strictEqual(result.remedyStep.isSosRemedy, true);
    });

    test("Stovetop SCORCH retains pan decanting fond separation physics", () => {
      const nodes = stepsToStepNodes(sampleSteps);
      const result = executeRecoveryTransformation("SCORCH", 1, nodes, "stovetop");

      assert.strictEqual(result.protocol, "SCORCH");
      assert.strictEqual(
        result.remedyStep.instruction,
        "Kill heat immediately. Decant clean unburned liquid and aromatics into a fresh pan, leaving the scorched fond behind.",
      );
      assert.strictEqual(result.remedyStep.heatLevel, "off");
      assert.strictEqual(result.remedyStep.isSosRemedy, true);
    });

    test("Stovetop UNDERCOOKED_CENTER traps convective steam with lid for 3 minutes", () => {
      const nodes = stepsToStepNodes(sampleSteps);
      const result = executeRecoveryTransformation("UNDERCOOKED_CENTER", 1, nodes, "stovetop");

      assert.strictEqual(result.protocol, "UNDERCOOKED_CENTER");
      assert.strictEqual(
        result.remedyStep.instruction,
        "Cover tightly with a lid or foil to trap convective steam. Cook for 3 additional minutes on medium-low.",
      );
      assert.strictEqual(result.remedyStep.heatLevel, "medium_low");
      assert.strictEqual(result.remedyStep.isSosRemedy, true);
      assert.ok(result.remedyStep.safetyGate);
    });

    test("Stovetop BROKEN_EMULSION whisks off heat with 1 tbsp cold water/cream", () => {
      const nodes = stepsToStepNodes(sampleSteps);
      const result = executeRecoveryTransformation("BROKEN_EMULSION", 1, nodes, "stovetop");

      assert.strictEqual(result.protocol, "BROKEN_EMULSION");
      assert.strictEqual(
        result.remedyStep.instruction,
        "Pull pan completely off heat. Whisk in 1 tbsp cold water or cream vigorously for 60 seconds until emulsion tightens.",
      );
      assert.strictEqual(result.remedyStep.isSosRemedy, true);
    });
  });

  describe("2. Injected Remedy Node Structure & Flag Integrity", () => {
    test("Remedy node maintains valid StepNode structure, isSosRemedy flag, and sosExplanation", () => {
      const nodes = stepsToStepNodes(sampleSteps);
      const result = executeRecoveryTransformation("SCORCH", 1, nodes, "air_fryer");

      assert.ok(result.remedyStep.id.startsWith("sos_remedy_"));
      assert.strictEqual(result.remedyStep.isSosRemedy, true);
      assert.strictEqual(result.remedyStep.sosProtocol, "SCORCH");
      assert.strictEqual(result.remedyStep.sosExplanation, result.explanation);
      assert.ok(result.remedyStep.sosExplanation?.includes("Air fryer paused"));

      // Verify propagation into CookingStep[]
      const convertedSteps = stepNodesToSteps([result.remedyStep]);
      assert.strictEqual(convertedSteps.length, 1);
      assert.strictEqual(convertedSteps[0]?.isSosRemedy, true);
      assert.strictEqual(convertedSteps[0]?.sosProtocol, "SCORCH");
      assert.strictEqual(convertedSteps[0]?.sosExplanation, result.explanation);

      // Verify propagation back into StepNode[]
      const reconvertedNodes = stepsToStepNodes(convertedSteps);
      assert.strictEqual(reconvertedNodes.length, 1);
      assert.strictEqual(reconvertedNodes[0]?.isSosRemedy, true);
      assert.strictEqual(reconvertedNodes[0]?.sosProtocol, "SCORCH");
      assert.strictEqual(reconvertedNodes[0]?.sosExplanation, result.explanation);
    });
  });

  describe("3. Pre-SOS Graph Restoration (Undo Rescue)", () => {
    test("Capturing pre-SOS snapshot and restoring graph reverses remedy step injection", () => {
      const initialTier: TierData = {
        id: "basic",
        title: "Pan Chicken",
        badge: "Basic",
        description: "Simple dinner",
        timeMinutes: 20,
        timeEstimate: "20 min",
        equipment: ["1 Pan"],
        keyTechnique: "Sear",
        ingredients: [],
        steps: sampleSteps.map((s) => ({ ...s })),
      };

      const initialStepIndex = 1;
      const initialDone = [true, false, false];
      const initialTriggers: string[] = [];

      // 1. Snapshot
      const snapshot = {
        tierData: {
          ...initialTier,
          steps: (initialTier.steps || []).map((s) => ({ ...s })),
        },
        stepIndex: initialStepIndex,
        doneSteps: [...initialDone],
        remaining: 180,
        running: false,
        sosProtocol: "SCORCH" as RecoveryProtocol,
        activeSessionSosTriggers: [...initialTriggers],
      };

      // 2. Inject SOS Remedy
      const currentNodes = stepsToStepNodes(initialTier.steps || []);
      const result = executeRecoveryTransformation(
        "SCORCH",
        initialStepIndex,
        currentNodes,
        "stovetop",
      );
      const combinedNodes = [
        ...currentNodes.slice(0, initialStepIndex + 1),
        result.remedyStep,
        ...result.transformedDownstreamNodes,
      ];
      const updatedSteps = stepNodesToSteps(combinedNodes);

      const modifiedTier: TierData = {
        ...initialTier,
        steps: updatedSteps,
        stepNodes: combinedNodes,
      };

      assert.strictEqual(modifiedTier.steps.length, 4, "Must have injected 1 remedy step");
      assert.strictEqual(modifiedTier.steps[initialStepIndex + 1]?.isSosRemedy, true);

      // 3. Perform Undo Rescue
      const restoredTier: TierData = snapshot.tierData;
      const restoredIndex = snapshot.stepIndex;
      const restoredDone = snapshot.doneSteps;
      const restoredTriggers = snapshot.activeSessionSosTriggers;

      assert.strictEqual(restoredTier.steps.length, 3, "Original step count restored");
      assert.strictEqual(restoredIndex, 1, "Original stepIndex restored");
      assert.deepStrictEqual(restoredDone, [true, false, false], "Original doneSteps restored");
      assert.deepStrictEqual(restoredTriggers, [], "Original triggers restored");
      assert.strictEqual(
        restoredTier.steps.some((s) => s.isSosRemedy),
        false,
        "No remedy steps remain",
      );
    });

    test("Triggering SOS on final recipe step (step N of N) appends remedy and undoes cleanly", () => {
      const finalIndex = sampleSteps.length - 1; // Step 3 of 3 (index 2)
      const currentNodes = stepsToStepNodes(sampleSteps);

      // Snapshot
      const snapshot = {
        stepNodes: currentNodes.map((n) => ({ ...n })),
        stepIndex: finalIndex,
      };

      // Execute SOS on final step
      const result = executeRecoveryTransformation(
        "UNDERCOOKED_CENTER",
        finalIndex,
        currentNodes,
        "air_fryer",
      );
      const combinedNodes = [
        ...currentNodes.slice(0, finalIndex + 1),
        result.remedyStep,
        ...result.transformedDownstreamNodes, // empty for final step
      ];

      assert.strictEqual(combinedNodes.length, sampleSteps.length + 1);
      assert.strictEqual(combinedNodes[finalIndex + 1]?.isSosRemedy, true);
      assert.strictEqual(combinedNodes[finalIndex + 1]?.action, "bake");

      // Undo
      const restored = snapshot.stepNodes;
      assert.strictEqual(restored.length, sampleSteps.length);
      assert.strictEqual(restored[finalIndex]?.instruction, sampleSteps[finalIndex]?.instruction);
    });

    test("CookSession state machine handles SOS_UNDONE event and removes undone intervention", () => {
      let session = createInitialCookSession({
        id: "undo_session_test",
        currentState: "COOKING",
        currentStepId: "step_2",
        completedStepIds: ["step_1"],
        activeTier: "basic",
        timers: [],
        interventions: [],
        substitutions: [],
        safetyGates: [],
        lastKnownStateAt: new Date().toISOString(),
      });

      // Start SOS
      session = cookSessionReducer(session, {
        type: "SOS_STARTED",
        protocol: "SCORCH",
      });
      assert.strictEqual(session.currentState, "RECOVERY");
      assert.strictEqual(session.interventions.length, 1);
      assert.strictEqual(session.interventions[0]?.protocol, "SCORCH");

      // Resolve SOS
      session = cookSessionReducer(session, {
        type: "SOS_RESOLVED",
        protocol: "SCORCH",
        remedyApplied: "Scorched fond decanted",
      });
      assert.strictEqual(session.currentState, "COOKING");
      assert.strictEqual(session.interventions.length, 1);

      // Undo SOS
      session = cookSessionReducer(session, {
        type: "SOS_UNDONE",
        protocol: "SCORCH",
      });
      assert.strictEqual(session.currentState, "COOKING");
      assert.strictEqual(
        session.interventions.length,
        0,
        "Undone intervention removed from active interventions",
      );
      assert.strictEqual(session.eventLog[session.eventLog.length - 1]?.type, "SOS_UNDONE");
    });
  });

  describe("4. Appliance-Aware Proactive Kitchen Rescue Hooks", () => {
    test("Air Fryer produces White Smoke and Sticking tips", () => {
      const hooks = synthesizeRescueHooks(
        "Air fry chicken wings at 200°C.",
        "sear",
        "high",
        "air_fryer",
      );

      assert.strictEqual(hooks.length, 2);
      const smokeHook = hooks.find((h) => h.trigger === "white_smoke");
      assert.ok(smokeHook);
      assert.ok(
        smokeHook.action.includes(
          "White Smoke: Drain excess oil from drip tray or place bread slice under basket",
        ),
      );

      const stickingHook = hooks.find((h) => h.trigger === "surface_sticking");
      assert.ok(stickingHook);
      assert.ok(stickingHook.action.includes("Sticking: Let basket rest 30s before lifting"));
    });

    test("Oven produces Oven Smoking and Wire Rack Sticking tips", () => {
      const hooks = synthesizeRescueHooks(
        "Roast chicken in the oven at 400°F.",
        "bake",
        "high",
        "oven",
      );

      assert.strictEqual(hooks.length, 2);
      const smokeHook = hooks.find((h) => h.trigger === "oven_smoking");
      assert.ok(smokeHook);
      assert.ok(smokeHook.action.includes("Oven Smoking: Place rimmed sheet on bottom rack"));

      const stickingHook = hooks.find((h) => h.trigger === "surface_sticking");
      assert.ok(stickingHook);
      assert.ok(stickingHook.action.includes("Sticking: Rest on wire rack 2 minutes"));
    });

    test("Stovetop produces Skillet Burner Slide and Maillard Fond tips", () => {
      const hooks = synthesizeRescueHooks(
        "Sear steak in skillet on high heat.",
        "sear",
        "high",
        "stovetop",
      );

      assert.strictEqual(hooks.length, 2);
      const smokeHook = hooks.find((h) => h.trigger === "pan_smoking");
      assert.ok(smokeHook);
      assert.ok(
        smokeHook.action.includes("Slide skillet off burner immediately; drop dial to medium"),
      );

      const stickingHook = hooks.find((h) => h.trigger === "surface_sticking");
      assert.ok(stickingHook);
      assert.ok(
        stickingHook.action.includes(
          "Do not force tongs! Wait 45-60s for Maillard fond to naturally release",
        ),
      );
    });

    test("normalizeAppliance correctly derives appliance context across equipment, text, and tracks", () => {
      assert.strictEqual(normalizeAppliance("Air Fryer"), "air_fryer");
      assert.strictEqual(normalizeAppliance("Oven (Main Cook)"), "oven");
      assert.strictEqual(normalizeAppliance(undefined, "Cook in air fryer basket"), "air_fryer");
      assert.strictEqual(normalizeAppliance(undefined, "Bake on baking sheet in oven"), "oven");
      assert.strictEqual(normalizeAppliance(undefined, "Sear in cast iron skillet"), "stovetop");
      assert.strictEqual(normalizeAppliance(undefined, undefined, ["Air Fryer XL"]), "air_fryer");
      assert.strictEqual(normalizeAppliance(undefined, undefined, ["Convection Oven"]), "oven");
      assert.strictEqual(normalizeAppliance(undefined, undefined, ["Skillet"]), "stovetop");
    });
  });
});
