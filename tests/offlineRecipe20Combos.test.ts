import { test, describe } from "node:test";
import assert from "node:assert";
import {
  generateVectorDagDish,
  getHydrationFallbackForDish,
  isRawAbsorptionGrain,
  isRawBoilPasta,
} from "../src/lib/moodbite/engine";
import { auditAndReconcileDish } from "../src/lib/moodbite/pantryPreflightEngine";
import { auditIngredientsForAllergens } from "../src/lib/moodbite/allergenSafety";
import { validateSingleVesselCompliance } from "../src/services/singleVesselValidator";
import type { PantryItem, StrictnessLevel, TierId } from "../src/lib/moodbite/types";

interface PantryScenario {
  id: number;
  name: string;
  pantry: PantryItem[];
  equipment: string[];
  cuisine: string;
  strictness: StrictnessLevel;
  vibeText?: string;
  allergens?: string[];
  customBlocks?: string[];
  servings?: number;
  /** True when allergen adaptation intentionally replaces owned allergic items with unowned safe substitutes */
  expectAllergenSubstitutionPreflight?: boolean;
  /** Ingredient names that must appear in the Lazy tier step prose */
  mustMentionInLazy?: string[];
}

function shufflePantry(items: PantryItem[]): PantryItem[] {
  const copy = items.map((item) => ({ ...item }));
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

const TWENTY_PANTRY_SCENARIOS: PantryScenario[] = [
  {
    id: 1,
    name: "Classic Chicken & Rice 1-Pan",
    pantry: [
      { name: "Chicken Breast", amount: "300g" },
      { name: "Broccoli", amount: "180g" },
      { name: "Garlic", amount: "2 cloves" },
      { name: "Rice", amount: "200g" },
      { name: "Lemon", amount: "1 tbsp" },
    ],
    equipment: ["1 Pan"],
    cuisine: "Any / Auto",
    strictness: "staples",
    mustMentionInLazy: ["Chicken Breast", "Broccoli", "Garlic", "Rice", "Lemon"],
  },
  {
    id: 2,
    name: "Egg-Only Minimalist",
    pantry: [{ name: "Pasture-Raised Eggs", amount: "4" }],
    equipment: ["1 Pan"],
    cuisine: "Homestyle",
    strictness: "strict",
    mustMentionInLazy: ["Pasture-Raised Eggs"],
  },
  {
    id: 3,
    name: "Mediterranean Spinach & Feta Frittata",
    pantry: [
      { name: "Eggs", amount: "4" },
      { name: "Spinach", amount: "100g" },
      { name: "Feta", amount: "60g" },
      { name: "Cherry Tomatoes", amount: "150g" },
      { name: "Olive Oil", amount: "1 tbsp" },
    ],
    equipment: ["1 Pan"],
    cuisine: "Mediterranean",
    strictness: "strict",
    mustMentionInLazy: ["Eggs", "Spinach", "Feta", "Cherry Tomatoes"],
  },
  {
    id: 4,
    name: "Italian Ground Beef Bolognese Pasta",
    pantry: [
      { name: "Ground Beef", amount: "350g" },
      { name: "Spaghetti", amount: "200g" },
      { name: "Passata", amount: "250ml" },
      { name: "Onion", amount: "1 medium" },
      { name: "Garlic", amount: "3 cloves" },
      { name: "Parmesan", amount: "40g" },
    ],
    equipment: ["1 Pan", "1 Pot"],
    cuisine: "Italian",
    strictness: "staples",
    mustMentionInLazy: ["Ground Beef", "Spaghetti", "Passata", "Onion", "Garlic", "Parmesan"],
  },
  {
    id: 5,
    name: "French Pan-Seared Salmon & Asparagus",
    pantry: [
      { name: "Salmon Fillet", amount: "300g" },
      { name: "Asparagus", amount: "180g" },
      { name: "Butter", amount: "2 tbsp" },
      { name: "Lemon", amount: "1 tbsp" },
      { name: "Garlic", amount: "2 cloves" },
    ],
    equipment: ["1 Pan"],
    cuisine: "French",
    strictness: "staples",
    mustMentionInLazy: ["Salmon Fillet", "Asparagus", "Butter", "Lemon", "Garlic"],
  },
  {
    id: 6,
    name: "Asian Tofu & Rice Noodle Stir-Fry",
    pantry: [
      { name: "Firm Tofu", amount: "300g" },
      { name: "Broccoli", amount: "180g" },
      { name: "Ginger", amount: "1 tbsp" },
      { name: "Garlic", amount: "2 cloves" },
      { name: "Soy Sauce", amount: "2 tbsp" },
      { name: "Sesame Oil", amount: "1 tsp" },
      { name: "Rice Noodles", amount: "200g" },
    ],
    equipment: ["1 Pan"],
    cuisine: "Asian",
    strictness: "staples",
    vibeText: "quick stir-fry",
    mustMentionInLazy: ["Firm Tofu", "Broccoli", "Ginger", "Garlic", "Soy Sauce", "Rice Noodles"],
  },
  {
    id: 7,
    name: "Leftover Fried Rice",
    pantry: [
      { name: "Cooked Rice", amount: "300g" },
      { name: "Eggs", amount: "3" },
      { name: "Green Peas", amount: "100g" },
      { name: "Scallions", amount: "3 stalks" },
      { name: "Soy Sauce", amount: "2 tbsp" },
      { name: "Garlic", amount: "2 cloves" },
    ],
    equipment: ["1 Pan"],
    cuisine: "Asian",
    strictness: "staples",
    vibeText: "quick",
    mustMentionInLazy: ["Cooked Rice", "Eggs", "Green Peas", "Scallions", "Soy Sauce"],
  },
  {
    id: 8,
    name: "Mediterranean Couscous & Chickpea Skillet",
    pantry: [
      { name: "Chickpeas", amount: "240g" },
      { name: "Couscous", amount: "180g" },
      { name: "Spinach", amount: "100g" },
      { name: "Lemon", amount: "1 tbsp" },
      { name: "Olive Oil", amount: "1 tbsp" },
      { name: "Garlic", amount: "2 cloves" },
    ],
    equipment: ["1 Pan"],
    cuisine: "Mediterranean",
    strictness: "strict",
    mustMentionInLazy: ["Chickpeas", "Couscous", "Spinach", "Lemon", "Garlic"],
  },
  {
    id: 9,
    name: "Crispy Bacon & Potato Skillet Hash",
    pantry: [
      { name: "Bacon", amount: "150g" },
      { name: "Potatoes", amount: "350g" },
      { name: "Onion", amount: "1 medium" },
      { name: "Garlic", amount: "2 cloves" },
      { name: "Eggs", amount: "3" },
    ],
    equipment: ["1 Pan"],
    cuisine: "American",
    strictness: "staples",
    vibeText: "crispy hash",
    mustMentionInLazy: ["Bacon", "Potatoes", "Onion", "Garlic", "Eggs"],
  },
  {
    id: 10,
    name: "Garlic Butter Shrimp Linguine",
    pantry: [
      { name: "Shrimp", amount: "280g" },
      { name: "Linguine", amount: "200g" },
      { name: "Butter", amount: "2 tbsp" },
      { name: "Garlic", amount: "3 cloves" },
      { name: "Lemon", amount: "1 tbsp" },
      { name: "Parsley", amount: "2 tbsp" },
    ],
    equipment: ["1 Pan", "1 Pot"],
    cuisine: "Italian",
    strictness: "staples",
    mustMentionInLazy: ["Shrimp", "Linguine", "Butter", "Garlic", "Lemon", "Parsley"],
  },
  {
    id: 11,
    name: "French Steak, Mushrooms & Potatoes",
    pantry: [
      { name: "Beef Sirloin", amount: "350g" },
      { name: "Mushrooms", amount: "200g" },
      { name: "Potatoes", amount: "250g" },
      { name: "Butter", amount: "2 tbsp" },
      { name: "Thyme", amount: "1 tbsp" },
      { name: "Garlic", amount: "2 cloves" },
    ],
    equipment: ["1 Pan"],
    cuisine: "French",
    strictness: "staples",
    mustMentionInLazy: ["Beef Sirloin", "Mushrooms", "Potatoes", "Butter", "Thyme", "Garlic"],
  },
  {
    id: 12,
    name: "Asian Chicken Udon Broth Bowl",
    pantry: [
      { name: "Chicken Breast", amount: "250g" },
      { name: "Chicken Broth", amount: "450ml" },
      { name: "Udon Noodles", amount: "200g" },
      { name: "Ginger", amount: "1 tbsp" },
      { name: "Bok Choy", amount: "150g" },
      { name: "Scallions", amount: "2 stalks" },
    ],
    equipment: ["1 Pot"],
    cuisine: "Asian",
    strictness: "staples",
    vibeText: "cozy soup broth",
    mustMentionInLazy: ["Chicken Breast", "Chicken Broth", "Udon Noodles", "Ginger", "Bok Choy"],
  },
  {
    id: 13,
    name: "Indian Coconut Lentil Curry",
    pantry: [
      { name: "Lentils", amount: "200g" },
      { name: "Coconut Milk", amount: "250ml" },
      { name: "Diced Tomatoes", amount: "200g" },
      { name: "Onion", amount: "1 medium" },
      { name: "Garlic", amount: "3 cloves" },
      { name: "Spinach", amount: "100g" },
    ],
    equipment: ["1 Pot"],
    cuisine: "Indian / South Asian",
    strictness: "staples",
    vibeText: "cozy curry",
    mustMentionInLazy: ["Lentils", "Coconut Milk", "Diced Tomatoes", "Onion", "Garlic", "Spinach"],
  },
  {
    id: 14,
    name: "Pork Chops with Mustard Glaze & Sweet Potato",
    pantry: [
      { name: "Pork Chops", amount: "350g" },
      { name: "Sweet Potato", amount: "250g" },
      { name: "Cabbage", amount: "180g" },
      { name: "Dijon Mustard", amount: "1 tbsp" },
      { name: "Rosemary", amount: "1 tsp" },
    ],
    equipment: ["1 Pan"],
    cuisine: "French",
    strictness: "staples",
    mustMentionInLazy: ["Pork Chops", "Sweet Potato", "Cabbage", "Dijon Mustard", "Rosemary"],
  },
  {
    id: 15,
    name: "Mexican Quinoa & Black Bean Bowl",
    pantry: [
      { name: "Quinoa", amount: "180g" },
      { name: "Black Beans", amount: "240g" },
      { name: "Sweet Corn", amount: "150g" },
      { name: "Bell Pepper", amount: "150g" },
      { name: "Lime", amount: "1 tbsp" },
      { name: "Cilantro", amount: "2 tbsp" },
    ],
    equipment: ["1 Pan"],
    cuisine: "Mexican / Southwestern",
    strictness: "strict",
    mustMentionInLazy: ["Quinoa", "Black Beans", "Sweet Corn", "Bell Pepper", "Lime", "Cilantro"],
  },
  {
    id: 16,
    name: "Air Fryer Only: Chicken Thighs, Cauliflower & Rice",
    pantry: [
      { name: "Chicken Thighs", amount: "350g" },
      { name: "Cauliflower", amount: "200g" },
      { name: "Garlic", amount: "2 cloves" },
      { name: "Rice", amount: "200g" },
    ],
    equipment: ["Air Fryer"],
    cuisine: "Any / Auto",
    strictness: "staples",
    mustMentionInLazy: ["Chicken Thighs", "Cauliflower", "Garlic", "Rice"],
  },
  {
    id: 17,
    name: "Sheet Pan Only: Salmon, Sweet Potato & Broccoli",
    pantry: [
      { name: "Salmon Fillet", amount: "300g" },
      { name: "Sweet Potato", amount: "250g" },
      { name: "Broccoli", amount: "180g" },
      { name: "Olive Oil", amount: "1 tbsp" },
      { name: "Lemon", amount: "1 tbsp" },
    ],
    equipment: ["Sheet Pan"],
    cuisine: "Mediterranean",
    strictness: "strict",
    mustMentionInLazy: ["Salmon Fillet", "Sweet Potato", "Broccoli", "Lemon"],
  },
  {
    id: 18,
    name: "Crowded 10-Item Fridge Dump (Conflict Resolution)",
    pantry: [
      { name: "Salmon Fillet", amount: "300g", freshness: "use_tonight" },
      { name: "Beef Sirloin", amount: "400g", freshness: "fresh" },
      { name: "Firm Tofu", amount: "300g", freshness: "fresh" },
      { name: "Spaghetti", amount: "500g" },
      { name: "Jasmine Rice", amount: "500g" },
      { name: "Zucchini", amount: "200g" },
      { name: "Spinach", amount: "120g", freshness: "use_tonight" },
      { name: "Onion", amount: "1 medium" },
      { name: "Garlic", amount: "3 cloves" },
      { name: "Soy Sauce", amount: "500ml" },
    ],
    equipment: ["1 Pan"],
    cuisine: "Any / Auto",
    strictness: "staples",
    mustMentionInLazy: ["Salmon Fillet", "Spinach"],
  },
  {
    id: 19,
    name: "Allergen-Adapted Pasta (Gluten + Dairy Free)",
    pantry: [
      { name: "Chicken Breast", amount: "300g" },
      { name: "Spaghetti", amount: "200g" },
      { name: "Heavy Cream", amount: "120ml" },
      { name: "Parmesan", amount: "40g" },
      { name: "Garlic", amount: "2 cloves" },
      { name: "Spinach", amount: "100g" },
    ],
    equipment: ["1 Pan", "1 Pot"],
    cuisine: "Italian",
    strictness: "staples",
    allergens: ["gluten", "dairy"],
    expectAllergenSubstitutionPreflight: true,
    mustMentionInLazy: ["Chicken Breast", "Rice Noodles", "Coconut Cream", "Nutritional Yeast"],
  },
  {
    id: 20,
    name: "Lookalike & Flatbread Edge Case (Cauliflower Rice + Rice Vinegar + Pita)",
    pantry: [
      { name: "Chicken Breast", amount: "300g" },
      { name: "Cauliflower Rice", amount: "200g" },
      { name: "Rice Vinegar", amount: "1 tbsp" },
      { name: "Eggplant", amount: "200g" },
      { name: "Pita", amount: "2" },
      { name: "Feta", amount: "50g" },
      { name: "Garlic", amount: "2 cloves" },
    ],
    equipment: ["1 Pan"],
    cuisine: "Middle Eastern",
    strictness: "staples",
    allergens: ["peanuts"],
    mustMentionInLazy: [
      "Chicken Breast",
      "Cauliflower Rice",
      "Rice Vinegar",
      "Eggplant",
      "Pita",
      "Feta",
    ],
  },
];

describe("Offline Recipe Engine: 20 Shuffled Pantry Combinations Stress Suite", () => {
  for (const scenario of TWENTY_PANTRY_SCENARIOS) {
    test(`[${String(scenario.id).padStart(2, "0")}] ${scenario.name} (randomly shuffled pantry)`, () => {
      const shuffledPantry = shufflePantry(scenario.pantry);
      const orderSummary = shuffledPantry.map((p) => p.name).join(", ");
      const ctx = `Scenario #${scenario.id} (${scenario.name}) [order: ${orderSummary}]`;

      const dish = generateVectorDagDish(
        shuffledPantry,
        scenario.servings ?? 2,
        scenario.equipment,
        scenario.strictness,
        scenario.cuisine,
        [],
        [],
        scenario.vibeText ?? "",
        scenario.allergens ?? [],
        scenario.customBlocks ?? [],
      );

      assert.ok(dish.title && dish.title.trim().length > 0, `${ctx}: dish title missing`);
      assert.strictEqual(/{{[A-Z0-9_]+}}/.test(dish.title), false, `${ctx}: placeholder in title`);
      assert.strictEqual(
        /{{[A-Z0-9_]+}}/.test(dish.subtitle || ""),
        false,
        `${ctx}: placeholder in subtitle`,
      );

      // Preflight audit
      const { preflight } = auditAndReconcileDish(
        dish,
        shuffledPantry,
        scenario.strictness,
        scenario.equipment,
        scenario.allergens ?? [],
        undefined,
        scenario.customBlocks ?? [],
      );
      if (!scenario.expectAllergenSubstitutionPreflight) {
        assert.strictEqual(
          preflight.status,
          "PASS",
          `${ctx}: expected preflight PASS, got ${preflight.status} (missing: ${preflight.unverifiedMissing.join(", ")})`,
        );
      }

      // Per-tier checks across lazy, basic, chef
      for (const tierId of ["lazy", "basic", "chef"] as TierId[]) {
        const tier = dish.tiers[tierId];
        assert.ok(tier && tier.steps.length > 0, `${ctx} [${tierId}]: steps missing`);
        if (tierId === "chef") {
          assert.ok(
            tier.steps.length >= 5,
            `${ctx} [chef]: expected >= 5 steps, got ${tier.steps.length}`,
          );
        }
        assert.ok(
          Array.isArray(tier.stepNodes) && tier.stepNodes.length > 0,
          `${ctx} [${tierId}]: stepNodes missing`,
        );
        assert.ok(
          tier.nutrition && tier.nutrition.calories > 0,
          `${ctx} [${tierId}]: invalid nutrition calories`,
        );

        // Allergen safety
        if (scenario.allergens && scenario.allergens.length > 0) {
          const audit = auditIngredientsForAllergens(tier.ingredients, scenario.allergens);
          assert.strictEqual(
            audit.safe,
            true,
            `${ctx} [${tierId}]: allergen leak detected: ${JSON.stringify(audit.violations)}`,
          );
        }

        // Single-vessel / single-appliance compliance
        if (tierId === "lazy" || scenario.equipment.length === 1) {
          const sv = validateSingleVesselCompliance(
            tier,
            scenario.equipment,
            tierId === "lazy" ? "lazy" : undefined,
          );
          assert.strictEqual(
            sv.violations.length,
            0,
            `${ctx} [${tierId}]: singleVessel violations: ${sv.violations.join(" | ")}`,
          );
        }

        const fullTierProse = tier.steps.map((s) => s.instruction).join(" ");

        // Culinary prose invariants
        assert.strictEqual(
          /{{[A-Z0-9_]+}}/.test(fullTierProse),
          false,
          `${ctx} [${tierId}]: unresolved placeholder in step prose`,
        );
        assert.strictEqual(
          /slice\s+\*\*[^*]*(?:broth|stock)\*\*|sear\s+\*\*[^*]*(?:broth|stock)\*\*/i.test(
            fullTierProse,
          ),
          false,
          `${ctx} [${tierId}]: liquid broth/stock treated as solid meat: "${fullTierProse}"`,
        );
        assert.strictEqual(
          /pat\s+\*\*(?:chickpeas?|lentils?|black beans?|beans?)\*\*\s+dry|sear\s+\*\*(?:chickpeas?|lentils?|black beans?|beans?)\*\*[^.]*both sides/i.test(
            fullTierProse,
          ),
          false,
          `${ctx} [${tierId}]: legumes must not be patted dry or seared on both sides: "${fullTierProse}"`,
        );
        assert.strictEqual(
          /sliced\s+\*\*diced\s+tomatoes\*\*/i.test(fullTierProse),
          false,
          `${ctx} [${tierId}]: duplicate cut adjective on Diced Tomatoes: "${fullTierProse}"`,
        );
        assert.strictEqual(
          /sliced\s+\*\*nutritional\s+yeast\*\*/i.test(fullTierProse),
          false,
          `${ctx} [${tierId}]: Nutritional Yeast must not be sliced/sautéed as a vegetable: "${fullTierProse}"`,
        );
        if (/indian|south asian/i.test(scenario.cuisine)) {
          assert.strictEqual(
            /wok-style tossing/i.test(fullTierProse),
            false,
            `${ctx} [${tierId}]: Indian cuisine must not trigger East Asian wok-style tossing: "${fullTierProse}"`,
          );
        }

        // Raw starch wet-cook physics check
        for (const step of tier.steps) {
          for (const ing of tier.ingredients) {
            if (
              (isRawAbsorptionGrain(ing.name) || isRawBoilPasta(ing.name)) &&
              new RegExp(
                `\\*\\*${ing.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\*\\*`,
                "i",
              ).test(step.instruction)
            ) {
              if (scenario.equipment[0] !== "Air Fryer" && scenario.equipment[0] !== "Sheet Pan") {
                assert.ok(
                  step.phase === "prep" ||
                    step.phase === "finish" ||
                    /(water|broth|liquid|simmer|cover|boil|absorbed|al dente|bouillon)/i.test(
                      step.instruction,
                    ),
                  `${ctx} [${tierId}] step ${step.stepNumber}: raw starch ${ing.name} missing liquid/simmer cue: "${step.instruction}"`,
                );
              }
            }
          }
        }
      }

      // Verify required ingredients are actually represented in Lazy tier prose (no silent drops)
      if (scenario.mustMentionInLazy && scenario.mustMentionInLazy.length > 0) {
        const lazyText = dish.tiers.lazy.steps
          .map((s) => s.instruction)
          .join(" ")
          .toLowerCase();
        for (const requiredIng of scenario.mustMentionInLazy) {
          assert.ok(
            lazyText.includes(requiredIng.toLowerCase()),
            `${ctx} [lazy]: expected "${requiredIng}" to appear in Lazy steps, got: "${lazyText}"`,
          );
        }
      }

      // Verify JIT hydration fallback also succeeds with shuffled pantry
      const hydrated = getHydrationFallbackForDish(
        dish.title,
        shuffledPantry,
        undefined,
        scenario.servings ?? 2,
        scenario.equipment,
      );
      for (const tierId of ["lazy", "basic", "chef"] as TierId[]) {
        assert.ok(
          hydrated[tierId]?.steps && hydrated[tierId]!.steps.length > 0,
          `${ctx}: hydration returned empty ${tierId} steps`,
        );
      }
    });
  }
});
