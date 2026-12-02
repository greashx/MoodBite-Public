import type { DishConcept, PantryItem, TierId } from "./types";

export interface CulinarySanityAuditResult {
  valid: boolean;
  violations: string[];
}

const PASTA_OR_NOODLE_REGEX =
  /\b(pasta|spaghetti|penne|rigatoni|fettuccine|linguine|macaroni|noodles?|udon|ramen|soba|gnocchi|orzo|lasagna|fusilli|farfalle|tagliatelle|vermicelli|tortellini|ravioli)\b/i;

const QTY_OR_PREP_PREFIX =
  "(?:[\\d./¼½¾⅓⅔]+\\s*(?:g|kg|ml|l|cups?|tbsps?|tsps?|oz|lbs?|cans?|cloves?|pinch(?:es)?|slices?|pieces?|medium|large|small|whole)?\\s+)*(?:of\\s+)?(?:the\\s+|cubed\\s+|diced\\s+|sliced\\s+|fresh\\s+|grated\\s+|shredded\\s+)*";

const CLAUSE_SPAN = "(?:[^.;]|\\d\\.\\d)*?";

const NON_PASTA_BOIL_TARGET_REGEX = new RegExp(
  `\\b(?:boil|simmer)\\s+${QTY_OR_PREP_PREFIX}\\b(?:canned\\s+tomatoes?|tomatoes?|tomato\\s+sauce|passata|cheese|cheddar|mozzarella|parmesan|milk|cream|salsa|sauce|chicken|beef|pork|salmon|fish|tofu)\\b${CLAUSE_SPAN}\\buntil al dente\\b`,
  "i",
);

const MELTING_CHEESE_SEAR_REGEX = new RegExp(
  `\\b(?:get a hard sear on|hard sear|sear|pan[\\s-]?sear)\\b${CLAUSE_SPAN}${QTY_OR_PREP_PREFIX}\\b(?:cheese|cheddar|mozzarella|parmesan|pecorino|feta|gruyere|gouda|swiss|brie|provolone)\\b`,
  "i",
);

const GRILLING_CHEESE_ALLOW_REGEX = /\b(halloumi|paneer|queso fresco|manouri|kasseri)\b/i;

const KNIFE_ON_LIQUID_OR_SAUCE_REGEX = new RegExp(
  `\\b(?:thinly slice|roughly chop|finely chop|finely dice|slice|dice|chop|mince|cube)\\s+${QTY_OR_PREP_PREFIX}\\b(?:salsa|pesto|hummus|passata|marinara|tomato sauce|soy sauce|fish sauce|broth|stock|milk|cream|yogurt|honey|maple syrup|peanut butter|almond butter|nut butter|jam|jelly|mayo|mayonnaise|ketchup|mustard|teriyaki|hoisin|sriracha|hot sauce|tahini)\\b`,
  "i",
);

const PHANTOM_PLACEHOLDER_REGEX =
  /\b(pantry spice|seasoning mix|base ingredient|custom ingredient)\b/i;

const SAVORY_ALLIUM_OR_MEAT_REGEX =
  /\b(chicken|beef|pork|turkey|duck|salmon|fish|shrimp|bacon|sausage|ground|garlic|onion|shallot|scallion|broth|stock|soy sauce|tomato|pesto|salsa)\b/i;

const SWEET_OATMEAL_MARKER_REGEX = /\b(oats?|oatmeal|rolled oats|quick oats|porridge)\b/i;

const SWEET_COMPANION_REGEX =
  /\b(banana|apple|pear|berry|berries|strawberry|blueberry|peach|mango|honey|maple|jam|jelly|cinnamon|raisins?|dates?)\b/i;

const QUICK_STARCH_REGEX =
  /\b(gnocchi|rice\s*noodles?|vermicelli|glass\s*noodles?|ramen|soba|udon|couscous)\b/i;

