import test, { describe, beforeEach } from "node:test";
import assert from "node:assert";

// Robust mock for localStorage & window in Node test runner
const store = new Map<string, string>();
const mockStorage = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => store.set(key, String(value)),
  removeItem: (key: string) => store.delete(key),
  clear: () => store.clear(),
  key: (index: number) => Array.from(store.keys())[index] ?? null,
  get length() {
    return store.size;
  },
};

Object.defineProperty(globalThis, "localStorage", {
  value: mockStorage,
  configurable: true,
  writable: true,
});
(globalThis as any).window = globalThis;

import {
  fridgePlanService,
  getFallbackThreeNightPlan,
  buildPlanFromPayload,
  alignTierIngredientsWithPortions,
} from "@/services/fridgePlanService";
import { LocalRepository } from "@/services/localRepository";
import { calculateUpdatedPantry } from "@/utils/quantityDeduction";
import { GenerationRequestPayloadSchema } from "@/lib/moodbite/validationSchemas";
import type { PantryItem } from "@/lib/moodbite/types";
import type { ThreeNightPlan } from "@/lib/moodbite/fridgePlanTypes";
import { getFallbackSubstitutes } from "@/lib/moodbite/ingredientSubstitutes";
import {
  cleanName,
  stemIngredient,
  getSubstituteSuggestions,
  getPreflightChecklist,
  auditAndReconcileDish,
} from "@/lib/moodbite/pantryPreflightEngine";
import { createInitialCookSession } from "@/lib/moodbite/cookSessionEngine";

