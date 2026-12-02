import type {
  CookingPhase,
  DishConcept,
  PantryItem,
  SensoryCue,
  StepNodeHeat,
  TierId,
} from "../types";
import { getPairingAffinity } from "../culinaryGraph";
import { assessItemPerishability } from "../perishabilityEngine";
import { resolveRecipePortion, parseQuantity } from "@/utils/quantityDeduction";
import { resolveEnglishCanonicalIngredient } from "../../i18n/culinaryDictionary";
import { computePairwiseComplementarity12D } from "./flavorVector12D";
import {
  type CulinaryPhysicsProfile,
  type CulinaryProceduralHint,
  type CulinaryRoleSlot,
  type PrepCutType,
} from "./culinaryCategories";
import { resolveCulinaryItem } from "./culinaryRegistry";

import {
  type DagOperationKind,
  type DagStageNode,
  type MasterArchetypeDag,
  buildMasterArchetypeDag,
} from "./cookingDagArchetypes";

export {
  type CulinaryPhysicsProfile,
  type CulinaryProceduralHint,
  type CulinaryRoleSlot,
  type PrepCutType,
  type DagOperationKind,
  type DagStageNode,
  type MasterArchetypeDag,
  buildMasterArchetypeDag,
};

/**
 * MoodBite Engine 3.0 / 4.0 — Phase 1.2a:
 * Immutable Physical Culinary Metadata, Master Archetype DAG Topologies & Tier Subgraph Pruning
 */

export interface PantrySlotItem {
  name: string;
  amount: string;
  isFromPantry: boolean;
  isStaple: boolean;
  isOptionalAccent?: boolean;
  physics: CulinaryPhysicsProfile;
}

function toCanonicalLower(rawName: string): string {
  const raw = (rawName || "").trim();
  if (!raw) return "";
  return (resolveEnglishCanonicalIngredient(raw) || raw).toLowerCase().trim();
}

/**
 * Identifies root tubers and winter squashes suitable for crispy skillet hashes
 * (differentiating them from cruciferous vegetables like broccoli or cabbage).
 */
export function isHashTuberOrRoot(rawName: string): boolean {
  return /\b(potato|potatoes|sweet potato|sweet potatoes|yam|butternut|squash|pumpkin|turnip|parsnip|beet|taro|russet|yukon)\b/i.test(
    toCanonicalLower(rawName),
  );
}

/**
 * Pure classifiers differentiating raw wet-cook starches (absorption grains,
 * couscous, dry pasta/noodles) from pre-cooked/flatbread/vegetable lookalikes.
 */
export function isReadyOrFlatbreadStarch(rawName: string): boolean {
  return /\b(cooked|leftover|day[\s-]?old|pre[\s-]?cooked|instant|microwave|bread|toast|tortillas?|pita|naan|flatbread|baguette|bun|roll|wrap|croissant)\b/i.test(
    toCanonicalLower(rawName),
  );
}

export function isCouscousStarch(rawName: string): boolean {
  return /\bcouscous\b/i.test(toCanonicalLower(rawName));
}

export function isRawAbsorptionGrain(rawName: string): boolean {
  const lower = toCanonicalLower(rawName);
  if (!lower) return false;
  if (
    /rice\s*vinegar|rice\s*wine|cauliflower\s*rice|broccoli\s*rice|rice\s*noodles?|rice\s*paper|rice\s*cake|rice\s*flour/i.test(
      lower,
    )
  ) {
    return false;
  }
  if (isReadyOrFlatbreadStarch(lower) || isCouscousStarch(lower)) {
    return false;
  }
  return /\b(rice|quinoa|farro|barley|oats|oatmeal|millet|bulgur|buckwheat|polenta|grits|grain|grains|risotto|arborio|basmati|jasmine)\b/i.test(
    lower,
  );
}

export function isRawBoilPasta(rawName: string): boolean {
  const lower = toCanonicalLower(rawName);
  if (!lower || /\b(cooked|leftover|pre[\s-]?cooked)\b/i.test(lower)) return false;
  return /egg\s*noodle|rice\s*noodle|pasta|spaghetti|penne|rigatoni|fettuccine|linguine|macaroni|udon|ramen|soba|noodles?|gnocchi|orzo|lasagna|fusilli|farfalle|tagliatelle|vermicelli/i.test(
    lower,
  );
}

export function isSweetFruitItem(rawName: string): boolean {
  const lower = toCanonicalLower(rawName);
  if (!lower || /apple\s*cider\s*vinegar|pineapple\s*salsa|tomato/i.test(lower)) return false;
  return /\b(banana|bananas|apple|apples|pear|pears|berries|berry|strawberry|strawberries|blueberry|blueberries|raspberry|raspberries|blackberry|blackberries|peach|peaches|mango|mangoes|pineapple|raisins?|dates?|figs?)\b/i.test(
    lower,
  );
}

export function isOatPorridgeStarch(rawName: string): boolean {
  const lower = toCanonicalLower(rawName);
  if (!lower || /oat\s*milk|oat\s*flour/i.test(lower)) return false;
  return /\b(oats?|oatmeal|rolled oats|quick oats|porridge)\b/i.test(lower);
}

