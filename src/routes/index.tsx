import type React from "react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Capacitor } from "@capacitor/core";
import { toast } from "sonner";
import { getTranslations, useTranslation } from "@/lib/i18n";
import { type RescueScenarioId } from "@/lib/moodbite/dinnerRescueEngine";
import { type IntakeItemReview } from "@/services/pantryIntakeService";
import { isInedibleOrBizarre } from "@/lib/moodbite/ingredientNormalizer";
const KitchenPrepLoader = lazy(() =>
  import("@/components/moodbite/KitchenPrepLoader").then((m) => ({
    default: m.KitchenPrepLoader,
  })),
);
const ThreeNightPlanLoader = lazy(() =>
  import("@/components/moodbite/ThreeNightPlanLoader").then((m) => ({
    default: m.ThreeNightPlanLoader,
  })),
);
const NightPreparationModal = lazy(() =>
  import("@/components/moodbite/NightPreparationModal").then((m) => ({
    default: m.NightPreparationModal,
  })),
);
import { getCookingHistory, getPreferences } from "@/services/storageService";
import { LocalRepository } from "@/services/localRepository";
import {
  type DishConcept,
  type TierId,
  type PantryItem,
  type SavedRecipeRecord,
  type VibeAttributes,
  type StrictnessLevel,
  type ExecutionMetrics,
  type UserPreferences,
} from "@/lib/moodbite/types";
import { useHardwareBackButton } from "@/lib/native/backButton";
import { triggerLightHaptic } from "@/lib/native/haptics";
import {
  DEFAULT_STREAK_STATE,
  getRescueStreak,
  isDinnerTimeWindow,
  isResurrectionDismissedToday,
  findResurrectionCandidate,
  getCookAgainCandidates,
  type RescueStreakState,
} from "@/lib/moodbite/retentionEngine";
import { evaluatePeakRescueNudge } from "@/lib/moodbite/perishabilityEngine";
import { getReadyRolloverItems } from "@/lib/moodbite/rolloverMorphEngine";
import { useHouseholdSyncListener } from "@/hooks/useHouseholdSyncListener";
import { useThreeNightPlanFlow } from "@/hooks/route/useThreeNightPlanFlow";
import { useRecipeGenerationFlow } from "@/hooks/route/useRecipeGenerationFlow";
import { useCookLifecycle } from "@/hooks/route/useCookLifecycle";
import {
  type AppViewQuery,
  buildUrlForView,
  parseViewQueryParam,
  resolveViewNavigationTarget,
  stateToViewQuery,
} from "@/lib/moodbite/urlNavigation";
import { PantryWizardScreen } from "@/components/moodbite/screens/PantryWizardScreen";
const ConceptTiersScreen = lazy(() =>
  import("@/components/moodbite/screens/ConceptTiersScreen").then((m) => ({
    default: m.ConceptTiersScreen,
  })),
);
import { RouteModalsHost } from "@/components/moodbite/screens/RouteModalsHost";

const CookingMode = lazy(() =>
  import("@/components/moodbite/CookingMode").then((m) => ({ default: m.CookingMode })),
);

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MoodBite — Cook your vibe with what you have" },
      {
        name: "description",
        content:
          "Tell MoodBite what's in your fridge and the mood you're in, and get one dish in three effort tiers with guided, timed steps.",
      },
    ],
  }),
  component: MoodBite,
});

type Screen = "input" | "tiers" | "cooking" | "done";

