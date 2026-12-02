import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ensureLocaleLoaded,
  getActiveLanguage,
  getTranslations,
  setActiveLanguage,
} from "../src/lib/i18n";
import { ThreeNightPlanModal } from "../src/components/moodbite/ThreeNightPlanModal";
import { PostCookModal } from "../src/components/moodbite/PostCookModal";
import { HistoryView } from "../src/components/moodbite/HistoryView";
import { RecipeInspectionModal } from "../src/components/moodbite/RecipeInspectionModal";
import { CookingTopBar } from "../src/components/moodbite/cooking/CookingTopBar";
import { CookingHandsFreeBar } from "../src/components/moodbite/cooking/CookingHandsFreeBar";
import { DinnerRescueModal } from "../src/components/moodbite/DinnerRescueModal";
import {
  DEFAULT_PREFERENCES,
  exportAllUserData,
  savePreferences,
  saveRecipeToHistory,
  setCookingHistory,
} from "../src/services/storageService";
import { reconcileReconstructedSafetyGates } from "../src/hooks/cooking/useCookingTierTransition";
import type {
  CookingStep,
  DishConcept,
  SavedRecipeRecord,
  TierData,
} from "../src/lib/moodbite/types";
import type { ThreeNightPlan, PlannedNight } from "../src/lib/moodbite/fridgePlanTypes";

function makeTier(id: "lazy" | "basic" | "chef"): TierData {
  return {
    id,
    title: `${id} tier`,
    badge: id.toUpperCase(),
    description: "Quick weeknight dinner",
    timeMinutes: 20,
    timeEstimate: "20m",
    equipment: ["1 Skillet"],
    keyTechnique: "Saute",
    ingredients: [{ name: "Chicken Breast", amount: "300g", status: "HAVE", substitutes: [] }],
    steps: [{ stepNumber: 1, instruction: "Cook chicken thoroughly.", timerSeconds: 300 }],
  };
}

function makeMockDish(title = "Garlic Lemon Chicken"): DishConcept {
  return {
    generationId: "gen-wave2-1",
    title,
    archetype: "pan-sear",
    servings: 2,
    vibeTags: ["Quick"],
    tiers: {
      lazy: makeTier("lazy"),
      basic: makeTier("basic"),
      chef: makeTier("chef"),
    },
  };
}

function makeMockPlan(): ThreeNightPlan {
  const n1: PlannedNight = {
    nightNumber: 1,
    dish: makeMockDish("Night 1 Skillet"),
    timeMinutes: 20,
    archetype: "pan-sear",
    rolloverNote: "Save portion for tomorrow",
    ingredientsUsed: ["Chicken Breast"],
    isCompleted: false,
    feasibilityStatus: "ready",
  };
  const n2: PlannedNight = {
    ...n1,
    nightNumber: 2,
    dish: makeMockDish("Night 2 Bowl"),
  };
  const n3: PlannedNight = {
    ...n1,
    nightNumber: 3,
    dish: makeMockDish("Night 3 Stir-Fry"),
  };
  return {
    id: "plan-wave2-1",
    createdAt: "2026-11-18T12:00:00.000Z",
    pantryItemsSnapshot: [{ name: "Chicken Breast", amount: "600g" }],
    vibe: "Quick",
    perishablesExhausted: ["Chicken Breast"],
    depletionPercent: 100,
    activeNightIndex: 0,
    status: "in_progress",
    nights: [n1, n2, n3],
  };
}

