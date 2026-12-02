/**
 * Frictionless Household Sync & "Partner Vibe Vote" Service (Phase 4 Viral Loop Moat)
 *
 * 1. Deterministic CRDT-lite Last-Write-Wins (LWW) pantry synchronization keyed by
 *    canonical ingredient slug so simultaneous additions/depletions on two phones
 *    merge cleanly without clobbering.
 * 2. Zero-signup 6-character invite code pairing (`households/{inviteCode}`) powered by
 *    Firebase Anonymous Auth + Cloud Firestore, with 100% graceful local/BroadcastChannel
 *    no-op fallback when offline or unconfigured.
 * 3. Zero-Install 2-Option "Partner Vibe Vote" (`votes/{voteId}`) with 12-hour TTL,
 *    optional compact URL fallback token, real-time winner push, and optional
 *    "🫧 I'll do the dishes tonight!" pledge.
 */

import { getTranslations } from "@/lib/i18n";
import { resolveEnglishCanonicalIngredient } from "@/lib/i18n/culinaryDictionary";
import type { DishConcept, PantryItem } from "@/lib/moodbite/types";
import { getFirebaseServices } from "@/lib/firebase/client";
import { getPublicAppBaseUrl } from "@/lib/apiConfig";

export const HOUSEHOLD_LOCAL_STORAGE_KEY = "moodbite_household_sync_v1";
export const HOUSEHOLD_CRDT_STORAGE_KEY = "moodbite_household_crdt_map_v1";
export const LOCAL_VOTES_STORAGE_KEY = "moodbite_partner_votes_v1";
export const VOTE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Unambiguous uppercase alphanumeric (matches ^[A-Z0-9]{6}$)

export interface CrdtPantryEntry {
  name: string;
  amount: string;
  freshness: "fresh" | "use_tonight" | "frozen";
  itemState: "raw" | "cooked_rollover";
  addedAt: string;
  expiresAt: string;
  updatedAtMs: number;
  updatedByUid: string;
  deleted: boolean;
}

export type HouseholdPantryCrdtMap = Record<string, CrdtPantryEntry>;

export interface HouseholdActiveCookBanner {
  dishTitle: string;
  cookName: string;
  startedAtMs: number;
  etaMinutes: number;
  updatedByUid: string;
}

