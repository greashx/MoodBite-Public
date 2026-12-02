/**
 * MoodBite Post-Recovery Engine & Graph Delta Hardening
 *
 * Implements deterministic SOS transformations for:
 * 1. Scorched Fond
 * 2. Broken Emulsion
 * 3. Over-Salted
 * 4. Undercooked Center
 *
 * Also implements Chef -> Basic -> Lazy graph delta transformations
 * with strict safety gate retention and trade-off metadata.
 */

import {
  StepNode,
  StepNodeHeat,
  StepNodeAction,
  CookingStep,
  TierData,
  TierId,
  SafetyGate,
  VerifiedIngredient,
  CookingTrackId,
  StepSensoryAnchor,
  StepRescueHook,
} from "./types";
import { annotateTierWithSafety } from "./foodSafety";
import { calculateTierNutrition } from "./nutritionCalculator";

export type RecoveryProtocol =
  "SCORCH" | "BROKEN_EMULSION" | "OVER_SALTED" | "UNDERCOOKED" | "UNDERCOOKED_CENTER";

export type ApplianceType = "air_fryer" | "oven" | "stovetop" | string;

/**
 * Normalizes equipment and appliance context into canonical appliance categories.
 */
export function normalizeAppliance(
  appliance?: string | null,
  stepOrText?: CookingStep | StepNode | string | null,
  equipment?: string[] | null,
): "air_fryer" | "oven" | "stovetop" {
  if (appliance) {
    const lower = appliance.toLowerCase();
    if (lower.includes("air") && (lower.includes("fry") || lower.includes("fryer"))) {
      return "air_fryer";
    }
    if (lower.includes("oven") || lower.includes("bake") || lower.includes("roast")) {
      return "oven";
    }
    if (
      lower.includes("stove") ||
      lower.includes("pan") ||
      lower.includes("skillet") ||
      lower.includes("pot") ||
      lower.includes("burner")
    ) {
      return "stovetop";
    }
  }

  if (equipment && equipment.length > 0) {
    for (const eq of equipment) {
      const lower = eq.toLowerCase();
      if (lower.includes("air") && (lower.includes("fry") || lower.includes("fryer"))) {
        return "air_fryer";
      }
      if (lower.includes("oven") || lower.includes("bake") || lower.includes("roast")) {
        return "oven";
      }
    }
  }

  if (stepOrText) {
    const stepObj =
      typeof stepOrText === "string"
        ? null
        : (stepOrText as { instruction?: string; track?: string; trackLabel?: string });
    const instruction = typeof stepOrText === "string" ? stepOrText : stepObj?.instruction || "";
    const lower = instruction.toLowerCase();
    const track = stepObj?.track;
    const trackLabel = (stepObj?.trackLabel || "").toLowerCase();

    if (trackLabel.includes("air fryer") || /\bair[\s-]?fr(y|ier|yer)\b/i.test(lower)) {
      return "air_fryer";
    }
    if (
      track === "oven" ||
      trackLabel.includes("oven") ||
      (/\b(bake|roast|broil|sheet pan|oven)\b/i.test(lower) && !lower.includes("stovetop"))
    ) {
      return "oven";
    }
  }

  return "stovetop";
}

export interface RecoveryTransformationResult {
  protocol: RecoveryProtocol;
  explanation: string;
  remedyStep: StepNode;
  transformedDownstreamNodes: StepNode[];
}

export interface TierGraphTransitionResult {
  transformedTier: TierData;
  tradeOffs: {
    minutesSaved: number;
    stepsCollapsed: number;
    safetyGatesRetained: number;
  };
}

const HEAT_LEVEL_ORDER: StepNodeHeat[] = [
  "off",
  "low",
  "medium_low",
  "medium",
  "medium_high",
  "high",
];

export function stepDownHeat(heat: StepNodeHeat): StepNodeHeat {
  const idx = HEAT_LEVEL_ORDER.indexOf(heat);
  if (idx <= 1) return "low";
  return HEAT_LEVEL_ORDER[idx - 1] || "low";
}

/**
 * Derives an action type from instruction text heuristics.
 */
