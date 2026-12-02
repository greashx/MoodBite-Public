import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import ReactDOMServer from "react-dom/server";

import { AlertHub } from "../src/components/moodbite/AlertHub";
import { AmountEditorBanner } from "../src/components/moodbite/AmountEditorBanner";
import {
  getCategoryAwarePresets,
  CATEGORY_PRESETS,
  COMMON_PRESETS,
} from "../src/components/moodbite/amountEditorHelpers";
import {
  getIngredientPantryCategory,
  groupPantryItemsByCategory,
  STAPLE_CATEGORIES,
} from "../src/components/moodbite/quickPantryStaples";
import {
  parseVoiceTranscriptLocally,
  extractSpokenQuantityAndIngredient,
  inferPantryCoreCategory,
} from "../src/services/pantryIntakeService";
import type { ThreeNightPlan, PlannedNight } from "../src/lib/moodbite/fridgePlanTypes";
import type { PantryItem } from "../src/lib/moodbite/types";

// Mock Fridge Plan Helper
function createMockFridgePlan(overrides: Partial<ThreeNightPlan> = {}): ThreeNightPlan {
  const mockNight1: PlannedNight = {
    nightNumber: 1,
    dish: {
      generationId: "dish-1",
      title: "Pan-Seared Lemon Chicken",
      archetype: "pan-sear",
      servings: 2,
      vibeTags: ["Quick"],
      tiers: {
        lazy: {} as any,
        basic: {} as any,
        chef: {} as any,
      },
    },
    timeMinutes: 20,
    archetype: "pan-sear",
    rolloverNote: "Saves garlic for Night 2 fried rice",
    ingredientsUsed: ["Chicken Breast", "Garlic"],
    isCompleted: false,
    feasibilityStatus: "ready",
  };

  const mockNight2: PlannedNight = {
    ...mockNight1,
    nightNumber: 2,
    dish: {
      ...mockNight1.dish,
      title: "Garlic Butter Fried Rice",
    },
  };

  const mockNight3: PlannedNight = {
    ...mockNight1,
    nightNumber: 3,
    dish: {
      ...mockNight1.dish,
      title: "Crispy Egg Scramble",
    },
  };

  return {
    id: "plan-mock-123",
    createdAt: "2026-10-11T00:00:00.000Z",
    pantryItemsSnapshot: [],
    vibe: "Quick",
    perishablesExhausted: [],
    depletionPercent: 33,
    activeNightIndex: 0,
    status: "in_progress",
    nights: [mockNight1, mockNight2, mockNight3],
    ...overrides,
  };
}

