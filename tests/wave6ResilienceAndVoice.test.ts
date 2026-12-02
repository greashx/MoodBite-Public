import test, { describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createApp, toWebHandler } from "h3";

import ttsHandler, { resetTtsClient } from "../server/api/tts.post";
import { getProtectedApiHeaders, resetApiSessionCacheForTests } from "@/lib/apiConfig";
import { parseVoiceTranscriptWithAI } from "@/services/pantryIntakeService";
import { PantryVoiceModal } from "@/components/moodbite/PantryVoiceModal";
import { PartnerVoteBallotModal } from "@/components/moodbite/PartnerVoteBallotModal";
import { VibeSelector } from "@/components/moodbite/VibeSelector";
import { scaleAmountString } from "@/lib/moodbite/rolloverMorphEngine";
import {
  fetchStudioTtsAudio,
  prefetchStepAudio,
  resetCloudTtsCooldownForTests,
} from "@/lib/moodbite/kitchenSpeech";
import { deductPantryInventory, isIngredientMatch } from "@/lib/moodbite/ingredientMatcher";
import { ACTIVE_PLAN_KEY, fridgePlanStorage } from "@/services/fridgePlanStorage";
import { ACTIVE_OPENROUTER_MODELS } from "../server/providers/openRouterClient";
import { CookingMode } from "@/components/moodbite/CookingMode";
import { computeRecipeCanonicalFingerprint } from "@/lib/moodbite/recipeFingerprint";
import { ensureLocaleLoaded, getTranslations, setActiveLanguage } from "@/lib/i18n";
import type { DishConcept, PantryItem } from "@/lib/moodbite/types";
import type { ThreeNightPlan } from "@/lib/moodbite/fridgePlanTypes";
import type { PartnerVoteSession } from "@/services/householdSyncService";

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

function makeMinimalDish(title: string, ingredients: string[]): DishConcept {
  const mappedIngredients = ingredients.map((name) => ({
    name,
    amount: "200g",
    status: "HAVE" as const,
    substitutes: [],
  }));
  const makeTier = (id: "lazy" | "basic" | "chef") => ({
    id,
    title: `${title} ${id}`,
    badge: id,
    description: title,
    timeMinutes: 20,
    timeEstimate: "20 min",
    equipment: ["Skillet"],
    keyTechnique: "Sear",
    ingredients: mappedIngredients,
    steps: [{ stepNumber: 1, instruction: "Sear everything in a warm skillet." }],
  });
  return {
    id: `dish_${title.toLowerCase().replace(/\s+/g, "_")}`,
    title,
    vibeTags: ["Cozy"],
    archetype: "pan-sear",
    servings: 2,
    tiers: {
      lazy: makeTier("lazy"),
      basic: makeTier("basic"),
      chef: makeTier("chef"),
    },
  };
}

