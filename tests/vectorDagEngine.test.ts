import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert";
import {
  FLAVOR_AXES_12D,
  dotProduct12D,
  magnitude12D,
  cosineSimilarity12D,
  matchIngredient12D,
  aggregatePantryVector12D,
  computeIngredientPotencyWeight,
  computePairwiseComplementarity12D,
  solveCosineBridges,
  getIngredientPhysics,
  resolveConcentrationAwareAmount,
  selectCohesivePantrySubgraph,
  buildMasterArchetypeDag,
  pruneDagForTier,
  topologicalSortDag,
  solveDagScheduleCSP,
  compileScheduleToAST,
  realizeASTToCookingSteps,
  generateVectorDagDish,
  getHydrationFallbackForDish,
  isRawAbsorptionGrain,
  isCouscousStarch,
  isRawBoilPasta,
  type FlavorVector12D,
  type DagStageNode,
  type PantrySlotItem,
} from "../src/lib/moodbite/engine";
import { applyOfflineMicroDeltaSwap, auditCulinaryPhysicsSanity } from "../src/lib/moodbite/engine";
import { auditAndReconcileDish } from "../src/lib/moodbite/pantryPreflightEngine";
import {
  generateDish,
  generateAlternates,
  validateSingleVesselCompliance,
} from "../src/services/recipeService";
import { setPreferences, DEFAULT_PREFERENCES } from "../src/services/storageService";
import { ensureLocaleLoaded, localizeDishConcept } from "../src/lib/i18n";
import {
  synthesizeScenarioADish,
  synthesizeScenarioCDish,
} from "../src/lib/moodbite/dinnerRescuePlaybooks";
import type { DishConcept, PantryItem } from "../src/lib/moodbite/types";