// =============================================================================
// SUITE 1: Consolidated Alert Hub Logic & Rendering State
// =============================================================================
test("1. Consolidated Alert Hub on Step 1", async (t) => {
  await t.test("returns null when neither activeCookData nor activeFridgePlan exists", () => {
    const el = React.createElement(AlertHub, {
      activeCookData: null,
      activeFridgePlan: null,
      onResumeCook: () => {},
      onDismissCook: () => {},
      onCookPlanNight: () => {},
      onViewPlan: () => {},
      onDismissPlan: () => {},
    });

    const html = ReactDOMServer.renderToStaticMarkup(el);
    assert.equal(html, "", "AlertHub must render nothing when neither session exists");
  });

  await t.test("renders unified consolidated hub with segmented pills when BOTH exist", () => {
    const mockPlan = createMockFridgePlan();
    const mockCookData = {
      title: "Smoky Paprika Chicken",
      stepNumber: 3,
    };

    let resumeClicked = false;
    let cookNightClicked = false;
    let viewPlanClicked = false;
    let dismissClicked = false;

    const el = React.createElement(AlertHub, {
      activeCookData: mockCookData,
      activeFridgePlan: mockPlan,
      onResumeCook: () => {
        resumeClicked = true;
      },
      onDismissCook: () => {
        dismissClicked = true;
      },
      onCookPlanNight: () => {
        cookNightClicked = true;
      },
      onViewPlan: () => {
        viewPlanClicked = true;
      },
      onDismissPlan: () => {},
    });

    const html = ReactDOMServer.renderToStaticMarkup(el);

    // Verify consolidated container and test identifier
    assert.ok(
      html.includes('data-testid="consolidated-alert-hub"'),
      "Must render consolidated alert hub",
    );
    assert.ok(
      html.includes("2 Active Kitchen Tasks"),
      "Must display consolidated active tasks badge",
    );
    assert.ok(html.includes("Smoky Paprika Chicken"), "Must show current cook dish title");

    // Verify Segmented Pill Action 1: Resume Cook: Step X
    assert.ok(
      html.includes("Resume Cook: Step 3"),
      "Must render segmented pill for Resume Cook with step number",
    );

    // Verify Segmented Pill Action 2: 3-Night Plan: Night X/3
    assert.ok(
      html.includes("3-Night Plan: Night 1/3"),
      "Must render segmented pill for 3-Night Plan with active night fraction",
    );
  });

  await t.test("renders standalone active cook banner when only activeCookData exists", () => {
    const mockCookData = {
      title: "Weeknight Carbonara",
      stepNumber: 2,
    };

    const el = React.createElement(AlertHub, {
      activeCookData: mockCookData,
      activeFridgePlan: null,
      onResumeCook: () => {},
      onDismissCook: () => {},
      onCookPlanNight: () => {},
      onViewPlan: () => {},
      onDismissPlan: () => {},
    });

    const html = ReactDOMServer.renderToStaticMarkup(el);
    assert.ok(html.includes('data-testid="active-cook-banner"'));
    assert.ok(html.includes("Cooking In Progress"));
    assert.ok(html.includes("Step 2"));
    assert.ok(html.includes("Weeknight Carbonara"));
    assert.ok(html.includes("Resume Cooking"));
  });

  await t.test("renders standalone plan banner when only activeFridgePlan exists", () => {
    const mockPlan = createMockFridgePlan({ activeNightIndex: 1 });

    const el = React.createElement(AlertHub, {
      activeCookData: null,
      activeFridgePlan: mockPlan,
      onResumeCook: () => {},
      onDismissCook: () => {},
      onCookPlanNight: () => {},
      onViewPlan: () => {},
      onDismissPlan: () => {},
    });

    const html = ReactDOMServer.renderToStaticMarkup(el);
    assert.ok(html.includes("Night 2 of 3 Ready"));
    assert.ok(html.includes("Garlic Butter Fried Rice"));
    assert.ok(html.includes("3-Night Plan: Night 2/3"));
    assert.ok(html.includes("View Arc"));
  });

  await t.test("renders depleted_early and offline template indicators in fridge plan", () => {
    const mockPlan = createMockFridgePlan({
      activeNightIndex: 0,
      source: "offline_template",
    });
    mockPlan.nights[0]!.feasibilityStatus = "depleted_early";

    const el = React.createElement(AlertHub, {
      activeCookData: null,
      activeFridgePlan: mockPlan,
      onResumeCook: () => {},
      onDismissCook: () => {},
      onCookPlanNight: () => {},
      onViewPlan: () => {},
      onDismissPlan: () => {},
    });

    const html = ReactDOMServer.renderToStaticMarkup(el);
    assert.ok(html.includes("Pantry Depleted Early"), "Must render depleted early indicator");
    assert.ok(html.includes("Offline"), "Must render offline indicator");
  });

  await t.test("renders a single contextual pill uncollapsed without toggle button", () => {
    const el = React.createElement(AlertHub, {
      activeCookData: null,
      activeFridgePlan: null,
      readyRolloverItem: {
        name: "Roast Chicken",
        amount: "300g",
        itemState: "cooked_rollover",
      },
      onCookRolloverMorph: () => {},
      onResumeCook: () => {},
      onDismissCook: () => {},
      onCookPlanNight: () => {},
      onViewPlan: () => {},
      onDismissPlan: () => {},
    });

    const html = ReactDOMServer.renderToStaticMarkup(el);
    assert.ok(html.includes('data-testid="rollover-morph-ready-banner"'));
    assert.equal(html.includes('data-testid="alert-hub-more-updates-btn"'), false);
  });

  await t.test(
    "collapses >1 contextual pills by priority and shows expand toggle behind single top pill",
    () => {
      const voteSession = {
        voteId: "vote-1",
        householdId: "hh-1",
        creatorUid: "uid-partner",
        creatorName: "Sam",
        optionA: {
          id: "opt-a",
          title: "Spicy Ramen",
          subtitle: "Quick",
          timeMinutes: 15,
          sinkSummary: "1 pot",
          cuisineTag: "Japanese",
        },
        optionB: {
          id: "opt-b",
          title: "Lemon Pasta",
          subtitle: "Bright",
          timeMinutes: 20,
          sinkSummary: "1 pan",
          cuisineTag: "Italian",
        },
        selectedOptionId: null,
        voterUid: null,
        voterPledgedDishes: false,
        votedAtMs: null,
        createdAtMs: Date.now(),
        expiresAtMs: Date.now() + 60_000,
      };

      const elIncomingHighest = React.createElement(AlertHub, {
        activeCookData: null,
        activeFridgePlan: null,
        incomingPartnerVote: voteSession,
        partnerActiveCook: {
          dishTitle: "Garlic Rice",
          cookName: "Sam",
          startedAtMs: Date.now(),
          etaMinutes: 12,
          updatedByUid: "uid-partner",
        },
        readyRolloverItem: {
          name: "Roast Chicken",
          amount: "300g",
          itemState: "cooked_rollover",
        },
        peakRescueNudge: { itemName: "Spinach", hoursRemaining: 6 },
        onCookRolloverMorph: () => {},
        onActPeakRescue: () => {},
        onResumeCook: () => {},
        onDismissCook: () => {},
        onCookPlanNight: () => {},
        onViewPlan: () => {},
        onDismissPlan: () => {},
      });

      const htmlIncoming = ReactDOMServer.renderToStaticMarkup(elIncomingHighest);
      assert.ok(htmlIncoming.includes('data-testid="partner-vote-incoming-banner"'));
      assert.equal(htmlIncoming.includes('data-testid="household-partner-cooking-banner"'), false);
      assert.equal(htmlIncoming.includes('data-testid="rollover-morph-ready-banner"'), false);
      assert.equal(htmlIncoming.includes('data-testid="peak-rescue-nudge-banner"'), false);
      assert.ok(htmlIncoming.includes('data-testid="alert-hub-more-updates-btn"'));
      assert.ok(htmlIncoming.includes("+3 more kitchen updates"));

      const elResolvedNext = React.createElement(AlertHub, {
        activeCookData: null,
        activeFridgePlan: null,
        resolvedPartnerVote: {
          ...voteSession,
          selectedOptionId: "opt-a",
          voterUid: "uid-me",
        },
        partnerActiveCook: {
          dishTitle: "Garlic Rice",
          cookName: "Sam",
          startedAtMs: Date.now(),
          etaMinutes: 12,
          updatedByUid: "uid-partner",
        },
        peakRescueNudge: { itemName: "Spinach", hoursRemaining: 6 },
        onActPeakRescue: () => {},
        onResumeCook: () => {},
        onDismissCook: () => {},
        onCookPlanNight: () => {},
        onViewPlan: () => {},
        onDismissPlan: () => {},
      });

      const htmlResolved = ReactDOMServer.renderToStaticMarkup(elResolvedNext);
      assert.ok(htmlResolved.includes('data-testid="partner-vote-winner-banner"'));
      assert.equal(htmlResolved.includes('data-testid="household-partner-cooking-banner"'), false);
      assert.ok(htmlResolved.includes('data-testid="alert-hub-more-updates-btn"'));
      assert.ok(htmlResolved.includes("+2 more kitchen updates"));
    },
  );

  await t.test(
    "collapses non-urgent contextual pills behind toggle when primary active-cook hub is present",
    () => {
      const el = React.createElement(AlertHub, {
        activeCookData: { title: "Miso Glazed Salmon", stepNumber: 2 },
        activeFridgePlan: null,
        peakRescueNudge: { itemName: "Spinach", hoursRemaining: 6 },
        onActPeakRescue: () => {},
        onResumeCook: () => {},
        onDismissCook: () => {},
        onCookPlanNight: () => {},
        onViewPlan: () => {},
        onDismissPlan: () => {},
      });

      const html = ReactDOMServer.renderToStaticMarkup(el);
      assert.ok(html.includes('data-testid="active-cook-banner"'));
      assert.equal(
        html.includes('data-testid="peak-freshness-nudge-banner"'),
        false,
        "Non-urgent contextual banners must collapse when primary active cook hub is visible",
      );
      assert.ok(html.includes('data-testid="alert-hub-more-updates-btn"'));
    },
  );

  await t.test(
    "enforces strict 1-card cap when both incoming partner vote and active cook hub exist",
    () => {
      const voteSession = {
        voteId: "vote-cap",
        householdId: "hh-1",
        creatorUid: "uid-partner",
        creatorName: "Sam",
        optionA: {
          id: "opt-a",
          title: "Spicy Ramen",
          subtitle: "Quick",
          timeMinutes: 15,
          sinkSummary: "1 pot",
          cuisineTag: "Japanese",
        },
        optionB: {
          id: "opt-b",
          title: "Lemon Pasta",
          subtitle: "Bright",
          timeMinutes: 20,
          sinkSummary: "1 pan",
          cuisineTag: "Italian",
        },
        selectedOptionId: null,
        voterUid: null,
        voterPledgedDishes: false,
        votedAtMs: null,
        createdAtMs: Date.now(),
        expiresAtMs: Date.now() + 60_000,
      };

      const el = React.createElement(AlertHub, {
        activeCookData: { title: "Miso Glazed Salmon", stepNumber: 2 },
        activeFridgePlan: null,
        incomingPartnerVote: voteSession,
        onResumeCook: () => {},
        onDismissCook: () => {},
        onCookPlanNight: () => {},
        onViewPlan: () => {},
        onDismissPlan: () => {},
      });

      const html = ReactDOMServer.renderToStaticMarkup(el);
      assert.ok(html.includes('data-testid="partner-vote-incoming-banner"'));
      assert.equal(
        html.includes('data-testid="active-cook-banner"'),
        false,
        "Primary active cook card must tuck behind toggle so collapsed AlertHub shows strictly 1 card",
      );
      assert.ok(html.includes('data-testid="alert-hub-more-updates-btn"'));
      assert.ok(html.includes("+1 more kitchen update"));
    },
  );
});

