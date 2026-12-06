import { SavedRecipeRecord, UserPreferences, ActiveCookState } from "@/lib/moodbite/types";
import { BYOK_STORAGE_KEY } from "@/lib/moodbite/byokConfig";
import { computeRecipeCanonicalFingerprint } from "@/lib/moodbite/recipeFingerprint";
import { registerMemoryCacheReset, runMemoryCacheResets } from "@/lib/moodbite/memoryCacheRegistry";

export const STORAGE_SCHEMA_VERSION = 5;
const SCHEMA_VERSION_KEY = "moodbite_storage_version";
const PREFS_KEY = "moodbite_prefs";
const HISTORY_KEY = "cooking_history";
const ACTIVE_COOK_KEY = "moodbite_active_cook";

export const DEFAULT_PREFERENCES: UserPreferences = {
  pantryMemoryEnabled: true,
  forceOfflineMode: false,
  alwaysAssumeStaples: ["Salt", "Black Pepper", "Olive Oil"],
  excludedAllergens: [],
  customDietaryBlocks: [],
  dislikedIngredients: [],
  ingredientFrequency: {},
  vibeAffinity: {},
  categoryAffinity: {},
  cuisineAffinity: {},
  archetypeAffinity: {},
  unitSystem: "smart_hybrid",
  showNutrition: true,
  themePreference: "system",
  hapticsEnabled: true,
  currencyPreference: "auto",
  shearsOnlyMode: false,
  decayNudgesEnabled: true,
  enableLocalAiPolish: false,
  updatedAt: new Date().toISOString(),
};

let migrationsCompletedVersion: number | null = null;

export function resetStorageMigrationState(): void {
  migrationsCompletedVersion = null;
}

registerMemoryCacheReset(resetStorageMigrationState);

/**
 * Executes schema migration between localStorage versions.
 */
export function runStorageMigrations(): void {
  if (typeof window === "undefined" || typeof localStorage === "undefined") return;
  try {
    const rawVersion = localStorage.getItem(SCHEMA_VERSION_KEY);
    const currentVersion = rawVersion ? parseInt(rawVersion, 10) : 1;

    if (currentVersion < 2) {
      // Migration to v2: Ensure new preference keys exist and history items are compliant
      const rawPrefs = localStorage.getItem(PREFS_KEY);
      if (rawPrefs) {
        const parsed = JSON.parse(rawPrefs);
        const migratedPrefs = {
          ...DEFAULT_PREFERENCES,
          ...parsed,
          unitSystem: parsed.unitSystem || "smart_hybrid",
          showNutrition: parsed.showNutrition ?? true,
          customDietaryBlocks: Array.isArray(parsed.customDietaryBlocks)
            ? parsed.customDietaryBlocks
            : [],
        };
        localStorage.setItem(PREFS_KEY, JSON.stringify(migratedPrefs));
      }

      const rawHistory = localStorage.getItem(HISTORY_KEY);
      if (rawHistory) {
        const parsedHistory = JSON.parse(rawHistory);
        if (Array.isArray(parsedHistory)) {
          const migratedHistory = parsedHistory.map((rec: Record<string, unknown>) => ({
            ...rec,
            isFavorite: Boolean(rec["isFavorite"]),
            userCategories: Array.isArray(rec["userCategories"]) ? rec["userCategories"] : [],
          }));
          localStorage.setItem(HISTORY_KEY, JSON.stringify(migratedHistory));
        }
      }

      localStorage.setItem(SCHEMA_VERSION_KEY, "2");
    }

    if (currentVersion < 3) {
      // Migration to v3: Ensure themePreference and hapticsEnabled exist
      const rawPrefs = localStorage.getItem(PREFS_KEY);
      if (rawPrefs) {
        const parsed = JSON.parse(rawPrefs);
        const migratedPrefs = {
          ...DEFAULT_PREFERENCES,
          ...parsed,
          themePreference: parsed.themePreference || "system",
          hapticsEnabled: parsed.hapticsEnabled ?? true,
        };
        localStorage.setItem(PREFS_KEY, JSON.stringify(migratedPrefs));
      }
      localStorage.setItem(SCHEMA_VERSION_KEY, "3");
    }

    if (currentVersion < 4) {
      // Migration to v4: Populate canonicalFingerprint on all persisted cooking_history records
      const rawHistory = localStorage.getItem(HISTORY_KEY);
      if (rawHistory) {
        const parsedHistory = JSON.parse(rawHistory);
        if (Array.isArray(parsedHistory)) {
          const migratedHistory = parsedHistory.map((rec: SavedRecipeRecord) => {
            if (!rec || typeof rec !== "object") return rec;
            if (rec.canonicalFingerprint) return rec;
            return {
              ...rec,
              canonicalFingerprint: computeRecipeCanonicalFingerprint(rec),
            };
          });
          localStorage.setItem(HISTORY_KEY, JSON.stringify(migratedHistory));
        }
      }
      localStorage.setItem(SCHEMA_VERSION_KEY, "4");
    }
    if (currentVersion < 5) {
      // Migration to v5: Purge legacy moodbite_active_cook dual-state key (CookSession is sole source of truth)
      localStorage.removeItem(ACTIVE_COOK_KEY);
      localStorage.setItem(SCHEMA_VERSION_KEY, String(STORAGE_SCHEMA_VERSION));
    }
    migrationsCompletedVersion = STORAGE_SCHEMA_VERSION;
  } catch (err) {
    console.warn("Failed to run localStorage schema migrations:", err);
  }
}

