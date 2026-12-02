import test, { describe } from "node:test";
import assert from "node:assert";

import {
  calculateReadinessScore,
  auditAllergensInDish,
  getPreflightChecklist,
  getSubstituteSuggestions,
  resolveSubstituteInDish,
  dropNonCriticalAccentInDish,
} from "@/lib/moodbite/pantryPreflightEngine";

import {
  toCanonicalTier,
  fromCanonicalTier,
  initCookState,
  updateCookState,
  calculateTierTransition,
  applyTransitionPlan,
  identifyPreservedElements,
} from "@/lib/moodbite/adaptiveEngine";

import {
  type DishConcept,
  type TierData,
  type PantryItem,
  type CookingStep,
  type SafetyGate,
  type SavedRecipeRecord,
} from "@/lib/moodbite/types";
import { getCookAgainCandidates } from "@/lib/moodbite/retentionEngine";

function createMockDish(): DishConcept {
  const poultryGate: SafetyGate = {
    hazard: "raw_poultry",
    targetCelsius: 74,
    targetFahrenheit: 165,
    requiredTool: "thermometer",
    blocking: true,
    ruleTitle: "USDA Poultry Safety",
    verificationPrompt: "Probe chicken center at 74°C",
  };

  const lazyTier: TierData = {
    id: "lazy",
    title: "Lazy Skillet Chicken",
    badge: "1-Vessel",
    description: "One-skillet meal",
    timeMinutes: 15,
    timeEstimate: "15 min",
    keyTechnique: "Skillet toss",
    equipment: ["1 Skillet"],
    ingredients: [
      {
        name: "Chicken Breast",
        amount: "300g",
        status: "HAVE",
        substitutes: ["Tofu", "Pork Chops"],
      },
      { name: "Rice", amount: "150g", status: "HAVE", substitutes: ["Pasta"] },
      { name: "Olive Oil", amount: "1 tbsp", status: "ASSUMED_STAPLE", substitutes: [] },
      { name: "Salt", amount: "1 tsp", status: "ASSUMED_STAPLE", substitutes: [] },
    ],
    steps: [
      {
        stepNumber: 1,
        instruction: "Sear **Chicken Breast** in skillet.",
        timerSeconds: 300,
        safetyGate: poultryGate,
      },
      {
        stepNumber: 2,
        instruction: "Dump rice and water into pan, cover to finish.",
        timerSeconds: 600,
      },
    ],
  };

  const basicTier: TierData = {
    id: "basic",
    title: "Pan-Seared Chicken & Rice",
    badge: "Balanced 2-Pan",
    description: "Standard balanced dinner",
    timeMinutes: 22,
    timeEstimate: "22 min",
    keyTechnique: "Pan-sear & deglaze",
    equipment: ["1 Skillet", "1 Saucepan"],
    ingredients: [
      { name: "Chicken Breast", amount: "300g", status: "HAVE", substitutes: ["Tofu"] },
      { name: "Rice", amount: "150g", status: "HAVE", substitutes: [] },
      {
        name: "Lemon Juice",
        amount: "1 tbsp",
        status: "MISSING",
        substitutes: ["Vinegar", "Lime"],
      },
      { name: "Fresh Parsley", amount: "2 tbsp", status: "OPTIONAL_ACCENT", substitutes: [] },
      { name: "Olive Oil", amount: "1 tbsp", status: "ASSUMED_STAPLE", substitutes: [] },
      { name: "Salt", amount: "1 tsp", status: "ASSUMED_STAPLE", substitutes: [] },
    ],
    steps: [
      { stepNumber: 1, instruction: "Cook **Rice** in saucepan.", timerSeconds: 720 },
      {
        stepNumber: 2,
        instruction: "Sear **Chicken Breast** in hot skillet.",
        timerSeconds: 360,
        safetyGate: poultryGate,
      },
      {
        stepNumber: 3,
        instruction: "Deglaze with **Lemon Juice** and garnish with **Fresh Parsley**.",
        timerSeconds: 120,
      },
    ],
  };

  const chefTier: TierData = {
    id: "chef",
    title: "Artisanal Glazed Chicken Supreme",
    badge: "Multi-Pan Artisanal",
    description: "Intricate fond reduction and glaze",
    timeMinutes: 35,
    timeEstimate: "35 min",
    keyTechnique: "Multi-pan fond mounting",
    equipment: ["1 Skillet", "1 Saucepan", "1 Small Saucier"],
    ingredients: [
      { name: "Chicken Breast", amount: "300g", status: "HAVE", substitutes: [] },
      { name: "Rice", amount: "150g", status: "HAVE", substitutes: [] },
      { name: "Shallot", amount: "1", status: "HAVE", substitutes: ["Onion"] },
      { name: "Heavy Cream", amount: "50ml", status: "HAVE", substitutes: ["Butter"] },
      { name: "Lemon Juice", amount: "1 tbsp", status: "MISSING", substitutes: ["Vinegar"] },
      { name: "Fresh Parsley", amount: "2 tbsp", status: "OPTIONAL_ACCENT", substitutes: [] },
      { name: "Butter", amount: "2 tbsp", status: "HAVE", substitutes: [] },
      { name: "Salt", amount: "1 tsp", status: "ASSUMED_STAPLE", substitutes: [] },
    ],
    steps: [
      { stepNumber: 1, instruction: "Cook **Rice** gently in saucepan.", timerSeconds: 720 },
      {
        stepNumber: 2,
        instruction: "Hard sear **Chicken Breast** in skillet to build rich fond.",
        timerSeconds: 360,
        safetyGate: poultryGate,
      },
      {
        stepNumber: 3,
        instruction: "Sweat **Shallot** and build delicate reduction in saucier.",
        timerSeconds: 480,
      },
      {
        stepNumber: 4,
        instruction: "Emulsify **Heavy Cream** and mount with cold butter.",
        timerSeconds: 180,
      },
      {
        stepNumber: 5,
        instruction: "Spoon velvety glaze over chicken and finish with **Fresh Parsley**.",
        timerSeconds: 60,
      },
    ],
  };

  return {
    id: "dish-p1-test",
    title: "Skillet Citrus Chicken",
    subtitle: "Savory Pan-Seared Poultry",
    archetype: "pan-sear",
    keyFlavorAnchor: "Citrus Herb Fond",
    tiers: {
      lazy: lazyTier,
      basic: basicTier,
      chef: chefTier,
    },
    servings: 2,
    vibeTags: ["quick", "dinner"],
    missingAccents: [{ name: "Fresh Parsley", amount: "2 tbsp", reason: "Fresh garnish" }],
  };
}

