import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  callOpenRouterAPI,
  getCircuitBreakerStatus,
  recordCircuitBreakerFailure,
  resetCircuitBreaker,
} from "../server/providers/openRouterClient";
import {
  createServerStubTier,
  getFallbackAlternates,
  getFallbackConceptRoulette,
  getFallbackTierReconstruction,
} from "../server/utils/dishNormalizer";
import { executeOfflineFallback } from "../server/handlers/offlineFallbackHandler";
import { processProviderResult } from "../server/handlers/responseProcessor";
import {
  clearResolvedNativeTtsLangCacheForTests,
  fetchStudioTtsAudio,
  resolveBestNativeTtsLang,
} from "@/lib/moodbite/kitchenSpeech";
import { primeAudioContext, playTimerAlarmChime } from "@/lib/moodbite/kitchenAudio";
import { calculateUpdatedPantry, subtractQuantities } from "@/utils/quantityDeduction";
import {
  eraseAllUserData,
  exportAllUserData,
  runStorageMigrations,
} from "@/services/storageService";
import {
  getWasteLedgerEntries,
  recordWasteLedgerCook,
  resetWasteLedgerMemoryCache,
} from "@/lib/moodbite/wasteLedgerEngine";
import { getRescueStreak, saveRescueStreak } from "@/lib/moodbite/retentionEngine";
import { ensureLocaleLoaded, getTranslations } from "@/lib/i18n";
import { KitchenPrepLoader } from "@/components/moodbite/KitchenPrepLoader";
import { ThreeNightPlanLoader } from "@/components/moodbite/ThreeNightPlanLoader";
import { subscribeToHouseholdUpdates } from "@/services/householdSyncService";
import type { PantryItem } from "@/lib/moodbite/types";

function installMockStorage() {
  const store = new Map<string, string>();
  const storageMock = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  return { store, storageMock };
}