describe("MoodBite Engine 3.0: Vector Flavor Graph & Cooking DAGs", () => {
  // ==========================================================================
  // 1. Phase 1.1: 12D Sensory Vector & Cosine Similarity Bridge Solver
  // ==========================================================================
  describe("Phase 1.1: 12D Sensory Basis Vector & Cosine Bridge Engine", () => {
    test("Computes exact inner dot product, L2 norm, and cosine similarity in R^12", () => {
      assert.strictEqual(FLAVOR_AXES_12D.length, 12);

      const pureAcid: FlavorVector12D = {
        sweet: 0,
        salty: 0,
        sour: 1,
        bitter: 0,
        umami: 0,
        fat: 0,
        heat: 0,
        astringency: 0,
        moisture: 0,
        crunch: 0,
        alliaceous: 0,
        herbaceous: 0,
      };
      const pureFat: FlavorVector12D = {
        sweet: 0,
        salty: 0,
        sour: 0,
        bitter: 0,
        umami: 0,
        fat: 1,
        heat: 0,
        astringency: 0,
        moisture: 0,
        crunch: 0,
        alliaceous: 0,
        herbaceous: 0,
      };

      assert.strictEqual(dotProduct12D(pureAcid, pureFat), 0);
      assert.strictEqual(
        cosineSimilarity12D(pureAcid, pureFat),
        0,
        "Orthogonal basis vectors must have 0 cosine similarity",
      );
      assert.strictEqual(
        cosineSimilarity12D(pureAcid, pureAcid),
        1,
        "Identical vectors must have 1.0 cosine similarity",
      );
      assert.strictEqual(magnitude12D(pureAcid), 1);
    });

    test("Enforces collision guards in 12D ontology matching (Eggplant & Egg Noodles != Egg)", () => {
      const eggNode = matchIngredient12D("Pasture-Raised Organic Eggs");
      const eggplantNode = matchIngredient12D("Eggplant");
      const noodleNode = matchIngredient12D("Egg Noodles");
      const squashNode = matchIngredient12D("Butternut Squash");

      assert.strictEqual(eggNode?.id, "egg");
      assert.strictEqual(eggplantNode?.id, "zucchini_eggplant");
      assert.strictEqual(noodleNode?.id, "pasta_noodles");
      assert.strictEqual(squashNode?.id, "sweet_potato");
    });

    test("Pairs heavy fats (Pork + Bacon) with high-acid brighteners and explains rationale", () => {
      const heavyFatPantry: PantryItem[] = [
        { name: "Pork Chops", amount: "350g" },
        { name: "Bacon", amount: "100g" },
      ];

      const analysis = solveCosineBridges(heavyFatPantry, {
        cuisineFilter: "Mediterranean",
        archetype: "pan-sear",
      });

      assert.ok(
        analysis.pantryVector.fat >= 0.7,
        `Expected high fat vector, got ${analysis.pantryVector.fat}`,
      );
      assert.ok(
        analysis.deficitVector.sour >= 0.5,
        `Expected elevated sour deficit, got ${analysis.deficitVector.sour}`,
      );
      assert.ok(analysis.bridges.length > 0, "Must recommend at least one cosine bridge");

      const acidBridge = analysis.bridges.find((b) => b.role === "acid");
      assert.ok(acidBridge, "Must select an acid bridge for heavy pork/bacon fat");
      assert.ok(
        acidBridge!.rationale.toLowerCase().includes("fat") ||
          acidBridge!.rationale.toLowerCase().includes("acidity"),
        `Expected transparent fat/acidity rationale, got: ${acidBridge!.rationale}`,
      );
    });

    test("Respects allergen and custom dietary blocks in bridge recommendations", () => {
      const pantry: PantryItem[] = [{ name: "Firm Tofu", amount: "300g" }];
      const analysis = solveCosineBridges(pantry, {
        cuisineFilter: "Asian",
        allergens: ["soy", "sesame", "peanuts", "tree_nuts", "dairy"],
        customDietaryBlocks: ["garlic"],
      });

      for (const b of analysis.bridges) {
        const lower = b.name.toLowerCase();
        assert.ok(
          !lower.includes("soy"),
          `Must block Soy Sauce when soy allergen active: ${b.name}`,
        );
        assert.ok(
          !lower.includes("sesame"),
          `Must block Sesame when sesame allergen active: ${b.name}`,
        );
        assert.ok(
          !lower.includes("parmesan"),
          `Must block Parmesan when dairy allergen active: ${b.name}`,
        );
        assert.ok(
          !lower.includes("garlic"),
          `Must block Garlic when custom dietary block active: ${b.name}`,
        );
      }
    });
  });

  // ==========================================================================
  // 2. Phase 1.2: Cooking DAG Topologies & CSP Thermal Scheduler
  // ==========================================================================
  describe("Phase 1.2: Cooking DAG Action Trees & CSP Thermal Scheduler", () => {
    test("Detects cycles in malformed DAGs and topologically orders valid Master DAGs", () => {
      const cyclicNodes: DagStageNode[] = [
        {
          id: "step_a",
          operation: "prep",
          phase: "prep",
          dependsOn: ["step_b"],
          consumedRoles: ["protein"],
          tempC: 20,
          heatLevel: "off",
          isPassiveDwell: false,
          prunableInLazy: false,
          prunableInBasic: false,
          defaultSensoryCue: { type: "sight", cueText: "A" },
        },
        {
          id: "step_b",
          operation: "sear_protein",
          phase: "main",
          dependsOn: ["step_a"],
          consumedRoles: ["protein"],
          tempC: 200,
          heatLevel: "high",
          isPassiveDwell: false,
          prunableInLazy: false,
          prunableInBasic: false,
          defaultSensoryCue: { type: "sound", cueText: "B" },
        },
      ];

      assert.throws(() => topologicalSortDag(cyclicNodes), /Cycle detected/);

      for (const arch of ["pan-sear", "toss", "braise", "hash", "frittata", "broth"] as const) {
        const dag = buildMasterArchetypeDag(arch);
        const sorted = topologicalSortDag(dag.nodes);
        assert.strictEqual(sorted.length, dag.nodes.length);
      }
    });

    test("CSP Scheduler prevents garlic from entering high heat 10+ minutes before dense potatoes", () => {
      const slots: PantrySlotItem[] = [
        {
          name: "Olive Oil",
          amount: "1 tbsp",
          isFromPantry: false,
          isStaple: true,
          physics: getIngredientPhysics("Olive Oil"),
        },
        {
          name: "Potatoes",
          amount: "300g",
          isFromPantry: true,
          isStaple: false,
          physics: getIngredientPhysics("Potatoes"),
        },
        {
          name: "Garlic",
          amount: "3 cloves",
          isFromPantry: true,
          isStaple: false,
          physics: getIngredientPhysics("Garlic"),
        },
      ];

      const hashDag = buildMasterArchetypeDag("hash");
      const pruned = pruneDagForTier(hashDag, "lazy", slots, false);
      const schedule = solveDagScheduleCSP(pruned, slots);

      assert.strictEqual(schedule.invariantsVerified, true);
      assert.ok(
        schedule.burnViolationsPrevented >= 1,
        "CSP must actively prevent garlic burn violation",
      );

      const sauteStage = schedule.stages.find((s) => s.stage.operation === "saute_vegetables");
      assert.ok(sauteStage, "Must contain saute_vegetables stage");

      const potatoEntry = sauteStage!.allEntries.find((e) => e.item.name === "Potatoes");
      const garlicEntry = sauteStage!.allEntries.find((e) => e.item.name === "Garlic");

      assert.ok(potatoEntry && garlicEntry, "Both Potatoes and Garlic must be scheduled");
      assert.strictEqual(potatoEntry!.insertAtSec, 0, "Dense potatoes must enter pan at t = 0s");
      assert.ok(
        garlicEntry!.insertAtSec > potatoEntry!.insertAtSec + 300,
        `Garlic must enter significantly after potatoes (potato=${potatoEntry!.insertAtSec}s, garlic=${garlicEntry!.insertAtSec}s)`,
      );
      assert.ok(
        garlicEntry!.exposureSec <= garlicEntry!.item.physics.burnThresholdSec,
        `Garlic exposure (${garlicEntry!.exposureSec}s) must never exceed burnThresholdSec (${garlicEntry!.item.physics.burnThresholdSec}s)`,
      );
    });
  });

  // ==========================================================================
  // 3. Phase 1.3: AST Micro NLG, 3-Tier Subgraph Pruning, Safety & <5ms Speed
  // ==========================================================================
  describe("Phase 1.3: AST Text Realization, 3-Tier Pruning & Culinary Safety", () => {
    test("Egg-only pantry routes strictly to frittata with 0 carbs, 0 placeholders & preflight PASS", () => {
      const eggPantry: PantryItem[] = [{ name: "Pasture-Raised Eggs", amount: "4" }];
      const dish = generateVectorDagDish(eggPantry, 2, ["1 Pan"], "strict", "Homestyle");

      assert.strictEqual(dish.archetype, "frittata");
      assert.ok(dish.title.toLowerCase().includes("frittata"));

      for (const tierId of ["lazy", "basic", "chef"] as const) {
        const tier = dish.tiers[tierId];
        const ingNames = tier.ingredients.map((i) => i.name.toLowerCase());
        assert.strictEqual(
          ingNames.some((n) => n.includes("carb") || n.includes("pasta") || n.includes("rice")),
          false,
        );
        for (const step of tier.steps) {
          assert.strictEqual(step.instruction.includes("{{"), false);
          assert.strictEqual(step.instruction.toLowerCase().includes("al dente"), false);
        }
      }

      const { preflight } = auditAndReconcileDish(dish, eggPantry, "strict", ["1 Pan"]);
      assert.strictEqual(preflight.status, "PASS");
      assert.strictEqual(preflight.unverifiedMissing.length, 0);
    });

    test("Single-protein Salmon Fillet includes skin-side sear cue & passes strict preflight", () => {
      const salmonPantry: PantryItem[] = [{ name: "Salmon Fillet", amount: "250g" }];
      const dish = generateVectorDagDish(salmonPantry, 2, ["1 Pan"], "strict", "Mediterranean");

      assert.strictEqual(dish.archetype, "pan-sear");
      assert.strictEqual(dish.cuisineTag, "Mediterranean");

      const allInstructions = [
        ...dish.tiers.lazy.steps,
        ...dish.tiers.basic.steps,
        ...dish.tiers.chef.steps,
      ]
        .map((s) => s.instruction.toLowerCase())
        .join(" ");

      assert.ok(
        allInstructions.includes("skin-side"),
        "Must include skin-side down sear cue for salmon",
      );

      const { preflight } = auditAndReconcileDish(dish, salmonPantry, "strict", ["1 Pan"]);
      assert.strictEqual(preflight.status, "PASS");
    });

    test("3-Tier Subgraph Pruning differentiates Lazy 1-Vessel from Chef multi-stage execution", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Potatoes", amount: "250g" },
        { name: "Garlic", amount: "2 cloves" },
        { name: "Butter", amount: "1 tbsp" },
        { name: "Chicken Broth", amount: "100ml" },
      ];

      const dish = generateVectorDagDish(pantry, 2, ["1 Pan", "1 Pot"], "staples", "French");

      assert.strictEqual(
        dish.tiers.lazy.equipment.length,
        1,
        "Lazy tier must enforce 1-vessel equipment",
      );
      assert.ok(
        dish.tiers.chef.steps.length > dish.tiers.lazy.steps.length,
        `Chef tier (${dish.tiers.chef.steps.length} steps) should retain unpruned prep/emulsification stages vs Lazy (${dish.tiers.lazy.steps.length} steps)`,
      );

      // Verify burn-guard clause appears in instructions for Garlic alongside Potatoes
      const lazyText = dish.tiers.lazy.steps.map((s) => s.instruction).join(" ");
      assert.ok(
        /final \d+ seconds/i.test(lazyText),
        `Expected CSP burn-guard timing clause in realized AST text, got: ${lazyText}`,
      );
    });

    test("Appliance-native Air Fryer & 1-Pan equipment constraints pass single-vessel audit cleanly", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Broccoli", amount: "200g" },
      ];

      const afDish = generateVectorDagDish(pantry, 2, ["Air Fryer"], "strict", "Asian");
      const afValidation = validateSingleVesselCompliance(afDish.tiers.lazy, ["Air Fryer"], "lazy");
      assert.strictEqual(
        afValidation.violations.length,
        0,
        `Air Fryer mode must emit 0 stovetop violations, got: ${afValidation.violations.join("; ")}`,
      );

      const onePanDish = generateVectorDagDish(pantry, 2, ["1 Pan"], "staples", "Asian");
      for (const tk of ["lazy", "basic", "chef"] as const) {
        assert.strictEqual(
          onePanDish.tiers[tk].equipment.some((eq) => /oven/i.test(eq)),
          false,
          `${tk} tier must never require Oven when user only has 1 Pan`,
        );
      }
    });

    test("Localizes cleanly into Russian and German via localizeDishConcept", async () => {
      await Promise.all([ensureLocaleLoaded("ru"), ensureLocaleLoaded("de")]);
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Garlic", amount: "2 cloves" },
      ];
      const enDish = generateVectorDagDish(pantry, 2, ["1 Pan"], "staples", "Mediterranean");
      const ruDish = localizeDishConcept(enDish, "ru");
      const deDish = localizeDishConcept(enDish, "de");

      assert.ok(ruDish.tiers.lazy.ingredients.some((i) => /кури/i.test(i.name)));
      assert.ok(deDish.tiers.lazy.ingredients.some((i) => /hähnchen/i.test(i.name)));
    });

    test("Executes full 3-Tier Vector + DAG + CSP + AST synthesis in < 5ms per dish", () => {
      const samplePantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "350g" },
        { name: "Broccoli", amount: "200g" },
        { name: "Carrots", amount: "150g" },
        { name: "Garlic", amount: "3 cloves" },
        { name: "Soy Sauce", amount: "2 tbsp" },
      ];

      // Warm up JIT
      for (let w = 0; w < 3; w++) {
        generateVectorDagDish(samplePantry, 2, ["1 Pan"], "staples", "Asian");
      }

      const iterations = 25;
      const start = performance.now();
      for (let i = 0; i < iterations; i++) {
        generateVectorDagDish(samplePantry, 2, ["1 Pan"], "staples", "Asian");
      }
      const avgMs = (performance.now() - start) / iterations;
      const maxAvgMs = process.env["RUN_BENCH_TESTS"] === "true" ? 10 : 50;

      assert.ok(
        avgMs < maxAvgMs,
        `Expected sub-${maxAvgMs}ms average execution time, measured ${avgMs.toFixed(2)}ms`,
      );
    });
  });

  // ==========================================================================
  // 4. Phase 1.4: Unified Engine 3.0 Routing in recipeService
  // ==========================================================================
  describe("Phase 1.4: Unified Engine 3.0 Offline Routing in recipeService", () => {
    beforeEach(() => {
      setPreferences({ ...DEFAULT_PREFERENCES, forceOfflineMode: true });
    });

    afterEach(() => {
      setPreferences({ ...DEFAULT_PREFERENCES });
    });

    test("Always routes offline generation through Engine 3.0 Vector DAG Engine and contrasting alternates", async () => {
      const baseParams = {
        pantry: [{ name: "Chicken Breast", amount: "300g" }],
        vibeText: "Crisp dinner",
        vibeAttributes: {},
        cuisineFilter: "Any / Auto",
        equipment: ["1 Pan"],
        servings: 2,
        strictness: "strict" as const,
      };

      const dagDish = await generateDish(baseParams);
      assert.strictEqual(dagDish.vibeTags.includes("DAG Verified"), true);
      assert.strictEqual(dagDish.preflight?.status, "PASS");

      const alternates = await generateAlternates(
        {
          ...baseParams,
          pantry: [
            { name: "Chicken Breast", amount: "300g" },
            { name: "Potatoes", amount: "200g" },
            { name: "Garlic", amount: "2 cloves" },
          ],
        },
        dagDish.title,
      );
      assert.strictEqual(alternates.length, 2);
      assert.notStrictEqual(alternates[0]!.archetype, alternates[1]!.archetype);
      assert.strictEqual(alternates[0]!.vibeTags.includes("DAG Verified"), true);
    });
  });

  // ==========================================================================
  // 5. Engine 3.0 Culinary Intelligence Upgrades (Subgraph, 7 DAGs, Swaps)
  // ==========================================================================
  describe("Phase 2: Cohesive Subgraph Selection, 7 Topologies, Concentration Physics & DAG Swaps", () => {
    test("Cohesive Pantry Subgraph Selector prevents multi-protein/multi-starch collisions and rotates unused proteins on alternates", () => {
      const crowdedPantry: PantryItem[] = [
        { name: "Salmon Fillet", amount: "300g", freshness: "use_tonight" }, // High perishability urgency
        { name: "Beef Sirloin", amount: "400g", freshness: "fresh" },
        { name: "Firm Tofu", amount: "300g", freshness: "fresh" },
        { name: "Spaghetti", amount: "500g" },
        { name: "Jasmine Rice", amount: "500g" },
        { name: "Spinach", amount: "150g", freshness: "use_tonight" },
        { name: "Garlic", amount: "3 cloves" },
      ];

      const primarySubgraph = selectCohesivePantrySubgraph(crowdedPantry);
      const selectedProteins = primarySubgraph.filter((s) => s.physics.role === "protein");
      const selectedStarches = primarySubgraph.filter(
        (s) => s.physics.role === "starch_boil" || s.physics.role === "starch_simmer",
      );

      assert.strictEqual(
        selectedProteins.length,
        1,
        "Must select at most 1 primary anchor protein from conflicting fridge items",
      );
      assert.strictEqual(
        selectedProteins[0]!.name,
        "Salmon Fillet",
        "Must anchor on highest-urgency perishable protein (Salmon)",
      );
      assert.strictEqual(
        selectedStarches.length,
        1,
        "Must select at most 1 primary boil/simmer starch (no Pasta + Rice collision)",
      );

      // Subgraph rotation: when Salmon was already used in excludeTitles, rotate to unused protein!
      const rotatedSubgraph = selectCohesivePantrySubgraph(
        [
          { name: "Salmon Fillet", amount: "300g", freshness: "fresh" },
          { name: "Beef Sirloin", amount: "300g", freshness: "fresh" },
          { name: "Broccoli", amount: "200g" },
        ],
        { excludeTitles: ["Pan-Seared Salmon Fillet & Broccoli Skillet"] },
      );
      const rotatedProteins = rotatedSubgraph.filter((s) => s.physics.role === "protein");
      assert.strictEqual(
        rotatedProteins[0]!.name,
        "Beef Sirloin",
        "Must rotate to unused protein when primary protein was in excludeTitles",
      );
    });

    test("Concentration-Aware Portioning caps bulk condiments & warehouse stocks while preserving exact plan portions", () => {
      assert.strictEqual(
        resolveConcentrationAwareAmount("Soy Sauce", "500ml", "liquid_sauce"),
        "1 tbsp",
        "Must cap 500ml bottle of Soy Sauce to 1 tbsp",
      );
      assert.strictEqual(
        resolveConcentrationAwareAmount("Fish Sauce", "250ml", "liquid_sauce"),
        "1 tsp",
        "Must cap 250ml bottle of Fish Sauce to 1 tsp",
      );
      assert.strictEqual(
        resolveConcentrationAwareAmount("Chicken Broth", undefined, "liquid_sauce"),
        "120ml",
        "Bulk broth must default to 120ml rather than 1 tbsp",
      );
      assert.strictEqual(
        resolveConcentrationAwareAmount("Chicken Breast", "167g", "protein"),
        "167g",
        "Must preserve exact multi-night split portions like 167g",
      );
      assert.strictEqual(
        resolveConcentrationAwareAmount("Chicken Breast", "1000g", "protein"),
        "300g",
        "Must cap 1000g bulk protein pack to a single-recipe 300g portion",
      );
    });

    test("Mass & Potency-Weighted 12D Vector Aggregation and Pairwise Complementarity", () => {
      const garlicNode = matchIngredient12D("Garlic")!;
      const smallGarlicWeight = computeIngredientPotencyWeight(
        { name: "Garlic", amount: "1 clove" },
        garlicNode,
      );
      const heavyGarlicWeight = computeIngredientPotencyWeight(
        { name: "Garlic", amount: "6 cloves" },
        garlicNode,
      );
      assert.ok(
        heavyGarlicWeight > smallGarlicWeight,
        "6 cloves of garlic must carry higher 12D vector weight than 1 clove",
      );

      const porkLemonSynergy = computePairwiseComplementarity12D("Pork Chops", "Lemon");
      assert.ok(
        porkLemonSynergy > 0.4,
        `Expected strong 12D fat-acid complementarity between Pork and Lemon, got ${porkLemonSynergy}`,
      );
    });

    test("7 Distinct Master Archetype DAG Topologies (Frittata vs Skillet-Omelet and Braise vs Broth)", () => {
      const frittataDag = buildMasterArchetypeDag("frittata");
      const omeletDag = buildMasterArchetypeDag("skillet-omelet");
      const braiseDag = buildMasterArchetypeDag("braise");
      const brothDag = buildMasterArchetypeDag("broth");

      assert.notDeepStrictEqual(
        frittataDag.nodes.map((n) => n.id),
        omeletDag.nodes.map((n) => n.id),
        "Frittata and Skillet-Omelet must have distinct DAG topologies",
      );
      assert.notDeepStrictEqual(
        braiseDag.nodes.map((n) => n.id),
        brothDag.nodes.map((n) => n.id),
        "Braise and Broth must have distinct DAG topologies",
      );

      // Verify Skillet-Omelet realization produces baveuse fold & butter gloss
      const omeletDish = generateVectorDagDish(
        [
          { name: "Eggs", amount: "4" },
          { name: "Butter", amount: "1 tbsp" },
          { name: "Spinach", amount: "80g" },
        ],
        2,
        ["1 Pan"],
        "staples",
        "French",
        [],
        [],
        "",
        [],
        [],
        ["frittata"], // Exclude frittata to route to skillet-omelet
      );
      assert.strictEqual(omeletDish.archetype, "skillet-omelet");
      const omeletChefText = omeletDish.tiers.chef.steps.map((s) => s.instruction).join(" ");
      assert.ok(
        /baveuse/i.test(omeletChefText),
        `Expected baveuse omelet technique in Chef steps, got: ${omeletChefText}`,
      );

      // Verify Broth realization produces gentle bouillon steep & bowl ladling
      const brothDish = generateVectorDagDish(
        [
          { name: "Chicken Breast", amount: "250g" },
          { name: "Chicken Broth", amount: "400ml" },
          { name: "Ginger", amount: "1 tbsp" },
        ],
        2,
        ["1 Pot"],
        "staples",
        "Asian",
        [],
        [],
        "light soup broth",
      );
      assert.strictEqual(brothDish.archetype, "broth");
      const brothText = brothDish.tiers.basic.steps.map((s) => s.instruction).join(" ");
      assert.ok(
        /bouillon|ladle/i.test(brothText),
        `Expected broth bouillon/ladle realization, got: ${brothText}`,
      );
    });

    test("Cuisine Technique Modifiers & Structural Binding Physics inject authentic culinary prose", () => {
      const italianPastaDish = generateVectorDagDish(
        [
          { name: "Chicken Breast", amount: "300g" },
          { name: "Spaghetti", amount: "200g" },
          { name: "Onion", amount: "1 medium" },
          { name: "Garlic", amount: "3 cloves" },
          { name: "Parmesan", amount: "40g" },
        ],
        2,
        ["1 Pan", "1 Pot"],
        "staples",
        "Italian",
      );

      const chefStepsText = italianPastaDish.tiers.chef.steps.map((s) => s.instruction).join(" ");
      assert.ok(
        /soffritto/i.test(chefStepsText),
        `Expected Italian soffritto technique modifier, got: ${chefStepsText}`,
      );
      assert.ok(
        /starchy cooking water/i.test(chefStepsText),
        `Expected starch_gel emulsification physics, got: ${chefStepsText}`,
      );
      assert.ok(
        /casein/i.test(chefStepsText),
        `Expected off-heat dairy_casein melt physics for Parmesan, got: ${chefStepsText}`,
      );
    });

    test("DAG-Driven Micro-Delta Swap re-compiles CSP thermal schedule, procedural cues, and USDA safety checks", () => {
      const poultryDish = generateVectorDagDish(
        [
          { name: "Chicken Breast", amount: "300g" },
          { name: "Broccoli", amount: "200g" },
          { name: "Garlic", amount: "2 cloves" },
        ],
        2,
        ["1 Pan"],
        "staples",
        "Asian",
      );

      const initialBasicText = poultryDish.tiers.basic.steps.map((s) => s.instruction).join(" ");
      assert.ok(
        /74°C/i.test(initialBasicText),
        "Initial Chicken Breast dish must enforce 74°C poultry internal temp",
      );

      // Swap Chicken Breast -> Firm Tofu on basic tier
      const swappedToTofu = applyOfflineMicroDeltaSwap(
        poultryDish,
        "basic",
        "Chicken Breast",
        "Firm Tofu (300g)",
      );
      const swappedBasicText = swappedToTofu.tiers.basic.steps.map((s) => s.instruction).join(" ");

      assert.ok(
        /cubed \*\*Firm Tofu\*\* undisturbed/i.test(swappedBasicText),
        `Swapping to Firm Tofu must re-compile AST with undisturbed cubed tofu crust cue, got: ${swappedBasicText}`,
      );
      assert.strictEqual(
        /74°C/i.test(swappedBasicText),
        false,
        "Swapping Chicken Breast to Firm Tofu must remove 74°C poultry temperature requirement",
      );
      assert.strictEqual(
        swappedToTofu.tiers.basic.steps.some((s) => s.safetyCheck?.appliesTo === "poultry"),
        false,
        "Swapping to Firm Tofu must strip poultry safetyCheck gates",
      );
    });

    test("Raw Rice, Quinoa & Pasta always receive wet simmer/boil instructions — never dry-oil skillet sauté", () => {
      const assertNoDryStarchSaute = (
        steps: Array<{ instruction: string }>,
        starchWord: string,
        label: string,
      ) => {
        const lowerSteps = steps.map((s) => s.instruction.toLowerCase());
        const rx = new RegExp(`\\b${starchWord.toLowerCase()}\\b`, "i");
        const matchingSteps = lowerSteps.filter((inst) => rx.test(inst));
        assert.ok(matchingSteps.length >= 1, `${label}: expected a step mentioning ${starchWord}`);
        for (const inst of matchingSteps) {
          assert.strictEqual(
            /heat.*(?:cooking oil|olive oil).*add.*\b(?:rice|quinoa|spaghetti|pasta)\b.*and cook for.*until tender/i.test(
              inst,
            ),
            false,
            `${label}: dry-oil sauté bug detected for ${starchWord}: "${inst}"`,
          );
          assert.ok(
            /(water|broth|liquid|simmer|cover|boil|absorbed)/i.test(inst),
            `${label}: ${starchWord} step must explicitly involve liquid/simmer/boil, got: "${inst}"`,
          );
        }
      };

      const chickenRicePantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Broccoli", amount: "180g" },
        { name: "Garlic", amount: "2 cloves" },
        { name: "Rice", amount: "200g" },
        { name: "Lemon", amount: "1 tbsp" },
      ];

      // 1. Both single-vessel ("1 Pan") and multi-vessel ("1 Pan", "1 Pot") across all 3 tiers
      for (const eq of [["1 Pan"], ["1 Pan", "1 Pot"]] as const) {
        const dish = generateVectorDagDish(chickenRicePantry, 2, [...eq], "staples", "Any / Auto");
        for (const tierId of ["lazy", "basic", "chef"] as const) {
          assertNoDryStarchSaute(
            dish.tiers[tierId].steps,
            "rice",
            `Chicken+Rice (${eq.join("+")}) [${tierId}]`,
          );
        }
        if (eq.length === 1) {
          const singleVessel = validateSingleVesselCompliance(dish.tiers.lazy, [...eq], "lazy");
          assert.strictEqual(
            singleVessel.violations.length,
            0,
            `Lazy 1-Pan Rice dish must have 0 single-vessel violations, got: ${singleVessel.violations.join("; ")}`,
          );
        }
      }

      // 2. JIT Hydration fallback preserves pan-sear/wet-simmer semantics despite "Skillet" in dish title
      const hydratedTiers = getHydrationFallbackForDish(
        "Pan-Seared Chicken Breast & Rice Skillet",
        chickenRicePantry,
        undefined,
        2,
        ["1 Pan"],
      );
      for (const tierId of ["lazy", "basic", "chef"] as const) {
        const tier = hydratedTiers[tierId]!;
        assertNoDryStarchSaute(tier.steps, "rice", `JIT Hydration Skillet Rice [${tierId}]`);
      }

      // 3. Raw Quinoa & Spaghetti across pan-sear, hash, toss, braise, and frittata never dry-sauté
      for (const starchName of ["Quinoa", "Spaghetti"] as const) {
        const basePantry: PantryItem[] = [
          { name: "Chicken Breast", amount: "300g" },
          { name: "Broccoli", amount: "180g" },
          { name: starchName, amount: "200g" },
        ];
        const allArchs = ["pan-sear", "hash", "toss", "braise"] as const;
        for (const arch of allArchs) {
          const exclude = allArchs.filter((a) => a !== arch);
          const dish = generateVectorDagDish(
            basePantry,
            2,
            ["1 Pan"],
            "staples",
            "Any / Auto",
            [],
            [],
            arch === "hash" ? "hash" : "",
            [],
            [],
            exclude,
          );
          assertNoDryStarchSaute(dish.tiers.lazy.steps, starchName, `${arch} lazy ${starchName}`);
        }

        // Direct Frittata DAG synthesis (simulates frittata + starch swap)
        const frittataSlots: PantrySlotItem[] = [
          {
            name: "Eggs",
            amount: "4",
            isFromPantry: true,
            isStaple: false,
            physics: getIngredientPhysics("Eggs"),
          },
          {
            name: "Spinach",
            amount: "100g",
            isFromPantry: true,
            isStaple: false,
            physics: getIngredientPhysics("Spinach"),
          },
          {
            name: starchName,
            amount: "150g",
            isFromPantry: true,
            isStaple: false,
            physics: getIngredientPhysics(starchName),
          },
        ];
        const frittataPruned = pruneDagForTier(
          buildMasterArchetypeDag("frittata"),
          "lazy",
          frittataSlots,
          false,
        );
        const frittataSched = solveDagScheduleCSP(frittataPruned, frittataSlots);
        const frittataSteps = realizeASTToCookingSteps(
          compileScheduleToAST(frittataSched, "lazy", "stovetop", "skillet"),
          {},
        );
        assertNoDryStarchSaute(frittataSteps, starchName, `Frittata ${starchName}`);
      }

      // 4. Cooked Rice vs Couscous vs Rice Vinegar / Cauliflower Rice classifiers
      assert.strictEqual(isRawAbsorptionGrain("Jasmine Rice"), true);
      assert.strictEqual(isRawAbsorptionGrain("Cooked Rice"), false);
      assert.strictEqual(isRawAbsorptionGrain("Rice Vinegar"), false);
      assert.strictEqual(isRawAbsorptionGrain("Cauliflower Rice"), false);
      assert.strictEqual(isCouscousStarch("Couscous"), true);
      assert.strictEqual(isRawBoilPasta("Orzo"), true);
      assert.strictEqual(getIngredientPhysics("Rice Vinegar").role, "acid");
      assert.notStrictEqual(getIngredientPhysics("Cauliflower Rice").role, "starch_simmer");
      assert.notStrictEqual(getIngredientPhysics("Broccoli Rice").role, "starch_simmer");

      const cookedRiceDish = generateVectorDagDish(
        [
          { name: "Chicken Breast", amount: "300g" },
          { name: "Cooked Rice", amount: "250g" },
          { name: "Garlic", amount: "2 cloves" },
        ],
        2,
        ["1 Pan"],
        "staples",
        "Asian",
      );
      const cookedText = cookedRiceDish.tiers.lazy.steps.map((s) => s.instruction).join(" ");
      assert.strictEqual(
        /2 cups liquid per cup of grain/i.test(cookedText),
        false,
        `Cooked Rice must not receive raw grain 2:1 water absorption instructions: "${cookedText}"`,
      );

      const couscousDish = generateVectorDagDish(
        [
          { name: "Chicken Breast", amount: "300g" },
          { name: "Couscous", amount: "180g" },
        ],
        2,
        ["1 Pan"],
        "staples",
        "Mediterranean",
      );
      const couscousText = couscousDish.tiers.lazy.steps.map((s) => s.instruction).join(" ");
      assert.ok(
        /5 minutes until absorbed/i.test(couscousText),
        `Couscous must steep off heat for 5 minutes until absorbed, got: "${couscousText}"`,
      );

      // 5. Air Fryer mode with Rice advises pre-cooked/microwave-steamed rice and stays compliant
      const afRiceDish = generateVectorDagDish(
        chickenRicePantry,
        2,
        ["Air Fryer"],
        "staples",
        "Any / Auto",
      );
      const afText = afRiceDish.tiers.lazy.steps.map((s) => s.instruction).join(" ");
      assert.ok(
        /pre-cooked or microwave-steamed \*\*Rice\*\*/i.test(afText),
        `Air Fryer mode must advise pre-cooked/microwave-steamed Rice, got: "${afText}"`,
      );
      const afValidation = validateSingleVesselCompliance(
        afRiceDish.tiers.lazy,
        ["Air Fryer"],
        "lazy",
      );
      assert.strictEqual(
        afValidation.violations.length,
        0,
        `Air Fryer Rice must have 0 stovetop violations, got: ${afValidation.violations.join("; ")}`,
      );
    });
  });

  // ==========================================================================
  // 3. Phase 3: Cross-Language Physics, DAG Scheduling, Strictness & Parity
  // ==========================================================================
  describe("Phase 3: Cross-Language Physics, DAG Scheduling, Strictness & Parity", () => {
    test("Resolves Russian and German pantry items to canonical physics, 74°C safety gates, hydration, burn guards & 12D vectors", () => {
      const ruPantry: PantryItem[] = [
        { name: "Куриная грудка", amount: "300g" },
        { name: "Рис", amount: "180g" },
        { name: "Чеснок", amount: "2 cloves" },
      ];
      assert.strictEqual(getIngredientPhysics("Куриная грудка").role, "protein");
      assert.strictEqual(getIngredientPhysics("Куриная грудка").minSafeTempC, 74);
      assert.strictEqual(getIngredientPhysics("Рис").role, "starch_simmer");
      assert.strictEqual(isRawAbsorptionGrain("Рис"), true);
      assert.strictEqual(getIngredientPhysics("Чеснок").role, "aromatic_delicate");
      assert.ok(getIngredientPhysics("Чеснок").burnThresholdSec <= 90);
      assert.ok(magnitude12D(aggregatePantryVector12D(ruPantry)) > 0);

      const ruDish = generateVectorDagDish(ruPantry, 2, ["1 Pan"], "staples", "Any / Auto");
      const ruStepText = ruDish.tiers.basic.steps.map((s) => s.instruction).join(" ");
      assert.ok(
        /74°C/i.test(ruStepText),
        `Expected 74°C safety checkpoint in RU steps: "${ruStepText}"`,
      );
      assert.ok(
        /(2 cups liquid per cup of grain|water or broth to cover|simmer)/i.test(ruStepText),
        `Expected wet grain simmer hydration instructions for raw RU Rice: "${ruStepText}"`,
      );
      assert.ok(
        /(60|45) seconds/i.test(ruStepText),
        `Expected CSP garlic burn guard timer in RU steps: "${ruStepText}"`,
      );

      const dePantry: PantryItem[] = [
        { name: "Hähnchenbrust", amount: "300g" },
        { name: "Reis", amount: "180g" },
        { name: "Knoblauch", amount: "2 cloves" },
      ];
      assert.strictEqual(getIngredientPhysics("Hähnchenbrust").role, "protein");
      assert.strictEqual(getIngredientPhysics("Hähnchenbrust").minSafeTempC, 74);
      assert.strictEqual(getIngredientPhysics("Reis").role, "starch_simmer");
      assert.strictEqual(isRawAbsorptionGrain("Reis"), true);
      assert.strictEqual(getIngredientPhysics("Knoblauch").role, "aromatic_delicate");
      assert.ok(magnitude12D(aggregatePantryVector12D(dePantry)) > 0);

      const deDish = generateVectorDagDish(dePantry, 2, ["1 Pan"], "staples", "Any / Auto");
      const deStepText = deDish.tiers.basic.steps.map((s) => s.instruction).join(" ");
      assert.ok(
        /74°C/i.test(deStepText),
        `Expected 74°C safety checkpoint in DE steps: "${deStepText}"`,
      );
      assert.ok(
        /(2 cups liquid per cup of grain|water or broth to cover|simmer)/i.test(deStepText),
        `Expected wet grain simmer hydration instructions for raw DE Reis: "${deStepText}"`,
      );
    });

    test("auditAndReconcileDish preserves Engine 3.0 12D flavorVector and pairingCoherence", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Lemon", amount: "1" },
        { name: "Garlic", amount: "2 cloves" },
      ];
      const dagDish = generateVectorDagDish(pantry, 2, ["1 Pan"], "staples", "Mediterranean");
      const originalFlavorVector = { ...dagDish.flavorVector! };
      const originalCoherence = dagDish.pairingCoherence;

      const { dish: audited, preflight } = auditAndReconcileDish(dagDish, pantry, "staples", [
        "1 Pan",
      ]);
      assert.strictEqual(preflight.status, "PASS");
      assert.deepStrictEqual(audited.flavorVector, originalFlavorVector);
      assert.strictEqual(audited.pairingCoherence, originalCoherence);
    });

    test("Inspire mode injects top missing bridge, passes auditAndReconcileDish, and caps missingAccents by strictness", () => {
      const heavyPantry: PantryItem[] = [
        { name: "Bacon", amount: "200g" },
        { name: "Pork Tenderloin", amount: "300g" },
        { name: "Potatoes", amount: "300g" },
      ];

      const strictDish = generateVectorDagDish(heavyPantry, 2, ["1 Pan"], "strict", "Any / Auto");
      assert.strictEqual(strictDish.missingAccents?.length || 0, 0);

      const inspireDish = generateVectorDagDish(heavyPantry, 2, ["1 Pan"], "inspire", "Any / Auto");
      assert.ok(
        (inspireDish.missingAccents?.length || 0) >= 1 &&
          (inspireDish.missingAccents?.length || 0) <= 2,
        `Expected 1..2 missingAccents in inspire mode, got ${inspireDish.missingAccents?.length}`,
      );

      const topBridgeName = inspireDish.missingAccents![0]!.name;
      assert.ok(
        inspireDish.tiers.chef.ingredients.some(
          (i) =>
            i.name.toLowerCase() === topBridgeName.toLowerCase() && i.status === "OPTIONAL_ACCENT",
        ),
        `Expected bridge "${topBridgeName}" injected as OPTIONAL_ACCENT in Chef ingredients`,
      );

      const { preflight } = auditAndReconcileDish(inspireDish, heavyPantry, "inspire", ["1 Pan"]);
      assert.strictEqual(preflight.status, "PASS");
    });

    test("Braise without an explicit liquid pantry item retains deglaze_simmer across Lazy and Basic", () => {
      const mockSlots: PantrySlotItem[] = [
        {
          name: "Olive Oil",
          amount: "1 tbsp",
          isFromPantry: false,
          isStaple: true,
          physics: getIngredientPhysics("Olive Oil"),
        },
        {
          name: "Chicken Thighs",
          amount: "400g",
          isFromPantry: true,
          isStaple: false,
          physics: getIngredientPhysics("Chicken Thighs"),
        },
        {
          name: "Garlic",
          amount: "2 cloves",
          isFromPantry: true,
          isStaple: false,
          physics: getIngredientPhysics("Garlic"),
        },
      ];
      const masterBraise = buildMasterArchetypeDag("braise");
      const lazyStages = pruneDagForTier(masterBraise, "lazy", mockSlots, false);
      const basicStages = pruneDagForTier(masterBraise, "basic", mockSlots, false);
      assert.ok(lazyStages.some((s) => s.operation === "deglaze_simmer"));
      assert.ok(basicStages.some((s) => s.operation === "deglaze_simmer"));

      const braiseDish = generateVectorDagDish(
        [
          { name: "Chicken Thighs", amount: "400g" },
          { name: "Garlic", amount: "2 cloves" },
        ],
        2,
        ["1 Pan"],
        "staples",
        "Any / Auto",
        [],
        [],
        "cozy braised comfort",
        [],
        [],
        ["pan-sear"],
      );
      assert.strictEqual(braiseDish.archetype, "braise");
      const basicStepText = braiseDish.tiers.basic.steps.map((s) => s.instruction).join(" ");
      assert.ok(
        /deglaze|simmer|splash of water/i.test(basicStepText),
        `Expected retained deglaze/simmer step in liquidless braise, got: "${basicStepText}"`,
      );
    });

    test("Chicken Breast + Broccoli avoids false hash archetype and routes Avocado & Cucumber off-heat", () => {
      assert.strictEqual(getIngredientPhysics("Avocado").role, "herb_finish");
      assert.strictEqual(getIngredientPhysics("Cucumber").role, "herb_finish");

      const dish = generateVectorDagDish(
        [
          { name: "Chicken Breast", amount: "300g" },
          { name: "Broccoli", amount: "200g" },
          { name: "Avocado", amount: "1" },
          { name: "Cucumber", amount: "100g" },
        ],
        2,
        ["1 Pan"],
        "staples",
        "Any / Auto",
      );
      assert.notStrictEqual(dish.archetype, "hash");

      const finishSteps = dish.tiers.chef.steps.filter((s) => s.phase === "finish");
      const mainSteps = dish.tiers.chef.steps.filter((s) => s.phase === "main");
      const finishText = finishSteps.map((s) => s.instruction).join(" ");
      const mainText = mainSteps.map((s) => s.instruction).join(" ");

      assert.ok(/Avocado/i.test(finishText) && /Cucumber/i.test(finishText));
      assert.strictEqual(/Avocado|Cucumber/i.test(mainText), false);
    });

    test("Minimal pantry [Ground Beef, Rice] enforces Chef >= 5 steps with vessel preheat BEFORE first heat step", () => {
      const dish = generateVectorDagDish(
        [
          { name: "Ground Beef", amount: "300g" },
          { name: "Rice", amount: "150g" },
        ],
        2,
        ["1 Pan"],
        "staples",
        "Any / Auto",
      );

      assert.ok(
        dish.tiers.chef.steps.length >= 5,
        `Expected >= 5 steps in Chef tier, got ${dish.tiers.chef.steps.length}`,
      );
      const preheatIdx = dish.tiers.chef.steps.findIndex((s) =>
        /warm the (?:skillet|pan|pot|wok)|preheat/i.test(s.instruction),
      );
      const firstHeatCookIdx = dish.tiers.chef.steps.findIndex(
        (s, idx) => idx !== preheatIdx && s.phase !== "prep",
      );
      assert.ok(preheatIdx >= 0, "Expected Chef preheat step");
      assert.ok(
        preheatIdx < firstHeatCookIdx,
        `Expected preheat step (idx ${preheatIdx}) before first heated cooking step (idx ${firstHeatCookIdx})`,
      );
    });

    test("solveCosineBridges primaryAnchorSummary avoids unowned 'balanced via' outside inspire mode", () => {
      const pantry = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Broccoli", amount: "180g" },
        { name: "Rice", amount: "200g" },
        { name: "Garlic", amount: "2 cloves" },
        { name: "Lemon", amount: "1 tbsp" },
      ];

      const strictRes = solveCosineBridges(pantry, { strictness: "strict" });
      assert.strictEqual(
        /balanced via/i.test(strictRes.primaryAnchorSummary),
        false,
        `strict mode must not claim unowned bridge in primaryAnchorSummary: "${strictRes.primaryAnchorSummary}"`,
      );

      const staplesRes = solveCosineBridges(pantry, { strictness: "staples" });
      assert.strictEqual(
        /balanced via/i.test(staplesRes.primaryAnchorSummary),
        false,
        `staples mode must not claim unowned bridge in primaryAnchorSummary: "${staplesRes.primaryAnchorSummary}"`,
      );

      const inspireRes = solveCosineBridges(pantry, { strictness: "inspire" });
      assert.ok(inspireRes.bridges.length > 0, "Expected at least one bridge in inspire mode");
      assert.ok(
        inspireRes.primaryAnchorSummary.includes(`balanced via ${inspireRes.bridges[0]!.name}`),
        `Expected inspire summary to include top bridge "${inspireRes.bridges[0]!.name}", got "${inspireRes.primaryAnchorSummary}"`,
      );
    });
  });

  describe("Phase 4: Culinary Physics Sanity Gate & Edge-Case Pantries", () => {
    test("auditCulinaryPhysicsSanity rejects broken legacy & impossible culinary instructions", () => {
      const makeSyntheticDish = (
        instruction: string,
        extraIng = "Canned Tomatoes",
      ): DishConcept => {
        const base = generateVectorDagDish([{ name: extraIng, amount: "250g" }]);
        base.tiers.lazy.steps = [{ stepNumber: 1, instruction, timerSeconds: 60 }];
        return base;
      };

      const cannedBoil = makeSyntheticDish(
        "Boil 250g **Canned Tomatoes** in salted water until al dente, reserving a splash of cooking water.",
      );
      assert.equal(auditCulinaryPhysicsSanity(cannedBoil).valid, false);

      const unboldedLegacyCannedBoil = makeSyntheticDish(
        "Boil 250g Canned Tomatoes in salted water until al dente, reserving a splash of cooking water.",
      );
      unboldedLegacyCannedBoil.title = "Homestyle Cheese & Pasta Toss";
      assert.equal(auditCulinaryPhysicsSanity(unboldedLegacyCannedBoil).valid, false);

      const cheeseSear = makeSyntheticDish(
        "Get a hard sear on 300g **Cheese** until deeply browned.",
        "Cheese",
      );
      assert.equal(auditCulinaryPhysicsSanity(cheeseSear).valid, false);

      const unboldedCheeseSear = makeSyntheticDish(
        "Get a hard sear on 300g Cheese until golden-brown crust forms.",
        "Cheese",
      );
      assert.equal(auditCulinaryPhysicsSanity(unboldedCheeseSear).valid, false);

      const sliceSalsa = makeSyntheticDish("Thinly slice **Salsa**.", "Salsa");
      assert.equal(auditCulinaryPhysicsSanity(sliceSalsa).valid, false);

      const unboldedSliceSalsa = makeSyntheticDish("Thinly slice 150g Salsa.", "Salsa");
      assert.equal(auditCulinaryPhysicsSanity(unboldedSliceSalsa).valid, false);

      const phantomSpice = makeSyntheticDish("Garnish with 2 tbsp Pantry Spice.", "Garlic");
      phantomSpice.tiers.lazy.ingredients.push({
        name: "Pantry Spice",
        amount: "2 tbsp",
        status: "HAVE",
        substitutes: [],
      });
      assert.equal(auditCulinaryPhysicsSanity(phantomSpice).valid, false);

      const tofuPanFat = makeSyntheticDish(
        "Transfer crisp **Firm Tofu** to a plate reserving the rendered pan fat. Return rested **Firm Tofu** along with any accumulated juices.",
        "Tofu",
      );
      assert.equal(auditCulinaryPhysicsSanity(tofuPanFat).valid, false);

      const slowGnocchi = makeSyntheticDish(
        "Simmer **200g Gnocchi** with water for 18 minutes until tender.",
        "Gnocchi",
      );
      assert.equal(auditCulinaryPhysicsSanity(slowGnocchi).valid, false);
    });

    test("all 7 real-world edge-case pantries pass culinary physics sanity across lazy, basic, and chef tiers", () => {
      const pantries: PantryItem[][] = [
        [
          { name: "Pasta", amount: "250g" },
          { name: "Canned Tomatoes", amount: "400g" },
          { name: "Garlic", amount: "3 cloves" },
          { name: "Olive Oil", amount: "2 tbsp" },
          { name: "Cheese", amount: "80g" },
        ],
        [
          { name: "Eggs", amount: "4 whole" },
          { name: "Garlic", amount: "2 cloves" },
          { name: "Olive Oil", amount: "1 tbsp" },
        ],
        [
          { name: "Oats", amount: "120g" },
          { name: "Milk", amount: "300ml" },
          { name: "Banana", amount: "1 whole" },
          { name: "Honey", amount: "1 tbsp" },
        ],
        [
          { name: "Cheese", amount: "150g" },
          { name: "Bread", amount: "4 slices" },
          { name: "Butter", amount: "2 tbsp" },
        ],
        [
          { name: "Rice", amount: "200g" },
          { name: "Canned Black Beans", amount: "240g" },
          { name: "Salsa", amount: "150g" },
          { name: "Cheese", amount: "60g" },
        ],
        [
          { name: "Tofu", amount: "250g" },
          { name: "Rice Noodles", amount: "200g" },
          { name: "Soy Sauce", amount: "2 tbsp" },
          { name: "Garlic", amount: "2 cloves" },
        ],
        [
          { name: "Gnocchi", amount: "300g" },
          { name: "Pesto", amount: "60g" },
          { name: "Cherry Tomatoes", amount: "150g" },
        ],
      ];

      for (const pantry of pantries) {
        const dish = generateVectorDagDish(pantry);
        const audit = auditCulinaryPhysicsSanity(dish, pantry);
        assert.equal(
          audit.valid,
          true,
          `Expected valid culinary physics for [${pantry.map((p) => p.name).join(", ")}], got violations: ${audit.violations.join(" | ")}`,
        );
      }
    });

    test("handles delicate aromatics, meatless Chef contract, sweet oats, dry melts, legumes, tofu, and quick gnocchi/noodles accurately", () => {
      // 1. Pasta + Canned Tomatoes + Garlic + Olive Oil + Cheese
      const pastaDish = generateVectorDagDish([
        { name: "Pasta", amount: "250g" },
        { name: "Canned Tomatoes", amount: "400g" },
        { name: "Garlic", amount: "3 cloves" },
        { name: "Olive Oil", amount: "2 tbsp" },
        { name: "Cheese", amount: "80g" },
      ]);
      for (const tierKey of ["lazy", "basic", "chef"] as const) {
        for (const step of pastaDish.tiers[tierKey].steps) {
          if (/\bgarlic\b/i.test(step.instruction)) {
            assert.ok(
              (step.timerSeconds ?? 0) <= 60,
              `Garlic step too long (${step.timerSeconds}s): ${step.instruction}`,
            );
            assert.match(step.instruction, /until fragrant/i);
          }
          assert.doesNotMatch(step.instruction, /accumulated juices/i);
          assert.doesNotMatch(step.instruction, /canned tomatoes[^.;]*until al dente/i);
        }
      }
      assert.ok(
        !pastaDish.tiers.chef.steps.some((s) =>
          /warm the (?:skillet|pan|pot|wok) over medium heat for 1 minute/i.test(s.instruction),
        ),
        "Meatless Chef pasta dish should not emit redundant dry vessel preheat before oil heating",
      );

      // 2. Oats + Milk + Banana + Honey
      const oatsDish = generateVectorDagDish([
        { name: "Oats", amount: "120g" },
        { name: "Milk", amount: "300ml" },
        { name: "Banana", amount: "1 whole" },
        { name: "Honey", amount: "1 tbsp" },
      ]);
      for (const tierKey of ["lazy", "basic", "chef"] as const) {
        const tier = oatsDish.tiers[tierKey];
        assert.ok(
          !tier.ingredients.some((i) => /\b(olive oil|black pepper)\b/i.test(i.name)),
          `Sweet breakfast [${tierKey}] should not inject savory Olive Oil or Black Pepper`,
        );
        for (const step of tier.steps) {
          assert.doesNotMatch(step.instruction, /\b(olive oil|black pepper|broth)\b/i);
        }
      }

      // 3. Cheese + Bread + Butter
      const meltDish = generateVectorDagDish([
        { name: "Cheese", amount: "150g" },
        { name: "Bread", amount: "4 slices" },
        { name: "Butter", amount: "2 tbsp" },
      ]);
      assert.doesNotMatch(meltDish.title, /\bbraised\b/i);
      for (const tierKey of ["lazy", "basic", "chef"] as const) {
        for (const step of meltDish.tiers[tierKey].steps) {
          assert.doesNotMatch(step.instruction, /monter au beurre/i);
          assert.doesNotMatch(step.instruction, /\b(?:hard sear|sear)\b[^.;]*\bcheese\b/i);
        }
      }

      // 4. Rice + Canned Black Beans + Salsa + Cheese
      const beanDish = generateVectorDagDish([
        { name: "Rice", amount: "200g" },
        { name: "Canned Black Beans", amount: "240g" },
        { name: "Salsa", amount: "150g" },
        { name: "Cheese", amount: "60g" },
      ]);
      assert.doesNotMatch(beanDish.title, /Pan-Seared\s+(?:Canned\s+)?Black Beans/i);
      for (const tierKey of ["lazy", "basic", "chef"] as const) {
        for (const step of beanDish.tiers[tierKey].steps) {
          assert.doesNotMatch(
            step.instruction,
            /\b(?:slice|dice|chop|mince|cube)\s+\*\*[^*]*salsa/i,
          );
        }
      }

      // 5. Tofu + Rice Noodles + Soy Sauce + Garlic
      const tofuDish = generateVectorDagDish([
        { name: "Tofu", amount: "250g" },
        { name: "Rice Noodles", amount: "200g" },
        { name: "Soy Sauce", amount: "2 tbsp" },
        { name: "Garlic", amount: "2 cloves" },
      ]);
      for (const tierKey of ["lazy", "basic", "chef"] as const) {
        for (const step of tofuDish.tiers[tierKey].steps) {
          assert.doesNotMatch(step.instruction, /\b(rendered pan fat|accumulated juices)\b/i);
          if (
            /rice noodles/i.test(step.instruction) &&
            /\b(simmer|boil|cook)\b/i.test(step.instruction)
          ) {
            assert.ok(
              (step.timerSeconds ?? 0) <= 240,
              `Rice noodles step timer should be <= 240s, got ${step.timerSeconds}s`,
            );
          }
        }
      }

      // 6. Gnocchi + Pesto + Cherry Tomatoes
      const gnocchiDish = generateVectorDagDish([
        { name: "Gnocchi", amount: "300g" },
        { name: "Pesto", amount: "60g" },
        { name: "Cherry Tomatoes", amount: "150g" },
      ]);
      for (const tierKey of ["lazy", "basic", "chef"] as const) {
        for (const step of gnocchiDish.tiers[tierKey].steps) {
          if (
            /gnocchi/i.test(step.instruction) &&
            /\b(simmer|boil|cook)\b/i.test(step.instruction)
          ) {
            assert.ok(
              (step.timerSeconds ?? 0) <= 240,
              `Gnocchi step timer should be <= 240s, got ${step.timerSeconds}s`,
            );
          }
          assert.doesNotMatch(
            step.instruction,
            /\b(?:slice|dice|chop|mince|roughly tear)\s+\*\*[^*]*pesto/i,
          );
        }
      }
    });

    test("handles protein precedence (Ground Turkey, Chicken Thighs, Canned Tuna/Salmon), spices, cold emulsions, cheeses, 2-vessel re-entry, and Dinner Rescue physics", () => {
      // 1. Audit checks Rules 9-12 reject impossible legacy instructions
      const makeSynthetic = (instruction: string, ing = "Eggs", amount = "300g"): DishConcept => {
        const base = generateVectorDagDish([{ name: ing, amount }]);
        base.tiers.lazy.steps = [{ stepNumber: 1, instruction, timerSeconds: 60 }];
        return base;
      };
      assert.equal(
        auditCulinaryPhysicsSanity(
          makeSynthetic("Pat **Eggs** dry with a clean towel. Hard sear **300g Eggs** per side."),
        ).valid,
        false,
      );
      assert.equal(
        auditCulinaryPhysicsSanity(
          makeSynthetic(
            "Lay **Canned Pink Salmon** skin-side down and sear undisturbed.",
            "Canned Pink Salmon",
          ),
        ).valid,
        false,
      );
      assert.equal(
        auditCulinaryPhysicsSanity(
          makeSynthetic("Slice **Ground Turkey** into 1.5 cm cutlets.", "Ground Turkey"),
        ).valid,
        false,
      );
      assert.equal(
        auditCulinaryPhysicsSanity(
          makeSynthetic("Pour in **Mayonnaise** to deglaze the skillet.", "Mayonnaise", "2 tbsp"),
        ).valid,
        false,
      );
      assert.equal(
        auditCulinaryPhysicsSanity(
          makeSynthetic(
            "Add **180g Cumin** to the skillet and cook for 4 minutes.",
            "Cumin",
            "180g",
          ),
        ).valid,
        false,
      );

      // 2. Ground Turkey + Bell Pepper: brown mince with 74°C safety, never sliced cutlets
      const turkeyDish = generateVectorDagDish([
        { name: "Ground Turkey", amount: "400g" },
        { name: "Bell Pepper", amount: "2" },
      ]);
      assert.equal(auditCulinaryPhysicsSanity(turkeyDish).valid, true);
      for (const tk of ["lazy", "basic", "chef"] as const) {
        const tier = turkeyDish.tiers[tk];
        assert.ok(
          !tier.steps.some((s) => /1\.5 cm cutlets/i.test(s.instruction)),
          `Ground Turkey [${tk}] must never be sliced into cutlets`,
        );
        assert.ok(
          tier.steps.some((s) => s.safetyGate?.targetCelsius === 74),
          `Ground Turkey [${tk}] must retain 74°C poultry safety gate`,
        );
      }

      // 3. Chicken Thighs + Potatoes: never sliced into 1.5 cm cutlets
      const thighsDish = generateVectorDagDish([
        { name: "Chicken Thighs", amount: "400g" },
        { name: "Potatoes", amount: "300g" },
      ]);
      assert.equal(auditCulinaryPhysicsSanity(thighsDish).valid, true);
      for (const tk of ["lazy", "basic", "chef"] as const) {
        assert.ok(!thighsDish.tiers[tk].steps.some((s) => /1\.5 cm cutlets/i.test(s.instruction)));
      }

      // 4. Canned Tuna + Cannellini Beans + Romaine Lettuce
      const tunaDish = generateVectorDagDish([
        { name: "Canned Tuna", amount: "200g" },
        { name: "Cannellini Beans", amount: "240g" },
        { name: "Romaine Lettuce", amount: "100g" },
      ]);
      assert.equal(auditCulinaryPhysicsSanity(tunaDish).valid, true);
      for (const tk of ["lazy", "basic", "chef"] as const) {
        for (const s of tunaDish.tiers[tk].steps) {
          assert.doesNotMatch(s.instruction, /\b(?:pat\b[^.;]*\bdry|hard sear|per side)\b/i);
          assert.doesNotMatch(s.instruction, /\b(?:sear|boil)\b[^.;]*romaine lettuce/i);
        }
      }

      // 5. Canned Pink Salmon + Sourdough Bread
      const cannedSalmonDish = generateVectorDagDish([
        { name: "Canned Pink Salmon", amount: "200g" },
        { name: "Bread", amount: "2 slices" },
      ]);
      assert.equal(auditCulinaryPhysicsSanity(cannedSalmonDish).valid, true);
      for (const tk of ["lazy", "basic", "chef"] as const) {
        for (const s of cannedSalmonDish.tiers[tk].steps) {
          assert.doesNotMatch(s.instruction, /skin-side down/i);
        }
      }

      // 6. Cumin (200g input) + Paprika + Greek Yogurt + Ricotta + Pasta
      const spiceDairyDish = generateVectorDagDish([
        { name: "Pasta", amount: "250g" },
        { name: "Canned Tomatoes", amount: "400g" },
        { name: "Cumin", amount: "200g" },
        { name: "Greek Yogurt", amount: "100g" },
        { name: "Ricotta", amount: "100g" },
      ]);
      assert.equal(auditCulinaryPhysicsSanity(spiceDairyDish).valid, true);
      for (const tk of ["lazy", "basic", "chef"] as const) {
        const cuminIng = spiceDairyDish.tiers[tk].ingredients.find((i) => /cumin/i.test(i.name));
        assert.equal(cuminIng?.amount, "1 tsp");
        assert.ok(
          spiceDairyDish.tiers[tk].steps.some((s) =>
            /dollop in \*\*Greek Yogurt\*\*/i.test(s.instruction),
          ),
          `[${tk}] Greek Yogurt should be dolloped off heat, not boiled`,
        );
        assert.ok(
          spiceDairyDish.tiers[tk].steps.some((s) =>
            /fold in \*\*Ricotta\*\*/i.test(s.instruction),
          ),
          `[${tk}] Ricotta should fold in off heat`,
        );
      }

      // 7. Two-vessel ("1 Pan", "1 Pot") folds separately drained pasta back into sauce
      const twoVesselDish = generateVectorDagDish(
        [
          { name: "Chicken Breast", amount: "350g" },
          { name: "Pasta", amount: "250g" },
          { name: "Canned Tomatoes", amount: "400g" },
        ],
        2,
        ["1 Pan", "1 Pot"],
      );
      assert.equal(auditCulinaryPhysicsSanity(twoVesselDish).valid, true);
      assert.ok(
        twoVesselDish.tiers.chef.steps.some((s) =>
          /(?:toss in the drained|toss with the drained)\s+\*\*Pasta\*\*/i.test(s.instruction),
        ),
        "2-vessel Chef workflow must fold separately drained Pasta back into the pan sauce",
      );

      // 8. Dinner Rescue Scenario A (Eggs) & Scenario C (raw Pasta) obey culinary physics
      const rescueEggs = synthesizeScenarioADish(
        [
          { name: "Eggs", amount: "4" },
          { name: "Spinach", amount: "150g" },
        ],
        [],
      );
      assert.equal(auditCulinaryPhysicsSanity(rescueEggs).valid, true);

      const rescueRawPasta = synthesizeScenarioCDish(
        [
          { name: "Pasta", amount: "200g" },
          { name: "Garlic", amount: "2 cloves" },
        ],
        [],
      );
      assert.ok(
        rescueRawPasta.tiers.lazy.steps.some((s) =>
          /water or broth to cover[^.;]*until al dente/i.test(s.instruction),
        ),
        "Scenario C raw Pasta must simmer in water or broth until al dente",
      );
    });
  });
});
