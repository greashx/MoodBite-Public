/**
 * Firebase Modular Client Initializer with 100% Deterministic Offline Fallback
 *
 * Fetches runtime Firebase options from `/api/firebase-config` so zero API keys
 * are baked into static client bundles. Uses Firebase Anonymous Auth + Cloud Firestore
 * when configured, and gracefully degrades to `null` (local-only mode) when offline
 * or when Firebase environment variables are not configured.
 */

import type { FirebaseApp, FirebaseOptions } from "firebase/app";
import type { Auth } from "firebase/auth";
import type {
  Firestore,
  deleteDoc as firestoreDeleteDocFn,
  deleteField as firestoreDeleteFieldFn,
  doc as firestoreDocFn,
  getDoc as firestoreGetDocFn,
  onSnapshot as firestoreOnSnapshotFn,
  runTransaction as firestoreRunTransactionFn,
  setDoc as firestoreSetDocFn,
  updateDoc as firestoreUpdateDocFn,
} from "firebase/firestore";
import { resolveApiUrl } from "@/lib/apiConfig";
import { getPreferences } from "@/services/storageService";

export interface FirebaseFirestoreOps {
  deleteDoc?: typeof firestoreDeleteDocFn;
  deleteField?: typeof firestoreDeleteFieldFn;
  doc: typeof firestoreDocFn;
  getDoc: typeof firestoreGetDocFn;
  onSnapshot: typeof firestoreOnSnapshotFn;
  runTransaction?: typeof firestoreRunTransactionFn;
  setDoc: typeof firestoreSetDocFn;
  updateDoc: typeof firestoreUpdateDocFn;
}

export interface FirebaseRuntimeServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  uid: string;
  firestore: FirebaseFirestoreOps;
}

let cachedInitPromise: Promise<FirebaseRuntimeServices | null> | null = null;
let cachedConfigChecked = false;
let cachedIsConfigured = false;
let testOverrideServices: FirebaseRuntimeServices | null | undefined = undefined;

export function isFirebaseCloudActiveSync(): boolean {
  return cachedConfigChecked && cachedIsConfigured;
}

export function resetFirebaseClientCacheForTests(): void {
  cachedInitPromise = null;
  cachedConfigChecked = false;
  cachedIsConfigured = false;
  testOverrideServices = undefined;
}

export function setFirebaseServicesForTests(services: FirebaseRuntimeServices | null): void {
  testOverrideServices = services;
  cachedConfigChecked = true;
  cachedIsConfigured = Boolean(services);
  cachedInitPromise = services ? Promise.resolve(services) : null;
}

export type FirebaseClientOptions = FirebaseOptions & { databaseId?: string };

async function fetchRuntimeFirebaseOptions(): Promise<FirebaseClientOptions | null> {
  if (typeof window === "undefined" || typeof fetch === "undefined") {
    return null;
  }

  try {
    const prefs = getPreferences();
    if (prefs.forceOfflineMode) {
      return null;
    }
  } catch {
    // Ignore preference read errors
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3500);
  try {
    const res = await fetch(resolveApiUrl("/api/firebase-config"), {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      configured?: boolean;
      config?: FirebaseClientOptions | null;
    };
    if (data?.configured && data.config?.apiKey && data.config?.projectId && data.config?.appId) {
      return data.config;
    }
    return null;
  } catch {
    clearTimeout(timeoutId);
    return null;
  }
}

/**
 * Lazily initializes Firebase App, Anonymous Auth session, and Firestore instance.
 * Never throws; returns `null` when offline or unconfigured.
 */
export async function getFirebaseServices(): Promise<FirebaseRuntimeServices | null> {
  if (testOverrideServices !== undefined) {
    return testOverrideServices;
  }
  try {
    if (getPreferences().forceOfflineMode) {
      return null;
    }
  } catch {
    // Ignore preference read errors
  }
  if (cachedInitPromise) {
    return cachedInitPromise;
  }

  cachedInitPromise = (async () => {
    try {
      if (typeof import.meta.env !== "undefined" && import.meta.env.SSR) {
        cachedConfigChecked = true;
        cachedIsConfigured = false;
        cachedInitPromise = null;
        return null;
      }

      const options = await fetchRuntimeFirebaseOptions();
      cachedConfigChecked = true;
      if (!options) {
        cachedIsConfigured = false;
        cachedInitPromise = null;
        return null;
      }

      const [{ getApps, initializeApp }, { getAuth, signInAnonymously }, firestoreMod] =
        await Promise.all([
          import("firebase/app"),
          import("firebase/auth"),
          import("firebase/firestore"),
        ]);

      const existing = getApps()[0];
      const app = existing || initializeApp(options);
      const auth = getAuth(app);
      const authWithReady = auth as Auth & { authStateReady?: () => Promise<void> };
      if (typeof authWithReady.authStateReady === "function") {
        await authWithReady.authStateReady();
      }
      if (!auth.currentUser) {
        await signInAnonymously(auth);
      }
      const uid = auth.currentUser?.uid;
      if (!uid) {
        cachedIsConfigured = false;
        cachedInitPromise = null;
        return null;
      }

      const db = options.databaseId
        ? firestoreMod.getFirestore(app, options.databaseId)
        : firestoreMod.getFirestore(app);
      cachedIsConfigured = true;
      return {
        app,
        auth,
        db,
        uid,
        firestore: {
          deleteDoc: firestoreMod.deleteDoc,
          deleteField: firestoreMod.deleteField,
          doc: firestoreMod.doc,
          getDoc: firestoreMod.getDoc,
          onSnapshot: firestoreMod.onSnapshot,
          runTransaction: firestoreMod.runTransaction,
          setDoc: firestoreMod.setDoc,
          updateDoc: firestoreMod.updateDoc,
        },
      };
    } catch {
      cachedConfigChecked = true;
      cachedIsConfigured = false;
      cachedInitPromise = null;
      return null;
    }
  })();

  return cachedInitPromise;
}