const INVALID_SEAR_OR_PAT_DRY_TARGET_REGEX = new RegExp(
  `\\b(?:pat\\b${CLAUSE_SPAN}\\bdry|hard[\\s-]?sear|sear\\b${CLAUSE_SPAN}\\bper side|skin[\\s-]?side down)\\b${CLAUSE_SPAN}\\b(?:eggs?|canned\\s+tuna|canned\\s+(?:pink\\s+)?salmon|sardines?)\\b|\\b(?:pat|hard[\\s-]?sear)\\b${CLAUSE_SPAN}\\b(?:eggs?|canned\\s+tuna|canned\\s+(?:pink\\s+)?salmon|sardines?)\\b`,
  "i",
);

const SKIN_SIDE_CANNED_FISH_REGEX = new RegExp(
  `\\b(?:canned\\s+(?:pink\\s+)?salmon|canned\\s+tuna|sardines?)\\b${CLAUSE_SPAN}\\bskin[\\s-]?side down\\b`,
  "i",
);

const GROUND_MEAT_CUTLET_REGEX = new RegExp(
  `\\bslice\\b${CLAUSE_SPAN}\\b(?:ground\\s+(?:beef|turkey|chicken|pork|lamb))\\b${CLAUSE_SPAN}\\bcutlets?\\b`,
  "i",
);

const DEGLAZE_COLD_EMULSION_OR_SALAD_REGEX = new RegExp(
  `\\b(?:pour\\s+in|boil|simmer)\\b${CLAUSE_SPAN}\\b(?:mayonnaise|mayo|tzatziki|hummus|lettuce|romaine|iceberg|cucumber|avocado)\\b${CLAUSE_SPAN}\\b(?:to deglaze|scraping up|until slightly thickened|in salted water)\\b|\\b(?:mayonnaise|mayo|tzatziki|hummus|lettuce|romaine|iceberg)\\b${CLAUSE_SPAN}\\bto deglaze\\b`,
  "i",
);

const BULK_DRY_SPICE_REGEX =
  /\b([5-9]\d|\d{3,})\s*g\s+(?:ground\s+)?(?:cumin|paprika|smoked\s+paprika|turmeric|curry\s+powder|chilli?\s+powder|cinnamon|garlic\s+powder|onion\s+powder|cayenne)\b/i;

/**
 * Post-generation sanity auditor that detects physically impossible, stale-legacy,
 * or LLM-hallucinated culinary instructions before recipes reach Cooking Mode or persistence.
 */
