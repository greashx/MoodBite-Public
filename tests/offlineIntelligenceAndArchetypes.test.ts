import { test, describe, beforeEach, afterEach } from "node:test";
import assert from "node:assert";
import { generatePantryAwareFallback } from "../src/lib/moodbite/engine";
import { generateDish, generateAlternates } from "../src/services/recipeService";
import { auditAndReconcileDish } from "../src/lib/moodbite/pantryPreflightEngine";
import { setPreferences } from "../src/services/storageService";
import type { PantryItem, GenerationRequestParams } from "../src/lib/moodbite/types";

describe("Offline Intelligence & Archetype Improvements", () => {
  // --------------------------------------------------------------------------
  // 1. Dedicated Egg-Only Carb-Free Archetype
  // --------------------------------------------------------------------------
  describe("1. Egg-Only Pantry Carb-Free Archetype", () => {
    test("Egg-only pantry generates a valid frittata/skillet without 'Carb Base'", () => {
      const eggPantry: PantryItem[] = [{ name: "Eggs", amount: "4" }];
      const dish = generatePantryAwareFallback(eggPantry, 2, ["1 Pan"], "strict", "Any / Auto");

      assert.ok(dish, "Must return a dish");
      assert.ok(
        dish.archetype === "frittata" || dish.archetype === "skillet-omelet",
        `Expected frittata or skillet-omelet archetype, got: ${dish.archetype}`,
      );
      assert.strictEqual(
        dish.title.toLowerCase().includes("carb base"),
        false,
        `Title should not include 'Carb Base': ${dish.title}`,
      );
      assert.ok(
        dish.title.toLowerCase().includes("frittata") ||
          dish.title.toLowerCase().includes("omelet"),
        `Title should reflect egg archetype: ${dish.title}`,
      );

      // Verify zero starches/carbs across all tiers
      (["lazy", "basic", "chef"] as const).forEach((tierKey) => {
        const tier = dish.tiers[tierKey];
        assert.ok(tier, `Must have ${tierKey} tier`);

        const ingNames = tier.ingredients.map((i) => i.name.toLowerCase());
        assert.strictEqual(
          ingNames.some(
            (n) => n.includes("carb base") || n.includes("rice") || n.includes("pasta"),
          ),
          false,
          `${tierKey} tier ingredients must not contain carb base or starches`,
        );
        assert.strictEqual(
          ingNames.some((n) => n.includes("vegetable")),
          false,
          `${tierKey} tier ingredients must not contain phantom 'Vegetable'`,
        );

        // Verify steps don't reference phantom ingredients or unreplaced placeholders
        tier.steps.forEach((s) => {
          assert.strictEqual(
            s.instruction.includes("{{"),
            false,
            `Step ${s.stepNumber} must not contain unresolved placeholders: ${s.instruction}`,
          );
          assert.strictEqual(
            s.instruction.toLowerCase().includes("carb base"),
            false,
            `Step ${s.stepNumber} must not reference Carb Base: ${s.instruction}`,
          );
        });
      });

      // Strict Preflight Check: Egg-only pantry must NOT trigger STRICT MODE BLOCKED false alarm
      const { preflight } = auditAndReconcileDish(dish, eggPantry, "strict", ["1 Pan"]);
      assert.strictEqual(
        preflight.unverifiedMissing.some((m) => m.toLowerCase().includes("carb")),
        false,
        "Preflight must not report missing Carb Base",
      );
      assert.strictEqual(
        preflight.unverifiedMissing.some((m) => m.toLowerCase().includes("vegetable")),
        false,
        "Preflight must not report missing Vegetable",
      );
      assert.strictEqual(
        preflight.status,
        "PASS",
        `Egg-only pantry with staples must PASS preflight, got status: ${preflight.status} (reasons: ${preflight.reasons.join(", ")})`,
      );
    });

    test("Single 'Egg' singular pantry also routes to frittata archetype without phantom items", () => {
      const eggPantry: PantryItem[] = [{ name: "Egg", amount: "2" }];
      const dish = generatePantryAwareFallback(eggPantry, 1, ["1 Pan"], "strict", "Any / Auto");

      assert.ok(dish.archetype === "frittata" || dish.archetype === "skillet-omelet");
      const lazyNames = dish.tiers.lazy.ingredients.map((i) => i.name.toLowerCase());
      assert.strictEqual(
        lazyNames.some((n) => n.includes("carb")),
        false,
      );
    });

    test("Egg-only pantry with cuisineFilter = 'Homestyle' routes to frittata archetype, never Homestyle Toss or al dente eggs", () => {
      const eggPantry: PantryItem[] = [{ name: "Eggs", amount: "4" }];
      const dish = generatePantryAwareFallback(eggPantry, 2, ["1 Pan"], "strict", "Homestyle");

      assert.ok(dish.archetype === "frittata" || dish.archetype === "skillet-omelet");
      assert.strictEqual(
        dish.title.toLowerCase().includes("toss"),
        false,
        "Must not route to Homestyle Toss",
      );
      assert.ok(
        dish.title.toLowerCase().includes("frittata") ||
          dish.title.toLowerCase().includes("omelet"),
      );

      // Verify no step tells the user to boil eggs al dente or sauté eggs in 3 stages
      const allSteps = [
        ...dish.tiers.lazy.steps,
        ...dish.tiers.basic.steps,
        ...dish.tiers.chef.steps,
      ];
      assert.strictEqual(
        allSteps.some((s) => s.instruction.toLowerCase().includes("al dente")),
        false,
        "No egg step should say al dente",
      );
    });

    test("Multi-word egg phrasing (Pasture-Raised Brown Organic Eggs) routes correctly to egg frittata", () => {
      const eggPantry: PantryItem[] = [{ name: "Pasture-Raised Brown Organic Eggs", amount: "6" }];
      const dish = generatePantryAwareFallback(eggPantry, 2, ["1 Pan"], "strict", "Any / Auto");

      assert.ok(dish.archetype === "frittata" || dish.archetype === "skillet-omelet");
      assert.ok(dish.title.includes("Pasture-Raised Brown Organic Eggs"));
    });

    test("Produce collision guard: Eggplant pantry does NOT route to frittata or treat eggplant as eggs", () => {
      const eggplantPantry: PantryItem[] = [{ name: "Eggplant", amount: "1" }];
      const dish = generatePantryAwareFallback(
        eggplantPantry,
        2,
        ["1 Pan"],
        "strict",
        "Any / Auto",
      );

      assert.notStrictEqual(
        dish.archetype,
        "frittata",
        "Eggplant must never route to frittata archetype",
      );
      assert.notStrictEqual(
        dish.archetype,
        "skillet-omelet",
        "Eggplant must never route to skillet-omelet archetype",
      );
      assert.strictEqual(dish.title.toLowerCase().includes("frittata"), false);
      assert.strictEqual(dish.title.toLowerCase().includes("omelet"), false);
    });

    test("Produce collision guard: Egg Noodles pantry does NOT route to frittata, recognized as carb", () => {
      const noodlesPantry: PantryItem[] = [{ name: "Egg Noodles", amount: "250g" }];
      const dish = generatePantryAwareFallback(noodlesPantry, 2, ["1 Pan"], "strict", "Any / Auto");

      assert.notStrictEqual(dish.archetype, "frittata", "Egg noodles must never route to frittata");
      assert.notStrictEqual(
        dish.archetype,
        "skillet-omelet",
        "Egg noodles must never route to skillet-omelet",
      );
    });
  });

  // --------------------------------------------------------------------------
  // 2. Single-Protein & Protein-Only Carb-Free Archetype
  // --------------------------------------------------------------------------
  describe("2. Single-Protein & Protein-Only Archetype", () => {
    test("Single-protein pantry (Chicken Breast) generates without phantom ingredients", () => {
      const chickenPantry: PantryItem[] = [{ name: "Chicken Breast", amount: "300g" }];
      const dish = generatePantryAwareFallback(chickenPantry, 2, ["1 Pan"], "strict", "Any / Auto");

      assert.ok(dish, "Must return a dish");
      assert.strictEqual(
        dish.archetype,
        "pan-sear",
        "Single protein should route to pan-sear skillet archetype",
      );
      assert.strictEqual(
        dish.title.toLowerCase().includes("carb base"),
        false,
        `Title must not include 'Carb Base': ${dish.title}`,
      );
      assert.strictEqual(
        dish.title.toLowerCase().includes("vegetable"),
        false,
        `Title must not include 'Vegetable': ${dish.title}`,
      );
      assert.ok(
        /pan-seared chicken breast/i.test(dish.title),
        `Expected Pan-Seared Chicken Breast Skillet, got: ${dish.title}`,
      );
      assert.strictEqual(
        dish.title.includes("Chicken Breast & Chicken Breast"),
        false,
        "Title must not duplicate protein",
      );

      // Verify all tiers have zero phantom ingredients
      (["lazy", "basic", "chef"] as const).forEach((tierKey) => {
        const tier = dish.tiers[tierKey];
        const ingNames = tier.ingredients.map((i) => i.name.toLowerCase());
        assert.strictEqual(
          ingNames.some((n) => n.includes("carb base")),
          false,
          `${tierKey} must not have Carb Base`,
        );
        assert.strictEqual(
          ingNames.some((n) => n.includes("vegetable")),
          false,
          `${tierKey} must not have Vegetable`,
        );

        // Verify ingredient statuses: only real pantry item is HAVE
        const proteinIng = tier.ingredients.find((i) => i.name === "Chicken Breast");
        assert.ok(proteinIng, "Must have Chicken Breast in ingredients");
        assert.strictEqual(proteinIng?.status, "HAVE");

        // Verify steps contain no unreplaced placeholders
        tier.steps.forEach((s) => {
          assert.strictEqual(s.instruction.includes("{{"), false);
          assert.strictEqual(s.instruction.toLowerCase().includes("carb base"), false);
          assert.strictEqual(s.instruction.toLowerCase().includes("vegetable"), false);
        });
      });

      // Strict Preflight Check: Single protein must PASS preflight with zero unverified missing
      const { preflight } = auditAndReconcileDish(dish, chickenPantry, "strict", ["1 Pan"]);
      assert.strictEqual(
        preflight.unverifiedMissing.length,
        0,
        `Preflight must have 0 unverified missing, got: ${preflight.unverifiedMissing.join(", ")}`,
      );
      assert.strictEqual(preflight.status, "PASS", `Expected PASS, got ${preflight.status}`);
    });

    test("Single seafood protein (Salmon Fillet) generates valid pan-sear without phantom starches", () => {
      const salmonPantry: PantryItem[] = [{ name: "Salmon Fillet", amount: "250g" }];
      const dish = generatePantryAwareFallback(salmonPantry, 2, ["1 Pan"], "strict", "Any / Auto");

      assert.strictEqual(dish.archetype, "pan-sear");
      assert.ok(dish.title.includes("Salmon Fillet"));
      const lazyIngs = dish.tiers.lazy.ingredients.map((i) => i.name.toLowerCase());
      assert.strictEqual(
        lazyIngs.some((n) => n.includes("carb base")),
        false,
      );
      assert.strictEqual(
        lazyIngs.some((n) => n.includes("vegetable")),
        false,
      );

      const { preflight } = auditAndReconcileDish(dish, salmonPantry, "strict", ["1 Pan"]);
      assert.strictEqual(preflight.status, "PASS");
    });

    test("Multi-protein pantry without carb (Chicken + Beef) does not designate meat as 'Carb Base'", () => {
      const multiMeatPantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Ground Beef", amount: "250g" },
      ];
      const dish = generatePantryAwareFallback(
        multiMeatPantry,
        2,
        ["1 Pan"],
        "strict",
        "Any / Auto",
      );

      assert.strictEqual(dish.archetype, "pan-sear");
      const lazyIngs = dish.tiers.lazy.ingredients.map((i) => i.name.toLowerCase());
      assert.strictEqual(
        lazyIngs.some((n) => n.includes("carb base")),
        false,
        "Must not generate Carb Base",
      );
    });

    test("Single-protein pantry with cuisineFilter = 'Asian' preserves cuisine without phantom veg or duplicate titles", () => {
      const chickenPantry: PantryItem[] = [{ name: "Chicken Breast", amount: "300g" }];
      const dish = generatePantryAwareFallback(chickenPantry, 2, ["1 Pan"], "strict", "Asian");

      assert.strictEqual(dish.archetype, "pan-sear");
      assert.strictEqual(dish.cuisineTag?.toLowerCase(), "asian");
      assert.strictEqual(
        dish.title.includes("Chicken Breast & Chicken Breast"),
        false,
        "Must not duplicate protein in title",
      );
      const lazyIngs = dish.tiers.lazy.ingredients.map((i) => i.name.toLowerCase());
      assert.strictEqual(
        lazyIngs.some((n) => n.includes("carb base") || n.includes("vegetable")),
        false,
      );
    });
  });

  // --------------------------------------------------------------------------
  // 3. Upfront Equipment Filtering & Cuisine Preservation
  // --------------------------------------------------------------------------
  describe("3. Upfront Equipment Filtering & Cuisine Preservation", () => {
    test("Equipment filtering preserves selected cuisine (Asian cuisine with 1 Pan cookware matches an Asian stovetop template, not Homestyle Toss)", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Broccoli", amount: "200g" },
      ];

      // User has 1 Pan cookware and selected Asian cuisine
      const dish = generatePantryAwareFallback(pantry, 2, ["1 Pan"], "staples", "Asian");

      assert.strictEqual(
        dish.cuisineTag?.toLowerCase(),
        "asian",
        `Expected cuisineTag 'Asian', got: ${dish.cuisineTag}`,
      );
      assert.strictEqual(
        dish.title.toLowerCase().includes("homestyle toss"),
        false,
        `Must NOT wipe cuisine to Homestyle Toss. Got title: ${dish.title}`,
      );
      assert.ok(
        dish.title.toLowerCase().includes("stir-fry") || dish.title.toLowerCase().includes("asian"),
        `Expected Asian stir-fry title, got: ${dish.title}`,
      );

      // Verify cookware feasibility: all tiers use 1 skillet / pan, no Oven
      (["lazy", "basic", "chef"] as const).forEach((tierKey) => {
        const tier = dish.tiers[tierKey];
        assert.ok(
          !tier.equipment.some((eq) => eq.toLowerCase().includes("oven")),
          `${tierKey} must not require Oven when user has 1 Pan`,
        );
      });
    });

    test("Preserves Mediterranean cuisine with 1 Pan cookware without Oven override", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Tomato", amount: "200g" },
      ];

      const dish = generatePantryAwareFallback(pantry, 2, ["1 Pan"], "staples", "Mediterranean");

      assert.strictEqual(
        dish.cuisineTag?.toLowerCase(),
        "mediterranean",
        `Expected Mediterranean cuisine, got: ${dish.cuisineTag}`,
      );
      assert.strictEqual(
        dish.title.toLowerCase().includes("homestyle toss"),
        false,
        "Must not wipe Mediterranean cuisine to Homestyle Toss",
      );
    });

    test("Templates requiring Oven are excluded when user cookware lacks Oven", () => {
      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "300g" },
        { name: "Rice", amount: "200g" },
      ];

      const dish = generatePantryAwareFallback(pantry, 2, ["1 Pan"], "staples", "Any / Auto");
      assert.ok(dish);

      // Neither lazy nor chef tiers should mandate Oven
      const allEquipment = [
        ...dish.tiers.lazy.equipment,
        ...dish.tiers.basic.equipment,
        ...dish.tiers.chef.equipment,
      ];
      assert.strictEqual(
        allEquipment.some((eq) => eq.toLowerCase().includes("oven")),
        false,
        "No tier should require Oven when user specified 1 Pan",
      );
    });
  });

  // --------------------------------------------------------------------------
  // 4. True Client Offline Fallback & Error Recovery in recipeService
  // --------------------------------------------------------------------------
  describe("4. True Client Offline Fallback & Error Recovery in recipeService", () => {
    const originalFetch = globalThis.fetch;
    const originalNavigator = globalThis.navigator;

    beforeEach(() => {
      setPreferences({ forceOfflineMode: false });
    });

    afterEach(() => {
      globalThis.fetch = originalFetch;
      try {
        Object.defineProperty(globalThis, "navigator", {
          value: originalNavigator,
          configurable: true,
          writable: true,
        });
      } catch {
        // ignore in non-configurable environments
      }
      setPreferences({ forceOfflineMode: false });
    });

    test("Immediate local generation when prefs.forceOfflineMode is true without issuing HTTP fetch", async () => {
      let fetchCalled = false;
      globalThis.fetch = (async () => {
        fetchCalled = true;
        throw new Error("HTTP fetch should not be called in forceOfflineMode!");
      }) as any;

      setPreferences({ forceOfflineMode: true });

      const params: GenerationRequestParams = {
        pantry: [{ name: "Eggs", amount: "4" }],
        vibeText: "Quick breakfast",
        vibeAttributes: {},
        servings: 2,
        strictness: "strict",
        equipment: ["1 Pan"],
      };

      const result = await generateDish(params);

      assert.strictEqual(
        fetchCalled,
        false,
        "HTTP fetch must NOT be issued when forceOfflineMode is true",
      );
      assert.ok(result, "Dish must be generated");
      assert.strictEqual(result.source, "offline_template");
      assert.strictEqual(result.provenance, "offline_archetype");
      assert.ok(result.archetype === "frittata" || result.archetype === "skillet-omelet");
    });

    test("Immediate local generation when navigator.onLine is false without issuing HTTP fetch", async () => {
      let fetchCalled = false;
      globalThis.fetch = (async () => {
        fetchCalled = true;
        throw new Error("HTTP fetch should not be called when navigator.onLine is false!");
      }) as any;

      try {
        Object.defineProperty(globalThis, "navigator", {
          value: { onLine: false },
          configurable: true,
          writable: true,
        });
      } catch {
        // ignore
      }

      const params: GenerationRequestParams = {
        pantry: [{ name: "Chicken Breast", amount: "300g" }],
        vibeText: "Hearty dinner",
        vibeAttributes: {},
        servings: 2,
        strictness: "strict",
        equipment: ["1 Pan"],
      };

      const result = await generateDish(params);

      assert.strictEqual(
        fetchCalled,
        false,
        "HTTP fetch must NOT be issued when navigator is offline",
      );
      assert.ok(result);
      assert.strictEqual(result.source, "offline_template");
      assert.strictEqual(result.archetype, "pan-sear");
    });

    test("Gracefully recovers with local fallback when fetch throws network error (TypeError: Failed to fetch)", async () => {
      globalThis.fetch = (async () => {
        throw new TypeError("Failed to fetch");
      }) as any;

      try {
        Object.defineProperty(globalThis, "navigator", {
          value: { onLine: true },
          configurable: true,
          writable: true,
        });
      } catch {
        // ignore
      }

      const params: GenerationRequestParams = {
        pantry: [{ name: "Eggs", amount: "4" }],
        vibeText: "Comfort food",
        vibeAttributes: {},
        servings: 2,
        strictness: "strict",
        equipment: ["1 Pan"],
      };

      const result = await generateDish(params);

      assert.ok(result, "Should recover gracefully and return fallback dish");
      assert.strictEqual(result.source, "offline_template");
      assert.ok(result.archetype === "frittata" || result.archetype === "skillet-omelet");
      assert.strictEqual(result.preflight?.status, "PASS");
    });

    test("Gracefully recovers with local fallback when fetch throws NetworkError", async () => {
      globalThis.fetch = (async () => {
        throw new Error("NetworkError: Connection refused");
      }) as any;

      try {
        Object.defineProperty(globalThis, "navigator", {
          value: { onLine: true },
          configurable: true,
          writable: true,
        });
      } catch {
        // ignore
      }

      const params: GenerationRequestParams = {
        pantry: [{ name: "Chicken Breast", amount: "300g" }],
        vibeText: "Savory meal",
        vibeAttributes: {},
        servings: 2,
        strictness: "strict",
        equipment: ["1 Pan"],
      };

      const result = await generateDish(params);

      assert.ok(result);
      assert.strictEqual(result.source, "offline_template");
      assert.strictEqual(result.archetype, "pan-sear");
    });

    test("AbortError is properly rethrown and not swallowed by offline fallback", async () => {
      globalThis.fetch = (async () => {
        const abortErr = new Error("The operation was aborted");
        abortErr.name = "AbortError";
        throw abortErr;
      }) as any;

      const params: GenerationRequestParams = {
        pantry: [{ name: "Chicken Breast", amount: "300g" }],
        vibeText: "Savory meal",
        vibeAttributes: {},
        servings: 2,
        strictness: "strict",
        equipment: ["1 Pan"],
      };

      await assert.rejects(
        async () => {
          await generateDish(params);
        },
        (err: any) => {
          assert.strictEqual(err.name, "AbortError");
          return true;
        },
        "AbortError must be rethrown",
      );
    });

    test("generateAlternates in offline mode generates 2 local alternates without calling fetch", async () => {
      let fetchCalled = false;
      globalThis.fetch = (async () => {
        fetchCalled = true;
        throw new Error("HTTP fetch should not be called in forceOfflineMode!");
      }) as any;

      setPreferences({ forceOfflineMode: true });

      const params: GenerationRequestParams = {
        pantry: [
          { name: "Chicken Breast", amount: "300g" },
          { name: "Broccoli", amount: "200g" },
        ],
        vibeText: "Quick dinner",
        vibeAttributes: {},
        servings: 2,
        strictness: "staples",
        equipment: ["1 Pan"],
      };

      const alternates = await generateAlternates(params, "Primary Dish Title");

      assert.strictEqual(fetchCalled, false, "HTTP fetch must NOT be issued");
      assert.strictEqual(alternates.length, 2, "Must return 2 alternate concepts");
      assert.ok(alternates[0] && alternates[1], "Both alternates must exist");
      assert.notStrictEqual(
        alternates[0]?.title,
        alternates[1]?.title,
        "Alternates must be distinct",
      );
      assert.strictEqual(alternates[0]?.source, "offline_template");
      assert.strictEqual(alternates[1]?.source, "offline_template");
    });

    test("generateAlternates recovers gracefully with offline alternates when fetch throws NetworkError", async () => {
      globalThis.fetch = (async () => {
        throw new TypeError("Failed to fetch");
      }) as any;

      try {
        Object.defineProperty(globalThis, "navigator", {
          value: { onLine: true },
          configurable: true,
          writable: true,
        });
      } catch {
        // ignore
      }

      const params: GenerationRequestParams = {
        pantry: [
          { name: "Chicken Breast", amount: "300g" },
          { name: "Broccoli", amount: "200g" },
        ],
        vibeText: "Quick dinner",
        vibeAttributes: {},
        servings: 2,
        strictness: "staples",
        equipment: ["1 Pan"],
      };

      const alternates = await generateAlternates(params, "Primary Dish Title");

      assert.strictEqual(alternates.length, 2);
      assert.ok(alternates[0] && alternates[1]);
      assert.strictEqual(alternates[0]?.source, "offline_template");
      assert.strictEqual(alternates[1]?.source, "offline_template");
    });
  });
});
