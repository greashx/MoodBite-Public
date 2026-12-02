import test, { describe, beforeEach } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import {
  VOTE_TTL_MS,
  CRDT_MAP_MAX_KEYS,
  generateInviteCode,
  mergeHouseholdPantries,
  mergeHouseholdCrdtMaps,
  applyLocalPantryToCrdtMap,
  createHousehold,
  joinHouseholdByCode,
  leaveHousehold,
  getLocalHouseholdConnection,
  syncLocalPantryToHousehold,
  createPartnerVoteSession,
  decodeCompactBallotToken,
  castPartnerVote,
  isPartnerVoteExpired,
  subscribeToHouseholdUpdates,
} from "../src/services/householdSyncService";
import { getPublicAppBaseUrl } from "../src/lib/apiConfig";
import {
  resetFirebaseClientCacheForTests,
  setFirebaseServicesForTests,
  type FirebaseRuntimeServices,
} from "../src/lib/firebase/client";
import type { DishConcept, PantryItem, TierData } from "../src/lib/moodbite/types";

function installMockBrowserWindow() {
  const store = new Map<string, string>();
  const listeners = new Map<string, Set<(evt: any) => void>>();
  const mockLocalStorage = {
    get length() {
      return store.size;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(k: string) {
      return store.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      store.set(k, String(v));
    },
    removeItem(k: string) {
      store.delete(k);
    },
    clear() {
      store.clear();
    },
  };

  (globalThis as any).localStorage = mockLocalStorage;
  (globalThis as any).window = {
    localStorage: mockLocalStorage,
    location: { origin: "https://moodbite.app", search: "" },
    addEventListener(type: string, cb: (evt: any) => void) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(cb);
    },
    removeEventListener(type: string, cb: (evt: any) => void) {
      listeners.get(type)?.delete(cb);
    },
    dispatchEvent(evt: any) {
      const set = listeners.get(evt?.type);
      if (set) {
        for (const fn of set) fn(evt);
      }
      return true;
    },
  };
  if (typeof (globalThis as any).CustomEvent === "undefined") {
    (globalThis as any).CustomEvent = class CustomEvent {
      type: string;
      detail: any;
      constructor(type: string, init?: { detail?: any }) {
        this.type = type;
        this.detail = init?.detail;
      }
    };
  }
  // Mock fetch to simulate offline / unconfigured /api/firebase-config
  (globalThis as any).fetch = async () => ({
    ok: true,
    json: async () => ({ configured: false, config: null }),
  });
}

function makeMockDish(id: string, title: string, minutes: number): DishConcept {
  const tier: TierData = {
    id: "basic",
    title: "Basic",
    badge: "BASIC",
    description: `${title} description`,
    timeMinutes: minutes,
    wallClockMinutes: minutes,
    timeEstimate: `${minutes}m`,
    equipment: ["Skillet"],
    keyTechnique: "Sear",
    sinkLoad: {
      vessels: 1,
      colanderRequired: false,
      cuttingBoardRequired: true,
      shearsFriendly: true,
      summaryBadge: "1 Pan • 1 Board",
    },
    ingredients: [{ name: "Garlic", amount: "2 cloves", status: "HAVE", substitutes: [] }],
    steps: [{ stepNumber: 1, instruction: "Sear gently.", timerSeconds: 180 }],
  };
  return {
    id,
    title,
    subtitle: `Crispy weeknight ${title}`,
    cuisineTag: "Mediterranean",
    archetype: "pan-sear",
    servings: 2,
    vibeTags: ["Cozy"],
    tiers: { lazy: tier, basic: tier, chef: tier },
  };
}

