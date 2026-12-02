import { test, describe } from "node:test";
import assert from "node:assert";
import {
  calculateTierNutrition,
  matchFoodProfile,
  parseEstimatedGrams,
  isValidNutrition,
} from "../src/lib/moodbite/nutritionCalculator";
import {
  getCulinaryScalingFactor,
  scaleCookTime,
  scaleCookTimeMinutes,
  scaleStepInstruction,
  scaleTier,
  isImmersionBoilingStep,
  classifyIngredientScaling,
} from "../src/lib/moodbite/culinaryScaling";
import { reconcileDishWithPantry } from "../src/services/recipeService";
import { type DishConcept, type TierData } from "../src/lib/moodbite/types";

describe("Culinary Physics & Nutritional Engine Improvements", () => {
  describe("1. Nutritional Calculator Word-Boundary Matching", () => {
    test("eggplant must not match egg profile", () => {
      const profile = matchFoodProfile("eggplant");
      assert.ok(profile, "eggplant should match its own profile");
      assert.strictEqual(
        profile.aliases.includes("eggplant"),
        true,
        "Profile should be eggplant, not egg",
      );
      assert.strictEqual(
        profile.aliases.includes("egg") && !profile.aliases.includes("eggplant"),
        false,
      );
      assert.strictEqual(
        profile.calPer100g,
        25,
        "Eggplant is ~25 cal/100g, not 143 cal/100g (egg)",
      );
    });

    test("butternut squash must not match butter profile", () => {
      const profile = matchFoodProfile("butternut squash");
      assert.ok(profile, "butternut squash should match squash profile");
      assert.strictEqual(
        profile.aliases.includes("butternut squash"),
        true,
        "Profile should be squash, not butter",
      );
      assert.strictEqual(
        profile.aliases.includes("butter") && !profile.aliases.includes("butternut squash"),
        false,
      );
      assert.strictEqual(
        profile.calPer100g,
        45,
        "Squash is ~45 cal/100g, not 717 cal/100g (butter)",
      );
    });

    test("tea must not match steak profile", () => {
      const profile = matchFoodProfile("tea");
      assert.ok(profile, "tea should match tea profile");
      assert.strictEqual(profile.aliases.includes("tea"), true, "Profile should be tea, not steak");
      assert.strictEqual(profile.aliases.includes("steak"), false);
      assert.strictEqual(profile.calPer100g, 1, "Tea is 1 cal/100g, not 250 cal/100g (steak)");
    });

    test("legitimate items match their respective profiles accurately", () => {
      const steakProfile = matchFoodProfile("1 lb ribeye steak");
      assert.ok(steakProfile);
      assert.strictEqual(steakProfile.aliases.includes("steak"), true);

      const eggProfile = matchFoodProfile("2 large eggs");
      assert.ok(eggProfile);
      assert.strictEqual(eggProfile.aliases.includes("egg"), true);

      const chickenProfile = matchFoodProfile("boneless skinless chicken breast");
      assert.ok(chickenProfile);
      assert.strictEqual(chickenProfile.aliases.includes("chicken breast"), true);
    });
  });

  describe("2. Imperial & Grocery Unit Conversions", () => {
    test("parses 1 lb beef as 453.6g", () => {
      const grams = parseEstimatedGrams("1 lb");
      assert.strictEqual(Math.round(grams * 10) / 10, 453.6);
    });

    test("parses 1.5 lbs ground beef as 680.4g", () => {
      const grams = parseEstimatedGrams("1.5 lbs");
      assert.strictEqual(Math.round(grams * 10) / 10, 680.4);
    });

    test("parses mixed fraction '1 1/2 lbs' as 680.4g", () => {
      const grams = parseEstimatedGrams("1 1/2 lbs");
      assert.strictEqual(Math.round(grams * 10) / 10, 680.4);
    });

    test("parses 8 oz chicken as 226.8g", () => {
      const grams = parseEstimatedGrams("8 oz");
      assert.strictEqual(Math.round(grams * 10) / 10, 226.8);
    });

    test("parses 1 kg potatoes as 1000g", () => {
      const grams = parseEstimatedGrams("1 kg");
      assert.strictEqual(grams, 1000);
    });

    test("parses 1 can chickpeas as 400g", () => {
      const grams = parseEstimatedGrams("1 can");
      assert.strictEqual(grams, 400);
    });

    test("parses cups according to ingredient profile", () => {
      const riceProfile = matchFoodProfile("rice");
      const grams = parseEstimatedGrams("1 cup", riceProfile || undefined);
      assert.strictEqual(grams, 180, "1 cup of rice should be 180g");
    });
  });

  describe("3. Elimination of Phantom Macro Floors", () => {
    test("low-carb / keto dish calculates 0g carbs without forcing 15g minimum", () => {
      const ketoIngredients = [
        { name: "Ribeye Steak", amount: "200g", status: "HAVE" as const, substitutes: [] },
        { name: "Butter", amount: "14g", status: "HAVE" as const, substitutes: [] },
      ];

      const nutrition = calculateTierNutrition(ketoIngredients, 1, "basic");
      assert.ok(nutrition.calories > 400, "Calories should reflect meat and butter");
      assert.ok(nutrition.proteinG > 40, "Protein should reflect beef");
      assert.ok(nutrition.fatG > 30, "Fat should reflect beef and butter");
      assert.strictEqual(nutrition.carbsG, 0, "Keto dish must have 0g carbs, NOT phantom 15g");
    });

    test("low-fat dish calculates true fat without forcing 5g minimum", () => {
      const lowFatIngredients = [
        { name: "Tilapia", amount: "100g", status: "HAVE" as const, substitutes: [] },
      ];

      const nutrition = calculateTierNutrition(lowFatIngredients, 1, "basic");
      assert.ok(nutrition.fatG <= 5, "Fat should reflect fish (4.5g rounds to 5g)");
    });

    test("zero ingredients fallback returns sensible minimal baseline", () => {
      const nutrition = calculateTierNutrition([], 2, "basic");
      assert.strictEqual(nutrition.calories, 220);
      assert.strictEqual(nutrition.proteinG, 6);
      assert.strictEqual(nutrition.carbsG, 15);
      assert.strictEqual(nutrition.fatG, 5);
    });
  });

  describe("4. Scaling Factor Monotonicity & Continuity", () => {
    test("spices scale strictly monotonically across factor 1.99, 2.0, 2.01 with no drops", () => {
      const f1_99 = getCulinaryScalingFactor(1.99, "spice");
      const f2_00 = getCulinaryScalingFactor(2.0, "spice");
      const f2_01 = getCulinaryScalingFactor(2.01, "spice");

      assert.ok(f1_99 < f2_00, `f(1.99) [${f1_99}] must be strictly less than f(2.0) [${f2_00}]`);
      assert.ok(f2_00 < f2_01, `f(2.0) [${f2_00}] must be strictly less than f(2.01) [${f2_01}]`);

      // Verify continuity: jump between 2.0 and 2.01 should be minuscule (< 0.02), not -11% drop
      const delta = f2_01 - f2_00;
      assert.ok(delta > 0 && delta < 0.02, `Delta ${delta} should be smooth and positive`);
    });

    test("salt scales strictly monotonically across factor 1.99, 2.0, 2.01 with no drops", () => {
      const f1_99 = getCulinaryScalingFactor(1.99, "salt");
      const f2_00 = getCulinaryScalingFactor(2.0, "salt");
      const f2_01 = getCulinaryScalingFactor(2.01, "salt");

      assert.ok(f1_99 < f2_00, `f(1.99) [${f1_99}] must be strictly less than f(2.0) [${f2_00}]`);
      assert.ok(f2_00 < f2_01, `f(2.0) [${f2_00}] must be strictly less than f(2.01) [${f2_01}]`);

      const delta = f2_01 - f2_00;
      assert.ok(delta > 0 && delta < 0.02, `Delta ${delta} should be smooth and positive`);
    });

    test("leavening scales strictly monotonically across factor 1.99, 2.0, 2.01 with no drops", () => {
      const f1_99 = getCulinaryScalingFactor(1.99, "leavening");
      const f2_00 = getCulinaryScalingFactor(2.0, "leavening");
      const f2_01 = getCulinaryScalingFactor(2.01, "leavening");

      assert.ok(f1_99 < f2_00);
      assert.ok(f2_00 < f2_01);
    });
  });

  describe("5. Boiling Immersion Cook Time Invariance", () => {
    test("isImmersionBoilingStep correctly identifies boiling and blanching", () => {
      assert.strictEqual(
        isImmersionBoilingStep("Boil **200g pasta** in pot until al dente."),
        true,
      );
      assert.strictEqual(isImmersionBoilingStep("Boil 2 eggs for 7 minutes."), true);
      assert.strictEqual(
        isImmersionBoilingStep("Blanch spinach in boiling salted water for 60 seconds."),
        true,
      );
      assert.strictEqual(
        isImmersionBoilingStep("Sear chicken breasts in heavy skillet for 5 minutes."),
        false,
      );
    });

    test("scaleCookTime and scaleCookTimeMinutes keep boiling cook times invariant", () => {
      const baseSeconds = 480; // 8 minutes
      const scaledPanSear = scaleCookTime(baseSeconds, 2, false);
      const scaledBoil = scaleCookTime(baseSeconds, 2, true);

      assert.ok(scaledPanSear > baseSeconds, "Pan sear cook time increases sub-linearly");
      assert.strictEqual(
        scaledBoil,
        baseSeconds,
        "Boiling cook time remains exactly invariant (480s)",
      );

      const baseMins = 8;
      assert.strictEqual(
        scaleCookTimeMinutes(baseMins, 2, true),
        baseMins,
        "Boiling cook minutes invariant",
      );
    });

    test("scaleStepInstruction preserves boiling cook times in instruction text", () => {
      const instruction = "Boil **200g pasta** in pot for **8 minutes** until al dente.";
      const scaled = scaleStepInstruction(
        instruction,
        2,
        [{ name: "pasta", amount: "200g", status: "HAVE", substitutes: [] }],
        true,
      );

      assert.ok(/\*\*400\s*g\s+pasta\*\*/i.test(scaled), "Pasta amount should double to 400 g");
      assert.ok(scaled.includes("**8 minutes**"), "Boiling time should remain 8 minutes invariant");
    });

    test("scaleTier keeps boiling timerSeconds invariant while scaling ingredients", () => {
      const tier: TierData = {
        id: "basic",
        title: "Classic Pasta",
        badge: "2-Pan Basic",
        description: "Al dente pasta with pan sauce",
        timeMinutes: 15,
        timeEstimate: "15 min",
        equipment: ["1 Pot", "1 Skillet"],
        keyTechnique: "Boil pasta and emulsify sauce",
        ingredients: [
          { name: "Pasta", amount: "200g", status: "HAVE", substitutes: [] },
          { name: "Olive Oil", amount: "2 tbsp", status: "HAVE", substitutes: [] },
        ],
        steps: [
          {
            stepNumber: 1,
            instruction: "Boil **200g pasta** in salted water for **8 minutes** until al dente.",
            timerSeconds: 480,
          },
          {
            stepNumber: 2,
            instruction: "Sear garlic in **2 tbsp olive oil** in skillet.",
            timerSeconds: 120,
          },
        ],
      };

      const scaled = scaleTier(tier, 4, 2); // 2x factor
      assert.strictEqual(
        scaled.steps[0]?.timerSeconds,
        480,
        "Boiling step timer remains invariant (480s)",
      );
      assert.ok(
        (scaled.steps[1]?.timerSeconds || 0) > 120,
        "Pan sear garlic step timer scales with batch",
      );
      assert.ok(/\*\*400\s*g\s+pasta\*\*/i.test(scaled.steps[0]?.instruction || ""));
      assert.ok(scaled.steps[0]?.instruction.includes("**8 minutes**"));
    });
  });

  describe("6. LLM Macro Estimation Integration & Dynamic Tier Scaling", () => {
    test("reconcileDishWithPantry retains valid LLM nutrition object", () => {
      const dish: DishConcept = {
        id: "test-dish-1",
        title: "Garlic Butter Chicken",
        subtitle: "Savory chicken",
        archetype: "pan-sear",
        vibeTags: ["Quick"],
        servings: 2,
        missingAccents: [],
        tiers: {
          basic: {
            id: "basic",
            title: "Garlic Butter Chicken",
            badge: "2-Pan Basic",
            description: "Delicious chicken",
            timeMinutes: 20,
            timeEstimate: "20 min",
            equipment: ["1 Skillet"],
            keyTechnique: "Sear",
            ingredients: [
              { name: "Chicken Breast", amount: "300g", status: "HAVE", substitutes: [] },
            ],
            steps: [{ stepNumber: 1, instruction: "Sear chicken.", timerSeconds: 300 }],
            nutrition: {
              calories: 495,
              proteinG: 46,
              carbsG: 2,
              fatG: 12,
            },
          },
        } as any,
      };

      const reconciled = reconcileDishWithPantry(dish, [{ name: "Chicken Breast" }], "strict", [
        "Skillet",
      ]);
      assert.ok(reconciled.tiers?.basic?.nutrition);
      assert.strictEqual(reconciled.tiers.basic.nutrition.calories, 495);
      assert.strictEqual(reconciled.tiers.basic.nutrition.proteinG, 46);
      assert.strictEqual(reconciled.tiers.basic.nutrition.carbsG, 2);
      assert.strictEqual(reconciled.tiers.basic.nutrition.fatG, 12);
    });

    test("reconcileDishWithPantry falls back to calculateTierNutrition when nutrition is missing or invalid", () => {
      const dish: DishConcept = {
        id: "test-dish-2",
        title: "Garlic Butter Chicken",
        subtitle: "Savory chicken",
        archetype: "pan-sear",
        vibeTags: ["Quick"],
        servings: 2,
        missingAccents: [],
        tiers: {
          basic: {
            id: "basic",
            title: "Garlic Butter Chicken",
            badge: "2-Pan Basic",
            description: "Delicious chicken",
            timeMinutes: 20,
            timeEstimate: "20 min",
            equipment: ["1 Skillet"],
            keyTechnique: "Sear",
            ingredients: [
              { name: "Chicken Breast", amount: "300g", status: "HAVE", substitutes: [] },
            ],
            steps: [{ stepNumber: 1, instruction: "Sear chicken.", timerSeconds: 300 }],
            // Missing nutrition object
          },
        } as any,
      };

      const reconciled = reconcileDishWithPantry(dish, [{ name: "Chicken Breast" }], "strict", [
        "Skillet",
      ]);
      assert.ok(reconciled.tiers?.basic?.nutrition);
      assert.ok(reconciled.tiers.basic.nutrition.calories > 0);
      assert.ok(reconciled.tiers.basic.nutrition.proteinG > 0);
    });

    test("scaleTier recalculates tier nutrition when servings scale", () => {
      const tier: TierData = {
        id: "basic",
        title: "Garlic Chicken",
        badge: "2-Pan Basic",
        description: "Delicious chicken",
        timeMinutes: 20,
        timeEstimate: "20 min",
        equipment: ["1 Skillet"],
        keyTechnique: "Sear",
        ingredients: [
          { name: "Chicken Breast", amount: "200g", status: "HAVE", substitutes: [] },
          { name: "Rice", amount: "100g", status: "HAVE", substitutes: [] },
        ],
        steps: [{ stepNumber: 1, instruction: "Cook meal.", timerSeconds: 300 }],
        nutrition: {
          calories: 230,
          proteinG: 32,
          carbsG: 14,
          fatG: 4,
        },
      };

      const scaled = scaleTier(tier, 4, 2);
      assert.ok(scaled.nutrition, "Scaled tier must have nutrition facts");
      assert.strictEqual(
        typeof scaled.nutrition.calories,
        "number",
        "Recalculated calories must be numeric",
      );
      assert.ok(scaled.nutrition.calories > 0);
    });
  });
});
