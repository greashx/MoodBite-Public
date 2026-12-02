import type { AppLanguage } from "../../i18n/types";
import type {
  CookingPhase,
  CookingStep,
  DishConcept,
  SensoryCue,
  SerializedAstNode,
  StepNodeHeat,
  TierId,
} from "../types";
import type { StructuralBindingReport } from "../culinaryGraph";
import { realizeAstNodeTextEn, realizeAstStepsForLocale } from "./realizers";
import {
  isCouscousStarch,
  isHashTuberOrRoot,
  isRawAbsorptionGrain,
  isRawBoilPasta,
  isReadyOrFlatbreadStarch,
  type PrepCutType,
} from "./cookingDag";
import { resolveEnglishCanonicalIngredient } from "../../i18n/culinaryDictionary";
import type {
  CSPExecutionSchedule,
  ScheduledDagStage,
  ScheduledIngredientEntry,
} from "./cspScheduler";

/**
 * MoodBite Engine 3.0 / 4.0 — Phase 1.3 & Wave 5:
 * Dynamic AST Text Realization (Deterministic Clause-Combining Micro NLG)
 *
 * Compiles scheduled DAG stages into structured CulinaryASTNodes and serializes
 * language-neutral snapshots, then delegates prose realization across EN / RU / DE
 * to the canonical localized AST realizers.
 */

export type ApplianceRealizationMode =
  "stovetop" | "air_fryer" | "sheet_pan" | "microwave" | "instant_pot";

export interface ASTCompileOptions {
  cuisineFilter?: string | undefined;
  archetype?: DishConcept["archetype"] | undefined;
  bindingReport?: StructuralBindingReport | undefined;
  sodiumBaseSource?: string | null | undefined;
  emulsifyCue?: "brown_butter" | "starchy_emulsion" | "standard" | undefined;
  useMicrowaveParSteam?: boolean | undefined;
  shearsFriendlyPrep?: boolean | undefined;
}

export interface CulinaryASTTarget {
  name: string;
  amount?: string | undefined;
  cut: PrepCutType;
  proceduralHint?: string | undefined;
}

export interface CulinaryASTStaggeredClause {
  name: string;
  cut: PrepCutType;
  finalSeconds: number;
  isBurnGuard: boolean;
}

export interface CulinaryASTNode {
  id: string;
  stepNumber: number;
  phase: CookingPhase;
  operation: ScheduledDagStage["stage"]["operation"];
  applianceMode: ApplianceRealizationMode;
  vesselPhrase: string;
  heatPhrase: string;
  tempC: number;
  heatLevel: StepNodeHeat;
  cookingFat?: string | undefined;
  immediateTargets: CulinaryASTTarget[];
  staggeredClauses: CulinaryASTStaggeredClause[];
  durationSeconds: number;
  sensoryCue: SensoryCue;
  parallelPrepClause?: string | undefined;
  requiredSafeTempC: number | null;
  tier: TierId;
  restWholeProteinNotice?: string | undefined;
  returnRestedProteinNotice?: string | undefined;
  returnBoiledStarchNotice?: string | undefined;
  hasPriorBrownedFond?: boolean | undefined;
  usesReservedBaconFat?: boolean | undefined;
  cuisineFilter?: string | undefined;
  archetype?: DishConcept["archetype"] | undefined;
  bindingReport?: StructuralBindingReport | undefined;
  sodiumBaseSource?: string | null | undefined;
  emulsifyCue?: "brown_butter" | "starchy_emulsion" | "standard" | undefined;
  useMicrowaveParSteam?: boolean | undefined;
  shearsFriendlyPrep?: boolean | undefined;
}

function canon(name: string): string {
  const trimmed = (name || "").trim();
  if (!trimmed) return "";
  return (resolveEnglishCanonicalIngredient(trimmed) || trimmed).toLowerCase();
}

function formatBoldList(names: string[]): string {
  const unique = Array.from(new Set(names.filter(Boolean)));
  if (unique.length === 0) return "";
  if (unique.length === 1) return `**${unique[0]}**`;
  if (unique.length === 2) return `**${unique[0]}** and **${unique[1]}**`;
  const head = unique
    .slice(0, -1)
    .map((n) => `**${n}**`)
    .join(", ");
  return `${head}, and **${unique[unique.length - 1]}**`;
}

