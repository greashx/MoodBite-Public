import type { AccentRole } from "../types";

/**
 * MoodBite Engine 4.0 — Wave 2.1:
 * Unified Culinary Category Inheritance Archetypes
 *
 * Single source of truth for physical cooking properties, 12D sensory vectors,
 * 5D culinary graph functional roles, emulsifiers, concentration portion tiers,
 * and food-safety classifications across every ingredient class.
 */

export const FLAVOR_AXES_12D = [
  "sweet",
  "salty",
  "sour",
  "bitter",
  "umami",
  "fat",
  "heat",
  "astringency",
  "moisture",
  "crunch",
  "alliaceous",
  "herbaceous",
] as const;

export type FlavorAxis12D = (typeof FLAVOR_AXES_12D)[number];

export interface FlavorVector12D {
  sweet: number;
  salty: number;
  sour: number;
  bitter: number;
  umami: number;
  fat: number;
  heat: number;
  astringency: number;
  moisture: number;
  crunch: number;
  alliaceous: number;
  herbaceous: number;
}

export type CulinaryRoleSlot =
  | "protein"
  | "egg"
  | "starch_boil"
  | "starch_simmer"
  | "starch_roast"
  | "veg_dense"
  | "veg_medium"
  | "veg_leafy"
  | "aromatic_hardy"
  | "aromatic_delicate"
  | "fat_cooking"
  | "fat_mount"
  | "acid"
  | "liquid_sauce"
  | "herb_finish"
  | "crunch_finish";

export type PrepCutType =
  | "pat_dry"
  | "dice"
  | "cube"
  | "slice"
  | "florets"
  | "mince"
  | "tear"
  | "whisk"
  | "rinse"
  | "whole";

export type CulinaryProceduralHint =
  | "skin_side_sear"
  | "undisturbed_tofu_crust"
  | "gentle_egg_curd"
  | "brown_mince"
  | "render_crisp_fat"
  | "warm_legume"
  | "warm_cooked_protein";

export interface CulinaryPhysicsProfile {
  role: CulinaryRoleSlot;
  /** Relative thermal mass / density in [0.05, 1.0]; higher requires longer heat penetration */
  thermalDensity: number;
  /** Target active cooking exposure in seconds at reference 180°C */
  referenceCookSec: number;
  /** Hard burn/scorch ceiling in seconds under direct dry heat (>=175°C) */
  burnThresholdSec: number;
  /** USDA food-safety minimum internal temperature in °C, if applicable */
  minSafeTempC: number | null;
  /** Moisture release rate under heat */
  waterReleaseRate: "low" | "medium" | "high";
  /** Default knife / hand prep transition */
  defaultCut: PrepCutType;
  /** Optional specialized procedural cue */
  proceduralHint?: CulinaryProceduralHint | undefined;
}

export type Culinary5DRole =
  | "bulk_protein"
  | "structural_starch"
  | "acid_brightener"
  | "emulsifier"
  | "fond_generator"
  | "aromatic"
  | "crunch_element"
  | "finishing_fat"
  | "binder";

export type EmulsifierKind =
  "amphiphilic_lipid" | "egg_lecithin" | "starch_gel" | "mustard_mucilage" | "dairy_casein";

export type PortionCapTier =
  | "bulk_protein"
  | "starch"
  | "produce"
  | "rich_dairy"
  | "lipid"
  | "sauce_paste"
  | "spice_seasoning"
  | "bulk_liquid"
  | "garnish";

export type FoodSafetyTag =
  | "raw_poultry_74c"
  | "ground_meat_71c"
  | "red_meat_63c"
  | "seafood_63c"
  | "egg_71c"
  | "reheat_74c"
  | "ready_to_eat"
  | "none";

export type CulinaryCategoryId =
  | "poultry_cutlet"
  | "poultry_dark"
  | "whole_red_meat"
  | "pork_cut"
  | "ground_meat"
  | "cured_rendering_fat"
  | "ready_cooked_meat"
  | "skin_on_fish"
  | "delicate_seafood"
  | "canned_seafood_rte"
  | "plant_protein_searing"
  | "grilling_cheese"
  | "cooked_legume"
  | "avian_egg"
  | "absorption_grain"
  | "quick_absorption_grain"
  | "oat_porridge"
  | "cooked_grain_rte"
  | "boil_pasta"
  | "quick_pasta_noodle"
  | "ready_flatbread_or_bread"
  | "roasting_tuber"
  | "dense_root_veg"
  | "cruciferous_floret"
  | "riced_crucifer"
  | "shredded_cabbage_veg"
  | "tender_fruiting_veg"
  | "juicy_tomato_veg"
  | "quick_sweet_veg"
  | "wilting_leafy_green"
  | "crisp_salad_item"
  | "sweet_fruit"
  | "hardy_allium"
  | "delicate_scorch_aromatic"
  | "scallion_chive_finish"
  | "dry_bloom_spice"
  | "fresh_herb_finish"
  | "woody_aromatic_herb"
  | "cooking_lipid"
  | "finishing_fat_emulsifier"
  | "sesame_finishing_oil"
  | "creamy_cooking_base"
  | "melting_umami_cheese"
  | "cold_emulsion_dip"
  | "concentrated_umami_sauce"
  | "sweet_glaze_paste"
  | "bulk_simmer_liquid"
  | "bright_acid"
  | "crunch_topper";