export function isDrySpiceOrSeasoning(rawName: string): boolean {
  const lower = toCanonicalLower(rawName);
  if (!lower) return false;
  return /\b(cumin|paprika|smoked\s+paprika|turmeric|curry\s+powder|chili\s+powder|chilli\s+powder|cayenne|cinnamon|coriander\s+powder|ground\s+coriander|garam\s+masala|five[\s-]?spice|allspice|nutmeg|cardamom|za'?atar|zaatar|sumac|italian\s+seasoning|herbe?s\s+de\s+provence|garlic\s+powder|onion\s+powder|dried\s+oregano|dried\s+thyme|dried\s+basil|dried\s+rosemary|dried\s+dill|bay\s+lea(?:f|ves)|red\s+(?:pepper|chili)\s+flakes|chili\s+flakes|taco\s+seasoning|cajun\s+seasoning|everything\s+bagel\s+seasoning)\b/i.test(
    lower,
  );
}

export function isReadyToEatOrCuredProtein(rawName: string): boolean {
  const lower = toCanonicalLower(rawName);
  if (!lower) return false;
  return /\b(canned\s+tuna|tuna\s+in\s+(?:water|oil)|canned\s+(?:pink\s+)?salmon|smoked\s+salmon|lox|sardines?|anchov(?:y|ies)|canned\s+chicken|rotisserie\s+chicken|roast(?:ed)?\s+chicken|cooked\s+chicken|shredded\s+chicken|leftover\s+chicken|cooked\s+beef|cooked\s+pork|cooked\s+turkey|deli\s+turkey|deli\s+ham|(?:smoked\s+|glazed\s+)?ham|prosciutto|salami|pepperoni|kielbasa|smoked\s+sausage|cooked\s+shrimp|frozen\s+meatballs?|cooked\s+meatballs?)\b/i.test(
    lower,
  );
}

export function isBonelessCutletPoultry(rawName: string): boolean {
  const lower = toCanonicalLower(rawName);
  if (!lower) return false;
  return /\b(chicken\s*breasts?|turkey\s*breasts?|chicken\s*fillets?|chicken\s*cutlets?|chicken\s*tenders?|chicken\s*tenderloins?)\b/i.test(
    lower,
  );
}

export function isFreshSaladOrCoolItem(rawName: string): boolean {
  const lower = toCanonicalLower(rawName);
  if (!lower || /\b(?:olive\s+oil|avocado\s+oil|salad\s+oil)\b/i.test(lower)) return false;
  return /\b(lettuce|romaine|iceberg|butter\s+lettuce|bibb\s+lettuce|mixed\s+greens|salad\s+greens|spring\s+mix|mesclun|microgreens|alfalfa\s+sprouts|cucumber|cucumbers|avocado|avocados|guacamole|radish|radishes|pickles?|pickled\s+\w+|(?:black|green|kalamata)\s+olives?|olives|capers?)\b/i.test(
    lower,
  );
}

export function isColdEmulsionOrDipSauce(rawName: string): boolean {
  const lower = toCanonicalLower(rawName);
  if (!lower) return false;
  return /\b(mayonnaise|mayo|aioli|tzatziki|hummus|baba\s+ganoush|ranch|caesar\s+dressing|vinaigrette|salad\s+dressing|sour\s+cream|greek\s+yogurt|yogurt)\b/i.test(
    lower,
  );
}

export function isSugarOrThickPasteGlaze(rawName: string): boolean {
  const lower = toCanonicalLower(rawName);
  if (!lower) return false;
  return /\b(honey|maple\s+syrup|maple|agave|molasses|jam|jelly|peanut\s+butter|almond\s+butter|nut\s+butter|tahini|miso|gochujang|harissa|tomato\s+paste|curry\s+paste|hoisin)\b/i.test(
    lower,
  );
}

export function isMeltingOrSoftCheese(rawName: string): boolean {
  const lower = toCanonicalLower(rawName);
  if (!lower || /\b(halloumi|paneer|queso\s+fresco|manouri|kasseri)\b/i.test(lower)) return false;
  return /\b(cheese|parmesan|pecorino|feta|cheddar|mozzarella|gruyere|gouda|swiss|provolone|brie|camembert|ricotta|burrata|mascarpone|goat\s+cheese|cream\s+cheese|cottage\s+cheese|monterey\s+jack|pepper\s+jack|colby|havarti|fontina|asiago|manchego|blue\s+cheese|gorgonzola|queso)\b/i.test(
    lower,
  );
}

export function requiresWetSimmerOrBoil(item: PantrySlotItem): boolean {
  return (
    (item.physics.role === "starch_boil" || item.physics.role === "starch_simmer") &&
    !isReadyOrFlatbreadStarch(item.name)
  );
}

/**
 * Classifies any ingredient name into immutable physical metadata.
 * Enforces strict collision guards (e.g., Eggplant -> veg_medium, Egg Noodles -> starch_boil, Eggs -> egg).
 */