// =============================================================================
// SUITE 2: Smart Category-Aware Presets Derivation
// =============================================================================
test("2. Smart Category-Aware Presets Derivation", async (t) => {
  await t.test("derives egg presets: 1 egg, 2 eggs, 4 eggs, 6 eggs", () => {
    const presetsEggs = getCategoryAwarePresets("Eggs");
    assert.ok(presetsEggs.includes("1 egg"));
    assert.ok(presetsEggs.includes("2 eggs"));
    assert.ok(presetsEggs.includes("4 eggs"));
    assert.ok(presetsEggs.includes("6 eggs"));

    const presetsSingleEgg = getCategoryAwarePresets("Egg");
    assert.ok(presetsSingleEgg.includes("1 egg"));
    assert.ok(presetsSingleEgg.includes("2 eggs"));
  });

  await t.test("derives liquid & dairy presets: 2 tbsp, 1/2 cup, 1 cup, 200g, 250ml, 1 can", () => {
    const milkPresets = getCategoryAwarePresets("Whole Milk");
    assert.ok(milkPresets.includes("2 tbsp"));
    assert.ok(milkPresets.includes("1/2 cup"));
    assert.ok(milkPresets.includes("1 cup"));
    assert.ok(milkPresets.includes("200g"));
    assert.ok(milkPresets.includes("250ml"));
    assert.ok(milkPresets.includes("1 can"));

    const creamPresets = getCategoryAwarePresets("Heavy Cream", "dairy");
    assert.ok(creamPresets.includes("200g"));
    assert.ok(creamPresets.includes("250ml"));

    const oilPresets = getCategoryAwarePresets("Olive Oil");
    assert.ok(oilPresets.includes("2 tbsp"));
    assert.ok(oilPresets.includes("1/2 cup"));
  });

  await t.test("derives protein presets: 150g, 250g, 350g, 500g, 1 lb", () => {
    const chickenPresets = getCategoryAwarePresets("Chicken Breast");
    assert.ok(chickenPresets.includes("150g"));
    assert.ok(chickenPresets.includes("250g"));
    assert.ok(chickenPresets.includes("350g"));
    assert.ok(chickenPresets.includes("500g"));
    assert.ok(chickenPresets.includes("1 lb"));

    const beefPresets = getCategoryAwarePresets("Ground Beef", "protein");
    assert.ok(beefPresets.includes("250g"));
    assert.ok(beefPresets.includes("500g"));

    const tofuPresets = getCategoryAwarePresets("Firm Tofu");
    assert.ok(tofuPresets.includes("250g"));
  });

  await t.test("derives produce/greens presets: 1 head, 1 bunch, 100g, 200g", () => {
    const spinachPresets = getCategoryAwarePresets("Spinach");
    assert.ok(spinachPresets.includes("1 bunch"));
    assert.ok(spinachPresets.includes("100g"));
    assert.ok(spinachPresets.includes("200g"));

    const broccoliPresets = getCategoryAwarePresets("Broccoli", "veggies");
    assert.ok(broccoliPresets.includes("1 head"));
    assert.ok(broccoliPresets.includes("1 bunch"));
  });

  await t.test("derives seasoning presets: pinch, to taste, 1 tsp, 1 tbsp", () => {
    const saltPresets = getCategoryAwarePresets("Kosher Salt");
    assert.ok(saltPresets.includes("pinch"));
    assert.ok(saltPresets.includes("to taste"));
    assert.ok(saltPresets.includes("1 tsp"));
    assert.ok(saltPresets.includes("1 tbsp"));

    const cuminPresets = getCategoryAwarePresets("Ground Cumin", "spice");
    assert.ok(cuminPresets.includes("pinch"));
    assert.ok(cuminPresets.includes("1 tsp"));
  });

  await t.test("derives carbs/grains presets: 100g, 200g, 250g, 500g, 1 cup", () => {
    const ricePresets = getCategoryAwarePresets("Jasmine Rice");
    assert.ok(ricePresets.includes("100g"));
    assert.ok(ricePresets.includes("200g"));
    assert.ok(ricePresets.includes("1 cup"));

    const pastaPresets = getCategoryAwarePresets("Spaghetti", "carbs");
    assert.ok(pastaPresets.includes("200g"));
    assert.ok(pastaPresets.includes("500g"));
  });

  await t.test(
    "prevents false-positive egg and butter collision presets in getCategoryAwarePresets",
    () => {
      // Egg Noodles must receive carbs presets, NOT egg presets
      const noodlePresets = getCategoryAwarePresets("Egg Noodles");
      assert.deepEqual(noodlePresets, [...CATEGORY_PRESETS.carbs_grains]);

      // Egg Plant must receive produce presets, NOT egg presets
      const eggplantPresets = getCategoryAwarePresets("Egg Plant");
      assert.deepEqual(eggplantPresets, [...CATEGORY_PRESETS.produce_greens]);

      // Butter Lettuce must receive produce presets, NOT liquid dairy presets
      const lettucePresets = getCategoryAwarePresets("Butter Lettuce");
      assert.deepEqual(lettucePresets, [...CATEGORY_PRESETS.produce_greens]);

      // Butter Beans must receive protein presets, NOT liquid dairy presets
      const beanPresets = getCategoryAwarePresets("Butter Beans");
      assert.deepEqual(beanPresets, [...CATEGORY_PRESETS.proteins]);

      // Items with category "staples" or "pantry" receive dairy & pantry presets
      const gheePresets = getCategoryAwarePresets("Ghee", "staples");
      assert.deepEqual(gheePresets, [...CATEGORY_PRESETS.liquids_dairy]);
    },
  );

  await t.test("falls back safely to COMMON_PRESETS for exotic or unclassified items", () => {
    const unknownPresets = getCategoryAwarePresets("Dragonfruit Extract");
    assert.deepEqual(unknownPresets, COMMON_PRESETS);
  });

  await t.test(
    "AmountEditorBanner renders bottom sheet with solid background and fade indicator",
    () => {
      const el = React.createElement(AmountEditorBanner, {
        isOpen: true,
        itemName: "Chicken Breast",
        category: "protein",
        onSave: () => {},
        onClose: () => {},
      });

      const html = ReactDOMServer.renderToStaticMarkup(el);

      // Bottom sheet dialog
      assert.ok(
        html.includes("fixed bottom-0 inset-x-0"),
        "Must be anchored to bottom of viewport",
      );
      assert.ok(html.includes("rounded-t-3xl"), "Must have top rounded corners for bottom sheet");
      assert.ok(
        html.includes("bg-card"),
        "Must have 100% solid background preventing text bleedthrough",
      );

      // Backdrop scrim
      assert.ok(html.includes("bg-black/60"), "Must render interactive backdrop scrim");
      assert.ok(html.includes("backdrop-blur-sm"), "Must render backdrop blur");

      // Horizontal scroll fade indicator
      assert.ok(
        html.includes("bg-gradient-to-l from-card to-transparent"),
        "Must render right-edge fade indicator gradient",
      );

      // Category-aware presets for chicken
      assert.ok(html.includes("150g"));
      assert.ok(html.includes("1 lb"));
    },
  );
});

