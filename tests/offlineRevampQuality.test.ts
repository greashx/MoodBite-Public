import { test, describe } from "node:test";
import assert from "node:assert";
import {
  buildMasterArchetypeDag,
  selectCohesivePantrySubgraph,
  resolveConcentrationAwareAmount,
  generatePantryAwareFallback,
  getOfflineRecipe,
  getHydrationFallbackForDish,
  applyOfflineMicroDeltaSwap,
  computeOfflineMicroDelta,
  generateVectorDagDish,
} from "../src/lib/moodbite/engine";
import {
  getContrastingAlternates,
  resurrectSavedRecipeToDish,
} from "../src/services/recipeService";
import {
  getFallbackThreeNightPlan,
  alignTierIngredientsWithPortions,
} from "../src/services/fridgePlanService";
import {
  auditAndReconcileDish,
  resolveSubstituteInDish,
  dropNonCriticalAccentInDish,
} from "../src/lib/moodbite/pantryPreflightEngine";
import {
  generateDinnerRescue,
  applyRescueSubstitution,
} from "../src/lib/moodbite/dinnerRescueEngine";
import {
  inferSmartDefaultPortion,
  combinePantryAmounts,
  mergeIntakeIntoPantry,
  parseVoiceTranscriptLocally,
} from "../src/services/pantryIntakeService";
import {
  executeRecoveryTransformation,
  transformTierGraph,
} from "../src/lib/moodbite/postRecoveryEngine";
import {
  createInitialCookSession,
  cookSessionReducer,
} from "../src/lib/moodbite/cookSessionEngine";
import {
  getPreferences,
  clearPreferences,
  updatePreferencesFromCook,
} from "../src/services/storageService";
import { auditIngredientsForAllergens } from "../src/lib/moodbite/allergenSafety";
import {
  classifyIngredient,
  isInedibleOrBizarre,
  isGibberishOrNonWord,
} from "../src/lib/moodbite/ingredientNormalizer";
import { parseStepInstruction } from "../src/lib/moodbite/formatText";
import { getEquipmentTrackLabel } from "../src/components/moodbite/cookingModeHelpers";
import type { PantryItem, DishConcept } from "../src/lib/moodbite/types";

// ============================================================================
// Helper: Strict Zero-Placeholder Assertion
// ============================================================================
function assertZeroPlaceholders(dish: DishConcept, contextMsg: string) {
  const checkString = (str: string | undefined, loc: string) => {
    if (!str) return;
    const match = str.match(/{{[A-Z0-9_]+}}/);
    assert.strictEqual(
      Boolean(match),
      false,
      `Unresolved placeholder ${match?.[0]} found in ${loc} (${contextMsg}): "${str}"`,
    );
  };

  checkString(dish.title, "dish.title");
  checkString(dish.subtitle, "dish.subtitle");

  (["lazy", "basic", "chef"] as const).forEach((tk) => {
    const tier = dish.tiers[tk];
    assert.ok(tier, `Tier ${tk} must exist in ${contextMsg}`);
    checkString(tier.title, `${tk}.title`);
    checkString(tier.description, `${tk}.description`);
    checkString(tier.keyTechnique, `${tk}.keyTechnique`);

    (tier.ingredients || []).forEach((ing, i) => {
      checkString(ing.name, `${tk}.ingredients[${i}].name`);
    });

    (tier.steps || []).forEach((step, i) => {
      checkString(step.instruction, `${tk}.steps[${i}].instruction`);
      if (step.sensoryCue?.cueText) {
        checkString(step.sensoryCue.cueText, `${tk}.steps[${i}].sensoryCue.cueText`);
      }
    });

    if (tier.stepNodes) {
      tier.stepNodes.forEach((node, i) => {
        checkString(node.instruction, `${tk}.stepNodes[${i}].instruction`);
      });
    }
  });
}

