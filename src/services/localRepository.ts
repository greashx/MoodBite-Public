/**
 * MoodBite Unified Local-First Storage Repository
 *
 * Implements a local-first repository with:
 * 1. IndexedDB persistent object stores (sessions & snapshots)
 * 2. Synchronous LocalStorage / In-Memory hot-cache mirror for zero-flicker reload recovery
 */

import {
  CookSession,
  CookEvent,
  cookSessionReducer,
  createInitialCookSession,
} from "@/lib/moodbite/cookSessionEngine";
import type { SavedRecipeRecord, PantryItem, UserPreferences, TierId } from "@/lib/moodbite/types";
import type { ThreeNightPlan } from "@/lib/moodbite/fridgePlanTypes";
import { deductPantryInventory, isIngredientMatch } from "@/lib/moodbite/ingredientMatcher";
import { calculateUpdatedPantry } from "@/utils/quantityDeduction";
import { registerMemoryCacheReset } from "@/lib/moodbite/memoryCacheRegistry";
import { auditCulinaryPhysicsSanity } from "@/lib/moodbite/culinarySanityAuditor";
import { getCookingHistory, saveRecipeToHistory } from "./storageService";

const ACTIVE_SESSION_STORAGE_KEY = "moodbite_active_cook_session";
const SESSION_EVENTS_PREFIX = "moodbite_session_events_";
const PANTRY_SNAPSHOT_PREFIX = "moodbite_pantry_snapshot_";
const ACTIVE_PANTRY_STORAGE_KEY = "moodbite_active_pantry";
export const ACTIVE_PLAN_STORAGE_KEY = "moodbite_active_3night_plan";
export const PLAN_HISTORY_STORAGE_KEY = "moodbite_3night_plans_history";
const USER_ENERGY_LEVEL_STORAGE_KEY = "moodbite_user_energy_level";
const USER_EQUIPMENT_STORAGE_KEY = "moodbite_user_equipment";
const DB_NAME = "moodbite_local_v08";
const DB_VERSION = 1;

const memoryStore: Record<string, string> = {};

registerMemoryCacheReset(() => {
  for (const key of Object.keys(memoryStore)) {
    delete memoryStore[key];
  }
});

function resolveLocalStorage(): Storage | null {
  if (typeof window !== "undefined" && window.localStorage) {
    return window.localStorage;
  }
  if (typeof localStorage !== "undefined") {
    return localStorage;
  }
  return null;
}

function getStorageItem(key: string): string | null {
  const ls = resolveLocalStorage();
  if (ls) {
    try {
      return ls.getItem(key);
    } catch {
      // ignore
    }
  }
  return memoryStore[key] || null;
}

function setStorageItem(key: string, val: string): void {
  memoryStore[key] = val;
  const ls = resolveLocalStorage();
  if (ls) {
    try {
      ls.setItem(key, val);
    } catch {
      // ignore
    }
  }
}

function removeStorageItem(key: string): void {
  delete memoryStore[key];
  const ls = resolveLocalStorage();
  if (ls) {
    try {
      ls.removeItem(key);
    } catch {
      // ignore
    }
  }
}

let cachedDbPromise: Promise<IDBDatabase | null> | null = null;

/**
 * IndexedDB singleton helper for robust Web / Android WebView local storage.
 */
function openIndexedDB(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !window.indexedDB) {
    return Promise.resolve(null);
  }
  if (cachedDbPromise) {
    return cachedDbPromise;
  }

  cachedDbPromise = new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (e) => {
        const db = (e.target as IDBOpenDBRequest).result;
        if (!db.objectStoreNames.contains("sessions")) {
          db.createObjectStore("sessions", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("snapshots")) {
          db.createObjectStore("snapshots", { keyPath: "id" });
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        db.onclose = () => {
          cachedDbPromise = null;
        };
        db.onversionchange = () => {
          db.close();
          cachedDbPromise = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        cachedDbPromise = null;
        console.warn("IndexedDB open error, falling back to synchronous store");
        resolve(null);
      };
    } catch {
      cachedDbPromise = null;
      resolve(null);
    }
  });

  return cachedDbPromise;
}

export class LocalRepository {
  private static sessionQueue: Promise<unknown> = Promise.resolve();

