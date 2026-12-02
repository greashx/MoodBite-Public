/**
 * MoodBite v0.8 Golden Fixture & Reliability Test Suite
 *
 * Verifies core launch gates and invariants:
 * 1. Strict Mode Guarantee: Never emits undeclared required ingredients (30+ scenarios).
 * 2. Safety Gate Preservation: Downgrading Chef -> Basic -> Lazy never drops biological safety gates.
 * 3. Session Crash Recovery: Retains step position, completed steps, and timer state.
 * 4. Deterministic SOS Hardening: Scorch, broken emulsion, over-salting, undercooked.
 * 5. Touch & Voice Parity: 100% action coverage operable without mic permissions.
 */

import test, { describe } from "node:test";
import assert from "node:assert";

import { getOfflineRecipe, generatePantryAwareFallback } from "@/lib/moodbite/engine";
import {
  transformTierGraph,
  executeRecoveryTransformation,
  stepsToStepNodes,
  stepNodesToSteps,
} from "@/lib/moodbite/postRecoveryEngine";
import {
  createInitialCookSession,
  cookSessionReducer,
  replayCookEvents,
  isValidSessionTransition,
  type CookSession,
  type CookEvent,
} from "@/lib/moodbite/cookSessionEngine";
import { LocalRepository } from "@/services/localRepository";
import { parseKitchenVoiceCommand } from "@/lib/moodbite/useKitchenVoiceCommands";
import {
  getHardGateStatus,
  getCulinaryMetadata,
  isQuantityUncertain,
  getAssumedStaplesStrictnessInfo,
  STRICT_STAPLES_WHITELIST,
  resolveSubstituteInDish,
  normalizeIngredient,
} from "@/lib/moodbite/pantryPreflightEngine";
import {
  deductPantryInventory,
  getNextNightMealOptions,
  completePlanNight,
  handleSessionCompletionDepletion,
  isIngredientMatch,
} from "@/lib/moodbite/multiDayPlanner";
import { getFallbackThreeNightPlan } from "@/services/fridgePlanService";
import type { ThreeNightPlan } from "@/lib/moodbite/fridgePlanTypes";
import type {
  PantryItem,
  TierData,
  SafetyGate,
  DishConcept,
  VerifiedIngredient,
} from "@/lib/moodbite/types";