export function getIngredientPhysics(rawName: string): CulinaryPhysicsProfile {
  const lower = toCanonicalLower(rawName);

  // 1. Collision guards first
  if (
    /\b(broth|stock|fish\s*sauce|oyster\s*sauce|worcestershire|bouillon|demi[\s-]?glace|gravy)\b/i.test(
      lower,
    )
  ) {
    return {
      role: "liquid_sauce",
      thermalDensity: 0.3,
      referenceCookSec: 180,
      burnThresholdSec: 600,
      minSafeTempC: null,
      waterReleaseRate: "high",
      defaultCut: "whole",
    };
  }
  if (lower.includes("eggplant") || lower.includes("aubergine")) {
    return {
      role: "veg_medium",
      thermalDensity: 0.55,
      referenceCookSec: 360,
      burnThresholdSec: 600,
      minSafeTempC: null,
      waterReleaseRate: "high",
      defaultCut: "cube",
    };
  }
  if (
    /egg\s*noodle|rice\s*noodle|pasta|spaghetti|penne|rigatoni|fettuccine|linguine|macaroni|udon|ramen|soba|noodle|gnocchi|orzo|lasagna|fusilli|farfalle|tagliatelle|vermicelli/i.test(
      lower,
    )
  ) {
    const isPreCooked = /\b(cooked|leftover|pre[\s-]?cooked)\b/i.test(lower);
    const isQuickStarch =
      /\b(gnocchi|rice\s*noodles?|vermicelli|glass\s*noodles?|cellophane\s*noodles?|ramen|soba|udon|fresh\s*pasta|tortellini|ravioli)\b/i.test(
        lower,
      );
    return {
      role: "starch_boil",
      thermalDensity: isPreCooked ? 0.35 : isQuickStarch ? 0.45 : 0.65,
      referenceCookSec: isPreCooked ? (isQuickStarch ? 120 : 180) : isQuickStarch ? 180 : 480,
      burnThresholdSec: isPreCooked || isQuickStarch ? 360 : 900,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    };
  }

  // 2. Eggs (true avian eggs)
  if (/\b(eggs?|egg whites?|egg yolks?)\b/i.test(lower) && !/egg\s*roll|egg\s*tofu/i.test(lower)) {
    return {
      role: "egg",
      thermalDensity: 0.35,
      referenceCookSec: 180,
      burnThresholdSec: 240,
      minSafeTempC: 71,
      waterReleaseRate: "medium",
      defaultCut: "whisk",
      proceduralHint: "gentle_egg_curd",
    };
  }

  // 3. Pre-cooked/Canned/Cured Proteins & Bacon/Ground precedence (above raw seafood/poultry/beef!)
  if (isReadyToEatOrCuredProtein(lower)) {
    return {
      role: "protein",
      thermalDensity: 0.45,
      referenceCookSec: 180,
      burnThresholdSec: 360,
      minSafeTempC: /\b(leftover|cooked|roast(?:ed)?\s+chicken|frozen\s+meatballs?)\b/i.test(lower)
        ? 74
        : null,
      waterReleaseRate: "low",
      defaultCut: "whole",
      proceduralHint: "warm_cooked_protein",
    };
  }
  if (/\b(bacon|pancetta|guanciale|lardon)\b/i.test(lower)) {
    return {
      role: "protein",
      thermalDensity: 0.62,
      referenceCookSec: 270,
      burnThresholdSec: 450,
      minSafeTempC: /\b(chicken|turkey|poultry|duck)\b/i.test(lower) ? 74 : 63,
      waterReleaseRate: "low",
      defaultCut: "slice",
      proceduralHint: "render_crisp_fat",
    };
  }
  if (/\b(ground|mince|minced|sausage|chorizo)\b/i.test(lower)) {
    return {
      role: "protein",
      thermalDensity: 0.68,
      referenceCookSec: 360,
      burnThresholdSec: 540,
      minSafeTempC: /\b(chicken|turkey|poultry|duck)\b/i.test(lower) ? 74 : 71,
      waterReleaseRate: "medium",
      defaultCut: "whole",
      proceduralHint: "brown_mince",
    };
  }

  // 4. Seafood & Fish
  if (/\b(salmon|trout|arctic char)\b/i.test(lower)) {
    return {
      role: "protein",
      thermalDensity: 0.6,
      referenceCookSec: 300,
      burnThresholdSec: 420,
      minSafeTempC: 63,
      waterReleaseRate: "medium",
      defaultCut: "pat_dry",
      proceduralHint: "skin_side_sear",
    };
  }
  if (/\b(shrimp|prawns|scallops|cod|tilapia|halibut|fish|tuna|seafood)\b/i.test(lower)) {
    return {
      role: "protein",
      thermalDensity: 0.45,
      referenceCookSec: 210,
      burnThresholdSec: 300,
      minSafeTempC: 63,
      waterReleaseRate: "medium",
      defaultCut: "pat_dry",
    };
  }

  // 5. Plant Proteins (Tofu / Tempeh / Legumes)
  if (/\b(tofu|tempeh|seitan|halloumi|paneer)\b/i.test(lower)) {
    return {
      role: "protein",
      thermalDensity: 0.6,
      referenceCookSec: 360,
      burnThresholdSec: 600,
      minSafeTempC: null,
      waterReleaseRate: "high",
      defaultCut: "cube",
      proceduralHint: "undisturbed_tofu_crust",
    };
  }
  if (/\b(beans?|chickpeas?|lentils?|edamame)\b/i.test(lower) && !/green\s*beans?/i.test(lower)) {
    return {
      role: "protein",
      thermalDensity: 0.55,
      referenceCookSec: 300,
      burnThresholdSec: 720,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "rinse",
      proceduralHint: "warm_legume",
    };
  }

  // 6. Raw Poultry, Pork, Beef
  if (/\b(chicken|turkey|poultry|duck)\b/i.test(lower)) {
    return {
      role: "protein",
      thermalDensity: 0.78,
      referenceCookSec: 420,
      burnThresholdSec: 660,
      minSafeTempC: 74,
      waterReleaseRate: "medium",
      defaultCut: isBonelessCutletPoultry(lower) ? "slice" : "pat_dry",
    };
  }
  if (/\b(pork|chop|loin)\b/i.test(lower)) {
    return {
      role: "protein",
      thermalDensity: 0.75,
      referenceCookSec: 390,
      burnThresholdSec: 600,
      minSafeTempC: 63,
      waterReleaseRate: "medium",
      defaultCut: "pat_dry",
    };
  }
  if (/\b(beef|steak|sirloin|ribeye|flank|lamb|meat|meatball)\b/i.test(lower)) {
    return {
      role: "protein",
      thermalDensity: 0.74,
      referenceCookSec: 330,
      burnThresholdSec: 540,
      minSafeTempC: 63,
      waterReleaseRate: "medium",
      defaultCut: "pat_dry",
    };
  }

  // 6. Starches (Grains vs Root Tubers)
  if (
    /\b(potato|potatoes|sweet potato|yam|butternut|squash|pumpkin|turnip|parsnip|beet)\b/i.test(
      lower,
    )
  ) {
    return {
      role: "veg_dense",
      thermalDensity: 0.95,
      referenceCookSec: 720,
      burnThresholdSec: 1080,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "cube",
    };
  }
  if (isOatPorridgeStarch(lower)) {
    return {
      role: "starch_simmer",
      thermalDensity: 0.5,
      referenceCookSec: 300,
      burnThresholdSec: 480,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    };
  }
  if (isSweetFruitItem(lower)) {
    return {
      role: "veg_medium",
      thermalDensity: 0.3,
      referenceCookSec: 120,
      burnThresholdSec: 240,
      minSafeTempC: null,
      waterReleaseRate: "high",
      defaultCut: /berries|berry|raisins?|dates?/i.test(lower) ? "whole" : "slice",
    };
  }
  if (
    /\b(rice|quinoa|couscous|farro|barley|oats|oatmeal|millet|bulgur|buckwheat|polenta|grits|grain|grains|risotto|arborio|basmati|jasmine|tortillas?|pita|naan|flatbread|bread)\b/i.test(
      lower,
    ) &&
    !/rice\s*vinegar|rice\s*wine|cauliflower\s*rice|broccoli\s*rice|rice\s*paper|oat\s*milk|oat\s*flour/i.test(
      lower,
    )
  ) {
    const isCookedOrBread = isReadyOrFlatbreadStarch(lower);
    const isCouscous = isCouscousStarch(lower);
    return {
      role: "starch_simmer",
      thermalDensity: isCookedOrBread ? 0.35 : isCouscous ? 0.4 : 0.85,
      referenceCookSec: isCookedOrBread ? 180 : isCouscous ? 300 : 900,
      burnThresholdSec: isCookedOrBread ? 300 : isCouscous ? 480 : 1200,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    };
  }

  // 7. Spices & Aromatics (Dry spices -> Delicate high-scorch -> Hardy)
  if (isDrySpiceOrSeasoning(lower)) {
    return {
      role: "aromatic_delicate",
      thermalDensity: 0.08,
      referenceCookSec: 30,
      burnThresholdSec: 45,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    };
  }
  if (/\b(garlic|ginger|chili|chilli|jalapeno|serrano|lemongrass)\b/i.test(lower)) {
    return {
      role: "aromatic_delicate",
      thermalDensity: 0.15,
      referenceCookSec: 45,
      burnThresholdSec: 60, // Hard invariant: burns if exposed > 60s on high dry heat!
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "mince",
    };
  }
  if (/\b(onion|onions|shallot|shallots|leek|leeks|celery)\b/i.test(lower)) {
    return {
      role: "aromatic_hardy",
      thermalDensity: 0.5,
      referenceCookSec: 240,
      burnThresholdSec: 480,
      minSafeTempC: null,
      waterReleaseRate: "medium",
      defaultCut: "dice",
    };
  }
  if (/\b(scallion|scallions|green onion|spring onion|chive|chives)\b/i.test(lower)) {
    return {
      role: "herb_finish",
      thermalDensity: 0.12,
      referenceCookSec: 30,
      burnThresholdSec: 45,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "slice",
    };
  }

  // 8. Vegetables (Dense vs Medium vs Leafy)
  if (/cauliflower\s*rice|broccoli\s*rice|riced\s*cauliflower|riced\s*broccoli/i.test(lower)) {
    return {
      role: "veg_medium",
      thermalDensity: 0.35,
      referenceCookSec: 180,
      burnThresholdSec: 360,
      minSafeTempC: null,
      waterReleaseRate: "medium",
      defaultCut: "whole",
    };
  }
  if (/\b(carrot|carrots|broccoli|cauliflower|brussels|cabbage)\b/i.test(lower)) {
    return {
      role: "veg_dense",
      thermalDensity: 0.72,
      referenceCookSec: 360,
      burnThresholdSec: 660,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: /broccoli|cauliflower/i.test(lower) ? "florets" : "dice",
    };
  }
  if (
    /\b(corn|sweet corn|canned corn|frozen corn|peas|green peas|frozen peas|snap peas|snow peas)\b/i.test(
      lower,
    )
  ) {
    return {
      role: "veg_medium",
      thermalDensity: 0.35,
      referenceCookSec: 120,
      burnThresholdSec: 360,
      minSafeTempC: null,
      waterReleaseRate: "medium",
      defaultCut: "whole",
    };
  }
  if (isFreshSaladOrCoolItem(lower)) {
    return {
      role: "herb_finish",
      thermalDensity: 0.1,
      referenceCookSec: 15,
      burnThresholdSec: 30,
      minSafeTempC: null,
      waterReleaseRate: "high",
      defaultCut:
        /\b(capers?|olives?|microgreens|alfalfa\s+sprouts|mixed\s+greens|salad\s+greens|spring\s+mix|mesclun)\b/i.test(
          lower,
        )
          ? "whole"
          : /\b(lettuce|romaine|iceberg)\b/i.test(lower)
            ? "tear"
            : "slice",
    };
  }
  if (/\b(spinach|kale|arugula|chard|watercress|pea shoots|bok choy)\b/i.test(lower)) {
    return {
      role: "veg_leafy",
      thermalDensity: 0.1,
      referenceCookSec: 60,
      burnThresholdSec: 120,
      minSafeTempC: null,
      waterReleaseRate: "high",
      defaultCut: "tear",
    };
  }
  if (/\bpesto\b/i.test(lower)) {
    return {
      role: "herb_finish",
      thermalDensity: 0.08,
      referenceCookSec: 15,
      burnThresholdSec: 45,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    };
  }
  if (/\b(parsley|cilantro|coriander|basil|dill|mint|thyme|rosemary|oregano|sage)\b/i.test(lower)) {
    return {
      role: "herb_finish",
      thermalDensity: 0.06,
      referenceCookSec: 15,
      burnThresholdSec: 30,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: /\b(thyme|rosemary|oregano)\b/i.test(lower) ? "whole" : "tear",
    };
  }

  // 9. Fats, Acids, Cold Sauces, Liquids, Cheese & Crunch
  if (/\b(butter|ghee)\b/i.test(lower)) {
    return {
      role: "fat_mount",
      thermalDensity: 0.2,
      referenceCookSec: 30,
      burnThresholdSec: 90, // Milk solids scorch above 150°C under prolonged high heat
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    };
  }
  if (/\b(oil|olive oil|sesame oil|avocado oil|coconut oil|lard|duck fat)\b/i.test(lower)) {
    return {
      role: "fat_cooking",
      thermalDensity: 0.1,
      referenceCookSec: 30,
      burnThresholdSec: 900,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    };
  }
  if (/\b(lemon|lime|vinegar|wine|mirin|citrus)\b/i.test(lower)) {
    return {
      role: "acid",
      thermalDensity: 0.1,
      referenceCookSec: 30,
      burnThresholdSec: 180,
      minSafeTempC: null,
      waterReleaseRate: "high",
      defaultCut: "whole",
    };
  }
  if (isColdEmulsionOrDipSauce(lower)) {
    return {
      role: "herb_finish",
      thermalDensity: 0.1,
      referenceCookSec: 15,
      burnThresholdSec: 45,
      minSafeTempC: null,
      waterReleaseRate: "medium",
      defaultCut: "whole",
    };
  }
  if (
    /\b(soy sauce|tamari|fish sauce|broth|stock|cream|coconut milk|milk|oat milk|almond milk|soy milk|condensed milk|evaporated milk|tomato sauce|canned tomatoes?|diced tomatoes?|crushed tomatoes?|stewed tomatoes?|tomato paste|passata|marinara|arrabbiata|alfredo|salsa|chutney|relish|chimichurri|teriyaki|hoisin|gochujang|harissa|sambal|enchilada sauce|curry paste|barbecue sauce|bbq sauce|gravy|miso|mustard|honey|maple|maple syrup|syrup|agave|molasses|jam|jelly|peanut butter|almond butter|nut butter|water|hot sauce|sriracha|tahini|basil pesto|pesto|balsamic glaze|ketchup)\b/i.test(
      lower,
    )
  ) {
    return {
      role: "liquid_sauce",
      thermalDensity: 0.3,
      referenceCookSec: 180,
      burnThresholdSec: 600,
      minSafeTempC: null,
      waterReleaseRate: "high",
      defaultCut: "whole",
    };
  }
  if (
    isMeltingOrSoftCheese(lower) ||
    /\b(sesame seeds|peanuts|almonds|walnuts|pine nuts|cashews|pecans|pistachios|hazelnuts|macadamia|pumpkin seeds|sunflower seeds|chia seeds|flax seeds|hemp seeds|panko|breadcrumbs|croutons|tortilla chips|crispy onions|nutritional yeast)\b/i.test(
      lower,
    )
  ) {
    return {
      role: "crunch_finish",
      thermalDensity: 0.12,
      referenceCookSec: 20,
      burnThresholdSec: 60,
      minSafeTempC: null,
      waterReleaseRate: "low",
      defaultCut: "whole",
    };
  }

  const unified = resolveCulinaryItem(rawName);
  if (unified) {
    return unified.physics;
  }

  // Default medium vegetable / produce fallback (bell pepper, zucchini, mushroom, tomato, asparagus, corn, peas)
  return {
    role: "veg_medium",
    thermalDensity: 0.48,
    referenceCookSec: 240,
    burnThresholdSec: 480,
    minSafeTempC: null,
    waterReleaseRate: "medium",
    defaultCut:
      /\b(pepper|zucchini|courgette|mushroom|tomato|asparagus|cucumber|squash|celery|fennel|radish|okra|green beans?)\b/i.test(
        lower,
      )
        ? "slice"
        : "whole",
  };
}