export interface CulinaryCategorySpec {
  id: CulinaryCategoryId;
  label: string;
  physics: CulinaryPhysicsProfile;
  defaultVector12D: FlavorVector12D;
  legacy12DNodeId: string;
  legacy5DNodeId: string;
  legacy5DRoles: Culinary5DRole[];
  waterContent: "low" | "medium" | "high";
  emulsifierType?: EmulsifierKind | undefined;
  smokePointC?: number | undefined;
  portionTier: PortionCapTier;
  safetyTag: FoodSafetyTag;
  isCondiment: boolean;
  isMealBase: boolean;
  defaultBridgeRole?: AccentRole | undefined;
}

function v(partial: Partial<FlavorVector12D>): FlavorVector12D {
  return {
    sweet: partial.sweet ?? 0,
    salty: partial.salty ?? 0,
    sour: partial.sour ?? 0,
    bitter: partial.bitter ?? 0,
    umami: partial.umami ?? 0,
    fat: partial.fat ?? 0,
    heat: partial.heat ?? 0,
    astringency: partial.astringency ?? 0,
    moisture: partial.moisture ?? 0,
    crunch: partial.crunch ?? 0,
    alliaceous: partial.alliaceous ?? 0,
    herbaceous: partial.herbaceous ?? 0,
  };
}