function formatHeatPhrase(
  heatLevel: StepNodeHeat,
  tempC: number,
  mode: ApplianceRealizationMode,
): string {
  if (mode === "air_fryer") {
    const afTemp =
      tempC >= 190 ? "200°C (400°F)" : tempC >= 165 ? "180°C (360°F)" : "160°C (320°F)";
    return `at ${afTemp}`;
  }
  if (mode === "sheet_pan") {
    const ovTemp = tempC >= 195 ? "215°C (425°F)" : "200°C (400°F)";
    return `at ${ovTemp}`;
  }
  if (mode === "microwave") {
    return "on HIGH power (900W)";
  }
  if (mode === "instant_pot") {
    if (heatLevel === "off") return "on Keep Warm";
    return tempC >= 160 ? "on Sauté mode" : "at High Pressure";
  }
  switch (heatLevel) {
    case "high":
      return "over high heat";
    case "medium_high":
      return "over medium-high heat";
    case "medium":
      return "over medium heat";
    case "medium_low":
      return "over medium-low heat";
    case "low":
      return "over low heat";
    case "off":
    default:
      return "off the heat";
  }
}

/**
 * Resolves appliance realization mode directly from user's selected equipment list.
 */
export function resolveApplianceMode(equipment: string[] = ["1 Pan"]): ApplianceRealizationMode {
  const norm = (equipment || []).map((e) => e.toLowerCase().trim());
  if (norm.length === 1 && /air\s*fryer/i.test(norm[0]!)) {
    return "air_fryer";
  }
  if (norm.length === 1 && /\bmicrowave\b/i.test(norm[0]!)) {
    return "microwave";
  }
  if (
    norm.length === 1 &&
    /\b(instant\s*pot|pressure\s*cooker|multi[\s-]?cooker|slow\s*cooker)\b/i.test(norm[0]!)
  ) {
    return "instant_pot";
  }
  if (
    norm.length > 0 &&
    norm.every((e) => /sheet\s*pan|oven|baking/i.test(e)) &&
    !norm.some((e) => /pan|skillet|pot|stove|wok/i.test(e) && !/sheet\s*pan/i.test(e))
  ) {
    return "sheet_pan";
  }
  return "stovetop";
}

/**
 * Builds the intermediate Culinary AST from a CSP-verified DAG execution schedule.
 */