function inferActionFromText(text: string): StepNodeAction {
  const lower = text.toLowerCase();
  if (/\b(sear|brown|crust)\b/.test(lower)) return "sear";
  if (/\b(saute|sauté|stir-fry|fry)\b/.test(lower)) return "saute";
  if (/\b(boil|bubble)\b/.test(lower)) return "boil";
  if (/\b(simmer|stew|braise)\b/.test(lower)) return "simmer";
  if (/\b(reduce|deglaze|evaporat)\b/.test(lower)) return "reduce";
  if (/\b(bake|roast|broil)\b/.test(lower)) return "bake";
  if (/\b(rest|cool|stand)\b/.test(lower)) return "rest";
  if (/\b(serve|plate|garnish|finish|toss)\b/.test(lower)) return "finish";
  return "prep";
}

/**
 * Derives heat level from instruction text heuristics.
 */
function inferHeatFromText(text: string): StepNodeHeat {
  const lower = text.toLowerCase();
  if (/\b(medium[\s-]high|med[\s-]high)\b/.test(lower)) return "medium_high";
  if (/\b(medium[\s-]low|med[\s-]low)\b/.test(lower)) return "medium_low";
  if (/\b(high heat|boil vigorously|crank heat)\b/.test(lower)) return "high";
  if (/\b(medium heat|med heat)\b/.test(lower)) return "medium";
  if (/\b(low heat|gentle simmer|bare simmer)\b/.test(lower)) return "low";
  if (/\b(off heat|remove from heat|kill heat|cool)\b/.test(lower)) return "off";
  return "medium";
}

/**
 * Strips salt additions, measurements, and bolded seasoning instructions.
 */
export function stripSaltFromInstruction(
  text: string,
  replacement: string = "skip salt, taste for balance",
): string {
  return text
    .replace(
      /\*\*\s*(\d+(\/\d+)?\s*(tsp|tbsp|pinch|g)?\s*)?salt(\s*(&|and)?\s*pepper)?(\s*to\s*taste)?\s*\*\*/gi,
      replacement,
    )
    .replace(
      /\b(season\s+with\s+salt|add\s+salt|salt\s+to\s+taste|stir\s+in\s+salt|1\s*tsp\s*salt|1\/2\s*tsp\s*salt|extra\s*salt)\b/gi,
      replacement,
    )
    .replace(/\b\d+(\/\d+)?\s*(tsp|tbsp|pinch)\s+salt\b/gi, replacement);
}

