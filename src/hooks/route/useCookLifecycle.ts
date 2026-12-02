import type React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { getTranslations } from "@/lib/i18n";
import { setCookingHistory } from "@/services/storageService";
import { LocalRepository } from "@/services/localRepository";
import { createInitialCookSession } from "@/lib/moodbite/cookSessionEngine";
import {
  auditAndReconcileDish,
  getHardGateStatus,
  getPreflightChecklist,
} from "@/lib/moodbite/pantryPreflightEngine";
import {
  applyDoubleBaseRolloverToDish,
  generateEightMinuteMorphDish,
  removeDoubleBaseRolloverFromDish,
} from "@/lib/moodbite/rolloverMorphEngine";
import {
  broadcastActiveCookToHousehold,
  getLocalHouseholdConnection,
} from "@/services/householdSyncService";
import { type IntakeItemReview, mergeIntakeIntoPantry } from "@/services/pantryIntakeService";
import { stripMarkdown } from "@/lib/moodbite/formatText";
import { triggerLightHaptic, triggerSuccessHaptic } from "@/lib/native/haptics";
import type { AlertHubCookData } from "@/components/moodbite/AlertHub";
import type { PlannedNight, ThreeNightPlan } from "@/lib/moodbite/fridgePlanTypes";
import type {
  DishConcept,
  PantryItem,
  SavedRecipeRecord,
  StrictnessLevel,
  TierData,
  TierId,
  UserPreferences,
} from "@/lib/moodbite/types";