export function compileScheduleToAST(
  schedule: CSPExecutionSchedule,
  tier: TierId,
  applianceMode: ApplianceRealizationMode,
  primaryVesselLabel: string = "skillet",
  options?: ASTCompileOptions,
): CulinaryASTNode[] {
  const astNodes: CulinaryASTNode[] = schedule.stages.map((schedStage, idx) => {
    const { stage, immediateEntries, staggeredEntries, durationSec, requiredSafeTempC } =
      schedStage;

    const fatEntry = immediateEntries.find((e) => e.item.physics.role === "fat_cooking");
    const nonFatImmediate = immediateEntries.filter((e) => e.item.physics.role !== "fat_cooking");

    let vesselPhrase = `in the ${primaryVesselLabel}`;
    if (applianceMode === "air_fryer") {
      vesselPhrase = "in the air fryer basket";
    } else if (applianceMode === "sheet_pan") {
      vesselPhrase = "on a lined sheet pan";
    } else if (applianceMode === "microwave") {
      vesselPhrase = "in a microwave-safe bowl";
    } else if (applianceMode === "instant_pot") {
      vesselPhrase = "in the Instant Pot inner pot";
    } else if (stage.usesSecondaryVessel) {
      vesselPhrase = "in a separate pot of salted water";
    } else if (primaryVesselLabel === "pot") {
      vesselPhrase = "in a large pot";
    } else {
      vesselPhrase =
        idx === 0 || (idx === 1 && schedule.stages[0]?.stage.operation === "prep")
          ? "in a skillet"
          : "in the skillet";
    }

    const immediateTargets: CulinaryASTTarget[] = nonFatImmediate.map(
      (e: ScheduledIngredientEntry) => ({
        name: e.item.name,
        amount: e.item.amount,
        cut: e.item.physics.defaultCut,
        proceduralHint: e.item.physics.proceduralHint,
      }),
    );

    const staggeredClauses: CulinaryASTStaggeredClause[] = staggeredEntries.map(
      (e: ScheduledIngredientEntry) => ({
        name: e.item.name,
        cut: e.item.physics.defaultCut,
        finalSeconds: e.exposureSec,
        isBurnGuard:
          e.exposureSec <= e.item.physics.burnThresholdSec && e.item.physics.burnThresholdSec <= 90,
      }),
    );

    let sensoryCue = stage.defaultSensoryCue;
    if (
      stage.id === "crisp_dense_base" &&
      applianceMode === "stovetop" &&
      !immediateTargets.some((t) => isHashTuberOrRoot(t.name))
    ) {
      sensoryCue = {
        type: "sight",
        cueText: "Deep golden-brown charred edges with tender-crisp centers",
      };
    } else if (applianceMode === "air_fryer") {
      if (stage.operation === "sear_protein" || stage.operation === "saute_vegetables") {
        sensoryCue = {
          type: "sound",
          cueText: "Steady air rush with light sizzling as edges crisp in the basket",
        };
      }
    } else if (applianceMode === "sheet_pan") {
      if (stage.operation === "sear_protein" || stage.operation === "saute_vegetables") {
        sensoryCue = {
          type: "smell",
          cueText: "Deep roasted aroma with caramelized edges on parchment",
        };
      }
    } else if (applianceMode === "microwave") {
      sensoryCue = {
        type: "sight",
        cueText: "Steaming hot throughout with vibrant moisture retained inside the covered bowl",
      };
    } else if (applianceMode === "instant_pot") {
      sensoryCue = {
        type: "sound",
        cueText: "Steady steam seal drops after natural or quick release for infused tenderness",
      };
    }

    return {
      id: stage.id,
      stepNumber: idx + 1,
      phase: stage.phase,
      operation: stage.operation,
      applianceMode,
      vesselPhrase,
      heatPhrase: formatHeatPhrase(stage.heatLevel, stage.tempC, applianceMode),
      tempC: stage.tempC,
      heatLevel: stage.heatLevel,
      cookingFat: fatEntry?.item.name,
      immediateTargets,
      staggeredClauses,
      durationSeconds: durationSec,
      sensoryCue,
      parallelPrepClause: schedStage.causalParallelPrepHint,
      requiredSafeTempC,
      tier,
      cuisineFilter: options?.cuisineFilter,
      archetype: options?.archetype,
      bindingReport: options?.bindingReport,
      sodiumBaseSource: options?.sodiumBaseSource,
      emulsifyCue: options?.emulsifyCue,
      useMicrowaveParSteam: options?.useMicrowaveParSteam,
      shearsFriendlyPrep: options?.shearsFriendlyPrep,
    };
  });

  // Detect proteins that need to rest while subsequent stovetop/air-fryer accompaniments cook
  const searNode = astNodes.find((n) => n.operation === "sear_protein");
  if (searNode) {
    const subsequentCookNodes = astNodes.filter(
      (n) =>
        n.stepNumber > searNode.stepNumber &&
        (n.operation === "saute_vegetables" || n.operation === "deglaze_simmer"),
    );
    const downstreamCookSec = subsequentCookNodes.reduce((sum, n) => sum + n.durationSeconds, 0);

    const wholeCutProteins = searNode.immediateTargets.filter((t) => {
      const cName = canon(t.name);
      if (
        t.proceduralHint === "brown_mince" ||
        t.proceduralHint === "render_crisp_fat" ||
        t.proceduralHint === "gentle_egg_curd" ||
        t.proceduralHint === "warm_cooked_protein" ||
        /\b(eggs?|beans?|chickpeas?|lentils?|edamame)\b/i.test(cName)
      ) {
        return false;
      }
      const isDelicateOrQuickProtein =
        /\b(shrimp|prawns|scallops)\b/i.test(cName) ||
        t.proceduralHint === "undisturbed_tofu_crust";
      if (isDelicateOrQuickProtein) {
        return downstreamCookSec >= 300;
      }
      return true;
    });

    if (wholeCutProteins.length > 0 && subsequentCookNodes.length > 0) {
      const proteinNames = wholeCutProteins.map((p) => p.name);
      searNode.restWholeProteinNotice = formatBoldList(proteinNames);

      const hasBacon = searNode.immediateTargets.some(
        (t) => t.proceduralHint === "render_crisp_fat",
      );
      if (hasBacon) {
        const nextSaute = astNodes.find(
          (n) => n.stepNumber > searNode.stepNumber && n.operation === "saute_vegetables",
        );
        if (nextSaute) {
          nextSaute.usesReservedBaconFat = true;
        }
      }

      const deglazeNode = astNodes.find(
        (n) => n.stepNumber > searNode.stepNumber && n.operation === "deglaze_simmer",
      );
      if (deglazeNode) {
        deglazeNode.returnRestedProteinNotice = formatBoldList(proteinNames);
      } else {
        const finishNode = astNodes.find(
          (n) => n.stepNumber > searNode.stepNumber && n.operation === "finish_garnish",
        );
        if (finishNode) {
          finishNode.returnRestedProteinNotice = formatBoldList(proteinNames);
        }
      }
    }
  }

  // Track whether a genuine Maillard searing stage ran before deglaze_simmer
  const brownedSearNode = astNodes.find(
    (n) =>
      n.operation === "sear_protein" &&
      n.immediateTargets.some(
        (t) =>
          t.proceduralHint !== "gentle_egg_curd" &&
          t.proceduralHint !== "warm_legume" &&
          t.proceduralHint !== "warm_cooked_protein" &&
          !/\b(eggs?|beans?|chickpeas?|lentils?|edamame)\b/i.test(canon(t.name)),
      ),
  );
  if (brownedSearNode) {
    for (const n of astNodes) {
      if (n.stepNumber > brownedSearNode.stepNumber && n.operation === "deglaze_simmer") {
        n.hasPriorBrownedFond = true;
      }
    }
  }

  // Re-introduce separately drained boiled starches into downstream sauce or finishing step
  const boilStarchNode = astNodes.find((n) => n.operation === "boil_starch");
  if (boilStarchNode) {
    const drainedStarchNames = boilStarchNode.immediateTargets
      .filter(
        (t) =>
          !isReadyOrFlatbreadStarch(t.name) &&
          !isRawAbsorptionGrain(t.name) &&
          !isCouscousStarch(t.name),
      )
      .map((t) => t.name);
    if (drainedStarchNames.length > 0) {
      const starchList = formatBoldList(drainedStarchNames);
      const downstreamDeglaze = astNodes.find(
        (n) => n.stepNumber > boilStarchNode.stepNumber && n.operation === "deglaze_simmer",
      );
      if (downstreamDeglaze) {
        downstreamDeglaze.returnBoiledStarchNotice = starchList;
      } else {
        const downstreamFinish = astNodes.find(
          (n) => n.stepNumber > boilStarchNode.stepNumber && n.operation === "finish_garnish",
        );
        if (downstreamFinish) {
          downstreamFinish.returnBoiledStarchNotice = starchList;
        }
      }
    }
  }

  return astNodes;
}