export function synthesizeStepSensoryAnchors(
  stepOrText: CookingStep | string,
): StepSensoryAnchor[] {
  const stepObj = typeof stepOrText === "string" ? null : stepOrText;
  const instruction = typeof stepOrText === "string" ? stepOrText : stepOrText.instruction || "";
  if (stepObj?.sensoryAnchors && stepObj.sensoryAnchors.length > 0) return stepObj.sensoryAnchors;
  const anchors: StepSensoryAnchor[] = [];
  const text = instruction.toLowerCase();

  if (/\b(sear|brown|sizzle|fry|saute)\b/.test(text)) {
    anchors.push({
      type: "acoustic",
      anchorText:
        "Vigorous sizzle quietens into a steady, rhythmic hiss as surface moisture evaporates.",
      targetBenchmark: "Steady hiss, no quiet steaming",
    });
    anchors.push({
      type: "visual",
      anchorText:
        "Rim turns golden-amber; pan surface develops deep caramelized fond without acrid char.",
      targetBenchmark: "Deep mahogany crust",
    });
    anchors.push({
      type: "tactile",
      anchorText: "Surface yields firm resistance with slight spring back under spatula.",
      targetBenchmark: "Firm spring back",
    });
  } else if (/\b(simmer|reduce|sauce|bubble|thicken)\b/.test(text)) {
    anchors.push({
      type: "tactile",
      anchorText: "Wooden spoon leaves a clear 2-second wake across pan base before sauce refills.",
      targetBenchmark: "Nappe consistency coats spoon back",
    });
    anchors.push({
      type: "acoustic",
      anchorText: "Rapid bubbling slows into deep, glossy, intermittent pop bubbles.",
      targetBenchmark: "Glossy gentle bubbling",
    });
    anchors.push({
      type: "visual",
      anchorText: "Sauce develops glossy sheen and clings to protein surface.",
      targetBenchmark: "Mirror-gloss glaze",
    });
  } else if (
    /\b(pasta|spaghetti|penne|rigatoni|fettuccine|linguine|macaroni|noodles?|udon|ramen|soba|gnocchi|orzo|al dente)\b/.test(
      text,
    )
  ) {
    anchors.push({
      type: "visual",
      anchorText:
        "Rolling boil with active convection; starch becomes tender with slight al dente core.",
      targetBenchmark: "Al dente resistance",
    });
    anchors.push({
      type: "tactile",
      anchorText: "Pliable with subtle central chew upon bite test.",
      targetBenchmark: "Toothsome al dente",
    });
  } else if (/\b(rice|quinoa|couscous|farro|barley|oats|grain|polenta|grits)\b/.test(text)) {
    anchors.push({
      type: "visual",
      anchorText:
        "Surface liquid fully absorbed with small steam vents; grains look plump and separate.",
      targetBenchmark: "Steam-absorbed grains",
    });
    anchors.push({
      type: "tactile",
      anchorText: "Grains yield softly between fingers with zero chalky center.",
      targetBenchmark: "Tender, fluffy grains",
    });
  } else if (/\b(boil|steam|parboil|potato|potatoes|sweet potato|tuber)\b/.test(text)) {
    anchors.push({
      type: "visual",
      anchorText: "Steady simmer or active steam; edges soften slightly while holding shape.",
      targetBenchmark: "Evenly softened exterior",
    });
    anchors.push({
      type: "tactile",
      anchorText:
        "Fork or paring knife slides effortlessly into the center with zero chalky resistance.",
      targetBenchmark: "Fork-tender core",
    });
  } else {
    anchors.push({
      type: "visual",
      anchorText: "Uniform prep cuts; vibrant, fresh aromatic release.",
      targetBenchmark: "Even prep texture",
    });
  }

  return anchors;
}

export function synthesizeRescueHooks(
  stepOrText: CookingStep | string,
  action?: StepNodeAction,
  heatLevel?: StepNodeHeat,
  appliance?: ApplianceType,
): StepRescueHook[] {
  const step: Partial<CookingStep> & { instruction?: string } =
    typeof stepOrText === "string" ? { instruction: stepOrText } : stepOrText;
  const resolvedAppliance = normalizeAppliance(
    appliance,
    typeof stepOrText === "string" ? stepOrText : stepOrText,
  );

  if (step.rescueHooks && step.rescueHooks.length > 0) {
    const hasStovetopOnly = step.rescueHooks.some((h: StepRescueHook) =>
      /skillet|burner|pan_smoking/i.test(h.trigger + " " + h.action),
    );
    if (!((resolvedAppliance === "air_fryer" || resolvedAppliance === "oven") && hasStovetopOnly)) {
      return step.rescueHooks;
    }
  }

  const act = action || inferActionFromText(step.instruction || "");
  const heat = heatLevel || inferHeatFromText(step.instruction || "");
  const hooks: StepRescueHook[] = [];
  const text = (step.instruction || "").toLowerCase();

  if (resolvedAppliance === "air_fryer") {
    hooks.push({
      trigger: "white_smoke",
      action: "White Smoke: Drain excess oil from drip tray or place bread slice under basket.",
    });
    hooks.push({
      trigger: "surface_sticking",
      action: "Sticking: Let basket rest 30s before lifting.",
    });
  } else if (resolvedAppliance === "oven") {
    hooks.push({
      trigger: "oven_smoking",
      action: "Oven Smoking: Place rimmed sheet on bottom rack.",
    });
    hooks.push({
      trigger: "surface_sticking",
      action: "Sticking: Rest on wire rack 2 minutes.",
    });
  } else {
    if (
      act === "sear" ||
      heat === "high" ||
      heat === "medium_high" ||
      /\b(sear|brown|fry)\b/.test(text)
    ) {
      hooks.push({
        trigger: "pan_smoking",
        action: "Slide skillet off burner immediately; drop dial to medium before returning.",
      });
      hooks.push({
        trigger: "surface_sticking",
        action:
          "Do not force tongs! Wait 45-60s for Maillard fond to naturally release from the pan.",
      });
    } else if (act === "reduce" || /\b(sauce|reduce|simmer)\b/.test(text)) {
      hooks.push({
        trigger: "sauce_too_thick",
        action: "Whisk in 2 tbsp warm water or stock off heat to restore silky viscosity.",
      });
      hooks.push({
        trigger: "sauce_splitting",
        action:
          "Pull off heat; vigorously whisk in 1 tbsp cold water or butter cube to re-emulsify.",
      });
    }
  }

  return hooks;
}