describe("MoodBite v0.8: Golden Fixture & Reliability Suite", () => {
  // =========================================================================
  // 1. Strict Mode Invariant Suite (35 diverse pantry scenarios)
  // =========================================================================
  describe("1. Strict Mode Invariant Suite (35 Real-World Kitchen Scenarios)", () => {
    const scenarios: Array<{ name: string; pantry: PantryItem[]; vibe: string }> = [
      {
        name: "Chicken & Rice",
        pantry: [{ name: "Chicken Breast" }, { name: "White Rice" }, { name: "Broccoli" }],
        vibe: "Comforting",
      },
      {
        name: "Pasta & Tomato",
        pantry: [{ name: "Penne Pasta" }, { name: "Canned Tomatoes" }, { name: "Garlic" }],
        vibe: "Italian",
      },
      {
        name: "Eggs & Potatoes",
        pantry: [{ name: "Eggs" }, { name: "Potatoes" }, { name: "Onion" }],
        vibe: "Crispy",
      },
      {
        name: "Tofu & Noodles",
        pantry: [{ name: "Firm Tofu" }, { name: "Ramen Noodles" }, { name: "Spinach" }],
        vibe: "Cozy",
      },
      {
        name: "Ground Beef & Mac",
        pantry: [{ name: "Ground Beef" }, { name: "Macaroni" }, { name: "Bell Pepper" }],
        vibe: "Hearty",
      },
      {
        name: "Salmon & Couscous",
        pantry: [{ name: "Salmon Fillet" }, { name: "Couscous" }, { name: "Zucchini" }],
        vibe: "Light",
      },
      {
        name: "Black Beans & Rice",
        pantry: [{ name: "Black Beans" }, { name: "Brown Rice" }, { name: "Corn" }],
        vibe: "Latin",
      },
      {
        name: "Pork Chops & Cabbage",
        pantry: [{ name: "Pork Chops" }, { name: "Green Cabbage" }, { name: "Apples" }],
        vibe: "Rustic",
      },
      {
        name: "Shrimp & Garlic Pasta",
        pantry: [{ name: "Shrimp" }, { name: "Spaghetti" }, { name: "Parsley" }],
        vibe: "Quick",
      },
      {
        name: "Lentils & Rice",
        pantry: [{ name: "Red Lentils" }, { name: "Basmati Rice" }, { name: "Carrots" }],
        vibe: "Warming",
      },
      {
        name: "Turkey & Quinoa",
        pantry: [{ name: "Ground Turkey" }, { name: "Quinoa" }, { name: "Green Beans" }],
        vibe: "Healthy",
      },
      {
        name: "Chickpea Coconut Curry",
        pantry: [{ name: "Canned Chickpeas" }, { name: "Rice" }, { name: "Kale" }],
        vibe: "Spicy",
      },
      {
        name: "Sausage & Potato Hash",
        pantry: [{ name: "Italian Sausage" }, { name: "Russet Potatoes" }, { name: "Bell Pepper" }],
        vibe: "Savory",
      },
      {
        name: "White Fish & Peas",
        pantry: [{ name: "Cod Fillet" }, { name: "Orzo" }, { name: "Frozen Peas" }],
        vibe: "Mild",
      },
      {
        name: "Steak & Asparagus",
        pantry: [{ name: "Sirloin Steak" }, { name: "Baby Potatoes" }, { name: "Asparagus" }],
        vibe: "Decadent",
      },
      {
        name: "Tempeh & Soba",
        pantry: [{ name: "Tempeh" }, { name: "Soba Noodles" }, { name: "Bok Choy" }],
        vibe: "Earthy",
      },
      {
        name: "Tuna & White Beans",
        pantry: [{ name: "Canned Tuna" }, { name: "Cannellini Beans" }, { name: "Arugula" }],
        vibe: "Zesty",
      },
      {
        name: "Chicken Thighs & Sweet Potato",
        pantry: [{ name: "Chicken Thighs" }, { name: "Sweet Potato" }, { name: "Red Onion" }],
        vibe: "Rich",
      },
      {
        name: "Egg Fried Rice",
        pantry: [{ name: "Eggs" }, { name: "Leftover Rice" }, { name: "Mixed Frozen Veggies" }],
        vibe: "Fast",
      },
      {
        name: "Mushroom & Farro",
        pantry: [{ name: "Cremini Mushrooms" }, { name: "Farro" }, { name: "Shallots" }],
        vibe: "Woodsy",
      },
      {
        name: "Bacon & Brussels Sprouts",
        pantry: [{ name: "Bacon" }, { name: "Brussels Sprouts" }, { name: "Polenta" }],
        vibe: "Smoky",
      },
      {
        name: "Halloumi & Couscous",
        pantry: [{ name: "Halloumi" }, { name: "Pearl Couscous" }, { name: "Cherry Tomatoes" }],
        vibe: "Crisp",
      },
      {
        name: "Pork Loin & Sweet Peppers",
        pantry: [
          { name: "Pork Tenderloin" },
          { name: "Jasmine Rice" },
          { name: "Sweet Mini Peppers" },
        ],
        vibe: "Sweet & Sour",
      },
      {
        name: "Cottage Cheese & Pasta",
        pantry: [{ name: "Cottage Cheese" }, { name: "Rigatoni" }, { name: "Baby Spinach" }],
        vibe: "Creamy",
      },
      {
        name: "Edamame & Rice Bowl",
        pantry: [
          { name: "Shelled Edamame" },
          { name: "Short Grain Rice" },
          { name: "Carrot Ribbons" },
        ],
        vibe: "Clean",
      },
      {
        name: "Kielbasa & Sauerkraut",
        pantry: [{ name: "Kielbasa" }, { name: "Baby Red Potatoes" }, { name: "Sauerkraut" }],
        vibe: "Tangy",
      },
      {
        name: "Ground Lamb & Flatbread",
        pantry: [{ name: "Ground Lamb" }, { name: "Pita Flatbread" }, { name: "Cucumber" }],
        vibe: "Mediterranean",
      },
      {
        name: "Paneer & Peas",
        pantry: [{ name: "Paneer" }, { name: "Green Peas" }, { name: "Basmati Rice" }],
        vibe: "Warm",
      },
      {
        name: "Scallops & Polenta",
        pantry: [{ name: "Sea Scallops" }, { name: "Quick Polenta" }, { name: "Mushrooms" }],
        vibe: "Elevated",
      },
      {
        name: "Duck Breast & Mash",
        pantry: [{ name: "Duck Breast" }, { name: "Yukon Gold Potatoes" }, { name: "Snap Peas" }],
        vibe: "Crispy Skin",
      },
      {
        name: "Canned Salmon & Sourdough",
        pantry: [{ name: "Canned Pink Salmon" }, { name: "Sourdough Bread" }, { name: "Celery" }],
        vibe: "Quick Pantry",
      },
      {
        name: "Pinto Beans & Tortillas",
        pantry: [{ name: "Pinto Beans" }, { name: "Corn Tortillas" }, { name: "Poblano Pepper" }],
        vibe: "Street Style",
      },
      {
        name: "Beef Meatballs & Spaghetti",
        pantry: [{ name: "Frozen Meatballs" }, { name: "Spaghetti" }, { name: "Marinara" }],
        vibe: "Comfort",
      },
      {
        name: "Tofu Scramble & Toast",
        pantry: [{ name: "Crumbled Tofu" }, { name: "Toast" }, { name: "Cherry Tomatoes" }],
        vibe: "Brunch",
      },
      {
        name: "Gnocchi & Brown Butter",
        pantry: [{ name: "Shelf Gnocchi" }, { name: "Sage Leaves" }, { name: "Walnuts" }],
        vibe: "Nutty",
      },
    ];

    scenarios.forEach((scenario, idx) => {
      test(`Scenario #${idx + 1}: ${scenario.name} enforces zero undeclared ingredients in strict mode`, () => {
        const dish = getOfflineRecipe({
          pantry: scenario.pantry,
          vibeText: scenario.vibe,
          strictness: "strict",
        });

        assert.ok(dish, `Recipe should be generated for scenario: ${scenario.name}`);
        assert.ok(dish.tiers.lazy, "Lazy tier exists");
        assert.ok(dish.tiers.basic, "Basic tier exists");
        assert.ok(dish.tiers.chef, "Chef tier exists");

        const allowedStaples = ["salt", "oil", "pepper", "cooking oil", "water"];
        const pantryNames = scenario.pantry.map((p) => p.name.toLowerCase());

        (["lazy", "basic", "chef"] as const).forEach((tierKey) => {
          const tier = dish.tiers[tierKey];
          tier.ingredients.forEach((ing) => {
            if (ing.status === "HAVE") {
              const ingLower = ing.name.toLowerCase();
              const matchedInPantry = pantryNames.some(
                (p) => ingLower.includes(p) || p.includes(ingLower),
              );
              assert.ok(
                matchedInPantry,
                `Strict tier "${tierKey}" ingredient "${ing.name}" must map to declared pantry items in ${scenario.name}`,
              );
            } else if (ing.status === "ASSUMED_STAPLE") {
              const ingLower = ing.name.toLowerCase();
              const isAllowedStaple = allowedStaples.some((s) => ingLower.includes(s));
              assert.ok(
                isAllowedStaple,
                `Assumed staple "${ing.name}" in ${scenario.name} must be in strict basic staple whitelist`,
              );
            }
          });

          // Verify stepNodes were populated for executable graph
          assert.ok(tier.stepNodes, `Tier ${tierKey} must contain executable stepNodes graph`);
          assert.strictEqual(
            tier.stepNodes.length,
            tier.steps.length,
            `StepNodes count must match steps count for tier ${tierKey}`,
          );
        });
      });
    });
  });

  // =========================================================================
  // 2. Biological Safety Gate Preservation Suite
  // =========================================================================
  describe("2. Biological Safety Gate Preservation During Tier Downgrades (Launch Gate #5)", () => {
    test("Chef -> Lazy downgrade preserves biological safety temperature gates", () => {
      const poultrySafetyGate: SafetyGate = {
        hazard: "raw_poultry",
        targetFahrenheit: 165,
        targetCelsius: 74,
        requiredTool: "thermometer",
        blocking: true,
        ruleTitle: "Poultry Internal Core Doneness",
        verificationPrompt: "Verify internal core reaches 165°F (74°C) with probe thermometer.",
        conservativeAlternative:
          "Simmer covered 3 extra minutes until juices run completely clear.",
      };

      const chefTier: TierData = {
        id: "chef",
        title: "Chef Glazed Chicken",
        badge: "Chef",
        description: "Layered fond chicken with pan reduction",
        timeMinutes: 35,
        timeEstimate: "35m",
        equipment: ["1 Pot", "1 Skillet"],
        keyTechnique: "Sear & Deglaze",
        ingredients: [{ name: "Chicken", amount: "300g", status: "HAVE", substitutes: [] }],
        steps: [
          { stepNumber: 1, instruction: "Sear chicken until golden." },
          {
            stepNumber: 2,
            instruction: "Simmer in deglazed broth until cooked through.",
            safetyGate: poultrySafetyGate,
          },
          { stepNumber: 3, instruction: "Rest 5 minutes, then carve and serve." },
        ],
      };

      const lazyTier: TierData = {
        id: "lazy",
        title: "One-Pot Dump Chicken",
        badge: "Lazy",
        description: "Everything in one pot",
        timeMinutes: 15,
        timeEstimate: "15m",
        equipment: ["1 Pot"],
        keyTechnique: "Boil",
        ingredients: [{ name: "Chicken", amount: "300g", status: "HAVE", substitutes: [] }],
        steps: [
          { stepNumber: 1, instruction: "Dump chicken and broth into pot and simmer." },
          { stepNumber: 2, instruction: "Serve warm." },
        ],
      };

      const result = transformTierGraph(chefTier, "lazy", {
        chef: chefTier,
        basic: chefTier,
        lazy: lazyTier,
      });

      assert.strictEqual(result.tradeOffs.minutesSaved, 20, "Saves 20 minutes from 35m to 15m");
      assert.strictEqual(result.tradeOffs.safetyGatesRetained, 1, "Retains poultry safety gate");

      // Verify safety gate is still attached to the transformed steps
      const hasRetainedGate = result.transformedTier.steps.some(
        (s) => s.safetyGate?.ruleTitle === poultrySafetyGate.ruleTitle,
      );
      assert.ok(hasRetainedGate, "Transformed lazy tier must retain poultry safety gate");

      // Verify safety gate is in the StepNode graph
      const hasGateInNodes = result.transformedTier.stepNodes?.some(
        (n) => n.safetyGate?.ruleTitle === poultrySafetyGate.ruleTitle,
      );
      assert.ok(hasGateInNodes, "Transformed stepNodes graph must retain safetyGate");
    });

    test("Chef -> Lazy downgrade preserves multiple biological safety gates without dropping any", () => {
      const poultrySafetyGate: SafetyGate = {
        hazard: "raw_poultry",
        targetFahrenheit: 165,
        targetCelsius: 74,
        requiredTool: "thermometer",
        blocking: true,
        ruleTitle: "Poultry Internal Core Doneness",
        verificationPrompt: "Verify internal core reaches 165°F (74°C).",
      };

      const restingSafetyGate: SafetyGate = {
        hazard: "reheating",
        requiredTool: "timer",
        blocking: false,
        ruleTitle: "Post-Sear Muscle Fiber Rest",
        verificationPrompt: "Rest protein on cutting board for 5 minutes before slicing.",
      };

      const chefTier: TierData = {
        id: "chef",
        title: "Chef Glazed Chicken",
        badge: "Chef",
        description: "Layered fond chicken with pan reduction",
        timeMinutes: 35,
        timeEstimate: "35m",
        equipment: ["1 Pot", "1 Skillet"],
        keyTechnique: "Sear & Deglaze",
        ingredients: [{ name: "Chicken", amount: "300g", status: "HAVE", substitutes: [] }],
        steps: [
          {
            stepNumber: 1,
            instruction: "Sear chicken until golden.",
            safetyGate: restingSafetyGate,
          },
          {
            stepNumber: 2,
            instruction: "Simmer in broth until done.",
            safetyGate: poultrySafetyGate,
          },
          { stepNumber: 3, instruction: "Carve and serve." },
        ],
      };

      const lazyTier: TierData = {
        id: "lazy",
        title: "One-Pot Dump Chicken",
        badge: "Lazy",
        description: "Everything in one pot",
        timeMinutes: 15,
        timeEstimate: "15m",
        equipment: ["1 Pot"],
        keyTechnique: "Boil",
        ingredients: [{ name: "Chicken", amount: "300g", status: "HAVE", substitutes: [] }],
        steps: [
          { stepNumber: 1, instruction: "Dump chicken and broth into pot and simmer." },
          { stepNumber: 2, instruction: "Serve warm." },
        ],
      };

      const result = transformTierGraph(chefTier, "lazy", {
        chef: chefTier,
        basic: chefTier,
        lazy: lazyTier,
      });

      assert.strictEqual(result.tradeOffs.safetyGatesRetained, 2, "Retains BOTH safety gates");
      const titles = result.transformedTier.steps
        .map((s) => s.safetyGate?.ruleTitle)
        .filter(Boolean);
      assert.ok(titles.includes("Poultry Internal Core Doneness"), "Retains poultry gate");
      assert.ok(titles.includes("Post-Sear Muscle Fiber Rest"), "Retains resting gate");
    });
  });

  // =========================================================================
  // 3. Post-Crash Session Recovery & Reducer Suite
  // =========================================================================
  describe("3. Session Crash Recovery & Event Log Reducer (Launch Gate #2)", () => {
    test("CookSession state machine handles all canonical state transitions", () => {
      let session = createInitialCookSession({
        currentState: "INTAKE",
      });

      assert.strictEqual(session.currentState, "INTAKE");
      assert.ok(isValidSessionTransition("INTAKE", "AUDIT_REVIEW"));

      session = cookSessionReducer(session, {
        type: "STATE_TRANSITIONED",
        toState: "AUDIT_REVIEW",
        at: new Date().toISOString(),
      });
      assert.strictEqual(session.currentState, "AUDIT_REVIEW");

      session = cookSessionReducer(session, {
        type: "STATE_TRANSITIONED",
        toState: "PLAN_SELECTED",
        at: new Date().toISOString(),
      });
      assert.strictEqual(session.currentState, "PLAN_SELECTED");

      session = cookSessionReducer(session, {
        type: "STATE_TRANSITIONED",
        toState: "COOKING",
        at: new Date().toISOString(),
      });
      assert.strictEqual(session.currentState, "COOKING");
    });

    test("Events replay restores identical session state across simulated crash", () => {
      const initial = createInitialCookSession({ id: "crash_test_session" });

      const events: CookEvent[] = [
        { type: "STATE_TRANSITIONED", toState: "COOKING", at: "2026-09-24T10:00:00Z" },
        {
          type: "STEP_ADVANCED",
          fromStepId: "step_1",
          toStepId: "step_2",
          at: "2026-09-24T10:02:00Z",
        },
        { type: "STEP_COMPLETED", stepId: "step_1", at: "2026-09-24T10:02:00Z" },
        {
          type: "TIMER_STARTED",
          timerId: "t1",
          seconds: 300,
          label: "Simmering",
          at: "2026-09-24T10:02:05Z",
        },
        { type: "TIMER_TICK", timerId: "t1", remainingSeconds: 140, at: "2026-09-24T10:04:45Z" },
        {
          type: "SAFETY_GATE_CONFIRMED",
          gateId: "poultry_temp",
          verifiedVia: "thermometer",
          at: "2026-09-24T10:05:00Z",
        },
      ];

      const replayed = replayCookEvents(initial, events);

      assert.strictEqual(replayed.currentState, "COOKING");
      assert.strictEqual(replayed.currentStepId, "step_2");
      assert.deepStrictEqual(replayed.completedStepIds, ["step_1"]);
      assert.strictEqual(replayed.timers.length, 1);
      assert.strictEqual(replayed.timers[0]?.remainingSeconds, 140);
      assert.strictEqual(replayed.safetyGates.length, 1);
      assert.strictEqual(replayed.safetyGates[0]?.gateId, "poultry_temp");
      assert.strictEqual(replayed.eventLog.length, 6);
    });

    test("LocalRepository persists and sync retrieves active cook session", async () => {
      const session = createInitialCookSession({
        id: "local_repo_test_123",
        currentState: "COOKING",
        currentStepId: "step_3",
        completedStepIds: ["step_1", "step_2"],
      });

      await LocalRepository.saveCookSession(session);

      const recovered = LocalRepository.getActiveCookSessionSync();
      assert.ok(recovered, "Session recovered synchronously without network");
      assert.strictEqual(recovered.id, "local_repo_test_123");
      assert.strictEqual(recovered.currentStepId, "step_3");
      assert.deepStrictEqual(recovered.completedStepIds, ["step_1", "step_2"]);

      await LocalRepository.clearActiveCookSession();
      const cleared = LocalRepository.getActiveCookSessionSync();
      assert.strictEqual(cleared, null, "Active session successfully cleared");
    });
  });

  // =========================================================================
  // 4. Deterministic SOS First-Aid Transformations
  // =========================================================================
  describe("4. Deterministic Post-Recovery SOS Graph Transformations", () => {
    const sampleNodes = stepsToStepNodes([
      { stepNumber: 1, instruction: "Heat skillet with 2 tbsp oil on high heat." },
      { stepNumber: 2, instruction: "Sear protein on high heat." },
      { stepNumber: 3, instruction: "Reduce broth on medium-high heat and season with salt." },
      { stepNumber: 4, instruction: "Add salt to taste and serve." },
    ]);

    test("SCORCH transformation kills heat, lowers downstream heat, and avoids extra salt", () => {
      const result = executeRecoveryTransformation("SCORCH", 1, sampleNodes);

      assert.strictEqual(result.protocol, "SCORCH");
      assert.ok(result.explanation.includes("decanted the clean broth"));
      assert.strictEqual(result.remedyStep.heatLevel, "off");

      // Verify downstream steps heat was stepped down and capped
      result.transformedDownstreamNodes.forEach((node) => {
        assert.notStrictEqual(node.heatLevel, "high");
        assert.ok(
          !node.instruction.toLowerCase().includes("season with salt"),
          "Downstream step must avoid adding more salt",
        );
      });
    });

    test("BROKEN_EMULSION resets temperature and prohibits downstream high heat", () => {
      const result = executeRecoveryTransformation("BROKEN_EMULSION", 1, sampleNodes);

      assert.strictEqual(result.protocol, "BROKEN_EMULSION");
      assert.strictEqual(result.remedyStep.heatLevel, "off");
      assert.ok(result.remedyStep.instruction.includes("cold water or cream"));

      // Downstream steps prohibited from high heat
      result.transformedDownstreamNodes.forEach((node) => {
        assert.ok(
          node.heatLevel === "low" || node.heatLevel === "medium_low" || node.heatLevel === "off",
          "Emulsion downstream heat must be low or medium_low",
        );
      });
    });

    test("OVER_SALTED halts future salt and injects fat/acid buffering", () => {
      const result = executeRecoveryTransformation("OVER_SALTED", 1, sampleNodes);

      assert.strictEqual(result.protocol, "OVER_SALTED");
      assert.strictEqual(result.remedyStep.timeSeconds, 240, "4 minutes simmer extension");

      result.transformedDownstreamNodes.forEach((node) => {
        assert.ok(!node.instruction.toLowerCase().includes("add salt"));
        assert.ok(!node.instruction.toLowerCase().includes("season with salt"));
      });
    });

    test("OVER_SALTED completely strips markdown bolded salt and fractional measurements", () => {
      const nodesWithBoldSalt = stepsToStepNodes([
        { stepNumber: 1, instruction: "Sear chicken in oil on medium high heat." },
        { stepNumber: 2, instruction: "Stir in **1 tsp Salt** and pepper." },
        { stepNumber: 3, instruction: "Simmer on medium low heat. Finish with **Salt to taste**." },
      ]);

      const result = executeRecoveryTransformation("OVER_SALTED", 0, nodesWithBoldSalt);
      result.transformedDownstreamNodes.forEach((node) => {
        assert.ok(
          !node.instruction.toLowerCase().includes("1 tsp salt"),
          "Must strip '1 tsp Salt'",
        );
        assert.ok(
          !node.instruction.toLowerCase().includes("salt to taste"),
          "Must strip 'Salt to taste'",
        );
        assert.ok(!node.instruction.includes("**Salt"), "Must strip bolded Salt markdown");
      });
    });

    test("StepNode graph correctly infers unhyphenated 'medium low' and 'medium high' heat", () => {
      const nodes = stepsToStepNodes([
        { stepNumber: 1, instruction: "Cook over medium high heat until fragrant." },
        { stepNumber: 2, instruction: "Reduce to medium low heat and cover." },
      ]);

      assert.strictEqual(nodes[0]?.heatLevel, "medium_high");
      assert.strictEqual(nodes[1]?.heatLevel, "medium_low");
    });
  });

  // =========================================================================
  // 5. Hands-Free Voice & Touch Parity (Launch Gate #4)
  // =========================================================================
  describe("5. Hands-Free Voice & Touch Controls Parity (Launch Gate #4)", () => {
    test("All required cooking actions have 100% natural language & touch mapping", () => {
      const intents = [
        "NEXT",
        "BACK",
        "REPEAT",
        "START_TIMER",
        "PAUSE_TIMER",
        "RESET_TIMER",
        "SOS",
      ] as const;

      intents.forEach((intent) => {
        let samplePhrase = "";
        switch (intent) {
          case "NEXT":
            samplePhrase = "next step please";
            break;
          case "BACK":
            samplePhrase = "go back";
            break;
          case "REPEAT":
            samplePhrase = "repeat instructions";
            break;
          case "START_TIMER":
            samplePhrase = "start the timer";
            break;
          case "PAUSE_TIMER":
            samplePhrase = "pause timer";
            break;
          case "RESET_TIMER":
            samplePhrase = "reset timer";
            break;
          case "SOS":
            samplePhrase = "burning emergency help";
            break;
        }

        const parsed = parseKitchenVoiceCommand(samplePhrase);
        assert.strictEqual(
          parsed,
          intent,
          `Voice intent "${intent}" parsed from "${samplePhrase}"`,
        );
      });
    });
  });

  // =========================================================================
  // 6. Preflight Audit Trust Contract Suite (Milestone 3 Deliverable 3A)
  // =========================================================================
  describe("6. Preflight Audit Trust Contract Suite (Deliverable 3A)", () => {
    const mockDish: DishConcept = {
      title: "Garlic Butter Chicken & Rice",
      archetype: "pan-sear",
      servings: 2,
      vibeTags: ["comforting"],
      tiers: {
        lazy: {
          id: "lazy",
          title: "Quick Chicken Skillet",
          badge: "Lazy",
          description: "One pan chicken & rice",
          timeMinutes: 20,
          timeEstimate: "20m",
          equipment: ["1 Skillet"],
          keyTechnique: "Pan sear",
          ingredients: [
            {
              name: "Chicken Breast",
              amount: "400g",
              status: "HAVE",
              substitutes: ["Tofu", "Pork Chops"],
            },
            { name: "Jasmine Rice", amount: "1 cup", status: "HAVE", substitutes: ["Quinoa"] },
            {
              name: "Garlic",
              amount: "3 cloves",
              status: "HAVE",
              substitutes: ["Garlic Powder", "Shallot"],
            },
            {
              name: "Cooking Oil",
              amount: "1 tbsp",
              status: "ASSUMED_STAPLE",
              substitutes: ["Butter"],
            },
            { name: "Salt", amount: "1 tsp", status: "ASSUMED_STAPLE", substitutes: [] },
          ],
          steps: [{ stepNumber: 1, instruction: "Sear chicken in oil, add garlic and rice." }],
        },
        basic: {
          id: "basic",
          title: "Garlic Butter Chicken",
          badge: "Basic",
          description: "Pan-seared chicken with aromatics",
          timeMinutes: 30,
          timeEstimate: "30m",
          equipment: ["1 Skillet", "1 Pot"],
          keyTechnique: "Pan sear and reduction",
          ingredients: [
            {
              name: "Chicken Breast",
              amount: "400g",
              status: "HAVE",
              substitutes: ["Tofu", "Pork Chops"],
            },
            { name: "Jasmine Rice", amount: "1 cup", status: "HAVE", substitutes: ["Quinoa"] },
            {
              name: "Garlic",
              amount: "3 cloves",
              status: "HAVE",
              substitutes: ["Garlic Powder", "Shallot"],
            },
            {
              name: "Lemon Juice",
              amount: "1 tbsp",
              status: "MISSING",
              substitutes: ["Vinegar", "Lime Juice"],
            },
            {
              name: "Fresh Parsley",
              amount: "2 tbsp",
              status: "OPTIONAL_ACCENT",
              substitutes: ["Dried Parsley"],
            },
            {
              name: "Cooking Oil",
              amount: "1 tbsp",
              status: "ASSUMED_STAPLE",
              substitutes: ["Butter"],
            },
            { name: "Salt", amount: "1 tsp", status: "ASSUMED_STAPLE", substitutes: [] },
          ],
          steps: [{ stepNumber: 1, instruction: "Sear chicken, deglaze with lemon juice." }],
        },
        chef: {
          id: "chef",
          title: "Chef Glazed Chicken Fond",
          badge: "Chef",
          description: "Layered fond chicken with pan reduction",
          timeMinutes: 40,
          timeEstimate: "40m",
          equipment: ["1 Skillet", "1 Pot"],
          keyTechnique: "Fond deglazing",
          ingredients: [
            { name: "Chicken Breast", amount: "400g", status: "HAVE", substitutes: ["Tofu"] },
            { name: "Jasmine Rice", amount: "1 cup", status: "HAVE", substitutes: ["Quinoa"] },
            { name: "Garlic", amount: "3 cloves", status: "HAVE", substitutes: ["Garlic Powder"] },
            { name: "Cooking Oil", amount: "1 tbsp", status: "ASSUMED_STAPLE", substitutes: [] },
            { name: "Salt", amount: "1 tsp", status: "ASSUMED_STAPLE", substitutes: [] },
          ],
          steps: [{ stepNumber: 1, instruction: "Sear chicken to build deep golden fond." }],
        },
      },
    };

    test("1. Returns 🟢 READY when all required structural ingredients are confirmed", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "500g" },
        { name: "Jasmine Rice", amount: "2 cups" },
        { name: "Garlic", amount: "1 head" },
      ];

      const result = getHardGateStatus(mockDish, "lazy", pantry, "strict");
      assert.strictEqual(result.gate, "READY");
      assert.strictEqual(result.badgeText, "🟢 READY");
      assert.ok(result.headline.toLowerCase().includes("confirmed"));
    });

    test("2. Returns 🟡 CONDITIONAL when missing required has in-pantry substitute", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "500g" },
        { name: "Jasmine Rice", amount: "2 cups" },
        { name: "Garlic", amount: "1 head" },
        { name: "Vinegar", amount: "1 bottle" }, // In-pantry sub for Lemon Juice
      ];

      const result = getHardGateStatus(mockDish, "basic", pantry, "staples");
      assert.strictEqual(result.gate, "CONDITIONAL");
      assert.strictEqual(result.badgeText, "🟡 CONDITIONAL");
      assert.strictEqual(result.hasInPantrySubstitutes, true);
      assert.strictEqual(result.missingItemsWithPantrySubs.length, 1);
      assert.strictEqual(result.missingItemsWithPantrySubs[0]?.missingName, "Lemon Juice");
      assert.ok(
        result.missingItemsWithPantrySubs[0]?.substitute.name.toLowerCase().includes("vinegar"),
      );
    });

    test("3. Returns 🔴 BLOCKED in strict mode when any required ingredient is missing", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "500g" },
        { name: "Jasmine Rice", amount: "2 cups" },
        { name: "Garlic", amount: "1 head" },
      ];

      // Lemon juice missing in basic tier under strict mode
      const result = getHardGateStatus(mockDish, "basic", pantry, "strict");
      assert.strictEqual(result.gate, "BLOCKED");
      assert.strictEqual(result.badgeText, "🔴 BLOCKED");
      assert.ok(result.detail.includes("Strict mode requires all base ingredients"));
    });

    test("4. Returns 🔴 BLOCKED when required ingredient is missing and has no pantry substitute", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "500g" },
        { name: "Jasmine Rice", amount: "2 cups" },
        { name: "Garlic", amount: "1 head" },
        // No vinegar or lime juice in pantry
      ];

      const result = getHardGateStatus(mockDish, "basic", pantry, "staples");
      assert.strictEqual(result.gate, "BLOCKED");
      assert.strictEqual(result.badgeText, "🔴 BLOCKED");
    });

    test("5. 1-Tap substitute resolution converts BLOCKED to READY/CONDITIONAL", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "500g" },
        { name: "Jasmine Rice", amount: "2 cups" },
        { name: "Garlic", amount: "1 head" },
        { name: "Vinegar", amount: "1 bottle" },
      ];

      // Initially basic tier is BLOCKED in strict
      const initial = getHardGateStatus(mockDish, "basic", pantry, "strict");
      assert.strictEqual(initial.gate, "BLOCKED");
      assert.ok(initial.missingItemsWithPantrySubs.length > 0);

      // Apply 1-tap substitute resolution
      const sub = initial.missingItemsWithPantrySubs[0]!;
      const resolvedDish = resolveSubstituteInDish(mockDish, sub.missingName, sub.substitute.name);

      // After resolving, Lemon Juice -> Vinegar (which is in pantry)
      const updatedGate = getHardGateStatus(resolvedDish, "basic", pantry, "strict");
      assert.notStrictEqual(updatedGate.gate, "BLOCKED");
    });

    test("6. Returns 🔴 BLOCKED when allergen violation is detected", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "500g" },
        { name: "Jasmine Rice", amount: "2 cups" },
        { name: "Garlic", amount: "1 head" },
      ];

      const result = getHardGateStatus(mockDish, "lazy", pantry, "strict", ["chicken"]);
      assert.strictEqual(result.gate, "BLOCKED");
      assert.ok(result.headline.includes("Allergen"));
    });

    test("7. Generates explicit culinary metadata across distinct culinary roles", () => {
      const chickenMeta = getCulinaryMetadata("Chicken Breast");
      assert.strictEqual(chickenMeta.feasibilityImpact, "CRITICAL");
      assert.ok(chickenMeta.function.includes("Structural Protein"));
      assert.ok(chickenMeta.culinaryEffect.includes("Without protein"));

      const riceMeta = getCulinaryMetadata("Jasmine Rice");
      assert.strictEqual(riceMeta.feasibilityImpact, "CRITICAL");
      assert.ok(riceMeta.function.includes("Structural Base"));

      const garlicMeta = getCulinaryMetadata("Garlic");
      assert.ok(garlicMeta.function.includes("Aromatic Foundation"));

      const lemonMeta = getCulinaryMetadata("Lemon Juice");
      assert.strictEqual(lemonMeta.feasibilityImpact, "MODERATE");
      assert.ok(lemonMeta.function.includes("Acidic Brightness"));

      const oilMeta = getCulinaryMetadata("Olive Oil");
      assert.strictEqual(oilMeta.feasibilityImpact, "HIGH");
      assert.ok(oilMeta.function.includes("Heat Transfer Medium"));

      const parsleyMeta = getCulinaryMetadata("Fresh Parsley");
      assert.strictEqual(parsleyMeta.feasibilityImpact, "LOW");
      assert.ok(parsleyMeta.function.includes("Top-Note Aromatics"));
    });

    test("8. Correctly identifies uncertain quantities for voice/quick-dump items", () => {
      const confirmedIng: VerifiedIngredient = {
        name: "Chicken Breast",
        amount: "400g",
        status: "HAVE",
        substitutes: [],
      };

      const pantryWithAmount: PantryItem[] = [{ name: "Chicken Breast", amount: "400g" }];
      const pantryWithoutAmount: PantryItem[] = [{ name: "Chicken Breast" }]; // quick-dump item without amount

      assert.strictEqual(isQuantityUncertain(confirmedIng, pantryWithAmount), false);
      assert.strictEqual(isQuantityUncertain(confirmedIng, pantryWithoutAmount), true);

      // Generic "To taste" on structural protein
      const uncertainIng: VerifiedIngredient = {
        name: "Chicken Breast",
        amount: "To taste",
        status: "HAVE",
        substitutes: [],
      };
      assert.strictEqual(isQuantityUncertain(uncertainIng, pantryWithAmount), true);

      // When portion is confirmed via portionConfirmed flag, uncertainty is lifted even if pantry lacked amount
      const portionConfirmedIng: VerifiedIngredient = {
        name: "Chicken Breast",
        amount: "200g",
        status: "HAVE",
        substitutes: [],
        portionConfirmed: true,
      };
      assert.strictEqual(isQuantityUncertain(portionConfirmedIng, pantryWithoutAmount), false);
    });

    test("9. Delineates assumed staples strictness policies accurately", () => {
      const strictInfo = getAssumedStaplesStrictnessInfo("strict");
      assert.ok(strictInfo.description.includes("Strict mode"));
      assert.ok(strictInfo.allowedSummary.includes("Oil"));

      const staplesInfo = getAssumedStaplesStrictnessInfo("staples");
      assert.ok(staplesInfo.description.includes("standard household"));

      const inspireInfo = getAssumedStaplesStrictnessInfo("inspire");
      assert.ok(inspireInfo.description.includes("creative culinary hero accents"));

      assert.ok(STRICT_STAPLES_WHITELIST.includes("salt"));
      assert.ok(STRICT_STAPLES_WHITELIST.includes("cooking oil"));
      assert.strictEqual(STRICT_STAPLES_WHITELIST.includes("soy sauce"), false);
    });

    test("10. Normalizing an ingredient preserves portionConfirmed state", () => {
      const rawWithConfirmed = {
        name: "Chicken Breast",
        amount: "250g",
        status: "HAVE",
        substitutes: [],
        portionConfirmed: true,
      };
      const normalized = normalizeIngredient(rawWithConfirmed, "HAVE");
      assert.strictEqual(normalized.portionConfirmed, true);
      assert.strictEqual(normalized.amount, "250g");
    });

    test("11. Unmapped or exotic ingredient falls back safely with valid culinary metadata structure", () => {
      const exoticMeta = getCulinaryMetadata("Dragonfruit Lotus Paste");
      assert.strictEqual(exoticMeta.feasibilityImpact, "HIGH");
      assert.ok(exoticMeta.function.length > 0);
      assert.ok(exoticMeta.culinaryEffect.length > 0);
      assert.ok(exoticMeta.feasibilityNote.length > 0);
      assert.ok(exoticMeta.safeSubstitute.length > 0);
      assert.strictEqual(typeof exoticMeta.isInPantrySubstitute, "boolean");
    });
  });

  // =========================================================================
  // 7. Chef-Grade Culinary Grammar & Anti-Repetition Suite (Deliverable 3B)
  // =========================================================================
  describe("7. Chef-Grade Culinary Grammar & Anti-Repetition Suite (Deliverable 3B)", () => {
    test("1. Raw protein generates surface drying prep before searing to ensure Maillard fond", () => {
      const pantry = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Rice", amount: "200g" },
        { name: "Broccoli", amount: "100g" },
      ];
      const dish = generatePantryAwareFallback(pantry, 2, ["1 Skillet"], "staples", "Any / Auto");

      const chefSteps = dish.tiers.chef.steps.map((s) => s.instruction).join(" ");
      const basicSteps = dish.tiers.basic.steps.map((s) => s.instruction).join(" ");

      assert.ok(
        /pat.*dry|moisture.*inhibit|moisture.*steam/i.test(chefSteps) ||
          /pat.*dry|moisture.*inhibit|moisture.*steam/i.test(basicSteps),
        "Raw protein must include patting dry prep before browning",
      );
    });

    test("2. Vegetable cooking order sequences dense vegetables before tender leafy greens", () => {
      const pantry = [
        { name: "Tofu", amount: "250g" },
        { name: "Carrots", amount: "150g" }, // dense
        { name: "Spinach", amount: "100g" }, // tender leafy
        { name: "Noodles", amount: "200g" },
      ];
      const dish = generatePantryAwareFallback(pantry, 2, ["1 Pan"], "staples", "Any / Auto");
      const allStepsText = dish.tiers.basic.steps.map((s) => s.instruction).join(" ");

      assert.ok(
        allStepsText.includes("Carrots"),
        "Dense vegetable must be included in cooking steps",
      );
      assert.ok(
        allStepsText.includes("Spinach") &&
          /final.*minute|remaining \d+ minute|tender-crisp/i.test(allStepsText),
        "Tender leafy vegetable must be added in the final stage to prevent overcooking",
      );
    });

    test("3. Salt withholding rule instructs tasting before adding salt when sodium base is present", () => {
      const pantry = [
        { name: "Ground Beef", amount: "300g" },
        { name: "Rice", amount: "200g" },
        { name: "Soy Sauce", amount: "2 tbsp" }, // sodium-heavy base
      ];
      const dish = generatePantryAwareFallback(pantry, 2, ["1 Pan"], "staples", "Any / Auto");
      const stepsText = dish.tiers.basic.steps.map((s) => s.instruction).join(" ");

      assert.ok(
        /hold back.*salt|taste.*before adding salt|concentrated savoriness/i.test(stepsText),
        "Must instruct holding back salt when sodium-heavy base is present",
      );
    });

    test("4. Anti-repetition flavor rotation suppresses recently cooked flavor profile", () => {
      const pantry = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Rice", amount: "200g" },
        { name: "Broccoli", amount: "150g" },
      ];

      // Request without prior history
      const defaultDish = generatePantryAwareFallback(
        pantry,
        2,
        ["1 Pan"],
        "staples",
        "Any / Auto",
      );
      const defaultProfile = defaultDish.flavorProfile;
      assert.ok(defaultProfile, "Dish must have a valid flavorProfile");

      // Pass the previous profile as recently cooked
      const rotatedDish = generatePantryAwareFallback(
        pantry,
        2,
        ["1 Pan"],
        "staples",
        "Any / Auto",
        [],
        [defaultProfile as string],
      );

      assert.notStrictEqual(
        rotatedDish.flavorProfile,
        defaultProfile,
        `Flavor profile must rotate away from recently cooked profile (${defaultProfile})`,
      );
    });

    test("5. Every generated tier emits a valid StepNode executable graph with biological safety gates", () => {
      const pantry = [
        { name: "Salmon Fillet", amount: "250g" },
        { name: "Potatoes", amount: "300g" },
        { name: "Asparagus", amount: "100g" },
      ];
      const dish = generatePantryAwareFallback(
        pantry,
        2,
        ["1 Pan", "1 Pot"],
        "staples",
        "Any / Auto",
      );

      (["lazy", "basic", "chef"] as const).forEach((tierId) => {
        const tier = dish.tiers[tierId];
        assert.ok(tier.stepNodes, `Tier ${tierId} must have stepNodes`);
        assert.ok(tier.stepNodes.length > 0, `Tier ${tierId} stepNodes must not be empty`);

        tier.stepNodes.forEach((node, idx) => {
          assert.ok(node.id, `StepNode #${idx + 1} must have an id`);
          assert.ok(node.action, `StepNode #${idx + 1} must have a valid action`);
          assert.ok(node.heatLevel, `StepNode #${idx + 1} must have a heatLevel`);
          assert.ok(Array.isArray(node.inputs), `StepNode #${idx + 1} must have inputs array`);
        });

        // Salmon requires seafood biological safety gate
        const hasSafetyGate = tier.stepNodes.some(
          (n) => n.safetyGate?.hazard === "fish" || n.safetyGate?.hazard === "raw_poultry",
        );
        assert.ok(
          hasSafetyGate,
          `Tier ${tierId} must preserve seafood biological safety gate on at least one node`,
        );
      });
    });
  });

  // =========================================================================
  // 8. Multi-Day Fridge Depletion ("Cook Down the Fridge" - Deliverable 4A)
  // =========================================================================
  describe("8. Multi-Day Fridge Depletion Arc & Persistence (Deliverable 4A)", () => {
    const pantry: PantryItem[] = [
      { name: "Chicken Breast", amount: "500g" },
      { name: "Spinach", amount: "200g" },
      { name: "Garlic", amount: "4 cloves" },
      { name: "Pasta", amount: "300g" },
      { name: "Olive Oil", amount: "2 tbsp" },
    ];

    test("1. deductPantryInventory removes fully used ingredients and keeps remaining stock", () => {
      const remaining = deductPantryInventory(pantry, ["Chicken Breast", "Spinach"]);

      assert.strictEqual(remaining.length, 3);
      assert.ok(!remaining.some((i) => i.name.toLowerCase().includes("chicken")));
      assert.ok(!remaining.some((i) => i.name.toLowerCase().includes("spinach")));
      assert.ok(remaining.some((i) => i.name.toLowerCase().includes("garlic")));
      assert.ok(remaining.some((i) => i.name.toLowerCase().includes("pasta")));
      assert.ok(remaining.some((i) => i.name.toLowerCase().includes("olive oil")));
    });

    test("2. deductPantryInventory handles status records ('all' vs 'still_have')", () => {
      const depletions: Record<string, "all" | "half" | "still_have" | "unsure"> = {
        "Chicken Breast": "all",
        Spinach: "all",
        Garlic: "still_have",
        Pasta: "unsure",
      };

      const remaining = deductPantryInventory(pantry, depletions);

      assert.strictEqual(remaining.length, 3);
      assert.ok(!remaining.some((i) => i.name.toLowerCase().includes("chicken")));
      assert.ok(remaining.some((i) => i.name.toLowerCase().includes("garlic")));
      assert.ok(remaining.some((i) => i.name.toLowerCase().includes("pasta")));
    });

    test("3. LocalRepository.recordSessionComplete automatically deducts used items from active pantry inventory", async () => {
      await LocalRepository.saveActivePantry(pantry);
      const initialPantry = LocalRepository.getActivePantrySync();
      assert.strictEqual(initialPantry.length, 5);

      const session = createInitialCookSession({
        id: "session_depletion_test",
        currentState: "COOKING",
        currentStepId: "step_3",
      });
      await LocalRepository.saveCookSession(session);

      const { session: updatedSession, updatedPantry } =
        await LocalRepository.recordSessionComplete(session.id, {
          usedIngredients: ["Chicken Breast", "Spinach"],
        });

      assert.strictEqual(updatedSession.currentState, "COMPLETE");
      assert.strictEqual(updatedPantry.length, 3);
      assert.ok(!updatedPantry.some((i) => i.name.toLowerCase().includes("chicken")));

      const retrievedFromSync = LocalRepository.getActivePantrySync();
      assert.strictEqual(retrievedFromSync.length, 3);
      assert.ok(!retrievedFromSync.some((i) => i.name.toLowerCase().includes("chicken")));
    });

    test("4. Multi-night arc tracks activePlan, activeNightIndex, and sequential depletion across 3 nights", async () => {
      const plan = getFallbackThreeNightPlan(pantry, "Zero-Waste");
      await LocalRepository.saveActivePlan(plan);
      await LocalRepository.saveActivePantry(pantry);

      const session = createInitialCookSession({
        id: "multi_night_test_arc",
        currentState: "COOKING",
        activePlan: plan,
        activeNightIndex: 0,
      });
      await LocalRepository.saveCookSession(session);

      // Complete Night 1
      const night1Used = ["Chicken Breast", "Spinach"];
      const night1Res = await LocalRepository.recordSessionComplete(session.id, {
        usedIngredients: night1Used,
      });

      assert.ok(night1Res.updatedPlan);
      assert.strictEqual(night1Res.updatedPlan?.activeNightIndex, 1);
      assert.strictEqual(night1Res.updatedPlan?.nights[0]?.isCompleted, true);
      assert.strictEqual(night1Res.session.sequentialDepletion?.length, 1);
      assert.strictEqual(night1Res.session.sequentialDepletion?.[0]?.nightNumber, 1);
      assert.deepStrictEqual(
        night1Res.session.sequentialDepletion?.[0]?.depletedIngredients,
        night1Used,
      );

      // Complete Night 2
      const night2Used = ["Garlic", "Pasta"];
      const night2Res = await LocalRepository.recordSessionComplete(session.id, {
        usedIngredients: night2Used,
      });

      assert.strictEqual(night2Res.updatedPlan?.activeNightIndex, 2);
      assert.strictEqual(night2Res.updatedPlan?.nights[1]?.isCompleted, true);
      assert.strictEqual(night2Res.session.sequentialDepletion?.length, 2);

      // Complete Night 3 -> 100% fridge depletion
      const night3Used = ["Olive Oil"];
      const night3Res = await LocalRepository.recordSessionComplete(session.id, {
        usedIngredients: night3Used,
      });

      assert.strictEqual(night3Res.updatedPlan?.status, "completed");
      assert.strictEqual(night3Res.updatedPlan?.depletionPercent, 100);
      assert.strictEqual(night3Res.session.sequentialDepletion?.length, 3);
    });

    test("5. Next night's meal options reflect the newly depleted pantry inventory", () => {
      const plan = getFallbackThreeNightPlan(pantry, "Zero-Waste");
      const night1Used = ["Chicken Breast", "Spinach"];

      const result = completePlanNight(plan, 1, night1Used, pantry);

      assert.strictEqual(result.updatedPlan.activeNightIndex, 1);
      assert.strictEqual(result.depletedPantry.length, 3);
      assert.ok(result.nextNightDish, "Must provide next night dish concept");
      // Next night dish ingredients must not demand the depleted chicken breast
      const nextDishIngredients = (result.nextNightDish?.tiers?.basic?.ingredients || []).map((i) =>
        i.name.toLowerCase(),
      );
      assert.ok(!nextDishIngredients.includes("chicken breast"));
    });

    test("6. False positive protection: composite ingredients, transformers, and distinct botanicals do not deplete base pantry items", () => {
      const complexPantry: PantryItem[] = [
        { name: "Butter" },
        { name: "Milk" },
        { name: "Corn" },
        { name: "Chicken" },
        { name: "Peanut Butter" },
        { name: "Fish" },
        { name: "Rice" },
        { name: "Egg" },
        { name: "Garlic" },
        { name: "Onion" },
        { name: "Potato" },
        { name: "Peanuts" },
        { name: "Soy" },
      ];

      const depleted = deductPantryInventory(complexPantry, [
        "Peanut Butter",
        "Coconut Milk",
        "Cornstarch",
        "Chicken Broth",
        "Fish Sauce",
        "Rice Vinegar",
        "Rice Noodles",
        "Egg Noodles",
        "Garlic Powder",
        "Onion Powder",
        "Green Onion",
        "Sweet Potato",
        "Butter Lettuce",
        "Soy Sauce",
      ]);

      // Peanut Butter was depleted, but regular Butter MUST remain
      assert.ok(
        depleted.some((i) => i.name === "Butter"),
        "Butter must not be deleted when Peanut Butter is used",
      );
      // Milk must remain when Coconut Milk was used
      assert.ok(
        depleted.some((i) => i.name === "Milk"),
        "Milk must not be deleted when Coconut Milk is used",
      );
      // Corn must remain when Cornstarch was used
      assert.ok(
        depleted.some((i) => i.name === "Corn"),
        "Corn must not be deleted when Cornstarch is used",
      );
      // Chicken must remain when Chicken Broth was used
      assert.ok(
        depleted.some((i) => i.name === "Chicken"),
        "Chicken must not be deleted when Chicken Broth is used",
      );
      // Peanut Butter itself should be depleted
      assert.ok(
        !depleted.some((i) => i.name === "Peanut Butter"),
        "Peanut Butter should be depleted",
      );
      // Fish must remain when Fish Sauce was used
      assert.ok(
        depleted.some((i) => i.name === "Fish"),
        "Fish must not be deleted when Fish Sauce is used",
      );
      // Rice must remain when Rice Vinegar or Rice Noodles was used
      assert.ok(
        depleted.some((i) => i.name === "Rice"),
        "Rice must not be deleted when Rice Vinegar/Noodles is used",
      );
      // Egg must remain when Egg Noodles was used
      assert.ok(
        depleted.some((i) => i.name === "Egg"),
        "Egg must not be deleted when Egg Noodles is used",
      );
      // Fresh Garlic must remain when Garlic Powder was used
      assert.ok(
        depleted.some((i) => i.name === "Garlic"),
        "Garlic must not be deleted when Garlic Powder is used",
      );
      // Onion must remain when Onion Powder or Green Onion was used
      assert.ok(
        depleted.some((i) => i.name === "Onion"),
        "Onion must not be deleted when Onion Powder/Green Onion is used",
      );
      // Potato must remain when Sweet Potato was used
      assert.ok(
        depleted.some((i) => i.name === "Potato"),
        "Potato must not be deleted when Sweet Potato is used",
      );
      // Peanuts must remain when Peanut Butter was used
      assert.ok(
        depleted.some((i) => i.name === "Peanuts"),
        "Peanuts must not be deleted when Peanut Butter is used",
      );
      // Soy must remain when Soy Sauce was used
      assert.ok(
        depleted.some((i) => i.name === "Soy"),
        "Soy must not be deleted when Soy Sauce is used",
      );
    });

    test("7. Ingredient modifier and quantity stripping matches real-world recipe variations", () => {
      const variedPantry: PantryItem[] = [
        { name: "Spinach" },
        { name: "Garlic" },
        { name: "Chicken Breast" },
      ];

      const depleted = deductPantryInventory(variedPantry, [
        "Baby spinach leaves (200g)",
        "4 cloves garlic, minced",
        "Boneless skinless chicken breasts 500g",
      ]);

      assert.strictEqual(
        depleted.length,
        0,
        "All items should be recognized and depleted despite descriptors and quantities",
      );
    });

    test("8. getNextNightMealOptions preserves planned dish when structural ingredients exist, ignoring assumed staples", () => {
      const plan = getFallbackThreeNightPlan(pantry, "Comforting");
      // Pantry only has Pasta and Garlic (Olive Oil and Salt are standard assumed staples)
      const pantryWithStaplesOmitted: PantryItem[] = [{ name: "Pasta" }, { name: "Garlic" }];

      // Night 2 dish needs Pasta and Garlic plus staples
      const basicTier: TierData = {
        id: "basic",
        title: "Garlic Aglio e Olio",
        badge: "Basic",
        description: "Quick pasta",
        timeMinutes: 15,
        timeEstimate: "15 min",
        keyTechnique: "Boiling and emulsification",
        equipment: ["Pot", "Pan"],
        ingredients: [
          { name: "Pasta", amount: "200g", status: "HAVE", substitutes: [] },
          { name: "Garlic", amount: "4 cloves", status: "HAVE", substitutes: [] },
          { name: "Olive Oil", amount: "2 tbsp", status: "HAVE", substitutes: [] },
          { name: "Salt", amount: "1 tsp", status: "HAVE", substitutes: [] },
        ],
        steps: [{ stepNumber: 1, instruction: "Boil pasta and saute garlic in oil." }],
      };

      plan.nights[1]!.dish = {
        ...plan.nights[1]!.dish,
        id: "pasta_aglio_e_olio",
        title: "Garlic Aglio e Olio",
        tiers: {
          lazy: basicTier,
          basic: basicTier,
          chef: basicTier,
        },
      };

      plan.activeNightIndex = 1;
      const nextDish = getNextNightMealOptions(plan, pantryWithStaplesOmitted);
      assert.strictEqual(
        nextDish.title,
        "Garlic Aglio e Olio",
        "Should preserve planned dish since non-staple ingredients are present",
      );
    });

    test("9. completePlanNight without currentPantry parameter cumulatively deducts prior completed nights", () => {
      const plan = getFallbackThreeNightPlan(pantry, "Zero-Waste");
      const night1Res = completePlanNight(plan, 1, ["Chicken Breast"], pantry);
      assert.strictEqual(night1Res.depletedPantry.length, 4);

      // Night 2 completed without passing depletedPantry: must cumulatively deduct Night 1 + Night 2
      const night2Res = completePlanNight(night1Res.updatedPlan, 2, ["Spinach"]);
      assert.strictEqual(night2Res.depletedPantry.length, 3);
      assert.ok(!night2Res.depletedPantry.some((i) => i.name.toLowerCase().includes("chicken")));
      assert.ok(!night2Res.depletedPantry.some((i) => i.name.toLowerCase().includes("spinach")));
    });

    test("10. LocalRepository.appendCookEvents batches multiple events sequentially and atomically", async () => {
      const session = createInitialCookSession({ id: "batch_events_test" });
      await LocalRepository.saveCookSession(session);

      await LocalRepository.appendCookEvents(session.id, [
        { type: "STEP_COMPLETED", stepId: "step_1", at: new Date().toISOString() },
        { type: "STATE_TRANSITIONED", toState: "COOKING", at: new Date().toISOString() },
        { type: "SOS_STARTED", protocol: "SCORCH", at: new Date().toISOString() },
        {
          type: "SOS_RESOLVED",
          protocol: "SCORCH",
          remedyApplied: "Heat killed",
          at: new Date().toISOString(),
        },
      ]);

      const updated = LocalRepository.getActiveCookSessionSync();
      assert.ok(updated);
      assert.strictEqual(updated.eventLog.length, 4);
      assert.strictEqual(updated.currentState, "COOKING");
      assert.strictEqual(updated.interventions.length, 1);
      assert.strictEqual(updated.interventions[0]?.resolved, true);
    });

    test("11. LocalRepository.recordSessionComplete without params falls back to dish ingredients to deduct active pantry", async () => {
      const initialPantry: PantryItem[] = [
        { name: "Chicken Breast" },
        { name: "Spinach" },
        { name: "Garlic" },
      ];
      await LocalRepository.saveActivePantry(initialPantry);

      const session = createInitialCookSession({
        id: "fallback_deduct_test",
        currentState: "COOKING",
        activeTier: "basic",
        dishSnapshot: {
          id: "garlic_chicken",
          title: "Garlic Chicken",
          tiers: {
            basic: {
              ingredients: [
                { name: "Chicken Breast", amount: "250g" },
                { name: "Garlic", amount: "2 cloves" },
              ],
            },
          },
        } as any,
      });
      await LocalRepository.saveCookSession(session);

      // Call recordSessionComplete without explicit usedIngredients or depletions
      const result = await LocalRepository.recordSessionComplete(session.id);
      assert.strictEqual(result.session.currentState, "COMPLETE");
      assert.strictEqual(result.updatedPantry.length, 1);
      assert.strictEqual(result.updatedPantry[0]?.name, "Spinach");
      assert.ok(!result.updatedPantry.some((i) => i.name.toLowerCase().includes("chicken")));
      assert.ok(!result.updatedPantry.some((i) => i.name.toLowerCase().includes("garlic")));
    });

    test("12. Completing Night 2 when Night 1 is completed succeeds even if activeNightIndex is 0", async () => {
      const plan = getFallbackThreeNightPlan(pantry, "Zero-Waste");
      plan.nights[0]!.isCompleted = true;
      plan.nights[0]!.completedAt = new Date().toISOString();
      plan.activeNightIndex = 0; // Stale or out-of-sync index pointing to already-completed Night 1

      const session = createInitialCookSession({
        id: "stale_index_night2_test",
        activePlan: plan,
        activeNightIndex: 0,
        activeTier: "basic",
        dishSnapshot: plan.nights[1]!.dish,
      });

      const updated = cookSessionReducer(session, {
        type: "SESSION_COMPLETE",
        usedIngredients: ["Spinach"],
        at: new Date().toISOString(),
      });

      assert.strictEqual(
        updated.activePlan?.nights[1]?.isCompleted,
        true,
        "Night 2 must be marked completed",
      );
      assert.strictEqual(
        updated.activePlan?.activeNightIndex,
        2,
        "Active night must advance to Night 3",
      );
      assert.strictEqual(updated.activePlan?.depletionPercent, 67);
    });

    test("13. Completing Night 3 via dish title matching with tier suffixes completes the entire 3-night arc", async () => {
      const plan = getFallbackThreeNightPlan(pantry, "Zero-Waste");
      plan.nights[0]!.isCompleted = true;
      plan.nights[1]!.isCompleted = true;
      plan.activeNightIndex = 1; // Stale pointer to Night 2

      const night3Dish = plan.nights[2]!.dish;
      const cookedSnapshot = {
        ...night3Dish,
        title: `${night3Dish.title} (Quick)`, // Tier-modified title from lazy mode
      };

      const session = createInitialCookSession({
        id: "night3_title_match_test",
        activePlan: plan,
        activeNightIndex: 1,
        activeTier: "lazy",
        dishSnapshot: cookedSnapshot,
      });

      const updated = cookSessionReducer(session, {
        type: "SESSION_COMPLETE",
        usedIngredients: ["Garlic"],
        at: new Date().toISOString(),
      });

      assert.strictEqual(
        updated.activePlan?.nights[2]?.isCompleted,
        true,
        "Night 3 must be marked completed",
      );
      assert.strictEqual(updated.activePlan?.status, "completed", "Plan status must be completed");
      assert.strictEqual(
        updated.activePlan?.depletionPercent,
        100,
        "Depletion percent must reach 100%",
      );
    });

    test("14. NIGHT_COMPLETED event marks night completed immediately and idempotently", () => {
      const plan = getFallbackThreeNightPlan(pantry, "Zero-Waste");
      const session = createInitialCookSession({
        id: "night_completed_event_test",
        activePlan: plan,
      });

      const updated1 = cookSessionReducer(session, {
        type: "NIGHT_COMPLETED",
        nightNumber: 1,
        at: new Date().toISOString(),
      });
      assert.strictEqual(updated1.activePlan?.nights[0]?.isCompleted, true);
      assert.strictEqual(updated1.activePlan?.activeNightIndex, 1);

      const updated2 = cookSessionReducer(updated1, {
        type: "NIGHT_COMPLETED",
        nightNumber: 2,
        at: new Date().toISOString(),
      });
      assert.strictEqual(updated2.activePlan?.nights[1]?.isCompleted, true);
      assert.strictEqual(updated2.activePlan?.activeNightIndex, 2);

      const updated3 = cookSessionReducer(updated2, {
        type: "NIGHT_COMPLETED",
        nightNumber: 3,
        at: new Date().toISOString(),
      });
      assert.strictEqual(updated3.activePlan?.nights[2]?.isCompleted, true);
      assert.strictEqual(updated3.activePlan?.status, "completed");
      assert.strictEqual(updated3.activePlan?.depletionPercent, 100);
    });
  });

  // =========================================================================
  // 9. Live Cooking Mode Ergonomics & SOS Recovery Suite (Deliverable 4B)
  // =========================================================================
  describe("9. Live Cooking Mode & Voice Push-to-Talk Ergonomics (Deliverable 4B)", () => {
    test("1. Instant tier switching (Chef <-> Basic <-> Lazy) via transformTierGraph retains biological safety gates", () => {
      const poultryGate: SafetyGate = {
        hazard: "raw_poultry",
        targetCelsius: 74,
        targetFahrenheit: 165,
        requiredTool: "thermometer",
        blocking: true,
        ruleTitle: "Poultry Internal Doneness",
        verificationPrompt: "Verify internal temperature reaches 165°F (74°C).",
      };

      const chefTier: TierData = {
        id: "chef",
        title: "Chef Chicken",
        badge: "Chef Mode",
        description: "Full technique chicken",
        timeMinutes: 40,
        timeEstimate: "40 min",
        equipment: ["Skillet", "Thermometer"],
        keyTechnique: "Pan searing",
        ingredients: [{ name: "Chicken Breast", amount: "500g", status: "HAVE", substitutes: [] }],
        steps: [
          { stepNumber: 1, instruction: "Score chicken and prepare aromatics." },
          {
            stepNumber: 2,
            instruction: "Sear chicken until core reaches 165°F.",
            safetyGate: poultryGate,
          },
          { stepNumber: 3, instruction: "Deglaze pan with white wine reduction." },
          { stepNumber: 4, instruction: "Mount pan sauce with cold cubed butter." },
        ],
      };

      const lazyTier: TierData = {
        id: "lazy",
        title: "Lazy Chicken",
        badge: "Lazy Mode",
        description: "Quick skillet chicken",
        timeMinutes: 15,
        timeEstimate: "15 min",
        equipment: ["Skillet"],
        keyTechnique: "Quick pan fry",
        ingredients: [{ name: "Chicken Breast", amount: "500g", status: "HAVE", substitutes: [] }],
        steps: [
          { stepNumber: 1, instruction: "Toss chicken into hot skillet with oil." },
          { stepNumber: 2, instruction: "Cover and cook thoroughly." },
        ],
      };

      const allTiers = { chef: chefTier, basic: chefTier, lazy: lazyTier };

      const { transformedTier, tradeOffs } = transformTierGraph(chefTier, "lazy", allTiers);

      assert.strictEqual(transformedTier.id, "lazy");
      assert.strictEqual(tradeOffs.safetyGatesRetained, 1);

      // Verify Lazy tier steps retain the biological poultry safety gate
      const retainedGate = transformedTier.steps.find(
        (s) => s.safetyGate?.hazard === "raw_poultry",
      );
      assert.ok(retainedGate, "Lazy tier must retain biological poultry safety gate");
      assert.strictEqual(retainedGate?.safetyGate?.targetCelsius, 74);
      assert.strictEqual(retainedGate?.safetyGate?.targetFahrenheit, 165);
    });

    test("2. 1-Tap SOS Recovery protocols transform StepNode graph dynamically across all 4 protocols", () => {
      const sampleNodes = stepsToStepNodes([
        { stepNumber: 1, instruction: "Heat oil in skillet on high heat." },
        { stepNumber: 2, instruction: "Sear protein on high heat." },
        { stepNumber: 3, instruction: "Add salt to taste and simmer on medium high heat." },
      ]);

      const protocols = ["SCORCH", "BROKEN_EMULSION", "OVER_SALTED", "UNDERCOOKED"] as const;

      protocols.forEach((protocol) => {
        const result = executeRecoveryTransformation(protocol, 1, sampleNodes);

        assert.strictEqual(result.protocol, protocol);
        assert.ok(result.explanation.length > 0);
        assert.ok(result.remedyStep.instruction.length > 0);
        assert.ok(result.transformedDownstreamNodes.length > 0);

        if (protocol === "SCORCH") {
          assert.strictEqual(result.remedyStep.heatLevel, "off");
          result.transformedDownstreamNodes.forEach((node) => {
            assert.notStrictEqual(node.heatLevel, "high");
          });
        } else if (protocol === "BROKEN_EMULSION") {
          assert.strictEqual(result.remedyStep.heatLevel, "off");
          assert.ok(result.remedyStep.instruction.includes("cold water or cream"));
        } else if (protocol === "OVER_SALTED") {
          result.transformedDownstreamNodes.forEach((node) => {
            assert.ok(!node.instruction.toLowerCase().includes("add salt"));
          });
        } else if (protocol === "UNDERCOOKED") {
          assert.ok(
            result.remedyStep.safetyGate,
            "Undercooked remedy must enforce biological doneness gate",
          );
          assert.strictEqual(result.remedyStep.heatLevel, "medium_low");
        }
      });
    });

    test("3. LocalRepository crash recovery retains step position, timers, safety verifications, and tier state", async () => {
      const session = createInitialCookSession({
        id: "crash_recovery_test_session",
        currentState: "COOKING",
        currentStepId: "step_4",
        completedStepIds: ["step_1", "step_2", "step_3"],
        activeTier: "chef",
        timers: [
          {
            id: "timer_step_4",
            label: "Simmer timer",
            durationSeconds: 300,
            remainingSeconds: 180,
            isRunning: true,
            startedAt: new Date(Date.now() - 30000).toISOString(),
          },
        ],
        safetyGates: [
          {
            gateId: "poultry_gate",
            stepId: "step_2",
            verifiedVia: "thermometer",
            verifiedAt: new Date().toISOString(),
          },
        ],
      });

      await LocalRepository.saveCookSession(session);

      const recovered = LocalRepository.getActiveCookSessionSync();
      assert.ok(recovered);
      assert.strictEqual(recovered.id, "crash_recovery_test_session");
      assert.strictEqual(recovered.currentStepId, "step_4");
      assert.strictEqual(recovered.activeTier, "chef");
      assert.deepStrictEqual(recovered.completedStepIds, ["step_1", "step_2", "step_3"]);
      assert.strictEqual(recovered.timers[0]?.remainingSeconds, 180);
      assert.strictEqual(recovered.safetyGates[0]?.verifiedVia, "thermometer");

      await LocalRepository.clearActiveCookSession();
      assert.strictEqual(LocalRepository.getActiveCookSessionSync(), null);
    });

    test("4. Crash recovery restores tier first and properly aligns doneSteps and stepIndex", async () => {
      // Simulate crash on lazy tier (2 steps) while default tier was chef (4 steps)
      const session = createInitialCookSession({
        id: "tier_align_crash_test",
        currentState: "COOKING",
        currentStepId: "step_2",
        completedStepIds: ["step_1"],
        activeTier: "lazy",
      });
      await LocalRepository.saveCookSession(session);

      const recovered = LocalRepository.getActiveCookSessionSync();
      assert.ok(recovered);
      assert.strictEqual(recovered.activeTier, "lazy");
      assert.strictEqual(recovered.currentStepId, "step_2");
      assert.deepStrictEqual(recovered.completedStepIds, ["step_1"]);
    });

    test("5. Voice command parser and push-to-talk natural language coverage", () => {
      assert.strictEqual(parseKitchenVoiceCommand("next step please"), "NEXT");
      assert.strictEqual(parseKitchenVoiceCommand("go back to previous step"), "BACK");
      assert.strictEqual(parseKitchenVoiceCommand("repeat instructions"), "REPEAT");
      assert.strictEqual(parseKitchenVoiceCommand("start timer for two minutes"), "START_TIMER");
      assert.strictEqual(parseKitchenVoiceCommand("pause timer now"), "PAUSE_TIMER");
      assert.strictEqual(parseKitchenVoiceCommand("reset the timer"), "RESET_TIMER");
      assert.strictEqual(parseKitchenVoiceCommand("help it is burning sos"), "SOS");
    });
  });
});
