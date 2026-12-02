import type { CookingPhase, DishConcept, SensoryCue, StepNodeHeat } from "../types";
import type { CulinaryRoleSlot } from "./cookingDag";

export type DagOperationKind =
  | "prep"
  | "bloom_infuse"
  | "boil_starch"
  | "sear_protein"
  | "saute_vegetables"
  | "deglaze_simmer"
  | "custard_set"
  | "emulsify_mount"
  | "whisk_dressing"
  | "assemble_cold"
  | "toast_wrap"
  | "bake_gratin"
  | "finish_garnish";

export interface DagStageNode {
  id: string;
  operation: DagOperationKind;
  phase: CookingPhase;
  /** Upstream stage IDs that MUST complete before this stage begins */
  dependsOn: string[];
  /** Candidate ingredient slots consumed by this stage */
  consumedRoles: CulinaryRoleSlot[];
  /** Nominal cooking surface temperature in °C */
  tempC: number;
  heatLevel: StepNodeHeat;
  /** Whether this stage provides a passive hands-off dwell window (>=120s) */
  isPassiveDwell: boolean;
  /** Tier complexity pruning rules */
  prunableInLazy: boolean;
  prunableInBasic: boolean;
  /** Whether stage uses a secondary vessel when multi-vessel is allowed */
  usesSecondaryVessel?: boolean;
  defaultSensoryCue: SensoryCue;
}

export interface MasterArchetypeDag {
  archetype: DishConcept["archetype"];
  nodes: DagStageNode[];
}

/**
 * Returns the Master Topological DAG for each of the 7 culinary archetypes:
 * `frittata`, `skillet-omelet`, `braise`, `broth`, `toss`, `hash`, and `pan-sear`.
 * Chef tier executes the full graph; Basic & Lazy prune non-essential multi-stage nodes.
 */