/**
 * Converts legacy CookingStep[] into typed executable StepNode[] graph with concurrent tracks.
 */
export function stepsToStepNodes(
  steps: CookingStep[],
  ingredients: VerifiedIngredient[] = [],
  equipment?: string[],
  appliance?: ApplianceType,
): StepNode[] {
  const nodes = steps.map((step, idx) => {
    const action = inferActionFromText(step.instruction);
    const heatLevel = inferHeatFromText(step.instruction);

    const isSecondaryPot = /\b(separate|second pan|saucepan|small pot|pot of salted water)\b/i.test(
      step.instruction,
    );

    const track: CookingTrackId =
      step.track ||
      (isSecondaryPot
        ? "burner_2"
        : action === "prep" ||
            (idx === 0 && /\b(chop|slice|dice|mise|rinse|prep)\b/i.test(step.instruction))
          ? "prep"
          : /\b(oven|bake|roast)\b/i.test(step.instruction)
            ? "oven"
            : action === "finish" ||
                action === "rest" ||
                /\b(plate|serve|rest|assemble|garnish)\b/i.test(step.instruction)
              ? "assembly"
              : "burner_1");

    if (!step.track) {
      step.track = track;
    }

    const isAirFryer = /\bair[\s-]?fr(y|ier|yer)\b/i.test(step.instruction);
    const isMicrowave = /\bmicrowave\b/i.test(step.instruction);
    const isInstantPot = /\b(instant pot|pressure cook(er)?)\b/i.test(step.instruction);
    const isSlowCooker = /\b(slow cook(er)?|crockpot)\b/i.test(step.instruction);

    const defaultTrackLabel =
      track === "prep"
        ? "Prep & Mise en Place"
        : track === "burner_2"
          ? "Stovetop 2 (Sauce / Side)"
          : track === "oven"
            ? "Oven"
            : track === "assembly"
              ? "Plating & Assembly"
              : isAirFryer
                ? "Air Fryer (Main Cook)"
                : isMicrowave
                  ? "Microwave"
                  : isInstantPot
                    ? "Instant Pot (Main Cook)"
                    : isSlowCooker
                      ? "Slow Cooker (Main Cook)"
                      : "Stovetop 1 (Main Cook)";

    const trackLabel =
      step.trackLabel && step.trackLabel !== "Stovetop 1 (Main Cook)"
        ? step.trackLabel
        : defaultTrackLabel;

    const sensoryAnchors = synthesizeStepSensoryAnchors(step);
    const resolvedAppliance = normalizeAppliance(appliance, step, equipment);
    const rescueHooks = synthesizeRescueHooks(step, action, heatLevel, resolvedAppliance);

    // Heuristically map ingredient inputs mentioned in step
    const matchedInputs = ingredients
      .filter((ing) => step.instruction.toLowerCase().includes(ing.name.toLowerCase()))
      .map((ing) => ({
        name: ing.name,
        amount: ing.amount,
        critical: ing.status === "HAVE" || ing.status === "ASSUMED_STAPLE",
      }));

    return {
      id: `step_node_${step.stepNumber || idx + 1}`,
      action,
      instruction: step.instruction,
      inputs: matchedInputs,
      stateChanges: [
        {
          target: "dish_state",
          delta: `Step ${step.stepNumber || idx + 1} executed`,
        },
      ],
      timeSeconds: step.timerSeconds || undefined,
      heatLevel,
      sensoryCue: step.sensoryCue
        ? {
            type: step.sensoryCue.type,
            cueText: step.sensoryCue.cueText,
          }
        : undefined,
      safetyGate: step.safetyGate,
      track,
      trackLabel,
      parallelWith: step.parallelWith,
      dependsOn: step.dependsOn,
      whileWaitingTasks: step.whileWaitingTasks,
      isRolloverReserve: step.isRolloverReserve,
      sensoryAnchors,
      rescueHooks,
      isSosRemedy: step.isSosRemedy,
      sosProtocol: step.sosProtocol,
      sosExplanation: step.sosExplanation,
    };
  });

  // Infer parallel tracks if not explicitly defined: steps running on distinct burners concurrently
  const burnerNodes = nodes.filter(
    (n) => (n.track === "burner_1" || n.track === "burner_2") && n.timeSeconds && n.timeSeconds > 0,
  );
  if (burnerNodes.length >= 2) {
    for (const bNode of burnerNodes) {
      if (!bNode.parallelWith || bNode.parallelWith.length === 0) {
        const others = burnerNodes
          .filter((o) => o.id !== bNode.id && o.track !== bNode.track)
          .map((o) => String(o.id.replace("step_node_", "")))
          .filter((s) => s.length > 0);
        if (others.length > 0) {
          bNode.parallelWith = others;
        }
      }
    }
  }

  return nodes;
}

