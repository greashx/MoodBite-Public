import { describe, test } from "node:test";
import assert from "node:assert";
import type { DishConcept, TierData } from "../src/lib/moodbite/types";
import { createStubTier } from "../src/services/recipeService";

function makeTier(id: "lazy" | "basic" | "chef", overrides: Partial<TierData> = {}): TierData {
  return {
    ...createStubTier(id),
    ...overrides,
  };
}

describe("TierCards Layout & Alternate Recipe Height Tests", () => {
  const primaryDish: DishConcept = {
    title: "Lemon Butter Salmon",
    subtitle: "Pan-seared crisp salmon in citrus butter",
    servings: 2,
    estimatedBaseMinutes: 20,
    cuisineTag: "Mediterranean",
    archetype: "pan-sear",
    vibeTags: ["Quick", "Zesty"],
    keyFlavorAnchor: "Lemon Butter",
    missingAccents: [],
    tiers: {
      lazy: makeTier("lazy", {
        ingredients: [
          { name: "Salmon Fillet", amount: "2", status: "HAVE", substitutes: [] },
          { name: "Butter", amount: "2 tbsp", status: "HAVE", substitutes: [] },
        ],
        steps: [{ stepNumber: 1, instruction: "Sear salmon in butter.", timerSeconds: 600 }],
      }),
      basic: makeTier("basic", {
        ingredients: [
          { name: "Salmon Fillet", amount: "2", status: "HAVE", substitutes: [] },
          { name: "Butter", amount: "2 tbsp", status: "HAVE", substitutes: [] },
          { name: "Lemon", amount: "1", status: "HAVE", substitutes: [] },
        ],
        steps: [
          {
            stepNumber: 1,
            instruction: "Pan sear and baste with lemon butter.",
            timerSeconds: 900,
          },
        ],
      }),
      chef: makeTier("chef", {
        ingredients: [
          { name: "Salmon Fillet", amount: "2", status: "HAVE", substitutes: [] },
          { name: "Butter", amount: "3 tbsp", status: "HAVE", substitutes: [] },
          { name: "Lemon", amount: "1", status: "HAVE", substitutes: [] },
        ],
        steps: [
          {
            stepNumber: 1,
            instruction: "Pan sear, deglaze, and mount butter.",
            timerSeconds: 1200,
          },
        ],
      }),
    },
  };

  const altDishWithAccents: DishConcept = {
    title: "Tarragon Dijon Salmon",
    subtitle: "French bistro style salmon with herbed cream reduction",
    servings: 2,
    estimatedBaseMinutes: 25,
    cuisineTag: "French",
    archetype: "pan-sear",
    vibeTags: ["Bistro", "Savory"],
    keyFlavorAnchor: "Tarragon Dijon",
    missingAccents: [
      {
        name: "Fresh Tarragon",
        amount: "2 sprigs",
        role: "herb",
        reason: "Adds signature anise herbaceous notes to finish the pan sauce.",
      },
      {
        name: "Dijon Mustard",
        amount: "1 tbsp",
        role: "acid",
        reason: "Sharp acid boost to balance butter fat.",
      },
    ],
    tiers: {
      lazy: makeTier("lazy", {
        ingredients: [
          { name: "Salmon Fillet", amount: "2", status: "HAVE", substitutes: [] },
          { name: "Fresh Tarragon", amount: "2 sprigs", status: "MISSING", substitutes: [] },
        ],
        steps: [
          { stepNumber: 1, instruction: "Sear salmon and stir in tarragon.", timerSeconds: 600 },
        ],
      }),
      basic: makeTier("basic", {
        ingredients: [
          { name: "Salmon Fillet", amount: "2", status: "HAVE", substitutes: [] },
          { name: "Butter", amount: "2 tbsp", status: "HAVE", substitutes: [] },
          { name: "Fresh Tarragon", amount: "2 sprigs", status: "MISSING", substitutes: [] },
          { name: "Dijon Mustard", amount: "1 tbsp", status: "MISSING", substitutes: [] },
        ],
        steps: [
          {
            stepNumber: 1,
            instruction: "Sear salmon, whisk mustard and tarragon.",
            timerSeconds: 900,
          },
        ],
      }),
      chef: makeTier("chef", {
        ingredients: [
          { name: "Salmon Fillet", amount: "2", status: "HAVE", substitutes: [] },
          { name: "Butter", amount: "3 tbsp", status: "HAVE", substitutes: [] },
          { name: "Fresh Tarragon", amount: "2 sprigs", status: "MISSING", substitutes: [] },
          { name: "Dijon Mustard", amount: "1 tbsp", status: "MISSING", substitutes: [] },
        ],
        steps: [
          {
            stepNumber: 1,
            instruction: "Pan sear, mount cold butter, fold fresh tarragon.",
            timerSeconds: 1500,
          },
        ],
      }),
    },
  };

  test("HeroRecipeCard & ConceptTiersScreen render alternate recipe with Optional Accents and Pantry Match summary", async () => {
    const React = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { HeroRecipeCard } = await import("../src/components/moodbite/HeroRecipeCard");
    const { ConceptTiersScreen } =
      await import("../src/components/moodbite/screens/ConceptTiersScreen");

    const html = renderToStaticMarkup(
      React.createElement(ConceptTiersScreen, {
        screenTransitionDirection: "forward",
        currentDish: altDishWithAccents,
        allDishes: [primaryDish, altDishWithAccents],
        activeDishIndex: 1,
        setActiveDishIndex: () => {},
        effectiveTierId: "basic",
        pantryItems: [
          { name: "Salmon Fillet", amount: "2" },
          { name: "Butter", amount: "2 tbsp" },
        ],
        activeCookingPlanNight: null,
        alternatesLoading: false,
        hydrating: false,
        hydratingTier: null,
        handleWizardTouchStart: () => {},
        handleWizardTouchEnd: () => {},
        onBackToVibe: () => {},
        onSelectTier: () => {},
        onStartCooking: () => {},
        onGenerateDish: () => {},
        onFetchAlternates: async () => {},
        onOpenPartnerVote: async () => {},
        onSwapIngredient: () => {},
        onToggleRolloverMorph: () => {},
      }),
    );

    // 1. Verify alternate recipe pill strip renders both dishes
    assert.match(html, /Lemon Butter Salmon/);
    assert.match(html, /Tarragon Dijon Salmon/);

    // 2. Verify Optional Accents callout renders individual accent names
    assert.match(html, /Fresh Tarragon/);
    assert.match(html, /Dijon Mustard/);

    // 3. Verify Pantry Match percentage reflects 2 HAVE out of 4 ingredients (50%)
    assert.match(html, /50%\s+Have/i, "Must display accurate 50% Have match badge");

    // 4. Verify HeroRecipeCard also renders cleanly standalone
    const cardHtml = renderToStaticMarkup(
      React.createElement(HeroRecipeCard, {
        dish: altDishWithAccents,
        selectedTier: "basic",
        onSelectTier: () => {},
        onSwapIngredient: () => {},
      }),
    );
    assert.match(cardHtml, /Fresh Tarragon/);
    assert.match(cardHtml, /Dijon Mustard/);
  });

  test("HeroRecipeCard gracefully renders unhydrated stub alternate recipe with load-steps prompt", async () => {
    const React = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { HeroRecipeCard } = await import("../src/components/moodbite/HeroRecipeCard");

    const unhydratedAlt: DishConcept = {
      ...altDishWithAccents,
      isHydrated: false,
      tiers: {
        lazy: createStubTier("lazy"),
        basic: createStubTier("basic"),
        chef: createStubTier("chef"),
      },
    };

    const html = renderToStaticMarkup(
      React.createElement(HeroRecipeCard, {
        dish: unhydratedAlt,
        selectedTier: "basic",
        onSelectTier: () => {},
        onSwapIngredient: () => {},
      }),
    );

    assert.match(
      html,
      /Fresh Tarragon/,
      "Unhydrated alternate recipe must still render missing accents callout",
    );
    assert.match(
      html,
      /Load Basic Steps/i,
      "Unhydrated tier must offer button to hydrate tier steps on demand",
    );
  });

  test("HeroRecipeCard renders 3-tier selector tabs and single ingredients summary header", async () => {
    const React = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { HeroRecipeCard } = await import("../src/components/moodbite/HeroRecipeCard");

    const html = renderToStaticMarkup(
      React.createElement(HeroRecipeCard, {
        dish: primaryDish,
        selectedTier: "basic",
        onSelectTier: () => {},
        onSwapIngredient: () => {},
      }),
    );

    assert.match(html, /role="tablist"/, "Must render accessible effort tier tablist");
    assert.match(html, /100%\s+Have/i, "Must display 100% Have match badge when all items present");
    assert.match(
      html,
      /Ingredients \(3\)/i,
      "Must display ingredients item count in collapsible section header",
    );
  });
});
