import { resolveEnglishCanonicalIngredient } from "../i18n/canonicalLookup";
import type {
  DishArchetype,
  FlavorProfile,
  RecipeCanonicalFingerprint,
  SavedRecipeRecord,
} from "./types";

const VALID_ARCHETYPES: ReadonlySet<DishArchetype> = new Set<DishArchetype>([
  "hash",
  "braise",
  "pan-sear",
  "toss",
  "broth",
  "frittata",
  "skillet-omelet",
  "composed-bowl",
  "handheld-wrap",
  "baked-gratin",
]);

const IGNORED_FINGERPRINT_KEYS = new Set([
  "salt",
  "sea salt",
  "kosher salt",
  "black pepper",
  "pepper",
  "water",
  "olive oil",
  "cooking oil",
  "vegetable oil",
  "canola oil",
]);

/**
 * Lightweight self-contained role classifier used for canonical recipe fingerprinting
 * so `storageService.ts` never pulls the full `/engine` DAG modules into cold startup.
 */
function classifyFingerprintBucket(lower: string): "protein" | "starch" | "veg" | "ignore" {
  if (
    /\b(broth|stock|fish\s*sauce|oyster\s*sauce|worcestershire|bouillon|demi[\s-]?glace|gravy)\b/i.test(
      lower,
    )
  ) {
    return "veg";
  }
  if (lower.includes("eggplant") || lower.includes("aubergine")) {
    return "veg";
  }
  if (
    /egg\s*noodle|rice\s*noodle|pasta|spaghetti|penne|rigatoni|fettuccine|linguine|macaroni|udon|ramen|soba|noodle|gnocchi|orzo|lasagna|fusilli|farfalle|tagliatelle|vermicelli|tortellini|ravioli/i.test(
      lower,
    )
  ) {
    return "starch";
  }
  if (/\b(eggs?|egg whites?|egg yolks?)\b/i.test(lower) && !/egg\s*roll|egg\s*tofu/i.test(lower)) {
    return "protein";
  }
  if (
    /\b(rotisserie|pulled\s+pork|deli|ham|prosciutto|salami|pepperoni|chorizo|hot\s*dogs?|bratwurst|kielbasa|smoked\s+sausage|smoked\s+salmon|lox|canned\s+tuna|canned\s+salmon|canned\s+chicken|sardines?|anchov(?:y|ies)|surimi|crab\s+sticks?|cooked\s+shrimp|frozen\s+meatballs?|bacon|pancetta|guanciale|lardon|ground|mince|minced|sausage|salmon|trout|arctic\s+char|shrimp|prawns?|scallops?|cod|tilapia|halibut|fish|tuna|seafood|tofu|tempeh|seitan|halloumi|paneer|chicken|turkey|poultry|duck|pork|chop|loin|beef|steak|sirloin|ribeye|flank|lamb|meat|meatballs?)\b/i.test(
      lower,
    ) ||
    (/\b(beans?|chickpeas?|lentils?|edamame)\b/i.test(lower) && !/green\s*beans?/i.test(lower))
  ) {
    return "protein";
  }
  if (
    /\b(rice|quinoa|couscous|farro|barley|oats?|oatmeal|porridge|millet|bulgur|buckwheat|polenta|grits|grain|grains|risotto|arborio|basmati|jasmine|tortillas?|pita|naan|flatbread|bread)\b/i.test(
      lower,
    ) &&
    !/rice\s*vinegar|rice\s*wine|cauliflower\s*rice|broccoli\s*rice|rice\s*paper|oat\s*milk|oat\s*flour/i.test(
      lower,
    )
  ) {
    return "starch";
  }
  if (
    /\b(butter|ghee|cheese|parmesan|pecorino|feta|cheddar|mozzarella|gruyere|gouda|swiss|provolone|brie|ricotta|cream\s+cheese|sour\s+cream|yogurt|milk|heavy\s+cream|cream|mayonnaise|mayo)\b/i.test(
      lower,
    ) &&
    !/coconut\s+milk|peanut\s+butter|almond\s+butter|nut\s+butter/i.test(lower)
  ) {
    return "ignore";
  }
  return "veg";
}

function canonicalKeyFor(name: string): string {
  const en = resolveEnglishCanonicalIngredient(name);
  const chosen = en && en.trim() ? en : name || "";
  return chosen
    .toLowerCase()
    .replace(/^(?:fresh|raw|organic|canned|frozen|cooked|leftover)\s+/i, "")
    .trim();
}

function inferArchetype(rawArchetype?: string, dishTitle?: string): DishArchetype {
  if (rawArchetype && VALID_ARCHETYPES.has(rawArchetype as DishArchetype)) {
    return rawArchetype as DishArchetype;
  }
  const low = (dishTitle || "").toLowerCase();
  if (/broth|soup|ramen|pho|bouillon/.test(low)) return "broth";
  if (/gratin|casserole|pie|baked/.test(low)) return "baked-gratin";
  if (/taco|quesadilla|wrap|melt|panini|sandwich/.test(low)) return "handheld-wrap";
  if (/salad|poke|bowl/.test(low)) return "composed-bowl";
  if (/stew|curry|brais|shakshuka/.test(low)) return "braise";
  if (/frittata/.test(low)) return "frittata";
  if (/omelet/.test(low)) return "skillet-omelet";
  if (/hash/.test(low)) return "hash";
  if (/sear|fillet|steak|cutlet|skillet/.test(low)) return "pan-sear";
  return "toss";
}

/**
 * Computes a deterministic canonical ingredient fingerprint for Schema v4+ history indexing.
 * Kept isolated from `offlineHistoryRemixer.ts` so `storageService.ts` does not pull
 * heavy recipe generation modules into the initial client bundle.
 */
export function computeRecipeCanonicalFingerprint(
  input:
    | SavedRecipeRecord
    | {
        archetype?: string | undefined;
        dishTitle?: string | undefined;
        flavorProfile?: FlavorProfile | undefined;
        ingredients: Array<{ name: string; status?: string | undefined }>;
      },
): RecipeCanonicalFingerprint {
  const isRecord = "tierData" in input;
  const rawIngredients = isRecord ? input.tierData?.ingredients || [] : input.ingredients || [];
  const archetype = inferArchetype(input.archetype, input.dishTitle);

  const proteins = new Set<string>();
  const starches = new Set<string>();
  const veggies = new Set<string>();

  for (const ing of rawIngredients) {
    if (!ing?.name) continue;
    if (ing.status === "OPTIONAL_ACCENT") continue;
    const key = canonicalKeyFor(ing.name);
    if (!key || IGNORED_FINGERPRINT_KEYS.has(key)) continue;

    const bucket = classifyFingerprintBucket(key);
    if (bucket === "protein") {
      proteins.add(key);
    } else if (bucket === "starch") {
      starches.add(key);
    } else if (bucket === "veg") {
      veggies.add(key);
    }
  }

  return {
    archetype,
    proteinKeys: Array.from(proteins).sort(),
    starchKeys: Array.from(starches).sort(),
    vegKeys: Array.from(veggies).sort(),
    ...(!isRecord && input.flavorProfile ? { flavorProfile: input.flavorProfile } : {}),
  };
}