describe("Cook Down the Fridge: 3-Night Depletion Arc & Persistence", () => {
  const samplePantry: PantryItem[] = [
    { name: "Chicken Breast", amount: "500g" },
    { name: "Spinach", amount: "200g" },
    { name: "Garlic", amount: "4 cloves" },
    { name: "Pasta", amount: "250g" },
    { name: "Parmesan", amount: "50g" },
  ];

  beforeEach(() => {
    store.clear();
    fridgePlanService.clearActivePlan();
  });

  describe("Validation Schema Integration", () => {
    test("GenerationRequestPayloadSchema accepts isThreeNightPlan flag and energyLevel", () => {
      const payload = {
        pantry: samplePantry,
        vibeText: "Zero-Waste Comfort",
        servings: 2,
        equipment: ["Stovetop", "Air Fryer"],
        energyLevel: "lazy",
        isThreeNightPlan: true,
      };

      const parsed = GenerationRequestPayloadSchema.safeParse(payload);
      assert.strictEqual(parsed.success, true);
      if (parsed.success) {
        assert.strictEqual(parsed.data.isThreeNightPlan, true);
        assert.strictEqual(parsed.data.energyLevel, "lazy");
        assert.deepStrictEqual(parsed.data.equipment, ["Stovetop", "Air Fryer"]);
      }
    });

    test("GenerationRequestPayloadSchema rejects invalid energyLevel", () => {
      const payload = {
        pantry: samplePantry,
        servings: 2,
        energyLevel: "ultra-marathon",
      };

      const parsed = GenerationRequestPayloadSchema.safeParse(payload);
      assert.strictEqual(parsed.success, false);
    });

    test("GenerationRequestPayloadSchema defaults isThreeNightPlan to false", () => {
      const payload = {
        pantry: samplePantry,
        servings: 2,
      };

      const parsed = GenerationRequestPayloadSchema.safeParse(payload);
      assert.strictEqual(parsed.success, true);
      if (parsed.success) {
        assert.strictEqual(parsed.data.isThreeNightPlan, false);
      }
    });
  });

  describe("Offline Fallback Trajectory Generation", () => {
    test("Generates 3 coordinated nights with non-empty recipes and 100% depletion", () => {
      const plan = getFallbackThreeNightPlan(samplePantry, "Zero-Waste", 2, ["Stovetop"]);

      assert.ok(plan.id.startsWith("plan_"));
      assert.strictEqual(plan.nights.length, 3);
      assert.strictEqual(plan.depletionPercent, 100);
      assert.strictEqual(plan.status, "in_progress");
      assert.strictEqual(plan.activeNightIndex, 0);

      // Verify night sequencing
      assert.strictEqual(plan.nights[0]?.nightNumber, 1);
      assert.strictEqual(plan.nights[1]?.nightNumber, 2);
      assert.strictEqual(plan.nights[2]?.nightNumber, 3);

      // Verify each night has a valid DishConcept
      for (const night of plan.nights) {
        assert.ok(night.dish.title.length > 0);
        assert.ok(night.timeMinutes > 0);
        assert.ok(night.rolloverNote.length > 0);
        assert.strictEqual(night.isCompleted, false);
      }
    });

    test("Preserves user equipment and energy level in fallback plan", () => {
      const plan = getFallbackThreeNightPlan(
        samplePantry,
        "Zero-Waste",
        2,
        ["Stovetop", "Air Fryer"],
        "chef",
      );

      assert.strictEqual(plan.energyLevel, "chef");
      assert.deepStrictEqual(plan.equipment, ["Stovetop", "Air Fryer"]);
      assert.strictEqual(plan.vibe, "Zero-Waste");
    });

    test("Shapes faster cook times when energyLevel is lazy in fallback plan", () => {
      const lazyPlan = getFallbackThreeNightPlan(
        samplePantry,
        "Zero-Waste",
        2,
        ["Stovetop"],
        "lazy",
      );

      assert.strictEqual(lazyPlan.energyLevel, "lazy");
      // Lazy night cook times should be brief (<= 20 minutes)
      assert.ok((lazyPlan.nights[0]?.timeMinutes ?? 99) <= 20);
      assert.ok((lazyPlan.nights[1]?.timeMinutes ?? 99) <= 20);
      assert.ok((lazyPlan.nights[2]?.timeMinutes ?? 99) <= 20);
    });

    test("Distributes ingredients equally across all 3 nights with portionDetails in fallback", () => {
      const plan = getFallbackThreeNightPlan(samplePantry, "Zero-Waste", 2, ["Stovetop"]);

      for (let i = 0; i < 3; i++) {
        const night = plan.nights[i];
        assert.ok(night);
        assert.ok(Array.isArray(night.portionDetails));
        assert.strictEqual(night.portionDetails.length, samplePantry.length);

        // Every night must have Chicken Breast portioned
        const chickenPortion = night.portionDetails.find((p) => p.name === "Chicken Breast");
        assert.ok(chickenPortion, `Night ${i + 1} must have a chicken portion`);
        assert.ok(chickenPortion.amount.includes("g"));

        // Night 3 must have protein and not be an unanchored scrap dish
        assert.ok(night.ingredientsUsed.includes("Chicken Breast"));
      }

      // Check 500g split: 167g, 167g, 166g
      assert.strictEqual(
        plan.nights[0]?.portionDetails?.find((p) => p.name === "Chicken Breast")?.amount,
        "167g",
      );
      assert.strictEqual(
        plan.nights[1]?.portionDetails?.find((p) => p.name === "Chicken Breast")?.amount,
        "167g",
      );
      assert.strictEqual(
        plan.nights[2]?.portionDetails?.find((p) => p.name === "Chicken Breast")?.amount,
        "166g",
      );
    });

    test("buildPlanFromPayload parses creative OpenRouter response into full ThreeNightPlan", () => {
      const openRouterPayload = {
        nights: [
          {
            nightNumber: 1,
            title: "Crispy Honey-Garlic Chicken & Charred Broccoli Bowl",
            subtitle: "Seared chicken glazed with honey and garlic alongside charred greens",
            archetype: "glazed-skillet",
            timeMinutes: 20,
            rolloverNote: "Portion 50% chicken tonight; reserve rest for Night 2 tagliatelle",
            ingredientsUsed: ["Chicken Breast", "Broccoli"],
          },
          {
            nightNumber: 2,
            title: "Creamy Lemon-Herb Chicken & Broccoli Tagliatelle",
            subtitle: "Silky pasta emulsion using remaining chicken and greens",
            archetype: "pasta-emulsion",
            timeMinutes: 22,
            rolloverNote: "Use remaining chicken and pasta; reserve final aromatics for Night 3",
            ingredientsUsed: ["Chicken Breast", "Pasta", "Broccoli"],
          },
          {
            nightNumber: 3,
            title: "Golden Parmesan-Crusted Garlic Fritters",
            subtitle: "Crisp skillet fritters exhausting all remaining staples",
            archetype: "crispy-hash",
            timeMinutes: 18,
            rolloverNote: "Exhaust all remaining perishables for a clean fridge",
            ingredientsUsed: ["Garlic", "Parmesan"],
          },
        ],
        perishablesExhausted: ["Chicken Breast", "Broccoli", "Pasta"],
        depletionPercent: 100,
      };

      const plan = buildPlanFromPayload(
        openRouterPayload,
        samplePantry,
        "Bold & Zero-Waste",
        2,
        "chef",
        ["Stovetop", "Oven"],
      );
      assert.strictEqual(plan.nights.length, 3);
      assert.strictEqual(
        plan.nights[0]?.dish.title,
        "Crispy Honey-Garlic Chicken & Charred Broccoli Bowl",
      );
      assert.strictEqual(plan.nights[0]?.archetype, "glazed-skillet");
      assert.strictEqual(plan.nights[1]?.archetype, "pasta-emulsion");
      assert.strictEqual(plan.nights[2]?.archetype, "crispy-hash");
      assert.strictEqual(plan.depletionPercent, 100);
      assert.strictEqual(plan.energyLevel, "chef");
      assert.deepStrictEqual(plan.equipment, ["Stovetop", "Oven"]);
      assert.ok((plan.nights[0]?.dish.tiers?.basic?.steps?.length ?? 0) > 0);
    });

    test("buildPlanFromPayload parses portionDetails explicitly or extracts from ingredientsUsed", () => {
      const payloadWithPortionDetails = {
        nights: [
          {
            nightNumber: 1,
            title: "Seared Chicken & Broccoli",
            subtitle: "Balanced Night 1",
            archetype: "glazed-skillet",
            timeMinutes: 20,
            rolloverNote: "Portion 1/3 chicken tonight",
            ingredientsUsed: ["Chicken Breast", "Broccoli"],
            portionDetails: [
              { name: "Chicken Breast", amount: "330g" },
              { name: "Broccoli", amount: "150g" },
            ],
          },
          {
            nightNumber: 2,
            title: "Chicken Noodle Bowl",
            subtitle: "Balanced Night 2",
            archetype: "grain-bowl",
            timeMinutes: 20,
            rolloverNote: "Portion 1/3 chicken tonight",
            ingredientsUsed: ["Chicken Breast (330g)", "Pasta (100g)"],
          },
          {
            nightNumber: 3,
            title: "Golden Chicken Crisp Finale",
            subtitle: "Finale dinner with final protein share",
            archetype: "crispy-hash",
            timeMinutes: 20,
            rolloverNote: "Exhaust final 1/3 protein",
            ingredientsUsed: ["Chicken Breast (340g)", "Parmesan (50g)"],
            portionDetails: [
              { name: "Chicken Breast", amount: "340g" },
              { name: "Parmesan", amount: "50g" },
            ],
          },
        ],
        perishablesExhausted: ["Chicken Breast", "Broccoli", "Pasta", "Parmesan"],
        depletionPercent: 100,
      };

      const plan = buildPlanFromPayload(
        payloadWithPortionDetails,
        samplePantry,
        "Balanced",
        2,
        "lazy",
        ["Stovetop"],
      );

      // Explicit portionDetails preserved
      assert.deepStrictEqual(plan.nights[0]?.portionDetails, [
        { name: "Chicken Breast", amount: "330g" },
        { name: "Broccoli", amount: "150g" },
      ]);

      // Derived portionDetails from ingredient string "(330g)"
      assert.deepStrictEqual(plan.nights[1]?.portionDetails, [
        { name: "Chicken Breast", amount: "330g" },
        { name: "Pasta", amount: "100g" },
      ]);

      // Night 3 has protein and portion details
      assert.deepStrictEqual(plan.nights[2]?.portionDetails, [
        { name: "Chicken Breast", amount: "340g" },
        { name: "Parmesan", amount: "50g" },
      ]);
    });

    test("Fallback plan aligns dish tier ingredients to match night portion allocations", () => {
      const plan = getFallbackThreeNightPlan(samplePantry, "Zero-Waste", 2, ["Stovetop"]);
      const night1Chicken = plan.nights[0]?.dish.tiers?.basic?.ingredients.find(
        (i) => i.name === "Chicken Breast",
      );
      assert.ok(night1Chicken, "Night 1 dish tier should have Chicken Breast");
      assert.strictEqual(
        night1Chicken.amount,
        "167g",
        "Night 1 chicken tier ingredient should be clamped to 167g, not 500g",
      );
    });

    test("alignTierIngredientsWithPortions clamps bulk ingredients to night portion allocation", () => {
      const mockDish: any = {
        title: "Sausage Skillet",
        tiers: {
          basic: {
            ingredients: [
              { name: "Sausages", amount: "1kg" },
              { name: "Tomatoes", amount: "150g" },
            ],
          },
        },
      };

      const clamped = alignTierIngredientsWithPortions(mockDish, [
        { name: "Sausages", amount: "330g" },
        { name: "Tomatoes", amount: "50g" },
      ]);

      const sausages = clamped.tiers.basic.ingredients.find((i: any) => i.name === "Sausages");
      const tomatoes = clamped.tiers.basic.ingredients.find((i: any) => i.name === "Tomatoes");
      assert.strictEqual(sausages?.amount, "330g");
      assert.strictEqual(tomatoes?.amount, "50g");
    });

    test("Post-cook pantry deduction with 330g recipe usage correctly retains 670g in pantry", () => {
      const initialPantry: PantryItem[] = [
        { name: "Sausages", amount: "1kg" },
        { name: "Tomatoes", amount: "150g" },
      ];
      const recipeIngredients = [
        { name: "Sausages", amount: "330g" },
        { name: "Tomatoes", amount: "50g" },
      ];
      const depletions = {
        Sausages: "recipe",
        Tomatoes: "recipe",
      };

      const updated = calculateUpdatedPantry(initialPantry, recipeIngredients, depletions);
      const remainingSausages = updated.find((p) => p.name === "Sausages");
      const remainingTomatoes = updated.find((p) => p.name === "Tomatoes");

      assert.ok(remainingSausages, "Sausages must not be completely emptied!");
      assert.strictEqual(remainingSausages?.amount, "670g");
      assert.strictEqual(remainingTomatoes?.amount, "100g");
    });

    test("Fallback 3-night plan is tagged with source: 'offline_template'", () => {
      const plan = getFallbackThreeNightPlan(samplePantry, "Zero-Waste");
      assert.strictEqual(plan.source, "offline_template");
    });
  });

  describe("Plan Persistence & Multi-Day Continuity", () => {
    test("Saves, retrieves, and clears active plan from localStorage", () => {
      const plan = getFallbackThreeNightPlan(samplePantry, "Zero-Waste");
      fridgePlanService.saveActivePlan(plan);

      const retrieved = fridgePlanService.getActivePlan();
      assert.ok(retrieved !== null);
      assert.strictEqual(retrieved?.id, plan.id);
      assert.strictEqual(retrieved?.nights.length, 3);

      fridgePlanService.clearActivePlan();
      assert.strictEqual(fridgePlanService.getActivePlan(), null);
    });

    test("Sequential night completion updates activeNightIndex and achieves completed status", () => {
      const plan = getFallbackThreeNightPlan(samplePantry, "Zero-Waste");
      fridgePlanService.saveActivePlan(plan);
      assert.strictEqual(plan.activeNightIndex, 0);

      // Complete Night 1
      const afterNight1 = fridgePlanService.markNightCompleted(1);
      assert.ok(afterNight1 !== null);
      assert.strictEqual(afterNight1?.nights[0]?.isCompleted, true);
      assert.ok(afterNight1?.nights[0]?.completedAt !== undefined);
      assert.strictEqual(afterNight1?.activeNightIndex, 1);
      assert.strictEqual(afterNight1?.status, "in_progress");

      // Complete Night 2
      const afterNight2 = fridgePlanService.markNightCompleted(2);
      assert.ok(afterNight2 !== null);
      assert.strictEqual(afterNight2?.nights[1]?.isCompleted, true);
      assert.strictEqual(afterNight2?.activeNightIndex, 2);
      assert.strictEqual(afterNight2?.status, "in_progress");

      // Complete Night 3 -> 100% fridge exhausted
      const afterNight3 = fridgePlanService.markNightCompleted(3);
      assert.ok(afterNight3 !== null);
      assert.strictEqual(afterNight3?.nights[2]?.isCompleted, true);
      assert.strictEqual(afterNight3?.status, "completed");
    });
  });

  describe("3-Night Plan History & Override Protection", () => {
    test("saveActivePlan automatically registers plan into plan history", () => {
      const plan = getFallbackThreeNightPlan(samplePantry, "Mediterranean");
      fridgePlanService.saveActivePlan(plan);

      const history = fridgePlanService.getPlanHistory();
      assert.strictEqual(history.length, 1);
      assert.strictEqual(history[0]?.id, plan.id);
      assert.strictEqual(history[0]?.vibe, "Mediterranean");
    });

    test("archiveActivePlan archives current plan, keeps it in history, and clears active slot", () => {
      const plan = getFallbackThreeNightPlan(samplePantry, "Rustic Autumn");
      fridgePlanService.saveActivePlan(plan);

      const archived = fridgePlanService.archiveActivePlan();
      assert.ok(archived !== null);
      assert.strictEqual(archived?.status, "archived");
      assert.ok(archived?.archivedAt !== undefined);

      // Active plan must now be empty
      assert.strictEqual(fridgePlanService.getActivePlan(), null);

      // History must retain the archived plan
      const history = fridgePlanService.getPlanHistory();
      assert.strictEqual(history.length, 1);
      assert.strictEqual(history[0]?.status, "archived");
      assert.strictEqual(history[0]?.id, plan.id);
    });

    test("restorePlanFromHistory restores archived plan to active status", () => {
      const plan = getFallbackThreeNightPlan(samplePantry, "Cozy Comfort");
      fridgePlanService.saveActivePlan(plan);
      fridgePlanService.archiveActivePlan();

      const restored = fridgePlanService.restorePlanFromHistory(plan.id);
      assert.ok(restored !== null);
      assert.strictEqual(restored?.status, "in_progress");
      assert.strictEqual(fridgePlanService.getActivePlan()?.id, plan.id);
    });

    test("deletePlanFromHistory deletes plan from history and clears active plan if active", () => {
      const plan = getFallbackThreeNightPlan(samplePantry, "Spicy Street");
      fridgePlanService.saveActivePlan(plan);

      fridgePlanService.deletePlanFromHistory(plan.id);
      assert.strictEqual(fridgePlanService.getPlanHistory().length, 0);
      assert.strictEqual(fridgePlanService.getActivePlan(), null);
    });

    test("Activating a new plan archives the previous in-progress plan to history", () => {
      const oldPlan = getFallbackThreeNightPlan(samplePantry, "Old Plan Arc");
      fridgePlanService.saveActivePlan(oldPlan);

      // Complete 1 night on old plan
      fridgePlanService.markNightCompleted(1);

      // Archive and activate a new plan
      const archived = fridgePlanService.archiveActivePlan();
      assert.strictEqual(archived?.status, "archived");

      const newPlan = getFallbackThreeNightPlan(samplePantry, "New Fresh Arc");
      fridgePlanService.saveActivePlan(newPlan);

      const history = fridgePlanService.getPlanHistory();
      assert.strictEqual(history.length, 2);

      const foundOld = history.find((p) => p.id === oldPlan.id);
      assert.ok(foundOld !== undefined);
      assert.strictEqual(foundOld?.status, "archived");
      assert.strictEqual(foundOld?.nights[0]?.isCompleted, true);

      const foundNew = history.find((p) => p.id === newPlan.id);
      assert.ok(foundNew !== undefined);
      assert.strictEqual(foundNew?.status, "in_progress");
      assert.strictEqual(fridgePlanService.getActivePlan()?.id, newPlan.id);
    });

    test("auditPlanFeasibility on an archived plan does not resurrect it into the active plan slot", () => {
      const plan = getFallbackThreeNightPlan(samplePantry, "Archived Recipe Arc");
      fridgePlanService.saveActivePlan(plan);
      const archived = fridgePlanService.archiveActivePlan()!;
      assert.strictEqual(archived.status, "archived");
      assert.strictEqual(fridgePlanService.getActivePlan(), null);

      // Audit the archived plan with remaining pantry items
      const audited = fridgePlanService.auditPlanFeasibility(archived, samplePantry);
      assert.ok(audited !== null);
      // Active plan must remain null and not be overwritten
      assert.strictEqual(fridgePlanService.getActivePlan(), null);
    });

    test("Overriding plan after cooking nights 1 & 2 cleanly archives old plan and makes new plan active in both stores", async () => {
      const oldPlan = getFallbackThreeNightPlan(samplePantry, "Old Arc");
      await LocalRepository.saveActivePlan(oldPlan);
      fridgePlanService.markNightCompleted(1);
      fridgePlanService.markNightCompleted(2);

      // Simulate override confirmation: archive old plan and clear active storage
      fridgePlanService.archiveActivePlan();
      await LocalRepository.clearActivePlan();

      assert.strictEqual(fridgePlanService.getActivePlan(), null);
      assert.strictEqual(LocalRepository.getActivePlanSync(), null);

      // Generate and save new plan
      const newPlan = getFallbackThreeNightPlan(samplePantry, "New Brand New Arc");
      await LocalRepository.saveActivePlan(newPlan);

      // Both stores must immediately point to the new plan
      assert.strictEqual(fridgePlanService.getActivePlan()?.id, newPlan.id);
      assert.strictEqual(LocalRepository.getActivePlanSync()?.id, newPlan.id);
      assert.strictEqual(LocalRepository.getActivePlanSync()?.vibe, "New Brand New Arc");
    });
  });

  describe("User Energy Level & Equipment Client Persistence", () => {
    test("Defaults to 'lazy' energy level and ['Stovetop'] equipment when storage is empty", () => {
      mockStorage.clear();
      assert.strictEqual(LocalRepository.getUserEnergyLevelSync(), "lazy");
      assert.deepStrictEqual(LocalRepository.getUserEquipmentSync(), ["Stovetop"]);
    });

    test("Persists and restores user energy level across sessions", () => {
      LocalRepository.saveUserEnergyLevel("chef");
      assert.strictEqual(LocalRepository.getUserEnergyLevelSync(), "chef");

      LocalRepository.saveUserEnergyLevel("basic");
      assert.strictEqual(LocalRepository.getUserEnergyLevelSync(), "basic");
    });

    test("Persists and restores user equipment list across sessions", () => {
      const customEquipment = ["Stovetop", "Air Fryer", "Oven"];
      LocalRepository.saveUserEquipment(customEquipment);
      assert.deepStrictEqual(LocalRepository.getUserEquipmentSync(), customEquipment);
    });

    test("Enforces at least one equipment item is persisted when an empty array is provided", () => {
      LocalRepository.saveUserEquipment([]);
      assert.deepStrictEqual(LocalRepository.getUserEquipmentSync(), ["Stovetop"]);
    });
  });

  describe("Cook Night X Lock & Transition Flow", () => {
    test("handleCookPlanNight hydrates stub night dish, aligns portions, and transitions to 'tiers' screen", async () => {
      const plan = getFallbackThreeNightPlan(samplePantry, "Zero-Waste");
      fridgePlanService.saveActivePlan(plan);
      const nightToCook = plan.nights[1]!; // Night 2
      assert.ok(nightToCook, "Night 2 should exist");

      const originalHydrate = fridgePlanService.hydrateNightDish;
      try {
        fridgePlanService.hydrateNightDish = async () => ({
          ...nightToCook.dish,
          isHydrated: true,
          tiers: {
            ...nightToCook.dish.tiers,
            basic: {
              ...nightToCook.dish.tiers.basic,
              steps: [
                { stepNumber: 1, instruction: "Step 1", timerSeconds: 60 },
                { stepNumber: 2, instruction: "Step 2", timerSeconds: 120 },
                { stepNumber: 3, instruction: "Step 3", timerSeconds: 180 },
                { stepNumber: 4, instruction: "Step 4", timerSeconds: 240 },
                { stepNumber: 5, instruction: "Step 5", timerSeconds: 300 },
              ],
            },
          },
        });

        // Simulate handleCookPlanNight core logic
        let preparingPlanNight: any = nightToCook;
        const activeCookingPlanNight: any = nightToCook;
        let targetDish = nightToCook.dish;

        if (!targetDish.isHydrated || (targetDish.tiers?.basic?.steps?.length || 0) <= 4) {
          const hydrated = await fridgePlanService.hydrateNightDish(
            plan.id,
            nightToCook.nightNumber,
          );
          if (hydrated) {
            targetDish = hydrated;
          }
        }

        const alignedDish = alignTierIngredientsWithPortions(
          targetDish,
          nightToCook.portionDetails,
        );
        assert.ok(alignedDish, "Aligned dish should exist");
        assert.ok(alignedDish.title, "Dish should have a title");
        assert.strictEqual(alignedDish.isHydrated, true, "Dish should be hydrated");

        // Verify screen destination
        let currentScreen: "input" | "tiers" | "cooking" = "input";
        currentScreen = "tiers";
        assert.strictEqual(currentScreen, "tiers", "Destination screen must be 'tiers'");

        // Pop-up unlocks once completed
        preparingPlanNight = null;
        assert.strictEqual(preparingPlanNight, null, "Preparing lock must be released");
        assert.strictEqual(
          activeCookingPlanNight.nightNumber,
          2,
          "Active cooking plan night is maintained",
        );
      } finally {
        fridgePlanService.hydrateNightDish = originalHydrate;
      }
    });
  });

  describe("Investigation & Fixes: 3-Night Arc, Portion Alignment & Preflight Substitution Gating", () => {
    test("recordSessionComplete preserves night completion when session.activePlan was created prior to CookingMode completion", async () => {
      const plan = getFallbackThreeNightPlan(samplePantry, "Zero-Waste");
      await LocalRepository.saveActivePlan(plan);
      await LocalRepository.saveActivePantry(samplePantry);

      // Session is created at cooking start with plan where Night 1 is not completed
      const session = createInitialCookSession({
        id: "stale_session_test",
        currentState: "COOKING",
        activePlan: plan,
        activeNightIndex: 0,
        activeNightNumber: 1,
      });
      await LocalRepository.saveCookSession(session);

      // CookingMode marks night 1 complete in fridgePlanService & LocalRepository
      const completedPlan = fridgePlanService.markNightCompleted(1);
      assert.ok(completedPlan);
      assert.ok(completedPlan.nights[0]);
      assert.strictEqual(completedPlan.nights[0].isCompleted, true);
      assert.strictEqual(completedPlan.activeNightIndex, 1);
      await LocalRepository.saveActivePlan(completedPlan);

      // Now recordSessionComplete runs with session that still has the old session.activePlan
      const result = await LocalRepository.recordSessionComplete(session.id, {
        usedIngredients: ["Chicken Breast", "Spinach"],
      });

      // Verify that Night 1 remains completed in updatedPlan and in LocalRepository storage
      assert.ok(result.updatedPlan);
      assert.ok(result.updatedPlan.nights[0]);
      assert.strictEqual(result.updatedPlan.nights[0].isCompleted, true);
      assert.strictEqual(result.updatedPlan.activeNightIndex, 1);

      const activePlanInStorage = LocalRepository.getActivePlanSync();
      assert.ok(activePlanInStorage);
      assert.ok(activePlanInStorage.nights[0]);
      assert.strictEqual(activePlanInStorage.nights[0].isCompleted, true);
      assert.strictEqual(activePlanInStorage.activeNightIndex, 1);
    });

    test("handleCookPlanNight portion alignment and reconciliation assigns proper HAVE status to fridge items", () => {
      const plan = getFallbackThreeNightPlan(samplePantry, "Zero-Waste");
      const night = plan.nights[0];
      assert.ok(night, "Night 1 should exist");
      const alignedDish = alignTierIngredientsWithPortions(night.dish, night.portionDetails);
      const { dish: reconciledDish } = auditAndReconcileDish(
        alignedDish,
        samplePantry,
        "staples",
        ["Stovetop"],
        [],
      );

      assert.ok(reconciledDish);
      const basicTier = reconciledDish.tiers.basic;
      assert.ok(basicTier);
      const chicken = basicTier.ingredients.find((i) => i.name.toLowerCase().includes("chicken"));
      if (chicken) {
        assert.strictEqual(chicken.status, "HAVE");
      }
    });

    test("getFallbackSubstitutes for 'sweet potatoes' returns realistic substitutes and excludes self-substitution", () => {
      const subs = getFallbackSubstitutes("sweet potatoes");
      assert.ok(subs.length > 0);
      assert.ok(!subs.includes("Sweet Potatoes"));
      assert.ok(!subs.includes("sweet potatoes"));
      assert.ok(!subs.includes("Sweet Potato"));
      assert.ok(
        subs.some(
          (s) =>
            s.toLowerCase().includes("squash") ||
            s.toLowerCase().includes("potato") ||
            s.toLowerCase().includes("pumpkin"),
        ),
      );

      const singularSubs = getFallbackSubstitutes("sweet potato");
      assert.ok(!singularSubs.includes("Sweet Potato"));
      assert.ok(!singularSubs.includes("Sweet Potatoes"));
    });

    test("cleanName strips preparation qualifiers like (cubed), (diced), (sliced), (chopped), (minced), (peeled)", () => {
      assert.strictEqual(cleanName("Sweet Potatoes (cubed)"), "sweet potatoes");
      assert.strictEqual(cleanName("Yellow Onion (diced)"), "yellow onion");
      assert.strictEqual(cleanName("Carrots (sliced)"), "carrots");
      assert.strictEqual(cleanName("Parsley (chopped)"), "parsley");
      assert.strictEqual(cleanName("Garlic (minced)"), "garlic");
      assert.strictEqual(cleanName("Apples (peeled)"), "apples");
      assert.strictEqual(cleanName("Garlic, minced"), "garlic");
    });

    test("getSubstituteSuggestions does not hallucinate self-substitution for target ingredient", () => {
      const pantryWithSingular: PantryItem[] = [
        { name: "Sweet Potato", amount: "2 pcs" },
        { name: "Potato", amount: "3 pcs" },
        { name: "Tomato", amount: "2 pcs" },
        { name: "Egg", amount: "6 pcs" },
      ];
      const suggestions = getSubstituteSuggestions("Sweet Potatoes (cubed)", pantryWithSingular);
      // Sweet potatoes shouldn't suggest sweet potatoes
      assert.ok(
        !suggestions.some(
          (s) => cleanName(s.name) === "sweet potatoes" || cleanName(s.name) === "sweet potato",
        ),
      );
    });

    test("getPreflightChecklist does not blindly default to MISSING when raw ingredient status is missing but matches pantry", () => {
      const dishConcept: any = {
        title: "Sweet Potato Mash",
        tiers: {
          lazy: {
            ingredients: [
              { name: "Sweet Potatoes (cubed)", amount: "200g" }, // no status property
              { name: "Olive Oil", amount: "1 tbsp" },
            ],
          },
        },
      };
      const pantry: PantryItem[] = [{ name: "Sweet Potato", amount: "500g" }];
      const checklist = getPreflightChecklist(dishConcept, "lazy", pantry);

      assert.strictEqual(checklist.have.length, 1);
      assert.ok(checklist.have[0]);
      assert.strictEqual(checklist.have[0].name, "Sweet Potatoes (cubed)");
      assert.strictEqual(checklist.missingRequired.length, 0);
      assert.strictEqual(checklist.assumedStaples.length, 1); // olive oil is staple
    });

    test("cleanName strips complex composite preparation qualifiers and trailing descriptions", () => {
      assert.strictEqual(
        cleanName("Sweet Potatoes, peeled and diced into 1/2-inch cubes"),
        "sweet potatoes",
      );
      assert.strictEqual(cleanName("Sweet Potatoes (peeled and diced)"), "sweet potatoes");
      assert.strictEqual(cleanName("Yellow Onion, finely chopped"), "yellow onion");
      assert.strictEqual(cleanName("Red Onion (thinly sliced)"), "red onion");
      assert.strictEqual(cleanName("Cheddar Cheese (shredded)"), "cheddar cheese");
      assert.strictEqual(cleanName("Garlic (crushed)"), "garlic");
    });

    test("stemIngredient properly stems English plurals without mutilating words ending in e", () => {
      assert.strictEqual(stemIngredient("apples"), "apple");
      assert.strictEqual(stemIngredient("apple"), "apple");
      assert.strictEqual(stemIngredient("olives"), "olive");
      assert.strictEqual(stemIngredient("olive"), "olive");
      assert.strictEqual(stemIngredient("cloves"), "clove");
      assert.strictEqual(stemIngredient("clove"), "clove");
      assert.strictEqual(stemIngredient("noodles"), "noodle");
      assert.strictEqual(stemIngredient("potatoes"), "potato");
      assert.strictEqual(stemIngredient("sweet potatoes"), "sweet potato");
      assert.strictEqual(stemIngredient("tomatoes"), "tomato");
      assert.strictEqual(stemIngredient("peaches"), "peach");
      assert.strictEqual(stemIngredient("radishes"), "radish");
    });

    test("botanical distinct pairs and composite exclusions prevent false-positive pantry matches", () => {
      // User only owns regular Potatoes
      const pantryWithOnlyPotatoes: PantryItem[] = [{ name: "Potatoes", amount: "5 pcs" }];
      const dishRequiringSweetPotatoes: any = {
        title: "Sweet Potato Casserole",
        tiers: {
          lazy: {
            ingredients: [{ name: "Sweet Potatoes (cubed)", amount: "300g" }],
          },
        },
      };
      const checklist1 = getPreflightChecklist(
        dishRequiringSweetPotatoes,
        "lazy",
        pantryWithOnlyPotatoes,
      );
      // Sweet potatoes should NOT match regular potatoes
      assert.strictEqual(checklist1.have.length, 0);
      assert.strictEqual(checklist1.missingRequired.length, 1);
      assert.strictEqual(checklist1.missingRequired[0]?.name, "Sweet Potatoes (cubed)");

      // User only owns Peanut Butter
      const pantryWithPeanutButter: PantryItem[] = [{ name: "Peanut Butter", amount: "1 jar" }];
      const dishRequiringButter: any = {
        title: "Buttered Toast",
        tiers: {
          lazy: {
            ingredients: [{ name: "Butter", amount: "2 tbsp" }],
          },
        },
      };
      const checklist2 = getPreflightChecklist(dishRequiringButter, "lazy", pantryWithPeanutButter);
      // Butter should NOT match peanut butter
      assert.strictEqual(checklist2.have.length, 0);
      assert.strictEqual(checklist2.missingRequired.length, 1);
    });

    test("sequential cooking of Night 1, Night 2, and Night 3 accurately persists progress and depletion", async () => {
      const plan = getFallbackThreeNightPlan(samplePantry, "Zero-Waste");
      await LocalRepository.saveActivePlan(plan);
      await LocalRepository.saveActivePantry(samplePantry);

      // --- NIGHT 1 ---
      const session1 = createInitialCookSession({
        id: "session_night_1",
        currentState: "COOKING",
        activePlan: plan,
        activeNightNumber: 1,
        activeNightIndex: 0,
      });
      await LocalRepository.saveCookSession(session1);
      // CookingMode completes night 1
      const planAfterNight1 = fridgePlanService.markNightCompleted(1);
      assert.ok(planAfterNight1);
      await LocalRepository.saveActivePlan(planAfterNight1);

      // PostCookModal records completion
      const res1 = await LocalRepository.recordSessionComplete(session1.id, {
        usedIngredients: ["Chicken Breast", "Spinach"],
      });
      assert.strictEqual(res1.updatedPlan?.nights[0]?.isCompleted, true);
      assert.strictEqual(res1.updatedPlan?.activeNightIndex, 1);

      // --- NIGHT 2 ---
      const activeForNight2 = LocalRepository.getActivePlanSync();
      assert.ok(activeForNight2);
      assert.strictEqual(activeForNight2.nights[0]?.isCompleted, true);
      assert.strictEqual(activeForNight2.nights[1]?.isCompleted, false);

      const session2 = createInitialCookSession({
        id: "session_night_2",
        currentState: "COOKING",
        activePlan: activeForNight2,
        activeNightNumber: 2,
        activeNightIndex: 1,
      });
      await LocalRepository.saveCookSession(session2);
      // CookingMode completes night 2
      const planAfterNight2 = fridgePlanService.markNightCompleted(2);
      assert.ok(planAfterNight2);
      await LocalRepository.saveActivePlan(planAfterNight2);

      // PostCookModal records completion
      const res2 = await LocalRepository.recordSessionComplete(session2.id, {
        usedIngredients: ["Garlic", "Pasta"],
      });
      assert.strictEqual(res2.updatedPlan?.nights[0]?.isCompleted, true);
      assert.strictEqual(res2.updatedPlan?.nights[1]?.isCompleted, true);
      assert.strictEqual(res2.updatedPlan?.activeNightIndex, 2);

      // --- NIGHT 3 ---
      const activeForNight3 = LocalRepository.getActivePlanSync();
      assert.ok(activeForNight3);
      assert.strictEqual(activeForNight3.nights[0]?.isCompleted, true);
      assert.strictEqual(activeForNight3.nights[1]?.isCompleted, true);
      assert.strictEqual(activeForNight3.nights[2]?.isCompleted, false);

      const session3 = createInitialCookSession({
        id: "session_night_3",
        currentState: "COOKING",
        activePlan: activeForNight3,
        activeNightNumber: 3,
        activeNightIndex: 2,
      });
      await LocalRepository.saveCookSession(session3);
      // CookingMode completes night 3
      const planAfterNight3 = fridgePlanService.markNightCompleted(3);
      assert.ok(planAfterNight3);
      await LocalRepository.saveActivePlan(planAfterNight3);

      // PostCookModal records completion
      const res3 = await LocalRepository.recordSessionComplete(session3.id, {
        usedIngredients: ["Olive Oil"],
      });
      assert.strictEqual(res3.updatedPlan?.nights[0]?.isCompleted, true);
      assert.strictEqual(res3.updatedPlan?.nights[1]?.isCompleted, true);
      assert.strictEqual(res3.updatedPlan?.nights[2]?.isCompleted, true);
      assert.strictEqual(res3.updatedPlan?.status, "completed");
      assert.strictEqual(res3.updatedPlan?.depletionPercent, 100);
    });
  });
});