export interface UseCookLifecycleOptions {
  screen: "input" | "tiers" | "cooking" | "done";
  setScreen: React.Dispatch<React.SetStateAction<"input" | "tiers" | "cooking" | "done">>;
  setScreenTransitionDirection: React.Dispatch<React.SetStateAction<"forward" | "backward">>;
  setDish: React.Dispatch<React.SetStateAction<DishConcept | null>>;
  currentDish: DishConcept | null;
  activeTier: TierData | null;
  selectedTier: TierId;
  setSelectedTier: React.Dispatch<React.SetStateAction<TierId>>;
  setAlternates: React.Dispatch<React.SetStateAction<DishConcept[]>>;
  activeDishIndex: number;
  setActiveDishIndex: React.Dispatch<React.SetStateAction<number>>;
  hydrating: boolean;
  handleHydrateDish: (targetTier?: TierId) => void;
  energyLevel: TierId;
  pantryItems: PantryItem[];
  setPantryItems: React.Dispatch<React.SetStateAction<PantryItem[]>>;
  servings: number;
  equipment: string[];
  strictnessLevel: StrictnessLevel;
  prefs: UserPreferences | null;
  history: SavedRecipeRecord[];
  setHistory: React.Dispatch<React.SetStateAction<SavedRecipeRecord[]>>;
  activeFridgePlan: ThreeNightPlan | null;
  activeCookingPlanNight: PlannedNight | null;
  viewingRecipe: SavedRecipeRecord | null;
  setViewingRecipe: React.Dispatch<React.SetStateAction<SavedRecipeRecord | null>>;
  setDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setPreflightOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setDinnerRescueModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setPantryVoiceOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setReviewItems: React.Dispatch<React.SetStateAction<IntakeItemReview[]>>;
  setPantryReviewOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

/**
 * Manages active cooking session restoration, preflight/start transitions,
 * swap/rollover mutations, cookbook history actions, and pantry voice intake.
 */
export function useCookLifecycle({
  screen,
  setScreen,
  setScreenTransitionDirection,
  setDish,
  currentDish,
  activeTier,
  selectedTier,
  setSelectedTier,
  setAlternates,
  activeDishIndex,
  setActiveDishIndex,
  hydrating,
  handleHydrateDish,
  energyLevel,
  pantryItems,
  setPantryItems,
  servings,
  equipment,
  strictnessLevel,
  prefs,
  history,
  setHistory,
  activeFridgePlan,
  activeCookingPlanNight,
  viewingRecipe,
  setViewingRecipe,
  setDrawerOpen,
  setPreflightOpen,
  setDinnerRescueModalOpen,
  setPantryVoiceOpen,
  setReviewItems,
  setPantryReviewOpen,
}: UseCookLifecycleOptions) {
  const [activeCookBannerDismissed, setActiveCookBannerDismissed] = useState(false);
  const [clientHydrated, setClientHydrated] = useState(false);

  useEffect(() => {
    setClientHydrated(true);
  }, []);

  const clearStalePreSosSnapshot = () => {
    try {
      if (typeof window !== "undefined" && window.sessionStorage) {
        window.sessionStorage.removeItem("moodbite_pre_sos_snapshot");
      }
    } catch {
      /* ignore storage access errors */
    }
  };

  const activeCookData: AlertHubCookData | null = useMemo(() => {
    if (!clientHydrated || activeCookBannerDismissed || screen !== "input") return null;
    const t = getTranslations();
    const session = LocalRepository.getActiveCookSessionSync();
    if (session) {
      if (
        session.currentState === "COOKING" ||
        session.currentState === "PREP" ||
        session.currentState === "PAUSED"
      ) {
        const title = session.dishSnapshot?.title || t.wizard.activeCookingDishFallback;
        const stepNumber =
          parseInt(session.currentStepId?.replace(/\D/g, "") || "", 10) ||
          session.completedStepIds.length + 1;
        return {
          title,
          stepNumber,
          session,
          dishSnapshot: (session.dishSnapshot as DishConcept) || null,
          tier: (session.activeTier as TierId) || "basic",
        };
      }
      return null;
    }
    return null;
  }, [clientHydrated, activeCookBannerDismissed, screen]);

  const hasCurrentDish = Boolean(currentDish);
  const currentDishTitle = currentDish?.title || "";
  const currentCookEta = activeTier?.wallClockMinutes || activeTier?.timeMinutes || 20;
  const hasBroadcastActiveCookRef = useRef(false);

  useEffect(() => {
    if (screen === "cooking" && hasCurrentDish) {
      const conn = getLocalHouseholdConnection();
      const t = getTranslations();
      hasBroadcastActiveCookRef.current = true;
      void broadcastActiveCookToHousehold({
        dishTitle: currentDishTitle,
        cookName: conn?.displayName?.trim() || t.wizard.kitchenPartnerFallback,
        startedAtMs: Date.now(),
        etaMinutes: currentCookEta,
      });
    } else if (screen !== "cooking" && hasBroadcastActiveCookRef.current) {
      hasBroadcastActiveCookRef.current = false;
      void broadcastActiveCookToHousehold(null);
    }
  }, [screen, hasCurrentDish, currentDishTitle, currentCookEta]);

  const handleResumeActiveCook = () => {
    void triggerLightHaptic();
    if (!activeCookData) return;
    const t = getTranslations();
    setActiveCookBannerDismissed(false);
    setActiveDishIndex(0);
    if (activeCookData.dishSnapshot) {
      setDish(activeCookData.dishSnapshot);
      setSelectedTier((activeCookData.tier as TierId) || "basic");
    } else if (currentDish) {
      setSelectedTier((activeCookData.tier as TierId) || "basic");
    } else {
      const fromHistory = history.find((h) => h.dishTitle === activeCookData.title);
      const tierId = (activeCookData.tier as TierId) || "basic";
      const baseTierData: TierData = fromHistory?.tierData || {
        id: tierId,
        title:
          tierId === "chef"
            ? t.wizard.fallbackTierChefTitle
            : tierId === "lazy"
              ? t.wizard.fallbackTierLazyTitle
              : t.wizard.fallbackTierBasicTitle,
        badge: tierId.toUpperCase(),
        description: `Cooking ${activeCookData.title}`,
        timeMinutes: 20,
        timeEstimate: "20m",
        equipment: ["Stovetop Pan"],
        keyTechnique: "Sauteing",
        ingredients: [],
        steps: [
          {
            stepNumber: 1,
            instruction: `Resume cooking ${activeCookData.title}.`,
            timerSeconds: 0,
          },
        ],
      };
      const fallbackDish: DishConcept = {
        title: activeCookData.title,
        archetype: "pan-sear",
        servings: 2,
        vibeTags: ["Quick"],
        tiers: {
          lazy: { ...baseTierData, id: "lazy", title: t.wizard.fallbackTierLazyTitle },
          basic: { ...baseTierData, id: "basic", title: t.wizard.fallbackTierBasicTitle },
          chef: { ...baseTierData, id: "chef", title: t.wizard.fallbackTierChefTitle },
        },
      };
      setDish(fallbackDish);
      setSelectedTier(tierId);
    }
    setScreenTransitionDirection("forward");
    setScreen("cooking");
  };

  const handleStartCooking = (tierToStart?: TierId) => {
    const t = getTranslations();
    let tierId = tierToStart || selectedTier || energyLevel || "lazy";
    if (!currentDish) {
      console.warn("Cannot start cooking: dish is null");
      return;
    }

    if (hydrating) {
      toast.info(t.wizard.preparingStepsWaitToast);
      return;
    }

    void triggerSuccessHaptic();

    if ((currentDish.tiers?.[tierId]?.steps?.length || 0) === 0) {
      const tierWithSteps = (["lazy", "basic", "chef"] as TierId[]).find(
        (tierKey) => (currentDish.tiers?.[tierKey]?.steps?.length || 0) > 0,
      );
      if (tierWithSteps) {
        tierId = tierWithSteps;
      } else {
        handleHydrateDish(tierId);
        return;
      }
    }

    setSelectedTier(tierId);

    const activeAllergens = Array.from(
      new Set([...(prefs?.excludedAllergens || []), ...(prefs?.customDietaryBlocks || [])]),
    );
    const checklist = getPreflightChecklist(currentDish, tierId, pantryItems);
    const hardGateResult = getHardGateStatus(
      currentDish,
      tierId,
      pantryItems,
      strictnessLevel,
      activeAllergens,
    );
    if (
      checklist.missingRequired.length > 0 ||
      Boolean(hardGateResult.isAllergenHazard) ||
      hardGateResult.gate === "BLOCKED"
    ) {
      setPreflightOpen(true);
      return;
    }

    clearStalePreSosSnapshot();
    setActiveCookBannerDismissed(false);
    const targetNightNum = activeCookingPlanNight?.nightNumber;
    const latestPlan = LocalRepository.getActivePlanSync() || activeFridgePlan;
    const targetNightIdx = targetNightNum
      ? targetNightNum - 1
      : (latestPlan?.activeNightIndex ?? 0);
    const initialSession = createInitialCookSession({
      recipeVersion: "v0.8",
      currentState: "COOKING",
      currentStepId: "step_1",
      completedStepIds: [],
      activeTier: tierId,
      dishSnapshot: currentDish,
      activePlan: activeCookingPlanNight ? latestPlan : null,
      activeNightIndex: targetNightIdx,
      activeNightNumber: targetNightNum,
    });
    void LocalRepository.saveCookSession(initialSession);
    void LocalRepository.savePantrySnapshot(pantryItems).then((snapshotId) => {
      void LocalRepository.attachPantrySnapshotToSession(initialSession.id, snapshotId);
    });
    setScreenTransitionDirection("forward");
    setScreen("cooking");
  };

  const handleStartRescueCooking = (rescueDish: DishConcept, tierId: TierId = "lazy") => {
    void triggerSuccessHaptic();
    clearStalePreSosSnapshot();
    let resolvedTier = tierId;
    if (rescueDish.tiers && (rescueDish.tiers[resolvedTier]?.steps?.length || 0) === 0) {
      const tierWithSteps = (["lazy", "basic", "chef"] as TierId[]).find(
        (tierKey) => (rescueDish.tiers?.[tierKey]?.steps?.length || 0) > 0,
      );
      if (tierWithSteps) resolvedTier = tierWithSteps;
    }
    setDish(rescueDish);
    setSelectedTier(resolvedTier);
    const initialSession = createInitialCookSession({
      recipeVersion: "v0.8",
      currentState: "COOKING",
      currentStepId: "step_1",
      completedStepIds: [],
      activeTier: resolvedTier,
      dishSnapshot: rescueDish,
      activePlan: activeFridgePlan,
      activeNightIndex: activeFridgePlan?.activeNightIndex ?? 0,
    });
    void LocalRepository.saveCookSession(initialSession);
    void LocalRepository.savePantrySnapshot(pantryItems).then((snapshotId) => {
      void LocalRepository.attachPantrySnapshotToSession(initialSession.id, snapshotId);
    });
    setDinnerRescueModalOpen(false);
    setScreenTransitionDirection("forward");
    setScreen("cooking");
  };

  const handleSwapIngredient = (tierId: TierId, ingredientIndex: number, newName: string) => {
    void import("@/services/recipeService").then(({ applyOfflineMicroDeltaSwap }) => {
      const updateDishObj = (prevDish: DishConcept) =>
        applyOfflineMicroDeltaSwap(prevDish, tierId, ingredientIndex, newName);

      if (activeDishIndex === 0) {
        setDish((prev) => (prev ? updateDishObj(prev) : prev));
      } else {
        setAlternates((prev) => {
          const altIndex = activeDishIndex - 1;
          if (!prev[altIndex]) return prev;
          const newAlts = [...prev];
          newAlts[altIndex] = updateDishObj(newAlts[altIndex] as DishConcept);
          return newAlts;
        });
      }
    });
  };

  const handleToggleRolloverMorph = () => {
    void triggerLightHaptic();
    const t = getTranslations();
    const toggleObj = (prevDish: DishConcept): DishConcept => {
      if (prevDish.rolloverStaging) {
        toast.info(t.wizard.reverted1xBaseToast);
        return removeDoubleBaseRolloverFromDish(prevDish);
      }
      const next = applyDoubleBaseRolloverToDish(prevDish, pantryItems);
      if (next.rolloverStaging) {
        toast.success(
          t.wizard.rollover2xStagedToast
            .replace("{amount}", next.rolloverStaging.reservedAmount)
            .replace("{item}", next.rolloverStaging.reservedCookedName),
        );
      }
      return next;
    };

    if (activeDishIndex === 0) {
      setDish((prev) => (prev ? toggleObj(prev) : prev));
    } else {
      setAlternates((prev) => {
        const altIndex = activeDishIndex - 1;
        if (!prev[altIndex]) return prev;
        const newAlts = [...prev];
        newAlts[altIndex] = toggleObj(newAlts[altIndex] as DishConcept);
        return newAlts;
      });
    }
  };

  const handleCookRolloverMorph = (rolloverItem: PantryItem) => {
    void triggerSuccessHaptic();
    const morphDish = generateEightMinuteMorphDish(rolloverItem, pantryItems, servings, equipment);
    setDish(morphDish);
    setAlternates([]);
    setActiveDishIndex(0);
    setSelectedTier("lazy");
    setScreenTransitionDirection("forward");
    setScreen("tiers");
  };

  const handleCookAgain = async (recipe: SavedRecipeRecord) => {
    void triggerSuccessHaptic();
    clearStalePreSosSnapshot();
    const { resurrectSavedRecipeToDish } = await import("@/services/recipeService");
    const dishConcept = resurrectSavedRecipeToDish(recipe, recipe.servings, equipment);

    setDish(dishConcept);
    setSelectedTier(recipe.selectedTier);
    const initialSession = createInitialCookSession({
      recipeVersion: "v0.8",
      currentState: "COOKING",
      currentStepId: "step_1",
      completedStepIds: [],
      activeTier: recipe.selectedTier,
      dishSnapshot: dishConcept,
      activePlan: null,
      activeNightIndex: 0,
    });
    void LocalRepository.saveCookSession(initialSession);
    void LocalRepository.savePantrySnapshot(pantryItems).then((snapshotId) => {
      void LocalRepository.attachPantrySnapshotToSession(initialSession.id, snapshotId);
    });
    setViewingRecipe(null);
    setDrawerOpen(false);
    setScreenTransitionDirection("forward");
    setScreen("cooking");
  };

  const handleCookAgainWithPreflight = async (recipe: SavedRecipeRecord) => {
    const { resurrectSavedRecipeToDish } = await import("@/services/recipeService");
    const rawConcept = resurrectSavedRecipeToDish(recipe, recipe.servings, equipment);
    const { dish: dishConcept } = auditAndReconcileDish(
      rawConcept,
      pantryItems,
      strictnessLevel,
      equipment,
      prefs?.excludedAllergens || [],
      undefined,
      prefs?.customDietaryBlocks || [],
    );

    setDish(dishConcept);
    setSelectedTier(recipe.selectedTier);
    setActiveDishIndex(0);
    setViewingRecipe(null);
    setDrawerOpen(false);
    setPreflightOpen(true);
  };

  const handleVoiceParsed = (items: IntakeItemReview[]) => {
    setPantryVoiceOpen(false);
    const t = getTranslations();
    if (!items || items.length === 0) {
      toast.info(t.wizard.noVoiceIngredientsToast);
      return;
    }
    setReviewItems(items);
    setPantryReviewOpen(true);
    toast.success(
      t.wizard.recognizedVoiceIngredientsToast.replace("{count}", String(items.length)),
    );
  };

  const handleReviewConfirmed = (confirmedItems: PantryItem[]) => {
    setPantryReviewOpen(false);
    if (confirmedItems.length === 0) return;

    setPantryItems((prev) => mergeIntakeIntoPantry(prev, confirmedItems));
    toast.success(
      getTranslations().wizard.addedPantryIngredientsToast.replace(
        "{count}",
        String(confirmedItems.length),
      ),
    );
  };

  const handleLoadIngredients = (recipe: SavedRecipeRecord) => {
    const incomingItems: PantryItem[] = (recipe.tierData.ingredients || []).map((ing) => ({
      name: stripMarkdown(ing.name),
      amount: stripMarkdown(ing.amount),
    }));
    setPantryItems((prev) => mergeIntakeIntoPantry(prev, incomingItems));
    setViewingRecipe(null);
    setDrawerOpen(false);
    toast.success(
      getTranslations()
        .wizard.addedRecipeIngredientsFridgeToast.replace("{count}", String(incomingItems.length))
        .replace("{title}", recipe.dishTitle),
    );
  };

  const handleToggleFavorite = (id: string, isFav: boolean) => {
    setHistory((prev) => {
      const next = prev.map((r) => (r.id === id ? { ...r, isFavorite: isFav } : r));
      setCookingHistory(next);
      return next;
    });
    if (viewingRecipe?.id === id) {
      setViewingRecipe((prev) => (prev ? { ...prev, isFavorite: isFav } : prev));
    }
  };

  const handleDeleteRecipe = (id: string) => {
    setHistory((prev) => {
      const next = prev.filter((r) => r.id !== id);
      setCookingHistory(next);
      return next;
    });
  };

  return {
    activeCookBannerDismissed,
    setActiveCookBannerDismissed,
    activeCookData,
    handleResumeActiveCook,
    handleStartCooking,
    handleStartRescueCooking,
    handleSwapIngredient,
    handleToggleRolloverMorph,
    handleCookRolloverMorph,
    handleCookAgain,
    handleCookAgainWithPreflight,
    handleVoiceParsed,
    handleReviewConfirmed,
    handleLoadIngredients,
    handleToggleFavorite,
    handleDeleteRecipe,
  };
}