test("Wave 2 improvements verification", async (t) => {
  await t.test(
    "Phase 1: useCookingTimers fixes docked timer updater, interval churn, and background resume",
    () => {
      const src = fs.readFileSync(
        path.join(process.cwd(), "src/hooks/cooking/useCookingTimers.ts"),
        "utf-8",
      );

      assert.ok(src.includes("const hasRunningBg = backgroundTimers.some((bt) => bt.isRunning);"));
      assert.ok(src.includes("[hasRunningBg, reconcileBackgroundTimers]"));
      assert.equal(src.includes("[backgroundTimers, handleTimerFinish]"), false);
      assert.ok(src.includes("if (!running && !hasRunningBg) return;"));
      assert.ok(src.includes("const onFocus = () => {"));
      assert.ok(src.includes("backgroundTimersRef.current = nextBg;"));
    },
  );

  await t.test(
    "Phase 2 & 3: ThreeNightPlanModal & PostCookModal localize in de/ru with dialog ARIA",
    async () => {
      const prevLang = getActiveLanguage();
      const mockPlan = makeMockPlan();
      const mockDish = makeMockDish();

      try {
        for (const locale of ["de", "ru"] as const) {
          const dict = await ensureLocaleLoaded(locale);
          setActiveLanguage(locale);

          const planHtml = renderToStaticMarkup(
            React.createElement(ThreeNightPlanModal, {
              isOpen: true,
              plan: mockPlan,
              onClose: () => {},
              onCookNight: () => {},
            }),
          );
          assert.ok(planHtml.includes('role="dialog"'));
          assert.ok(planHtml.includes('aria-modal="true"'));
          assert.ok(planHtml.includes(dict.wizard.threeNightArcTitle));
          assert.ok(planHtml.includes(dict.wizard.zeroWasteBadge));
          assert.ok(planHtml.includes(dict.wizard.groceriesChainedFooter));
          assert.ok(planHtml.includes(dict.wizard.keepPlanForLater));

          const postHtml = renderToStaticMarkup(
            React.createElement(PostCookModal, {
              isOpen: true,
              dish: mockDish,
              tier: "basic",
              onClose: () => {},
              onFinish: () => {},
            }),
          );
          assert.ok(postHtml.includes('role="dialog"'));
          assert.ok(postHtml.includes('aria-modal="true"'));
          assert.ok(postHtml.includes(dict.postCook.step1Badge));
          assert.ok(postHtml.includes(dict.postCook.justCookedPrefix));
          assert.ok(
            postHtml.includes(dict.postCook.rateStarsAria.replace("{stars}", "5")),
            `Missing star aria-label in ${locale}`,
          );
        }
      } finally {
        setActiveLanguage(prevLang);
      }
    },
  );

  await t.test(
    "Phase 2 & 3: Modals enforce Escape/scroll-lock, clipboard try/catch, and localized toasts",
    () => {
      const preflightSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/PantryPreflightModal.tsx"),
        "utf-8",
      );
      const planSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/ThreeNightPlanModal.tsx"),
        "utf-8",
      );
      const postCookSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/PostCookModal.tsx"),
        "utf-8",
      );
      const settingsSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/SettingsView.tsx"),
        "utf-8",
      );
      const recipeServiceSrc = fs.readFileSync(
        path.join(process.cwd(), "src/services/recipeService.ts"),
        "utf-8",
      );

      assert.ok(preflightSrc.includes('role="dialog"'));
      assert.ok(preflightSrc.includes('aria-modal="true"'));
      assert.ok(preflightSrc.includes('document.body.style.overflow = "hidden"'));
      assert.ok(preflightSrc.includes("t.preflight.allergenLockTitle"));

      assert.ok(planSrc.includes('document.body.style.overflow = "hidden"'));
      assert.ok(planSrc.includes('e.key === "Escape"'));

      assert.ok(postCookSrc.includes('document.body.style.overflow = "hidden"'));
      assert.ok(postCookSrc.includes('"Escape"'));
      assert.ok(postCookSrc.includes("t.postCook.copyCardFailedToast"));

      assert.ok(settingsSrc.includes("t.settings.debugCopyFailedToast"));
      assert.ok(recipeServiceSrc.includes("getTranslations().wizard.offlineRecipeGeneratedToast"));
      assert.ok(
        recipeServiceSrc.includes("getTranslations().wizard.offlineAlternatesGeneratedToast"),
      );
    },
  );

  await t.test(
    "Phase 4 & 5: ConceptTiersScreen lazy loading, dynamic preflight import, and HistoryView sync",
    () => {
      const routesSrc = fs.readFileSync(path.join(process.cwd(), "src/routes/index.tsx"), "utf-8");
      const planFlowSrc = fs.readFileSync(
        path.join(process.cwd(), "src/hooks/route/useThreeNightPlanFlow.ts"),
        "utf-8",
      );
      const historySrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/HistoryView.tsx"),
        "utf-8",
      );

      assert.match(routesSrc, /const ConceptTiersScreen = lazy\(/);
      assert.ok(planFlowSrc.includes('import("@/lib/moodbite/pantryPreflightEngine")'));
      assert.equal(planFlowSrc.includes('from "@/lib/moodbite/pantryPreflightEngine"'), false);

      assert.ok(historySrc.includes("setPlans(planHistory);"));
      const historyHtml = renderToStaticMarkup(
        React.createElement(HistoryView, {
          history: [],
          planHistory: [makeMockPlan()],
          onClose: () => {},
          onViewRecipe: () => {},
          onDeleteRecipe: () => {},
          onToggleFavorite: () => {},
        }),
      );
      assert.ok(historyHtml.includes("(1)"));
    },
  );
});

