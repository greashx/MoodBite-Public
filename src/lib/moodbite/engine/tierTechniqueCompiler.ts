import type { StrictnessLevel, TierId, UserPreferences } from "../types";
import type { ApplianceRealizationMode } from "./astTextRealizer";
import {
  isDrySpiceOrSeasoning,
  isHashTuberOrRoot,
  isReadyOrFlatbreadStarch,
  type DagStageNode,
  type PantrySlotItem,
} from "./cookingDag";

/**
 * MoodBite Engine 4.0 — Wave 3.3:
 * True Tier Technique Compiler
 *
 * Replaces generic step-padding with authentic tier differentiation:
 * - Lazy: 1-vessel simplification, shears/hand-tear prep shortcuts, microwave par-steam hints.
 * - Basic: Balanced thermal staging & safe pan deglaze.
 * - Chef: Ingredient-grounded bloom/tadka infusion, beurre noisette / starchy emulsion,
 *         and deliberate pre-sear dry-brine / carryover resting cues.
 */

export type EmulsifyTechniqueCue = "brown_butter" | "starchy_emulsion" | "standard";

export interface TierTechniqueCompileResult {
  nodes: DagStageNode[];
  slots: PantrySlotItem[];
  techniqueTags: string[];
  emulsifyCue: EmulsifyTechniqueCue;
  useMicrowaveParSteam: boolean;
  shearsFriendlyPrep: boolean;
}

function cloneNodes(nodes: DagStageNode[]): DagStageNode[] {
  return nodes.map((n) => ({
    ...n,
    dependsOn: [...n.dependsOn],
    consumedRoles: [...n.consumedRoles],
    defaultSensoryCue: { ...n.defaultSensoryCue },
  }));
}

function hasWoodyOrDryAromatic(slots: PantrySlotItem[]): boolean {
  return slots.some(
    (s) =>
      isDrySpiceOrSeasoning(s.name) ||
      /\b(ginger|chili|chilli|rosemary|thyme|cumin|paprika|turmeric|curry|garam masala)\b/i.test(
        s.name,
      ),
  );
}

export function applyTierTechniqueTransforms(
  tierId: TierId,
  prunedNodes: DagStageNode[],
  tierSlots: PantrySlotItem[],
  applianceMode: ApplianceRealizationMode,
  strictness: StrictnessLevel,
  userEquipment: string[] = ["1 Pan"],
  prefs?: Partial<UserPreferences>,
): TierTechniqueCompileResult {
  const nodes = cloneNodes(prunedNodes);
  const slots = tierSlots.map((s) => ({ ...s, physics: { ...s.physics } }));
  const techniqueTags: string[] = [];

  const equipmentLower = (userEquipment || []).map((e) => e.toLowerCase());
  const hasMicrowaveAvailable = equipmentLower.some((e) => /\bmicrowave\b/i.test(e));
  const hasTuber = slots.some((s) => isHashTuberOrRoot(s.name));
  const hasButter = slots.some(
    (s) => /\b(butter|ghee)\b/i.test(s.name) && !/peanut|almond/i.test(s.name),
  );
  const hasStarchyEmulsionBase = slots.some(
    (s) =>
      (s.physics.role === "starch_boil" || s.physics.proceduralHint === "warm_legume") &&
      !/\brice\s*noodle\b/i.test(s.name),
  );

  // Determine emulsification technique hint from pantry chemistry
  const emulsifyCue: EmulsifyTechniqueCue =
    tierId === "chef" && hasButter && !hasStarchyEmulsionBase
      ? "brown_butter"
      : hasStarchyEmulsionBase
        ? "starchy_emulsion"
        : "standard";

  if (tierId === "lazy") {
    // Enforce strict 1-vessel semantics on every stage
    for (const n of nodes) {
      n.usesSecondaryVessel = false;
    }

    const shearsFriendlyPrep = Boolean(prefs?.shearsOnlyMode);
    if (shearsFriendlyPrep) {
      techniqueTags.push("kitchen-shears");
      for (const s of slots) {
        if (
          s.physics.role === "veg_leafy" ||
          s.physics.role === "herb_finish" ||
          /\b(scallion|green onion|chive|bok choy)\b/i.test(s.name)
        ) {
          s.physics.defaultCut = "tear";
        }
      }
    }

    const useMicrowaveParSteam = hasMicrowaveAvailable && hasTuber && applianceMode !== "microwave";
    if (useMicrowaveParSteam) {
      techniqueTags.push("microwave-parsteam");
    }

    return {
      nodes,
      slots,
      techniqueTags,
      emulsifyCue: "standard",
      useMicrowaveParSteam,
      shearsFriendlyPrep,
    };
  }

  if (tierId === "basic") {
    techniqueTags.push("staged-sear");
    if (strictness !== "strict") {
      techniqueTags.push("balanced-finish");
    }
    return {
      nodes,
      slots,
      techniqueTags,
      emulsifyCue,
      useMicrowaveParSteam: false,
      shearsFriendlyPrep: Boolean(prefs?.shearsOnlyMode),
    };
  }

  // === CHEF TIER AUTHENTIC TECHNIQUE TRANSFORMATIONS ===
  techniqueTags.push("chef-technique");
  if (emulsifyCue === "brown_butter") techniqueTags.push("beurre-noisette");
  if (emulsifyCue === "starchy_emulsion") techniqueTags.push("starch-emulsion");

  // 1. Aromatic Fat Infusion / Tadka node for stovetop or instant pot when oil + bloomable aromatics/spices exist
  const hasCookingOil = slots.some((s) => s.physics.role === "fat_cooking");
  const hasBloomCandidate =
    hasWoodyOrDryAromatic(slots) ||
    (!slots.some((s) => s.physics.role === "veg_dense") &&
      slots.some(
        (s) => s.physics.role === "aromatic_delicate" && !isReadyOrFlatbreadStarch(s.name),
      ));

  const hasExistingBloom = nodes.some((n) => n.operation === "bloom_infuse");
  const firstHeatIdx = nodes.findIndex(
    (n) =>
      n.operation === "sear_protein" ||
      n.operation === "saute_vegetables" ||
      n.operation === "deglaze_simmer",
  );

  if (
    (applianceMode === "stovetop" || applianceMode === "instant_pot") &&
    hasCookingOil &&
    hasBloomCandidate &&
    !hasExistingBloom &&
    firstHeatIdx >= 0
  ) {
    const firstHeatNode = nodes[firstHeatIdx]!;
    const prepNode = nodes.find((n) => n.operation === "prep");
    const bloomNode: DagStageNode = {
      id: "bloom_aromatic_oil",
      operation: "bloom_infuse",
      phase: "base",
      dependsOn: prepNode ? [prepNode.id] : [],
      consumedRoles: ["aromatic_delicate"],
      tempC: 145,
      heatLevel: "medium",
      isPassiveDwell: false,
      prunableInLazy: true,
      prunableInBasic: true,
      usesSecondaryVessel: false,
      defaultSensoryCue: {
        type: "smell",
        cueText:
          "Oil shimmers and releases fragrant volatile spice and aromatic oils without browning",
      },
    };
    firstHeatNode.dependsOn = Array.from(
      new Set([...firstHeatNode.dependsOn.filter((d) => d !== prepNode?.id), bloomNode.id]),
    );
    nodes.splice(firstHeatIdx, 0, bloomNode);
    techniqueTags.push("aromatic-bloom");
  }

  return {
    nodes,
    slots,
    techniqueTags,
    emulsifyCue,
    useMicrowaveParSteam: false,
    shearsFriendlyPrep: false,
  };
}