let memoryPrefs: UserPreferences = { ...DEFAULT_PREFERENCES };

export function getPreferences(): UserPreferences {
  if (typeof window === "undefined") return memoryPrefs;
  try {
    if (migrationsCompletedVersion !== STORAGE_SCHEMA_VERSION) {
      runStorageMigrations();
    }
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return memoryPrefs;
    const parsed = JSON.parse(raw) as Partial<UserPreferences> | null;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return memoryPrefs;
    }
    const asStringArray = (val: unknown, fallback: string[]) =>
      Array.isArray(val) ? val.filter((v): v is string => typeof v === "string") : [...fallback];
    const asScoreMap = (val: unknown): Record<string, number> =>
      val && typeof val === "object" && !Array.isArray(val) ? (val as Record<string, number>) : {};
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      alwaysAssumeStaples: asStringArray(
        parsed.alwaysAssumeStaples,
        DEFAULT_PREFERENCES.alwaysAssumeStaples,
      ),
      excludedAllergens: asStringArray(parsed.excludedAllergens, []),
      customDietaryBlocks: asStringArray(parsed.customDietaryBlocks, []),
      dislikedIngredients: asStringArray(parsed.dislikedIngredients, []),
      ingredientFrequency: asScoreMap(parsed.ingredientFrequency),
      vibeAffinity: asScoreMap(parsed.vibeAffinity),
      categoryAffinity: asScoreMap(parsed.categoryAffinity),
      cuisineAffinity: asScoreMap(parsed.cuisineAffinity),
      archetypeAffinity: asScoreMap(parsed.archetypeAffinity),
    };
  } catch {
    return memoryPrefs;
  }
}

export function savePreferences(prefs: UserPreferences): void {
  const nextPrefs: UserPreferences = {
    ...prefs,
    updatedAt: new Date().toISOString(),
  };
  memoryPrefs = { ...nextPrefs };
  if (typeof window === "undefined") return;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(PREFS_KEY, JSON.stringify(nextPrefs));
    }
  } catch (err) {
    console.warn("Failed to persist preferences to localStorage:", err);
  }
  window.dispatchEvent(new CustomEvent("moodbite-prefs-updated", { detail: nextPrefs }));
}

export function setPreferences(partialPrefs: Partial<UserPreferences>): void {
  const current = getPreferences();
  savePreferences({ ...current, ...partialPrefs });
}