/**
 * Converts StepNode[] graph back into CookingStep[].
 */
export function stepNodesToSteps(nodes: StepNode[]): CookingStep[] {
  return nodes.map((node, idx) => ({
    stepNumber: idx + 1,
    instruction: node.instruction,
    timerSeconds: node.timeSeconds || null,
    sensoryCue: node.sensoryCue
      ? {
          type: node.sensoryCue.type,
          cueText: node.sensoryCue.cueText,
        }
      : undefined,
    safetyGate: node.safetyGate,
    track: node.track,
    trackLabel: node.trackLabel,
    parallelWith: node.parallelWith,
    dependsOn: node.dependsOn,
    whileWaitingTasks: node.whileWaitingTasks,
    isRolloverReserve: node.isRolloverReserve,
    sensoryAnchors: node.sensoryAnchors,
    rescueHooks: node.rescueHooks,
    isSosRemedy: node.isSosRemedy,
    sosProtocol: node.sosProtocol,
    sosExplanation: node.sosExplanation,
  }));
}

/**
 * Executes deterministic recovery transformations on downstream step graph.
 */
export function executeRecoveryTransformation(
  protocol: RecoveryProtocol,
  activeStepIndex: number,
  stepNodes: StepNode[],
  appliance?: ApplianceType,
): RecoveryTransformationResult {
  const downstream = stepNodes.slice(activeStepIndex + 1);
  const activeNode = stepNodes[activeStepIndex];
  const resolvedAppliance = normalizeAppliance(appliance, activeNode);

  switch (protocol) {
    case "SCORCH": {
      let instruction: string;
      let explanation: string;
      let heatLevel: StepNodeHeat = "off";
      let action: StepNodeAction = "prep";
      let sensoryCueText: string;

      if (resolvedAppliance === "air_fryer") {
        instruction =
          "Pause air fryer immediately. Pull out basket, discard scorched parchment/crumbs, and lower cooking temp by 20°C (35°F).";
        explanation =
          "Air fryer paused and temperature lowered by 20°C (35°F). Discarded scorched crumbs to protect flavor.";
        heatLevel = "medium_low";
        action = "prep";
        sensoryCueText = "Inspect basket to ensure all blackened parchment and crumbs are cleared.";
      } else if (resolvedAppliance === "oven") {
        instruction =
          "Reduce oven temp by 25°F (15°C) and tent loosely with aluminum foil to shield the surface from direct top heat.";
        explanation =
          "Oven temperature reduced by 25°F (15°C) and surface tented with foil to prevent further scorching.";
        heatLevel = "medium_low";
        action = "bake";
        sensoryCueText =
          "Foil tent creates a reflective heat shield preventing further surface browning.";
      } else {
        instruction =
          "Kill heat immediately. Decant clean unburned liquid and aromatics into a fresh pan, leaving the scorched fond behind.";
        explanation =
          "We decanted the clean broth and removed the scorched bits. Simmering on low for 3 additional minutes; skipping extra salt.";
        heatLevel = "off";
        action = "prep";
        sensoryCueText = "Inspect liquid to ensure no blackened specks remain.";
      }

      const remedyStep: StepNode = {
        id: `sos_remedy_${Date.now()}`,
        action,
        instruction,
        inputs: [],
        stateChanges: [{ target: "fond", delta: "scorched bits discarded" }],
        timeSeconds: 180,
        heatLevel,
        sensoryCue: {
          type: "sight",
          cueText: sensoryCueText,
        },
        ...(activeNode?.safetyGate ? { safetyGate: activeNode.safetyGate } : {}),
        isSosRemedy: true,
        sosProtocol: protocol,
        sosExplanation: explanation,
      };

      const transformedDownstreamNodes = downstream.map((node) => {
        // Lower heat by 1 notch and cap at medium
        const lowered = stepDownHeat(node.heatLevel);
        const cappedHeat = lowered === "high" || lowered === "medium_high" ? "medium" : lowered;

        // Strip salt additions
        const instructionNoSalt = stripSaltFromInstruction(
          node.instruction,
          "taste first without adding more salt",
        );

        return {
          ...node,
          heatLevel: cappedHeat,
          instruction: instructionNoSalt,
        };
      });

      return {
        protocol,
        explanation,
        remedyStep,
        transformedDownstreamNodes,
      };
    }

    case "BROKEN_EMULSION": {
      let instruction: string;
      let explanation: string;

      if (resolvedAppliance === "air_fryer") {
        instruction =
          "Carefully pull basket out. Transfer sauce to a warm bowl, whisk in 1 tbsp cold water or cream vigorously for 60 seconds until emulsion tightens.";
        explanation =
          "Emulsion reset: removed from air fryer basket, whisked with cold liquid until glossy and stable.";
      } else if (resolvedAppliance === "oven") {
        instruction =
          "Remove dish from oven. Transfer sauce to a warm bowl, whisk in 1 tbsp cold water or cream vigorously for 60 seconds until emulsion tightens.";
        explanation =
          "Emulsion reset: removed from oven, cooled off-heat and whisked with cold liquid until glossy and stable.";
      } else {
        instruction =
          "Pull pan completely off heat. Whisk in 1 tbsp cold water or cream vigorously for 60 seconds until emulsion tightens.";
        explanation =
          "Emulsion reset: cooled down and whisked with cold liquid. Keeping heat on gentle low to maintain sauce stability.";
      }

      const remedyStep: StepNode = {
        id: `sos_remedy_${Date.now()}`,
        action: "saute",
        instruction,
        inputs: [{ name: "Cold Water or Cream", amount: "1 tbsp", critical: true }],
        stateChanges: [{ target: "emulsion", delta: "re-stabilized via thermal reset" }],
        timeSeconds: 60,
        heatLevel: "off",
        sensoryCue: {
          type: "sight",
          cueText:
            "Liquid will transition from separated oil droplets into a glossy, coherent sauce.",
        },
        ...(activeNode?.safetyGate ? { safetyGate: activeNode.safetyGate } : {}),
        isSosRemedy: true,
        sosProtocol: protocol,
        sosExplanation: explanation,
      };

      const transformedDownstreamNodes = downstream.map((node) => {
        // Prohibit high heat: cap at low or medium_low
        const safeHeat =
          node.heatLevel === "high" ||
          node.heatLevel === "medium_high" ||
          node.heatLevel === "medium"
            ? "medium_low"
            : node.heatLevel;

        return {
          ...node,
          heatLevel: safeHeat,
        };
      });

      return {
        protocol,
        explanation,
        remedyStep,
        transformedDownstreamNodes,
      };
    }

    case "OVER_SALTED": {
      const explanation =
        "Salt neutralized with fat/acid. Remaining salt steps have been automatically removed.";

      const remedyStep: StepNode = {
        id: `sos_remedy_${Date.now()}`,
        action: "simmer",
        instruction:
          "Neutralize sodium: add a squeeze of lemon juice, 2 tbsp cream, or 1 raw peeled potato wedge. Simmer gently.",
        inputs: [{ name: "Lemon juice or Cream", amount: "1-2 tbsp", critical: false }],
        stateChanges: [{ target: "salinity", delta: "attenuated via acid/fat buffering" }],
        timeSeconds: 240, // 4 mins
        heatLevel: "low",
        sensoryCue: {
          type: "touch",
          cueText: "Taste a small spoon: sharpness should round out into savory balance.",
        },
        ...(activeNode?.safetyGate ? { safetyGate: activeNode.safetyGate } : {}),
        isSosRemedy: true,
        sosProtocol: protocol,
        sosExplanation: explanation,
      };

      const transformedDownstreamNodes = downstream.map((node) => {
        // Strip future salt mentions completely
        const cleanedInstruction = stripSaltFromInstruction(
          node.instruction,
          "skip salt and balance with pepper or herbs",
        );

        const filteredInputs = node.inputs.filter(
          (input) => !input.name.toLowerCase().includes("salt"),
        );

        return {
          ...node,
          instruction: cleanedInstruction,
          inputs: filteredInputs,
        };
      });

      return {
        protocol,
        explanation,
        remedyStep,
        transformedDownstreamNodes,
      };
    }

    case "UNDERCOOKED":
    case "UNDERCOOKED_CENTER": {
      let instruction: string;
      let explanation: string;
      let timeSeconds: number;
      let action: StepNodeAction;
      let cueText: string;
      let conservativeAlt: string;

      if (resolvedAppliance === "air_fryer") {
        instruction =
          "Return basket to air fryer and lower temp to 160°C (325°F) for 3-4 minutes to cook through without charring the exterior.";
        explanation =
          "Air fryer lowered to 160°C (325°F) for 3-4 minutes to cook through without charring. Doneness gate remains mandatory before serving.";
        timeSeconds = 210;
        action = "bake";
        cueText = "Core reaches target doneness; exterior remains golden without over-browning.";
        conservativeAlt =
          "Air fry an additional 3-4 minutes at 160°C (325°F) until completely opaque.";
      } else if (resolvedAppliance === "oven") {
        instruction =
          "Tent pan loosely with foil and bake for 4-5 additional minutes until center reaches safe temperature.";
        explanation =
          "Tented pan loosely with foil in oven for 4-5 additional minutes to reach safe internal temperature. Doneness gate remains mandatory before serving.";
        timeSeconds = 270;
        action = "bake";
        cueText = "Center reaches safe temperature while foil tent protects crust.";
        conservativeAlt =
          "Bake an additional 4-5 minutes tented with foil until completely opaque.";
      } else {
        instruction =
          "Cover tightly with a lid or foil to trap convective steam. Cook for 3 additional minutes on medium-low.";
        explanation =
          "Trapping heat with a lid for 3 more minutes. Doneness gate remains mandatory before serving.";
        timeSeconds = 180;
        action = "simmer";
        cueText = "Meat should be completely firm and juices running clear with no pinkness.";
        conservativeAlt = "Simmer an additional 3 minutes covered until completely opaque.";
      }

      const existingGate =
        (activeNode?.safetyGate?.targetCelsius ? activeNode.safetyGate : undefined) ||
        stepNodes.find((n) => Boolean(n.safetyGate?.targetCelsius))?.safetyGate;

      const safetyGate: SafetyGate = existingGate
        ? {
            ...existingGate,
            conservativeAlternative: existingGate.conservativeAlternative || conservativeAlt,
          }
        : {
            hazard: "raw_poultry",
            targetFahrenheit: 165,
            targetCelsius: 74,
            requiredTool: "thermometer",
            blocking: true,
            ruleTitle: "Core Doneness Safety Gate",
            verificationPrompt: "Verify internal core reaches 165°F (74°C) or juices run clear.",
            conservativeAlternative: conservativeAlt,
          };

      const remedyStep: StepNode = {
        id: `sos_remedy_${Date.now()}`,
        action,
        instruction,
        inputs: [],
        stateChanges: [{ target: "core_temp", delta: "brought up via convective steam dome" }],
        timeSeconds,
        heatLevel: "medium_low",
        sensoryCue: {
          type: "sight",
          cueText,
        },
        safetyGate,
        isSosRemedy: true,
        sosProtocol: protocol,
        sosExplanation: explanation,
      };

      const transformedDownstreamNodes = downstream.map((node, idx) => {
        // Ensure the safety gate persists until serving
        if (idx === 0 && !node.safetyGate) {
          return {
            ...node,
            safetyGate,
          };
        }
        return node;
      });

      return {
        protocol,
        explanation,
        remedyStep,
        transformedDownstreamNodes,
      };
    }
  }
}