export function buildMasterArchetypeDag(archetype: DishConcept["archetype"]): MasterArchetypeDag {
  switch (archetype) {
    case "frittata":
      return {
        archetype: "frittata",
        nodes: [
          {
            id: "prep_eggs_and_veg",
            operation: "prep",
            phase: "prep",
            dependsOn: [],
            consumedRoles: ["egg", "veg_dense", "veg_medium", "aromatic_hardy"],
            tempC: 22,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: true, // Lazy cracks/whisks inline right before pan entry
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Eggs are uniform pale gold with no streaks of unmixed albumen",
            },
          },
          {
            id: "saute_fillings",
            operation: "saute_vegetables",
            phase: "base",
            dependsOn: ["prep_eggs_and_veg"],
            consumedRoles: [
              "fat_cooking",
              "veg_dense",
              "aromatic_hardy",
              "veg_medium",
              "aromatic_delicate",
              "protein",
            ],
            tempC: 175,
            heatLevel: "medium",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "smell",
              cueText:
                "Aromatics smell sweet and vegetables are tender-crisp with moisture evaporated",
            },
          },
          {
            id: "set_egg_custard",
            operation: "custard_set",
            phase: "main",
            dependsOn: ["saute_fillings"],
            consumedRoles: ["egg", "fat_cooking", "veg_leafy"],
            tempC: 145,
            heatLevel: "medium_low",
            isPassiveDwell: true,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText:
                "Edges are softly set and puffed while the center retains a gentle custardy sheen",
            },
          },
          {
            id: "finish_plate",
            operation: "finish_garnish",
            phase: "finish",
            dependsOn: ["set_egg_custard"],
            consumedRoles: ["fat_mount", "acid", "herb_finish", "crunch_finish"],
            tempC: 65,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "touch",
              cueText: "Slides cleanly onto a warm plate with tender, velvety curds",
            },
          },
        ],
      };

    case "skillet-omelet":
      return {
        archetype: "skillet-omelet",
        nodes: [
          {
            id: "prep_omelet_mise",
            operation: "prep",
            phase: "prep",
            dependsOn: [],
            consumedRoles: ["egg", "veg_dense", "veg_medium", "aromatic_hardy"],
            tempC: 22,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: true,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText:
                "Eggs are beaten until homogenous and fillings are finely cut for a clean fold",
            },
          },
          {
            id: "saute_omelet_fillings",
            operation: "saute_vegetables",
            phase: "base",
            dependsOn: ["prep_omelet_mise"],
            consumedRoles: [
              "fat_cooking",
              "veg_dense",
              "aromatic_hardy",
              "veg_medium",
              "aromatic_delicate",
              "protein",
            ],
            tempC: 180,
            heatLevel: "medium",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "smell",
              cueText: "Savory fillings are fragrant, browned, and free of excess pan moisture",
            },
          },
          {
            id: "set_omelet_baveuse",
            operation: "custard_set",
            phase: "main",
            dependsOn: ["saute_omelet_fillings"],
            consumedRoles: ["egg", "fat_cooking", "veg_leafy"],
            tempC: 155,
            heatLevel: "medium",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText:
                "Thin ribboned curds set into a supple sheet with a glossy baveuse interior ready to fold",
            },
          },
          {
            id: "gloss_omelet_butter",
            operation: "emulsify_mount",
            phase: "finish",
            dependsOn: ["set_omelet_baveuse"],
            consumedRoles: ["fat_mount"],
            tempC: 70,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: true,
            prunableInBasic: true,
            defaultSensoryCue: {
              type: "sight",
              cueText:
                "Cold butter rubbed across the folded omelet creates a mirror-like French bistro sheen",
            },
          },
          {
            id: "finish_omelet",
            operation: "finish_garnish",
            phase: "finish",
            dependsOn: ["gloss_omelet_butter"],
            consumedRoles: ["acid", "herb_finish", "crunch_finish"],
            tempC: 65,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "touch",
              cueText: "Rolled seam-side down onto a warm plate with a tender, pillowy center",
            },
          },
        ],
      };

    case "braise":
      return {
        archetype: "braise",
        nodes: [
          {
            id: "prep_mise",
            operation: "prep",
            phase: "prep",
            dependsOn: [],
            consumedRoles: ["protein", "veg_dense", "aromatic_hardy", "veg_medium"],
            tempC: 22,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: true,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Pieces are cut evenly so dense items cook at the exact same rate",
            },
          },
          {
            id: "sear_foundation",
            operation: "sear_protein",
            phase: "base",
            dependsOn: ["prep_mise"],
            consumedRoles: ["fat_cooking", "protein"],
            tempC: 195,
            heatLevel: "medium_high",
            isPassiveDwell: true,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sound",
              cueText:
                "Steady, energetic sizzle with golden-brown fond forming on the vessel floor",
            },
          },
          {
            id: "sweat_aromatics",
            operation: "saute_vegetables",
            phase: "base",
            dependsOn: ["sear_foundation"],
            consumedRoles: [
              "veg_dense",
              "aromatic_hardy",
              "veg_medium",
              "aromatic_delicate",
              "veg_leafy",
            ],
            tempC: 175,
            heatLevel: "medium",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "smell",
              cueText: "Rich aromatic bloom rises without any acrid browning on delicate garlic",
            },
          },
          {
            id: "simmer_braise",
            operation: "deglaze_simmer",
            phase: "main",
            dependsOn: ["sweat_aromatics"],
            consumedRoles: ["liquid_sauce", "starch_simmer", "starch_boil", "acid"],
            tempC: 100,
            heatLevel: "medium_low",
            isPassiveDwell: true,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText:
                "Gentle lazy bubbles reduce the braising liquid into a glossy, spoon-coating glaze",
            },
          },
          {
            id: "mount_richness",
            operation: "emulsify_mount",
            phase: "finish",
            dependsOn: ["simmer_braise"],
            consumedRoles: ["fat_mount"],
            tempC: 75,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: true,
            prunableInBasic: true,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Sauce turns velvety and coats the back of a spoon without separating",
            },
          },
          {
            id: "finish_braise",
            operation: "finish_garnish",
            phase: "finish",
            dependsOn: ["mount_richness"],
            consumedRoles: ["veg_leafy", "egg", "herb_finish", "crunch_finish", "acid"],
            tempC: 70,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "smell",
              cueText: "Bright finishing aromatics lift the deep savory braise",
            },
          },
        ],
      };

    case "broth":
      return {
        archetype: "broth",
        nodes: [
          {
            id: "prep_broth_mise",
            operation: "prep",
            phase: "prep",
            dependsOn: [],
            consumedRoles: ["protein", "veg_dense", "aromatic_hardy", "veg_medium"],
            tempC: 22,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: true,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Aromatics and proteins are thinly sliced for rapid poaching in hot broth",
            },
          },
          {
            id: "sear_broth_base",
            operation: "sear_protein",
            phase: "base",
            dependsOn: ["prep_broth_mise"],
            consumedRoles: ["fat_cooking", "protein"],
            tempC: 185,
            heatLevel: "medium_high",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sound",
              cueText:
                "Light golden sear builds savory depth on the pot floor before broth infusion",
            },
          },
          {
            id: "bloom_broth_aromatics",
            operation: "saute_vegetables",
            phase: "base",
            dependsOn: ["sear_broth_base"],
            consumedRoles: ["veg_dense", "aromatic_hardy", "veg_medium", "aromatic_delicate"],
            tempC: 170,
            heatLevel: "medium",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "smell",
              cueText: "Fragrant aromatic oils perfume the pot without scorching",
            },
          },
          {
            id: "steep_aromatic_broth",
            operation: "deglaze_simmer",
            phase: "main",
            dependsOn: ["bloom_broth_aromatics"],
            consumedRoles: ["liquid_sauce", "starch_simmer", "starch_boil", "egg", "veg_leafy"],
            tempC: 96,
            heatLevel: "medium_low",
            isPassiveDwell: true,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText:
                "Clear, shimmering broth ripples gently with aromatic oil droplets on the surface",
            },
          },
          {
            id: "finish_broth_bowls",
            operation: "finish_garnish",
            phase: "finish",
            dependsOn: ["steep_aromatic_broth"],
            consumedRoles: ["fat_mount", "veg_leafy", "herb_finish", "crunch_finish", "acid"],
            tempC: 80,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "smell",
              cueText:
                "Steaming aromatic bouillon ladled over tender fillings with bright fresh garnishes",
            },
          },
        ],
      };

    case "toss":
      return {
        archetype: "toss",
        nodes: [
          {
            id: "prep_stir_mise",
            operation: "prep",
            phase: "prep",
            dependsOn: [],
            consumedRoles: ["protein", "veg_dense", "veg_medium", "aromatic_hardy"],
            tempC: 22,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: true,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText:
                "Uniform bite-sized cuts ready next to the stove for rapid high-heat cooking",
            },
          },
          {
            id: "boil_starch_track",
            operation: "boil_starch",
            phase: "base",
            dependsOn: [],
            consumedRoles: ["starch_boil", "starch_simmer"],
            tempC: 100,
            heatLevel: "high",
            isPassiveDwell: true,
            prunableInLazy: true, // Lazy simmers starch in 1-pan!
            prunableInBasic: false,
            usesSecondaryVessel: true,
            defaultSensoryCue: {
              type: "touch",
              cueText: "Tender bite with cooking water reserved for emulsification",
            },
          },
          {
            id: "sear_protein_toss",
            operation: "sear_protein",
            phase: "main",
            dependsOn: ["prep_stir_mise"],
            consumedRoles: ["fat_cooking", "protein"],
            tempC: 200,
            heatLevel: "high",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sound",
              cueText: "Crisp sizzle as edges caramelize quickly over high heat",
            },
          },
          {
            id: "saute_staggered_veg",
            operation: "saute_vegetables",
            phase: "main",
            dependsOn: ["sear_protein_toss"],
            consumedRoles: [
              "veg_dense",
              "aromatic_hardy",
              "veg_medium",
              "aromatic_delicate",
              "veg_leafy",
            ],
            tempC: 190,
            heatLevel: "medium_high",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Vibrant color and blistered edges while retaining crisp snap",
            },
          },
          {
            id: "deglaze_and_toss",
            operation: "deglaze_simmer",
            phase: "main",
            dependsOn: ["saute_staggered_veg", "boil_starch_track"],
            consumedRoles: ["liquid_sauce", "starch_simmer", "starch_boil", "egg"],
            tempC: 140,
            heatLevel: "medium",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Glossy sauce clings tightly to every strand and piece",
            },
          },
          {
            id: "emulsify_gloss",
            operation: "emulsify_mount",
            phase: "finish",
            dependsOn: ["deglaze_and_toss"],
            consumedRoles: ["fat_mount"],
            tempC: 75,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: true,
            prunableInBasic: true,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Silky restaurant-style sheen wraps around the toss",
            },
          },
          {
            id: "finish_toss",
            operation: "finish_garnish",
            phase: "finish",
            dependsOn: ["emulsify_gloss"],
            consumedRoles: ["veg_leafy", "acid", "herb_finish", "crunch_finish"],
            tempC: 65,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "smell",
              cueText: "Fresh aromatic pop and crisp textural contrast on top",
            },
          },
        ],
      };

    case "hash":
      return {
        archetype: "hash",
        nodes: [
          {
            id: "prep_hash_cubes",
            operation: "prep",
            phase: "prep",
            dependsOn: [],
            consumedRoles: ["veg_dense", "protein", "veg_medium", "aromatic_hardy"],
            tempC: 22,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: true,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Uniform 1.5 cm cubes maximize surface contact against the hot pan",
            },
          },
          {
            id: "crisp_dense_base",
            operation: "saute_vegetables",
            phase: "base",
            dependsOn: ["prep_hash_cubes"],
            consumedRoles: [
              "fat_cooking",
              "veg_dense",
              "aromatic_hardy",
              "veg_medium",
              "aromatic_delicate",
            ],
            tempC: 190,
            heatLevel: "medium_high",
            isPassiveDwell: true,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Deep golden-brown crust on cube undersides with fluffy interiors",
            },
          },
          {
            id: "sear_hash_protein",
            operation: "sear_protein",
            phase: "main",
            dependsOn: ["crisp_dense_base"],
            consumedRoles: ["protein", "egg"],
            tempC: 185,
            heatLevel: "medium",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sound",
              cueText: "Crisp sizzle as protein browns alongside the crispy hash base",
            },
          },
          {
            id: "deglaze_hash_fond",
            operation: "deglaze_simmer",
            phase: "finish",
            dependsOn: ["sear_hash_protein"],
            consumedRoles: ["liquid_sauce", "starch_simmer", "starch_boil", "fat_mount"],
            tempC: 105,
            heatLevel: "low",
            isPassiveDwell: false,
            prunableInLazy: true,
            prunableInBasic: true,
            defaultSensoryCue: {
              type: "smell",
              cueText: "Savory fond lifts from the skillet to glaze the crispy cubes",
            },
          },
          {
            id: "finish_hash",
            operation: "finish_garnish",
            phase: "finish",
            dependsOn: ["deglaze_hash_fond"],
            consumedRoles: ["veg_leafy", "acid", "herb_finish", "crunch_finish"],
            tempC: 70,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Crisp golden edges contrasted with bright finishing greens",
            },
          },
        ],
      };

    case "pan-sear":
    default:
      return {
        archetype: "pan-sear",
        nodes: [
          {
            id: "prep_dry_and_cut",
            operation: "prep",
            phase: "prep",
            dependsOn: [],
            consumedRoles: ["protein", "veg_dense", "veg_medium", "aromatic_hardy"],
            tempC: 22,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: true,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "touch",
              cueText: "Surface moisture blotted dry so heat goes straight into Maillard browning",
            },
          },
          {
            id: "boil_starch_side",
            operation: "boil_starch",
            phase: "base",
            dependsOn: [],
            consumedRoles: ["starch_boil", "starch_simmer"],
            tempC: 100,
            heatLevel: "high",
            isPassiveDwell: true,
            prunableInLazy: true,
            prunableInBasic: false,
            usesSecondaryVessel: true,
            defaultSensoryCue: {
              type: "touch",
              cueText: "Starches are cooked tender in a separate pot while the main skillet sears",
            },
          },
          {
            id: "hard_sear_main",
            operation: "sear_protein",
            phase: "main",
            dependsOn: ["prep_dry_and_cut"],
            consumedRoles: ["fat_cooking", "protein"],
            tempC: 200,
            heatLevel: "medium_high",
            isPassiveDwell: true,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sound",
              cueText:
                "Brisk, steady sizzle with deep golden-brown crust releasing naturally from the pan",
            },
          },
          {
            id: "saute_accompaniments",
            operation: "saute_vegetables",
            phase: "main",
            dependsOn: ["hard_sear_main"],
            consumedRoles: [
              "veg_dense",
              "aromatic_hardy",
              "veg_medium",
              "aromatic_delicate",
              "veg_leafy",
            ],
            tempC: 180,
            heatLevel: "medium",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "smell",
              cueText: "Nutty seared fond mingles with sweet, fragrant aromatics",
            },
          },
          {
            id: "deglaze_pan_sauce",
            operation: "deglaze_simmer",
            phase: "finish",
            dependsOn: ["saute_accompaniments", "boil_starch_side"],
            consumedRoles: ["liquid_sauce", "acid", "starch_simmer", "starch_boil"],
            tempC: 115,
            heatLevel: "medium_low",
            isPassiveDwell: false,
            prunableInLazy: true, // Lazy skips separate pan-sauce reduction
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Simmering liquid dissolves caramelized fond into a concentrated pan jus",
            },
          },
          {
            id: "mount_pan_sauce",
            operation: "emulsify_mount",
            phase: "finish",
            dependsOn: ["deglaze_pan_sauce"],
            consumedRoles: ["fat_mount"],
            tempC: 70,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: true,
            prunableInBasic: true,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Glossy, emulsified pan glaze coats the seared centerpiece",
            },
          },
          {
            id: "finish_sear",
            operation: "finish_garnish",
            phase: "finish",
            dependsOn: ["mount_pan_sauce"],
            consumedRoles: ["veg_leafy", "egg", "acid", "herb_finish", "crunch_finish"],
            tempC: 65,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Rested juices redistribute evenly with a bright, vibrant finish",
            },
          },
        ],
      };

    case "composed-bowl":
      return {
        archetype: "composed-bowl",
        nodes: [
          {
            id: "prep_bowl",
            operation: "prep",
            phase: "prep",
            dependsOn: [],
            consumedRoles: [
              "protein",
              "starch_simmer",
              "veg_dense",
              "veg_medium",
              "veg_leafy",
              "aromatic_hardy",
            ],
            tempC: 20,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: true,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "touch",
              cueText:
                "Crisp produce is evenly cut and ready-to-eat grains or beans are drained dry",
            },
          },
          {
            id: "warm_bowl_core",
            operation: "sear_protein",
            phase: "main",
            dependsOn: ["prep_bowl"],
            consumedRoles: ["protein", "starch_simmer", "veg_dense"],
            tempC: 165,
            heatLevel: "medium",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Warm centerpiece elements are cooked through cleanly without scorching",
            },
          },
          {
            id: "whisk_bowl_dressing",
            operation: "whisk_dressing",
            phase: "prep",
            dependsOn: ["prep_bowl"],
            consumedRoles: [
              "fat_cooking",
              "fat_mount",
              "acid",
              "liquid_sauce",
              "aromatic_delicate",
            ],
            tempC: 20,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: true,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Dressing emulsifies into a bright, glossy coating",
            },
          },
          {
            id: "assemble_composed_bowl",
            operation: "assemble_cold",
            phase: "finish",
            dependsOn: ["warm_bowl_core", "whisk_bowl_dressing"],
            consumedRoles: [
              "protein",
              "starch_simmer",
              "veg_medium",
              "veg_leafy",
              "herb_finish",
              "crunch_finish",
            ],
            tempC: 20,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText:
                "Contrasting warm, crisp, creamy, and crunchy bowl layers stay distinct and vibrant",
            },
          },
        ],
      };

    case "handheld-wrap":
      return {
        archetype: "handheld-wrap",
        nodes: [
          {
            id: "prep_wrap_fillings",
            operation: "prep",
            phase: "prep",
            dependsOn: [],
            consumedRoles: ["protein", "veg_medium", "aromatic_hardy", "veg_leafy"],
            tempC: 20,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: true,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "touch",
              cueText: "Fillings are uniformly sliced so the flatbread or wrap folds cleanly",
            },
          },
          {
            id: "sear_wrap_protein",
            operation: "sear_protein",
            phase: "main",
            dependsOn: ["prep_wrap_fillings"],
            consumedRoles: ["protein", "egg"],
            tempC: 185,
            heatLevel: "medium_high",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Sizzling, well-seasoned filling develops light golden char at the edges",
            },
          },
          {
            id: "saute_wrap_veg",
            operation: "saute_vegetables",
            phase: "main",
            dependsOn: ["sear_wrap_protein"],
            consumedRoles: ["veg_dense", "veg_medium", "aromatic_hardy", "aromatic_delicate"],
            tempC: 180,
            heatLevel: "medium_high",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Blistered vegetables turn crisp-tender without releasing excess liquid",
            },
          },
          {
            id: "toast_handheld_wrap",
            operation: "toast_wrap",
            phase: "main",
            dependsOn: ["saute_wrap_veg"],
            consumedRoles: ["starch_simmer", "starch_roast", "fat_mount", "liquid_sauce"],
            tempC: 185,
            heatLevel: "medium_high",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sound",
              cueText: "Wrap or bread crisps golden-spot browned while fillings and cheese fuse",
            },
          },
          {
            id: "finish_wrap",
            operation: "finish_garnish",
            phase: "finish",
            dependsOn: ["toast_handheld_wrap"],
            consumedRoles: ["veg_leafy", "acid", "herb_finish", "crunch_finish"],
            tempC: 60,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "touch",
              cueText: "Crisp exterior gives way to bright herbs and creamy cool contrast inside",
            },
          },
        ],
      };

    case "baked-gratin":
      return {
        archetype: "baked-gratin",
        nodes: [
          {
            id: "prep_gratin_layers",
            operation: "prep",
            phase: "prep",
            dependsOn: [],
            consumedRoles: [
              "protein",
              "veg_dense",
              "starch_simmer",
              "veg_medium",
              "aromatic_hardy",
            ],
            tempC: 20,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: true,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "touch",
              cueText: "Starch and filling components are uniformly portioned for even oven heat",
            },
          },
          {
            id: "simmer_gratin_ragout",
            operation: "deglaze_simmer",
            phase: "main",
            dependsOn: ["prep_gratin_layers"],
            consumedRoles: [
              "protein",
              "aromatic_hardy",
              "aromatic_delicate",
              "veg_medium",
              "liquid_sauce",
              "starch_simmer",
              "starch_boil",
            ],
            tempC: 135,
            heatLevel: "medium",
            isPassiveDwell: false,
            prunableInLazy: true,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Savory base thickens so the baked filling holds cleanly without weeping",
            },
          },
          {
            id: "bake_gratin_crust",
            operation: "bake_gratin",
            phase: "main",
            dependsOn: ["simmer_gratin_ragout"],
            consumedRoles: ["veg_dense", "fat_mount", "egg"],
            tempC: 195,
            heatLevel: "medium_high",
            isPassiveDwell: true,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "sight",
              cueText: "Top layer bubbles around the edges with a deep golden, blistered crust",
            },
          },
          {
            id: "finish_gratin",
            operation: "finish_garnish",
            phase: "finish",
            dependsOn: ["bake_gratin_crust"],
            consumedRoles: ["acid", "herb_finish", "veg_leafy", "crunch_finish"],
            tempC: 70,
            heatLevel: "off",
            isPassiveDwell: false,
            prunableInLazy: false,
            prunableInBasic: false,
            defaultSensoryCue: {
              type: "touch",
              cueText: "5-minute rest lets sauces set cleanly for cohesive serving slices",
            },
          },
        ],
      };
  }
}