describe("Phase 4: Frictionless Household Sync & Partner Vibe Vote", () => {
  beforeEach(() => {
    installMockBrowserWindow();
    resetFirebaseClientCacheForTests();
  });

  test("1. Deterministic CRDT LWW pantry merge preserves concurrent additions and honors newer tombstones without clobbering", () => {
    const basePantry: PantryItem[] = [
      { name: "Chicken Breast", amount: "500g", freshness: "fresh", itemState: "raw" },
      { name: "Garlic", amount: "1 bulb", freshness: "fresh", itemState: "raw" },
    ];

    // Phone A adds Spinach at t=2000
    const deviceAPantry: PantryItem[] = [
      ...basePantry,
      { name: "Spinach", amount: "200g", freshness: "use_tonight", itemState: "raw" },
    ];

    // Phone B simultaneously adds Eggs AND depletes Chicken Breast at t=2500
    const deviceBPantry: PantryItem[] = [
      { name: "Garlic", amount: "1 bulb", freshness: "fresh", itemState: "raw" },
      { name: "Eggs", amount: "6 pcs", freshness: "fresh", itemState: "raw" },
    ];

    const { mergedPantry, mergedCrdtMap } = mergeHouseholdPantries({
      basePantry,
      deviceAPantry,
      deviceAUid: "uid_alice",
      deviceATimestampMs: 2000,
      deviceBPantry,
      deviceBUid: "uid_bob",
      deviceBTimestampMs: 2500,
    });

    const names = mergedPantry.map((i) => i.name).sort();
    assert.deepStrictEqual(
      names,
      ["Eggs", "Garlic", "Spinach"],
      "Both Spinach (Phone A) and Eggs (Phone B) must survive, while depleted Chicken Breast is tombstoned",
    );
    assert.strictEqual(mergedCrdtMap["chicken_breast"]?.deleted, true);

    // Commutativity check on identical timestamps
    const map1 = applyLocalPantryToCrdtMap(
      {},
      [{ name: "Milk", amount: "500ml", freshness: "fresh" }],
      "uid_a",
      5000,
    );
    const map2 = applyLocalPantryToCrdtMap(
      {},
      [{ name: "Milk", amount: "1L", freshness: "use_tonight" }],
      "uid_b",
      5000,
    );
    const ab = mergeHouseholdCrdtMaps(map1, map2);
    const ba = mergeHouseholdCrdtMaps(map2, map1);
    assert.deepStrictEqual(
      ab,
      ba,
      "CRDT map merge must be strictly commutative even on identical millisecond timestamps",
    );
  });

  test("2. Zero-signup 6-char invite codes & 100% graceful offline fallback when Firebase is unconfigured", async () => {
    for (let i = 0; i < 20; i++) {
      const code = generateInviteCode();
      assert.match(code, /^[A-Z0-9]{6}$/, "Invite code must be 6 uppercase alphanumeric chars");
    }

    const conn = await createHousehold(
      [{ name: "Salmon", amount: "300g", freshness: "fresh" }],
      "Chef Sam",
    );
    assert.strictEqual(conn.mode, "local");
    assert.match(conn.inviteCode, /^[A-Z0-9]{6}$/);
    assert.strictEqual(getLocalHouseholdConnection()?.inviteCode, conn.inviteCode);

    await assert.rejects(
      () => joinHouseholdByCode("ABC", [], "Partner"),
      /6 letters\/numbers/,
      "Short invite code must fail validation cleanly",
    );

    const joined = await joinHouseholdByCode("K9P4M2", [{ name: "Rice", amount: "1 cup" }], "Alex");
    assert.strictEqual(joined.connection.inviteCode, "K9P4M2");
    assert.strictEqual(joined.mergedPantry.length, 1);

    await leaveHousehold();
    assert.strictEqual(getLocalHouseholdConnection(), null);
  });

  test("3. Partner Vibe Vote creates 2-card ballot, encodes offline fallback token, records dish-washing pledge, and enforces 12h TTL", async () => {
    const dishA = makeMockDish("dish_a", "Crispy Lemon Chicken", 18);
    const dishB = makeMockDish("dish_b", "Creamy Garlic Orzo", 15);
    const createdAt = 1_700_000_000_000;

    const { session, shareUrl } = await createPartnerVoteSession({
      dishA,
      dishB,
      creatorName: "Maya",
      nowMs: createdAt,
    });

    assert.strictEqual(session.optionA.title, "Crispy Lemon Chicken");
    assert.strictEqual(session.optionB.title, "Creamy Garlic Orzo");
    assert.strictEqual(session.expiresAtMs - session.createdAtMs, VOTE_TTL_MS);
    assert.ok(shareUrl.includes(`vote=${encodeURIComponent(session.voteId)}`));
    assert.ok(shareUrl.includes("&b="), "Share URL must include compact offline fallback token");

    // Extract &b= token and verify zero-install offline ballot reconstruction
    const parsedUrl = new URL(shareUrl);
    const bToken = parsedUrl.searchParams.get("b");
    assert.ok(bToken);
    const decoded = decodeCompactBallotToken(bToken!);
    assert.ok(decoded);
    assert.strictEqual(decoded!.voteId, session.voteId);
    assert.strictEqual(decoded!.optionA.title, "Crispy Lemon Chicken");
    assert.strictEqual(decoded!.optionB.title, "Creamy Garlic Orzo");

    // Cast valid vote with dish-washing pledge
    const voted = await castPartnerVote({
      session,
      selectedOptionId: "dish_b",
      pledgeDishes: true,
      nowMs: createdAt + 60_000,
    });
    assert.strictEqual(voted.selectedOptionId, "dish_b");
    assert.strictEqual(voted.voterPledgedDishes, true);
    assert.strictEqual(voted.votedAtMs, createdAt + 60_000);

    // Reject expired vote after 12h TTL
    const afterExpiry = createdAt + VOTE_TTL_MS + 1;
    assert.strictEqual(isPartnerVoteExpired(session, afterExpiry), true);
    await assert.rejects(
      () =>
        castPartnerVote({
          session,
          selectedOptionId: "dish_a",
          pledgeDishes: false,
          nowMs: afterExpiry,
        }),
      /expired/,
      "Votes submitted after the 12-hour TTL window must be rejected",
    );
  });

  test("4. Firestore rules forbid enumeration (allow list: if false) and firebase-config endpoint leaks zero hardcoded keys", () => {
    const rootDir = process.cwd();
    const rulesSrc = fs.readFileSync(path.join(rootDir, "firestore.rules"), "utf8");
    const listDenials = rulesSrc.match(/allow\s+list:\s*if\s+false;/g) || [];
    assert.ok(
      listDenials.length >= 2,
      "firestore.rules must explicitly set `allow list: if false;` on both households and votes collections",
    );
    assert.ok(
      rulesSrc.includes("^[A-Z0-9]{6}$") && rulesSrc.includes("resource.data.expiresAtMs"),
      "firestore.rules must validate 6-char household invite codes and vote expiration timestamps",
    );

    const fbEndpointSrc = fs.readFileSync(
      path.join(rootDir, "server/api/firebase-config.get.ts"),
      "utf8",
    );
    assert.ok(
      !/AIzaSy[A-Za-z0-9_-]{20,}/.test(fbEndpointSrc),
      "firebase-config.get.ts must read credentials strictly from runtime env and embed zero hardcoded keys",
    );

    const serverSrc = fs.readFileSync(path.join(rootDir, "src/server.ts"), "utf8");
    assert.ok(
      serverSrc.includes('"/api/firebase-config"') && serverSrc.includes("firebaseConfigHandler"),
      "src/server.ts must mount and route /api/firebase-config in production SSR builds",
    );
  });

  test("5. Partner Vibe Vote notifies connected household partner in-app and resolves hosted URL instead of localhost", async () => {
    // Simulate Android Capacitor / localhost origin
    (globalThis as any).window.location = {
      origin: "https://localhost",
      hostname: "localhost",
      protocol: "https:",
      search: "",
    };

    const publicBase = getPublicAppBaseUrl();
    assert.ok(
      !publicBase.includes("localhost") && publicBase.startsWith("https://"),
      `getPublicAppBaseUrl() must never return localhost (got ${publicBase})`,
    );

    const conn = await createHousehold(
      [{ name: "Pasta", amount: "200g", freshness: "fresh" }],
      "Chef Sam",
    );
    assert.strictEqual(conn.inviteCode.length, 6);

    let receivedVoteId: string | null = null;
    const unsub = subscribeToHouseholdUpdates(
      ({ activeVoteId }) => {
        if (activeVoteId) receivedVoteId = activeVoteId;
      },
      () => [],
    );

    const dishA = makeMockDish("opt_1", "Homestyle Cheese & Pasta", 22);
    const dishB = makeMockDish("opt_2", "Pan-Seared Pasta & Tomatoes Skillet", 21);
    const { session, shareUrl, notifiedHousehold } = await createPartnerVoteSession({
      dishA,
      dishB,
      creatorName: "Kitchen Partner",
    });

    unsub();

    assert.strictEqual(notifiedHousehold, true, "Connected household must be notified");
    assert.strictEqual(
      receivedVoteId,
      session.voteId,
      "Household listener must receive activeVoteId notification",
    );
    assert.ok(
      !shareUrl.includes("localhost"),
      `Share URL must use hosted domain and never localhost (got ${shareUrl})`,
    );
  });

  test("6. Cloud sync uses diffCrdtMapForCloudWrite + deleteField() inside transactions and createHousehold retries invite collisions", async () => {
    const DELETE_SENTINEL = Symbol("deleteField");
    const docs = new Map<string, any>();
    docs.set("TAKEN1", {
      inviteCode: "TAKEN1",
      createdByUid: "uid_other",
      memberUids: ["uid_other"],
      pantryItems: {},
      activeCook: null,
      activeVoteId: null,
      createdAtMs: 1000,
      updatedAtMs: 1000,
    });

    let getCount = 0;
    const updateCalls: Array<Record<string, any>> = [];
    let transactionCount = 0;

    const applyPatchToDoc = (docKey: string, patch: Record<string, any>) => {
      const current = docs.get(docKey) || {};
      const next = { ...current, pantryItems: { ...(current.pantryItems || {}) } };
      for (const [k, v] of Object.entries(patch)) {
        if (k.startsWith("pantryItems.")) {
          const subKey = k.slice("pantryItems.".length);
          if (v === DELETE_SENTINEL) {
            delete next.pantryItems[subKey];
          } else {
            next.pantryItems[subKey] = v;
          }
        } else {
          next[k] = v;
        }
      }
      docs.set(docKey, next);
    };

    const mockServices: FirebaseRuntimeServices = {
      app: {} as any,
      auth: {} as any,
      db: {} as any,
      uid: "uid_alice",
      firestore: {
        doc: ((_db: unknown, col = "", id = "") => ({
          path: `${col}/${id}`,
          id,
        })) as unknown as FirebaseRuntimeServices["firestore"]["doc"],
        deleteField: (() => DELETE_SENTINEL) as any,
        getDoc: (async (ref: any) => {
          getCount++;
          // Simulate collision on very first invite lookup
          if (getCount === 1 && !docs.has(ref.id)) {
            return { exists: () => true, data: () => docs.get("TAKEN1") } as any;
          }
          const found = docs.get(ref.path);
          return { exists: () => Boolean(found), data: () => found } as any;
        }) as any,
        setDoc: (async (ref: any, data: any) => {
          docs.set(ref.path, JSON.parse(JSON.stringify(data)));
        }) as any,
        updateDoc: (async (ref: any, patch: any) => {
          updateCalls.push(patch);
          applyPatchToDoc(ref.path, patch);
        }) as any,
        runTransaction: (async (_db: any, fn: any) => {
          transactionCount++;
          const tx = {
            get: async (ref: any) => {
              const found = docs.get(ref.path);
              return { exists: () => Boolean(found), data: () => found } as any;
            },
            update: (ref: any, patch: any) => {
              updateCalls.push(patch);
              applyPatchToDoc(ref.path, patch);
            },
          };
          return await fn(tx);
        }) as any,
        onSnapshot: (() => () => {}) as any,
        deleteDoc: (async () => {}) as any,
      },
    };

    setFirebaseServicesForTests(mockServices);

    // 1. Verify collision retry during createHousehold
    const initialItems: PantryItem[] = [];
    for (let i = 1; i <= CRDT_MAP_MAX_KEYS; i++) {
      initialItems.push({
        name: `Item ${i}`,
        amount: "100g",
        freshness: "fresh",
        addedAt: new Date(1_700_000_000_000 + i * 1000).toISOString(),
      });
    }
    const conn = await createHousehold(initialItems, "Alice");
    assert.strictEqual(conn.mode, "cloud");
    assert.strictEqual(getCount, 2, "Must check collision first and retry with fresh invite code");

    const householdDocPath = `households/${conn.inviteCode}`;
    assert.strictEqual(
      Object.keys(docs.get(householdDocPath).pantryItems).length,
      CRDT_MAP_MAX_KEYS,
    );

    // 2. Delete Item 1 and add Item 141 -> syncLocalPantryToHousehold must use transaction + deleteField()
    const nextItems = [
      ...initialItems.slice(1),
      { name: "Item 141", amount: "200g", freshness: "fresh" as const },
    ];
    await syncLocalPantryToHousehold(nextItems);

    assert.ok(transactionCount >= 1, "syncLocalPantryToHousehold must execute via runTransaction");
    const lastPatch = updateCalls[updateCalls.length - 1]!;
    assert.ok("pantryItems.item_141" in lastPatch, "Patch must use field-path upsert for new item");
    assert.strictEqual(
      lastPatch["pantryItems.item_1"],
      DELETE_SENTINEL,
      "Evicted tombstone key must be removed in Firestore via deleteField()",
    );
    assert.strictEqual(
      Object.keys(docs.get(householdDocPath).pantryItems).length,
      CRDT_MAP_MAX_KEYS,
      "Firestore pantryItems size must remain capped at CRDT_MAP_MAX_KEYS",
    );
  });

  test("5. Cloud household create and join propagate errors when Firebase is active instead of falling back silently", async () => {
    const mockFailingFirebase: FirebaseRuntimeServices = {
      app: {} as any,
      auth: {} as any,
      db: {} as any,
      uid: "uid_alice",
      firestore: {
        doc: ((_db: any, col: string, id: string) => ({ path: `${col}/${id}`, id })) as any,
        deleteField: (() => ({})) as any,
        getDoc: (async () => {
          throw new Error("Simulated Firestore network timeout");
        }) as any,
        setDoc: (async () => {}) as any,
        updateDoc: (async () => {}) as any,
        runTransaction: (async () => {}) as any,
        onSnapshot: (() => () => {}) as any,
        deleteDoc: (async () => {}) as any,
      },
    };

    setFirebaseServicesForTests(mockFailingFirebase);

    await assert.rejects(
      () => createHousehold([{ name: "Eggs", amount: "4 pcs", freshness: "fresh" }], "Alice"),
      /Simulated Firestore network timeout/,
      "createHousehold must throw on active cloud failure rather than returning mode: local",
    );

    await assert.rejects(
      () => joinHouseholdByCode("K9P4M2", [{ name: "Rice", amount: "1 cup" }], "Alice"),
      /Simulated Firestore network timeout/,
      "joinHouseholdByCode must throw on active cloud failure rather than returning mode: local",
    );
  });
});