// =============================================================================
// SUITE 3: Pantry Category Grouping & Count Aggregation
// =============================================================================
test("3. Pantry Category Grouping & Count Aggregation", async (t) => {
  await t.test("getIngredientPantryCategory maps items into 4 core categories", () => {
    // Proteins
    assert.equal(getIngredientPantryCategory("Chicken Breast"), "protein");
    assert.equal(getIngredientPantryCategory("Ground Beef"), "protein");
    assert.equal(getIngredientPantryCategory("Eggs"), "protein");
    assert.equal(getIngredientPantryCategory("Salmon"), "protein");
    assert.equal(getIngredientPantryCategory("Tofu"), "protein");
    assert.equal(getIngredientPantryCategory("Black Beans"), "protein");

    // Veggies & Greens
    assert.equal(getIngredientPantryCategory("Garlic"), "veggies");
    assert.equal(getIngredientPantryCategory("Spinach"), "veggies");
    assert.equal(getIngredientPantryCategory("Onion"), "veggies");
    assert.equal(getIngredientPantryCategory("Bell Pepper"), "veggies");
    assert.equal(getIngredientPantryCategory("Broccoli"), "veggies");

    // Carbs & Grains
    assert.equal(getIngredientPantryCategory("Rice"), "carbs");
    assert.equal(getIngredientPantryCategory("Pasta"), "carbs");
    assert.equal(getIngredientPantryCategory("Potatoes"), "carbs");
    assert.equal(getIngredientPantryCategory("Bread"), "carbs");
    assert.equal(getIngredientPantryCategory("Oats"), "carbs");

    // Dairy & Pantry
    assert.equal(getIngredientPantryCategory("Butter"), "staples");
    assert.equal(getIngredientPantryCategory("Cheese"), "staples");
    assert.equal(getIngredientPantryCategory("Heavy Cream"), "staples");
    assert.equal(getIngredientPantryCategory("Olive Oil"), "staples");
    assert.equal(getIngredientPantryCategory("Soy Sauce"), "staples");
  });

  await t.test("prevents produce and staple collisions during categorization", () => {
    assert.equal(
      getIngredientPantryCategory("eggplant"),
      "veggies",
      "eggplant is veggie, not protein",
    );
    assert.equal(getIngredientPantryCategory("sweet potato"), "carbs", "sweet potato is carb");
    assert.equal(
      getIngredientPantryCategory("cauliflower rice"),
      "veggies",
      "cauliflower rice is veggie",
    );
    assert.equal(
      getIngredientPantryCategory("butter lettuce"),
      "veggies",
      "butter lettuce is veggie",
    );
  });

  await t.test("groupPantryItemsByCategory partitions items and tracks original indices", () => {
    const pantry: PantryItem[] = [
      { name: "Chicken Breast", amount: "400g" }, // index 0 (protein)
      { name: "Garlic", amount: "3 cloves" }, // index 1 (veggies)
      { name: "Jasmine Rice", amount: "200g" }, // index 2 (carbs)
      { name: "Olive Oil", amount: "2 tbsp" }, // index 3 (staples)
      { name: "Eggs", amount: "4 pcs" }, // index 4 (protein)
      { name: "Spinach", amount: "100g" }, // index 5 (veggies)
    ];

    const groups = groupPantryItemsByCategory(pantry);

    assert.equal(groups.protein.length, 2);
    assert.equal(groups.protein[0]!.item.name, "Chicken Breast");
    assert.equal(groups.protein[0]!.index, 0);
    assert.equal(groups.protein[1]!.item.name, "Eggs");
    assert.equal(groups.protein[1]!.index, 4);

    assert.equal(groups.veggies.length, 2);
    assert.equal(groups.veggies[0]!.item.name, "Garlic");
    assert.equal(groups.veggies[0]!.index, 1);
    assert.equal(groups.veggies[1]!.item.name, "Spinach");
    assert.equal(groups.veggies[1]!.index, 5);

    assert.equal(groups.carbs.length, 1);
    assert.equal(groups.carbs[0]!.item.name, "Jasmine Rice");
    assert.equal(groups.carbs[0]!.index, 2);

    assert.equal(groups.staples.length, 1);
    assert.equal(groups.staples[0]!.item.name, "Olive Oil");
    assert.equal(groups.staples[0]!.index, 3);

    // Sum of all items in groups must equal total items
    const totalPartitioned =
      groups.protein.length + groups.veggies.length + groups.carbs.length + groups.staples.length;
    assert.equal(totalPartitioned, pantry.length);
  });

  await t.test("empty pantry produces empty arrays for all 4 categories", () => {
    const groups = groupPantryItemsByCategory([]);
    assert.deepEqual(groups, {
      protein: [],
      veggies: [],
      carbs: [],
      staples: [],
    });
  });
});