export interface HouseholdCloudDoc {
  inviteCode: string;
  createdByUid: string;
  memberUids: string[];
  pantryItems: HouseholdPantryCrdtMap;
  activeCook: HouseholdActiveCookBanner | null;
  activeVoteId: string | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LocalHouseholdConnection {
  inviteCode: string;
  displayName: string;
  localUid: string;
  mode: "cloud" | "local";
  joinedAtMs: number;
}

export interface PartnerVoteOption {
  id: string;
  title: string;
  subtitle: string;
  timeMinutes: number;
  sinkSummary: string;
  cuisineTag: string;
}

export interface PartnerVoteSession {
  voteId: string;
  householdId: string | null;
  creatorUid: string;
  creatorName: string;
  optionA: PartnerVoteOption;
  optionB: PartnerVoteOption;
  selectedOptionId: string | null;
  voterUid: string | null;
  voterPledgedDishes: boolean;
  votedAtMs: number | null;
  createdAtMs: number;
  expiresAtMs: number;
}

/**
 * Normalizes an ingredient name into a safe Firestore map key for per-item CRDT LWW merging.
 */
export function canonicalPantryCrdtKey(name: string): string {
  const canonical = (resolveEnglishCanonicalIngredient(name || "") || "").toLowerCase().trim();
  const base = canonical || (name || "").toLowerCase().trim();
  return (
    base
      .replace(/[^a-z0-9\u0400-\u04ff]+/gi, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 64) || "item"
  );
}

export function generateInviteCode(): string {
  let code = "";
  for (let i = 0; i < 6; i++) {
    const idx = Math.floor(Math.random() * INVITE_ALPHABET.length);
    code += INVITE_ALPHABET[idx] || "K";
  }
  return code;
}

export function getOrCreateLocalDeviceUid(): string {
  if (typeof window === "undefined" || !window.localStorage) {
    return "device_offline_uid";
  }
  try {
    const existing = window.localStorage.getItem("moodbite_local_device_uid");
    if (existing) return existing;
    const generated = `local_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    window.localStorage.setItem("moodbite_local_device_uid", generated);
    return generated;
  } catch {
    return "device_offline_uid";
  }
}

/**
 * Deterministic CRDT Last-Write-Wins (LWW) winner check between two entries for the same ingredient.
 */
function pickWinningCrdtEntry(a: CrdtPantryEntry, b: CrdtPantryEntry): CrdtPantryEntry {
  if (b.updatedAtMs !== a.updatedAtMs) {
    return b.updatedAtMs > a.updatedAtMs ? b : a;
  }
  // Deterministic tie-breaker on equal millisecond timestamp
  return b.updatedByUid.localeCompare(a.updatedByUid) >= 0 ? b : a;
}

/**
 * Merges two CRDT pantry maps item-by-item without clobbering concurrent changes to distinct items.
 */
export function mergeHouseholdCrdtMaps(
  localMap: HouseholdPantryCrdtMap,
  remoteMap: HouseholdPantryCrdtMap,
): HouseholdPantryCrdtMap {
  const merged: HouseholdPantryCrdtMap = { ...localMap };
  for (const [key, remoteEntry] of Object.entries(remoteMap || {})) {
    if (!remoteEntry || typeof remoteEntry !== "object") continue;
    const localEntry = merged[key];
    merged[key] = localEntry ? pickWinningCrdtEntry(localEntry, remoteEntry) : { ...remoteEntry };
  }
  return merged;
}

/**
 * Projects a merged CRDT map back into MoodBite's active `PantryItem[]` (filtering out tombstoned items).
 */
export function crdtMapToPantryItems(
  crdtMap: HouseholdPantryCrdtMap,
  existingLocalItems: PantryItem[] = [],
): PantryItem[] {
  const existingByKey = new Map<string, PantryItem>();
  for (const item of existingLocalItems) {
    existingByKey.set(canonicalPantryCrdtKey(item.name), item);
  }

  const out: PantryItem[] = [];
  for (const [key, entry] of Object.entries(crdtMap)) {
    if (!entry || entry.deleted || !entry.name) continue;
    const prev = existingByKey.get(key);
    const basePrev = prev
      ? (() => {
          const { amount: _a, expiresAt: _e, addedAt: _ad, ...rest } = prev;
          return rest;
        })()
      : {};
    out.push({
      ...basePrev,
      name: entry.name,
      ...(entry.amount ? { amount: entry.amount } : {}),
      freshness: entry.freshness || "fresh",
      itemState: entry.itemState || "raw",
      ...(entry.addedAt ? { addedAt: entry.addedAt } : {}),
      ...(entry.expiresAt ? { expiresAt: entry.expiresAt } : {}),
    });
  }
  return out;
}

/**
 * Updates a local CRDT map from a newly edited `PantryItem[]`, marking removed items with LWW tombstones (`deleted: true`).
 */
export function applyLocalPantryToCrdtMap(
  prevCrdtMap: HouseholdPantryCrdtMap,
  nextPantryItems: PantryItem[],
  actorUid: string,
  nowMs: number = Date.now(),
  maxKeys: number = CRDT_MAP_MAX_KEYS,
): HouseholdPantryCrdtMap {
  const nextMap: HouseholdPantryCrdtMap = { ...prevCrdtMap };
  const seenKeys = new Set<string>();

  for (const item of nextPantryItems) {
    if (!item?.name?.trim()) continue;
    const key = canonicalPantryCrdtKey(item.name);
    seenKeys.add(key);
    const prev = nextMap[key];
    const nextAmount = item.amount || "";
    const nextFreshness = item.freshness || "fresh";
    const nextState = item.itemState || "raw";
    const nextAddedAt = item.addedAt || prev?.addedAt || new Date(nowMs).toISOString();
    const nextExpiresAt = item.expiresAt || prev?.expiresAt || "";

    const changed =
      !prev ||
      prev.deleted ||
      prev.name !== item.name ||
      prev.amount !== nextAmount ||
      prev.freshness !== nextFreshness ||
      prev.itemState !== nextState ||
      prev.expiresAt !== nextExpiresAt;

    if (changed) {
      nextMap[key] = {
        name: item.name,
        amount: nextAmount,
        freshness: nextFreshness,
        itemState: nextState,
        addedAt: nextAddedAt,
        expiresAt: nextExpiresAt,
        updatedAtMs: nowMs,
        updatedByUid: actorUid,
        deleted: false,
      };
    }
  }

  // Tombstone any previously live entry that was removed locally
  for (const [key, prev] of Object.entries(prevCrdtMap)) {
    if (!seenKeys.has(key) && prev && !prev.deleted) {
      nextMap[key] = {
        ...prev,
        updatedAtMs: nowMs,
        updatedByUid: actorUid,
        deleted: true,
      };
    }
  }

  capCrdtMapInPlace(nextMap, maxKeys);
  return nextMap;
}

export const CRDT_MAP_MAX_KEYS = 140;

/**
 * Caps a CRDT map to `maxKeys` entries (evicting oldest tombstones first, then oldest live
 * entries) so the household document stays within Firestore rule bounds. Mutates `map` and
 * returns the evicted keys.
 */
export function capCrdtMapInPlace(
  map: HouseholdPantryCrdtMap,
  maxKeys: number = CRDT_MAP_MAX_KEYS,
  protectedKeys?: Set<string>,
): string[] {
  const allEntries = Object.entries(map);
  if (allEntries.length <= maxKeys) return [];
  allEntries.sort((a, b) => {
    const aProtected = protectedKeys?.has(a[0]) ? 1 : 0;
    const bProtected = protectedKeys?.has(b[0]) ? 1 : 0;
    if (aProtected !== bProtected) return aProtected - bProtected;
    if (a[1].deleted !== b[1].deleted) return a[1].deleted ? -1 : 1;
    return a[1].updatedAtMs - b[1].updatedAtMs;
  });
  const evicted: string[] = [];
  const toDrop = allEntries.length - maxKeys;
  for (let i = 0; i < toDrop; i++) {
    const dropKey = allEntries[i]?.[0];
    if (dropKey) {
      delete map[dropKey];
      evicted.push(dropKey);
    }
  }
  return evicted;
}

function isSameCrdtEntry(a: CrdtPantryEntry | undefined, b: CrdtPantryEntry | undefined): boolean {
  if (!a || !b) return false;
  return (
    a.updatedAtMs === b.updatedAtMs &&
    a.updatedByUid === b.updatedByUid &&
    a.deleted === b.deleted &&
    a.amount === b.amount &&
    a.name === b.name &&
    a.freshness === b.freshness &&
    a.itemState === b.itemState &&
    a.expiresAt === b.expiresAt
  );
}

/**
 * Computes the minimal per-key Firestore field-path writes needed to bring `remoteMap`
 * up to date with `mergedMap`, plus deletions for keys evicted by the size cap.
 */
export function diffCrdtMapForCloudWrite(
  mergedMap: HouseholdPantryCrdtMap,
  remoteMap: HouseholdPantryCrdtMap,
  evictedKeys: string[] = [],
): { upserts: Array<[string, CrdtPantryEntry]>; deletes: string[] } {
  const upserts: Array<[string, CrdtPantryEntry]> = [];
  for (const [key, entry] of Object.entries(mergedMap)) {
    if (!isSameCrdtEntry(remoteMap[key], entry)) {
      upserts.push([key, entry]);
    }
  }
  const deletes = evictedKeys.filter((k) => Boolean(remoteMap[k]) && !mergedMap[k]);
  return { upserts, deletes };
}

const SAFE_FIELD_PATH_KEY_REGEX = /^[a-z0-9\u0400-\u04ff_-]+$/i;

/**
 * Builds a minimal Firestore update payload using `pantryItems.<key>` field-path updates
 * and `deleteField()` sentinels when available, falling back to full-map replacement
 * if any key cannot be expressed as a dot-path or `deleteField` is unavailable.
 */
export function buildCrdtCloudUpdatePatch(params: {
  mergedMap: HouseholdPantryCrdtMap;
  remoteMap: HouseholdPantryCrdtMap;
  evictedKeys: string[];
  deleteField?: (() => unknown) | undefined;
  nowMs?: number;
  extraFields?: Record<string, unknown>;
}): Record<string, unknown> | null {
  const {
    mergedMap,
    remoteMap,
    evictedKeys,
    deleteField,
    nowMs = Date.now(),
    extraFields = {},
  } = params;
  const { upserts, deletes } = diffCrdtMapForCloudWrite(mergedMap, remoteMap, evictedKeys);
  const hasExtraFields = Object.keys(extraFields).length > 0;
  if (upserts.length === 0 && deletes.length === 0 && !hasExtraFields) {
    return null;
  }

  const canUseFieldPaths =
    typeof deleteField === "function" &&
    upserts.every(([k]) => SAFE_FIELD_PATH_KEY_REGEX.test(k)) &&
    deletes.every((k) => SAFE_FIELD_PATH_KEY_REGEX.test(k));

  if (canUseFieldPaths) {
    const patch: Record<string, unknown> = {
      ...extraFields,
      updatedAtMs: nowMs,
    };
    for (const [key, entry] of upserts) {
      patch[`pantryItems.${key}`] = entry;
    }
    for (const delKey of deletes) {
      patch[`pantryItems.${delKey}`] = deleteField();
    }
    return patch;
  }

  return {
    ...extraFields,
    pantryItems: mergedMap,
    updatedAtMs: nowMs,
  };
}

/**
 * Convenience pure helper merging two devices' pantry states via CRDT LWW maps.
 */
export function mergeHouseholdPantries(params: {
  basePantry?: PantryItem[];
  deviceAPantry: PantryItem[];
  deviceAUid: string;
  deviceATimestampMs: number;
  deviceBPantry: PantryItem[];
  deviceBUid: string;
  deviceBTimestampMs: number;
}): { mergedPantry: PantryItem[]; mergedCrdtMap: HouseholdPantryCrdtMap } {
  const baseMap = applyLocalPantryToCrdtMap(
    {},
    params.basePantry || [],
    "seed",
    Math.min(params.deviceATimestampMs, params.deviceBTimestampMs) - 1000,
  );
  const mapA = applyLocalPantryToCrdtMap(
    baseMap,
    params.deviceAPantry,
    params.deviceAUid,
    params.deviceATimestampMs,
  );
  const mapB = applyLocalPantryToCrdtMap(
    baseMap,
    params.deviceBPantry,
    params.deviceBUid,
    params.deviceBTimestampMs,
  );
  const mergedCrdtMap = mergeHouseholdCrdtMaps(mapA, mapB);
  return {
    mergedPantry: crdtMapToPantryItems(mergedCrdtMap),
    mergedCrdtMap,
  };
}

export function getLocalHouseholdConnection(): LocalHouseholdConnection | null {
  if (typeof window === "undefined" || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(HOUSEHOLD_LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalHouseholdConnection;
    return parsed?.inviteCode ? parsed : null;
  } catch {
    return null;
  }
}

function saveLocalHouseholdConnection(conn: LocalHouseholdConnection | null): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    if (!conn) {
      window.localStorage.removeItem(HOUSEHOLD_LOCAL_STORAGE_KEY);
    } else {
      window.localStorage.setItem(HOUSEHOLD_LOCAL_STORAGE_KEY, JSON.stringify(conn));
    }
    window.dispatchEvent(new CustomEvent("moodbite-household-updated"));
  } catch {
    // Ignore storage errors
  }
}

export function getStoredCrdtMap(): HouseholdPantryCrdtMap {
  if (typeof window === "undefined" || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(HOUSEHOLD_CRDT_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as HouseholdPantryCrdtMap) : {};
  } catch {
    return {};
  }
}

function saveStoredCrdtMap(map: HouseholdPantryCrdtMap): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.setItem(HOUSEHOLD_CRDT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
}

export async function createHousehold(
  currentPantry: PantryItem[],
  displayName: string = "Kitchen Partner",
): Promise<LocalHouseholdConnection> {
  let inviteCode = generateInviteCode();
  const nowMs = Date.now();
  const fb = await getFirebaseServices();
  const actorUid = fb?.uid || getOrCreateLocalDeviceUid();
  const crdtMap = applyLocalPantryToCrdtMap({}, currentPantry, actorUid, nowMs);
  saveStoredCrdtMap(crdtMap);

  if (fb) {
    const maxAttempts = 5;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const ref = fb.firestore.doc(fb.db, "households", inviteCode);
        const existingSnap = await fb.firestore.getDoc(ref);
        if (existingSnap.exists()) {
          inviteCode = generateInviteCode();
          continue;
        }

        const payload: HouseholdCloudDoc = {
          inviteCode,
          createdByUid: fb.uid,
          memberUids: [fb.uid],
          pantryItems: crdtMap,
          activeCook: null,
          activeVoteId: null,
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        };
        await fb.firestore.setDoc(ref, payload);
        const conn: LocalHouseholdConnection = {
          inviteCode,
          displayName: displayName.trim() || "Partner",
          localUid: fb.uid,
          mode: "cloud",
          joinedAtMs: nowMs,
        };
        saveLocalHouseholdConnection(conn);
        return conn;
      } catch (err) {
        throw new Error(
          err instanceof Error && err.message
            ? err.message
            : "Unable to create cloud household right now. Check your connection and try again.",
        );
      }
    }
  }

  const localConn: LocalHouseholdConnection = {
    inviteCode,
    displayName: displayName.trim() || "Partner",
    localUid: actorUid,
    mode: "local",
    joinedAtMs: nowMs,
  };
  saveLocalHouseholdConnection(localConn);
  return localConn;
}

export async function joinHouseholdByCode(
  rawCode: string,
  currentPantry: PantryItem[],
  displayName: string = "Kitchen Partner",
): Promise<{ connection: LocalHouseholdConnection; mergedPantry: PantryItem[] }> {
  const inviteCode = rawCode
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);
  if (inviteCode.length !== 6) {
    throw new Error("Invite code must be 6 letters/numbers.");
  }

  const nowMs = Date.now();
  const fb = await getFirebaseServices();
  const actorUid = fb?.uid || getOrCreateLocalDeviceUid();
  const localCrdt = applyLocalPantryToCrdtMap(getStoredCrdtMap(), currentPantry, actorUid, nowMs);

  if (fb) {
    const ref = fb.firestore.doc(fb.db, "households", inviteCode);
    let snap: Awaited<ReturnType<typeof fb.firestore.getDoc>> | null = null;
    try {
      snap = await fb.firestore.getDoc(ref);
    } catch (err) {
      throw new Error(
        err instanceof Error && err.message
          ? err.message
          : "Unable to reach cloud household sync. Check your internet connection and try again.",
      );
    }

    if (snap) {
      if (!snap.exists()) {
        throw new Error(
          `Household invite code "${inviteCode}" was not found. Please check the 6-character code and try again.`,
        );
      }

      const mergeAndBuildJoinPatch = (remote: HouseholdCloudDoc) => {
        if (remote.memberUids.length >= 8 && !remote.memberUids.includes(fb.uid)) {
          throw new Error("This household is already full (maximum 8 members).");
        }
        const remoteMap = remote.pantryItems || {};
        const mergedCrdt = mergeHouseholdCrdtMaps(localCrdt, remoteMap);
        const remoteKeys = Object.keys(remoteMap);
        // Honor firestore.rules `isValidJoinByInviteCode`: preserve remote keys when remote <= 140
        const protectedKeys =
          remoteKeys.length <= CRDT_MAP_MAX_KEYS ? new Set(remoteKeys) : undefined;
        const evictedKeys = capCrdtMapInPlace(mergedCrdt, CRDT_MAP_MAX_KEYS, protectedKeys);
        const nextMembers = remote.memberUids.includes(fb.uid)
          ? remote.memberUids
          : [...remote.memberUids, fb.uid].slice(0, 8);
        const extraFields = remote.memberUids.includes(fb.uid) ? {} : { memberUids: nextMembers };
        const patch = buildCrdtCloudUpdatePatch({
          mergedMap: mergedCrdt,
          remoteMap,
          evictedKeys,
          deleteField: fb.firestore.deleteField,
          nowMs,
          extraFields,
        });
        return { mergedCrdt, patch };
      };

      let finalMergedCrdt: HouseholdPantryCrdtMap | null = null;
      if (fb.firestore.runTransaction) {
        await fb.firestore.runTransaction(fb.db, async (tx) => {
          const txSnap = await tx.get(ref);
          if (!txSnap.exists()) {
            throw new Error(
              `Household invite code "${inviteCode}" was not found. Please check the 6-character code and try again.`,
            );
          }
          const remote = txSnap.data() as HouseholdCloudDoc;
          const { mergedCrdt, patch } = mergeAndBuildJoinPatch(remote);
          finalMergedCrdt = mergedCrdt;
          if (patch) {
            tx.update(ref, patch);
          }
        });
      } else {
        const remote = snap.data() as HouseholdCloudDoc;
        const { mergedCrdt, patch } = mergeAndBuildJoinPatch(remote);
        finalMergedCrdt = mergedCrdt;
        if (patch) {
          await fb.firestore.updateDoc(ref, patch);
        }
      }

      const persistedCrdt = finalMergedCrdt || localCrdt;
      saveStoredCrdtMap(persistedCrdt);
      const conn: LocalHouseholdConnection = {
        inviteCode,
        displayName: displayName.trim() || "Partner",
        localUid: fb.uid,
        mode: "cloud",
        joinedAtMs: nowMs,
      };
      saveLocalHouseholdConnection(conn);
      return {
        connection: conn,
        mergedPantry: crdtMapToPantryItems(persistedCrdt, currentPantry),
      };
    }
  }

  saveStoredCrdtMap(localCrdt);
  const conn: LocalHouseholdConnection = {
    inviteCode,
    displayName: displayName.trim() || "Partner",
    localUid: actorUid,
    mode: "local",
    joinedAtMs: nowMs,
  };
  saveLocalHouseholdConnection(conn);
  return {
    connection: conn,
    mergedPantry: currentPantry,
  };
}

export async function leaveHousehold(): Promise<void> {
  const conn = getLocalHouseholdConnection();
  saveLocalHouseholdConnection(null);
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      window.localStorage.removeItem(HOUSEHOLD_CRDT_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  if (!conn || conn.mode !== "cloud") return;

  const fb = await getFirebaseServices();
  if (!fb) return;
  try {
    const ref = fb.firestore.doc(fb.db, "households", conn.inviteCode);
    const snap = await fb.firestore.getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as HouseholdCloudDoc;
      const remaining = (data.memberUids || []).filter((id) => id !== fb.uid);
      if (remaining.length > 0) {
        await fb.firestore.updateDoc(ref, {
          memberUids: remaining,
          updatedAtMs: Date.now(),
        });
      } else if (fb.firestore.deleteDoc) {
        await fb.firestore.deleteDoc(ref);
      }
    }
  } catch {
    // Non-blocking cleanup
  }
}

let inFlightCloudSyncPromise: Promise<void> | null = null;
let hasQueuedCloudSync = false;

export async function syncLocalPantryToHousehold(nextPantry: PantryItem[]): Promise<void> {
  const conn = getLocalHouseholdConnection();
  if (!conn) return;

  const nowMs = Date.now();
  const prevMap = getStoredCrdtMap();
  const localBufferLimit = conn.mode === "cloud" ? CRDT_MAP_MAX_KEYS * 2 : CRDT_MAP_MAX_KEYS;
  const updatedMap = applyLocalPantryToCrdtMap(
    prevMap,
    nextPantry,
    conn.localUid,
    nowMs,
    localBufferLimit,
  );
  saveStoredCrdtMap(updatedMap);

  if (conn.mode !== "cloud") return;

  if (inFlightCloudSyncPromise) {
    hasQueuedCloudSync = true;
    return inFlightCloudSyncPromise;
  }

  const runCloudSync = async () => {
    do {
      hasQueuedCloudSync = false;
      const fb = await getFirebaseServices();
      if (!fb) return;

      const activeConn = getLocalHouseholdConnection();
      if (!activeConn || activeConn.mode !== "cloud") return;

      try {
        const ref = fb.firestore.doc(fb.db, "households", activeConn.inviteCode);
        const computeSyncPatch = (remote: HouseholdCloudDoc) => {
          const remoteMap = remote.pantryItems || {};
          const latestLocalMap = getStoredCrdtMap();
          const merged = mergeHouseholdCrdtMaps(latestLocalMap, remoteMap);
          const evictedKeys = capCrdtMapInPlace(merged);
          const patch = buildCrdtCloudUpdatePatch({
            mergedMap: merged,
            remoteMap,
            evictedKeys,
            deleteField: fb.firestore.deleteField,
            nowMs: Date.now(),
          });
          return { merged, patch };
        };

        let committedMerged: HouseholdPantryCrdtMap | null = null;
        if (fb.firestore.runTransaction) {
          await fb.firestore.runTransaction(fb.db, async (tx) => {
            const snap = await tx.get(ref);
            if (!snap.exists()) return;
            const remote = snap.data() as HouseholdCloudDoc;
            const { merged, patch } = computeSyncPatch(remote);
            committedMerged = merged;
            if (patch) {
              tx.update(ref, patch);
            }
          });
        } else {
          const snap = await fb.firestore.getDoc(ref);
          if (!snap.exists()) return;
          const remote = snap.data() as HouseholdCloudDoc;
          const { merged, patch } = computeSyncPatch(remote);
          committedMerged = merged;
          if (patch) {
            await fb.firestore.updateDoc(ref, patch);
          }
        }
        if (committedMerged) {
          saveStoredCrdtMap(committedMerged);
        }
      } catch {
        // Non-blocking offline resilience
        return;
      }
    } while (hasQueuedCloudSync);
  };

  inFlightCloudSyncPromise = runCloudSync().finally(() => {
    inFlightCloudSyncPromise = null;
  });
  return inFlightCloudSyncPromise;
}

/**
 * Flushes any locally buffered household CRDT pantry edits to Firestore when reconnecting online
 * without re-diffing potentially stale React state.
 */
export async function flushHouseholdSync(): Promise<void> {
  const conn = getLocalHouseholdConnection();
  if (!conn || conn.mode !== "cloud") return;
  const currentPantry = crdtMapToPantryItems(getStoredCrdtMap());
  await syncLocalPantryToHousehold(currentPantry);
}

export async function broadcastActiveCookToHousehold(
  activeCook: Omit<HouseholdActiveCookBanner, "updatedByUid"> | null,
): Promise<void> {
  const conn = getLocalHouseholdConnection();
  if (!conn || conn.mode !== "cloud") return;
  const fb = await getFirebaseServices();
  if (!fb) return;

  try {
    const ref = fb.firestore.doc(fb.db, "households", conn.inviteCode);
    if (!activeCook) {
      const snap = await fb.firestore.getDoc(ref);
      if (snap.exists()) {
        const remote = snap.data() as HouseholdCloudDoc;
        if (remote.activeCook?.updatedByUid && remote.activeCook.updatedByUid !== fb.uid) {
          return;
        }
      }
    }
    await fb.firestore.updateDoc(ref, {
      activeCook: activeCook ? { ...activeCook, updatedByUid: fb.uid } : null,
      updatedAtMs: Date.now(),
    });
  } catch {
    // Safe ignore
  }
}

export function subscribeToHouseholdUpdates(
  onUpdate: (payload: {
    mergedPantry: PantryItem[];
    partnerActiveCook?: HouseholdActiveCookBanner | null;
    activeVoteId: string | null;
  }) => void,
  getCurrentLocalPantry: () => PantryItem[],
): () => void {
  const conn = getLocalHouseholdConnection();
  if (!conn) {
    return () => {};
  }

  let unsubFirestore: (() => void) | null = null;
  let cancelled = false;

  const onLocalVoteEvent = (evt: Event) => {
    const custom = evt as CustomEvent<PartnerVoteSession>;
    const detail = custom.detail;
    if (detail?.voteId && (!detail.householdId || detail.householdId === conn.inviteCode)) {
      onUpdate({
        mergedPantry: getCurrentLocalPantry(),
        activeVoteId: detail.voteId,
      });
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("moodbite-partner-vote-updated", onLocalVoteEvent);
  }

  if (conn.mode === "cloud") {
    void getFirebaseServices().then((fb) => {
      if (!fb || cancelled) return;
      unsubFirestore = fb.firestore.onSnapshot(
        fb.firestore.doc(fb.db, "households", conn.inviteCode),
        (snap) => {
          if (!snap.exists()) return;
          const data = snap.data() as HouseholdCloudDoc;
          const localMap = getStoredCrdtMap();
          const mergedMap = mergeHouseholdCrdtMaps(localMap, data.pantryItems || {});
          saveStoredCrdtMap(mergedMap);
          const mergedPantry = crdtMapToPantryItems(mergedMap, getCurrentLocalPantry());
          const partnerCook =
            data.activeCook && data.activeCook.updatedByUid !== fb.uid ? data.activeCook : null;
          onUpdate({
            mergedPantry,
            partnerActiveCook: partnerCook,
            activeVoteId: data.activeVoteId || null,
          });
        },
        () => {
          // Ignore transient network errors
        },
      );
    });
  }

  return () => {
    cancelled = true;
    unsubFirestore?.();
    if (typeof window !== "undefined") {
      window.removeEventListener("moodbite-partner-vote-updated", onLocalVoteEvent);
    }
  };
}

// ============================================================================
// Partner Vibe Vote (2-Option Zero-Install Mobile Ballot + 12h TTL)
// ============================================================================

export function dishToVoteOption(dish: DishConcept, fallbackId: string): PartnerVoteOption {
  const tier = dish.tiers?.basic || dish.tiers?.lazy || dish.tiers?.chef;
  const rawMinutes = tier?.wallClockMinutes || tier?.timeMinutes || dish.estimatedBaseMinutes || 20;
  const clampedMinutes = Number.isFinite(rawMinutes)
    ? Math.max(1, Math.min(360, Math.round(rawMinutes)))
    : 20;
  return {
    id: (dish.id || fallbackId).slice(0, 100),
    title: (dish.title || "Tonight's Dinner").slice(0, 240),
    subtitle: (
      dish.subtitle ||
      dish.shortDescription ||
      tier?.description ||
      "Fresh pantry dinner"
    ).slice(0, 600),
    timeMinutes: clampedMinutes,
    sinkSummary: (tier?.sinkLoad?.summaryBadge || "1 Pan • Quick Cleanup").slice(0, 200),
    cuisineTag: (dish.cuisineTag || "Homestyle").slice(0, 120),
  };
}

export function isPartnerVoteExpired(
  vote: PartnerVoteSession,
  nowMs: number = Date.now(),
): boolean {
  return nowMs >= vote.expiresAtMs;
}

/**
 * Encodes a compact URL-safe fallback payload so zero-install ballot links still render
 * cleanly even if opened while offline or before cloud Firebase env vars are set.
 */
export function encodeCompactBallotToken(vote: PartnerVoteSession): string {
  try {
    const min = {
      v: vote.voteId,
      c: vote.creatorName,
      e: vote.expiresAtMs,
      a: [
        vote.optionA.id,
        vote.optionA.title.slice(0, 60),
        vote.optionA.timeMinutes,
        vote.optionA.sinkSummary.slice(0, 32),
      ],
      b: [
        vote.optionB.id,
        vote.optionB.title.slice(0, 60),
        vote.optionB.timeMinutes,
        vote.optionB.sinkSummary.slice(0, 32),
      ],
    };
    const json = JSON.stringify(min);
    if (typeof btoa === "function") {
      return encodeURIComponent(btoa(unescape(encodeURIComponent(json))));
    }
    return encodeURIComponent(Buffer.from(json, "utf-8").toString("base64"));
  } catch {
    return "";
  }
}

export function decodeCompactBallotToken(token: string): PartnerVoteSession | null {
  if (!token) return null;
  try {
    const rawB64 = decodeURIComponent(token);
    const json =
      typeof atob === "function"
        ? decodeURIComponent(escape(atob(rawB64)))
        : Buffer.from(rawB64, "base64").toString("utf-8");
    const parsed = JSON.parse(json) as {
      v: string;
      c: string;
      e: number;
      a: [string, string, number, string];
      b: [string, string, number, string];
    };
    if (!parsed?.v || !Array.isArray(parsed.a) || !Array.isArray(parsed.b)) return null;
    return {
      voteId: parsed.v,
      householdId: null,
      creatorUid: "offline_creator",
      creatorName: parsed.c || "Your Partner",
      optionA: {
        id: parsed.a[0] || "opt_a",
        title: parsed.a[1] || "Option A",
        subtitle: "",
        timeMinutes: Number(parsed.a[2]) || 20,
        sinkSummary: parsed.a[3] || "1 Pan",
        cuisineTag: "Dinner",
      },
      optionB: {
        id: parsed.b[0] || "opt_b",
        title: parsed.b[1] || "Option B",
        subtitle: "",
        timeMinutes: Number(parsed.b[2]) || 20,
        sinkSummary: parsed.b[3] || "1 Pan",
        cuisineTag: "Dinner",
      },
      selectedOptionId: null,
      voterUid: null,
      voterPledgedDishes: false,
      votedAtMs: null,
      createdAtMs: parsed.e - VOTE_TTL_MS,
      expiresAtMs: parsed.e,
    };
  } catch {
    return null;
  }
}

function saveLocalVoteSession(session: PartnerVoteSession): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(LOCAL_VOTES_STORAGE_KEY);
    const map: Record<string, PartnerVoteSession> = raw ? JSON.parse(raw) : {};
    map[session.voteId] = session;
    window.localStorage.setItem(LOCAL_VOTES_STORAGE_KEY, JSON.stringify(map));
    window.dispatchEvent(new CustomEvent("moodbite-partner-vote-updated", { detail: session }));
  } catch {
    // Safe ignore
  }
}

function getLocalVoteSession(voteId: string): PartnerVoteSession | null {
  if (typeof window === "undefined" || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(LOCAL_VOTES_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, PartnerVoteSession>;
    return map[voteId] || null;
  } catch {
    return null;
  }
}

export async function createPartnerVoteSession(params: {
  dishA: DishConcept;
  dishB: DishConcept;
  creatorName?: string;
  nowMs?: number;
}): Promise<{
  session: PartnerVoteSession;
  shareUrl: string;
  notifiedHousehold: boolean;
}> {
  const nowMs = params.nowMs ?? Date.now();
  const voteId = `vote_${nowMs.toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const conn = getLocalHouseholdConnection();
  const fb = await getFirebaseServices();
  const creatorUid = fb?.uid || getOrCreateLocalDeviceUid();

  const session: PartnerVoteSession = {
    voteId,
    householdId: conn?.inviteCode || null,
    creatorUid,
    creatorName: (params.creatorName || conn?.displayName || "Your Partner").slice(0, 60),
    optionA: dishToVoteOption(params.dishA, "option_a"),
    optionB: dishToVoteOption(params.dishB, "option_b"),
    selectedOptionId: null,
    voterUid: null,
    voterPledgedDishes: false,
    votedAtMs: null,
    createdAtMs: nowMs,
    expiresAtMs: nowMs + VOTE_TTL_MS,
  };

  saveLocalVoteSession(session);

  let savedToCloud = false;
  let notifiedHousehold = Boolean(conn?.inviteCode);

  if (fb) {
    try {
      await fb.firestore.setDoc(fb.firestore.doc(fb.db, "votes", voteId), session);
      savedToCloud = true;
      if (conn?.mode === "cloud") {
        await fb.firestore
          .updateDoc(fb.firestore.doc(fb.db, "households", conn.inviteCode), {
            activeVoteId: voteId,
            updatedAtMs: nowMs,
          })
          .catch(() => {});
        notifiedHousehold = true;
      }
    } catch {
      // Local + compact URL token fallback remains active
    }
  }

  const origin = getPublicAppBaseUrl();
  const token = savedToCloud ? "" : encodeCompactBallotToken(session);
  const shareUrl = `${origin}/?vote=${encodeURIComponent(voteId)}${token ? `&b=${token}` : ""}`;

  return { session, shareUrl, notifiedHousehold };
}

export async function fetchPartnerVoteSession(
  voteId: string,
  fallbackToken?: string | null,
): Promise<PartnerVoteSession | null> {
  const fb = await getFirebaseServices();
  if (fb) {
    try {
      const snap = await fb.firestore.getDoc(fb.firestore.doc(fb.db, "votes", voteId));
      if (snap.exists()) {
        return snap.data() as PartnerVoteSession;
      }
    } catch {
      // Fall back to local/token
    }
  }

  const local = getLocalVoteSession(voteId);
  if (local) return local;
  if (fallbackToken) return decodeCompactBallotToken(fallbackToken);
  return null;
}

export async function castPartnerVote(params: {
  session: PartnerVoteSession;
  selectedOptionId: string;
  pledgeDishes: boolean;
  nowMs?: number;
}): Promise<PartnerVoteSession> {
  const nowMs = params.nowMs ?? Date.now();
  if (isPartnerVoteExpired(params.session, nowMs)) {
    throw new Error("This dinner vote has expired (12-hour window ended).");
  }
  if (
    params.selectedOptionId !== params.session.optionA.id &&
    params.selectedOptionId !== params.session.optionB.id
  ) {
    throw new Error("Selected option does not belong to this ballot.");
  }

  const fb = await getFirebaseServices();
  const voterUid = fb?.uid || getOrCreateLocalDeviceUid();

  const updated: PartnerVoteSession = {
    ...params.session,
    selectedOptionId: params.selectedOptionId,
    voterUid,
    voterPledgedDishes: Boolean(params.pledgeDishes),
    votedAtMs: nowMs,
  };

  saveLocalVoteSession(updated);

  if (fb) {
    try {
      await fb.firestore.updateDoc(fb.firestore.doc(fb.db, "votes", params.session.voteId), {
        selectedOptionId: updated.selectedOptionId,
        voterUid,
        voterPledgedDishes: updated.voterPledgedDishes,
        votedAtMs: nowMs,
      });
    } catch (err: unknown) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String((err as { code?: unknown }).code || "")
          : "";
      if (
        code === "permission-denied" ||
        code === "not-found" ||
        code === "already-exists" ||
        code === "invalid-argument" ||
        code === "failed-precondition"
      ) {
        saveLocalVoteSession(params.session);
        throw new Error(getTranslations().settings.ballotSubmitError);
      }
      // Transient transport error: keep local vote state
    }
  }

  return updated;
}

export function subscribeToPartnerVote(
  voteId: string,
  onResolved: (vote: PartnerVoteSession) => void,
): () => void {
  let unsubFirestore: (() => void) | null = null;
  let cancelled = false;

  const onLocalEvent = (evt: Event) => {
    const custom = evt as CustomEvent<PartnerVoteSession>;
    if (custom.detail?.voteId === voteId && custom.detail.selectedOptionId) {
      onResolved(custom.detail);
    }
  };
  const onStorage = (evt: StorageEvent) => {
    if (evt.key === LOCAL_VOTES_STORAGE_KEY) {
      const latest = getLocalVoteSession(voteId);
      if (latest?.selectedOptionId) {
        onResolved(latest);
      }
    }
  };

  if (typeof window !== "undefined") {
    window.addEventListener("moodbite-partner-vote-updated", onLocalEvent);
    window.addEventListener("storage", onStorage);
  }

  void getFirebaseServices().then((fb) => {
    if (!fb || cancelled) return;
    unsubFirestore = fb.firestore.onSnapshot(
      fb.firestore.doc(fb.db, "votes", voteId),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as PartnerVoteSession;
        if (data.selectedOptionId) {
          saveLocalVoteSession(data);
          onResolved(data);
        }
      },
      () => {},
    );
  });

  return () => {
    cancelled = true;
    unsubFirestore?.();
    if (typeof window !== "undefined") {
      window.removeEventListener("moodbite-partner-vote-updated", onLocalEvent);
      window.removeEventListener("storage", onStorage);
    }
  };
}