  private static enqueueSessionOp<T>(op: () => Promise<T>): Promise<T> {
    const next = this.sessionQueue.then(op, op);
    this.sessionQueue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private static writeSessionHotCache(session: CookSession): void {
    try {
      setStorageItem(ACTIVE_SESSION_STORAGE_KEY, JSON.stringify(session));
      setStorageItem(`${SESSION_EVENTS_PREFIX}${session.id}`, JSON.stringify(session.eventLog));
    } catch (err) {
      console.warn("LocalStorage saveCookSession failed:", err);
    }
  }

  private static clearSessionHotCache(targetSessionId?: string): void {
    try {
      removeStorageItem(ACTIVE_SESSION_STORAGE_KEY);
      if (targetSessionId) {
        removeStorageItem(`${SESSION_EVENTS_PREFIX}${targetSessionId}`);
      }
      for (const key of Object.keys(memoryStore)) {
        if (key.startsWith(SESSION_EVENTS_PREFIX)) {
          delete memoryStore[key];
        }
      }
      if (typeof window !== "undefined" && window.localStorage) {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith(SESSION_EVENTS_PREFIX)) {
            keysToRemove.push(k);
          }
        }
        for (const k of keysToRemove) {
          localStorage.removeItem(k);
        }
      }
    } catch (err) {
      console.warn("LocalStorage clearActiveCookSession failed:", err);
    }
  }

  private static evictInvalidCookSession(sessionId?: string): void {
    this.clearSessionHotCache(sessionId);
    try {
      removeStorageItem("moodbite_active_cook");
      if (typeof window !== "undefined" && window.sessionStorage) {
        window.sessionStorage.removeItem("moodbite_active_generated_dish");
        window.sessionStorage.removeItem("moodbite_pre_sos_snapshot");
      }
      void openIndexedDB().then((db) => {
        if (!db) return;
        try {
          const tx = db.transaction("sessions", "readwrite");
          tx.objectStore("sessions").clear();
        } catch {
          // Ignore IDB errors during corrupted session cleanup
        }
      });
    } catch {
      // Ignore cleanup errors during corrupted session eviction
    }
  }

  private static async persistSessionToDb(session: CookSession): Promise<void> {
    this.writeSessionHotCache(session);
    try {
      const db = await openIndexedDB();
      if (db) {
        await new Promise<void>((resolve) => {
          const tx = db.transaction("sessions", "readwrite");
          const store = tx.objectStore("sessions");
          store.put(session);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
      }
    } catch (err) {
      console.warn("IndexedDB saveCookSession error:", err);
    }
  }

  /**
   * Persists active CookSession across both IndexedDB and synchronous hot-cache.
   */
  public static async saveCookSession(session: CookSession): Promise<void> {
    this.writeSessionHotCache(session);
    return this.enqueueSessionOp(() => this.persistSessionToDb(session));
  }

  /**
   * Attaches a saved pantry snapshot ID to the active cook session without
   * overwriting concurrent step progress, timers, or event logs.
   */
  public static async attachPantrySnapshotToSession(
    sessionId: string,
    snapshotId: string,
  ): Promise<CookSession | null> {
    return this.enqueueSessionOp(async () => {
      const current = await this.getActiveCookSession();
      if (!current || current.id !== sessionId) {
        return null;
      }
      const updated: CookSession = {
        ...current,
        pantrySnapshotId: snapshotId,
      };
      await this.persistSessionToDb(updated);
      return updated;
    });
  }

  /**
   * Retrieves active session synchronously for zero-layout-shift UI restoration.
   */
  public static getActiveCookSessionSync(): CookSession | null {
    try {
      const raw = getStorageItem(ACTIVE_SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as CookSession;
      if (parsed?.dishSnapshot && !auditCulinaryPhysicsSanity(parsed.dishSnapshot).valid) {
        this.evictInvalidCookSession(parsed.id);
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  /**
   * Asynchronously retrieves active CookSession from storage.
   */
  public static async getActiveCookSession(): Promise<CookSession | null> {
    const sync = this.getActiveCookSessionSync();
    if (sync) return sync;

    try {
      const db = await openIndexedDB();
      if (!db) return null;

      return new Promise<CookSession | null>((resolve) => {
        const tx = db.transaction("sessions", "readonly");
        const store = tx.objectStore("sessions");
        const req = store.getAll();
        req.onsuccess = () => {
          const items = req.result as CookSession[];
          if (!items || items.length === 0) {
            resolve(null);
            return;
          }
          // Sort by lastKnownStateAt descending
          items.sort(
            (a, b) =>
              new Date(b.lastKnownStateAt).getTime() - new Date(a.lastKnownStateAt).getTime(),
          );
          const latest = items[0] || null;
          if (latest?.dishSnapshot && !auditCulinaryPhysicsSanity(latest.dishSnapshot).valid) {
            this.evictInvalidCookSession(latest.id);
            resolve(null);
            return;
          }
          resolve(latest);
        };
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  /**
   * Appends an event to an active session and saves the updated state.
   */
  public static async appendCookEvent(sessionId: string, event: CookEvent): Promise<CookSession> {
    return this.appendCookEvents(sessionId, [event]);
  }

  /**
   * Sequentially appends a batch of events to an active session in a single atomic save.
   */
  public static async appendCookEvents(
    sessionId: string,
    events: CookEvent[],
  ): Promise<CookSession> {
    return this.enqueueSessionOp(async () => {
      let session = await this.getActiveCookSession();
      if (!session || session.id !== sessionId) {
        session = createInitialCookSession({ id: sessionId });
      }

      let updated = session;
      for (const event of events) {
        updated = cookSessionReducer(updated, event);
      }
      await this.persistSessionToDb(updated);
      return updated;
    });
  }

  /**
   * Clears active cook session upon completion or manual user dismissal.
   */
  public static async clearActiveCookSession(): Promise<void> {
    const current = this.getActiveCookSessionSync();
    const targetId = current?.id;
    this.clearSessionHotCache(targetId);

    return this.enqueueSessionOp(async () => {
      const latestSync = this.getActiveCookSessionSync();
      if (!latestSync || (targetId && latestSync.id === targetId)) {
        this.clearSessionHotCache(targetId);
      }

      try {
        const db = await openIndexedDB();
        if (db) {
          await new Promise<void>((resolve) => {
            const tx = db.transaction("sessions", "readwrite");
            const store = tx.objectStore("sessions");
            if (targetId) {
              store.delete(targetId);
            } else if (!this.getActiveCookSessionSync()) {
              store.clear();
            }
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          });
        }
      } catch (err) {
        console.warn("IndexedDB clearActiveCookSession error:", err);
      }
    });
  }

  /**
   * Evicts oldest pantry snapshots when count exceeds maxRetained (default 10).
   * Prunes from both localStorage/memoryStore and IndexedDB snapshots objectStore.
   */
  public static async prunePantrySnapshots(maxRetained: number = 10): Promise<string[]> {
    const keysSet = new Set<string>();
    if (typeof window !== "undefined" && window.localStorage) {
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith(PANTRY_SNAPSHOT_PREFIX)) {
            keysSet.add(key);
          }
        }
      } catch {
        // ignore
      }
    }
    for (const key of Object.keys(memoryStore)) {
      if (key.startsWith(PANTRY_SNAPSHOT_PREFIX)) {
        keysSet.add(key);
      }
    }

    const metas: Array<{ key: string; id: string; createdAtMs: number }> = [];
    for (const key of keysSet) {
      const id = key.startsWith(PANTRY_SNAPSHOT_PREFIX)
        ? key.substring(PANTRY_SNAPSHOT_PREFIX.length)
        : key;
      const raw = getStorageItem(key);
      let createdAtMs = 0;
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed.createdAt) {
            createdAtMs = new Date(parsed.createdAt).getTime();
          }
        } catch {
          // ignore
        }
      }
      if (!createdAtMs) {
        const match = id.match(/\d+/);
        createdAtMs = match ? parseInt(match[0], 10) : 0;
      }
      metas.push({ key, id, createdAtMs });
    }

    // Sort descending by creation time (newest first, tie-break by id)
    metas.sort((a, b) =>
      b.createdAtMs !== a.createdAtMs ? b.createdAtMs - a.createdAtMs : b.id.localeCompare(a.id),
    );

    const evictedIds: string[] = [];
    if (metas.length > maxRetained) {
      const excess = metas.slice(maxRetained);
      for (const item of excess) {
        removeStorageItem(item.key);
        evictedIds.push(item.id);
      }

      try {
        const db = await openIndexedDB();
        if (db) {
          await new Promise<void>((resolve) => {
            const tx = db.transaction("snapshots", "readwrite");
            const store = tx.objectStore("snapshots");
            for (const evId of evictedIds) {
              store.delete(evId);
            }
            tx.oncomplete = () => resolve();
            tx.onerror = () => resolve();
          });
        }
      } catch (err) {
        console.warn("IndexedDB prunePantrySnapshots error:", err);
      }
    }

    return evictedIds;
  }

  /**
   * Saves a pantry snapshot for deterministic session linkage with LRU eviction (<= 10 snapshots).
   */
  public static async savePantrySnapshot(items: PantryItem[]): Promise<string> {
    const id = `pantry_snap_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const record = { id, items, createdAt: new Date().toISOString() };

    try {
      setStorageItem(`${PANTRY_SNAPSHOT_PREFIX}${id}`, JSON.stringify(record));
    } catch (err) {
      console.warn("LocalStorage savePantrySnapshot failed:", err);
    }

    // LRU Pruning: keep at most 10 snapshots
    const evictedIds = await this.prunePantrySnapshots(10);

    try {
      const db = await openIndexedDB();
      if (db) {
        await new Promise<void>((resolve) => {
          const tx = db.transaction("snapshots", "readwrite");
          const store = tx.objectStore("snapshots");
          store.put(record);
          for (const evId of evictedIds) {
            store.delete(evId);
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
      }
    } catch (err) {
      console.warn("IndexedDB savePantrySnapshot error:", err);
    }

    return id;
  }

  /**
   * Retrieves a previously saved pantry snapshot.
   */
  public static async getPantrySnapshot(id: string): Promise<PantryItem[] | null> {
    const raw = getStorageItem(`${PANTRY_SNAPSHOT_PREFIX}${id}`);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        return parsed.items || null;
      } catch {
        // ignore
      }
    }

    try {
      const db = await openIndexedDB();
      if (!db) return null;

      return new Promise<PantryItem[] | null>((resolve) => {
        const tx = db.transaction("snapshots", "readonly");
        const store = tx.objectStore("snapshots");
        const req = store.get(id);
        req.onsuccess = () => {
          resolve(req.result ? req.result.items : null);
        };
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  /**
   * Saves active user pantry inventory to hot cache and storage.
   */
  public static async saveActivePantry(items: PantryItem[]): Promise<void> {
    try {
      setStorageItem(ACTIVE_PANTRY_STORAGE_KEY, JSON.stringify(items));
    } catch (err) {
      console.warn("LocalStorage saveActivePantry failed:", err);
    }
  }

  /**
   * Retrieves active pantry inventory synchronously for zero-flicker UI render.
   */
  public static getActivePantrySync(): PantryItem[] {
    try {
      const raw = getStorageItem(ACTIVE_PANTRY_STORAGE_KEY);
      if (!raw) return [];
      return JSON.parse(raw) as PantryItem[];
    } catch {
      return [];
    }
  }

  /**
   * Asynchronously retrieves active pantry inventory.
   */
  public static async getActivePantry(): Promise<PantryItem[]> {
    return this.getActivePantrySync();
  }

  /**
   * Deducts specified used ingredients from the active pantry inventory,
   * supporting dynamic partial quantity decrementing (e.g. 500g - 250g = 250g).
   */
  public static async deductFromActivePantry(
    usedIngredients:
      string[] | Record<string, "recipe" | "all" | "half" | "still_have" | "unsure" | string>,
    recipeIngredients?: Array<{ name: string; amount?: string }>,
  ): Promise<PantryItem[]> {
    const current = this.getActivePantrySync();
    let remaining: PantryItem[];
    if (recipeIngredients && recipeIngredients.length > 0) {
      const depletionsMap =
        typeof usedIngredients === "object" && !Array.isArray(usedIngredients)
          ? usedIngredients
          : {};
      remaining = calculateUpdatedPantry(current, recipeIngredients, depletionsMap);
    } else if (typeof usedIngredients === "object" && !Array.isArray(usedIngredients)) {
      remaining = calculateUpdatedPantry(current, [], usedIngredients);
    } else {
      remaining = deductPantryInventory(current, usedIngredients);
    }
    await this.saveActivePantry(remaining);
    return remaining;
  }

  /**
   * Saves the active 3-night fridge depletion plan and records it in plan history.
   */
  public static saveActivePlanSync(plan: ThreeNightPlan): void {
    try {
      setStorageItem(ACTIVE_PLAN_STORAGE_KEY, JSON.stringify(plan));
      this.savePlanToHistorySync(plan);
    } catch (err) {
      console.warn("LocalStorage saveActivePlanSync failed:", err);
    }
  }

  /**
   * Saves the active 3-night fridge depletion plan asynchronously.
   */
  public static async saveActivePlan(plan: ThreeNightPlan): Promise<void> {
    this.saveActivePlanSync(plan);
  }

  /**
   * Retrieves active 3-night plan synchronously, flagging unhydrated or empty-tier stubs
   * using locale-agnostic structural checks so hydration runs cleanly in any language.
   */
  public static getActivePlanSync(): ThreeNightPlan | null {
    try {
      const raw = getStorageItem(ACTIVE_PLAN_STORAGE_KEY);
      if (!raw) return null;
      const plan = JSON.parse(raw) as ThreeNightPlan;

      let planModified = false;
      if (Array.isArray(plan.nights)) {
        for (const n of plan.nights) {
          if (!n?.dish) continue;
          const hasSteps = Boolean(
            n.dish.tiers?.basic?.steps?.length ||
            n.dish.tiers?.lazy?.steps?.length ||
            n.dish.tiers?.chef?.steps?.length,
          );
          if (!hasSteps && n.dish.isHydrated !== false) {
            n.dish.isHydrated = false;
            planModified = true;
          }
        }
      }

      if (planModified) {
        setStorageItem(ACTIVE_PLAN_STORAGE_KEY, JSON.stringify(plan));
      }

      return plan;
    } catch {
      return null;
    }
  }

  /**
   * Retrieves active 3-night plan asynchronously.
   */
  public static async getActivePlan(): Promise<ThreeNightPlan | null> {
    return this.getActivePlanSync();
  }

  /**
   * Retrieves saved 3-night plan history synchronously.
   */
  public static getPlanHistorySync(): ThreeNightPlan[] {
    try {
      const raw = getStorageItem(PLAN_HISTORY_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  /**
   * Upserts a 3-night plan into persistent history.
   */
  public static savePlanToHistorySync(plan: ThreeNightPlan): void {
    if (!plan?.id) return;
    try {
      const history = this.getPlanHistorySync();
      const existingIdx = history.findIndex((p) => p.id === plan.id);
      if (existingIdx !== -1) {
        history[existingIdx] = plan;
      } else {
        history.unshift(plan);
      }
      setStorageItem(PLAN_HISTORY_STORAGE_KEY, JSON.stringify(history));
    } catch (err) {
      console.warn("LocalStorage savePlanToHistorySync failed:", err);
    }
  }

  /**
   * Archives the currently active 3-night plan into history and clears the active slot.
   */
  public static archiveActivePlanSync(): ThreeNightPlan | null {
    const current = this.getActivePlanSync();
    if (!current) return null;
    current.status = "archived";
    current.archivedAt = new Date().toISOString();
    this.savePlanToHistorySync(current);
    this.clearActivePlanSync();
    return current;
  }

  /**
   * Restores a historical 3-night plan as the active plan, archiving any in-progress active plan.
   */
  public static restorePlanFromHistorySync(planId: string): ThreeNightPlan | null {
    const history = this.getPlanHistorySync();
    const plan = history.find((p) => p.id === planId);
    if (!plan) return null;

    const currentActive = this.getActivePlanSync();
    if (currentActive && currentActive.id !== planId) {
      if (currentActive.status === "in_progress") {
        currentActive.status = "archived";
        currentActive.archivedAt = new Date().toISOString();
      }
      this.savePlanToHistorySync(currentActive);
    }

    if (plan.status === "archived") {
      const allCompleted = plan.nights.every((n) => n.isCompleted);
      plan.status = allCompleted ? "completed" : "in_progress";
    }

    this.saveActivePlanSync(plan);
    return plan;
  }

  /**
   * Deletes a 3-night plan from history and clears it if currently active.
   */
  public static deletePlanFromHistorySync(planId: string): void {
    try {
      const history = this.getPlanHistorySync().filter((p) => p.id !== planId);
      setStorageItem(PLAN_HISTORY_STORAGE_KEY, JSON.stringify(history));
      const active = this.getActivePlanSync();
      if (active?.id === planId) {
        this.clearActivePlanSync();
      }
    } catch (err) {
      console.warn("LocalStorage deletePlanFromHistorySync failed:", err);
    }
  }

  /**
   * Marks the given night number (1..3) complete and advances activeNightIndex / depletionPercent.
   */
  public static markPlanNightCompletedSync(nightNumber: 1 | 2 | 3): ThreeNightPlan | null {
    const current = this.getActivePlanSync();
    if (!current) return null;

    const targetNight = current.nights.find((n) => n.nightNumber === nightNumber);
    if (targetNight) {
      targetNight.isCompleted = true;
      targetNight.completedAt = new Date().toISOString();
    }

    const nextUncompletedIdx = current.nights.findIndex((n) => !n.isCompleted);
    const completedCount = current.nights.filter((n) => n.isCompleted).length;
    current.depletionPercent = Math.round((completedCount / current.nights.length) * 100);
    if (nextUncompletedIdx !== -1) {
      current.activeNightIndex = nextUncompletedIdx;
      current.status = "in_progress";
    } else {
      current.activeNightIndex = current.nights.length - 1;
      current.status = "completed";
    }

    this.saveActivePlanSync(current);
    return current;
  }

  /**
   * Audits remaining incomplete plan nights against current pantry inventory and persists status.
   */
  public static auditPlanFeasibilitySync(
    plan: ThreeNightPlan,
    currentPantry: PantryItem[],
  ): ThreeNightPlan {
    if (!plan || !Array.isArray(plan.nights)) return plan;

    const auditedNights = plan.nights.map((night) => {
      if (night.isCompleted) return night;

      const tier = night.dish?.tiers?.basic || night.dish?.tiers?.lazy;
      const recipeIngredients: Array<{ name: string; status?: string }> =
        tier?.ingredients && tier.ingredients.length > 0
          ? tier.ingredients
          : (night.ingredientsUsed || []).map((name) => ({ name }));
      const missing: string[] = [];

      for (const req of recipeIngredients) {
        if ("status" in req && req.status === "ASSUMED_STAPLE") continue;
        const exists = currentPantry.some((p) => isIngredientMatch(p.name, req.name));
        if (!exists) {
          missing.push(req.name);
        }
      }

      const isDepletedEarly = missing.length > 0;
      return {
        ...night,
        feasibilityStatus: (isDepletedEarly ? "depleted_early" : "ready") as
          "ready" | "depleted_early",
        missingIngredients: missing,
      };
    });

    const updatedPlan: ThreeNightPlan = {
      ...plan,
      nights: auditedNights,
    };

    const currentActive = this.getActivePlanSync();
    if (currentActive && currentActive.id === updatedPlan.id && updatedPlan.status !== "archived") {
      this.saveActivePlanSync(updatedPlan);
    } else {
      this.savePlanToHistorySync(updatedPlan);
    }
    return updatedPlan;
  }

  /**
   * Clears the active 3-night plan synchronously.
   */
  public static clearActivePlanSync(): void {
    try {
      removeStorageItem(ACTIVE_PLAN_STORAGE_KEY);
    } catch {
      // ignore
    }
  }

  /**
   * Clears the active 3-night plan asynchronously.
   */
  public static async clearActivePlan(): Promise<void> {
    this.clearActivePlanSync();
  }

  /**
   * Records meal completion in CookSession and multi-night arc (SESSION_COMPLETE),
   * automatically deducting used ingredients and partial quantities from active pantry inventory,
   * and auditing surviving plan nights.
   */
  public static async recordSessionComplete(
    sessionId: string,
    params?: {
      usedIngredients?: string[];
      depletions?: Record<string, "recipe" | "all" | "half" | "still_have" | "unsure" | string>;
      recipeIngredients?: Array<{ name: string; amount?: string }>;
    },
  ): Promise<{
    session: CookSession;
    updatedPantry: PantryItem[];
    updatedPlan: ThreeNightPlan | null;
  }> {
    return this.enqueueSessionOp(async () => {
      let session = await this.getActiveCookSession();
      if (!session || session.id !== sessionId) {
        session = createInitialCookSession({ id: sessionId });
      }

      // Attach active multi-night plan if not already bound to session
      if (!session.activePlan) {
        const existingPlan = this.getActivePlanSync();
        if (existingPlan) {
          session.activePlan = existingPlan;
          session.activeNightIndex = existingPlan.activeNightIndex;
        }
      }

      // Dispatch SESSION_COMPLETE event through reducer
      const event: CookEvent = {
        type: "SESSION_COMPLETE",
        ...(params?.usedIngredients !== undefined
          ? { usedIngredients: params.usedIngredients }
          : {}),
        ...(params?.depletions !== undefined
          ? {
              depletions: params.depletions as Record<
                string,
                "all" | "half" | "still_have" | "unsure"
              >,
            }
          : {}),
        at: new Date().toISOString(),
      };
      const updatedSession = cookSessionReducer(session, event);
      await this.persistSessionToDb(updatedSession);

      // Extract recipe ingredients from session.dishSnapshot or params if available
      let recipeIngredients: Array<{ name: string; amount?: string }> =
        params?.recipeIngredients || [];
      if (recipeIngredients.length === 0 && session.dishSnapshot) {
        const tier =
          session.dishSnapshot.tiers?.[session.activeTier] ||
          session.dishSnapshot.tiers?.basic ||
          session.dishSnapshot.tiers?.lazy;
        if (tier?.ingredients) {
          recipeIngredients = tier.ingredients;
        }
      }

      // Determine ingredients to deduct
      let ingredientsToDeduct:
        string[] | Record<string, "all" | "half" | "still_have" | "unsure" | string>;
      if (params?.usedIngredients && params.usedIngredients.length > 0) {
        ingredientsToDeduct = params.usedIngredients;
      } else if (params?.depletions && Object.keys(params.depletions).length > 0) {
        ingredientsToDeduct = params.depletions;
      } else if (
        updatedSession.pantryDepletions &&
        Object.keys(updatedSession.pantryDepletions).length > 0
      ) {
        ingredientsToDeduct = updatedSession.pantryDepletions;
      } else if (
        updatedSession.sequentialDepletion &&
        updatedSession.sequentialDepletion.length > 0 &&
        updatedSession.sequentialDepletion[updatedSession.sequentialDepletion.length - 1]
          ?.depletedIngredients?.length
      ) {
        ingredientsToDeduct =
          updatedSession.sequentialDepletion[updatedSession.sequentialDepletion.length - 1]!
            .depletedIngredients;
      } else if (recipeIngredients.length > 0) {
        ingredientsToDeduct = recipeIngredients.map((i) => i.name);
      } else {
        ingredientsToDeduct = [];
      }

      const updatedPantry = await this.deductFromActivePantry(
        ingredientsToDeduct,
        recipeIngredients,
      );

      // Synchronize and audit multi-night plan if present
      let auditedPlan: ThreeNightPlan | null = null;
      const latestActive = this.getActivePlanSync();

      let planToAudit: ThreeNightPlan | null = null;
      if (
        updatedSession.activePlan &&
        latestActive &&
        updatedSession.activePlan.id === latestActive.id
      ) {
        const mergedNights = updatedSession.activePlan.nights.map((n) => {
          const latestNight = latestActive.nights.find((ln) => ln.nightNumber === n.nightNumber);
          const isCompleted = n.isCompleted || (latestNight?.isCompleted ?? false);
          return {
            ...n,
            isCompleted,
            completedAt:
              latestNight?.completedAt ||
              n.completedAt ||
              (isCompleted ? new Date().toISOString() : undefined),
            ingredientsUsed:
              (n.ingredientsUsed?.length ? n.ingredientsUsed : latestNight?.ingredientsUsed) || [],
            feasibilityStatus: latestNight?.feasibilityStatus || n.feasibilityStatus,
          };
        });
        const completedCount = mergedNights.filter((n) => n.isCompleted).length;
        const nextUncompletedIdx = mergedNights.findIndex((n) => !n.isCompleted);
        const isPlanFinished = nextUncompletedIdx === -1;
        const nextIdx = isPlanFinished ? mergedNights.length - 1 : nextUncompletedIdx;

        planToAudit = {
          ...updatedSession.activePlan,
          nights: mergedNights,
          activeNightIndex: isPlanFinished ? mergedNights.length - 1 : nextIdx,
          status:
            isPlanFinished || latestActive.status === "completed" ? "completed" : "in_progress",
          depletionPercent: Math.round((completedCount / mergedNights.length) * 100),
        };
      } else {
        planToAudit = updatedSession.activePlan || latestActive || null;
      }

      if (planToAudit) {
        auditedPlan = this.auditPlanFeasibilitySync(planToAudit, updatedPantry);
        // Ensure completion invariants are preserved
        auditedPlan.activeNightIndex = planToAudit.activeNightIndex;
        auditedPlan.status = planToAudit.status;
        auditedPlan.depletionPercent = planToAudit.depletionPercent;

        const isArchived = auditedPlan.status === "archived";
        if (!isArchived && latestActive && latestActive.id === auditedPlan.id) {
          await this.saveActivePlan(auditedPlan);
        } else if (!isArchived && !latestActive) {
          await this.saveActivePlan(auditedPlan);
        } else {
          this.savePlanToHistorySync(auditedPlan);
        }
        updatedSession.activePlan = auditedPlan;
        updatedSession.activeNightIndex = auditedPlan.activeNightIndex;
        await this.persistSessionToDb(updatedSession);
      }

      return {
        session: updatedSession,
        updatedPantry,
        updatedPlan: auditedPlan || updatedSession.activePlan || null,
      };
    });
  }

  /**
   * Synchronously retrieves the stored user energy level preference.
   * Defaults to "lazy".
   */
  public static getUserEnergyLevelSync(): TierId {
    try {
      const raw = getStorageItem(USER_ENERGY_LEVEL_STORAGE_KEY);
      if (raw === "lazy" || raw === "basic" || raw === "chef") {
        return raw;
      }
      return "lazy";
    } catch {
      return "lazy";
    }
  }

  /**
   * Persists the user energy level preference.
   */
  public static saveUserEnergyLevel(level: TierId): void {
    try {
      setStorageItem(USER_ENERGY_LEVEL_STORAGE_KEY, level);
    } catch (err) {
      console.warn("LocalStorage saveUserEnergyLevel failed:", err);
    }
  }

  /**
   * Synchronously retrieves the stored user equipment list.
   * Defaults to ["Stovetop"].
   */
  public static getUserEquipmentSync(): string[] {
    try {
      const raw = getStorageItem(USER_EQUIPMENT_STORAGE_KEY);
      if (!raw) return ["Stovetop"];
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const valid = parsed.filter((e) => typeof e === "string" && e.trim().length > 0);
        return valid.length > 0 ? valid : ["Stovetop"];
      }
      return ["Stovetop"];
    } catch {
      return ["Stovetop"];
    }
  }

  /**
   * Persists the user equipment list, ensuring at least one item remains.
   */
  public static saveUserEquipment(equipment: string[]): void {
    try {
      const valid =
        Array.isArray(equipment) && equipment.length > 0
          ? equipment.filter((e) => typeof e === "string" && e.trim().length > 0)
          : ["Stovetop"];
      setStorageItem(
        USER_EQUIPMENT_STORAGE_KEY,
        JSON.stringify(valid.length > 0 ? valid : ["Stovetop"]),
      );
    } catch (err) {
      console.warn("LocalStorage saveUserEquipment failed:", err);
    }
  }

  /**
   * Completely wipes all persisted pantry, plan, cook session, and snapshot data
   * across memoryStore, localStorage, and IndexedDB.
   */
  public static async clearAllData(): Promise<void> {
    for (const key of Object.keys(memoryStore)) {
      delete memoryStore[key];
    }

    if (typeof window !== "undefined" && window.localStorage) {
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && (k.startsWith("moodbite_") || k === "cooking_history")) {
            keysToRemove.push(k);
          }
        }
        for (const k of keysToRemove) {
          localStorage.removeItem(k);
        }
      } catch (err) {
        console.warn("LocalStorage clearAllData failed:", err);
      }
    }

    try {
      const db = await openIndexedDB();
      if (db) {
        await new Promise<void>((resolve) => {
          const storeNames = Array.from(db.objectStoreNames).filter(
            (n) => n === "sessions" || n === "snapshots",
          );
          if (storeNames.length === 0) {
            resolve();
            return;
          }
          const tx = db.transaction(storeNames, "readwrite");
          for (const name of storeNames) {
            tx.objectStore(name).clear();
          }
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
      }
    } catch (err) {
      console.warn("IndexedDB clearAllData error:", err);
    }
  }
}