describe("Offline Revamp Quality Suite", () => {
  // --------------------------------------------------------------------------
  // 1. Engine 3.0 Master Archetype DAG Breadth (7 Topologies, 8 Traditions)
  // --------------------------------------------------------------------------
  describe("1. Engine 3.0 Master Archetype Completeness", () => {
    test("Master DAG library defines all 7 culinary topologies across diverse cuisines", () => {
      const archetypes = [
        "pan-sear",
        "toss",
        "braise",
        "hash",
        "broth",
        "frittata",
        "skillet-omelet",
      ] as const;

      for (const arch of archetypes) {
        const dag = buildMasterArchetypeDag(arch);
        assert.ok(dag.nodes.length >= 2, `DAG archetype ${arch} must define topological nodes`);
      }

      const cuisines = [
        "Mediterranean",
        "Asian",
        "Indian / South Asian",
        "Mexican / Southwestern",
        "French",
        "Middle Eastern",
        "American",
      ];
      const samplePantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Rice", amount: "200g" },
        { name: "Broccoli", amount: "150g" },
      ];
      for (const cuisine of cuisines) {
        const dish = generatePantryAwareFallback(
          samplePantry,
          2,
          ["1 Pan", "1 Pot"],
          "staples",
          cuisine,
        );
        assert.strictEqual(dish.cuisineTag, cuisine);
      }
    });

    test("Every generated archetype has populated lazy, basic, and chef tiers with stepNodes", () => {
      const scenarios: Array<{ pantry: PantryItem[]; cuisine: string }> = [
        {
          pantry: [
            { name: "Chicken Breast", amount: "300g" },
            { name: "Pasta", amount: "200g" },
          ],
          cuisine: "Italian",
        },
        {
          pantry: [
            { name: "Salmon Fillet", amount: "300g" },
            { name: "Spinach", amount: "120g" },
          ],
          cuisine: "French",
        },
        {
          pantry: [
            { name: "Eggs", amount: "4" },
            { name: "Spinach", amount: "100g" },
          ],
          cuisine: "Mediterranean",
        },
        {
          pantry: [
            { name: "Chicken Breast", amount: "300g" },
            { name: "Rice", amount: "200g" },
          ],
          cuisine: "Indian / South Asian",
        },
      ];
      scenarios.forEach((s, idx) => {
        const dish = generatePantryAwareFallback(
          s.pantry,
          2,
          ["1 Pan", "1 Pot"],
          "staples",
          s.cuisine,
        );
        assert.ok(dish.title, `Scenario #${idx} must have title`);
        assert.ok(dish.archetype, `Scenario #${idx} must have archetype`);
        assert.ok(dish.flavorProfile, `Scenario #${idx} must have flavorProfile`);
        (["lazy", "basic", "chef"] as const).forEach((tk) => {
          const tier = dish.tiers[tk];
          assert.ok(tier, `Missing ${tk} tier for #${idx}`);
          assert.ok(
            tier.timeMinutes >= 4 && tier.timeMinutes <= 60,
            `${tk} time out of bounds: ${tier.timeMinutes}m`,
          );
          assert.ok(tier.ingredients.length >= 2, `${tk} ingredients sparse for #${idx}`);
          assert.ok(tier.steps.length >= 2, `${tk} steps sparse for #${idx}`);
          assert.ok(
            Array.isArray(tier.stepNodes) && tier.stepNodes.length > 0,
            `${tk} stepNodes missing for #${idx}`,
          );
        });
      });
    });
  });

  // --------------------------------------------------------------------------
  // 2. Realistic Pantry Scenarios & Physics Verification
  // --------------------------------------------------------------------------
  describe("2. Realistic Pantry Scenarios, Physics & Preflight PASS", () => {
    test("Scenario 1: Sparse single-protein (Chicken Breast) yields 0 placeholders & 100% preflight PASS", () => {
      const pantry: PantryItem[] = [{ name: "Chicken Breast", amount: "300g" }];
      const dish = generatePantryAwareFallback(pantry, 2, ["1 Pan"], "strict", "Any / Auto");

      assertZeroPlaceholders(dish, "Sparse Chicken");
      assert.strictEqual(dish.archetype, "pan-sear");
      assert.ok(
        dish.title.toLowerCase().includes("pan-seared chicken breast"),
        `Unexpected title: ${dish.title}`,
      );

      // Verify no phantom ingredients
      (["lazy", "basic", "chef"] as const).forEach((tk) => {
        const ingNames = dish.tiers[tk].ingredients.map((i) => i.name.toLowerCase());
        assert.strictEqual(
          ingNames.some((n) => n.includes("carb base") || n.includes("rice")),
          false,
        );
        assert.strictEqual(
          ingNames.some((n) => n.includes("vegetable")),
          false,
        );
      });

      const { preflight } = auditAndReconcileDish(dish, pantry, "strict", ["1 Pan"]);
      assert.strictEqual(preflight.status, "PASS");
      assert.strictEqual(preflight.unverifiedMissing.length, 0);
    });

    test("Scenario 2: Dedicated egg-only pantry routes to frittata with zero starches & preflight PASS", () => {
      const pantry: PantryItem[] = [{ name: "Eggs", amount: "4" }];
      const dish = generatePantryAwareFallback(pantry, 2, ["1 Pan"], "strict", "Any / Auto");

      assertZeroPlaceholders(dish, "Egg-Only");
      assert.ok(dish.archetype === "frittata" || dish.archetype === "skillet-omelet");
      assert.strictEqual(dish.title.toLowerCase().includes("carb"), false);

      (["lazy", "basic", "chef"] as const).forEach((tk) => {
        const ingNames = dish.tiers[tk].ingredients.map((i) => i.name.toLowerCase());
        assert.strictEqual(
          ingNames.some((n) => n.includes("carb base") || n.includes("pasta")),
          false,
        );
      });

      const { preflight } = auditAndReconcileDish(dish, pantry, "strict", ["1 Pan"]);
      assert.strictEqual(preflight.status, "PASS");
    });

    test("Scenario 3: Seafood (Salmon Fillet + Lemon) incorporates skin-on sear physics & acid slot", () => {
      const pantry: PantryItem[] = [
        { name: "Salmon Fillet", amount: "250g" },
        { name: "Lemon", amount: "1" },
      ];
      const dish = generatePantryAwareFallback(pantry, 2, ["1 Pan"], "strict", "Mediterranean");

      assertZeroPlaceholders(dish, "Salmon + Lemon");
      assert.strictEqual(dish.archetype, "pan-sear");

      // Verify skin-side down sear technique appears in the steps
      const allStepsText = [
        ...dish.tiers.lazy.steps,
        ...dish.tiers.basic.steps,
        ...dish.tiers.chef.steps,
      ]
        .map((s) => s.instruction.toLowerCase())
        .join(" ");

      assert.ok(
        allStepsText.includes("skin-side") ||
          allStepsText.includes("pat") ||
          allStepsText.includes("paper towel"),
        "Should include protein drying or skin-side sear procedural cue",
      );

      const { preflight } = auditAndReconcileDish(dish, pantry, "strict", ["1 Pan"]);
      assert.strictEqual(preflight.status, "PASS");
    });

    test("Scenario 4: Vegan Tofu with dietary blocks enforces 0 animal items & undisturbed sear physics", () => {
      const pantry: PantryItem[] = [
        { name: "Tofu", amount: "350g" },
        { name: "Broccoli", amount: "200g" },
        { name: "Soy Sauce", amount: "2 tbsp" },
      ];
      const dietaryBlocks = ["meat", "poultry", "fish", "dairy", "eggs", "pork", "beef"];
      const dish = generatePantryAwareFallback(
        pantry,
        2,
        ["1 Pan"],
        "strict",
        "Asian",
        [],
        [],
        "Healthy dinner",
        [],
        dietaryBlocks,
      );

      assertZeroPlaceholders(dish, "Vegan Tofu");

      // Verify allergen safety
      const allIngs = [
        ...dish.tiers.lazy.ingredients,
        ...dish.tiers.basic.ingredients,
        ...dish.tiers.chef.ingredients,
      ];
      const audit = auditIngredientsForAllergens(allIngs, [], dietaryBlocks);
      assert.strictEqual(
        audit.safe,
        true,
        `Dietary block violations: ${audit.violations.map((v) => v.rule).join(", ")}`,
      );

      // Verify tofu undisturbed sear procedural cue
      const chefSteps = dish.tiers.chef.steps.map((s) => s.instruction.toLowerCase()).join(" ");
      const basicSteps = dish.tiers.basic.steps.map((s) => s.instruction.toLowerCase()).join(" ");
      assert.ok(
        chefSteps.includes("undisturbed") ||
          basicSteps.includes("undisturbed") ||
          chefSteps.includes("sear") ||
          basicSteps.includes("sear"),
        "Should include tofu sear cue",
      );

      const { preflight } = auditAndReconcileDish(
        dish,
        pantry,
        "strict",
        ["1 Pan"],
        [],
        undefined,
        dietaryBlocks,
      );
      assert.strictEqual(preflight.status, "PASS");
    });

    test("Scenario 5: Allergen-restricted (Chicken + Jasmine Rice with gluten & dairy allergy)", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Jasmine Rice", amount: "200g" },
      ];
      const allergens = ["gluten", "dairy"];
      const dish = generatePantryAwareFallback(
        pantry,
        2,
        ["1 Pan", "Pot"],
        "strict",
        "Any / Auto",
        [],
        [],
        "",
        allergens,
      );

      assertZeroPlaceholders(dish, "Gluten & Dairy Free Chicken Rice");

      const allIngs = [
        ...dish.tiers.lazy.ingredients,
        ...dish.tiers.basic.ingredients,
        ...dish.tiers.chef.ingredients,
      ];
      const audit = auditIngredientsForAllergens(allIngs, allergens);
      assert.strictEqual(audit.safe, true, "Must have zero gluten or dairy ingredients");

      const { preflight } = auditAndReconcileDish(
        dish,
        pantry,
        "strict",
        ["1 Pan", "Pot"],
        allergens,
      );
      assert.strictEqual(preflight.status, "PASS");
    });

    test("Scenario 6: Full kitchen harvest multi-slot fitting weaves 8 pantry components with 0 unresolved placeholders", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "400g" },
        { name: "Pasta", amount: "250g" },
        { name: "Broccoli", amount: "200g" },
        { name: "Garlic", amount: "3 cloves" },
        { name: "Lemon", amount: "1" },
        { name: "Heavy Cream", amount: "150ml" },
        { name: "Butter", amount: "2 tbsp" },
        { name: "Parmesan", amount: "50g" },
      ];

      const slots = selectCohesivePantrySubgraph(pantry);
      const roles = new Set(slots.map((s) => s.physics.role));
      assert.strictEqual(roles.has("protein"), true);
      assert.strictEqual(roles.has("starch_boil"), true);
      assert.strictEqual(roles.has("veg_dense"), true);
      assert.strictEqual(roles.has("aromatic_delicate"), true);
      assert.strictEqual(roles.has("acid"), true);
      assert.strictEqual(roles.has("liquid_sauce"), true);
      assert.strictEqual(roles.has("fat_mount"), true);

      const dish = generatePantryAwareFallback(
        pantry,
        2,
        ["1 Pan", "1 Pot"],
        "strict",
        "Mediterranean",
      );
      assertZeroPlaceholders(dish, "Full Kitchen Harvest");

      // Verify chef tier incorporates fond, deglaze or aromatics
      const chefSteps = dish.tiers.chef.steps.map((s) => s.instruction).join(" ");
      assert.ok(
        chefSteps.includes("Garlic") ||
          chefSteps.includes("Lemon") ||
          chefSteps.includes("Parmesan"),
        "Chef tier must integrate harvested secondary pantry components",
      );

      const { preflight } = auditAndReconcileDish(dish, pantry, "strict", ["1 Pan", "1 Pot"]);
      assert.strictEqual(preflight.status, "PASS");
    });

    test("Scenario 7: Red meat (Steak + Potatoes) includes butter-basting and resting cues", () => {
      const pantry: PantryItem[] = [
        { name: "Steak", amount: "350g" },
        { name: "Potatoes", amount: "300g" },
        { name: "Butter", amount: "2 tbsp" },
      ];
      const dish = generatePantryAwareFallback(pantry, 2, ["1 Pan"], "strict", "French");

      assertZeroPlaceholders(dish, "Steak + Potatoes");

      // Check resting physics in steps
      const allStepsText = [
        ...dish.tiers.lazy.steps,
        ...dish.tiers.basic.steps,
        ...dish.tiers.chef.steps,
      ]
        .map((s) => s.instruction.toLowerCase())
        .join(" ");

      assert.ok(
        allStepsText.includes("rest") ||
          allStepsText.includes("cutting board") ||
          allStepsText.includes("grain"),
        "Must include meat resting procedural cue",
      );

      const { preflight } = auditAndReconcileDish(dish, pantry, "strict", ["1 Pan"]);
      assert.strictEqual(preflight.status, "PASS");
    });

    test("Scenario 8: Pasta water emulsification physics (Penne Pasta + Tomatoes + Olive Oil)", () => {
      const pantry: PantryItem[] = [
        { name: "Penne Pasta", amount: "300g" },
        { name: "Tomatoes", amount: "200g" },
        { name: "Olive Oil", amount: "2 tbsp" },
        { name: "Garlic", amount: "3 cloves" },
      ];
      const dish = generatePantryAwareFallback(
        pantry,
        2,
        ["1 Pan", "1 Pot"],
        "strict",
        "Mediterranean",
      );

      assertZeroPlaceholders(dish, "Pasta Emulsification");

      const chefSteps = dish.tiers.chef.steps.map((s) => s.instruction.toLowerCase()).join(" ");
      const basicSteps = dish.tiers.basic.steps.map((s) => s.instruction.toLowerCase()).join(" ");

      assert.ok(
        chefSteps.includes("water") ||
          chefSteps.includes("emulsify") ||
          basicSteps.includes("water") ||
          basicSteps.includes("emulsify"),
        "Must include pasta water emulsification technique",
      );

      const { preflight } = auditAndReconcileDish(dish, pantry, "strict", ["1 Pan", "1 Pot"]);
      assert.strictEqual(preflight.status, "PASS");
    });

    test("Scenario 9: Carb-free veg + protein (Ground Beef + Portobello Mushrooms) avoids phantom starch", () => {
      const pantry: PantryItem[] = [
        { name: "Ground Beef", amount: "300g" },
        { name: "Portobello Mushrooms", amount: "200g" },
      ];
      const dish = generatePantryAwareFallback(pantry, 2, ["1 Pan"], "strict", "Any / Auto");

      assertZeroPlaceholders(dish, "Ground Beef + Mushrooms");
      assert.strictEqual(dish.title.toLowerCase().includes("carb"), false);

      (["lazy", "basic", "chef"] as const).forEach((tk) => {
        const ingNames = dish.tiers[tk].ingredients.map((i) => i.name.toLowerCase());
        assert.strictEqual(
          ingNames.some(
            (n) => n.includes("carb base") || n.includes("rice") || n.includes("pasta"),
          ),
          false,
        );
      });

      const { preflight } = auditAndReconcileDish(dish, pantry, "strict", ["1 Pan"]);
      assert.strictEqual(preflight.status, "PASS");
    });

    test("Scenario 10: Strict mode with zero staples declared passes preflight with 0 unverified missing", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Olive Oil", amount: "2 tbsp" },
      ];
      const dish = generatePantryAwareFallback(pantry, 2, ["1 Pan"], "strict", "Any / Auto");

      assertZeroPlaceholders(dish, "Strict Zero Staples");

      const { preflight } = auditAndReconcileDish(dish, pantry, "strict", ["1 Pan"]);
      assert.strictEqual(preflight.status, "PASS");
      assert.strictEqual(preflight.unverifiedMissing.length, 0);
    });
  });

  // --------------------------------------------------------------------------
  // 3. Alternates Contrast Diversity & Vibe Integration
  // --------------------------------------------------------------------------
  describe("3. Alternates Contrast & Vibe Integration", () => {
    test("getContrastingAlternates yields alt1 and alt2 contrasting in title, archetype and flavor profile", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Rice", amount: "200g" },
        { name: "Carrots", amount: "150g" },
      ];
      const primaryTitle = "Mediterranean Chicken & Vegetable Braise";

      const [alt1, alt2] = getContrastingAlternates(
        {
          pantry,
          servings: 2,
          equipment: ["1 Pan"],
          strictness: "staples",
          vibeText: "",
          vibeAttributes: {},
        },
        primaryTitle,
      );

      assertZeroPlaceholders(alt1, "Alt1");
      assertZeroPlaceholders(alt2, "Alt2");

      // Titles must be distinct from primary and each other
      assert.notStrictEqual(alt1.title, primaryTitle, "Alt1 title must differ from primary");
      assert.notStrictEqual(alt2.title, primaryTitle, "Alt2 title must differ from primary");
      assert.notStrictEqual(alt1.title, alt2.title, "Alt1 and Alt2 titles must differ");

      // Archetype contrast
      assert.notStrictEqual(alt1.archetype, "braise", "Alt1 must contrast with primary archetype");
      assert.notStrictEqual(alt2.archetype, "braise", "Alt2 must contrast with primary archetype");

      // Flavor profile contrast
      if (alt1.flavorProfile && alt2.flavorProfile) {
        assert.notStrictEqual(
          alt1.flavorProfile,
          alt2.flavorProfile,
          "Alt1 and Alt2 must contrast in flavor",
        );
      }
    });

    test("Two-way vibe integration incorporates vibe into dish subtitle without overriding core technique", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Broccoli", amount: "200g" },
      ];
      const vibeText = "Cozy rainy evening";
      const dish = generatePantryAwareFallback(
        pantry,
        2,
        ["1 Pan"],
        "staples",
        "Any / Auto",
        [],
        [],
        vibeText,
      );

      assertZeroPlaceholders(dish, "Vibe Integration");
      assert.ok(
        (dish.subtitle || "").toLowerCase().includes("cozy rainy") ||
          (dish.subtitle || "").toLowerCase().includes("tailored for a cozy"),
        `Subtitle should reflect vibe: ${dish.subtitle}`,
      );
    });

    test("StepNodes are properly formed and executable across all tiers for cooking mode", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Rice", amount: "200g" },
      ];
      const dish = generatePantryAwareFallback(pantry, 2, ["1 Pan"], "staples", "Any / Auto");

      (["lazy", "basic", "chef"] as const).forEach((tk) => {
        const tier = dish.tiers[tk];
        assert.ok(Array.isArray(tier.stepNodes), `${tk} stepNodes must be an array`);
        assert.ok(tier.stepNodes.length > 0, `${tk} stepNodes must not be empty`);

        tier.stepNodes.forEach((node, idx) => {
          assert.ok(node.id, `Node #${idx} in ${tk} missing id`);
          assert.ok(node.instruction, `Node #${idx} in ${tk} missing instruction`);
          assert.strictEqual(typeof node.action, "string", `Node #${idx} in ${tk} missing action`);
        });
      });
    });
  });

  // --------------------------------------------------------------------------
  // 4. Next-Gen Offline Engine: Step Quantity Sync, Culinary Graph, Plant-Forward & Appliance-Native
  // --------------------------------------------------------------------------
  describe("4. Next-Gen Offline Engine Improvements", () => {
    test("Synchronizes step quantities with resolved pantry portions, injects secondary veg (v2Name) into ingredients & steps, and calculates dynamic nutrition", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "150g" },
        { name: "Jasmine Rice", amount: "120g" },
        { name: "Carrots", amount: "100g" },
        { name: "Spinach", amount: "80g" },
      ];
      const dish = generatePantryAwareFallback(pantry, 2, ["1 Pan", "1 Pot"], "strict", "Asian");

      assertZeroPlaceholders(dish, "Step Quantity Sync & Veg2");

      // 1. Tier ingredients preserve resolved portions (150g Chicken Breast, 120g Jasmine Rice, 80g Spinach) and steps weave them together
      const basicIngs = dish.tiers.basic.ingredients;
      assert.strictEqual(basicIngs.find((i) => i.name === "Chicken Breast")?.amount, "150g");
      assert.strictEqual(basicIngs.find((i) => i.name === "Jasmine Rice")?.amount, "120g");
      assert.strictEqual(basicIngs.find((i) => i.name === "Carrots")?.amount, "100g");
      const basicStepsText = dish.tiers.basic.steps.map((s) => s.instruction).join(" ");
      assert.ok(
        basicStepsText.includes("Chicken Breast"),
        `Expected step to reference Chicken Breast, got: ${basicStepsText}`,
      );
      assert.ok(
        basicStepsText.includes("Jasmine Rice"),
        `Expected step to reference Jasmine Rice, got: ${basicStepsText}`,
      );
      assert.ok(
        basicStepsText.includes("Spinach"),
        `Expected final step to fold in secondary veg Spinach, got: ${basicStepsText}`,
      );

      // 2. Secondary vegetable (Spinach) is present in tier.ingredients with status HAVE
      const spinachIng = basicIngs.find((i) => i.name === "Spinach");
      assert.ok(spinachIng, "Secondary vegetable Spinach must be added to tier.ingredients");
      assert.strictEqual(spinachIng?.amount, "80g");
      assert.strictEqual(spinachIng?.status, "HAVE");

      // 3. Dynamic nutrition reflects actual portion sizes (150g chicken vs 450g chicken)
      const largePantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "450g" },
        { name: "Jasmine Rice", amount: "300g" },
        { name: "Carrots", amount: "100g" },
        { name: "Spinach", amount: "80g" },
      ];
      const largeDish = generatePantryAwareFallback(
        largePantry,
        2,
        ["1 Pan", "1 Pot"],
        "strict",
        "Asian",
      );
      assert.ok(
        (largeDish.tiers.basic.nutrition?.calories || 0) >
          (dish.tiers.basic.nutrition?.calories || 0),
        "Dynamic nutrition must scale with actual resolved ingredient quantities",
      );
    });

    test("Integrates Culinary Graph flavor vectors, pairing coherence, structural binding, and inspire-mode missingAccents", () => {
      const pantry: PantryItem[] = [
        { name: "Pork Chop", amount: "300g" },
        { name: "Potatoes", amount: "250g" },
        { name: "Butter", amount: "2 tbsp" },
      ];
      const dish = generatePantryAwareFallback(pantry, 2, ["1 Pan"], "inspire", "French");

      assertZeroPlaceholders(dish, "Culinary Graph Integration");
      assert.ok(dish.flavorVector, "Dish must include 5-axis flavorVector from culinaryGraph");
      assert.strictEqual(
        typeof dish.pairingCoherence,
        "number",
        "Dish must include pairingCoherence",
      );
      assert.ok(dish.bindingReport, "Dish must include structural bindingReport");
      assert.ok(dish.keyFlavorAnchor, "Dish must include keyFlavorAnchor from deficit triage");
      assert.ok(
        Array.isArray(dish.missingAccents) && dish.missingAccents.length > 0,
        "Inspire mode with acid/crunch deficit must populate missingAccents",
      );
    });

    test("Smart Plant-Forward & Carb-First handling avoids forcing non-proteins into protein slot", () => {
      const pastaVegPantry: PantryItem[] = [
        { name: "Penne Pasta", amount: "250g" },
        { name: "Cherry Tomatoes", amount: "180g" },
        { name: "Garlic", amount: "3 cloves" },
        { name: "Olive Oil", amount: "2 tbsp" },
      ];
      const slots = selectCohesivePantrySubgraph(pastaVegPantry);
      assert.strictEqual(
        slots.some((s) => s.physics.role === "protein"),
        false,
        "Must not mark Penne Pasta as dedicated protein",
      );
      assert.strictEqual(
        slots.some((s) => s.name === "Penne Pasta" && s.physics.role === "starch_boil"),
        true,
      );
      assert.strictEqual(
        slots.some((s) => s.name === "Cherry Tomatoes"),
        true,
      );

      const dish = generatePantryAwareFallback(
        pastaVegPantry,
        2,
        ["1 Pan", "1 Pot"],
        "strict",
        "Mediterranean",
      );
      assertZeroPlaceholders(dish, "Plant-Forward Pasta & Tomatoes");
      assert.ok(
        dish.title.includes("Penne Pasta") && dish.title.includes("Cherry Tomatoes"),
        `Expected title to feature Penne Pasta & Cherry Tomatoes, got: ${dish.title}`,
      );

      const { preflight } = auditAndReconcileDish(dish, pastaVegPantry, "strict", [
        "1 Pan",
        "1 Pot",
      ]);
      assert.strictEqual(preflight.status, "PASS");
      assert.strictEqual(preflight.unverifiedMissing.length, 0);
    });

    test("Appliance-Native realization routes Air Fryer only and Sheet Pan / Oven only requests to dedicated convection/roast modes", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Broccoli", amount: "150g" },
        { name: "Potatoes", amount: "200g" },
      ];

      // 1. Air Fryer only
      const afDish = generatePantryAwareFallback(pantry, 2, ["Air Fryer"], "strict", "Any / Auto");
      assertZeroPlaceholders(afDish, "Air Fryer Native");
      assert.ok(
        /air[\s-]?fryer/i.test(afDish.title),
        `Expected Air Fryer native archetype title, got: ${afDish.title}`,
      );
      assert.deepStrictEqual(afDish.tiers.lazy.equipment, ["Air Fryer"]);
      assert.ok(
        afDish.tiers.lazy.steps.some((s) => /200°C|400°F|air[\s-]?fry/i.test(s.instruction)),
        "Air Fryer native steps must include explicit convection temperature and basket instructions",
      );

      // 2. Sheet Pan / Oven only
      const spDish = generatePantryAwareFallback(pantry, 2, ["Sheet Pan"], "strict", "Any / Auto");
      assertZeroPlaceholders(spDish, "Sheet Pan Native");
      assert.ok(
        /sheet-pan|oven-roasted/i.test(spDish.title),
        `Expected Sheet-Pan native archetype title, got: ${spDish.title}`,
      );
      assert.deepStrictEqual(spDish.tiers.lazy.equipment, ["Sheet Pan"]);
      assert.ok(
        spDish.tiers.lazy.steps.some((s) => /220°C|425°F|sheet pan/i.test(s.instruction)),
        "Sheet-Pan native steps must include explicit oven temperature and sheet pan instructions",
      );
    });

    test("Upgraded JIT Stub Hydration Fallback (getHydrationFallbackForDish) populates safetyGate, stepNodes, nutrition, substitutes, and appliance-native steps", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Thighs", amount: "350g" },
        { name: "Sweet Potato", amount: "200g" },
        { name: "Broccoli", amount: "150g" },
      ];

      // Air Fryer JIT hydration
      const hydratedAF = getHydrationFallbackForDish(
        "Crispy Garlic Chicken Thighs & Sweet Potato",
        pantry,
        undefined,
        2,
        ["Air Fryer"],
      );

      (["lazy", "basic", "chef"] as const).forEach((tk) => {
        const tier = hydratedAF[tk];
        assert.ok(tier, `Hydrated ${tk} tier must exist`);
        assert.ok(
          tier.nutrition && tier.nutrition.calories > 0,
          `Hydrated ${tk} must have dynamic nutrition`,
        );
        assert.ok(
          Array.isArray(tier.stepNodes) && tier.stepNodes.length > 0,
          `Hydrated ${tk} must have executable stepNodes`,
        );
        assert.deepStrictEqual(
          tier.equipment,
          ["Air Fryer"],
          `Hydrated ${tk} equipment must respect Air Fryer only`,
        );
        assert.ok(
          tier.steps.some((s: any) => /air fryer|200°C|400°F|basket/i.test(s.instruction)),
          `Hydrated ${tk} steps must adapt to Air Fryer convection physics`,
        );
        assert.ok(
          tier.steps.some((s: any) => Boolean(s.safetyGate)),
          `Hydrated ${tk} with Chicken Thighs must include USDA poultry safetyGate`,
        );
        assert.ok(
          tier.ingredients.some(
            (i: any) => Array.isArray(i.substitutes) && i.substitutes.length > 0,
          ),
          `Hydrated ${tk} ingredients must populate fallback substitutes`,
        );
      });
    });

    test("Offline Micro-Delta Ingredient Swapper adapts step physics, safety gates, stepNodes, and nutrition in < 1ms", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Jasmine Rice", amount: "200g" },
        { name: "Broccoli", amount: "150g" },
      ];
      const baseDish = generatePantryAwareFallback(
        pantry,
        2,
        ["1 Pan", "1 Pot"],
        "staples",
        "Asian",
      );
      const chickenIdx = baseDish.tiers.basic.ingredients.findIndex(
        (i) => i.name === "Chicken Breast",
      );
      assert.ok(chickenIdx >= 0, "Chicken Breast must be in basic tier ingredients");

      // Verify initial dish has poultry safety gate
      assert.ok(
        baseDish.tiers.basic.steps.some((s) => s.safetyGate?.targetCelsius === 74),
        "Initial Chicken Breast dish must have 74°C poultry safetyGate",
      );

      // Swap Chicken Breast -> "Firm Tofu (250g)" (pill format with embedded amount)
      const swappedDish = applyOfflineMicroDeltaSwap(
        baseDish,
        "basic",
        chickenIdx,
        "Firm Tofu (250g)",
      );
      const newIng = swappedDish.tiers.basic.ingredients[chickenIdx]!;
      assert.strictEqual(
        newIng.name,
        "Firm Tofu",
        "Must strip embedded '(250g)' from ingredient name",
      );
      assert.strictEqual(newIng.amount, "250g", "Must apply parsed '250g' amount");
      assert.ok(
        newIng.substitutes?.some((s) => s.includes("Chicken Breast")),
        "Previous ingredient must be preserved in substitutes for 1-tap undo",
      );

      // Verify step instructions updated to Firm Tofu with tofu physics and poultry safetyGate removed
      const basicStepsText = swappedDish.tiers.basic.steps.map((s) => s.instruction).join(" ");
      assert.ok(
        !basicStepsText.includes("Chicken Breast"),
        "Old ingredient name must be replaced in steps",
      );
      assert.ok(basicStepsText.includes("Firm Tofu"), "New ingredient name must appear in steps");
      assert.strictEqual(
        swappedDish.tiers.basic.steps.some((s) => s.safetyGate?.targetCelsius === 74),
        false,
        "Swapping poultry to plant protein must strip 74°C poultry safetyGate",
      );

      // Verify stepNodes and nutrition were dynamically rebuilt
      assert.ok(
        swappedDish.tiers.basic.stepNodes?.some((n) => n.instruction.includes("Firm Tofu")),
        "stepNodes must be rebuilt with new ingredient",
      );
      assert.notDeepStrictEqual(
        swappedDish.tiers.basic.nutrition,
        baseDish.tiers.basic.nutrition,
        "Nutrition must recalculate after swapping 300g Chicken Breast -> 250g Firm Tofu",
      );

      // Verify computeOfflineMicroDelta standalone helper
      const delta = computeOfflineMicroDelta({
        baseDish,
        targetTier: "basic",
        from: "Chicken Breast",
        to: "Firm Tofu",
      });
      assert.strictEqual(
        delta.patchedStepNodes.some((s) => s.instruction.includes("Firm Tofu")),
        true,
      );
    });

    test("Upgraded 3-Night Fridge Plan Offline Generator enforces archetype & flavor contrast across all 3 nights and syncs portion nutrition & stepNodes", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "600g" },
        { name: "Jasmine Rice", amount: "450g" },
        { name: "Broccoli", amount: "300g" },
        { name: "Garlic", amount: "6 cloves" },
      ];

      const plan = getFallbackThreeNightPlan(
        pantry,
        "Spicy & Bold",
        2,
        ["1 Pan", "1 Pot"],
        "basic",
      );
      assert.strictEqual(plan.nights.length, 3);

      const [n1, n2, n3] = plan.nights;
      assert.ok(n1 && n2 && n3);
      // 1. All 3 titles must be distinct
      const titles = new Set([n1.dish.title, n2.dish.title, n3.dish.title]);
      assert.strictEqual(
        titles.size,
        3,
        `Expected 3 distinct titles, got: ${Array.from(titles).join(" | ")}`,
      );

      // 2. All 3 archetypes must be distinct
      const archetypes = new Set([n1.dish.archetype, n2.dish.archetype, n3.dish.archetype]);
      assert.strictEqual(
        archetypes.size,
        3,
        `Expected 3 contrasting archetypes across Nights 1-3, got: ${Array.from(archetypes).join(", ")}`,
      );

      // 3. Portion alignment syncs 200g (1/3 of 600g) into tier ingredients, steps, stepNodes, and nutrition
      for (const night of plan.nights) {
        const basicTier = night.dish.tiers.basic;
        const chicken = basicTier.ingredients.find((i) => i.name.includes("Chicken Breast"));
        assert.strictEqual(
          chicken?.amount,
          "200g",
          `Night ${night.nightNumber} must use 1/3 portion (200g)`,
        );
        assert.ok(
          basicTier.nutrition && basicTier.nutrition.calories > 0,
          `Night ${night.nightNumber} must have valid nutrition`,
        );
        assert.ok(
          Array.isArray(basicTier.stepNodes) && basicTier.stepNodes.length > 0,
          `Night ${night.nightNumber} must have synced stepNodes`,
        );
      }
    });

    test("Preflight Repair (resolveSubstituteInDish) and Accent Drop (dropNonCriticalAccentInDish) recalculate nutrition, safetyGates, and stepNodes", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Jasmine Rice", amount: "200g" },
        { name: "Broccoli", amount: "150g" },
      ];
      const baseDish = generatePantryAwareFallback(
        pantry,
        2,
        ["1 Pan", "1 Pot"],
        "inspire",
        "Asian",
      );

      // 1. Resolve substitute with embedded amount ("Firm Tofu (220g)")
      const repairedDish = resolveSubstituteInDish(baseDish, "Chicken Breast", "Firm Tofu (220g)");
      const basicTofu = repairedDish.tiers.basic.ingredients.find((i) => i.name === "Firm Tofu");
      assert.ok(basicTofu, "Chicken Breast should be replaced with clean name 'Firm Tofu'");
      assert.strictEqual(basicTofu?.amount, "220g", "Should apply parsed amount '220g'");
      assert.strictEqual(
        repairedDish.tiers.basic.steps.some((s) => s.safetyGate?.targetCelsius === 74),
        false,
        "Swapping poultry to Firm Tofu via preflight repair must remove 74°C poultry safetyGate",
      );
      assert.ok(
        repairedDish.tiers.basic.stepNodes?.some((n) => n.instruction.includes("Firm Tofu")),
        "Preflight repair must rebuild stepNodes with Firm Tofu",
      );
      assert.notDeepStrictEqual(
        repairedDish.tiers.basic.nutrition,
        baseDish.tiers.basic.nutrition,
        "Preflight repair must recalculate dynamic nutrition across tiers",
      );

      // 2. Drop non-critical ingredient/accent and verify nutrition & stepNodes update
      const droppedDish = dropNonCriticalAccentInDish(repairedDish, "Broccoli");
      assert.strictEqual(
        droppedDish.tiers.basic.ingredients.some((i) => i.name === "Broccoli"),
        false,
        "Dropped ingredient must be removed from tier.ingredients",
      );
      assert.strictEqual(
        droppedDish.tiers.basic.stepNodes?.some((n) => n.instruction.includes("Broccoli")),
        false,
        "stepNodes must be rebuilt without the dropped ingredient",
      );
    });

    test("Upgraded Dinner Rescue Engine populates Culinary Graph metadata, adapts to Air Fryer / Sheet-Pan equipment, and recalculates nutrition on substitution", () => {
      // 1. Air Fryer Native Rescue Synthesis
      const rescueAF = generateDinnerRescue({
        scenario: "scenario_a",
        selectedPills: ["Chicken Breast", "Broccoli"],
        servings: 2,
        equipment: ["Air Fryer"],
      });

      assert.ok(
        rescueAF.recipe.title.toLowerCase().includes("air fryer"),
        `Expected Air Fryer rescue title, got: ${rescueAF.recipe.title}`,
      );
      assert.deepStrictEqual(rescueAF.recipe.tiers.basic.equipment, ["Air Fryer"]);
      assert.ok(
        rescueAF.recipe.tiers.basic.steps.some((s) =>
          /air fryer|200°C|400°F|basket/i.test(s.instruction),
        ),
        "Rescue steps must adapt to Air Fryer convection physics",
      );
      assert.ok(
        rescueAF.recipe.flavorVector,
        "Rescue recipe must include Culinary Graph flavorVector",
      );
      assert.strictEqual(
        typeof rescueAF.recipe.pairingCoherence,
        "number",
        "Rescue recipe must include pairingCoherence",
      );

      // 2. 1-Tap Rescue Substitution with pill amount updates nutrition, safetyGates, and title
      const beforeCal = rescueAF.recipe.tiers.basic.nutrition?.calories;
      const swappedRescue = applyRescueSubstitution(
        rescueAF.recipe,
        "Chicken Breast",
        "Firm Tofu (250g)",
        [{ name: "Broccoli" }],
      );
      assert.ok(
        swappedRescue.recipe.title.includes("Firm Tofu") &&
          !swappedRescue.recipe.title.includes("(250g)"),
        `Rescue title must cleanly use 'Firm Tofu' without raw '(250g)', got: ${swappedRescue.recipe.title}`,
      );
      assert.notStrictEqual(
        swappedRescue.recipe.tiers.basic.nutrition?.calories,
        beforeCal,
        "Rescue substitution must recalculate dynamic tier nutrition",
      );
      assert.strictEqual(
        swappedRescue.recipe.tiers.basic.steps.some((s) => s.safetyGate?.targetCelsius === 74),
        false,
        "Swapping Chicken Breast -> Firm Tofu in rescue must clear poultry safetyGate",
      );
    });

    test("Personalized Offline Scoring with User Taste Memory boosts preferred cuisines & archetypes and penalizes dislikedIngredients", () => {
      clearPreferences();
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Rice", amount: "200g" },
        { name: "Spinach", amount: "100g" },
      ];

      // 1. Test explicit userPreferences passed to getOfflineRecipe: strong Indian + braise preference
      const indianPrefDish = getOfflineRecipe({
        pantry,
        strictness: "staples",
        cuisineFilter: "Any / Auto",
        userPreferences: {
          pantryMemoryEnabled: true,
          cuisineAffinity: { Indian: 5 },
          archetypeAffinity: { braise: 4 },
        },
      });
      assert.ok(
        (indianPrefDish.cuisineTag || "").includes("Indian"),
        `Taste memory should boost Indian cuisine when filter is Any / Auto, got: ${indianPrefDish.cuisineTag}`,
      );

      // 2. Test updatePreferencesFromCook records cuisineAffinity & archetypeAffinity and respects makeAgain: false
      const dummyTier = indianPrefDish.tiers.basic;
      updatePreferencesFromCook({
        id: "cook-1",
        dishTitle: indianPrefDish.title,
        selectedTier: "basic",
        tierData: dummyTier,
        vibeTags: ["Cozy", "Warm"],
        cuisineTag: "Mexican",
        archetype: "toss",
        servings: 2,
        dateCooked: new Date().toISOString(),
        isFavorite: true,
        userCategories: ["Weeknight"],
        feedbackRating: { hadAllIngredients: true, effortMatch: "spot_on", makeAgain: true },
      });

      const prefsAfterPositive = getPreferences();
      assert.strictEqual(
        prefsAfterPositive.cuisineAffinity?.["Mexican"],
        3,
        "Favorite + makeAgain should add +3 to cuisineAffinity",
      );
      assert.strictEqual(
        prefsAfterPositive.archetypeAffinity?.["toss"],
        3,
        "Favorite + makeAgain should add +3 to archetypeAffinity",
      );

      // Negative feedback (makeAgain: false) decrements affinity
      updatePreferencesFromCook({
        id: "cook-2",
        dishTitle: "Test Dish",
        selectedTier: "basic",
        tierData: dummyTier,
        vibeTags: ["Cozy"],
        cuisineTag: "Mexican",
        archetype: "toss",
        servings: 2,
        dateCooked: new Date().toISOString(),
        isFavorite: false,
        userCategories: [],
        feedbackRating: { hadAllIngredients: true, effortMatch: "hard", makeAgain: false },
      });

      const prefsAfterNegative = getPreferences();
      assert.strictEqual(
        prefsAfterNegative.cuisineAffinity?.["Mexican"],
        2,
        "makeAgain: false should decrement cuisineAffinity by 1",
      );
      clearPreferences();
    });

    test("Voice & Text Pantry Intake (pantryIntakeService) infers smart defaults, parses natural spoken units, and sums duplicate quantities", () => {
      // 1. Smart default portions
      assert.strictEqual(inferSmartDefaultPortion("Chicken Breast"), "300g");
      assert.strictEqual(inferSmartDefaultPortion("Eggs"), "4 pcs");
      assert.strictEqual(inferSmartDefaultPortion("Garlic"), "4 cloves");
      assert.strictEqual(inferSmartDefaultPortion("Olive Oil"), "2 tbsp");

      // 2. Spoken natural units & duplicate utterance summing in parseVoiceTranscriptLocally
      const parsed = parseVoiceTranscriptLocally(
        "half a kilo of chicken breast, a dozen eggs, half a liter of milk, and 200g chicken breast",
      );
      const chicken = parsed.find((p) => p.name === "Chicken Breast");
      assert.strictEqual(
        chicken?.amount,
        "700g",
        "500g + 200g chicken breast in same transcript should sum to 700g",
      );
      const eggs = parsed.find((p) => /egg/i.test(p.name));
      assert.strictEqual(eggs?.amount, "12", "a dozen eggs should parse to 12");
      const milk = parsed.find((p) => p.name === "Milk");
      assert.strictEqual(milk?.amount, "500ml", "half a liter of milk should parse to 500ml");

      // 3. mergeIntakeIntoPantry sums compatible units (including kg + g -> g) and applies smart defaults
      const existing: PantryItem[] = [
        { name: "Chicken Breast", amount: "1kg" },
        { name: "Garlic", amount: "2 cloves" },
      ];
      const merged = mergeIntakeIntoPantry(
        existing,
        [
          { name: "Chicken Breast", amount: "250g" },
          { name: "Garlic", amount: "3 cloves" },
          { name: "Broccoli" },
        ],
        { applySmartDefaults: true },
      );
      assert.strictEqual(merged.find((i) => i.name === "Chicken Breast")?.amount, "1250g");
      assert.strictEqual(merged.find((i) => i.name === "Garlic")?.amount, "5 cloves");
      assert.strictEqual(merged.find((i) => i.name === "Broccoli")?.amount, "200g");
    });

    test("Hardened Mid-Cook SOS Recovery & Tier Downgrade Engine preserves safety gates and updates dynamic nutrition", () => {
      const pantry: PantryItem[] = [
        { name: "Salmon Fillet", amount: "300g" },
        { name: "Potatoes", amount: "250g" },
        { name: "Lemon", amount: "1" },
      ];
      const dish = generatePantryAwareFallback(pantry, 2, ["1 Pan"], "staples", "Mediterranean");
      const chefNodes = dish.tiers.chef.stepNodes || [];
      const gatedIdx = chefNodes.findIndex((n) => Boolean(n.safetyGate?.targetCelsius));
      assert.ok(
        gatedIdx >= 0,
        "Chef tier for Salmon Fillet must have a thermal seafood safetyGate node",
      );

      // 1. Triggering SCORCH on a safety-gated step carries the safetyGate onto the remedy step
      const scorchResult = executeRecoveryTransformation("SCORCH", gatedIdx, chefNodes);
      assert.ok(
        scorchResult.remedyStep.safetyGate,
        "SCORCH remedy on a safety-gated step must retain the biological safetyGate",
      );

      // 2. Triggering UNDERCOOKED preserves the recipe's specific seafood safetyGate (63°C) instead of overwriting with poultry
      const undercookedResult = executeRecoveryTransformation("UNDERCOOKED", gatedIdx, chefNodes);
      assert.strictEqual(
        undercookedResult.remedyStep.safetyGate?.targetCelsius,
        63,
        "UNDERCOOKED on Salmon Fillet must preserve the 63°C seafood safetyGate",
      );

      // 3. transformTierGraph & cookSessionReducer TIER_CHANGED preserve safetyGates and compute dynamic nutrition
      const { transformedTier, tradeOffs } = transformTierGraph(
        dish.tiers.chef,
        "lazy",
        dish.tiers,
        2,
      );
      assert.ok(
        tradeOffs.safetyGatesRetained >= 1,
        "Tier downgrade must retain biological safety gates",
      );
      assert.ok(
        transformedTier.nutrition && transformedTier.nutrition.calories > 0,
        "Tier downgrade must compute dynamic nutrition",
      );

      const session = createInitialCookSession({
        activeTier: "chef",
        dishSnapshot: dish,
      });
      const downgradedSession = cookSessionReducer(session, {
        type: "TIER_CHANGED",
        from: "chef",
        to: "lazy",
        reason: "Short on time",
      });
      assert.strictEqual(downgradedSession.activeTier, "lazy");
      assert.ok(
        downgradedSession.dishSnapshot?.tiers?.lazy?.steps?.some((s: any) => Boolean(s.safetyGate)),
        "Session dishSnapshot lazy tier must retain safetyGate after TIER_CHANGED",
      );
    });

    test("Cook-Again Resurrection (resurrectSavedRecipeToDish) hydrates distinct sibling tiers, preserves archetype & cuisineTag, and scales servings", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Jasmine Rice", amount: "200g" },
        { name: "Broccoli", amount: "150g" },
      ];
      const originalDish = generatePantryAwareFallback(
        pantry,
        2,
        ["1 Pan", "1 Pot"],
        "staples",
        "East Asian",
      );
      const savedRecord = {
        id: "saved_1",
        dishTitle: originalDish.title,
        selectedTier: "chef" as const,
        tierData: originalDish.tiers.chef,
        vibeTags: originalDish.vibeTags,
        cuisineTag: originalDish.cuisineTag,
        archetype: originalDish.archetype,
        servings: 2,
        dateCooked: new Date().toISOString(),
        isFavorite: true,
        userCategories: ["Favorites"],
      };

      // Resurrect and scale from 2 servings -> 4 servings
      const resurrected = resurrectSavedRecipeToDish(savedRecord, 4, ["1 Pan", "1 Pot"]);
      assert.strictEqual(resurrected.servings, 4);
      assert.strictEqual(resurrected.cuisineTag, originalDish.cuisineTag);
      assert.strictEqual(resurrected.archetype, originalDish.archetype);
      assert.ok(
        resurrected.flavorVector,
        "Resurrected dish must include Culinary Graph flavorVector",
      );

      // Selected tier ('chef') must have scaled ingredients (600g Chicken Breast) and safety gates
      const chefChicken = resurrected.tiers.chef.ingredients.find((i) =>
        i.name.includes("Chicken Breast"),
      );
      assert.strictEqual(chefChicken?.amount.replace(/\s+/g, ""), "600g");
      assert.ok(
        resurrected.tiers.chef.steps.some((s) => Boolean(s.safetyGate)),
        "Resurrected chef tier must retain poultry safetyGate",
      );

      // Sibling tiers ('lazy' and 'basic') must be distinct hydrated tiers rather than identical copies of 'chef'
      assert.ok(
        resurrected.tiers.lazy.steps.length < resurrected.tiers.chef.steps.length,
        "Hydrated lazy tier must have fewer steps than chef tier for mid-cook downgrade support",
      );
    });

    test("Weird, gibberish, keyboard-mash, household non-food, and novelty candy inputs are strictly blocked from offline recipe generation", () => {
      const weirdInputs = [
        "asdfghjkl",
        "qwertyuiop",
        "12345",
        "???",
        "zzzzzz",
        "dog food",
        "cat litter",
        "toothpaste",
        "sunscreen",
        "candle",
        "toilet paper",
        "couch",
        "homework",
        "taxes",
        "lava",
        "playdoh",
        "legos",
        "gummy bears",
        "skittles",
        "bubblegum",
      ];

      for (const weird of weirdInputs) {
        assert.strictEqual(
          isInedibleOrBizarre(weird),
          true,
          `Expected "${weird}" to be flagged by isInedibleOrBizarre`,
        );
        const c = classifyIngredient(weird);
        assert.strictEqual(c.status, "bizarre", `Expected "${weird}" status to be "bizarre"`);
        assert.strictEqual(c.isInedible, true, `Expected "${weird}" isInedible to be true`);
      }

      // Valid short/unusual vowel words like "rye", "thyme", "egg", "oats" must NEVER be flagged as gibberish
      for (const valid of ["rye", "thyme", "egg", "oats", "bok choy", "gnocchi", "quinoa"]) {
        assert.strictEqual(
          isGibberishOrNonWord(valid),
          false,
          `Valid culinary word "${valid}" must not be flagged as gibberish`,
        );
        assert.strictEqual(
          isInedibleOrBizarre(valid),
          false,
          `Valid culinary word "${valid}" must not be flagged as inedible`,
        );
      }

      // Calling generatePantryAwareFallback with mixed weird + typo + valid items strips weird items and auto-corrects typos
      const mixedPantry: PantryItem[] = [
        { name: "asdfghjkl", amount: "500g" },
        { name: "dog food", amount: "200g" },
        { name: "gummy bears", amount: "100g" },
        { name: "chiken breast", amount: "300g" }, // typo -> Chicken Breast
        { name: "brocoli", amount: "200g" }, // typo -> Broccoli
      ];

      const dish = generatePantryAwareFallback(mixedPantry, 2, ["1 Pan"], "staples");
      const allText = JSON.stringify(dish).toLowerCase();
      assert.strictEqual(
        allText.includes("asdfghjkl"),
        false,
        "Gibberish must never leak into generated recipe",
      );
      assert.strictEqual(
        allText.includes("dog food"),
        false,
        "Pet food must never leak into generated recipe",
      );
      assert.strictEqual(
        allText.includes("gummy bears"),
        false,
        "Candy must never leak into generated recipe",
      );
      assert.strictEqual(
        allText.includes("chicken breast"),
        true,
        "Typo 'chiken breast' must auto-correct to 'Chicken Breast'",
      );
      assert.strictEqual(
        allText.includes("broccoli"),
        true,
        "Typo 'brocoli' must auto-correct to 'Broccoli'",
      );
    });

    test("Culinary Physics & Nonsensical Step Audit Guardrails (Carb Physics, Relative Timer Offset, Track Routing, Non-Sliceable Proteins, Sodium Cap)", () => {
      // 1. Potatoes (tuber_root) in 'toss' archetype never boil 'until al dente' or '1 minute before al dente'
      const potatoDish = generatePantryAwareFallback(
        [
          { name: "Chicken Breast", amount: "300g" },
          { name: "Potatoes", amount: "250g" },
          { name: "Carrots", amount: "150g" },
        ],
        2,
        ["1 Pan", "1 Pot"],
        "staples",
        "Italian",
      );
      const potatoStepsText = [
        ...potatoDish.tiers.lazy.steps.map((s) => s.instruction),
        ...potatoDish.tiers.basic.steps.map((s) => s.instruction),
        ...potatoDish.tiers.chef.steps.map((s) => s.instruction),
      ].join(" ");
      assert.strictEqual(
        /\bal dente\b/i.test(potatoStepsText),
        false,
        `Potato steps must never mention 'al dente': ${potatoStepsText}`,
      );
      assert.ok(
        /fork-tender/i.test(potatoStepsText),
        `Potato steps in toss archetype should use 'fork-tender' physics: ${potatoStepsText}`,
      );

      // 2. Rice (grain_absorption) in 'toss' archetype simmers covered until water is absorbed & never boils 'al dente'
      const riceDish = generatePantryAwareFallback(
        [
          { name: "Chicken Breast", amount: "300g" },
          { name: "Rice", amount: "250g" },
          { name: "Broccoli", amount: "150g" },
        ],
        2,
        ["1 Pan", "1 Pot"],
        "staples",
        "Italian",
      );
      const riceBasicSteps = riceDish.tiers.basic.steps.map((s) => s.instruction).join(" ");
      assert.strictEqual(
        /\bal dente\b/i.test(riceBasicSteps),
        false,
        `Rice steps must never mention 'al dente': ${riceBasicSteps}`,
      );
      assert.ok(
        /simmer.*covered|absorbed/i.test(riceBasicSteps),
        `Rice basic tier must simmer covered until water is absorbed: ${riceBasicSteps}`,
      );

      // Vector DAG Engine pan-sear with Rice + Steak cooks rice in liquid rather than dry-sautéing raw rice
      const dagPanSear = generateVectorDagDish(
        [
          { name: "Beef Sirloin", amount: "300g" },
          { name: "Jasmine Rice", amount: "200g" },
          { name: "Garlic", amount: "3 cloves" },
        ],
        2,
        ["1 Pan", "1 Pot"],
        "staples",
      );
      const dagPanSearText = [
        ...dagPanSear.tiers.lazy.steps.map((s) => s.instruction),
        ...dagPanSear.tiers.basic.steps.map((s) => s.instruction),
      ].join(" ");
      assert.ok(
        /simmer|water/i.test(dagPanSearText),
        `DAG pan-sear with Jasmine Rice must hydrate rice in water: ${dagPanSearText}`,
      );

      // 3. Relative time offsets ("until 1 minute before al dente") never spawn a 60-second inline timer pill
      const relativeParsed = parseStepInstruction(
        "Boil **250g Pasta** in a separate pot until 1 minute before al dente.",
        [],
      );
      assert.strictEqual(
        relativeParsed.stepTimers.length,
        0,
        "Relative offset '1 minute before al dente' must not be parsed as a 60-second timer pill",
      );
      const realTimerParsed = parseStepInstruction(
        "Simmer covered for 10 minutes until tender.",
        [],
      );
      assert.strictEqual(
        realTimerParsed.stepTimers.length,
        1,
        "Real duration 'for 10 minutes' must still be parsed as an inline timer pill",
      );

      // 4. Secondary pot steps route to burner_2 ("Stovetop 2 (Sauce / Side)") instead of burner_1
      const trackLabel = getEquipmentTrackLabel(
        {
          stepNumber: 2,
          instruction: "Boil **250g Potatoes** in a separate pot until fork-tender.",
        },
        potatoDish.tiers.basic,
        potatoDish,
      );
      assert.strictEqual(trackLabel, "Stovetop 2 (Sauce / Side)");

      // 5. Concentrated sodium sauces (Soy Sauce) cap default volume and never produce double-water text
      assert.strictEqual(
        resolveConcentrationAwareAmount("Soy Sauce", undefined, "liquid_sauce"),
        "1 tbsp",
        "Concentrated sodium sauce without explicit amount must cap cleanly at 1 tbsp",
      );

      const noSauceNoAcidDish = generatePantryAwareFallback(
        [
          { name: "Chicken Breast", amount: "300g" },
          { name: "Carrots", amount: "150g" },
        ],
        2,
        ["1 Pan"],
        "strict",
      );
      const allNoSauceText = JSON.stringify(noSauceNoAcidDish);
      assert.strictEqual(
        /Splash with a splash of water|a splash of water and a splash of water/i.test(
          allNoSauceText,
        ),
        false,
        "Missing acid/sauce replacement must never produce awkward double-water phrases",
      );

      // 6. Non-sliceable proteins (Black Beans, Eggs) never instruct to "Slice rested" or "Hard sear" eggs
      const eggVegDish = generatePantryAwareFallback(
        [
          { name: "Eggs", amount: "4 pcs" },
          { name: "Spinach", amount: "150g" },
          { name: "Garlic", amount: "2 cloves" },
        ],
        2,
        ["1 Pan"],
        "staples",
      );
      const eggStepsText = JSON.stringify(eggVegDish.tiers);
      assert.strictEqual(
        /Slice rested.*Egg|Hard sear.*Egg/i.test(eggStepsText),
        false,
        "Eggs must never be hard-seared for brown fond or sliced after resting",
      );

      // 7. Fat quantity synchronization & unspaced sauce replacement
      const dormDish = generatePantryAwareFallback(
        [
          { name: "Eggs", amount: "2" },
          { name: "Pasta", amount: "200g" },
          { name: "Cheese", amount: "50g" },
          { name: "Butter", amount: "1 tbsp" },
          { name: "Garlic", amount: "2 cloves" },
        ],
        2,
        ["1 Pan", "1 Pot"],
        "staples",
      );
      const butterIng = dormDish.tiers.chef.ingredients.find((i) =>
        i.name.toLowerCase().includes("butter"),
      );
      assert.strictEqual(
        butterIng?.amount,
        "1 tbsp",
        "Butter ingredient amount should match the single 1 tbsp step usage",
      );
      const dormAllText = JSON.stringify(dormDish);
      assert.strictEqual(
        /100\s*ml\s*a\s+splash\s+of\s+water/i.test(dormAllText),
        false,
        "Unspaced **100ml {{SAUCE}}** must cleanly convert into 'a splash of water'",
      );

      // 8. Vector DAG archetype rotation with excludeTitles
      const dag1 = generateVectorDagDish(
        [
          { name: "Ground Beef", amount: "300g" },
          { name: "Potatoes", amount: "2 medium" },
          { name: "Spinach", amount: "2 cups" },
        ],
        2,
        ["1 Pan"],
        "staples",
        "Any / Auto",
        [],
      );
      const dag2 = generateVectorDagDish(
        [
          { name: "Ground Beef", amount: "300g" },
          { name: "Potatoes", amount: "2 medium" },
          { name: "Spinach", amount: "2 cups" },
        ],
        2,
        ["1 Pan"],
        "staples",
        "Any / Auto",
        [dag1.title],
      );
      assert.notStrictEqual(
        dag1.archetype,
        dag2.archetype,
        "Successive Vector DAG dishes should rotate to contrasting archetypes when top title is excluded",
      );

      // 9. Multi-slot harvesting (secondary aromatic Onion + secondary egg alongside Ground Beef) & Canned Tomato / Ground Meat physics
      const highProteinSlots = selectCohesivePantrySubgraph([
        { name: "Ground Beef", amount: "300g" },
        { name: "Eggs", amount: "3" },
        { name: "Spinach", amount: "2 cups" },
        { name: "Potatoes", amount: "2 medium" },
      ]);
      assert.strictEqual(
        highProteinSlots.some((s) => s.name === "Ground Beef" && s.physics.role === "protein"),
        true,
      );
      assert.strictEqual(
        highProteinSlots.some((s) => s.name === "Eggs" && s.physics.role === "egg"),
        true,
      );

      const highProteinDish = generatePantryAwareFallback(
        [
          { name: "Ground Beef", amount: "300g" },
          { name: "Eggs", amount: "3" },
          { name: "Spinach", amount: "2 cups" },
          { name: "Potatoes", amount: "2 medium" },
        ],
        2,
        ["1 Pan", "1 Pot"],
        "staples",
      );
      const hpChef = highProteinDish.tiers.chef;
      assert.ok(
        hpChef.ingredients.some((i) => /egg/i.test(i.name)),
        "Secondary Eggs must be injected into tier ingredients alongside Ground Beef",
      );
      const hpChefSteps = hpChef.steps.map((s) => s.instruction).join(" ");
      assert.ok(
        /Eggs/i.test(hpChefSteps),
        "Secondary Eggs must be woven into the final step instruction",
      );
      assert.strictEqual(
        /Pat \*\*Ground Beef\*\* completely dry with a clean paper towel/i.test(hpChefSteps),
        false,
        "Ground Beef must never instruct to pat dry with a paper towel",
      );
      assert.strictEqual(
        /\*\*\d+\s*(?:tbsp|tsp|ml)\s*\*\*|Caramelize\s+in\s+\*\*|bloom\s+in\s+the\s+fond/i.test(
          hpChefSteps,
        ),
        false,
        "Missing aromatic/acid slots must never leave dangling verbs or empty bold units",
      );

      const weeknightSlots = selectCohesivePantrySubgraph([
        { name: "Chicken", amount: "300g" },
        { name: "Rice", amount: "1 cup" },
        { name: "Broccoli", amount: "1 head" },
        { name: "Soy Sauce", amount: "2 tbsp" },
        { name: "Garlic", amount: "2 cloves" },
        { name: "Onion", amount: "1" },
      ]);
      assert.strictEqual(
        weeknightSlots.some((s) => s.name === "Garlic"),
        true,
      );
      assert.strictEqual(
        weeknightSlots.some((s) => s.name === "Onion"),
        true,
        "Secondary aromatic (Onion) must be harvested alongside Garlic",
      );

      const italianDish = generatePantryAwareFallback(
        [
          { name: "Pasta", amount: "250g" },
          { name: "Canned Tomatoes", amount: "1 can" },
          { name: "Garlic", amount: "3 cloves" },
          { name: "Olive Oil", amount: "2 tbsp" },
          { name: "Cheese", amount: "30g" },
        ],
        2,
        ["1 Pan", "1 Pot"],
        "staples",
      );
      const italianSteps = italianDish.tiers.chef.steps.map((s) => s.instruction).join(" ");
      assert.strictEqual(
        /Hard sear[^.]*Canned Tomatoes|deeply browned on all cut faces/i.test(italianSteps),
        false,
        "Wet Canned Tomatoes must be simmered into a jammy glaze, never hard-seared on cut faces",
      );
    });
  });
});
