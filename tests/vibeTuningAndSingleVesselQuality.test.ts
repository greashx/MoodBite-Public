import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { SENSORY_AXES, ENHANCED_VIBE_PRESETS } from "../src/lib/moodbite/vibeTaxonomy";
import { VIBE_PRESETS, CUISINE_OPTIONS } from "../src/components/moodbite/VibeSelector";
import {
  validateSingleVesselCompliance,
  reconcileDishWithPantry,
} from "../src/services/recipeService";
import type { DishConcept, TierData, PantryItem } from "../src/lib/moodbite/types";

describe("Step 2 Vibe Tuning & Single-Vessel Quality Suite", () => {
  const rootDir = process.cwd();

  // =========================================================================
  // 1. Hero Carousel Preset Structure & Sensory Attributes
  // =========================================================================
  describe("Hero Carousel Preset Structure & Sensory Attributes", () => {
    it("ensures all presets expose complete sensory axis profiles", () => {
      assert.ok(VIBE_PRESETS.length >= 6, "Expected at least 6 vibe presets");

      for (const preset of VIBE_PRESETS) {
        assert.ok(preset.id, `Preset must have an id`);
        assert.ok(preset.label, `Preset ${preset.id} must have a label`);
        assert.ok(preset.emoji, `Preset ${preset.id} must have an emoji`);

        // Check sensory axis profile completeness
        assert.ok(preset.texture, `Preset ${preset.id} must define texture`);
        assert.ok(preset.flavor, `Preset ${preset.id} must define flavor`);
        assert.ok(preset.heatLevel, `Preset ${preset.id} must define heatLevel`);
        assert.ok(preset.heaviness, `Preset ${preset.id} must define heaviness`);
        assert.ok(preset.dishFormat, `Preset ${preset.id} must define dishFormat`);

        // Verify sensory values exist in SENSORY_AXES options
        const textureAxis = SENSORY_AXES.find((a) => a.id === "texture");
        assert.ok(
          textureAxis?.options.some((o) => o.value === preset.texture),
          `Preset texture "${preset.texture}" must match a valid texture option`,
        );

        const flavorAxis = SENSORY_AXES.find((a) => a.id === "flavor");
        assert.ok(
          flavorAxis?.options.some((o) => o.value === preset.flavor),
          `Preset flavor "${preset.flavor}" must match a valid flavor option`,
        );

        const heatAxis = SENSORY_AXES.find((a) => a.id === "heatLevel");
        assert.ok(
          heatAxis?.options.some((o) => o.value === preset.heatLevel),
          `Preset heatLevel "${preset.heatLevel}" must match a valid heat option`,
        );
      }
    });

    it("verifies VibeSelector component markup for carousel ergonomics and edge fade", () => {
      const vibeSelectorPath = path.resolve(rootDir, "src/components/moodbite/VibeSelector.tsx");
      assert.ok(fs.existsSync(vibeSelectorPath), "VibeSelector.tsx must exist");
      const code = fs.readFileSync(vibeSelectorPath, "utf-8");

      // Snap centering on carousel
      assert.match(
        code,
        /snap-x\s+snap-mandatory/,
        "VibeSelector carousel must enforce snap-x snap-mandatory",
      );
      assert.match(code, /snap-center/, "VibeSelector cards must enforce snap-center");

      // Hero card width & layout
      assert.match(
        code,
        /w-44\s+sm:w-48/,
        "VibeSelector cards must have hero width (w-44 sm:w-48)",
      );

      // Sensory profile displays
      assert.match(code, /Texture/, "Hero cards must display Texture sensory axis");
      assert.match(code, /Flavor/, "Hero cards must display Flavor sensory axis");
      assert.match(code, /Heat/, "Hero cards must display Heat sensory axis");

      // Active terracotta styling
      assert.match(
        code,
        /bg-primary\s+text-primary-foreground\s+border-primary/,
        "Selected hero card must apply active terracotta primary styling",
      );

      // Carousel clean edge presentation (no awkward fade gap or color mismatch overlay)
      assert.ok(
        !code.includes("right-edge carousel fade indicator"),
        "VibeSelector carousel must eliminate awkward fade overlay gap over hero cards",
      );

      // Cuisine filter horizontal scroll edge fade with z-10 priority
      assert.match(
        code,
        /Cuisine Filter Selector with Horizontal Scroll Edge Fade/,
        "Cuisine filter must document horizontal scroll edge fade indicator",
      );

      // Mobile keyboard / IME protection preserved
      assert.match(code, /id="vibe-input"/, "Must keep vibe-input ID for mobile test suites");
      assert.match(code, /placeholder:truncate/, "Must keep placeholder:truncate");
      assert.match(code, /shrink-0/, "Must protect Done button with shrink-0");
    });
  });

  // =========================================================================
  // 2. Fine-Tune Vibe Sheet Layout & Axis Completeness
  // =========================================================================
  describe("Fine-Tune Vibe Sheet Layout & Axis Completeness", () => {
    it("verifies VibeFineTuneSheet has pb-32 clearance and top scroll gradient mask", () => {
      const sheetPath = path.resolve(rootDir, "src/components/moodbite/VibeFineTuneSheet.tsx");
      assert.ok(fs.existsSync(sheetPath), "VibeFineTuneSheet.tsx must exist");
      const code = fs.readFileSync(sheetPath, "utf-8");

      // Check bottom clearance pb-32 to avoid fixed button masking DISH FORMAT
      assert.match(
        code,
        /pb-32/,
        "VibeFineTuneSheet scroll container must enforce pb-32 clearance for fixed button",
      );

      // Check mobile scroll containment
      assert.match(
        code,
        /overscroll-contain/,
        "VibeFineTuneSheet must enforce overscroll-contain for mobile viewport",
      );

      // Check top subtle gradient mask to eliminate header divider collision
      assert.match(
        code,
        /pointer-events-none\s+absolute\s+top-0\s+inset-x-0\s+h-4\s+bg-gradient-to-b/,
        "VibeFineTuneSheet must include top subtle gradient mask to eliminate divider collision",
      );

      // Check all 5 axes are mapped
      assert.match(
        code,
        /SENSORY_AXES\.map/,
        "VibeFineTuneSheet must iterate through SENSORY_AXES",
      );

      // Check apply button with dynamic count
      assert.match(code, /Apply Vibe/, "VibeFineTuneSheet must provide Apply Vibe button");
    });

    it("verifies SENSORY_AXES defines all 5 required dimensions", () => {
      assert.equal(SENSORY_AXES.length, 5);
      const axisIds = SENSORY_AXES.map((a) => a.id);
      assert.deepEqual(axisIds, ["texture", "flavor", "heatLevel", "heaviness", "dishFormat"]);

      const dishFormatAxis = SENSORY_AXES.find((a) => a.id === "dishFormat");
      assert.ok(dishFormatAxis, "DISH FORMAT axis must be present");
      assert.ok(
        dishFormatAxis.options.length >= 5,
        "DISH FORMAT axis must have rich format choices",
      );
      assert.ok(
        dishFormatAxis.options.some((o) => o.value === "One-Bowl Comfort"),
        "DISH FORMAT must include One-Bowl Comfort",
      );
      assert.ok(
        dishFormatAxis.options.some((o) => o.value === "Casual Bites"),
        "DISH FORMAT must include Casual Bites",
      );
    });
  });

  // =========================================================================
  // 3. Strict Single-Vessel & Equipment Enforcement Logic
  // =========================================================================
  describe("Strict Single-Vessel & Equipment Enforcement Logic", () => {
    function createMockTier(overrides: Partial<TierData> = {}): TierData {
      return {
        id: "lazy",
        title: "Lazy Skillet Chicken",
        badge: "1-Vessel",
        description: "Quick single skillet meal",
        timeMinutes: 15,
        timeEstimate: "15 min",
        equipment: ["1 Pan"],
        keyTechnique: "One-pan simmer",
        ingredients: [
          { name: "chicken thigh", amount: "250g", status: "HAVE", substitutes: ["tofu"] },
          { name: "bell pepper", amount: "150g", status: "HAVE", substitutes: ["zucchini"] },
        ],
        steps: [
          {
            stepNumber: 1,
            instruction:
              "Combine chicken and sliced peppers in a heavy pan with oil over medium heat.",
            timerSeconds: 180,
          },
          {
            stepNumber: 2,
            instruction: "Cover with lid and simmer for 8 minutes until tender and glossy. Plate.",
            timerSeconds: 480,
          },
        ],
        nutrition: { calories: 420, proteinG: 32, carbsG: 20, fatG: 14 },
        ...overrides,
      };
    }

    it("passes compliant single-vessel lazy tier with 0 violations", () => {
      const compliantTier = createMockTier();
      const result = validateSingleVesselCompliance(compliantTier, ["Stovetop"], "lazy");

      assert.equal(result.compliant, true);
      assert.equal(result.isSingleVesselEnforced, true);
      assert.equal(result.violations.length, 0);
      assert.deepEqual(result.adaptedTier.equipment, ["1 Pan"]);
    });

    it("detects and adapts multi-vessel hardware violation in lazy tier", () => {
      const multiHardwareTier = createMockTier({
        equipment: ["1 Pot", "1 Skillet"],
        badge: "2-Pan Basic",
      });

      const result = validateSingleVesselCompliance(multiHardwareTier, ["Stovetop"], "lazy");

      assert.equal(result.compliant, false);
      assert.ok(
        result.violations.some((v) => v.includes("Multi-vessel hardware specified")),
        "Must flag multi-vessel hardware violation",
      );
      assert.deepEqual(result.adaptedTier.equipment, ["1 Pan"]);
      assert.equal(result.adaptedTier.badge, "1-Vessel");
    });

    it("detects and adapts auxiliary vessel step instructions in single-vessel mode", () => {
      const auxStepTier = createMockTier({
        steps: [
          {
            stepNumber: 1,
            instruction: "Sear chicken in a heavy skillet until golden.",
            timerSeconds: 240,
          },
          {
            stepNumber: 2,
            instruction: "In a second skillet, sauté the onions and garlic until fragrant.",
            timerSeconds: 180,
          },
          {
            stepNumber: 3,
            instruction: "In a separate pot, boil pasta until al dente.",
            timerSeconds: 480,
          },
        ],
      });

      const result = validateSingleVesselCompliance(auxStepTier, ["Stovetop"], "lazy");

      assert.equal(result.compliant, false);
      assert.ok(
        result.violations.some((v) => v.includes("Step 2 violates single-vessel constraint")),
        "Must detect step 2 auxiliary vessel",
      );
      assert.ok(
        result.violations.some((v) => v.includes("Step 3 violates single-vessel constraint")),
        "Must detect step 3 auxiliary pot",
      );

      // Verify adaptations
      const adaptedStep2 = result.adaptedTier.steps[1]?.instruction;
      assert.ok(
        adaptedStep2?.includes("in the same skillet"),
        `Expected Step 2 adapted to 'in the same skillet', got: ${adaptedStep2}`,
      );

      const adaptedStep3 = result.adaptedTier.steps[2]?.instruction;
      assert.ok(
        adaptedStep3?.includes("simmer pasta directly in the pan sauce"),
        `Expected Step 3 adapted to single-pan pasta, got: ${adaptedStep3}`,
      );
    });

    it("enforces Air Fryer only boundaries and adapts incompatible stovetop/pot steps", () => {
      const stovetopTier = createMockTier({
        equipment: ["1 Pan"],
        steps: [
          {
            stepNumber: 1,
            instruction: "Heat a skillet over medium-high heat with oil.",
            timerSeconds: 120,
          },
          {
            stepNumber: 2,
            instruction: "Sear in a pan for 4 minutes, then boil water in a pot for grains.",
            timerSeconds: 240,
          },
        ],
      });

      const result = validateSingleVesselCompliance(stovetopTier, ["Air Fryer"], "basic");

      assert.equal(result.isSingleVesselEnforced, true);
      assert.equal(result.compliant, false);
      assert.ok(
        result.violations.some((v) => v.includes("Air Fryer only")),
        "Must flag stovetop/skillet action when Air Fryer is sole appliance",
      );

      // Verify adaptation to air fryer semantics
      assert.deepEqual(result.adaptedTier.equipment, ["Air Fryer"]);
      const adaptedStep1 = result.adaptedTier.steps[0]?.instruction;
      assert.ok(
        adaptedStep1?.includes("preheat the air fryer to 200°C (400°F)"),
        `Expected air fryer preheat adaptation, got: ${adaptedStep1}`,
      );

      const adaptedStep2 = result.adaptedTier.steps[1]?.instruction;
      assert.ok(
        adaptedStep2?.includes("air-fry in basket until browned and crisp"),
        `Expected air-fry sear adaptation, got: ${adaptedStep2}`,
      );
      assert.ok(
        adaptedStep2?.includes("use pre-cooked grains or beans"),
        `Expected pre-cooked grain adaptation, got: ${adaptedStep2}`,
      );
    });

    it("enforces Stovetop only boundaries and adapts oven/baking steps", () => {
      const ovenTier = createMockTier({
        equipment: ["Oven Pan"],
        steps: [
          {
            stepNumber: 1,
            instruction: "Preheat oven to 400°F and prepare ingredients.",
            timerSeconds: 120,
          },
          {
            stepNumber: 2,
            instruction: "Bake at 400°F for 20 minutes until golden.",
            timerSeconds: 1200,
          },
        ],
      });

      const result = validateSingleVesselCompliance(ovenTier, ["Stovetop"], "lazy");

      assert.equal(result.compliant, false);
      assert.ok(
        result.violations.some((v) => v.includes("unselected equipment (Oven/Air Fryer)")),
        "Must flag oven baking when Stovetop is sole appliance",
      );

      // Verify adaptation to stovetop covered technique
      const adaptedStep1 = result.adaptedTier.steps[0]?.instruction;
      assert.ok(
        adaptedStep1?.includes("heat a heavy skillet over medium heat"),
        `Expected skillet heat adaptation, got: ${adaptedStep1}`,
      );

      const adaptedStep2 = result.adaptedTier.steps[1]?.instruction;
      assert.ok(
        adaptedStep2?.includes("cover skillet tightly with a lid and cook on low heat"),
        `Expected covered skillet cooking, got: ${adaptedStep2}`,
      );
    });

    it("enforces single-vessel boundaries when energyLevel is 'Barely functioning • 1 Pan'", () => {
      const basicTier = createMockTier({
        id: "basic",
        equipment: ["1 Pot", "1 Skillet"],
        badge: "2-Pan Basic",
        steps: [
          {
            stepNumber: 1,
            instruction: "In another pan, sauté the aromatics.",
            timerSeconds: 180,
          },
        ],
      });

      const result = validateSingleVesselCompliance(
        basicTier,
        ["Stovetop"],
        "Barely functioning • 1 Pan",
      );

      assert.equal(result.isSingleVesselEnforced, true);
      assert.equal(result.compliant, false);
      assert.deepEqual(result.adaptedTier.equipment, ["1 Pan"]);
      assert.ok(result.adaptedTier.steps[0]?.instruction.includes("in the same pan"));
    });

    it("integrates seamlessly into reconcileDishWithPantry", () => {
      const dish: DishConcept = {
        id: "test-dish",
        title: "Pan Glazed Chicken",
        subtitle: "Savory weeknight dinner",
        archetype: "pan-sear",
        vibeTags: ["Savory", "Quick"],
        servings: 2,
        missingAccents: [],
        tiers: {
          lazy: createMockTier({
            id: "lazy",
            equipment: ["1 Pot", "1 Skillet"],
            steps: [
              {
                stepNumber: 1,
                instruction: "In a second skillet, sear the onions.",
                timerSeconds: 180,
              },
            ],
          }),
          basic: createMockTier({
            id: "basic",
            title: "Basic Pan Glazed Chicken",
            equipment: ["1 Pan"],
          }),
          chef: createMockTier({
            id: "chef",
            title: "Elevated Pan Glazed Chicken",
            equipment: ["1 Pan"],
          }),
        },
      };

      const pantry: PantryItem[] = [
        { name: "chicken thigh", amount: "300g" },
        { name: "onion", amount: "1 whole" },
      ];

      const reconciled = reconcileDishWithPantry(dish, pantry, "staples", ["Stovetop"]);

      // Verify that lazy tier was sanitized deterministically
      const reconciledLazy = reconciled.tiers?.lazy;
      assert.ok(reconciledLazy);
      assert.deepEqual(reconciledLazy?.equipment, ["1 Pan"]);
      assert.ok(
        reconciledLazy?.steps?.[0]?.instruction.includes("in the same skillet"),
        "Reconciliation must convert auxiliary vessel to single skillet",
      );
    });

    it("adapts unselected equipment hardware in Stovetop only and Air Fryer only modes", () => {
      // Stovetop only with Oven Pan
      const ovenHardwareTier = createMockTier({
        equipment: ["Oven Pan"],
      });
      const stovetopResult = validateSingleVesselCompliance(
        ovenHardwareTier,
        ["Stovetop"],
        "basic",
      );
      assert.equal(stovetopResult.compliant, false);
      assert.deepEqual(stovetopResult.adaptedTier.equipment, ["1 Pan"]);
      assert.ok(
        stovetopResult.violations.some((v) =>
          v.includes("requires unselected equipment when user has Stovetop only"),
        ),
        "Must flag unselected Oven Pan when user has Stovetop only",
      );

      // Air Fryer only with 1 Skillet
      const skilletHardwareTier = createMockTier({
        equipment: ["1 Skillet"],
      });
      const airFryerResult = validateSingleVesselCompliance(
        skilletHardwareTier,
        ["Air Fryer"],
        "basic",
      );
      assert.equal(airFryerResult.compliant, false);
      assert.deepEqual(airFryerResult.adaptedTier.equipment, ["Air Fryer"]);
      assert.ok(
        airFryerResult.violations.some((v) => v.includes("does not include Air Fryer")),
        "Must flag missing Air Fryer equipment",
      );
    });

    it("detects and adapts stovetop egg frying, boiling, and skillet actions in Air Fryer only mode", () => {
      const stovetopEggsAndNoodlesTier = createMockTier({
        equipment: ["1 Pan"],
        steps: [
          {
            stepNumber: 1,
            instruction: "Fry eggs in a skillet until whites are set.",
            timerSeconds: 180,
          },
          {
            stepNumber: 2,
            instruction: "Boil noodles in a pot until tender.",
            timerSeconds: 300,
          },
          {
            stepNumber: 3,
            instruction: "In a skillet, sauté aromatics.",
            timerSeconds: 120,
          },
        ],
      });

      const result = validateSingleVesselCompliance(
        stovetopEggsAndNoodlesTier,
        ["Air Fryer"],
        "basic",
      );

      assert.equal(result.compliant, false);
      assert.ok(
        result.violations.length >= 3,
        "Must flag stovetop instructions and unselected equipment",
      );
      assert.ok(result.violations.some((v) => v.includes("Step 1")));
      assert.ok(result.violations.some((v) => v.includes("Step 2")));
      assert.ok(result.violations.some((v) => v.includes("Step 3")));

      const step1 = result.adaptedTier.steps[0]?.instruction;
      assert.ok(
        step1?.includes("crack eggs into a small air-fryer safe dish and air-fry at 180°C"),
        `Expected egg frying adapted to air fryer dish, got: ${step1}`,
      );

      const step2 = result.adaptedTier.steps[1]?.instruction;
      assert.ok(
        step2?.includes("use pre-cooked pasta"),
        `Expected noodle boiling adapted to pre-cooked pasta, got: ${step2}`,
      );

      const step3 = result.adaptedTier.steps[2]?.instruction;
      assert.ok(
        step3?.includes("in the air fryer basket"),
        `Expected skillet sauté adapted to air fryer basket, got: ${step3}`,
      );
    });

    it("detects and adapts subtle auxiliary vessel phrases in single-vessel mode", () => {
      const subtleAuxTier = createMockTier({
        steps: [
          {
            stepNumber: 1,
            instruction: "Meanwhile, cook the rice in a pot until fluffy.",
            timerSeconds: 600,
          },
          {
            stepNumber: 2,
            instruction: "In an extra pan, sauté the mushrooms.",
            timerSeconds: 240,
          },
          {
            stepNumber: 3,
            instruction: "In a separate saucepan, melt butter and simmer glaze.",
            timerSeconds: 180,
          },
        ],
      });

      const result = validateSingleVesselCompliance(subtleAuxTier, ["Stovetop"], "lazy");

      assert.equal(result.compliant, false);
      assert.equal(result.violations.length, 3, "Must detect all subtle auxiliary vessel steps");

      const step1 = result.adaptedTier.steps[0]?.instruction;
      assert.ok(
        step1?.includes("push cooked ingredients to the side of the pan; in the cleared space"),
        `Expected step 1 cleared space adaptation, got: ${step1}`,
      );

      const step2 = result.adaptedTier.steps[1]?.instruction;
      assert.ok(
        step2?.includes("in the same pan"),
        `Expected extra pan adapted to same pan, got: ${step2}`,
      );

      const step3 = result.adaptedTier.steps[2]?.instruction;
      assert.ok(
        step3?.includes("in the same pan"),
        `Expected separate saucepan adapted to same pan, got: ${step3}`,
      );
    });

    it("detects and adapts oven baking and roasting in Stovetop only mode", () => {
      const ovenActionTier = createMockTier({
        steps: [
          {
            stepNumber: 1,
            instruction: "Transfer to a baking sheet and bake for 25 minutes until golden brown.",
            timerSeconds: 1500,
          },
          {
            stepNumber: 2,
            instruction: "Roast at 400°F for 15 minutes.",
            timerSeconds: 900,
          },
        ],
      });

      const result = validateSingleVesselCompliance(ovenActionTier, ["Stovetop"], "lazy");

      assert.equal(result.compliant, false);
      assert.equal(result.violations.length, 2);

      const step1 = result.adaptedTier.steps[0]?.instruction;
      assert.ok(
        step1?.includes("keep in the skillet") &&
          step1?.includes("cover skillet tightly with a lid and cook on low heat for 25 minutes"),
        `Expected baking sheet & bake adapted to covered skillet, got: ${step1}`,
      );

      const step2 = result.adaptedTier.steps[1]?.instruction;
      assert.ok(
        step2?.includes("sear in skillet over medium heat"),
        `Expected roast at temp adapted to skillet sear, got: ${step2}`,
      );
    });

    it("reconcileDishWithPantry propagates energyLevel='lazy' and sanitizes basic and chef tiers", () => {
      const multiTierDish: DishConcept = {
        id: "multi-tier-dish",
        title: "Garlic Butter Steak",
        subtitle: "Rich dinner",
        archetype: "pan-sear",
        vibeTags: ["Hearty"],
        servings: 2,
        missingAccents: [],
        tiers: {
          lazy: createMockTier({
            id: "lazy",
            equipment: ["1 Pan"],
          }),
          basic: createMockTier({
            id: "basic",
            equipment: ["1 Pot", "1 Skillet"],
            steps: [
              {
                stepNumber: 1,
                instruction: "In another pan, sauté the garlic.",
                timerSeconds: 120,
              },
            ],
          }),
          chef: createMockTier({
            id: "chef",
            equipment: ["2 Skillets", "Prep Bowl"],
            steps: [
              {
                stepNumber: 1,
                instruction: "In a second skillet, sear the mushrooms.",
                timerSeconds: 180,
              },
            ],
          }),
        },
      };

      const pantry: PantryItem[] = [
        { name: "steak", amount: "300g" },
        { name: "garlic", amount: "3 cloves" },
      ];

      // Reconcile with energyLevel = "lazy" (even though basic/chef tiers exist)
      const reconciled = reconcileDishWithPantry(
        multiTierDish,
        pantry,
        "staples",
        ["Stovetop"],
        [],
        [],
        "lazy",
      );

      // Verify basic tier was sanitized to 1 Pan
      const reconciledBasic = reconciled.tiers?.basic;
      assert.ok(reconciledBasic);
      assert.deepEqual(reconciledBasic?.equipment, ["1 Pan"]);
      assert.ok(
        reconciledBasic?.steps?.[0]?.instruction.includes("in the same pan"),
        "Basic tier must be adapted to single vessel when energyLevel is lazy",
      );

      // Verify chef tier was sanitized to 1 Pan
      const reconciledChef = reconciled.tiers?.chef;
      assert.ok(reconciledChef);
      assert.deepEqual(reconciledChef?.equipment, ["1 Pan"]);
      assert.ok(
        reconciledChef?.steps?.[0]?.instruction.includes("in the same skillet"),
        "Chef tier must be adapted to single skillet when energyLevel is lazy",
      );
    });
  });
});