function MoodBite() {
  const { lang, t } = useTranslation();
  const isNativeApp = useMemo(() => {
    try {
      return Boolean(Capacitor.isNativePlatform());
    } catch {
      return false;
    }
  }, []);

  const [screen, setScreen] = useState<Screen>("input");
  const [screenTransitionDirection, setScreenTransitionDirection] = useState<
    "forward" | "backward"
  >("forward");
  const [wizardStep, setWizardStep] = useState<1 | 2>(1);
  const [wizardDirection, setWizardDirection] = useState<"next" | "prev">("next");
  const [energyLevel, setEnergyLevel] = useState<TierId>("lazy");
  const [pantryItems, setPantryItems] = useState<PantryItem[]>([]);
  const [vibe, setVibe] = useState("");
  const [vibeAttributes, setVibeAttributes] = useState<VibeAttributes>({});
  const [cuisineFilter, setCuisineFilter] = useState("Any / Auto");
  const [equipment, setEquipment] = useState<string[]>(["Stovetop"]);
  const [servings, setServings] = useState(2);
  const [strictnessLevel, setStrictnessLevel] = useState<StrictnessLevel>("strict");
  const [dish, setDish] = useState<DishConcept | null>(null);
  const [selectedTier, setSelectedTier] = useState<TierId>("lazy");
  const [history, setHistory] = useState<SavedRecipeRecord[]>([]);
  const [viewingRecipe, setViewingRecipe] = useState<SavedRecipeRecord | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [preflightOpen, setPreflightOpen] = useState(false);
  const [starterKitModalOpen, setStarterKitModalOpen] = useState(false);
  const [pantryVoiceOpen, setPantryVoiceOpen] = useState(false);
  const [pantryReviewOpen, setPantryReviewOpen] = useState(false);
  const [reviewItems, setReviewItems] = useState<IntakeItemReview[]>([]);
  const [dinnerRescueModalOpen, setDinnerRescueModalOpen] = useState(false);
  const [activeRescueScenario, setActiveRescueScenario] = useState<RescueScenarioId>("scenario_a");
  const [lastExecutionMetrics, setLastExecutionMetrics] = useState<ExecutionMetrics | undefined>(
    undefined,
  );
  const [streak, setStreak] = useState<RescueStreakState>(() => ({ ...DEFAULT_STREAK_STATE }));
  const [resurrectionCandidate, setResurrectionCandidate] = useState<SavedRecipeRecord | null>(
    null,
  );
  const [resurrectionDismissed, setResurrectionDismissed] = useState(false);
  const [peakNudgeDismissed, setPeakNudgeDismissed] = useState(false);
  const [prefs, setPrefs] = useState<UserPreferences | null>(null);

  const readyRolloverItem = useMemo(
    () => getReadyRolloverItems(pantryItems)[0] || null,
    [pantryItems],
  );
  const cookAgainCandidates = useMemo(
    () => getCookAgainCandidates(history, pantryItems, 5),
    [history, pantryItems],
  );
  const overlappingRecipes = cookAgainCandidates.map((c) => c.dish);
  const ediblePantryItems = useMemo(
    () => pantryItems.filter((p) => !p.isInedible && !isInedibleOrBizarre(p.name)),
    [pantryItems],
  );
  const hasEdiblePantry = ediblePantryItems.length >= 1;
  const peakRescueNudge = useMemo(() => {
    if (peakNudgeDismissed) return null;
    const nudge = evaluatePeakRescueNudge(
      pantryItems,
      new Date(),
      prefs?.decayNudgesEnabled !== false,
    );
    if (!nudge.shouldTrigger || nudge.urgentItemNames.length === 0) return null;
    return { itemName: nudge.urgentItemNames.join(" + "), hoursRemaining: 12 };
  }, [pantryItems, peakNudgeDismissed, prefs?.decayNudgesEnabled]);

  const {
    partnerActiveCook,
    setPartnerActiveCook,
    incomingPartnerVote,
    setIncomingPartnerVote,
    resolvedPartnerVote,
    setResolvedPartnerVote,
    partnerVoteModalState,
    setPartnerVoteModalState,
    activeVoteUnsubRef,
  } = useHouseholdSyncListener({ pantryItems, setPantryItems, screen });

  const planFlow = useThreeNightPlanFlow({
    pantryItems,
    vibe,
    servings,
    equipment,
    energyLevel,
    strictnessLevel,
    prefs,
    setDish,
    setSelectedTier,
    setActiveDishIndex: (val) => genFlow.setActiveDishIndex(val),
    setScreenTransitionDirection,
    setScreen,
  });

  const genFlow = useRecipeGenerationFlow({
    dish,
    setDish,
    selectedTier,
    setSelectedTier,
    pantryItems,
    vibe,
    vibeAttributes,
    cuisineFilter,
    equipment,
    servings,
    strictnessLevel,
    energyLevel,
    prefs,
    hasEdiblePantry,
    overlappingRecipes,
    setScreenTransitionDirection,
    setScreen,
    activeVoteUnsubRef,
    setIncomingPartnerVote,
    resolvedPartnerVote,
    setResolvedPartnerVote,
    partnerVoteModalState,
    setPartnerVoteModalState,
    lang,
    t,
  });

  const cookFlow = useCookLifecycle({
    screen,
    setScreen,
    setScreenTransitionDirection,
    setDish,
    currentDish: genFlow.currentDish,
    activeTier: genFlow.activeTier,
    selectedTier,
    setSelectedTier,
    setAlternates: genFlow.setAlternates,
    activeDishIndex: genFlow.activeDishIndex,
    setActiveDishIndex: genFlow.setActiveDishIndex,
    hydrating: genFlow.hydrating,
    handleHydrateDish: genFlow.handleHydrateDish,
    energyLevel,
    pantryItems,
    setPantryItems,
    servings,
    equipment,
    strictnessLevel,
    prefs,
    history,
    setHistory,
    activeFridgePlan: planFlow.activeFridgePlan,
    activeCookingPlanNight: planFlow.activeCookingPlanNight,
    viewingRecipe,
    setViewingRecipe,
    setDrawerOpen,
    setPreflightOpen,
    setDinnerRescueModalOpen,
    setPantryVoiceOpen,
    setReviewItems,
    setPantryReviewOpen,
  });

  const wizardTouchStartRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const handleWizardTouchStart = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement | null;
    if (target) {
      const isInput =
        target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT";
      const isHorizontalScroll = Boolean(
        target.closest(".overflow-x-auto, [data-horizontal-scroll='true']"),
      );
      if (isInput || isHorizontalScroll) return;
    }
    const touch = e.touches[0];
    if (!touch) return;
    wizardTouchStartRef.current = { x: touch.clientX, y: touch.clientY, time: Date.now() };
  };

  const handleWizardTouchEnd = (e: React.TouchEvent) => {
    if (!wizardTouchStartRef.current) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - wizardTouchStartRef.current.x;
    const dy = touch.clientY - wizardTouchStartRef.current.y;
    const dt = Date.now() - wizardTouchStartRef.current.time;
    wizardTouchStartRef.current = null;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5 && dt < 600) {
      if (dx < 0 && screen === "input" && wizardStep === 1 && hasEdiblePantry) {
        void triggerLightHaptic();
        setWizardDirection("next");
        setWizardStep(2);
      } else if (dx > 0 && screen === "input" && wizardStep === 2) {
        void triggerLightHaptic();
        setWizardDirection("prev");
        setWizardStep(1);
      } else if (dx < 0 && screen === "input" && wizardStep === 2 && genFlow.currentDish) {
        void triggerLightHaptic();
        setScreenTransitionDirection("forward");
        setScreen("tiers");
      } else if (dx > 0 && screen === "tiers") {
        void triggerLightHaptic();
        setScreenTransitionDirection("backward");
        setWizardDirection("prev");
        setScreen("input");
        setWizardStep(2);
        planFlow.setActiveCookingPlanNight(null);
      }
    }
  };

  const initClearPlanRef = useRef(() => planFlow.setActiveFridgePlan(null));
  initClearPlanRef.current = () => planFlow.setActiveFridgePlan(null);

  const dataErasedHandlerRef = useRef<() => void>(() => {});
  dataErasedHandlerRef.current = () => {
    setPrefs(getPreferences());
    setPantryItems([]);
    setHistory([]);
    setStreak(getRescueStreak());
    planFlow.setActiveFridgePlan(null);
    planFlow.setPlanHistory([]);
    planFlow.setActiveCookingPlanNight(null);
    planFlow.setFridgePlanModalOpen(false);
    planFlow.setModalPlanToView(null);
    setEnergyLevel("lazy");
    setSelectedTier("lazy");
    setEquipment(["Stovetop"]);
    cookFlow.setActiveCookBannerDismissed(true);
    setDish(null);
    genFlow.setAlternates([]);
    setPartnerVoteModalState(null);
    setResolvedPartnerVote(null);
    setPartnerActiveCook(null);
    setLastExecutionMetrics(undefined);
    setResurrectionCandidate(null);
    setPreflightOpen(false);
    setDrawerOpen(false);
    setViewingRecipe(null);
    setDinnerRescueModalOpen(false);
    setPantryVoiceOpen(false);
    setPantryReviewOpen(false);
    setStarterKitModalOpen(false);
    setSettingsOpen(false);
    setScreenTransitionDirection("backward");
    setScreen("input");
    setWizardDirection("prev");
    setWizardStep(1);
  };

  const lastUrlViewRef = useRef<AppViewQuery>("pantry");
  const pendingRestoreViewRef = useRef<AppViewQuery | null>(null);
  const urlNavContextRef = useRef({
    screen,
    wizardStep,
    hasEdiblePantry,
    hasDish: Boolean(genFlow.currentDish),
    canEnterCooking: Boolean(genFlow.currentDish && genFlow.activeTier),
    hasDoneMetrics: Boolean(lastExecutionMetrics),
    clearPlanNight: () => planFlow.setActiveCookingPlanNight(null),
  });
  urlNavContextRef.current = {
    screen,
    wizardStep,
    hasEdiblePantry,
    hasDish: Boolean(genFlow.currentDish),
    canEnterCooking: Boolean(genFlow.currentDish && genFlow.activeTier),
    hasDoneMetrics: Boolean(lastExecutionMetrics),
    clearPlanNight: () => planFlow.setActiveCookingPlanNight(null),
  };

  useEffect(() => {
    const savedEnergy = LocalRepository.getUserEnergyLevelSync();
    setEnergyLevel(savedEnergy);
    setSelectedTier(savedEnergy);
    setEquipment(LocalRepository.getUserEquipmentSync());

    const savedPantry = LocalRepository.getActivePantrySync();
    if (savedPantry && savedPantry.length > 0) {
      setPantryItems(savedPantry);
    }

    let restoredSessionDish: DishConcept | null = null;
    if (typeof window !== "undefined" && window.sessionStorage) {
      try {
        const rawDish = window.sessionStorage.getItem("moodbite_active_generated_dish");
        if (rawDish) {
          restoredSessionDish = JSON.parse(rawDish) as DishConcept;
          setDish(restoredSessionDish);
        }
      } catch {
        // Ignore invalid session storage snapshot
      }
    }

    const hist = getCookingHistory();
    setHistory(hist);
    setStreak(getRescueStreak());
    setPrefs(getPreferences());
    if (isDinnerTimeWindow() && !isResurrectionDismissedToday()) {
      setResurrectionCandidate(findResurrectionCandidate(hist, savedPantry || []));
    }
    const currentActivePlan = LocalRepository.getActivePlanSync();
    if (
      currentActivePlan &&
      (currentActivePlan.status === "completed" ||
        (Array.isArray(currentActivePlan.nights) &&
          currentActivePlan.nights.length > 0 &&
          currentActivePlan.nights.every((n) => n.isCompleted)))
    ) {
      void LocalRepository.clearActivePlan();
      initClearPlanRef.current();
    }
    const activeSession = LocalRepository.getActiveCookSessionSync();
    const isActiveCookSession = Boolean(
      activeSession &&
      (activeSession.currentState === "COOKING" || activeSession.currentState === "PAUSED") &&
      activeSession.dishSnapshot,
    );
    let restoredCookingFromUrl = false;
    if (typeof window !== "undefined") {
      const requestedView = parseViewQueryParam(window.location.search);
      if (requestedView) {
        const hasSavedEdible =
          Array.isArray(savedPantry) && savedPantry.some((item) => !item.isInedible);
        const resolved = resolveViewNavigationTarget(requestedView, {
          hasEdiblePantry: hasSavedEdible,
          hasDish: Boolean(restoredSessionDish),
          canEnterCooking: isActiveCookSession,
          hasDoneMetrics: false,
        });
        if (resolved.view !== "pantry") {
          pendingRestoreViewRef.current = resolved.view;
        }
        lastUrlViewRef.current = resolved.view;
        if (resolved.needsUrlReplace) {
          window.history.replaceState(
            { moodbiteView: resolved.view },
            "",
            buildUrlForView(window.location.href, resolved.view),
          );
        }
        if (resolved.screen === "cooking" && activeSession?.dishSnapshot) {
          setDish(activeSession.dishSnapshot);
          setSelectedTier(activeSession.activeTier || "basic");
          setScreen("cooking");
          restoredCookingFromUrl = true;
        } else if (resolved.screen !== "input" || resolved.wizardStep !== 1) {
          setWizardStep(resolved.wizardStep);
          setScreen(resolved.screen);
        }
      }
    }
    const tMount = getTranslations();
    if (restoredCookingFromUrl) {
      // Restored directly into active cooking session from ?view=cooking
    } else if (
      activeSession &&
      (activeSession.currentState === "COOKING" || activeSession.currentState === "PAUSED")
    ) {
      toast.info(
        tMount.wizard.activeCookSessionStepToast
          .replace(
            "{title}",
            activeSession.dishSnapshot?.title || tMount.wizard.dinnerFallbackTitle,
          )
          .replace("{step}", String(activeSession.completedStepIds.length + 1)),
        {
          duration: 10000,
          action: {
            label: tMount.wizard.resumeBtn,
            onClick: () => {
              if (activeSession.dishSnapshot) {
                setDish(activeSession.dishSnapshot);
                setSelectedTier(activeSession.activeTier || "basic");
                setScreenTransitionDirection("forward");
                setScreen("cooking");
              }
            },
          },
        },
      );
    }
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const nextView = stateToViewQuery(screen, wizardStep);
    if (pendingRestoreViewRef.current) {
      if (nextView !== pendingRestoreViewRef.current) return;
      pendingRestoreViewRef.current = null;
      lastUrlViewRef.current = nextView;
      return;
    }
    if (nextView === lastUrlViewRef.current) return;
    lastUrlViewRef.current = nextView;
    window.history.pushState(
      { moodbiteView: nextView },
      "",
      buildUrlForView(window.location.href, nextView),
    );
  }, [screen, wizardStep]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const ORDER: Record<AppViewQuery, number> = {
      pantry: 0,
      vibe: 1,
      tiers: 2,
      cooking: 3,
      done: 4,
    };
    const handlePopState = () => {
      const ctx = urlNavContextRef.current;
      const requestedView = parseViewQueryParam(window.location.search) || "pantry";
      const resolved = resolveViewNavigationTarget(requestedView, {
        hasEdiblePantry: ctx.hasEdiblePantry,
        hasDish: ctx.hasDish,
        canEnterCooking: ctx.canEnterCooking,
        hasDoneMetrics: ctx.hasDoneMetrics,
      });
      const currentView = stateToViewQuery(ctx.screen, ctx.wizardStep);
      if (resolved.needsUrlReplace) {
        window.history.replaceState(
          { moodbiteView: resolved.view },
          "",
          buildUrlForView(window.location.href, resolved.view),
        );
      }
      lastUrlViewRef.current = resolved.view;
      if (resolved.view === currentView) return;

      const isBackward = ORDER[resolved.view] < ORDER[currentView];
      setScreenTransitionDirection(isBackward ? "backward" : "forward");
      setWizardDirection(isBackward ? "prev" : "next");
      setWizardStep(resolved.wizardStep);
      setScreen(resolved.screen);
      if (resolved.screen !== "cooking") {
        ctx.clearPlanNight();
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    const handlePrefsUpdated = () => setPrefs(getPreferences());
    const handleDataErased = () => dataErasedHandlerRef.current();
    if (typeof window !== "undefined") {
      window.addEventListener("moodbite-prefs-updated", handlePrefsUpdated);
      window.addEventListener("moodbite-data-erased", handleDataErased);
      window.addEventListener("storage", handlePrefsUpdated);
      return () => {
        window.removeEventListener("moodbite-prefs-updated", handlePrefsUpdated);
        window.removeEventListener("moodbite-data-erased", handleDataErased);
        window.removeEventListener("storage", handlePrefsUpdated);
      };
    }
    return undefined;
  }, []);

  const { loading, fridgePlanLoading } = {
    loading: genFlow.loading,
    fridgePlanLoading: planFlow.fridgePlanLoading,
  };
  useHardwareBackButton(() => true, loading || fridgePlanLoading, 40);
  useHardwareBackButton(
    () => {
      setPreflightOpen(false);
      return true;
    },
    preflightOpen,
    35,
  );
  useHardwareBackButton(
    () => {
      setDinnerRescueModalOpen(false);
      return true;
    },
    dinnerRescueModalOpen,
    35,
  );
  useHardwareBackButton(
    () => {
      setSettingsOpen(false);
      return true;
    },
    settingsOpen,
    30,
  );
  useHardwareBackButton(
    () => {
      setDrawerOpen(false);
      return true;
    },
    drawerOpen,
    30,
  );
  useHardwareBackButton(
    () => {
      setViewingRecipe(null);
      return true;
    },
    Boolean(viewingRecipe),
    30,
  );
  useHardwareBackButton(
    () => {
      setStarterKitModalOpen(false);
      return true;
    },
    starterKitModalOpen,
    30,
  );
  useHardwareBackButton(
    () => {
      planFlow.setFridgePlanModalOpen(false);
      return true;
    },
    planFlow.fridgePlanModalOpen,
    30,
  );
  useHardwareBackButton(
    () => {
      setPantryVoiceOpen(false);
      return true;
    },
    pantryVoiceOpen,
    30,
  );
  useHardwareBackButton(
    () => {
      setPantryReviewOpen(false);
      return true;
    },
    pantryReviewOpen,
    30,
  );
  useHardwareBackButton(
    () => {
      planFlow.setConfirmPlanOverrideOpen(false);
      return true;
    },
    planFlow.confirmPlanOverrideOpen,
    30,
  );
  useHardwareBackButton(
    () => {
      setPartnerVoteModalState(null);
      return true;
    },
    Boolean(partnerVoteModalState),
    30,
  );
  useHardwareBackButton(
    () => {
      void triggerLightHaptic();
      setScreenTransitionDirection("backward");
      setScreen("input");
      setWizardDirection("prev");
      setWizardStep(1);
      return true;
    },
    screen === "done",
    20,
  );
  useHardwareBackButton(
    () => {
      void triggerLightHaptic();
      setScreenTransitionDirection("backward");
      setScreen("input");
      setWizardDirection("prev");
      setWizardStep(2);
      genFlow.setAlternates([]);
      genFlow.setAlternatesShown(false);
      genFlow.setActiveDishIndex(0);
      planFlow.setActiveCookingPlanNight(null);
      return true;
    },
    screen === "tiers",
    18,
  );
  useHardwareBackButton(
    () => {
      void triggerLightHaptic();
      setWizardDirection("prev");
      setWizardStep(1);
      return true;
    },
    screen === "input" && wizardStep === 2,
    15,
  );

  return (
    <main
      className={`flex min-h-screen items-center justify-center bg-muted/30 p-0 ${isNativeApp ? "" : "sm:p-6"}`}
    >
      <div
        className={`relative h-[100dvh] w-full overflow-hidden overscroll-contain-y border-border bg-background ${
          isNativeApp
            ? screen === "cooking"
              ? "max-w-2xl lg:max-w-5xl mx-auto"
              : "max-w-2xl mx-auto"
            : screen === "cooking"
              ? "sm:max-w-[430px] md:max-w-2xl lg:max-w-5xl sm:mx-auto sm:h-[min(92dvh,860px)] md:h-[min(92dvh,880px)] lg:h-[min(94dvh,920px)] sm:rounded-[40px] md:rounded-[32px] sm:border-8 md:border-4 sm:shadow-2xl"
              : "sm:max-w-[430px] md:max-w-2xl lg:max-w-3xl sm:mx-auto sm:h-[min(92dvh,860px)] md:h-[min(92dvh,880px)] sm:rounded-[40px] md:rounded-[32px] sm:border-8 md:border-4 sm:shadow-2xl"
        }`}
      >
        {genFlow.loading && (
          <Suspense fallback={null}>
            <KitchenPrepLoader
              pantry={pantryItems}
              equipment={equipment}
              servings={servings}
              vibeText={vibe}
              isExiting={genFlow.loaderExiting}
            />
          </Suspense>
        )}
        {planFlow.fridgePlanLoading && (
          <Suspense fallback={null}>
            <ThreeNightPlanLoader
              pantry={pantryItems}
              servings={servings}
              vibeText={vibe}
              isExiting={planFlow.fridgePlanLoaderExiting}
            />
          </Suspense>
        )}
        {planFlow.preparingPlanNight && (
          <Suspense fallback={null}>
            <NightPreparationModal night={planFlow.preparingPlanNight} />
          </Suspense>
        )}

        {screen === "input" && (
          <PantryWizardScreen
            wizard={{
              screenTransitionDirection,
              wizardStep,
              setWizardStep,
              wizardDirection,
              setWizardDirection,
              handleWizardTouchStart,
              handleWizardTouchEnd,
            }}
            inventory={{
              pantryItems,
              setPantryItems,
              ediblePantryItemsCount: ediblePantryItems.length,
              hasEdiblePantry,
            }}
            preferences={{
              energyLevel,
              setEnergyLevel,
              setSelectedTier,
              vibe,
              setVibe,
              vibeAttributes,
              setVibeAttributes,
              cuisineFilter,
              setCuisineFilter,
              equipment,
              setEquipment,
              servings,
              setServings,
              strictnessLevel,
              setStrictnessLevel,
              loading: genFlow.loading,
              fridgePlanLoading: planFlow.fridgePlanLoading,
            }}
            alerts={{
              activeCookData: cookFlow.activeCookData,
              setActiveCookBannerDismissed: cookFlow.setActiveCookBannerDismissed,
              handleResumeActiveCook: cookFlow.handleResumeActiveCook,
              activeFridgePlan: planFlow.activeFridgePlan,
              setActiveFridgePlan: planFlow.setActiveFridgePlan,
              setPlanHistory: planFlow.setPlanHistory,
              readyRolloverItem,
              peakRescueNudge,
              setPeakNudgeDismissed,
              partnerActiveCook,
              incomingPartnerVote,
              setIncomingPartnerVote,
              resolvedPartnerVote,
              setResolvedPartnerVote,
              setPartnerVoteModalState,
            }}
            retention={{
              streak,
              historyCount: history.length,
              resurrectionCandidate,
              resurrectionDismissed,
              setResurrectionDismissed,
              cookAgainCandidates,
            }}
            actions={{
              onOpenRescueModal: () => {
                setActiveRescueScenario("scenario_a");
                setDinnerRescueModalOpen(true);
              },
              onOpenDrawer: () => setDrawerOpen(true),
              onOpenSettings: () => setSettingsOpen(true),
              onOpenStarterKits: () => setStarterKitModalOpen(true),
              onOpenPantryVoice: () => setPantryVoiceOpen(true),
              onOpenFridgePlanModal: () => planFlow.setFridgePlanModalOpen(true),
              onPlanThreeNights: planFlow.handlePlanThreeNights,
              onCookPlanNight: planFlow.handleCookPlanNight,
              onCookRolloverMorph: cookFlow.handleCookRolloverMorph,
              onCookAgainWithPreflight: cookFlow.handleCookAgainWithPreflight,
              onViewRecipe: setViewingRecipe,
              onGenerateDish: genFlow.handleGenerateDish,
            }}
          />
        )}

        <Suspense fallback={null}>
          {screen === "tiers" && genFlow.currentDish && (
            <ConceptTiersScreen
              screenTransitionDirection={screenTransitionDirection}
              currentDish={genFlow.currentDish}
              allDishes={genFlow.allDishes}
              activeDishIndex={genFlow.activeDishIndex}
              setActiveDishIndex={genFlow.setActiveDishIndex}
              effectiveTierId={genFlow.effectiveTierId}
              pantryItems={pantryItems}
              activeCookingPlanNight={planFlow.activeCookingPlanNight}
              alternatesLoading={genFlow.alternatesLoading}
              hydrating={genFlow.hydrating}
              hydratingTier={genFlow.hydratingTier}
              showNutrition={prefs?.showNutrition}
              handleWizardTouchStart={handleWizardTouchStart}
              handleWizardTouchEnd={handleWizardTouchEnd}
              onBackToVibe={() => {
                setScreenTransitionDirection("backward");
                setWizardDirection("prev");
                setScreen("input");
                setWizardStep(2);
                genFlow.setAlternates([]);
                genFlow.setAlternatesShown(false);
                genFlow.setActiveDishIndex(0);
                planFlow.setActiveCookingPlanNight(null);
              }}
              onSelectTier={genFlow.handleSelectTier}
              onStartCooking={cookFlow.handleStartCooking}
              onGenerateDish={() => void genFlow.handleGenerateDish()}
              onFetchAlternates={() => genFlow.handleFetchAlternates()}
              onOpenPartnerVote={genFlow.handleOpenPartnerVote}
              onSwapIngredient={cookFlow.handleSwapIngredient}
              onToggleRolloverMorph={cookFlow.handleToggleRolloverMorph}
            />
          )}
        </Suspense>

        <Suspense fallback={null}>
          {screen === "cooking" && genFlow.activeTier && genFlow.currentDish && (
            <div
              key="screen-cooking"
              data-screen="cooking"
              className={`flex h-full flex-col relative overflow-hidden w-full max-w-full ${
                screenTransitionDirection === "forward"
                  ? "screen-slide-forward"
                  : "screen-slide-backward"
              }`}
            >
              <CookingMode
                tier={genFlow.activeTier}
                dish={genFlow.currentDish}
                onComplete={(metrics) => {
                  setLastExecutionMetrics(metrics);
                  setScreenTransitionDirection("forward");
                  setScreen("done");
                }}
                onExit={() => {
                  void triggerLightHaptic();
                  planFlow.setActiveCookingPlanNight(null);
                  setScreenTransitionDirection("backward");
                  setScreen("input");
                  setWizardDirection("prev");
                  setWizardStep(1);
                }}
                onSwitchTier={(targetId, updatedTier) => {
                  void triggerLightHaptic();
                  if (updatedTier) {
                    if (genFlow.activeDishIndex === 0) {
                      setDish((prev) =>
                        prev
                          ? {
                              ...prev,
                              tiers: {
                                ...prev.tiers,
                                [targetId]: updatedTier,
                              },
                            }
                          : prev,
                      );
                    } else {
                      const altIdx = genFlow.activeDishIndex - 1;
                      genFlow.setAlternates((prev) =>
                        prev.map((alt, i) =>
                          i === altIdx
                            ? {
                                ...alt,
                                tiers: {
                                  ...alt.tiers,
                                  [targetId]: updatedTier,
                                },
                              }
                            : alt,
                        ),
                      );
                    }
                  }
                  setSelectedTier(targetId);
                }}
              />
            </div>
          )}
        </Suspense>

        <RouteModalsHost
          navigation={{
            screen,
            setScreen,
            setScreenTransitionDirection,
            setWizardDirection,
            setWizardStep,
          }}
          dishState={{
            currentDish: genFlow.currentDish,
            setDish,
            setAlternates: genFlow.setAlternates,
            activeDishIndex: genFlow.activeDishIndex,
            effectiveTierId: genFlow.effectiveTierId,
            setSelectedTier,
            lastExecutionMetrics,
          }}
          kitchen={{
            pantryItems,
            setPantryItems,
            strictnessLevel,
            equipment,
            prefs,
            setPrefs,
            setStreak,
            history,
            setHistory,
            setVibe,
          }}
          plan={{
            activeFridgePlan: planFlow.activeFridgePlan,
            setActiveFridgePlan: planFlow.setActiveFridgePlan,
            modalPlanToView: planFlow.modalPlanToView,
            setModalPlanToView: planFlow.setModalPlanToView,
            planHistory: planFlow.planHistory,
            setPlanHistory: planFlow.setPlanHistory,
            activeCookingPlanNight: planFlow.activeCookingPlanNight,
            setActiveCookingPlanNight: planFlow.setActiveCookingPlanNight,
            fridgePlanModalOpen: planFlow.fridgePlanModalOpen,
            setFridgePlanModalOpen: planFlow.setFridgePlanModalOpen,
            confirmPlanOverrideOpen: planFlow.confirmPlanOverrideOpen,
            setConfirmPlanOverrideOpen: planFlow.setConfirmPlanOverrideOpen,
          }}
          modals={{
            viewingRecipe,
            setViewingRecipe,
            preflightOpen,
            setPreflightOpen,
            drawerOpen,
            setDrawerOpen,
            settingsOpen,
            setSettingsOpen,
            starterKitModalOpen,
            setStarterKitModalOpen,
            pantryVoiceOpen,
            setPantryVoiceOpen,
            pantryReviewOpen,
            setPantryReviewOpen,
            reviewItems,
            dinnerRescueModalOpen,
            setDinnerRescueModalOpen,
            activeRescueScenario,
            partnerVoteModalState,
            setPartnerVoteModalState,
            setIncomingPartnerVote,
            setResolvedPartnerVote,
          }}
          actions={{
            onCookAgain: cookFlow.handleCookAgain,
            onCookAgainWithPreflight: cookFlow.handleCookAgainWithPreflight,
            onLoadIngredients: cookFlow.handleLoadIngredients,
            onToggleFavorite: cookFlow.handleToggleFavorite,
            onDeleteRecipe: cookFlow.handleDeleteRecipe,
            onGenerateDish: () => void genFlow.handleGenerateDish(),
            onCookCompleted: planFlow.handleCookCompleted,
            onPlanThreeNights: planFlow.handlePlanThreeNights,
            onCookPlanNight: planFlow.handleCookPlanNight,
            onReplanNight: planFlow.handleReplanNight,
            onVoiceParsed: cookFlow.handleVoiceParsed,
            onReviewConfirmed: cookFlow.handleReviewConfirmed,
            onStartRescueCooking: cookFlow.handleStartRescueCooking,
            onLoadWinningVoteOption: genFlow.handleLoadWinningVoteOption,
          }}
        />
      </div>
    </main>
  );
}