export function updatePreferencesFromCook(record: SavedRecipeRecord): void {
  const prefs = getPreferences();
  if (!prefs.pantryMemoryEnabled) return;

  const isNegative = record.feedbackRating?.makeAgain === false;
  const multiplier = isNegative
    ? -1
    : record.feedbackRating?.makeAgain
      ? record.isFavorite
        ? 3
        : 2
      : 1;

  // Update ingredients (only boost frequency on positive or neutral cooks)
  if (!isNegative) {
    record.tierData.ingredients.forEach((ing) => {
      const name = ing.name.toLowerCase().trim();
      prefs.ingredientFrequency[name] = (prefs.ingredientFrequency[name] || 0) + multiplier;
    });
  }

  // Update vibes
  record.vibeTags.forEach((vibe) => {
    prefs.vibeAffinity[vibe] = (prefs.vibeAffinity[vibe] || 0) + multiplier;
  });

  // Update categories
  record.userCategories.forEach((cat) => {
    prefs.categoryAffinity[cat] = (prefs.categoryAffinity[cat] || 0) + multiplier;
  });

  // Update cuisine & archetype affinities
  if (record.cuisineTag) {
    prefs.cuisineAffinity = prefs.cuisineAffinity || {};
    prefs.cuisineAffinity[record.cuisineTag] =
      (prefs.cuisineAffinity[record.cuisineTag] || 0) + multiplier;
  }
  if (record.archetype) {
    prefs.archetypeAffinity = prefs.archetypeAffinity || {};
    prefs.archetypeAffinity[record.archetype] =
      (prefs.archetypeAffinity[record.archetype] || 0) + multiplier;
  }

  savePreferences(prefs);
}

export function getCookingHistory(): SavedRecipeRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as SavedRecipeRecord[];
  } catch (e) {
    return [];
  }
}

function safeJsonParse<T>(raw: string | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function setCookingHistory(history: SavedRecipeRecord[]): void {
  if (typeof window === "undefined" || typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  } catch (err) {
    console.warn("Failed to persist cooking history:", err);
  }
}

export function saveRecipeToHistory(record: SavedRecipeRecord): SavedRecipeRecord[] {
  if (typeof window === "undefined") return [];
  let history = getCookingHistory();

  const recordWithFingerprint: SavedRecipeRecord = {
    ...record,
    canonicalFingerprint: record.canonicalFingerprint ?? computeRecipeCanonicalFingerprint(record),
  };

  // Prevent duplicate saves if saving same ID
  const exists = history.findIndex((h) => h.id === recordWithFingerprint.id);
  if (exists >= 0) {
    history[exists] = recordWithFingerprint;
  } else {
    history.unshift(recordWithFingerprint);
  }

  // LRU Storage Eviction (Preventing 5MB Quota Overflow)
  // Cap at 150 recipes. If length exceeds 150, preserve isFavorite: true and evict oldest non-favorited by dateCooked.
  if (history.length > 150) {
    // Separate favorites and non-favorites
    const favorites = history.filter((r) => r.isFavorite);
    const nonFavorites = history.filter((r) => !r.isFavorite);

    // Sort nonFavorites by dateCooked descending (newest first)
    nonFavorites.sort(
      (a, b) => new Date(b.dateCooked).getTime() - new Date(a.dateCooked).getTime(),
    );

    // We can only keep (150 - favorites.length) non-favorites
    const allowedNonFavCount = Math.max(0, 150 - favorites.length);
    const keptNonFavorites = nonFavorites.slice(0, allowedNonFavCount);

    history = [...favorites, ...keptNonFavorites];
    // Re-sort overall history by dateCooked descending
    history.sort((a, b) => new Date(b.dateCooked).getTime() - new Date(a.dateCooked).getTime());
  }

  setCookingHistory(history);
  return history;
}

export function clearPreferences(): void {
  savePreferences(DEFAULT_PREFERENCES);
}

/** @deprecated Use LocalRepository.saveCookSession instead. Retained for legacy v4 test compatibility. */
export function saveActiveCookState(state: ActiveCookState): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(ACTIVE_COOK_KEY, JSON.stringify(state));
  } catch (err) {
    console.warn("Failed to persist active cook state:", err);
  }
}

/** @deprecated Use LocalRepository.getActiveCookSessionSync instead. Retained for legacy v4 test compatibility. */
export function getActiveCookState(): ActiveCookState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(ACTIVE_COOK_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as ActiveCookState;
  } catch (err) {
    return null;
  }
}

/** @deprecated Use LocalRepository.clearActiveCookSession instead. Retained for legacy v4 test compatibility. */
export function clearActiveCookState(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(ACTIVE_COOK_KEY);
  } catch (err) {
    console.warn("Failed to clear active cook state:", err);
  }
}