/**
 * Transforms a recipe graph between Chef -> Basic -> Lazy tiers.
 * Strictly guarantees that biological safety gates are NEVER omitted during tier downgrades.
 */
export function transformTierGraph(
  currentTier: TierData,
  targetTierId: TierId,
  allTiers: Record<TierId, TierData>,
  servings = 2,
): TierGraphTransitionResult {
  const targetTier = allTiers[targetTierId] || currentTier;

  // Extract all safety gates from current tier
  const existingSafetyGates: SafetyGate[] = [];
  (currentTier.steps || []).forEach((s) => {
    if (s.safetyGate) existingSafetyGates.push(s.safetyGate);
  });
  if (currentTier.stepNodes) {
    currentTier.stepNodes.forEach((n) => {
      if (
        n.safetyGate &&
        !existingSafetyGates.some((g) => g.ruleTitle === n.safetyGate?.ruleTitle)
      ) {
        existingSafetyGates.push(n.safetyGate);
      }
    });
  }

  // Clone target tier steps (fall back to current tier steps if target has none)
  const sourceSteps =
    targetTier.steps && targetTier.steps.length > 0
      ? targetTier.steps
      : currentTier.steps && currentTier.steps.length > 0
        ? currentTier.steps
        : [];
  const targetSteps: CookingStep[] = sourceSteps.map((s) => ({ ...s }));

  // Ensure all existing biological safety gates are retained in target steps
  let gatesRetained = 0;
  for (const gate of existingSafetyGates) {
    const hasGate = targetSteps.some(
      (s) => s.safetyGate?.ruleTitle === gate.ruleTitle || s.safetyGate?.hazard === gate.hazard,
    );
    if (!hasGate) {
      // Find an available cooking step that doesn't already have a gate
      let placed = false;
      for (let i = targetSteps.length - 2; i >= 0; i--) {
        if (targetSteps[i] && !targetSteps[i]!.safetyGate) {
          targetSteps[i] = {
            ...targetSteps[i]!,
            safetyGate: gate,
          };
          placed = true;
          break;
        }
      }
      if (!placed && targetSteps.length > 0) {
        const attachIdx = Math.max(0, targetSteps.length - 1);
        if (targetSteps[attachIdx]) {
          targetSteps[attachIdx] = {
            ...targetSteps[attachIdx]!,
            safetyGate: gate,
          };
        }
      }
      gatesRetained++;
    } else {
      gatesRetained++;
    }
  }

  const minutesSaved = Math.max(
    0,
    (currentTier.timeMinutes || 25) - (targetTier.timeMinutes || 15),
  );
  const stepsCollapsed = Math.max(0, (currentTier.steps?.length || 0) - targetSteps.length);

  const mergedIngredients =
    targetTier.ingredients && targetTier.ingredients.length > 0
      ? targetTier.ingredients
      : currentTier.ingredients || [];

  const draftTier: TierData = {
    ...targetTier,
    ingredients: mergedIngredients,
    steps: targetSteps,
  };
  const annotatedTier =
    existingSafetyGates.length === 0 ? annotateTierWithSafety(draftTier) : draftTier;
  const finalSteps = annotatedTier.steps || targetSteps;
  const finalGatesCount = finalSteps.filter((s) => Boolean(s.safetyGate)).length;
  gatesRetained = Math.max(gatesRetained, finalGatesCount);

  const targetStepNodes = stepsToStepNodes(finalSteps, mergedIngredients, targetTier.equipment);
  const dynamicNutrition = calculateTierNutrition(mergedIngredients, servings, targetTierId);

  const transformedTier: TierData = {
    ...annotatedTier,
    steps: finalSteps,
    stepNodes: targetStepNodes,
    nutrition: dynamicNutrition,
  };

  return {
    transformedTier,
    tradeOffs: {
      minutesSaved,
      stepsCollapsed,
      safetyGatesRetained: gatesRetained,
    },
  };
}
