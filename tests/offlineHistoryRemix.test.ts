import { afterEach, describe, test } from "node:test";
import assert from "node:assert";
import {
  STORAGE_SCHEMA_VERSION,
  getCookingHistory,
  resetStorageMigrationState,
  runStorageMigrations,
  saveRecipeToHistory,
} from "../src/services/storageService";
import {
  getFallbackRoulette,
  resurrectSavedRecipeToDish,
} from "../src/services/offlineDishComposer";
import {
  auditCulinaryPhysicsSanity,
  computeRecipeCanonicalFingerprint,
  findAndRemixHistoryCandidate,
} from "../src/lib/moodbite/engine";
import type { PantryItem, SavedRecipeRecord } from "../src/lib/moodbite/types";

function installMockLocalStorage() {
  const store = new Map<string, string>();
  const prevWindow = (globalThis as Record<string, unknown>)["window"];
  const prevLs = (globalThis as Record<string, unknown>)["localStorage"];

  const ls = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(k: string) {
      return store.has(k) ? store.get(k)! : null;
    },
    key(i: number) {
      return Array.from(store.keys())[i] ?? null;
    },
    removeItem(k: string) {
      store.delete(k);
    },
    setItem(k: string, v: string) {
      store.set(k, String(v));
    },
  };

  (globalThis as Record<string, unknown>)["localStorage"] = ls;
  (globalThis as Record<string, unknown>)["window"] = {
    localStorage: ls,
    dispatchEvent: () => true,
  };

  return {
    store,
    restore() {
      if (prevWindow === undefined) delete (globalThis as Record<string, unknown>)["window"];
      else (globalThis as Record<string, unknown>)["window"] = prevWindow;
      if (prevLs === undefined) delete (globalThis as Record<string, unknown>)["localStorage"];
      else (globalThis as Record<string, unknown>)["localStorage"] = prevLs;
      resetStorageMigrationState();
    },
  };
}

function makeSavedRecord(overrides: Partial<SavedRecipeRecord> = {}): SavedRecipeRecord {
  return {
    id: overrides.id || "hist_1",
    dishTitle: overrides.dishTitle || "Skillet Chicken & Broccoli Pasta",
    selectedTier: overrides.selectedTier || "basic",
    archetype: overrides.archetype || "toss",
    cuisineTag: overrides.cuisineTag || "Mediterranean",
    vibeTags: overrides.vibeTags || ["Cozy"],
    servings: overrides.servings || 2,
    dateCooked: overrides.dateCooked || "2026-10-01T18:00:00.000Z",
    isFavorite: overrides.isFavorite ?? true,
    userCategories: overrides.userCategories || [],
    tierData: overrides.tierData || {
      id: "basic",
      title: "Balanced Staged",
      badge: "Balanced",
      description: "Balanced weeknight toss",
      timeMinutes: 20,
      timeEstimate: "20 min",
      equipment: ["1 Pan"],
      keyTechnique: "Seared pan sauce",
      ingredients: [
        { name: "Chicken Breast", amount: "350g", status: "HAVE", substitutes: ["Turkey Breast"] },
        { name: "Broccoli", amount: "200g", status: "HAVE", substitutes: [] },
        { name: "Garlic", amount: "3 cloves", status: "HAVE", substitutes: [] },
        { name: "Pasta", amount: "200g", status: "HAVE", substitutes: [] },
      ],
      steps: [
        { stepNumber: 1, instruction: "Slice **Chicken Breast** cleanly.", timerSeconds: null },
        {
          stepNumber: 2,
          instruction: "Sear **Chicken Breast** until 74°C internal.",
          timerSeconds: 360,
        },
      ],
    },
    ...(overrides.feedbackRating ? { feedbackRating: overrides.feedbackRating } : {}),
    ...(overrides.canonicalFingerprint
      ? { canonicalFingerprint: overrides.canonicalFingerprint }
      : {}),
  };
}

let activeStorageCleanup: (() => void) | null = null;

afterEach(() => {
  if (activeStorageCleanup) {
    activeStorageCleanup();
    activeStorageCleanup = null;
  }
});