// =============================================================================
// SUITE 4: Spoken Fractional Quantity Intake & Natural Language Normalization
// =============================================================================
test("4. Spoken Fractional Quantity Intake & Normalization", async (t) => {
  await t.test(
    "extractSpokenQuantityAndIngredient parses fractional cups without preposition corruption",
    () => {
      // "half a cup of milk"
      const halfCup = extractSpokenQuantityAndIngredient("half a cup of milk");
      assert.equal(halfCup.amount, "1/2 cup");
      assert.equal(halfCup.name, "milk");

      // "quarter cup of olive oil"
      const quarterCup = extractSpokenQuantityAndIngredient("quarter cup of olive oil");
      assert.equal(quarterCup.amount, "1/4 cup");
      assert.equal(quarterCup.name, "olive oil");

      // "three quarters cup of flour"
      const threeQuarters = extractSpokenQuantityAndIngredient("three quarters cup of flour");
      assert.equal(threeQuarters.amount, "3/4 cup");
      assert.equal(threeQuarters.name, "flour");

      // "1/3 cup of sugar"
      const oneThird = extractSpokenQuantityAndIngredient("1/3 cup of sugar");
      assert.equal(oneThird.amount, "1/3 cup");
      assert.equal(oneThird.name, "sugar");
    },
  );

  await t.test(
    "extractSpokenQuantityAndIngredient parses spoken counts and colloquial phrases",
    () => {
      // "a couple of eggs"
      const coupleEggs = extractSpokenQuantityAndIngredient("a couple of eggs");
      assert.equal(coupleEggs.amount, "2");
      assert.equal(coupleEggs.name, "eggs");

      // "a pinch of salt"
      const pinchSalt = extractSpokenQuantityAndIngredient("a pinch of salt");
      assert.equal(pinchSalt.amount, "pinch");
      assert.equal(pinchSalt.name, "salt");

      // "a handful of spinach"
      const handfulSpinach = extractSpokenQuantityAndIngredient("a handful of spinach");
      assert.equal(handfulSpinach.amount, "1 handful");
      assert.equal(handfulSpinach.name, "spinach");

      // "half an onion"
      const halfOnion = extractSpokenQuantityAndIngredient("half an onion");
      assert.equal(halfOnion.amount, "1/2");
      assert.equal(halfOnion.name, "onion");

      // "two tablespoons of soy sauce"
      const tbspSauce = extractSpokenQuantityAndIngredient("two tablespoons of soy sauce");
      assert.equal(tbspSauce.amount, "2 tbsp");
      assert.equal(tbspSauce.name, "soy sauce");
    },
  );

  await t.test(
    "extractSpokenQuantityAndIngredient parses metric weights and container counts cleanly",
    () => {
      // "300g chicken breast"
      const chicken = extractSpokenQuantityAndIngredient("300g chicken breast");
      assert.equal(chicken.amount, "300g");
      assert.equal(chicken.name, "chicken breast");

      // "1 can black beans"
      const beans = extractSpokenQuantityAndIngredient("1 can black beans");
      assert.equal(beans.amount, "1");
      assert.equal(beans.name, "black beans");

      // "a can of black beans"
      const canBeans = extractSpokenQuantityAndIngredient("a can of black beans");
      assert.equal(canBeans.amount, "1");
      assert.equal(canBeans.name, "black beans");

      // "two cans of diced tomatoes"
      const cansTomatoes = extractSpokenQuantityAndIngredient("two cans of diced tomatoes");
      assert.equal(cansTomatoes.amount, "2");
      assert.equal(cansTomatoes.name, "diced tomatoes");

      // "a bunch of spinach"
      const bunch = extractSpokenQuantityAndIngredient("a bunch of spinach");
      assert.equal(bunch.amount, "1 bunch");
      assert.equal(bunch.name, "spinach");

      // "a head of broccoli"
      const head = extractSpokenQuantityAndIngredient("a head of broccoli");
      assert.equal(head.amount, "1 head");
      assert.equal(head.name, "broccoli");
    },
  );

  await t.test(
    "extractSpokenQuantityAndIngredient parses Unicode vulgar fractions seamlessly",
    () => {
      // "½ cup of milk"
      const halfCup = extractSpokenQuantityAndIngredient("½ cup of milk");
      assert.equal(halfCup.amount, "1/2 cup");
      assert.equal(halfCup.name, "milk");

      // "¼ cup olive oil"
      const quarterCup = extractSpokenQuantityAndIngredient("¼ cup olive oil");
      assert.equal(quarterCup.amount, "1/4 cup");
      assert.equal(quarterCup.name, "olive oil");

      // "¾ cup sugar"
      const threeQuarters = extractSpokenQuantityAndIngredient("¾ cup sugar");
      assert.equal(threeQuarters.amount, "3/4 cup");
      assert.equal(threeQuarters.name, "sugar");

      // "½ onion"
      const halfOnion = extractSpokenQuantityAndIngredient("½ onion");
      assert.equal(halfOnion.amount, "1/2");
      assert.equal(halfOnion.name, "onion");

      // "1 ½ cups flour"
      const mixedVulgar = extractSpokenQuantityAndIngredient("1 ½ cups flour");
      assert.equal(mixedVulgar.amount, "1 1/2 cups");
      assert.equal(mixedVulgar.name, "flour");
    },
  );

  await t.test(
    "extractSpokenQuantityAndIngredient parses spoken whole cups, half spoons, and mixed fractions",
    () => {
      // "a cup of milk"
      const aCup = extractSpokenQuantityAndIngredient("a cup of milk");
      assert.equal(aCup.amount, "1 cup");
      assert.equal(aCup.name, "milk");

      // "one cup of milk"
      const oneCup = extractSpokenQuantityAndIngredient("one cup of milk");
      assert.equal(oneCup.amount, "1 cup");
      assert.equal(oneCup.name, "milk");

      // "two cups of flour"
      const twoCups = extractSpokenQuantityAndIngredient("two cups of flour");
      assert.equal(twoCups.amount, "2 cups");
      assert.equal(twoCups.name, "flour");

      // "one and a half cups of milk"
      const mixedCups = extractSpokenQuantityAndIngredient("one and a half cups of milk");
      assert.equal(mixedCups.amount, "1 1/2 cups");
      assert.equal(mixedCups.name, "milk");

      // "half a tablespoon of soy sauce"
      const halfTbsp = extractSpokenQuantityAndIngredient("half a tablespoon of soy sauce");
      assert.equal(halfTbsp.amount, "1/2 tbsp");
      assert.equal(halfTbsp.name, "soy sauce");

      // "half a teaspoon of salt"
      const halfTsp = extractSpokenQuantityAndIngredient("half a teaspoon of salt");
      assert.equal(halfTsp.amount, "1/2 tsp");
      assert.equal(halfTsp.name, "salt");
    },
  );

  await t.test(
    "parseVoiceTranscriptLocally parses full utterance into clean ingredients with correct core categories",
    () => {
      const transcript = "half a cup of milk, a couple of eggs, 300g chicken breast";
      const items = parseVoiceTranscriptLocally(transcript);

      assert.equal(items.length, 3);

      const milk = items.find((i) => i.name === "Milk");
      assert.ok(milk, "Milk must be present");
      assert.equal(milk.amount, "1/2 cup");
      assert.equal(milk.category, "Dairy & Pantry");

      const eggs = items.find((i) => i.name === "Eggs" || i.name === "Egg");
      assert.ok(eggs, "Eggs must be present");
      assert.equal(eggs.amount, "2");
      assert.equal(eggs.category, "Proteins");

      const chicken = items.find((i) => i.name === "Chicken Breast");
      assert.ok(chicken, "Chicken Breast must be present");
      assert.equal(chicken.amount, "300g");
      assert.equal(chicken.category, "Proteins");
    },
  );

  await t.test(
    "inferPantryCoreCategory assigns to one of the 4 core kitchen categories with collision safety",
    () => {
      assert.equal(inferPantryCoreCategory("Eggs"), "Proteins");
      assert.equal(inferPantryCoreCategory("Milk"), "Dairy & Pantry");
      assert.equal(inferPantryCoreCategory("Chicken Breast"), "Proteins");
      assert.equal(inferPantryCoreCategory("Spinach"), "Veggies & Greens");
      assert.equal(inferPantryCoreCategory("Rice"), "Carbs & Grains");
      assert.equal(inferPantryCoreCategory("Olive Oil"), "Dairy & Pantry");

      // Collision safety
      assert.equal(inferPantryCoreCategory("Egg Noodles"), "Carbs & Grains");
      assert.equal(inferPantryCoreCategory("Egg Plant"), "Veggies & Greens");
      assert.equal(inferPantryCoreCategory("Butter Lettuce"), "Veggies & Greens");
      assert.equal(inferPantryCoreCategory("Butter Beans"), "Proteins");
    },
  );
});