export const CULINARY_CATEGORIES: Record<CulinaryCategoryId, CulinaryCategorySpec> = {
  poultry_cutlet: {
    id: "poultry_cutlet",
    label: "Lean Poultry Cutlet",
    physics: {
      role: "protein",
      thermalDensity: 0.74,
      referenceCookSec: 420,
      burnThresholdSec: 660,
      minSafeTempC: 74,
      waterReleaseRate: "medium",
      defaultCut: "pat_dry",
    },
    defaultVector12D: v({ umami: 0.65, salty: 0.15, moisture: 0.55, fat: 0.18 }),
    legacy12DNodeId: "chicken",
    legacy5DNodeId: "chicken",
    legacy5DRoles: ["bulk_protein", "fond_generator"],
    waterContent: "medium",
    portionTier: "bulk_protein",
    safetyTag: "raw_poultry_74c",
    isCondiment: false,
    isMealBase: true,
  },
  poultry_dark: {
    id: "poultry_dark",
    label: "Rich Poultry Thighs & Dark Meat",
    physics: {
      role: "protein",
      thermalDensity: 0.78,
      referenceCookSec: 450,
      burnThresholdSec: 720,
      minSafeTempC: 74,
      waterReleaseRate: "medium",
      defaultCut: "pat_dry",
    },
    defaultVector12D: v({ umami: 0.75, salty: 0.15, moisture: 0.58, fat: 0.38 }),
    legacy12DNodeId: "chicken",
    legacy5DNodeId: "chicken",
    legacy5DRoles: ["bulk_protein", "fond_generator"],
    waterContent: "medium",
    portionTier: "bulk_protein",
    safetyTag: "raw_poultry_74c",
    isCondiment: false,
    isMealBase: true,
  },
  whole_red_meat: {
    id: "whole_red_meat",
    label: "Red Meat Steak & Roast Cuts",
    physics: {
      role: "protein",
      thermalDensity: 0.8,
      referenceCookSec: 330,
      burnThresholdSec: 540,
      minSafeTempC: 63,
      waterReleaseRate: "medium",
      defaultCut: "pat_dry",
    },
    defaultVector12D: v({ umami: 0.85, fat: 0.42, salty: 0.15, moisture: 0.48 }),
    legacy12DNodeId: "beef",
    legacy5DNodeId: "beef",
    legacy5DRoles: ["bulk_protein", "fond_generator"],
    waterContent: "medium",
    portionTier: "bulk_protein",
    safetyTag: "red_meat_63c",
    isCondiment: false,
    isMealBase: true,
  },
  pork_cut: {
    id: "pork_cut",
    label: "Pork Chops & Loin",
    physics: {
      role: "protein",
      thermalDensity: 0.76,
      referenceCookSec: 390,
      burnThresholdSec: 600,
      minSafeTempC: 63,
      waterReleaseRate: "medium",
      defaultCut: "pat_dry",
    },
    defaultVector12D: v({ umami: 0.74, fat: 0.4, sweet: 0.12, moisture: 0.5 }),
    legacy12DNodeId: "pork",
    legacy5DNodeId: "pork",
    legacy5DRoles: ["bulk_protein", "fond_generator"],
    waterContent: "medium",
    portionTier: "bulk_protein",
    safetyTag: "red_meat_63c",
    isCondiment: false,
    isMealBase: true,
  },
  ground_meat: {
    id: "ground_meat",
    label: "Ground Meat & Raw Sausage",
    physics: {
      role: "protein",
      thermalDensity: 0.74,
      referenceCookSec: 360,
      burnThresholdSec: 540,
      minSafeTempC: 71,
      waterReleaseRate: "high",
      defaultCut: "whole",
      proceduralHint: "brown_mince",
    },
    defaultVector12D: v({ umami: 0.82, fat: 0.52, salty: 0.25, moisture: 0.42 }),
    legacy12DNodeId: "beef",
    legacy5DNodeId: "beef",
    legacy5DRoles: ["bulk_protein", "fond_generator"],
    waterContent: "medium",
    portionTier: "bulk_protein",
    safetyTag: "ground_meat_71c",
    isCondiment: false,
    isMealBase: true,
  },
  cured_rendering_fat: {
    id: "cured_rendering_fat",
    label: "Cured Pork & Rendering Meats",
    physics: {
      role: "protein",
      thermalDensity: 0.58,
      referenceCookSec: 270,
      burnThresholdSec: 450,
      minSafeTempC: 63,
      waterReleaseRate: "low",
      defaultCut: "dice",
      proceduralHint: "render_crisp_fat",
    },
    defaultVector12D: v({ umami: 0.88, salty: 0.85, fat: 0.82, crunch: 0.45 }),
    legacy12DNodeId: "bacon_sausage",
    legacy5DNodeId: "pork",
    legacy5DRoles: ["bulk_protein", "fond_generator", "finishing_fat"],
    waterContent: "low",
    portionTier: "bulk_protein",
    safetyTag: "red_meat_63c",
    isCondiment: false,
    isMealBase: true,
  },
  ready_cooked_meat: {
    id: "ready_cooked_meat",
    label: "Pre-Cooked & Smoked Meats",
    physics: {
      role: "protein",
      thermalDensity: 0.38,
      referenceCookSec: 180,
      burnThresholdSec: 360,
      minSafeTempC: 74,
      waterReleaseRate: "low",
      defaultCut: "slice",
      proceduralHint: "warm_cooked_protein",
    },
    defaultVector12D: v({ umami: 0.78, salty: 0.55, fat: 0.35, moisture: 0.4 }),
    legacy12DNodeId: "bacon_sausage",
    legacy5DNodeId: "chicken",
    legacy5DRoles: ["bulk_protein"],
    waterContent: "low",
    portionTier: "bulk_protein",
    safetyTag: "reheat_74c",
    isCondiment: false,
    isMealBase: true,
  },
  skin_on_fish: {
    id: "skin_on_fish",
    label: "Rich Fatty & Skin-On Fish",
    physics: {
      role: "protein",
      thermalDensity: 0.6,
      referenceCookSec: 300,
      burnThresholdSec: 420,
      minSafeTempC: 63,
      waterReleaseRate: "medium",
      defaultCut: "pat_dry",
      proceduralHint: "skin_side_sear",
    },
    defaultVector12D: v({ umami: 0.72, fat: 0.65, salty: 0.2, moisture: 0.52 }),
    legacy12DNodeId: "salmon",
    legacy5DNodeId: "fish",
    legacy5DRoles: ["bulk_protein", "fond_generator"],
    waterContent: "medium",
    portionTier: "bulk_protein",
    safetyTag: "seafood_63c",
    isCondiment: false,
    isMealBase: true,
  },
  delicate_seafood: {
    id: "delicate_seafood",
    label: "White Fish & Quick Shellfish",
    physics: {
      role: "protein",
      thermalDensity: 0.42,
      referenceCookSec: 210,
      burnThresholdSec: 300,
      minSafeTempC: 63,
      waterReleaseRate: "high",
      defaultCut: "pat_dry",
    },
    defaultVector12D: v({ umami: 0.64, sweet: 0.18, salty: 0.22, moisture: 0.75 }),
    legacy12DNodeId: "white_fish",
    legacy5DNodeId: "fish",
    legacy5DRoles: ["bulk_protein"],
    waterContent: "high",
    portionTier: "bulk_protein",
    safetyTag: "seafood_63c",
    isCondiment: false,
    isMealBase: true,
  },
  canned_seafood_rte: {
    id: "canned_seafood_rte",
    label: "Ready-to-Eat Canned Seafood",
    physics: {
      role: "protein",
      thermalDensity: 0.28,
      referenceCookSec: 180,
      burnThresholdSec: 360,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
      proceduralHint: "warm_cooked_protein",
    },
    defaultVector12D: v({ umami: 0.8, salty: 0.58, fat: 0.25, moisture: 0.45 }),
    legacy12DNodeId: "white_fish",
    legacy5DNodeId: "fish",
    legacy5DRoles: ["bulk_protein"],
    waterContent: "low",
    portionTier: "bulk_protein",
    safetyTag: "ready_to_eat",
    isCondiment: false,
    isMealBase: true,
  },
  plant_protein_searing: {
    id: "plant_protein_searing",
    label: "Searing Plant Proteins (Tofu/Tempeh)",
    physics: {
      role: "protein",
      thermalDensity: 0.58,
      referenceCookSec: 360,
      burnThresholdSec: 600,
      minSafeTempC: null,
      waterReleaseRate: "high",
      defaultCut: "cube",
      proceduralHint: "undisturbed_tofu_crust",
    },
    defaultVector12D: v({ umami: 0.28, fat: 0.22, moisture: 0.68 }),
    legacy12DNodeId: "tofu",
    legacy5DNodeId: "tofu",
    legacy5DRoles: ["bulk_protein"],
    waterContent: "high",
    portionTier: "bulk_protein",
    safetyTag: "ready_to_eat",
    isCondiment: false,
    isMealBase: true,
  },
  grilling_cheese: {
    id: "grilling_cheese",
    label: "Grilling Cheese (Halloumi/Paneer)",
    physics: {
      role: "protein",
      thermalDensity: 0.56,
      referenceCookSec: 270,
      burnThresholdSec: 450,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "slice",
      proceduralHint: "undisturbed_tofu_crust",
    },
    defaultVector12D: v({ umami: 0.7, salty: 0.75, fat: 0.72, crunch: 0.25 }),
    legacy12DNodeId: "halloumi_paneer",
    legacy5DNodeId: "parmesan",
    legacy5DRoles: ["bulk_protein", "fond_generator"],
    waterContent: "low",
    emulsifierType: "dairy_casein",
    portionTier: "bulk_protein",
    safetyTag: "ready_to_eat",
    isCondiment: false,
    isMealBase: true,
  },
  cooked_legume: {
    id: "cooked_legume",
    label: "Cooked Beans, Chickpeas & Lentils",
    physics: {
      role: "protein",
      thermalDensity: 0.48,
      referenceCookSec: 300,
      burnThresholdSec: 720,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "rinse",
      proceduralHint: "warm_legume",
    },
    defaultVector12D: v({ umami: 0.35, sweet: 0.14, moisture: 0.52, salty: 0.15 }),
    legacy12DNodeId: "beans_legumes",
    legacy5DNodeId: "tofu",
    legacy5DRoles: ["bulk_protein", "binder"],
    waterContent: "medium",
    emulsifierType: "starch_gel",
    portionTier: "bulk_protein",
    safetyTag: "ready_to_eat",
    isCondiment: false,
    isMealBase: true,
  },
  avian_egg: {
    id: "avian_egg",
    label: "Eggs",
    physics: {
      role: "egg",
      thermalDensity: 0.32,
      referenceCookSec: 180,
      burnThresholdSec: 240,
      minSafeTempC: 71,
      waterReleaseRate: "medium",
      defaultCut: "whisk",
      proceduralHint: "gentle_egg_curd",
    },
    defaultVector12D: v({ fat: 0.45, umami: 0.52, moisture: 0.65, salty: 0.12 }),
    legacy12DNodeId: "egg",
    legacy5DNodeId: "egg",
    legacy5DRoles: ["bulk_protein", "emulsifier", "binder"],
    waterContent: "medium",
    emulsifierType: "egg_lecithin",
    portionTier: "bulk_protein",
    safetyTag: "egg_71c",
    isCondiment: false,
    isMealBase: true,
  },
  absorption_grain: {
    id: "absorption_grain",
    label: "Raw Absorption Grains",
    physics: {
      role: "starch_simmer",
      thermalDensity: 0.88,
      referenceCookSec: 900,
      burnThresholdSec: 1200,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "rinse",
    },
    defaultVector12D: v({ sweet: 0.14, moisture: 0.42 }),
    legacy12DNodeId: "rice",
    legacy5DNodeId: "rice",
    legacy5DRoles: ["structural_starch", "binder"],
    waterContent: "low",
    emulsifierType: "starch_gel",
    portionTier: "starch",
    safetyTag: "none",
    isCondiment: false,
    isMealBase: true,
  },
  quick_absorption_grain: {
    id: "quick_absorption_grain",
    label: "Quick Hydration Grains (Couscous)",
    physics: {
      role: "starch_simmer",
      thermalDensity: 0.45,
      referenceCookSec: 300,
      burnThresholdSec: 480,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    },
    defaultVector12D: v({ sweet: 0.12, moisture: 0.38 }),
    legacy12DNodeId: "rice",
    legacy5DNodeId: "rice",
    legacy5DRoles: ["structural_starch"],
    waterContent: "low",
    emulsifierType: "starch_gel",
    portionTier: "starch",
    safetyTag: "none",
    isCondiment: false,
    isMealBase: true,
  },
  oat_porridge: {
    id: "oat_porridge",
    label: "Rolled Oats & Porridge",
    physics: {
      role: "starch_simmer",
      thermalDensity: 0.45,
      referenceCookSec: 300,
      burnThresholdSec: 480,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    },
    defaultVector12D: v({ sweet: 0.16, moisture: 0.48 }),
    legacy12DNodeId: "rice",
    legacy5DNodeId: "rice",
    legacy5DRoles: ["structural_starch", "binder"],
    waterContent: "low",
    emulsifierType: "starch_gel",
    portionTier: "starch",
    safetyTag: "none",
    isCondiment: false,
    isMealBase: true,
  },
  cooked_grain_rte: {
    id: "cooked_grain_rte",
    label: "Pre-Cooked Rice & Grains",
    physics: {
      role: "starch_simmer",
      thermalDensity: 0.4,
      referenceCookSec: 180,
      burnThresholdSec: 300,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    },
    defaultVector12D: v({ sweet: 0.12, moisture: 0.48 }),
    legacy12DNodeId: "rice",
    legacy5DNodeId: "rice",
    legacy5DRoles: ["structural_starch"],
    waterContent: "medium",
    portionTier: "starch",
    safetyTag: "reheat_74c",
    isCondiment: false,
    isMealBase: true,
  },
  boil_pasta: {
    id: "boil_pasta",
    label: "Dried Pasta & Long Noodles",
    physics: {
      role: "starch_boil",
      thermalDensity: 0.72,
      referenceCookSec: 480,
      burnThresholdSec: 900,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    },
    defaultVector12D: v({ sweet: 0.12, salty: 0.08, moisture: 0.45 }),
    legacy12DNodeId: "pasta_noodles",
    legacy5DNodeId: "pasta",
    legacy5DRoles: ["structural_starch", "emulsifier", "binder"],
    waterContent: "low",
    emulsifierType: "starch_gel",
    portionTier: "starch",
    safetyTag: "none",
    isCondiment: false,
    isMealBase: true,
  },
  quick_pasta_noodle: {
    id: "quick_pasta_noodle",
    label: "Quick Noodles, Udon, Rice Noodles & Gnocchi",
    physics: {
      role: "starch_boil",
      thermalDensity: 0.42,
      referenceCookSec: 180,
      burnThresholdSec: 360,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    },
    defaultVector12D: v({ sweet: 0.14, moisture: 0.55 }),
    legacy12DNodeId: "pasta_noodles",
    legacy5DNodeId: "pasta",
    legacy5DRoles: ["structural_starch", "emulsifier", "binder"],
    waterContent: "medium",
    emulsifierType: "starch_gel",
    portionTier: "starch",
    safetyTag: "none",
    isCondiment: false,
    isMealBase: true,
  },
  ready_flatbread_or_bread: {
    id: "ready_flatbread_or_bread",
    label: "Bread, Pita & Tortillas",
    physics: {
      role: "starch_simmer",
      thermalDensity: 0.3,
      referenceCookSec: 180,
      burnThresholdSec: 300,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "slice",
    },
    defaultVector12D: v({ sweet: 0.18, salty: 0.3, crunch: 0.45 }),
    legacy12DNodeId: "bread_tortilla",
    legacy5DNodeId: "pasta",
    legacy5DRoles: ["structural_starch", "crunch_element"],
    waterContent: "low",
    portionTier: "starch",
    safetyTag: "ready_to_eat",
    isCondiment: false,
    isMealBase: true,
  },
  roasting_tuber: {
    id: "roasting_tuber",
    label: "Potatoes & Winter Tubers",
    physics: {
      role: "veg_dense",
      thermalDensity: 0.86,
      referenceCookSec: 720,
      burnThresholdSec: 1080,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "cube",
    },
    defaultVector12D: v({ sweet: 0.25, umami: 0.18, moisture: 0.45, crunch: 0.3 }),
    legacy12DNodeId: "potato",
    legacy5DNodeId: "potato",
    legacy5DRoles: ["structural_starch", "binder"],
    waterContent: "medium",
    emulsifierType: "starch_gel",
    portionTier: "starch",
    safetyTag: "none",
    isCondiment: false,
    isMealBase: true,
  },
  dense_root_veg: {
    id: "dense_root_veg",
    label: "Dense Root Vegetables (Carrots/Beets)",
    physics: {
      role: "veg_dense",
      thermalDensity: 0.68,
      referenceCookSec: 360,
      burnThresholdSec: 660,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "dice",
    },
    defaultVector12D: v({ sweet: 0.55, crunch: 0.55, moisture: 0.5 }),
    legacy12DNodeId: "carrot",
    legacy5DNodeId: "broccoli",
    legacy5DRoles: ["crunch_element"],
    waterContent: "medium",
    portionTier: "produce",
    safetyTag: "none",
    isCondiment: false,
    isMealBase: true,
  },
  cruciferous_floret: {
    id: "cruciferous_floret",
    label: "Cruciferous Florets (Broccoli/Cauliflower)",
    physics: {
      role: "veg_dense",
      thermalDensity: 0.65,
      referenceCookSec: 360,
      burnThresholdSec: 660,
      minSafeTempC: null,
      waterReleaseRate: "medium",
      defaultCut: "florets",
    },
    defaultVector12D: v({ bitter: 0.22, sweet: 0.2, crunch: 0.5, moisture: 0.55, herbaceous: 0.3 }),
    legacy12DNodeId: "broccoli_cauliflower",
    legacy5DNodeId: "broccoli",
    legacy5DRoles: ["crunch_element", "fond_generator"],
    waterContent: "medium",
    portionTier: "produce",
    safetyTag: "none",
    isCondiment: false,
    isMealBase: true,
  },
  riced_crucifer: {
    id: "riced_crucifer",
    label: "Riced Cauliflower & Broccoli",
    physics: {
      role: "veg_medium",
      thermalDensity: 0.35,
      referenceCookSec: 180,
      burnThresholdSec: 360,
      minSafeTempC: null,
      waterReleaseRate: "high",
      defaultCut: "whole",
    },
    defaultVector12D: v({ sweet: 0.18, bitter: 0.15, moisture: 0.72 }),
    legacy12DNodeId: "broccoli_cauliflower",
    legacy5DNodeId: "broccoli",
    legacy5DRoles: ["structural_starch"],
    waterContent: "high",
    portionTier: "produce",
    safetyTag: "none",
    isCondiment: false,
    isMealBase: true,
  },
  shredded_cabbage_veg: {
    id: "shredded_cabbage_veg",
    label: "Cabbage & Brussels Sprouts",
    physics: {
      role: "veg_dense",
      thermalDensity: 0.62,
      referenceCookSec: 360,
      burnThresholdSec: 660,
      minSafeTempC: null,
      waterReleaseRate: "medium",
      defaultCut: "slice",
    },
    defaultVector12D: v({ sweet: 0.28, bitter: 0.2, crunch: 0.55, moisture: 0.6 }),
    legacy12DNodeId: "broccoli_cauliflower",
    legacy5DNodeId: "broccoli",
    legacy5DRoles: ["crunch_element"],
    waterContent: "medium",
    portionTier: "produce",
    safetyTag: "none",
    isCondiment: false,
    isMealBase: true,
  },
  tender_fruiting_veg: {
    id: "tender_fruiting_veg",
    label: "Peppers, Mushrooms, Zucchini & Eggplant",
    physics: {
      role: "veg_medium",
      thermalDensity: 0.48,
      referenceCookSec: 240,
      burnThresholdSec: 480,
      minSafeTempC: null,
      waterReleaseRate: "medium",
      defaultCut: "slice",
    },
    defaultVector12D: v({ sweet: 0.3, moisture: 0.7, crunch: 0.3, umami: 0.2 }),
    legacy12DNodeId: "bell_pepper",
    legacy5DNodeId: "broccoli",
    legacy5DRoles: ["crunch_element", "fond_generator"],
    waterContent: "high",
    portionTier: "produce",
    safetyTag: "none",
    isCondiment: false,
    isMealBase: true,
  },
  juicy_tomato_veg: {
    id: "juicy_tomato_veg",
    label: "Fresh & Cherry Tomatoes",
    physics: {
      role: "veg_medium",
      thermalDensity: 0.36,
      referenceCookSec: 240,
      burnThresholdSec: 480,
      minSafeTempC: null,
      waterReleaseRate: "high",
      defaultCut: "slice",
    },
    defaultVector12D: v({ umami: 0.6, sour: 0.48, sweet: 0.4, moisture: 0.9 }),
    legacy12DNodeId: "tomato",
    legacy5DNodeId: "tomato",
    legacy5DRoles: ["acid_brightener", "fond_generator"],
    waterContent: "high",
    portionTier: "produce",
    safetyTag: "ready_to_eat",
    isCondiment: false,
    isMealBase: true,
  },
  quick_sweet_veg: {
    id: "quick_sweet_veg",
    label: "Sweet Corn & Green Peas",
    physics: {
      role: "veg_medium",
      thermalDensity: 0.32,
      referenceCookSec: 180,
      burnThresholdSec: 360,
      minSafeTempC: null,
      waterReleaseRate: "medium",
      defaultCut: "whole",
    },
    defaultVector12D: v({ sweet: 0.65, moisture: 0.62, crunch: 0.25 }),
    legacy12DNodeId: "peas_green",
    legacy5DNodeId: "broccoli",
    legacy5DRoles: ["crunch_element"],
    waterContent: "medium",
    portionTier: "produce",
    safetyTag: "ready_to_eat",
    isCondiment: false,
    isMealBase: true,
  },
  wilting_leafy_green: {
    id: "wilting_leafy_green",
    label: "Spinach, Bok Choy & Tender Greens",
    physics: {
      role: "veg_leafy",
      thermalDensity: 0.16,
      referenceCookSec: 60,
      burnThresholdSec: 120,
      minSafeTempC: null,
      waterReleaseRate: "high",
      defaultCut: "tear",
    },
    defaultVector12D: v({ herbaceous: 0.55, bitter: 0.25, astringency: 0.2, moisture: 0.85 }),
    legacy12DNodeId: "spinach_greens",
    legacy5DNodeId: "broccoli",
    legacy5DRoles: ["aromatic"],
    waterContent: "high",
    portionTier: "produce",
    safetyTag: "ready_to_eat",
    isCondiment: false,
    isMealBase: true,
  },
  crisp_salad_item: {
    id: "crisp_salad_item",
    label: "Cucumber, Avocado & Fresh Salad Veg",
    physics: {
      role: "herb_finish",
      thermalDensity: 0.12,
      referenceCookSec: 15,
      burnThresholdSec: 30,
      minSafeTempC: null,
      waterReleaseRate: "high",
      defaultCut: "slice",
    },
    defaultVector12D: v({ moisture: 0.88, crunch: 0.55, herbaceous: 0.35 }),
    legacy12DNodeId: "cucumber_fresh",
    legacy5DNodeId: "broccoli",
    legacy5DRoles: ["crunch_element"],
    waterContent: "high",
    portionTier: "produce",
    safetyTag: "ready_to_eat",
    isCondiment: false,
    isMealBase: true,
  },
  sweet_fruit: {
    id: "sweet_fruit",
    label: "Sweet Culinary Fruit",
    physics: {
      role: "veg_medium",
      thermalDensity: 0.28,
      referenceCookSec: 120,
      burnThresholdSec: 240,
      minSafeTempC: null,
      waterReleaseRate: "medium",
      defaultCut: "slice",
    },
    defaultVector12D: v({ sweet: 0.9, moisture: 0.72, sour: 0.12 }),
    legacy12DNodeId: "honey_sweetener",
    legacy5DNodeId: "tomato",
    legacy5DRoles: ["binder"],
    waterContent: "high",
    portionTier: "produce",
    safetyTag: "ready_to_eat",
    isCondiment: false,
    isMealBase: true,
  },
  hardy_allium: {
    id: "hardy_allium",
    label: "Onions & Shallots",
    physics: {
      role: "aromatic_hardy",
      thermalDensity: 0.42,
      referenceCookSec: 240,
      burnThresholdSec: 480,
      minSafeTempC: null,
      waterReleaseRate: "medium",
      defaultCut: "dice",
    },
    defaultVector12D: v({ alliaceous: 0.85, sweet: 0.38, moisture: 0.65 }),
    legacy12DNodeId: "onion_shallot",
    legacy5DNodeId: "onion",
    legacy5DRoles: ["aromatic", "fond_generator"],
    waterContent: "medium",
    portionTier: "produce",
    safetyTag: "none",
    isCondiment: false,
    isMealBase: false,
  },
  delicate_scorch_aromatic: {
    id: "delicate_scorch_aromatic",
    label: "Garlic, Ginger & Fresh Chilies",
    physics: {
      role: "aromatic_delicate",
      thermalDensity: 0.14,
      referenceCookSec: 45,
      burnThresholdSec: 60,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "mince",
    },
    defaultVector12D: v({ alliaceous: 0.9, heat: 0.35, umami: 0.2 }),
    legacy12DNodeId: "garlic",
    legacy5DNodeId: "garlic",
    legacy5DRoles: ["aromatic"],
    waterContent: "low",
    portionTier: "spice_seasoning",
    safetyTag: "ready_to_eat",
    isCondiment: true,
    isMealBase: false,
  },
  scallion_chive_finish: {
    id: "scallion_chive_finish",
    label: "Green Onions, Scallions & Chives",
    physics: {
      role: "herb_finish",
      thermalDensity: 0.12,
      referenceCookSec: 30,
      burnThresholdSec: 45,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "slice",
    },
    defaultVector12D: v({ alliaceous: 0.72, herbaceous: 0.62, crunch: 0.3 }),
    legacy12DNodeId: "scallion",
    legacy5DNodeId: "onion",
    legacy5DRoles: ["aromatic"],
    waterContent: "medium",
    portionTier: "garnish",
    safetyTag: "ready_to_eat",
    isCondiment: true,
    isMealBase: false,
  },
  dry_bloom_spice: {
    id: "dry_bloom_spice",
    label: "Dry Spices, Salt & Chili Flakes",
    physics: {
      role: "aromatic_delicate",
      thermalDensity: 0.08,
      referenceCookSec: 30,
      burnThresholdSec: 45,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    },
    defaultVector12D: v({ heat: 0.65, bitter: 0.2, astringency: 0.25 }),
    legacy12DNodeId: "chili",
    legacy5DNodeId: "chili",
    legacy5DRoles: ["aromatic"],
    waterContent: "low",
    portionTier: "spice_seasoning",
    safetyTag: "ready_to_eat",
    isCondiment: true,
    isMealBase: false,
    defaultBridgeRole: "sweet_heat",
  },
  fresh_herb_finish: {
    id: "fresh_herb_finish",
    label: "Soft Fresh Herbs (Cilantro/Parsley)",
    physics: {
      role: "herb_finish",
      thermalDensity: 0.08,
      referenceCookSec: 15,
      burnThresholdSec: 30,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "tear",
    },
    defaultVector12D: v({ herbaceous: 0.95, astringency: 0.15 }),
    legacy12DNodeId: "fresh_parsley",
    legacy5DNodeId: "garlic",
    legacy5DRoles: ["aromatic"],
    waterContent: "medium",
    portionTier: "garnish",
    safetyTag: "ready_to_eat",
    isCondiment: true,
    isMealBase: false,
  },
  woody_aromatic_herb: {
    id: "woody_aromatic_herb",
    label: "Woody Herbs (Rosemary/Thyme)",
    physics: {
      role: "herb_finish",
      thermalDensity: 0.14,
      referenceCookSec: 15,
      burnThresholdSec: 30,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    },
    defaultVector12D: v({ herbaceous: 0.92, astringency: 0.35, bitter: 0.2 }),
    legacy12DNodeId: "woody_herbs",
    legacy5DNodeId: "garlic",
    legacy5DRoles: ["aromatic"],
    waterContent: "low",
    portionTier: "spice_seasoning",
    safetyTag: "ready_to_eat",
    isCondiment: true,
    isMealBase: false,
  },
  cooking_lipid: {
    id: "cooking_lipid",
    label: "Cooking Oils & High-Heat Lipids",
    physics: {
      role: "fat_cooking",
      thermalDensity: 0.1,
      referenceCookSec: 30,
      burnThresholdSec: 900,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    },
    defaultVector12D: v({ fat: 1.0, herbaceous: 0.18 }),
    legacy12DNodeId: "olive_oil",
    legacy5DNodeId: "olive_oil",
    legacy5DRoles: ["finishing_fat", "emulsifier"],
    waterContent: "low",
    emulsifierType: "amphiphilic_lipid",
    smokePointC: 210,
    portionTier: "lipid",
    safetyTag: "ready_to_eat",
    isCondiment: true,
    isMealBase: false,
  },
  finishing_fat_emulsifier: {
    id: "finishing_fat_emulsifier",
    label: "Butter & Dairy Mounting Fats",
    physics: {
      role: "fat_mount",
      thermalDensity: 0.12,
      referenceCookSec: 30,
      burnThresholdSec: 90,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    },
    defaultVector12D: v({ fat: 0.95, umami: 0.25, salty: 0.2, sweet: 0.15 }),
    legacy12DNodeId: "butter",
    legacy5DNodeId: "butter",
    legacy5DRoles: ["finishing_fat", "emulsifier"],
    waterContent: "low",
    emulsifierType: "dairy_casein",
    smokePointC: 150,
    portionTier: "lipid",
    safetyTag: "ready_to_eat",
    isCondiment: true,
    isMealBase: false,
  },
  sesame_finishing_oil: {
    id: "sesame_finishing_oil",
    label: "Toasted Sesame Oil",
    physics: {
      role: "herb_finish",
      thermalDensity: 0.1,
      referenceCookSec: 15,
      burnThresholdSec: 45,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    },
    defaultVector12D: v({ fat: 0.95, umami: 0.45, bitter: 0.15 }),
    legacy12DNodeId: "sesame_oil",
    legacy5DNodeId: "olive_oil",
    legacy5DRoles: ["finishing_fat", "aromatic"],
    waterContent: "low",
    emulsifierType: "amphiphilic_lipid",
    smokePointC: 175,
    portionTier: "lipid",
    safetyTag: "ready_to_eat",
    isCondiment: true,
    isMealBase: false,
  },
  creamy_cooking_base: {
    id: "creamy_cooking_base",
    label: "Cream, Milk & Coconut Milk",
    physics: {
      role: "liquid_sauce",
      thermalDensity: 0.42,
      referenceCookSec: 180,
      burnThresholdSec: 600,
      minSafeTempC: null,
      waterReleaseRate: "high",
      defaultCut: "whole",
    },
    defaultVector12D: v({ fat: 0.78, moisture: 0.85, sweet: 0.28, umami: 0.22 }),
    legacy12DNodeId: "cream_coconut",
    legacy5DNodeId: "heavy_cream",
    legacy5DRoles: ["finishing_fat", "emulsifier", "binder"],
    waterContent: "high",
    emulsifierType: "dairy_casein",
    portionTier: "rich_dairy",
    safetyTag: "ready_to_eat",
    isCondiment: false,
    isMealBase: false,
  },
  melting_umami_cheese: {
    id: "melting_umami_cheese",
    label: "Melting & Umami Cheeses",
    physics: {
      role: "veg_medium",
      thermalDensity: 0.24,
      referenceCookSec: 120,
      burnThresholdSec: 360,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    },
    defaultVector12D: v({ umami: 0.88, salty: 0.72, fat: 0.76 }),
    legacy12DNodeId: "cheese_umami",
    legacy5DNodeId: "parmesan",
    legacy5DRoles: ["emulsifier", "finishing_fat", "binder"],
    waterContent: "low",
    emulsifierType: "dairy_casein",
    portionTier: "rich_dairy",
    safetyTag: "ready_to_eat",
    isCondiment: false,
    isMealBase: false,
    defaultBridgeRole: "umami",
  },
  cold_emulsion_dip: {
    id: "cold_emulsion_dip",
    label: "Cold Emulsions, Yogurt, Mustard & Pesto",
    physics: {
      role: "herb_finish",
      thermalDensity: 0.16,
      referenceCookSec: 15,
      burnThresholdSec: 45,
      minSafeTempC: null,
      waterReleaseRate: "medium",
      defaultCut: "whole",
    },
    defaultVector12D: v({ fat: 0.65, sour: 0.35, umami: 0.35, salty: 0.45 }),
    legacy12DNodeId: "mustard",
    legacy5DNodeId: "mustard",
    legacy5DRoles: ["emulsifier", "finishing_fat"],
    waterContent: "medium",
    emulsifierType: "mustard_mucilage",
    portionTier: "sauce_paste",
    safetyTag: "ready_to_eat",
    isCondiment: true,
    isMealBase: false,
  },
  concentrated_umami_sauce: {
    id: "concentrated_umami_sauce",
    label: "Soy Sauce & Concentrated Umami Pastes",
    physics: {
      role: "liquid_sauce",
      thermalDensity: 0.24,
      referenceCookSec: 180,
      burnThresholdSec: 600,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    },
    defaultVector12D: v({ umami: 0.96, salty: 0.88, sweet: 0.18 }),
    legacy12DNodeId: "soy_sauce",
    legacy5DNodeId: "soy_sauce",
    legacy5DRoles: ["fond_generator", "aromatic"],
    waterContent: "low",
    portionTier: "sauce_paste",
    safetyTag: "ready_to_eat",
    isCondiment: true,
    isMealBase: false,
    defaultBridgeRole: "umami",
  },
  sweet_glaze_paste: {
    id: "sweet_glaze_paste",
    label: "Honey, Glazes & Miso/Tomato Pastes",
    physics: {
      role: "liquid_sauce",
      thermalDensity: 0.24,
      referenceCookSec: 180,
      burnThresholdSec: 600,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    },
    defaultVector12D: v({ sweet: 0.88, umami: 0.3, sour: 0.15 }),
    legacy12DNodeId: "honey_sweetener",
    legacy5DNodeId: "tomato",
    legacy5DRoles: ["fond_generator", "binder"],
    waterContent: "low",
    portionTier: "sauce_paste",
    safetyTag: "ready_to_eat",
    isCondiment: true,
    isMealBase: false,
  },
  bulk_simmer_liquid: {
    id: "bulk_simmer_liquid",
    label: "Broth, Passata & Simmer Tomatoes",
    physics: {
      role: "liquid_sauce",
      thermalDensity: 0.5,
      referenceCookSec: 180,
      burnThresholdSec: 600,
      minSafeTempC: null,
      waterReleaseRate: "high",
      defaultCut: "whole",
    },
    defaultVector12D: v({ moisture: 0.96, umami: 0.55, salty: 0.38 }),
    legacy12DNodeId: "broth_stock",
    legacy5DNodeId: "tomato",
    legacy5DRoles: ["binder"],
    waterContent: "high",
    portionTier: "bulk_liquid",
    safetyTag: "ready_to_eat",
    isCondiment: false,
    isMealBase: false,
  },
  bright_acid: {
    id: "bright_acid",
    label: "Citrus, Vinegars & Brined Capers",
    physics: {
      role: "acid",
      thermalDensity: 0.1,
      referenceCookSec: 30,
      burnThresholdSec: 180,
      minSafeTempC: null,
      waterReleaseRate: "high",
      defaultCut: "slice",
    },
    defaultVector12D: v({ sour: 0.94, astringency: 0.38, moisture: 0.8 }),
    legacy12DNodeId: "lemon",
    legacy5DNodeId: "lemon",
    legacy5DRoles: ["acid_brightener"],
    waterContent: "high",
    portionTier: "sauce_paste",
    safetyTag: "ready_to_eat",
    isCondiment: true,
    isMealBase: false,
    defaultBridgeRole: "acid",
  },
  crunch_topper: {
    id: "crunch_topper",
    label: "Seeds, Nuts & Crispy Garnishes",
    physics: {
      role: "crunch_finish",
      thermalDensity: 0.1,
      referenceCookSec: 20,
      burnThresholdSec: 60,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    },
    defaultVector12D: v({ crunch: 0.95, fat: 0.65, umami: 0.25 }),
    legacy12DNodeId: "toasted_nuts_seeds",
    legacy5DNodeId: "nuts_seeds",
    legacy5DRoles: ["crunch_element"],
    waterContent: "low",
    portionTier: "garnish",
    safetyTag: "ready_to_eat",
    isCondiment: true,
    isMealBase: false,
    defaultBridgeRole: "crunch",
  },
};