/**
 * Resolves a realistic single-meal portion for an ingredient based on its chemical concentration,
 * culinary role, and available pantry stock.
 * - Differentiates concentrated condiments/pastes (soy sauce, fish sauce, miso, mustard, hot sauce -> 1 tbsp / 1 tsp)
 *   from bulk liquid sauces (broth, stock, passata, cream -> 120ml / 200g).
 * - Preserves explicit single-meal or multi-night split portions (e.g. "167g", "250g"), while capping bulk
 *   warehouse quantities (e.g. "1000g Chicken" -> "300g", "500ml Soy Sauce" -> "1 tbsp").
 */
export function resolveConcentrationAwareAmount(
  rawName: string,
  rawAmount: string | undefined,
  role: CulinaryRoleSlot,
): string {
  const lower = toCanonicalLower(rawName);
  const trimmedAmt = (rawAmount || "").trim();
  const parsed = trimmedAmt ? parseQuantity(trimmedAmt) : null;

  // 1. Concentrated condiments & pastes (high sodium / capsaicin / umami density)
  const isHyperPotentCondiment =
    /\b(fish sauce|hot sauce|sriracha|gochujang|harissa|chili paste|sambal|sesame oil|worcestershire|dijon|mustard)\b/i.test(
      lower,
    );
  const isPotentSauceOrPaste =
    /\b(soy sauce|tamari|oyster sauce|hoisin|miso|tahini|pesto|balsamic|vinegar|honey|maple syrup)\b/i.test(
      lower,
    );

  const isDrySpice = isDrySpiceOrSeasoning(lower);
  if (isHyperPotentCondiment || isDrySpice || isPotentSauceOrPaste) {
    const defaultCondimentPortion = isHyperPotentCondiment || isDrySpice ? "1 tsp" : "1 tbsp";
    if (!trimmedAmt) return defaultCondimentPortion;
    // If pantry lists a bottle/jar volume (> 45ml or > 45g), cap to realistic culinary spoonful
    if (parsed && (parsed.unit === "ml" || parsed.unit === "g") && parsed.value > 45) {
      return defaultCondimentPortion;
    }
    return trimmedAmt;
  }

  // 2. Determine baseline single-recipe target portion by role
  let defaultPortion = "150g";
  if (role === "protein") defaultPortion = "300g";
  else if (role === "egg") defaultPortion = "3 large";
  else if (role === "starch_boil" || role === "starch_simmer" || role === "starch_roast")
    defaultPortion = "200g";
  else if (role === "veg_dense" || role === "veg_medium") defaultPortion = "180g";
  else if (role === "veg_leafy") defaultPortion = "100g";
  else if (role === "aromatic_hardy") defaultPortion = "1 medium";
  else if (role === "aromatic_delicate") {
    defaultPortion = /garlic/i.test(lower) ? "3 cloves" : "1 tbsp";
  } else if (role === "liquid_sauce") {
    defaultPortion = /\b(tomato|passata|crushed|diced)\b/i.test(lower) ? "200g" : "120ml";
  } else if (role === "acid") defaultPortion = "1 tbsp";
  else if (role === "fat_cooking" || role === "fat_mount") defaultPortion = "1 tbsp";
  else if (role === "herb_finish" || role === "crunch_finish") defaultPortion = "2 tbsp";

  if (!trimmedAmt) return defaultPortion;

  // 3. If user provided an explicit amount, check if it's a multi-meal bulk stock that should be capped
  if (parsed) {
    if (
      (role === "protein" || role === "veg_dense" || role === "veg_medium") &&
      (parsed.unit === "g" || parsed.unit === "ml") &&
      parsed.value > 450
    ) {
      return resolveRecipePortion(defaultPortion, trimmedAmt);
    }
    if (
      (role === "starch_boil" || role === "starch_simmer" || role === "starch_roast") &&
      parsed.unit === "g" &&
      parsed.value > 350
    ) {
      return resolveRecipePortion(defaultPortion, trimmedAmt);
    }
    if (
      role === "liquid_sauce" &&
      (parsed.unit === "ml" || parsed.unit === "g") &&
      parsed.value > 400
    ) {
      return resolveRecipePortion(defaultPortion, trimmedAmt);
    }
    if (
      (role === "fat_cooking" || role === "fat_mount" || role === "acid") &&
      (parsed.unit === "ml" || parsed.unit === "g") &&
      parsed.value > 60
    ) {
      return defaultPortion;
    }
  }

  return trimmedAmt;
}