export function exportAllUserData(): string {
  if (typeof window === "undefined") return "{}";
  const getLs = (key: string): string | null => {
    try {
      return typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
    } catch {
      return null;
    }
  };
  const data = {
    exportDate: new Date().toISOString(),
    schemaVersion: STORAGE_SCHEMA_VERSION,
    preferences: getPreferences(),
    cookingHistory: getCookingHistory(),
    activeCookState: getActiveCookState(),
    activePantry: safeJsonParse(getLs("moodbite_active_pantry"), []),
    activeThreeNightPlan: safeJsonParse(getLs("moodbite_active_3night_plan"), null),
    threeNightPlanHistory: safeJsonParse(
      getLs("moodbite_3night_plans_history") || getLs("moodbite_3night_plan_history"),
      [],
    ),
    streak: safeJsonParse(getLs("moodbite_rescue_streak") || getLs("moodbite_streak"), null),
    telemetry: safeJsonParse(getLs("moodbite_p1_telemetry"), {}),
    rescueTelemetry: safeJsonParse(getLs("moodbite_rescue_telemetry"), null),
    wasteLedger: safeJsonParse(getLs("moodbite_waste_ledger_v1"), []),
    householdSync: safeJsonParse(getLs("moodbite_household_sync_v1"), null),
    partnerVotes: safeJsonParse(getLs("moodbite_partner_votes_v1"), null),
    language: getLs("moodbite_lang") || getLs("moodbite_language"),
  };
  return JSON.stringify(data, null, 2);
}

export function eraseAllUserData(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [
      PREFS_KEY,
      HISTORY_KEY,
      ACTIVE_COOK_KEY,
      "moodbite_p1_telemetry",
      "moodbite_streak",
      "moodbite_rescue_streak",
      "moodbite_resurrection_dismissed",
      "moodbite_peak_nudge_last_shown",
      "moodbite_active_pantry",
      "moodbite_active_cook_session",
      "moodbite_active_3night_plan",
      "moodbite_3night_plans_history",
      "moodbite_3night_plan_history",
      "moodbite_user_energy_level",
      "moodbite_user_equipment",
      "moodbite_rescue_telemetry",
      "moodbite_waste_ledger_v1",
      "moodbite_household_sync_v1",
      "moodbite_household_crdt_map_v1",
      "moodbite_partner_votes_v1",
      "moodbite_local_device_uid",
      BYOK_STORAGE_KEY,
    ];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k.startsWith("moodbite_") || k === HISTORY_KEY)) {
        keysToRemove.push(k);
      }
    }
    for (const key of new Set(keysToRemove)) {
      localStorage.removeItem(key);
    }

    if (typeof window.sessionStorage !== "undefined") {
      try {
        const sessionKeysToRemove: string[] = [];
        for (let i = 0; i < window.sessionStorage.length; i++) {
          const k = window.sessionStorage.key(i);
          if (k && k.startsWith("moodbite_")) {
            sessionKeysToRemove.push(k);
          }
        }
        for (const key of sessionKeysToRemove) {
          window.sessionStorage.removeItem(key);
        }
      } catch {
        // ignore sessionStorage errors in restricted contexts
      }
    }

    if (typeof window.indexedDB !== "undefined") {
      try {
        const req = window.indexedDB.open("moodbite_local_v08", 1);
        req.onupgradeneeded = () => {
          // Never initialize an empty storeless v1 DB during data erasure
          try {
            req.transaction?.abort();
          } catch {
            // ignore
          }
        };
        req.onsuccess = () => {
          const db = req.result;
          const stores = Array.from(db.objectStoreNames).filter(
            (n) => n === "sessions" || n === "snapshots",
          );
          if (stores.length > 0) {
            const tx = db.transaction(stores, "readwrite");
            for (const s of stores) tx.objectStore(s).clear();
            tx.oncomplete = () => db.close();
            tx.onerror = () => db.close();
          } else {
            db.close();
          }
        };
        req.onerror = () => {
          // Expected when onupgradeneeded aborts opening an uninitialized DB
        };
      } catch {
        // ignore IndexedDB errors
      }
    }

    runMemoryCacheResets();

    if (typeof window.caches !== "undefined") {
      void window.caches.delete("moodbite-tts-v1").catch(() => {});
    }

    savePreferences({
      ...DEFAULT_PREFERENCES,
      alwaysAssumeStaples: [...DEFAULT_PREFERENCES.alwaysAssumeStaples],
    });
    window.dispatchEvent(new CustomEvent("moodbite-data-erased"));
  } catch (err) {
    console.warn("Failed to erase all user data:", err);
  }
}