function makeMockSavedRecipe(): SavedRecipeRecord {
  return {
    id: "saved-wave3-1",
    dishTitle: "Skillet Chicken & Herbs",
    selectedTier: "basic",
    tierData: makeTier("basic"),
    vibeTags: ["Quick"],
    cuisineTag: "Italian",
    servings: 2,
    dateCooked: "2026-11-18T12:00:00.000Z",
    isFavorite: false,
    userCategories: [],
  };
}

test("Wave 3 improvements verification", async (t) => {
  await t.test(
    "Phase 1: reconcileReconstructedSafetyGates preserves only uncompleted missing gates on thermal/main steps",
    () => {
      const completedPrepStep: CookingStep = {
        stepNumber: 1,
        phase: "prep",
        instruction: "Cut chicken on separate board",
        timerSeconds: 0,
        safetyGate: {
          hazard: "cross_contamination",
          requiredTool: "visual_secondary",
          blocking: true,
          ruleTitle: "Wash cutting board",
          verificationPrompt: "Confirm cutting board washed",
        },
      };
      const uncompletedMainStep: CookingStep = {
        stepNumber: 2,
        phase: "main",
        instruction: "Sear chicken thighs in skillet until cooked",
        timerSeconds: 480,
        safetyGate: {
          hazard: "raw_poultry",
          targetCelsius: 74,
          requiredTool: "thermometer",
          blocking: true,
          ruleTitle: "Verify poultry internal temp",
          verificationPrompt: "Check internal temperature reaches 74C",
        },
      };

      const reconstructedSteps: CookingStep[] = [
        {
          stepNumber: 1,
          phase: "prep",
          instruction: "Whisk pan glaze in small bowl",
          timerSeconds: 0,
        },
        {
          stepNumber: 2,
          phase: "finish",
          instruction: "Plate and garnish warm",
          timerSeconds: 0,
        },
        {
          stepNumber: 3,
          phase: "main",
          instruction: "Roast chicken thighs until golden",
          timerSeconds: 600,
        },
      ];

      // Slice after completed step 0 so completed cross_contamination gate is excluded.
      const uncompletedOriginalSteps = [completedPrepStep, uncompletedMainStep].slice(1);
      const reconciled = reconcileReconstructedSafetyGates(
        uncompletedOriginalSteps,
        reconstructedSteps,
      );

      assert.equal(reconciled[0]?.safetyGate, undefined);
      assert.equal(reconciled[1]?.safetyGate, undefined);
      assert.equal(reconciled[2]?.safetyGate?.hazard, "raw_poultry");

      // Should not duplicate an uncompleted gate that is already present on a reconstructed step.
      const alreadyGuardedSteps: CookingStep[] = [
        { ...reconstructedSteps[0]! },
        { ...reconstructedSteps[2]!, safetyGate: uncompletedMainStep.safetyGate },
      ];
      const noDup = reconcileReconstructedSafetyGates(
        uncompletedOriginalSteps,
        alreadyGuardedSteps,
      );
      assert.equal(noDup[0]?.safetyGate, undefined);
      assert.equal(noDup[1]?.safetyGate?.hazard, "raw_poultry");

      const transitionHookSrc = fs.readFileSync(
        path.join(process.cwd(), "src/hooks/cooking/useCookingTierTransition.ts"),
        "utf-8",
      );
      assert.ok(
        transitionHookSrc.includes("const uncompletedOriginalSteps = currentSteps.slice(safeIdx);"),
      );
      assert.ok(transitionHookSrc.includes("reconcileReconstructedSafetyGates("));
    },
  );

  await t.test("Phase 2: useCookingSafetyAndRecovery scopes preSosSnapshot by dishIdentity", () => {
    const safetyHookSrc = fs.readFileSync(
      path.join(process.cwd(), "src/hooks/cooking/useCookingSafetyAndRecovery.ts"),
      "utf-8",
    );

    assert.ok(safetyHookSrc.includes("dishIdentity?: string | undefined;"));
    assert.ok(safetyHookSrc.includes("parsed.dishIdentity !== currentDishIdentity"));
    assert.ok(safetyHookSrc.includes("prev && prev.dishIdentity !== currentDishIdentity"));
    assert.ok(safetyHookSrc.includes("dishIdentity: currentDishIdentity,"));
    assert.ok(
      safetyHookSrc.includes('window.sessionStorage.removeItem("moodbite_pre_sos_snapshot")'),
    );
  });

  await t.test(
    "Phase 3 & 4: RecipeInspectionModal DE/RU localization and secondary dialog ARIA/Escape/sync",
    async () => {
      const prevLang = getActiveLanguage();
      const savedRecipe = makeMockSavedRecipe();

      try {
        await ensureLocaleLoaded("de");
        setActiveLanguage("de");
        const tDe = getTranslations();
        const htmlDe = renderToStaticMarkup(
          React.createElement(RecipeInspectionModal, {
            recipe: savedRecipe,
            onClose: () => {},
            onCookAgain: () => {},
            onLoadIngredients: () => {},
            onToggleFavorite: () => {},
          }),
        );

        assert.ok(htmlDe.includes('role="dialog"'));
        assert.ok(htmlDe.includes('aria-modal="true"'));
        assert.ok(htmlDe.includes(tDe.history.ingredientsHeading));
        assert.ok(htmlDe.includes(tDe.history.cookingStepsHeading));
        assert.ok(htmlDe.includes(tDe.history.cookThisAgainBtn));
        assert.ok(htmlDe.includes(tDe.history.addIngredientsToFridgeBtn));
        assert.ok(htmlDe.includes(tDe.history.closeRecipeDetailsAria));
        assert.equal(htmlDe.includes("Cook This Again"), false);
        assert.equal(htmlDe.includes("Add Ingredients to Fridge"), false);

        await ensureLocaleLoaded("ru");
        setActiveLanguage("ru");
        const tRu = getTranslations();
        const htmlRu = renderToStaticMarkup(
          React.createElement(RecipeInspectionModal, {
            recipe: savedRecipe,
            onClose: () => {},
            onCookAgain: () => {},
            onLoadIngredients: () => {},
            onToggleFavorite: () => {},
          }),
        );

        assert.ok(htmlRu.includes('role="dialog"'));
        assert.ok(htmlRu.includes('aria-modal="true"'));
        assert.ok(htmlRu.includes(tRu.history.ingredientsHeading));
        assert.ok(htmlRu.includes(tRu.history.cookingStepsHeading));
        assert.ok(htmlRu.includes(tRu.history.cookThisAgainBtn));
        assert.ok(htmlRu.includes(tRu.history.addIngredientsToFridgeBtn));
      } finally {
        setActiveLanguage(prevLang);
      }

      const tierSheetSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/cooking/TierSwitchSheet.tsx"),
        "utf-8",
      );
      const voiceDialogSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/VoiceSettingsDialog.tsx"),
        "utf-8",
      );
      const pantryVoiceSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/PantryVoiceModal.tsx"),
        "utf-8",
      );
      const reviewModalSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/PantryIngredientReviewModal.tsx"),
        "utf-8",
      );
      const routeModalsSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/screens/RouteModalsHost.tsx"),
        "utf-8",
      );
      const vibeSheetSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/VibeFineTuneSheet.tsx"),
        "utf-8",
      );
      const pantryDrawerSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/cooking/CookingPantryDrawer.tsx"),
        "utf-8",
      );

      assert.ok(tierSheetSrc.includes('role="dialog"'));
      assert.ok(tierSheetSrc.includes('aria-modal="true"'));
      assert.ok(tierSheetSrc.includes('if (e.key !== "Escape") return;'));
      assert.ok(tierSheetSrc.includes("t.cooking.tierSheetTitle"));
      assert.ok(tierSheetSrc.includes("t.cooking.closeTierSelectorAria"));

      assert.ok(voiceDialogSrc.includes('if (e.key !== "Escape") return;'));
      assert.ok(voiceDialogSrc.includes("t.voice.closeVoiceSettingsAria"));
      assert.ok(voiceDialogSrc.includes("t.voice.studioPreviewFallbackToast"));
      assert.ok(voiceDialogSrc.includes("t.voice.voicePreviewErrorToast"));

      assert.ok(pantryVoiceSrc.includes('setTranscript("");'));
      assert.ok(pantryVoiceSrc.includes('if (e.key === "Escape" && !isProcessing)'));
      assert.ok(pantryVoiceSrc.includes('role="dialog"'));

      assert.ok(reviewModalSrc.includes("setItems(initialItems);"));
      assert.ok(reviewModalSrc.includes('if (e.key === "Escape") onClose();'));
      assert.ok(reviewModalSrc.includes("t.pantry.verifyConfidenceBadge"));

      assert.ok(routeModalsSrc.includes("t.wizard.loadedStarterKitToast"));
      assert.ok(routeModalsSrc.includes("t.wizard.replaceActivePlanTitle"));

      assert.ok(vibeSheetSrc.includes("t.vibe.shearsModeTitle"));
      assert.ok(pantryDrawerSrc.includes("t.cooking.closePantryRefAria"));
    },
  );
});