/**
 * Cohesive Pantry Subgraph Selector & Subgraph Rotator:
 * Prevents "everything-in-the-fridge" collisions (e.g., Salmon + Beef + Tofu or Pasta + Rice in one skillet)
 * while guaranteeing that small, cohesive pantries retain 100% of their compatible items.
 * Also supports Subgraph Rotation via `excludeTitles` so alternates and multi-night plans rotate unused proteins/starches.
 */
export function selectCohesivePantrySubgraph(
  safePantry: PantryItem[],
  options?: {
    excludeTitles?: string[];
    cuisineFilter?: string;
    vibeText?: string;
  },
): PantrySlotItem[] {
  const excludedLower = (options?.excludeTitles || []).map((t) => t.toLowerCase());
  const contextLower = `${options?.cuisineFilter || ""} ${options?.vibeText || ""}`.toLowerCase();

  const rawCandidates = safePantry
    .filter((p) => p.name && p.name.trim().length > 0)
    .map((p) => {
      const name = p.name.trim();
      const physics = getIngredientPhysics(name);
      const perishability = assessItemPerishability(p);
      const lowerName = name.toLowerCase();
      const wasUsedInExcludedTitle = excludedLower.some((title) => {
        const tokens = lowerName.split(/\s+/).filter((tok) => tok.length >= 4);
        return title.includes(lowerName) || tokens.some((tok) => title.includes(tok));
      });
      // Boost if explicitly mentioned in user vibe/cuisine query
      const mentionedInContext =
        contextLower.length > 2 &&
        (contextLower.includes(lowerName) ||
          lowerName
            .split(/\s+/)
            .filter((tok) => tok.length >= 4)
            .some((tok) => contextLower.includes(tok)));

      return {
        raw: p,
        slot: {
          name,
          amount: resolveConcentrationAwareAmount(name, p.amount, physics.role),
          isFromPantry: true,
          isStaple: false,
          physics,
        } satisfies PantrySlotItem,
        urgency: perishability.urgencyScore,
        wasUsedInExcludedTitle,
        mentionedInContext,
      };
    });

  if (rawCandidates.length === 0) return [];

  // Separate candidates by high-level structural role
  const proteins = rawCandidates.filter((c) => c.slot.physics.role === "protein");
  const eggs = rawCandidates.filter((c) => c.slot.physics.role === "egg");
  const primaryStarches = rawCandidates.filter(
    (c) => c.slot.physics.role === "starch_boil" || c.slot.physics.role === "starch_simmer",
  );
  const others = rawCandidates.filter(
    (c) =>
      c.slot.physics.role !== "protein" &&
      c.slot.physics.role !== "egg" &&
      c.slot.physics.role !== "starch_boil" &&
      c.slot.physics.role !== "starch_simmer",
  );

  const selected: PantrySlotItem[] = [];

  // 1. Select Anchor Protein (max 1 primary protein, plus optional compatible cured pork renderer like bacon/pancetta)
  let anchorItemName: string | null = null;
  if (proteins.length > 0) {
    const scoredProteins = proteins
      .map((p) => {
        let score = p.urgency * 35;
        if (!p.wasUsedInExcludedTitle) score += 32; // Subgraph rotation bonus for alternates!
        if (p.mentionedInContext) score += 45;
        // Pairwise affinity with rest of pantry
        const peerBonus =
          others.reduce((acc, o) => acc + getPairingAffinity(p.slot.name, o.slot.name), 0) /
          Math.max(1, others.length);
        score += peerBonus * 20;
        return { candidate: p, score };
      })
      .sort((a, b) => b.score - a.score);

    const primaryProtein = scoredProteins[0]!.candidate;
    selected.push(primaryProtein.slot);
    anchorItemName = primaryProtein.slot.name;

    // Allow a 2nd protein ONLY if one is a cured fat renderer (bacon/pancetta/chorizo) and primary is not seafood/plant
    const isPrimarySeafoodOrPlant =
      /\b(salmon|trout|shrimp|prawns|cod|fish|seafood|tofu|tempeh|seitan)\b/i.test(
        primaryProtein.slot.name,
      );
    if (!isPrimarySeafoodOrPlant && scoredProteins.length > 1) {
      const secondary = scoredProteins[1]!.candidate;
      if (
        secondary.slot.physics.proceduralHint === "render_crisp_fat" ||
        primaryProtein.slot.physics.proceduralHint === "render_crisp_fat"
      ) {
        selected.push(secondary.slot);
      }
    }
  }

  // 2. Include Eggs if present AND either no meat/fish protein was selected OR eggs are compatible (e.g. hash / fried rice / ramen / egg-based dish)
  if (eggs.length > 0) {
    const hasHeavySeafoodOrSteak = selected.some((s) =>
      /\b(salmon|trout|cod|halibut|fish)\b/i.test(s.name),
    );
    if (!hasHeavySeafoodOrSteak || selected.length === 0) {
      selected.push(eggs[0]!.slot);
      if (!anchorItemName) anchorItemName = eggs[0]!.slot.name;
    }
  }

  // 3. Select at most 1 Primary Boil/Simmer Starch (prevents Pasta + Rice collision in the same dish)
  if (primaryStarches.length > 0) {
    const scoredStarches = primaryStarches
      .map((st) => {
        let score = st.urgency * 20;
        if (!st.wasUsedInExcludedTitle) score += 28; // Rotate starch across alternates if multiple exist
        if (st.mentionedInContext) score += 45;
        if (anchorItemName) {
          score += getPairingAffinity(anchorItemName, st.slot.name) * 25;
          score += computePairwiseComplementarity12D(anchorItemName, st.slot.name) * 15;
        }
        return { candidate: st, score };
      })
      .sort((a, b) => b.score - a.score);

    selected.push(scoredStarches[0]!.candidate.slot);
    if (!anchorItemName) anchorItemName = scoredStarches[0]!.candidate.slot.name;
  }

  // 4. Score and select remaining vegetables, aromatics, sauces, fats, acids, and finishes
  // For typical pantries (<= 7 non-clashing items), keep all compatible items; for huge fridge dumps, cap to top cohesive subset
  const scoredOthers = others
    .map((o) => {
      let score = o.urgency * 25;
      if (o.mentionedInContext) score += 40;
      if (anchorItemName) {
        score += getPairingAffinity(anchorItemName, o.slot.name) * 30;
        score += computePairwiseComplementarity12D(anchorItemName, o.slot.name) * 20;
      }
      return { candidate: o, score };
    })
    .sort((a, b) => b.score - a.score);

  let vegCount = 0;
  let aromaticCount = 0;
  let sauceCount = 0;
  const isLargeFridgeDump = rawCandidates.length > 7;

  for (const { candidate } of scoredOthers) {
    const role = candidate.slot.physics.role;
    if (role === "veg_dense" || role === "veg_medium" || role === "veg_leafy") {
      if (isLargeFridgeDump && vegCount >= 3) continue;
      vegCount++;
    } else if (role === "aromatic_hardy" || role === "aromatic_delicate") {
      if (isLargeFridgeDump && aromaticCount >= 2) continue;
      aromaticCount++;
    } else if (role === "liquid_sauce") {
      if (isLargeFridgeDump && sauceCount >= 2) continue;
      sauceCount++;
    }
    selected.push(candidate.slot);
  }

  return selected;
}