describe("Phase 1: Competitive Wedge Enhancements", () => {
  // =========================================================================
  // Section 1: P1-A Auditable Pantry Preflight UX Engine (10 Tests)
  // =========================================================================
  describe("P1-A: Auditable Pantry Preflight Engine", () => {
    test("1. Returns 100% readiness score when all ingredients and staples are satisfied", () => {
      const dish = createMockDish();
      const pantry: PantryItem[] = [
        { name: "Chicken Breast" },
        { name: "Rice" },
        { name: "Olive Oil" },
        { name: "Salt" },
      ];

      const readiness = calculateReadinessScore(dish, "lazy", pantry);
      assert.strictEqual(readiness.score, 100);
      assert.strictEqual(readiness.missingCritical, 0);
      assert.strictEqual(readiness.status, "READY");
      assert.ok(readiness.readinessLabel.includes("100% Ready"));
    });

    test("2. Calculates weighted proportional score when ingredients are missing", () => {
      const dish = createMockDish();
      const pantry: PantryItem[] = [{ name: "Chicken Breast" }, { name: "Rice" }];

      const readiness = calculateReadinessScore(dish, "basic", pantry);
      assert.ok(readiness.score < 100 && readiness.score >= 50);
      assert.strictEqual(readiness.missingCritical, 1);
      assert.strictEqual(readiness.missingAccents, 1);
    });

    test("3. Identifies REPAIRABLE status when missing ingredient has pantry substitute", () => {
      const dish = createMockDish();
      const pantry: PantryItem[] = [
        { name: "Chicken Breast" },
        { name: "Rice" },
        { name: "Vinegar" },
      ];

      const readiness = calculateReadinessScore(dish, "basic", pantry);
      assert.strictEqual(readiness.status, "REPAIRABLE");
      assert.ok(readiness.readinessLabel.includes("Swaps Available"));
    });

    test("4. Flags BLOCKED status when missing required ingredient has no pantry substitute", () => {
      const dish = createMockDish();
      const pantry: PantryItem[] = [{ name: "Chicken Breast" }];

      const readiness = calculateReadinessScore(dish, "basic", pantry);
      assert.strictEqual(readiness.status, "BLOCKED");
      assert.ok(readiness.readinessLabel.includes("Missing Essentials"));
    });

    test("5. Categorizes ingredients into Have, Assumed Staples, Missing Required, and Optional Accents", () => {
      const dish = createMockDish();
      const checklist = getPreflightChecklist(dish, "basic");

      assert.ok(checklist.have.length >= 2, "Should have Chicken and Rice");
      assert.ok(checklist.assumedStaples.length >= 2, "Should have Olive Oil and Salt");
      assert.strictEqual(checklist.missingRequired.length, 1, "Lemon Juice is required missing");
      assert.strictEqual(checklist.optionalAccents.length, 1, "Fresh Parsley is optional accent");
    });

    test("6. Generates intelligent substitute suggestions with culinary rationale", () => {
      const pantry: PantryItem[] = [{ name: "Vinegar" }];
      const suggestions = getSubstituteSuggestions("Lemon Juice", pantry);

      assert.ok(suggestions.length > 0);
      const vinegarSub = suggestions.find((s) => s.name.toLowerCase().includes("vinegar"));
      assert.ok(vinegarSub);
      assert.strictEqual(vinegarSub.isInPantry, true);
      assert.ok(vinegarSub.rationale.length > 10);
    });

    test("7. Swaps ingredient across ingredients array and step instructions via resolveSubstituteInDish", () => {
      const dish = createMockDish();
      const updated = resolveSubstituteInDish(dish, "Lemon Juice", "White Wine Vinegar");

      const basicTier = updated.tiers?.basic;
      assert.ok(basicTier);
      const hasOld = basicTier.ingredients.some((i) => i.name.includes("Lemon Juice"));
      const hasNew = basicTier.ingredients.some((i) => i.name.includes("White Wine Vinegar"));
      assert.strictEqual(hasOld, false);
      assert.strictEqual(hasNew, true);

      const deglazeStep = basicTier.steps[2];
      assert.ok(deglazeStep);
      assert.ok(deglazeStep.instruction.includes("White Wine Vinegar"));
      assert.strictEqual(deglazeStep.instruction.includes("Lemon Juice"), false);
    });

    test("8. Drops non-critical accents and cleans up step instructions via dropNonCriticalAccentInDish", () => {
      const dish = createMockDish();
      const updated = dropNonCriticalAccentInDish(dish, "Fresh Parsley");

      const basicTier = updated.tiers?.basic;
      assert.ok(basicTier);
      assert.strictEqual(
        basicTier.ingredients.some((i) => i.name.includes("Fresh Parsley")),
        false,
      );
      const step3 = basicTier.steps[2];
      assert.ok(step3);
      assert.strictEqual(step3.instruction.includes("Fresh Parsley"), false);
    });

    test("9. Detects allergen safety violations against user excluded allergens", () => {
      const dish = createMockDish();
      const auditDairy = auditAllergensInDish(dish, ["dairy"]);
      assert.strictEqual(auditDairy.safe, false);
      assert.ok(auditDairy.violations.length > 0);

      const auditGluten = auditAllergensInDish(dish, ["gluten"]);
      assert.strictEqual(auditGluten.safe, true);
    });

    test("10. Returns safe allergen audit when user has no dietary restrictions", () => {
      const dish = createMockDish();
      const audit = auditAllergensInDish(dish, []);
      assert.strictEqual(audit.safe, true);
      assert.strictEqual(audit.violations.length, 0);
    });
  });

  // =========================================================================
  // Section 2: P1-B Smart Graph Delta Mid-Cook Transitions (10 Tests)
  // =========================================================================
  describe("P1-B: Smart Graph Delta Mid-Cook Transitions", () => {
    test("11. Chef to Basic transition saves ~12 minutes and collapses 1 vessel", () => {
      const dish = createMockDish();
      const cookState = initCookState(dish, "CHEF");
      const chefTier = dish.tiers?.chef;
      assert.ok(chefTier);
      const step1 = chefTier.steps[0];
      assert.ok(step1);
      cookState.completedSteps = [step1.instruction];

      const plan = calculateTierTransition(cookState, "BASIC", "PREFERENCE", dish);
      assert.strictEqual(plan.newTier, "BASIC");
      assert.strictEqual(plan.estimatedTimeSavedMinutes, 12);
      assert.strictEqual(plan.vesselsSavedCount, 1);
      assert.ok(plan.previewTitle?.includes("Downgrade to Basic"));
    });

    test("12. Basic to Lazy transition saves ~8 minutes and collapses into 1-Pan Sequential", () => {
      const dish = createMockDish();
      const cookState = initCookState(dish, "BASIC");
      const basicTier = dish.tiers?.basic;
      assert.ok(basicTier);
      const step1 = basicTier.steps[0];
      assert.ok(step1);
      cookState.completedSteps = [step1.instruction];

      const plan = calculateTierTransition(cookState, "LAZY", "PREFERENCE", dish);
      assert.strictEqual(plan.newTier, "LAZY");
      assert.strictEqual(plan.estimatedTimeSavedMinutes, 8);
      assert.strictEqual(plan.vesselsSavedCount, 1);
      assert.ok(plan.previewTitle?.includes("Lazy"));
    });

    test("13. Lazy to Basic upgrade adds ~8 minutes for intentional fond development", () => {
      const dish = createMockDish();
      const cookState = initCookState(dish, "LAZY");

      const plan = calculateTierTransition(cookState, "BASIC", "PREFERENCE", dish);
      assert.strictEqual(plan.newTier, "BASIC");
      assert.strictEqual(plan.estimatedTimeSavedMinutes, -8);
      assert.strictEqual(plan.vesselsSavedCount, -1);
      assert.ok(plan.previewTitle?.includes("Upgrade to Basic"));
    });

    test("14. Chef to Lazy transition saves ~18 minutes and collapses 2 vessels", () => {
      const dish = createMockDish();
      const cookState = initCookState(dish, "CHEF");

      const plan = calculateTierTransition(cookState, "LAZY", "PREFERENCE", dish);
      assert.strictEqual(plan.newTier, "LAZY");
      assert.strictEqual(plan.estimatedTimeSavedMinutes, 18);
      assert.strictEqual(plan.vesselsSavedCount, 2);
    });

    test("15. applyTransitionPlan preserves completed steps prefix without deletion or duplication", () => {
      const dish = createMockDish();
      const cookState = initCookState(dish, "CHEF");
      const chefTier = dish.tiers?.chef;
      assert.ok(chefTier);
      const currentStepIndex = 1;
      const step1 = chefTier.steps[0];
      assert.ok(step1);
      const completedStepText = step1.instruction;
      cookState.completedSteps = [completedStepText];

      const plan = calculateTierTransition(cookState, "BASIC", "PREFERENCE", dish);
      const { updatedTier, nextStepIndex } = applyTransitionPlan(chefTier, plan, currentStepIndex);

      assert.strictEqual(nextStepIndex, 1);
      const firstStep = updatedTier.steps[0];
      assert.ok(firstStep);
      assert.strictEqual(
        firstStep.instruction,
        completedStepText,
        "Completed step must remain intact",
      );
      assert.strictEqual(firstStep.stepNumber, 1);
      assert.ok(updatedTier.steps.length >= 2);
    });

    test("16. applyTransitionPlan preserves biological safety gate attached to completed steps", () => {
      const dish = createMockDish();
      const cookState = initCookState(dish, "CHEF");
      const chefTier = dish.tiers?.chef;
      assert.ok(chefTier);
      const currentStepIndex = 2;
      const step1 = chefTier.steps[0];
      const step2Original = chefTier.steps[1];
      assert.ok(step1 && step2Original);
      cookState.completedSteps = [step1.instruction, step2Original.instruction];

      const plan = calculateTierTransition(cookState, "LAZY", "PREFERENCE", dish);
      const { updatedTier } = applyTransitionPlan(chefTier, plan, currentStepIndex);

      const step2 = updatedTier.steps[1];
      assert.ok(step2);
      assert.ok(step2.safetyGate, "Biological safety gate on completed step must be preserved");
      assert.strictEqual(step2.safetyGate?.targetCelsius, 74);
      assert.strictEqual(step2.safetyGate?.hazard, "raw_poultry");
    });

    test("17. applyTransitionPlan renumbers all steps sequentially starting from 1", () => {
      const dish = createMockDish();
      const cookState = initCookState(dish, "BASIC");
      assert.ok(dish.tiers?.basic);
      const plan = calculateTierTransition(cookState, "LAZY", "EQUIPMENT", dish);
      const { updatedTier } = applyTransitionPlan(dish.tiers.basic, plan, 1);

      updatedTier.steps.forEach((step, idx) => {
        assert.strictEqual(step.stepNumber, idx + 1);
      });
    });

    test("18. Hardware constraint transition (EQUIPMENT) outputs sequential 1-pan instruction", () => {
      const dish = createMockDish();
      const cookState = initCookState(dish, "BASIC");
      const plan = calculateTierTransition(cookState, "LAZY", "EQUIPMENT", dish);

      assert.ok(plan.stoveActionAdvice?.toLowerCase().includes("single active pan"));
      assert.ok(
        plan.modifiedSteps.some((s) =>
          s.modifiedStep.instruction.toLowerCase().includes("single-pan"),
        ),
      );
    });

    test("19. Time drift transition (TIME) replaces reduction with rapid 90s pan sauce shortcut", () => {
      const dish = createMockDish();
      const cookState = initCookState(dish, "CHEF");
      const plan = calculateTierTransition(cookState, "BASIC", "TIME", dish);

      assert.ok(
        plan.modifiedSteps.some((s) =>
          s.modifiedStep.instruction.includes("Rapid Pan Sauce Shortcut"),
        ),
      );
      assert.strictEqual(plan.estimatedTimeSavedMinutes, 10);
    });

    test("20. Preserves core flavor anchors and primary protein during transitions", () => {
      const dish = createMockDish();
      const cookState = initCookState(dish, "CHEF");
      const preserved = identifyPreservedElements(dish, cookState);

      assert.ok(preserved.includes("Citrus Herb Fond"));
      assert.ok(preserved.some((p) => p.toLowerCase().includes("chicken")));
    });
  });

  describe("P1-D: 'Cook Again' Habit Loop & Candidate Ranking", () => {
    const mockTierData: TierData = {
      id: "lazy",
      title: "Quick Garlic Butter Pasta",
      badge: "15m",
      description: "Fast weeknight dinner",
      timeMinutes: 15,
      timeEstimate: "15 min",
      keyTechnique: "Emulsion",
      equipment: ["Pot"],
      ingredients: [
        { name: "Pasta", amount: "200g", status: "HAVE", substitutes: [] },
        { name: "Garlic", amount: "3 cloves", status: "HAVE", substitutes: [] },
        { name: "Butter", amount: "2 tbsp", status: "HAVE", substitutes: [] },
      ],
      steps: [
        {
          stepNumber: 1,
          instruction: "Boil pasta",
          sensoryCue: { type: "touch", cueText: "Al dente" },
          timerSeconds: 480,
        },
      ],
    };

    const recordA: SavedRecipeRecord = {
      id: "cook-1",
      dishTitle: "Quick Garlic Butter Pasta",
      selectedTier: "lazy",
      tierData: mockTierData,
      vibeTags: ["Quick", "Comfort"],
      servings: 2,
      dateCooked: new Date(Date.now() - 24 * 3600 * 1000).toISOString(), // 1 day ago
      isFavorite: false,
      userCategories: ["Weeknight"],
    };

    const recordB: SavedRecipeRecord = {
      id: "cook-2",
      dishTitle: "Golden Chicken Stir Fry",
      selectedTier: "basic",
      tierData: {
        ...mockTierData,
        title: "Golden Chicken Stir Fry",
        timeMinutes: 20,
        ingredients: [
          { name: "Chicken Breast", amount: "300g", status: "HAVE", substitutes: [] },
          { name: "Broccoli", amount: "1 cup", status: "HAVE", substitutes: [] },
          { name: "Soy Sauce", amount: "2 tbsp", status: "HAVE", substitutes: [] },
        ],
      },
      vibeTags: ["Balanced", "High Protein"],
      servings: 2,
      dateCooked: new Date(Date.now() - 48 * 3600 * 1000).toISOString(), // 2 days ago
      isFavorite: true,
      userCategories: ["Healthy"],
    };

    const recordAOld: SavedRecipeRecord = {
      ...recordA,
      id: "cook-0",
      dateCooked: new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString(), // 7 days ago
    };

    test("31. Deduplicates multiple cooks of the same dish keeping the newest cook", () => {
      const candidates = getCookAgainCandidates([recordAOld, recordA, recordB]);
      const titles = candidates.map((c) => c.dish.dishTitle);

      // Should only contain 2 unique titles
      assert.strictEqual(candidates.length, 2);
      assert.strictEqual(titles.filter((t) => t === "Quick Garlic Butter Pasta").length, 1);
      const pastaCandidate = candidates.find(
        (c) => c.dish.dishTitle === "Quick Garlic Butter Pasta",
      );
      assert.ok(pastaCandidate);
      assert.strictEqual(pastaCandidate.dish.id, "cook-1"); // Keeps newest cook
    });

    test("32. Prioritizes favorited dish over non-favorite", () => {
      const candidates = getCookAgainCandidates([recordA, recordB]);
      assert.strictEqual(candidates[0]?.dish.dishTitle, "Golden Chicken Stir Fry");
      assert.strictEqual(candidates[0]?.dish.isFavorite, true);
    });

    test("33. Correctly tags pantry readiness: 'ready' vs 'needs_items'", () => {
      const currentPantry: PantryItem[] = [
        { name: "Pasta", amount: "500g" },
        { name: "Garlic", amount: "1 head" },
        { name: "Butter", amount: "1 stick" },
      ];

      const candidates = getCookAgainCandidates([recordA, recordB], currentPantry);

      const pastaCandidate = candidates.find(
        (c) => c.dish.dishTitle === "Quick Garlic Butter Pasta",
      );
      const chickenCandidate = candidates.find(
        (c) => c.dish.dishTitle === "Golden Chicken Stir Fry",
      );

      assert.strictEqual(pastaCandidate?.pantryReadiness, "ready");
      assert.strictEqual(pastaCandidate?.missingIngredientCount, 0);

      assert.strictEqual(chickenCandidate?.pantryReadiness, "needs_items");
      assert.strictEqual(chickenCandidate?.missingIngredientCount, 3);
    });

    test("34. Respects candidate limit and returns empty on empty history", () => {
      assert.deepStrictEqual(getCookAgainCandidates([]), []);

      const list = [recordA, recordB];
      const limited = getCookAgainCandidates(list, [], 1);
      assert.strictEqual(limited.length, 1);
    });
  });
});