test("Wave 4 improvements verification", async (t) => {
  await t.test(
    "Phase 1: storageService tolerates quota/write errors and corrupt JSON during backup export",
    () => {
      const g = globalThis as unknown as {
        window?: { dispatchEvent?: (e: Event) => boolean };
        localStorage?: Storage;
      };
      const prevWindow = g.window;
      const prevLocalStorage = g.localStorage;

      const corruptData: Record<string, string> = {
        moodbite_active_pantry: "{corrupt-json",
        moodbite_streak: "not-json",
        moodbite_waste_ledger_v1: "[broken",
      };
      const keys = Object.keys(corruptData);
      const mockStorage: Storage = {
        get length() {
          return keys.length;
        },
        clear() {},
        getItem(k: string) {
          return k in corruptData ? (corruptData[k] ?? null) : null;
        },
        key(index: number) {
          return keys[index] ?? null;
        },
        removeItem() {},
        setItem() {
          throw new Error("QuotaExceededError");
        },
      };

      g.window = { dispatchEvent: () => true };
      g.localStorage = mockStorage;

      try {
        const inputPrefs = { ...DEFAULT_PREFERENCES, updatedAt: "2020-01-01T00:00:00.000Z" };
        assert.doesNotThrow(() => savePreferences(inputPrefs));
        assert.equal(inputPrefs.updatedAt, "2020-01-01T00:00:00.000Z");

        assert.doesNotThrow(() => setCookingHistory([makeMockSavedRecipe()]));
        assert.doesNotThrow(() => saveRecipeToHistory(makeMockSavedRecipe()));

        const exportedRaw = exportAllUserData();
        const exported = JSON.parse(exportedRaw) as {
          activePantry: unknown[];
          streak: unknown;
          wasteLedger: unknown[];
        };
        assert.deepEqual(exported.activePantry, []);
        assert.equal(exported.streak, null);
        assert.deepEqual(exported.wasteLedger, []);
      } finally {
        if (prevWindow === undefined) {
          delete g.window;
        } else {
          g.window = prevWindow;
        }
        if (prevLocalStorage === undefined) {
          delete g.localStorage;
        } else {
          g.localStorage = prevLocalStorage;
        }
      }
    },
  );

  await t.test(
    "Phase 2: async sync vote dedup, canonical hydration, pre-SOS clear, and SOS lang protection",
    () => {
      const syncSrc = fs.readFileSync(
        path.join(process.cwd(), "src/hooks/useHouseholdSyncListener.ts"),
        "utf-8",
      );
      const genSrc = fs.readFileSync(
        path.join(process.cwd(), "src/hooks/route/useRecipeGenerationFlow.ts"),
        "utf-8",
      );
      const lifecycleSrc = fs.readFileSync(
        path.join(process.cwd(), "src/hooks/route/useCookLifecycle.ts"),
        "utf-8",
      );
      const cookingSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/CookingMode.tsx"),
        "utf-8",
      );

      assert.ok(syncSrc.includes("inFlightVoteIdsRef"));
      assert.ok(syncSrc.includes("let isCancelled = false;"));
      assert.ok(syncSrc.includes("t.wizard.partnerVoteIncomingToast"));

      assert.ok(
        genSrc.includes("const rawTargetDish = rawAllDishes[targetIndex] || rawAllDishes[0];"),
      );
      assert.ok(genSrc.includes("hydrationSeqRef"));
      assert.ok(genSrc.includes("autoHydratedKeysRef.current.delete(targetDishKey)"));
      assert.ok(genSrc.includes("partnerVoteSentHouseholdToast"));

      assert.ok(lifecycleSrc.includes("clearStalePreSosSnapshot"));
      assert.ok(lifecycleSrc.includes("setCookingHistory(next)"));
      assert.equal(lifecycleSrc.includes('localStorage.setItem("cooking_history"'), false);

      assert.ok(cookingSrc.includes("hasActiveSosRef"));
      assert.ok(cookingSrc.includes("if (hasActiveSosRef.current)"));
    },
  );

  await t.test(
    "Phase 3 & 4: DE/RU rendering of cooking controls, HistoryView, DinnerRescueModal & A11y/Escape contracts",
    async () => {
      const prevLang = getActiveLanguage();
      const savedRecipe = makeMockSavedRecipe();
      const tier = makeTier("basic");
      const firstStep = tier.steps[0]!;

      const decodeHtml = (html: string): string =>
        html
          .replace(/&amp;/g, "&")
          .replace(/&quot;/g, '"')
          .replace(/&#x27;/g, "'")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">");

      try {
        for (const locale of ["de", "ru"] as const) {
          await ensureLocaleLoaded(locale);
          setActiveLanguage(locale);
          const tLoc = getTranslations();

          const historyRawHtml = renderToStaticMarkup(
            React.createElement(HistoryView, {
              history: [savedRecipe],
              onClose: () => {},
              onViewRecipe: () => {},
              onDeleteRecipe: () => {},
              onToggleFavorite: () => {},
            }),
          );
          const historyHtml = decodeHtml(historyRawHtml);
          assert.ok(historyHtml.includes('role="dialog"'));
          assert.ok(historyHtml.includes('aria-modal="true"'));
          assert.ok(
            historyHtml.includes(
              tLoc.history.starFavoriteAria.replace("{title}", savedRecipe.dishTitle),
            ),
          );
          assert.ok(
            historyHtml.includes(
              tLoc.history.deleteRecipeAria.replace("{title}", savedRecipe.dishTitle),
            ),
          );
          assert.ok(historyHtml.includes(` ${tLoc.common.min}`));

          const topBarHtml = decodeHtml(
            renderToStaticMarkup(
              React.createElement(CookingTopBar, {
                liveRef: { current: null },
                step: firstStep,
                stepIndex: 0,
                totalSteps: 3,
                activeTierData: tier,
                isMuted: false,
                onToggleMute: () => {},
                onOpenVoiceSettings: () => {},
                handsFreeEnabled: false,
                onToggleHandsFree: () => {},
                isSpeaking: false,
                isEchoDebouncing: false,
                transcript: "",
                lastCommand: null,
                onOpenExitConfirm: () => {},
                onOpenTierSelector: () => {},
                onOpenPantry: () => {},
                onOpenSos: () => {},
                remaining: 60,
                running: false,
                isTimerActive: true,
                onTogglePrimaryTimer: () => {},
                onAddOneMinute: () => {},
                backgroundTimers: [],
                onJumpToBackgroundStep: () => {},
                onToggleBackgroundTimer: () => {},
                onDismissBackgroundTimer: () => {},
              }),
            ),
          );
          assert.ok(topBarHtml.includes(`${tLoc.cooking.timerLabel}:`));
          assert.ok(topBarHtml.includes(tLoc.cooking.startShort));
          assert.ok(topBarHtml.includes(tLoc.cooking.exitCookingAria));
          assert.equal(topBarHtml.includes("Mute voice narration"), false);

          const dockHtml = decodeHtml(
            renderToStaticMarkup(
              React.createElement(CookingHandsFreeBar, {
                stepIndex: 1,
                isLast: false,
                stepDone: false,
                isSafetyGateBlocking: false,
                isSpeaking: false,
                voiceSupported: true,
                isPushToTalkActive: false,
                noiseNotice: null,
                onPrev: () => {},
                onNext: () => {},
                onRepeatSpeech: () => {},
                onStartPushToTalk: () => {},
                onStopPushToTalk: () => {},
              }),
            ),
          );
          assert.ok(dockHtml.includes(tLoc.cooking.previousStepAria));
          assert.ok(dockHtml.includes(tLoc.cooking.repeatStepAria));

          const rescueHtml = decodeHtml(
            renderToStaticMarkup(
              React.createElement(DinnerRescueModal, {
                open: true,
                onOpenChange: () => {},
              }),
            ),
          );
          assert.ok(rescueHtml.includes('role="dialog"'));
          assert.ok(rescueHtml.includes('aria-modal="true"'));
          assert.ok(rescueHtml.includes(tLoc.rescue.pickProtein));
          assert.ok(rescueHtml.includes(tLoc.rescue.pickVeg));
        }
      } finally {
        setActiveLanguage(prevLang);
      }

      const rescueSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/DinnerRescueModal.tsx"),
        "utf-8",
      );
      const historySrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/HistoryView.tsx"),
        "utf-8",
      );
      const settingsSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/SettingsView.tsx"),
        "utf-8",
      );
      const preflightSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/PantryPreflightModal.tsx"),
        "utf-8",
      );
      const routesSrc = fs.readFileSync(path.join(process.cwd(), "src/routes/index.tsx"), "utf-8");

      assert.ok(rescueSrc.includes('document.body.style.overflow = "hidden"'));
      assert.ok(rescueSrc.includes('if (e.key === "Escape")'));
      assert.ok(rescueSrc.includes("t.rescue.voiceInputPausedError"));

      assert.ok(historySrc.includes("setPendingDeleteRecipe(recipe)"));
      assert.ok(historySrc.includes("t.history.confirmDeleteRecipeTitle"));
      assert.ok(historySrc.includes('if (e.key !== "Escape") return;'));

      assert.ok(settingsSrc.includes('role="dialog"'));
      assert.ok(settingsSrc.includes("if (!showVoiceSettings && !activeLegalDoc)"));
      assert.ok(settingsSrc.includes("t.settings.sensoryCuesEnabledToast"));

      assert.ok(preflightSrc.includes("t.preflight.setPortionLabel"));
      assert.ok(preflightSrc.includes("tPreset(preset)"));
      assert.ok(routesSrc.includes("tMount.wizard.activeCookSessionStepToast"));
    },
  );
});