/**
 * Serializes internal `CulinaryASTNode[]` into language-neutral, storage-safe
 * `SerializedAstNode[]` snapshots for lossless dynamic re-realization across locales.
 */
export function toSerializedAstNodes(astNodes: CulinaryASTNode[]): SerializedAstNode[] {
  return astNodes.map((n) => {
    const allBindingItems = [
      ...(n.bindingReport?.detectedBinders || []),
      ...(n.bindingReport?.detectedEmulsifiers || []),
      ...n.immediateTargets.map((t) => canon(t.name)),
    ].join(" ");
    const hasStarchGelBinding =
      Boolean(n.bindingReport?.hasBinder) ||
      (/\b(pasta|spaghetti|linguine|fettuccine|penne|rigatoni|macaroni|fusilli|farfalle|tagliatelle|orzo|lasagna|gnocchi|udon|ramen)\b/i.test(
        allBindingItems,
      ) &&
        !/\brice\s*noodles?\b/i.test(allBindingItems));
    const hasMustardBinding = /mustard|dijon/i.test(allBindingItems);

    return {
      id: n.id,
      stepNumber: n.stepNumber,
      phase: n.phase,
      operation: n.operation,
      applianceMode: n.applianceMode,
      vesselPhrase: n.vesselPhrase,
      heatPhrase: n.heatPhrase,
      tempC: n.tempC,
      heatLevel: n.heatLevel,
      cookingFat: n.cookingFat,
      immediateTargets: n.immediateTargets.map((t) => ({ ...t })),
      staggeredClauses: n.staggeredClauses.map((c) => ({ ...c })),
      durationSeconds: n.durationSeconds,
      sensoryCue: { ...n.sensoryCue },
      parallelPrepClause: n.parallelPrepClause,
      requiredSafeTempC: n.requiredSafeTempC,
      tier: n.tier,
      restWholeProteinNotice: n.restWholeProteinNotice,
      returnRestedProteinNotice: n.returnRestedProteinNotice,
      returnBoiledStarchNotice: n.returnBoiledStarchNotice,
      hasPriorBrownedFond: n.hasPriorBrownedFond,
      usesReservedBaconFat: n.usesReservedBaconFat,
      cuisineFilter: n.cuisineFilter,
      archetype: n.archetype,
      sodiumBaseSource: n.sodiumBaseSource,
      emulsifyCue: n.emulsifyCue,
      useMicrowaveParSteam: n.useMicrowaveParSteam,
      shearsFriendlyPrep: n.shearsFriendlyPrep,
      hasMustardBinding,
      hasStarchGelBinding,
    };
  });
}

/**
 * Realizes a single CulinaryASTNode into natural English chef prose.
 */
export function realizeASTNodeText(
  node: CulinaryASTNode,
  seasoningStaples: { salt?: string | undefined; pepper?: string | undefined },
): string {
  const serialized = toSerializedAstNodes([node])[0]!;
  return realizeAstNodeTextEn(serialized, seasoningStaples);
}

/**
 * Realizes a full AST array into MoodBite `CookingStep[]` in EN, RU, or DE.
 */
export function realizeASTToCookingSteps(
  astNodes: CulinaryASTNode[],
  seasoningStaples: { salt?: string | undefined; pepper?: string | undefined },
  language: AppLanguage = "en",
): CookingStep[] {
  return realizeAstStepsForLocale(toSerializedAstNodes(astNodes), seasoningStaples, language);
}