describe("Wave 6 Auth Resilience, Speech/TTS, Localization & Bundle Split", () => {
  test("1. apiConfig uses 5s backoff + 'online' recovery for transient errors while keeping 5m cooldown on 404", async (t) => {
    const prevFetch = globalThis.fetch;
    const prevWindow = (globalThis as { window?: unknown }).window;
    const prevApiBase = process.env["VITE_API_BASE_URL"];
    let fakeNow = 1_750_000_000_000;
    t.mock.method(Date, "now", () => fakeNow);

    const listeners = new Map<string, Set<EventListener>>();
    const mockWin = {
      location: { protocol: "https:", hostname: "moodbite.app", origin: "https://moodbite.app" },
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

    try {
      resetApiSessionCacheForTests();
      process.env["VITE_API_BASE_URL"] = "https://moodbite.app";
      Object.defineProperty(globalThis, "window", { configurable: true, value: mockWin });

      // Phase A: Transient network error triggers 5s backoff instead of 5-minute lockout
      let sessionCalls = 0;
      let shouldFailTransient = true;
      globalThis.fetch = (async () => {
        sessionCalls += 1;
        if (shouldFailTransient) {
          throw new Error("Offline socket reset");
        }
        return new Response(
          JSON.stringify({
            token: `v1.recovered_${sessionCalls}.sig`,
            expiresAt: fakeNow + 600_000,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }) as typeof fetch;

      await getProtectedApiHeaders();
      assert.strictEqual(sessionCalls, 1);

      // Inside 5s transient backoff -> skipped
      fakeNow += 2_000;
      await getProtectedApiHeaders();
      assert.strictEqual(
        sessionCalls,
        1,
        "Calls within 5s transient backoff must not hammer /api/session",
      );

      // Past 5s transient backoff -> recovers automatically
      fakeNow += 4_000;
      shouldFailTransient = false;
      const recoveredHeaders = await getProtectedApiHeaders();
      assert.strictEqual(sessionCalls, 2, "Transient backoff must allow retry after 5s");
      assert.strictEqual(recoveredHeaders["X-MoodBite-Session"], "v1.recovered_2.sig");

      // Phase B: 'online' event immediately resets transient backoff before 5s expires
      resetApiSessionCacheForTests();
      sessionCalls = 0;
      shouldFailTransient = true;
      await getProtectedApiHeaders();
      assert.strictEqual(sessionCalls, 1);

      shouldFailTransient = false;
      mockWin.dispatchEvent(new Event("online"));
      const onlineRecoveredHeaders = await getProtectedApiHeaders();
      assert.strictEqual(
        sessionCalls,
        2,
        "Window online event must clear session endpoint cooldowns",
      );
      assert.strictEqual(onlineRecoveredHeaders["X-MoodBite-Session"], "v1.recovered_2.sig");

      // Phase C: HTTP 404 retains full 5-minute cooldown
      resetApiSessionCacheForTests();
      sessionCalls = 0;
      let return404 = true;
      globalThis.fetch = (async () => {
        sessionCalls += 1;
        if (return404) {
          return new Response("Not Found", { status: 404 });
        }
        return new Response(
          JSON.stringify({ token: "v1.after_404.sig", expiresAt: fakeNow + 600_000 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }) as typeof fetch;

      await getProtectedApiHeaders();
      assert.strictEqual(sessionCalls, 1);

      fakeNow += 60_000; // 1 min is well beyond 5s, still inside 5m cooldown
      return404 = false;
      await getProtectedApiHeaders();
      assert.strictEqual(
        sessionCalls,
        1,
        "HTTP 404 must keep 5-minute cooldown instead of 5s backoff",
      );

      fakeNow += 250_000; // > 5 minutes elapsed total (310s)
      const afterLongCooldown = await getProtectedApiHeaders();
      assert.strictEqual(sessionCalls, 2);
      assert.strictEqual(afterLongCooldown["X-MoodBite-Session"], "v1.after_404.sig");
    } finally {
      resetApiSessionCacheForTests();
      globalThis.fetch = prevFetch;
      if (prevWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else Object.defineProperty(globalThis, "window", { configurable: true, value: prevWindow });
      if (prevApiBase === undefined) delete process.env["VITE_API_BASE_URL"];
      else process.env["VITE_API_BASE_URL"] = prevApiBase;
    }
  });

  test("2. /api/tts checks budget against spoken SSML text (<=600 spoken, <=1200 raw) and returns Cache-Control: no-store", async () => {
    const app = createApp().use("/api/tts", ttsHandler);
    const webHandler = toWebHandler(app);

    const prevOauth = process.env["GOOGLE_OAUTH_TOKEN"];
    const prevFetch = globalThis.fetch;

    try {
      resetTtsClient();
      process.env["GOOGLE_OAUTH_TOKEN"] = "mock-wave6-oauth-token";
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("texttospeech.googleapis.com")) {
          return new Response(JSON.stringify({ audioContent: "bW9jaw==" }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        throw new Error(`Unexpected upstream URL: ${url}`);
      }) as typeof fetch;

      // >600 raw SSML characters via breaks & emphasis tags, but <450 spoken characters
      const spokenSegment =
        'Sear salmon skin side down until crisp and golden around edges <break time="350ms"/><emphasis level="moderate">listen for steady sizzle</emphasis>. ';
      const longValidSsml = `<speak>${spokenSegment.repeat(4)}</speak>`;
      assert.ok(longValidSsml.length > 600 && longValidSsml.length < 1200);

      const okRes = await webHandler(
        new Request("http://localhost:5173/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ssml: longValidSsml, voiceName: "en-US-Journey-F" }),
        }),
      );
      assert.strictEqual(
        okRes.status,
        200,
        "Valid Chef-tier SSML with <600 spoken chars must succeed",
      );
      assert.strictEqual(
        okRes.headers.get("cache-control"),
        "no-store",
        "/api/tts must set Cache-Control: no-store",
      );

      // Exceeding 600 spoken characters inside SSML must still trigger 400 budget rejection
      const tooLongSpoken = `<speak>${"a".repeat(605)}</speak>`;
      const overSpokenRes = await webHandler(
        new Request("http://localhost:5173/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ssml: tooLongSpoken }),
        }),
      );
      assert.strictEqual(overSpokenRes.status, 400);
      const overSpokenJson = await overSpokenRes.json();
      assert.strictEqual(overSpokenJson.fallback, true);
      assert.ok(String(overSpokenJson.error).includes("Character limit exceeded"));

      // Exceeding 1200 raw SSML characters even with sparse spoken text must also reject
      const excessiveMarkup = `<speak>${'<break time="100ms"/>'.repeat(65)}Ready</speak>`;
      assert.ok(excessiveMarkup.length > 1200);
      const overRawRes = await webHandler(
        new Request("http://localhost:5173/api/tts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ssml: excessiveMarkup }),
        }),
      );
      assert.strictEqual(overRawRes.status, 400);
    } finally {
      resetTtsClient();
      globalThis.fetch = prevFetch;
      if (prevOauth === undefined) delete process.env["GOOGLE_OAUTH_TOKEN"];
      else process.env["GOOGLE_OAUTH_TOKEN"] = prevOauth;
    }
  });

  test("3. parseVoiceTranscriptWithAI sends active language and PantryVoiceModal declares accessible dialog label", async () => {
    const prevFetch = globalThis.fetch;
    const prevWindow = (globalThis as { window?: unknown }).window;
    const { storageMock } = installMockStorage();

    try {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: {
          location: {
            href: "https://moodbite.app/",
            origin: "https://moodbite.app",
            protocol: "https:",
            hostname: "moodbite.app",
          },
          localStorage: storageMock,
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => true,
        },
      });
      await ensureLocaleLoaded("ru");
      setActiveLanguage("ru");

      let capturedBody: Record<string, unknown> | null = null;
      globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
        capturedBody = JSON.parse(String(init?.body || "{}")) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            items: [
              { name: "Eggs", amount: "4 pcs", category: "Dairy & Eggs", freshness: "fresh" },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }) as typeof fetch;

      const parsed = await parseVoiceTranscriptWithAI("яйца и шпинат");
      assert.strictEqual(capturedBody?.["language"], "ru");
      assert.strictEqual(parsed.length, 1);

      const modalHtml = renderToStaticMarkup(
        React.createElement(PantryVoiceModal, {
          isOpen: true,
          onClose: () => {},
          onTranscriptParsed: () => {},
        }),
      );
      const ruT = getTranslations("ru");
      assert.ok(modalHtml.includes('role="dialog"'));
      assert.ok(modalHtml.includes(`aria-label="${ruT.voice.modalTitle}"`));

      // Verify native speech wrapper uses per-session handle cleanup & listeningState listener
      const speechSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/lib/native/speechRecognition.ts"),
        "utf-8",
      );
      assert.ok(speechSrc.includes("listeningState"));
      assert.ok(speechSrc.includes("partialResults"));
      assert.ok(speechSrc.includes("getTranslations().voice.speakIngredientsPrompt"));
      assert.ok(!speechSrc.includes("SpeechRecognition.removeAllListeners()"));
    } finally {
      setActiveLanguage("en");
      globalThis.fetch = prevFetch;
      if (prevWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else Object.defineProperty(globalThis, "window", { configurable: true, value: prevWindow });
    }
  });

  test("4. Wave 6 localization keys, VibeSelector tooltips/empty hints, PartnerVoteBallotModal & rollover scaleAmountString", async () => {
    const prevWindow = (globalThis as { window?: unknown }).window;
    const { storageMock } = installMockStorage();

    try {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: {
          location: {
            href: "https://moodbite.app/",
            origin: "https://moodbite.app",
            protocol: "https:",
            hostname: "moodbite.app",
          },
          localStorage: storageMock,
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => true,
        },
      });

      await ensureLocaleLoaded("ru");
      await ensureLocaleLoaded("de");

      for (const lang of ["en", "ru", "de"] as const) {
        const dict = getTranslations(lang);
        assert.ok(dict.vibe.clickToAdjustTooltip.includes("{title}"));
        assert.ok(dict.vibe.fineTuneEmptyHint.includes("{btn}"));
        assert.ok(dict.settings.ballotShareTitle.length > 0);
        assert.ok(dict.settings.ballotShareText.length > 0);
        assert.ok(dict.settings.ballotShareMessage.includes("{url}"));
        assert.ok(dict.settings.ballotClipboardError.length > 0);
        assert.ok(dict.settings.ballotVotedSuccessToast.includes("{title}"));
        assert.ok(dict.settings.ballotSubmitError.length > 0);
      }

      // Render VibeSelector in German and ensure Wave 6 tooltip/empty hint strings render cleanly
      setActiveLanguage("de");
      const deT = getTranslations("de");
      const vibeHtml = renderToStaticMarkup(
        React.createElement(VibeSelector, {
          vibe: "Cozy Comfort",
          onChange: () => {},
          attributes: {},
          onChangeAttributes: () => {},
        }),
      );
      const decodedVibeHtml = vibeHtml
        .replaceAll("<!-- -->", "")
        .replaceAll("&quot;", '"')
        .replaceAll("&amp;", "&");
      const expectedEmptyHint = deT.vibe.fineTuneEmptyHint.replace("{btn}", deT.vibe.fineTuneBtn);
      assert.ok(decodedVibeHtml.includes(expectedEmptyHint));
      assert.ok(!vibeHtml.includes("Empty — open fine-tuning"));
      assert.ok(!vibeHtml.includes("Click to adjust"));

      const activeVibeHtml = renderToStaticMarkup(
        React.createElement(VibeSelector, {
          vibe: "",
          onChange: () => {},
          attributes: { heatLevel: "Hot" },
          onChangeAttributes: () => {},
        }),
      );
      const [tooltipPrefix = "", tooltipSuffix = ""] =
        deT.vibe.clickToAdjustTooltip.split("{title}");
      assert.ok(activeVibeHtml.includes(tooltipPrefix) && activeVibeHtml.includes(tooltipSuffix));
      assert.ok(!activeVibeHtml.includes("Click to adjust"));

      // Render PartnerVoteBallotModal in Russian and inspect clipboard fallback + unit localization
      setActiveLanguage("ru");
      const ruT = getTranslations("ru");
      const sampleSession: PartnerVoteSession = {
        voteId: "vote_w6",
        householdId: "HOME99",
        creatorUid: "uid_1",
        creatorName: "Chef",
        optionA: {
          id: "optA",
          title: "Crispy Glazed Tofu",
          subtitle: "Sweet soy",
          timeMinutes: 25,
          sinkSummary: "1 Pan",
          cuisineTag: "Asian",
        },
        optionB: {
          id: "optB",
          title: "Garlic Pasta",
          subtitle: "Quick",
          timeMinutes: 15,
          sinkSummary: "1 Pot",
          cuisineTag: "Italian",
        },
        selectedOptionId: null,
        voterUid: null,
        voterPledgedDishes: false,
        votedAtMs: null,
        createdAtMs: Date.now(),
        expiresAtMs: Date.now() + 3600_000,
      };
      const ballotHtml = renderToStaticMarkup(
        React.createElement(PartnerVoteBallotModal, {
          session: sampleSession,
          mode: "share",
          shareUrl: "https://moodbite.app/?vote=vote_w6",
          onClose: () => {},
          onVoteCast: () => {},
          onCookWinningOption: () => {},
        }),
      );
      const cleanBallotHtml = ballotHtml.replaceAll("<!-- -->", "");
      assert.ok(cleanBallotHtml.includes(`25 ${ruT.common.min}`));
      assert.ok(cleanBallotHtml.includes(`aria-label="${ruT.settings.copyBtn}"`));

      // Verify clipboard wrapper has try/catch protection and avoids silent unhandled rejections
      const ballotSrc = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/moodbite/PartnerVoteBallotModal.tsx"),
        "utf-8",
      );
      assert.ok(ballotSrc.includes("writeToClipboardSafely"));
      assert.ok(ballotSrc.includes("t.settings.ballotClipboardError"));

      // Verify scaleAmountString handles localized 'to taste' strings without English 'doubled' suffix
      assert.strictEqual(scaleAmountString("to taste", 2), "2x");
      assert.strictEqual(scaleAmountString("по вкусу", 2), "2x");
      assert.strictEqual(scaleAmountString("nach Geschmack", 2), "2x");
      assert.strictEqual(scaleAmountString("200g", 2), "400g");
    } finally {
      setActiveLanguage("en");
      if (prevWindow === undefined) delete (globalThis as { window?: unknown }).window;
      else Object.defineProperty(globalThis, "window", { configurable: true, value: prevWindow });
    }
  });

  test("5. fridgePlanStorage + ingredientMatcher isolate startup bundles and handle plan/inventory state", () => {
    const prevLocalStorage = (globalThis as { localStorage?: unknown }).localStorage;
    const { storageMock } = installMockStorage();

    try {
      Object.defineProperty(globalThis, "localStorage", { configurable: true, value: storageMock });

      const pantry: PantryItem[] = [
        { name: "Chicken Breast", amount: "500g" },
        { name: "Peanut Butter", amount: "200g" },
        { name: "Sweet Potato", amount: "2 pcs" },
      ];

      assert.strictEqual(isIngredientMatch("Peanut Butter", "Butter"), false);
      assert.strictEqual(isIngredientMatch("Sweet Potato", "Potato"), false);
      assert.strictEqual(isIngredientMatch("Chicken Breast", "Chicken"), true);

      const deducted = deductPantryInventory(pantry, ["Chicken"]);
      assert.deepStrictEqual(
        deducted.map((i) => i.name),
        ["Peanut Butter", "Sweet Potato"],
      );

      const plan: ThreeNightPlan = {
        id: "plan_w6_1",
        createdAt: new Date().toISOString(),
        pantryItemsSnapshot: pantry,
        vibe: "Cozy",
        nights: [
          {
            nightNumber: 1,
            dish: makeMinimalDish("Roast Chicken", ["Chicken Breast"]),
            timeMinutes: 25,
            archetype: "One-Pan",
            rolloverNote: "",
            ingredientsUsed: ["Chicken Breast"],
            isCompleted: false,
          },
          {
            nightNumber: 2,
            dish: makeMinimalDish("Peanut Sweet Potato Bowl", ["Peanut Butter", "Sweet Potato"]),
            timeMinutes: 20,
            archetype: "Bowl",
            rolloverNote: "",
            ingredientsUsed: ["Peanut Butter", "Sweet Potato"],
            isCompleted: false,
          },
        ],
        perishablesExhausted: ["Chicken Breast"],
        depletionPercent: 0,
        activeNightIndex: 0,
        status: "in_progress",
      };

      fridgePlanStorage.saveActivePlan(plan);
      assert.ok(storageMock.getItem(ACTIVE_PLAN_KEY));

      const afterNight1 = fridgePlanStorage.markNightCompleted(1);
      assert.ok(afterNight1);
      assert.strictEqual(afterNight1.depletionPercent, 50);
      assert.strictEqual(afterNight1.activeNightIndex, 1);

      // Deduct chicken from pantry -> Night 2 still has Peanut Butter & Sweet Potato so it stays "ready"
      const audited = fridgePlanStorage.auditPlanFeasibility(afterNight1, deducted);
      const night2 = audited.nights[1];
      assert.ok(night2);
      assert.strictEqual(night2.feasibilityStatus, "ready");
      assert.deepStrictEqual(night2.missingIngredients, []);

      // Architectural check: startup modules do not statically import heavy planner/engine modules
      const isolatedFiles = [
        "src/services/fridgePlanStorage.ts",
        "src/lib/moodbite/ingredientMatcher.ts",
        "src/services/localRepository.ts",
        "src/components/moodbite/screens/RouteModalsHost.tsx",
        "src/components/moodbite/screens/PantryWizardScreen.tsx",
        "src/hooks/route/useThreeNightPlanFlow.ts",
      ];
      for (const relPath of isolatedFiles) {
        const src = fs.readFileSync(path.resolve(process.cwd(), relPath), "utf-8");
        assert.strictEqual(
          /^\s*import\s+[\s\S]*?from\s+["'][^"']*(?:fridgePlanService|multiDayPlanner|\/engine)["']/m.test(
            src,
          ),
          false,
          `${relPath} must not statically import heavy planning or engine modules`,
        );
      }

      fridgePlanStorage.clearActivePlan();
      assert.strictEqual(fridgePlanStorage.getActivePlan(), null);
    } finally {
      if (prevLocalStorage === undefined)
        delete (globalThis as { localStorage?: unknown }).localStorage;
      else
        Object.defineProperty(globalThis, "localStorage", {
          configurable: true,
          value: prevLocalStorage,
        });
    }
  });

  test("6. fetchStudioTtsAudio and prefetchStepAudio enforce 503 cooldown without repeating network calls", async (t) => {
    resetCloudTtsCooldownForTests();
    resetApiSessionCacheForTests();
    let ttsFetchCalls = 0;

    t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.includes("/api/session")) {
        return new Response(JSON.stringify({ token: "test-session-token", expiresInMs: 60_000 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/tts")) {
        ttsFetchCalls++;
        return new Response(JSON.stringify({ error: "Not configured" }), {
          status: 503,
          headers: { "Content-Type": "application/json" },
        });
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    try {
      const ssml = `<speak>Unique cooldown probe ${Date.now()}.</speak>`;

      await assert.rejects(() => fetchStudioTtsAudio(ssml, { speakingRate: 1.0 }), /HTTP 503/);
      assert.strictEqual(ttsFetchCalls, 1);

      await assert.rejects(
        () => fetchStudioTtsAudio(ssml, { speakingRate: 1.0 }),
        /cooldown active/i,
      );
      assert.strictEqual(ttsFetchCalls, 1, "Cooldown must block repeated /api/tts 503 fetches");

      await prefetchStepAudio(
        { stepNumber: 1, instruction: "Sear chicken until golden.", timerSeconds: 180 },
        0,
        3,
        { engine: "studio" },
      );
      assert.strictEqual(
        ttsFetchCalls,
        1,
        "prefetchStepAudio must skip network calls during active 503 cooldown",
      );
    } finally {
      resetCloudTtsCooldownForTests();
      resetApiSessionCacheForTests();
    }
  });

  test("7. Roadmap invariants: single-model OpenRouter, CookingMode desktop rail, and engine-free fingerprinting", () => {
    assert.deepStrictEqual(
      ACTIVE_OPENROUTER_MODELS,
      ["google/gemini-2.5-flash"],
      "OpenRouter client must keep only google/gemini-2.5-flash without cascading to other models",
    );

    const fingerprintSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/moodbite/recipeFingerprint.ts"),
      "utf-8",
    );
    assert.strictEqual(
      /^\s*import\s+[\s\S]*?from\s+["'][^"']*\/engine/m.test(fingerprintSrc),
      false,
      "recipeFingerprint.ts must not statically import /engine modules",
    );

    const fp = computeRecipeCanonicalFingerprint({
      archetype: "pan-sear",
      dishTitle: "Skillet Eggplant Noodle Bowl",
      ingredients: [{ name: "Chicken Breast" }, { name: "Eggplant" }, { name: "Egg Noodles" }],
    });
    assert.deepStrictEqual(fp.proteinKeys, ["chicken breast"]);
    assert.deepStrictEqual(fp.vegKeys, ["eggplant"]);
    assert.deepStrictEqual(fp.starchKeys, ["egg noodles"]);

    const tier = {
      id: "basic" as const,
      title: "Weeknight Essential",
      badge: "BASIC",
      description: "Quick pan meal",
      timeMinutes: 15,
      wallClockMinutes: 15,
      timeEstimate: "15m",
      equipment: ["Skillet"],
      keyTechnique: "Pan sear",
      sinkLoad: {
        vessels: 1,
        colanderRequired: false,
        cuttingBoardRequired: true,
        shearsFriendly: true,
        summaryBadge: "1 Pan • 1 Board",
      },
      ingredients: [
        { name: "Chicken Breast", amount: "300g", status: "HAVE" as const, substitutes: [] },
      ],
      steps: [
        { stepNumber: 1, instruction: "Sear **Chicken Breast** until golden.", timerSeconds: 180 },
      ],
    };

    const html = renderToStaticMarkup(
      React.createElement(CookingMode, {
        tier,
        dish: {
          id: "rail-test",
          title: "Pan Chicken",
          subtitle: "Quick",
          cuisineTag: "Global",
          archetype: "pan-sear",
          servings: 2,
          vibeTags: ["Quick"],
          tiers: { lazy: tier, basic: tier, chef: tier },
        },
        onComplete: () => {},
        onExit: () => {},
      }),
    );
    assert.ok(
      html.includes('data-testid="cooking-counter-ingredients-rail"'),
      "CookingMode must render responsive lg+ Kitchen Counter ingredients rail",
    );
  });
});