describe("Wave 5 Reliability, Resilience, Data Integrity & Localization", () => {
  test("1. OpenRouter circuit breaker supports HALF_OPEN probe recovery and guards malformed choices", async (t) => {
    resetCircuitBreaker();
    let fakeNow = 1_700_000_000_000;
    t.mock.method(Date, "now", () => fakeNow);

    for (let i = 0; i < 5; i++) {
      recordCircuitBreakerFailure();
    }
    const openStatus = getCircuitBreakerStatus();
    assert.strictEqual(openStatus.state, "OPEN");
    assert.strictEqual(openStatus.isOpen, true);

    // Advance past 60s cooldown -> should enter HALF_OPEN instead of skipping reset
    fakeNow += 61_000;
    const halfOpenStatus = getCircuitBreakerStatus();
    assert.strictEqual(halfOpenStatus.state, "HALF_OPEN");
    assert.strictEqual(halfOpenStatus.isOpen, false);

    // Failed probe while HALF_OPEN must immediately re-open the breaker
    recordCircuitBreakerFailure();
    const reOpened = getCircuitBreakerStatus();
    assert.strictEqual(reOpened.state, "OPEN");
    assert.strictEqual(reOpened.isOpen, true);

    resetCircuitBreaker();
    assert.strictEqual(getCircuitBreakerStatus().state, "CLOSED");

    // Malformed 200 payload missing `choices` must reject with contextual error rather than TypeError
    t.mock.method(
      globalThis,
      "fetch",
      async () =>
        new Response(JSON.stringify({ error: { message: "Provider overloaded" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );

    await assert.rejects(
      () => callOpenRouterAPI("test-key", "google/gemini-2.5-flash", "sys", "usr"),
      /Provider overloaded/,
    );
  });

  test("2. kitchenSpeech caches native TTS language per AppLanguage and clears fetch timeout on failure", async (t) => {
    clearResolvedNativeTtsLangCacheForTests();
    const prevWindow = (globalThis as Record<string, unknown>)["window"];
    const prevNavigator = (globalThis as Record<string, unknown>)["navigator"];
    try {
      Object.defineProperty(globalThis, "navigator", {
        configurable: true,
        value: { language: "en-US" },
      });

      const mockTts = {
        async isLanguageSupported({ lang }: { lang: string }) {
          return { supported: ["en-US", "ru-RU", "de-DE"].includes(lang) };
        },
        async getSupportedLanguages() {
          return { languages: ["en-US", "ru-RU", "de-DE"] };
        },
      };

      const enResolved = await resolveBestNativeTtsLang(mockTts, "en");
      const ruResolved = await resolveBestNativeTtsLang(mockTts, "ru");
      const deResolved = await resolveBestNativeTtsLang(mockTts, "de");

      assert.strictEqual(enResolved, "en-US");
      assert.strictEqual(ruResolved, "ru-RU");
      assert.strictEqual(deResolved, "de-DE");

      // Timeout cleanup verification on rejected fetch
      let clearedTimers = 0;
      const origClearTimeout = globalThis.clearTimeout;
      t.mock.method(globalThis, "clearTimeout", ((id: ReturnType<typeof setTimeout>) => {
        clearedTimers++;
        return origClearTimeout(id);
      }) as typeof globalThis.clearTimeout);

      t.mock.method(globalThis, "fetch", async () => {
        throw new Error("Simulated TTS outage");
      });

      await assert.rejects(
        () => fetchStudioTtsAudio("<speak>Stir gently.</speak>", { speakingRate: 1.0 }),
        /Simulated TTS outage/,
      );
      assert.ok(clearedTimers >= 1, "clearTimeout must still execute when TTS fetch fails");
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>)["window"];
      } else {
        Object.defineProperty(globalThis, "window", { configurable: true, value: prevWindow });
      }
      if (prevNavigator === undefined) {
        delete (globalThis as Record<string, unknown>)["navigator"];
      } else {
        Object.defineProperty(globalThis, "navigator", {
          configurable: true,
          value: prevNavigator,
        });
      }
    }
  });

  test("3. kitchenAudio safely guards synchronous AudioContext construction errors", () => {
    const prevWindow = (globalThis as Record<string, unknown>)["window"];
    try {
      class ThrowingAudioContext {
        constructor() {
          throw new Error("AudioContext blocked by autoplay/sandbox");
        }
      }
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: { AudioContext: ThrowingAudioContext },
      });

      assert.doesNotThrow(() => primeAudioContext());
      assert.doesNotThrow(() => playTimerAlarmChime());
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>)["window"];
      } else {
        Object.defineProperty(globalThis, "window", { configurable: true, value: prevWindow });
      }
    }
  });

  test("4. quantityDeduction avoids zeroed sub-unit formatting and preserves dimension-mismatched pantry items", () => {
    const cupRemainder = subtractQuantities("1 cup", "232ml");
    assert.strictEqual(cupRemainder.parsed, true);
    assert.strictEqual(cupRemainder.isDepleted, false);
    assert.notStrictEqual(cupRemainder.remainingAmountStr, "0 cup");
    assert.match(cupRemainder.remainingAmountStr, /ml$/);

    const tbspRemainder = subtractQuantities("1 tbsp", "13ml");
    assert.strictEqual(tbspRemainder.parsed, true);
    assert.strictEqual(tbspRemainder.isDepleted, false);
    assert.notStrictEqual(tbspRemainder.remainingAmountStr, "0 tbsp");

    const updated = calculateUpdatedPantry(
      [{ name: "Cilantro", amount: "1 bunch" }, { name: "Butter" }],
      [
        { name: "Cilantro", amount: "2 tbsp" },
        { name: "Butter", amount: "15g" },
      ],
      { Butter: "half" },
    );

    const cilantro = updated.find((i) => i.name === "Cilantro");
    assert.ok(cilantro, "Dimension mismatch ('1 bunch' vs '2 tbsp') must not drop Cilantro");
    assert.strictEqual(cilantro?.amount, "1 bunch");

    const butter = updated.find((i) => i.name === "Butter");
    assert.ok(butter);
    assert.strictEqual(butter?.amount, "50%");
  });

  test("5. storageService exports rescue streak from moodbite_rescue_streak and resets memory caches on erase", () => {
    const prevWindow = (globalThis as Record<string, unknown>)["window"];
    const prevLs = (globalThis as Record<string, unknown>)["localStorage"];
    const { storageMock } = installMockStorage();

    try {
      const listeners = new Map<string, Set<EventListener>>();
      const mockWin = {
        localStorage: storageMock,
        addEventListener(type: string, cb: EventListener) {
          if (!listeners.has(type)) listeners.set(type, new Set());
          listeners.get(type)!.add(cb);
        },
        removeEventListener(type: string, cb: EventListener) {
          listeners.get(type)?.delete(cb);
        },
        dispatchEvent() {
          return true;
        },
      };
      Object.defineProperty(globalThis, "window", { configurable: true, value: mockWin });
      Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storageMock });

      runStorageMigrations();
      saveRescueStreak({
        currentStreak: 4,
        bestStreak: 7,
        shieldsAvailable: 2,
        lastCookDate: "2026-11-18T12:00:00.000Z",
        shieldUsedLastCook: false,
      });
      recordWasteLedgerCook("Garlic Chicken", {
        gramsRescued: 320,
        valueSavedUsd: 3.4,
        highUrgencyCount: 1,
        rescuedItems: ["Chicken Breast"],
      });

      const exported = JSON.parse(exportAllUserData()) as {
        streak?: { currentStreak?: number; bestStreak?: number };
        wasteLedger?: unknown[];
      };
      assert.strictEqual(exported.streak?.currentStreak, 4);
      assert.strictEqual(exported.streak?.bestStreak, 7);
      assert.ok(Array.isArray(exported.wasteLedger) && exported.wasteLedger.length === 1);

      eraseAllUserData();
      // Even when localStorage is unavailable afterwards, in-memory fallback caches must be reset
      delete (globalThis as Record<string, unknown>)["window"];
      assert.strictEqual(getRescueStreak().currentStreak, 0);
      assert.deepStrictEqual(getWasteLedgerEntries(), []);
      resetWasteLedgerMemoryCache();
    } finally {
      if (prevWindow === undefined) delete (globalThis as Record<string, unknown>)["window"];
      else Object.defineProperty(globalThis, "window", { configurable: true, value: prevWindow });
      if (prevLs === undefined) delete (globalThis as Record<string, unknown>)["localStorage"];
      else Object.defineProperty(globalThis, "localStorage", { configurable: true, value: prevLs });
    }
  });

  test("6. Server fallbacks & responseProcessor localize concepts, alternates, reconstruction, and 3-night stubs for RU/DE", () => {
    const pantry: PantryItem[] = [
      { name: "Chicken Breast", amount: "400g" },
      { name: "Rice", amount: "300g" },
      { name: "Garlic", amount: "3 cloves" },
    ];

    const ruRoulette = getFallbackConceptRoulette({ pantry, servings: 2, language: "ru" });
    assert.strictEqual(ruRoulette.length, 3);
    assert.match(String(ruRoulette[0]?.["subtitle"] || ""), /[А-Яа-яЁё]/);
    assert.match(String(ruRoulette[0]?.["keyFlavorAnchor"] || ""), /[А-Яа-яЁё]/);

    const deAlts = getFallbackAlternates(
      { pantry, servings: 2, language: "de" },
      "Classic Skillet",
    );
    assert.strictEqual(deAlts.length, 2);
    assert.match(deAlts[0]?.tiers.basic.timeEstimate || "", /Min\./);

    const ruRecon = getFallbackTierReconstruction(
      {
        targetTier: "chef",
        currentStep: { instruction: "Sear chicken.", timerSeconds: 120 },
        remainingSteps: [],
        currentStepIndex: 0,
      },
      "ru",
    );
    assert.match(ruRecon.summary, /CHEF/);
    assert.match(ruRecon.summary, /[А-Яа-яЁё]/);

    const deStub = createServerStubTier("lazy", "Quick Skillet", "de");
    assert.strictEqual(deStub.badge, "1-Topf");
    assert.strictEqual(deStub.timeEstimate, "15 Min.");

    const offlinePlan = executeOfflineFallback({
      body: {
        pantry,
        language: "ru",
        isThreeNightPlan: true,
        servings: 2,
        equipment: ["1 Pan"],
        strictness: "staples",
        cuisineFilter: "Any / Auto",
        energyLevel: "basic",
      } as never,
      startTime: Date.now(),
      generationId: "gen-ru-plan",
      ediblePantry: pantry,
      pantry,
      servings: 2,
      equipment: ["1 Pan"],
      strictness: "staples",
      cuisineFilter: "Any / Auto",
      allergens: [],
      stubTitle: "",
      primaryTitle: "",
      energyLevel: "basic",
      shearsOnlyMode: false,
    }) as { nights: Array<{ rolloverNote: string; dish: { title: string } }> };

    assert.strictEqual(offlinePlan.nights.length, 3);
    assert.match(offlinePlan.nights[0]!.rolloverNote, /[А-Яа-яЁё]/);

    const aiPlan = processProviderResult(
      {
        nights: [{ nightNumber: 1, title: "Chicken Skillet", ingredientsUsed: ["Chicken Breast"] }],
      },
      "openrouter",
      {
        startTime: Date.now(),
        generationId: "gen-de-ai",
        body: {
          pantry,
          language: "de",
          isThreeNightPlan: true,
        } as never,
        ediblePantry: pantry,
        pantry,
        servings: 2,
        equipment: ["1 Pan"],
        strictness: "staples",
        allergens: [],
        stubTitle: "",
        primaryTitle: "",
        energyLevel: "basic",
        shearsOnlyMode: false,
        promptBundleText: "",
      },
    ) as { nights: Array<{ rolloverNote: string }> };

    assert.strictEqual(aiPlan.nights.length, 3);
    assert.match(aiPlan.nights[2]!.rolloverNote, /aufbrauchen|Milchprodukte|Gewürze/);
    assert.ok(!aiPlan.nights[2]!.rolloverNote.includes("empty crisper drawer"));
  });

  test("7. Wave 5 UI dictionary keys and loader/root/settings components localize cleanly", async () => {
    await ensureLocaleLoaded("ru");
    await ensureLocaleLoaded("de");

    const ru = getTranslations("ru");
    const de = getTranslations("de");
    assert.ok(ru.errors.notFoundTitle && ru.errors.goHome);
    assert.ok(de.errors.errorBoundaryTitle && de.errors.tryAgain);
    assert.ok(ru.preflight.allergenHardLockBanner && ru.preflight.cookingHardLockedBtn);
    assert.ok(de.cooking.whileTimerRunsTitle && de.settings.addStapleAria);

    const prepHtml = renderToStaticMarkup(
      React.createElement(KitchenPrepLoader, {
        pantry: [{ name: "Chicken Breast", amount: "400g" }],
        equipment: ["1 Pan"],
        servings: 2,
      }),
    );
    assert.ok(prepHtml.includes("Culinary Studio") || prepHtml.includes("Auditing Fridge"));

    const planLoaderHtml = renderToStaticMarkup(
      React.createElement(ThreeNightPlanLoader, {
        pantry: [{ name: "Rice", amount: "300g" }],
        servings: 2,
      }),
    );
    assert.ok(planLoaderHtml.includes("Multi-Night Depletion"));

    const rootSrc = fs.readFileSync(path.resolve(process.cwd(), "src/routes/__root.tsx"), "utf-8");
    assert.ok(rootSrc.includes("t.errors.notFoundTitle"));
    assert.ok(rootSrc.includes("t.errors.errorBoundaryTitle"));
    assert.ok(rootSrc.includes("<I18nProvider>{children}</I18nProvider>"));
  });

  test("8. householdSyncService local vote event preserves partner active cook state", () => {
    const prevWindow = (globalThis as Record<string, unknown>)["window"];
    const { storageMock } = installMockStorage();
    try {
      storageMock.setItem(
        "moodbite_household_sync_v1",
        JSON.stringify({
          inviteCode: "ABC123",
          displayName: "Chef",
          localUid: "u1",
          mode: "local",
          joinedAtMs: Date.now(),
        }),
      );
      const listeners = new Map<string, Set<EventListener>>();
      const mockWin = {
        localStorage: storageMock,
        addEventListener(type: string, cb: EventListener) {
          if (!listeners.has(type)) listeners.set(type, new Set());
          listeners.get(type)!.add(cb);
        },
        removeEventListener(type: string, cb: EventListener) {
          listeners.get(type)?.delete(cb);
        },
        dispatchEvent(evt: Event) {
          listeners.get(evt.type)?.forEach((fn) => fn(evt));
          return true;
        },
      };
      Object.defineProperty(globalThis, "window", { configurable: true, value: mockWin });

      let receivedPayload: { partnerActiveCook?: unknown; activeVoteId: string | null } | null =
        null;
      const unsub = subscribeToHouseholdUpdates(
        (payload) => {
          receivedPayload = payload;
        },
        () => [{ name: "Eggs", amount: "4 pcs" }],
      );

      mockWin.dispatchEvent(
        new CustomEvent("moodbite-partner-vote-updated", {
          detail: { voteId: "vote_99", householdId: "ABC123" },
        }),
      );
      unsub();

      assert.ok(receivedPayload);
      assert.strictEqual(
        (receivedPayload as { activeVoteId: string | null }).activeVoteId,
        "vote_99",
      );
      assert.strictEqual(
        "partnerActiveCook" in (receivedPayload as Record<string, unknown>),
        false,
        "Local vote event must not reset partnerActiveCook banner to null",
      );
    } finally {
      if (prevWindow === undefined) delete (globalThis as Record<string, unknown>)["window"];
      else Object.defineProperty(globalThis, "window", { configurable: true, value: prevWindow });
    }
  });
});