describe("Wave 6: Schema v4 Migration & Local Semantic History Remix", () => {
  test("v3 -> v4 storage migration populates canonicalFingerprint on legacy history records", () => {
    const mock = installMockLocalStorage();
    activeStorageCleanup = mock.restore;

    const legacyRecord = makeSavedRecord({ id: "legacy_v3" });
    mock.store.set("moodbite_storage_version", "3");
    mock.store.set("cooking_history", JSON.stringify([legacyRecord]));

    resetStorageMigrationState();
    runStorageMigrations();

    assert.strictEqual(mock.store.get("moodbite_storage_version"), String(STORAGE_SCHEMA_VERSION));
    assert.strictEqual(STORAGE_SCHEMA_VERSION, 5);

    const migrated = getCookingHistory();
    assert.strictEqual(migrated.length, 1);
    assert.ok(migrated[0]?.canonicalFingerprint, "canonicalFingerprint must be populated");
    assert.ok(migrated[0]!.canonicalFingerprint!.proteinKeys.includes("chicken breast"));
    assert.ok(migrated[0]!.canonicalFingerprint!.starchKeys.includes("pasta"));
    assert.ok(migrated[0]!.canonicalFingerprint!.vegKeys.includes("broccoli"));
  });

  test("saveRecipeToHistory auto-attaches canonicalFingerprint", () => {
    const mock = installMockLocalStorage();
    activeStorageCleanup = mock.restore;

    const rec = makeSavedRecord({ id: "fresh_rec" });
    const history = saveRecipeToHistory(rec);
    assert.strictEqual(history.length, 1);
    assert.ok(history[0]?.canonicalFingerprint);
    assert.strictEqual(history[0]?.canonicalFingerprint?.archetype, "toss");
  });

  test("high-overlap favorite (>= 0.72 with same-role Turkey swap) remixes via applyDagMicroDeltaSwap", () => {
    const fav = makeSavedRecord({
      id: "fav_chicken_pasta",
      isFavorite: true,
      feedbackRating: {
        hadAllIngredients: true,
        effortMatch: "spot_on",
        makeAgain: true,
        rating: 5,
      },
    });
    fav.canonicalFingerprint = computeRecipeCanonicalFingerprint(fav);

    const pantry: PantryItem[] = [
      { name: "Turkey Breast", amount: "350g" },
      { name: "Broccoli", amount: "200g" },
      { name: "Garlic", amount: "3 cloves" },
      { name: "Pasta", amount: "200g" },
      { name: "Olive Oil", amount: "2 tbsp" },
    ];

    const remixed = findAndRemixHistoryCandidate({
      pantry,
      history: [fav],
      resurrector: resurrectSavedRecipeToDish,
    });

    assert.ok(remixed, "Expected high-overlap favorite to remix successfully");
    assert.strictEqual(remixed!.provenance, "offline_history_remix");
    assert.ok(
      remixed!.tiers.basic.ingredients.some((i) => /turkey/i.test(i.name)),
      "Turkey swap must replace missing Chicken Breast",
    );
    const sanity = auditCulinaryPhysicsSanity(remixed!, pantry);
    assert.strictEqual(sanity.valid, true, sanity.violations.join("; "));
  });

  test("rejects low-rated (rating <= 2 or makeAgain=false), allergen-blocked, and low-overlap records", () => {
    const badRating = makeSavedRecord({
      id: "low_rated",
      isFavorite: false,
      feedbackRating: { hadAllIngredients: true, effortMatch: "hard", makeAgain: false, rating: 2 },
    });
    const peanutRecord = makeSavedRecord({
      id: "peanut_allergen",
      tierData: {
        ...makeSavedRecord().tierData,
        ingredients: [
          { name: "Chicken Breast", amount: "350g", status: "HAVE", substitutes: [] },
          { name: "Peanut Butter", amount: "2 tbsp", status: "HAVE", substitutes: [] },
          { name: "Pasta", amount: "200g", status: "HAVE", substitutes: [] },
        ],
      },
    });
    const unrelatedRecord = makeSavedRecord({
      id: "unrelated_salmon",
      dishTitle: "Salmon & Quinoa Bowl",
      archetype: "composed-bowl",
      tierData: {
        ...makeSavedRecord().tierData,
        ingredients: [
          { name: "Salmon Fillet", amount: "350g", status: "HAVE", substitutes: [] },
          { name: "Quinoa", amount: "200g", status: "HAVE", substitutes: [] },
          { name: "Lemon", amount: "1", status: "HAVE", substitutes: [] },
        ],
      },
    });

    const pantry: PantryItem[] = [
      { name: "Chicken Breast", amount: "350g" },
      { name: "Broccoli", amount: "200g" },
      { name: "Garlic", amount: "3 cloves" },
      { name: "Pasta", amount: "200g" },
    ];

    const rejected = findAndRemixHistoryCandidate({
      pantry,
      history: [badRating, peanutRecord, unrelatedRecord],
      allergens: ["peanuts"],
      resurrector: resurrectSavedRecipeToDish,
    });

    assert.strictEqual(rejected, null);
  });

  test("getFallbackRoulette places eligible history remix in Slot 3 and falls back cleanly when history is empty", () => {
    const mock = installMockLocalStorage();
    activeStorageCleanup = mock.restore;

    const pantry: PantryItem[] = [
      { name: "Turkey Breast", amount: "350g" },
      { name: "Broccoli", amount: "200g" },
      { name: "Garlic", amount: "3 cloves" },
      { name: "Pasta", amount: "200g" },
    ];

    // 1. Empty history -> 3 distinct deterministic beam dishes
    const emptyHistoryConcepts = getFallbackRoulette({
      pantry,
      vibeText: "quick weeknight",
      vibeAttributes: {},
      equipment: ["1 Pan"],
      servings: 2,
      strictness: "staples",
    });
    assert.strictEqual(emptyHistoryConcepts.length, 3);
    const emptyTitles = new Set(emptyHistoryConcepts.map((c) => c.title));
    assert.strictEqual(emptyTitles.size, 3);

    // 2. Populated history -> Slot 3 is offline_history_remix
    saveRecipeToHistory(
      makeSavedRecord({
        id: "fav_slot3",
        dishTitle: "Weeknight Garlic Broccoli Pasta",
        isFavorite: true,
        feedbackRating: {
          hadAllIngredients: true,
          effortMatch: "spot_on",
          makeAgain: true,
          rating: 5,
        },
      }),
    );

    const remixConcepts = getFallbackRoulette({
      pantry,
      vibeText: "quick weeknight",
      vibeAttributes: {},
      equipment: ["1 Pan"],
      servings: 2,
      strictness: "staples",
    });
    assert.strictEqual(remixConcepts.length, 3);
    assert.strictEqual(remixConcepts[2]?.provenance, "offline_history_remix");
  });
});