/**
 * Prunes a Master Archetype DAG for the requested Tier (`lazy`, `basic`, `chef`)
 * and rewires dependency edges across pruned intermediate nodes to preserve topological causality!
 */
export function pruneDagForTier(
  masterDag: MasterArchetypeDag,
  tier: TierId,
  availableSlots: PantrySlotItem[],
  allowMultiVessel: boolean,
): DagStageNode[] {
  const presentRoles = new Set(availableSlots.map((s) => s.physics.role));
  const hasWetCookStarch = availableSlots.some((s) => requiresWetSimmerOrBoil(s));
  const hasNonBreadStarch = availableSlots.some(
    (s) =>
      (s.physics.role === "starch_simmer" || s.physics.role === "starch_boil") &&
      !/\b(bread|toast|tortillas?|pita|naan|flatbread|baguette|bun|roll|wrap|croissant)\b/i.test(
        toCanonicalLower(s.name),
      ),
  );
  const boilStarchWillSurvive = masterDag.nodes.some(
    (n) =>
      n.operation === "boil_starch" &&
      !(tier === "lazy" && n.prunableInLazy) &&
      !(tier === "basic" && n.prunableInBasic) &&
      (allowMultiVessel || !n.usesSecondaryVessel) &&
      n.consumedRoles.some((r) => presentRoles.has(r)),
  );
  const nodeMap = new Map(masterDag.nodes.map((n) => [n.id, n]));

  // Determine which nodes survive pruning
  const survivingIds = new Set<string>();

  for (const node of masterDag.nodes) {
    const mustRetainForStarch =
      (hasWetCookStarch || hasNonBreadStarch) &&
      !boilStarchWillSurvive &&
      node.operation === "deglaze_simmer" &&
      (node.consumedRoles.includes("starch_simmer") || node.consumedRoles.includes("starch_boil"));

    // 1. Tier complexity pruning
    if (!mustRetainForStarch) {
      if (tier === "lazy" && node.prunableInLazy) continue;
      if (tier === "basic" && node.prunableInBasic) continue;
    }
    if (!allowMultiVessel && node.usesSecondaryVessel) continue;

    // 2. Role occupancy check: omit pure intermediate nodes that have zero matching pantry items
    // (Always keep finish_garnish and the core cooking anchor node of each archetype)
    const isCoreAnchor =
      node.operation === "finish_garnish" ||
      node.operation === "assemble_cold" ||
      (masterDag.archetype === "frittata" && node.operation === "custard_set") ||
      (masterDag.archetype === "skillet-omelet" && node.operation === "custard_set") ||
      (masterDag.archetype === "braise" && node.operation === "deglaze_simmer") ||
      (masterDag.archetype === "broth" && node.operation === "deglaze_simmer") ||
      (masterDag.archetype === "handheld-wrap" && node.operation === "toast_wrap") ||
      (masterDag.archetype === "baked-gratin" && node.operation === "bake_gratin");

    if (!isCoreAnchor) {
      const hasMatchingItem = node.consumedRoles.some((r) => {
        if (r === "fat_cooking") return false; // fat alone shouldn't trigger an empty sear/sauté step!
        return presentRoles.has(r);
      });
      if (!hasMatchingItem) continue;
    }

    survivingIds.add(node.id);
  }

  // Transitive dependency resolution across pruned nodes:
  // If A -> B -> C and B is pruned, C inherits dependency A!
  function resolveSurvivingAncestors(nodeId: string, visited = new Set<string>()): string[] {
    if (visited.has(nodeId)) return [];
    visited.add(nodeId);
    const node = nodeMap.get(nodeId);
    if (!node) return [];

    const resolved: string[] = [];
    for (const parentId of node.dependsOn) {
      if (survivingIds.has(parentId)) {
        resolved.push(parentId);
      } else {
        resolved.push(...resolveSurvivingAncestors(parentId, visited));
      }
    }
    return Array.from(new Set(resolved));
  }

  return masterDag.nodes
    .filter((n) => survivingIds.has(n.id))
    .map((n) => ({
      ...n,
      dependsOn: resolveSurvivingAncestors(n.id),
    }));
}