export function auditCulinaryPhysicsSanity(
  dish: DishConcept | null | undefined,
  pantry: PantryItem[] = [],
): CulinarySanityAuditResult {
  const violations: string[] = [];
  if (!dish || typeof dish !== "object") {
    return { valid: false, violations: ["Missing or invalid DishConcept object"] };
  }

  const pantryNamesLower = new Set(
    (pantry || [])
      .map((p) =>
        String(p?.name || "")
          .toLowerCase()
          .trim(),
      )
      .filter(Boolean),
  );
  const allIngredientNames: string[] = [];
  for (const tierKey of ["lazy", "basic", "chef"] as const) {
    const tier = dish.tiers?.[tierKey];
    if (!tier) continue;
    for (const ing of tier.ingredients || []) {
      if (ing?.name) allIngredientNames.push(String(ing.name));
    }
  }

  const dishMetaAndIngs = `${dish.title || ""} ${allIngredientNames.join(" ")}`;
  const isSweetOatDish =
    SWEET_OATMEAL_MARKER_REGEX.test(dishMetaAndIngs) &&
    SWEET_COMPANION_REGEX.test(dishMetaAndIngs) &&
    !SAVORY_ALLIUM_OR_MEAT_REGEX.test(dishMetaAndIngs);

  for (const tierKey of ["lazy", "basic", "chef"] as TierId[]) {
    const tier = dish.tiers?.[tierKey];
    if (!tier || !Array.isArray(tier.steps) || tier.steps.length === 0) continue;

    // 1. Check phantom placeholder ingredients in tier ingredients
    for (const ing of tier.ingredients || []) {
      const ingName = String(ing?.name || "").trim();
      // 1. Check phantom placeholder & bulk dry spice amounts in tier ingredients
      const ingAmt = String(ing?.amount || "").trim();
      if (ingName && ingAmt && BULK_DRY_SPICE_REGEX.test(`${ingAmt} ${ingName}`)) {
        violations.push(`[${tierKey}] Unrealistic bulk dry spice quantity: "${ingAmt} ${ingName}"`);
      }
      const match = ingName.match(PHANTOM_PLACEHOLDER_REGEX);
      if (match && !pantryNamesLower.has(ingName.toLowerCase())) {
        violations.push(`[${tierKey}] Phantom placeholder ingredient: "${ingName}"`);
      }
    }

    for (const step of tier.steps) {
      const inst = String(step?.instruction || "");
      if (!inst) continue;
      const plainInst = inst.replace(/\*\*/g, "").replace(/\s+/g, " ").trim();

      // 2. Non-pasta al dente boil check (both targeted non-pasta and missing pasta in step)
      if (NON_PASTA_BOIL_TARGET_REGEX.test(plainInst)) {
        violations.push(`[${tierKey}] Invalid non-pasta 'until al dente' boil: "${inst}"`);
      } else if (
        /\b(?:boil|simmer|cook)\b[^.;]*?\buntil al dente\b/i.test(plainInst) &&
        !PASTA_OR_NOODLE_REGEX.test(plainInst)
      ) {
        violations.push(`[${tierKey}] 'until al dente' without pasta/noodle ingredient: "${inst}"`);
      }

      // 3. Hard sear / fond on melting cheeses
      if (
        MELTING_CHEESE_SEAR_REGEX.test(plainInst) &&
        !GRILLING_CHEESE_ALLOW_REGEX.test(plainInst)
      ) {
        violations.push(`[${tierKey}] Invalid sear instruction on melting cheese: "${inst}"`);
      }

      // 4. Knife prep on sauces, dips, or liquids
      if (KNIFE_ON_LIQUID_OR_SAUCE_REGEX.test(plainInst)) {
        violations.push(`[${tierKey}] Invalid knife prep on liquid/sauce/dip: "${inst}"`);
      }

      // 5. Sweet oatmeal contamination with savory oil/broth/black pepper
      if (
        isSweetOatDish &&
        /\b(olive oil|cooking oil|broth|stock|black pepper)\b/i.test(plainInst)
      ) {
        violations.push(`[${tierKey}] Savory oil/broth/pepper in sweet oatmeal step: "${inst}"`);
      }

      // 6. Phantom placeholders inside step prose
      const stepPhantom = plainInst.match(PHANTOM_PLACEHOLDER_REGEX);
      if (stepPhantom && !pantryNamesLower.has(stepPhantom[0].toLowerCase())) {
        violations.push(`[${tierKey}] Phantom placeholder "${stepPhantom[0]}" in step: "${inst}"`);
      }

      // 7. Meat fat/juice prose applied to Tofu / Tempeh
      if (
        /\b(tofu|tempeh)\b/i.test(plainInst) &&
        /\b(rendered pan fat|accumulated juices)\b/i.test(plainInst)
      ) {
        violations.push(`[${tierKey}] Meat fat/juice prose applied to Tofu/Tempeh: "${inst}"`);
      }

      // 8. Over-long >= 10 min simmer/boil on quick-cook starches
      if (
        QUICK_STARCH_REGEX.test(plainInst) &&
        !(
          /\bpasta|spaghetti|penne|rigatoni\b/i.test(plainInst) &&
          !/\bgnocchi|rice\s*noodle\b/i.test(plainInst)
        ) &&
        /\b(?:simmer|boil|cook)\b[^.;]*?\b(1[0-9]|2[0-9])\s*(?:min|minute|minutes)\b/i.test(
          plainInst,
        )
      ) {
        violations.push(`[${tierKey}] Over-long >=10m cook duration on quick starch: "${inst}"`);
      }

      // 9. Patting dry or hard-searing eggs, canned fish, or sardines (or skin-side down on canned salmon)
      if (
        INVALID_SEAR_OR_PAT_DRY_TARGET_REGEX.test(plainInst) ||
        SKIN_SIDE_CANNED_FISH_REGEX.test(plainInst)
      ) {
        violations.push(
          `[${tierKey}] Invalid pat-dry/hard-sear instruction on eggs or canned fish: "${inst}"`,
        );
      }

      // 10. Slicing ground meats into cutlets
      if (GROUND_MEAT_CUTLET_REGEX.test(plainInst)) {
        violations.push(`[${tierKey}] Invalid cutlet slicing on ground meat: "${inst}"`);
      }

      // 11. Boiling/deglazing cold emulsions or crisp salad greens
      if (DEGLAZE_COLD_EMULSION_OR_SALAD_REGEX.test(plainInst)) {
        violations.push(
          `[${tierKey}] Invalid deglaze/boil instruction on cold dip or fresh greens: "${inst}"`,
        );
      }

      // 12. Cooking bulk dry spice quantities (>= 50g)
      if (BULK_DRY_SPICE_REGEX.test(plainInst)) {
        violations.push(`[${tierKey}] Unrealistic bulk dry spice quantity in step: "${inst}"`);
      }

      // 13. Composed bowl dry-sear prohibition on cold-ready produce/legumes/canned seafood
      if (
        dish.archetype === "composed-bowl" &&
        /\b(hard sear|sear hard|deeply browned|sear undisturbed)\b/i.test(plainInst) &&
        /\b(canned tuna|chickpeas|cucumber|feta|avocado)\b/i.test(plainInst)
      ) {
        violations.push(
          `[${tierKey}] Composed bowl illegally applies dry sear to cold bowl ingredients: "${inst}"`,
        );
      }

      // 14. Microwave safety: never place metal skillet or oven broiler inside microwave mode
      const eqLower = (tier.equipment || []).join(" ").toLowerCase();
      if (
        /\bmicrowave\b/i.test(eqLower) &&
        !/\b(pan|skillet|pot|oven|air\s*fryer)\b/i.test(eqLower) &&
        /\b(metal skillet|cast iron|preheat the oven|broil)\b/i.test(plainInst)
      ) {
        violations.push(
          `[${tierKey}] Unsafe stovetop/metal vessel instruction in Microwave-only mode: "${inst}"`,
        );
      }
    }

    // 15. Instant Pot pressure-cook steps require cooking liquid/moisture present
    const eqJoined = (tier.equipment || []).join(" ").toLowerCase();
    if (
      /\b(instant\s*pot|pressure\s*cooker|multi[\s-]?cooker)\b/i.test(eqJoined) &&
      tier.steps.some((s) =>
        /\b(high pressure|pressure[\s-]?cook|lock lid|seal valve)\b/i.test(s.instruction || ""),
      )
    ) {
      const hasMoisture =
        (tier.ingredients || []).some((i) =>
          /\b(water|broth|stock|coconut milk|tomatoes?|passata|sauce|milk|wine|cream|cider|juice|вода|бульон|wasser|brühe)\b/i.test(
            i.name || "",
          ),
        ) ||
        tier.steps.some((s) =>
          /\b(water|broth|stock|coconut milk|liquid|sauce|вода|бульон|wasser|brühe)\b/i.test(
            s.instruction || "",
          ),
        );
      if (!hasMoisture) {
        violations.push(
          `[${tierKey}] Instant Pot pressure-cook step lacks required cooking liquid`,
        );
      }
    }

    // 16. Lazy tier single-vessel contract enforcement
    if (tierKey === "lazy") {
      const cookwareOnly = (tier.equipment || []).filter(
        (eq) => !/\b(shears|scissors|knife|board|thermometer|bowl|spatula|tongs)\b/i.test(eq),
      );
      const isMultiCookware =
        cookwareOnly.length > 1 || /\b2\s*(pans|pots|skillets)\b/i.test(eqJoined);
      const stepDemandsSecondVessel = tier.steps.some((s) =>
        /\b(in a separate pot|in a second skillet|in another pan)\b/i.test(s.instruction || ""),
      );
      if (isMultiCookware || stepDemandsSecondVessel) {
        violations.push(
          `[lazy] Lazy tier violates single-vessel contract (${(tier.equipment || []).join(", ")})`,
        );
      }
    }
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}
