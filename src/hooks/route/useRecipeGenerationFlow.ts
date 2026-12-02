import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  getTranslations,
  localizeDishConcept,
  type AppLanguage,
  type TranslationDictionary,
} from "@/lib/i18n";
import type { PartnerVoteSession } from "@/services/householdSyncService";
import { triggerPartnerVoteOsNotification } from "@/lib/native/liveCookNotification";
import { triggerLightHaptic } from "@/lib/native/haptics";
import type { PartnerVoteModalState } from "@/hooks/useHouseholdSyncListener";
import type {
  DishConcept,
  PantryItem,
  SavedRecipeRecord,
  StrictnessLevel,
  TierData,
  TierId,
  UserPreferences,
  VibeAttributes,
} from "@/lib/moodbite/types";

export interface UseRecipeGenerationFlowOptions {
  dish: DishConcept | null;
  setDish: React.Dispatch<React.SetStateAction<DishConcept | null>>;
  selectedTier: TierId;
  setSelectedTier: React.Dispatch<React.SetStateAction<TierId>>;
  pantryItems: PantryItem[];
  vibe: string;
  vibeAttributes: VibeAttributes;
  cuisineFilter: string;
  equipment: string[];
  servings: number;
  strictnessLevel: StrictnessLevel;
  energyLevel: TierId;
  prefs: UserPreferences | null;
  hasEdiblePantry: boolean;
  overlappingRecipes: SavedRecipeRecord[];
  setScreenTransitionDirection: React.Dispatch<React.SetStateAction<"forward" | "backward">>;
  setScreen: React.Dispatch<React.SetStateAction<"input" | "tiers" | "cooking" | "done">>;
  activeVoteUnsubRef: React.MutableRefObject<(() => void) | null>;
  setIncomingPartnerVote: React.Dispatch<React.SetStateAction<PartnerVoteSession | null>>;
  resolvedPartnerVote: PartnerVoteSession | null;
  setResolvedPartnerVote: React.Dispatch<React.SetStateAction<PartnerVoteSession | null>>;
  partnerVoteModalState: PartnerVoteModalState | null;
  setPartnerVoteModalState: React.Dispatch<React.SetStateAction<PartnerVoteModalState | null>>;
  lang: AppLanguage;
  t: TranslationDictionary;
}

/**
 * Manages dish concept generation, alternate dish retrieval, JIT tier hydration,
 * active dish localization, and 2-option partner voting flows.
 */
export function useRecipeGenerationFlow({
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
}: UseRecipeGenerationFlowOptions) {
  const [loading, setLoading] = useState(false);
  const [loaderExiting, setLoaderExiting] = useState(false);
  const [alternates, setAlternates] = useState<DishConcept[]>(() => {
    if (typeof window === "undefined" || !window.sessionStorage) return [];
    try {
      const raw = window.sessionStorage.getItem("moodbite_active_generated_alternates");
      return raw ? (JSON.parse(raw) as DishConcept[]) : [];
    } catch {
      return [];
    }
  });
  const [alternatesLoading, setAlternatesLoading] = useState(false);
  const [alternatesShown, setAlternatesShown] = useState(false);
  const [activeDishIndex, setActiveDishIndex] = useState(0);
  const [hydrating, setHydrating] = useState(false);
  const [hydratingTier, setHydratingTier] = useState<TierId | null>(null);

  const rawAllDishes = useMemo(() => (dish ? [dish, ...alternates] : []), [dish, alternates]);
  const allDishes = useMemo(
    () => rawAllDishes.map((d) => localizeDishConcept(d, lang)),
    [rawAllDishes, lang],
  );
  const currentDish = allDishes[activeDishIndex] || allDishes[0] || null;

  useEffect(() => {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    try {
      if (dish) {
        window.sessionStorage.setItem("moodbite_active_generated_dish", JSON.stringify(dish));
      } else {
        window.sessionStorage.removeItem("moodbite_active_generated_dish");
      }
      if (alternates && alternates.length > 0) {
        window.sessionStorage.setItem(
          "moodbite_active_generated_alternates",
          JSON.stringify(alternates),
        );
      } else {
        window.sessionStorage.removeItem("moodbite_active_generated_alternates");
      }
    } catch {
      // Ignore sessionStorage quota errors
    }
  }, [dish, alternates]);

  const autoHydratedKeysRef = useRef<Set<string>>(new Set());
  const hydrationSeqRef = useRef(0);
  const dishGenerationSeqRef = useRef(0);
  const loaderExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (loaderExitTimerRef.current) {
        clearTimeout(loaderExitTimerRef.current);
      }
    };
  }, []);

  const handleHydrateDish = useCallback(
    (targetTier?: TierId) => {
      const targetIndex = activeDishIndex;
      const rawTargetDish = rawAllDishes[targetIndex] || rawAllDishes[0];
      if (!rawTargetDish || hydrating) return;

      if (targetTier && (rawTargetDish.tiers?.[targetTier]?.steps?.length || 0) > 0) {
        setSelectedTier(targetTier);
        return;
      }

      const tierToHydrate = targetTier || energyLevel || "basic";
      const reqSeq = ++hydrationSeqRef.current;
      const targetDishKey = `${rawTargetDish.generationId || rawTargetDish.title}:${tierToHydrate}`;
      setHydrating(true);
      setHydratingTier(tierToHydrate);
      const params = {
        pantry: pantryItems,
        vibeText: vibe,
        vibeAttributes,
        cuisineFilter,
        equipment,
        servings,
        strictness: strictnessLevel,
        allergens: prefs?.excludedAllergens || [],
        customDietaryBlocks: prefs?.customDietaryBlocks || [],
      };

      void import("@/services/recipeService")
        .then(({ expandDishTiers }) =>
          expandDishTiers(
            { ...rawTargetDish, tiers: { ...rawTargetDish.tiers } },
            params,
            tierToHydrate,
          ),
        )
        .then((hydratedDish) => {
          if (reqSeq !== hydrationSeqRef.current) return;
          if (targetIndex === 0) {
            setDish(hydratedDish);
          } else {
            setAlternates((prev) => {
              const next = [...prev];
              next[targetIndex - 1] = hydratedDish;
              return next;
            });
          }
          setHydrating(false);
          setHydratingTier(null);
          // Only focus tierToHydrate if user hasn't switched to another tier that has steps
          setSelectedTier((prev) => {
            if (prev === tierToHydrate || (hydratedDish.tiers?.[prev]?.steps?.length || 0) === 0) {
              return tierToHydrate;
            }
            return prev;
          });
        })
        .catch((err) => {
          console.error("[MoodBite Investigation] Hydration failed:", err);
          autoHydratedKeysRef.current.delete(targetDishKey);
          if (reqSeq !== hydrationSeqRef.current) return;
          toast.error(getTranslations().wizard.dishHydrationFailedToast);
          setHydrating(false);
          setHydratingTier(null);
        });
    },
    [
      rawAllDishes,
      hydrating,
      setSelectedTier,
      energyLevel,
      pantryItems,
      vibe,
      vibeAttributes,
      cuisineFilter,
      equipment,
      servings,
      strictnessLevel,
      prefs,
      activeDishIndex,
      setDish,
    ],
  );

  useEffect(() => {
    if (currentDish) {
      if (hydratingTier) {
        return;
      }
      if (selectedTier && (currentDish.tiers?.[selectedTier]?.steps?.length || 0) > 0) {
        return;
      }
      if (currentDish.hydratedTiers && currentDish.hydratedTiers.length > 0) {
        const preferred = currentDish.hydratedTiers.includes(energyLevel)
          ? energyLevel
          : currentDish.hydratedTiers[0];
        if (preferred && (currentDish.tiers?.[preferred]?.steps?.length || 0) > 0) {
          setSelectedTier(preferred);
          return;
        }
      }
      if ((currentDish.tiers?.[energyLevel]?.steps?.length || 0) > 0) {
        setSelectedTier(energyLevel);
        return;
      }
      if (currentDish.isHydrated !== false) {
        const firstWithSteps = (["lazy", "basic", "chef"] as TierId[]).find(
          (tierKey) => (currentDish.tiers?.[tierKey]?.steps?.length || 0) > 0,
        );
        setSelectedTier(firstWithSteps || energyLevel || "basic");
      } else if (activeDishIndex > 0 && !hydrating) {
        const rawTarget = rawAllDishes[activeDishIndex] || rawAllDishes[0];
        const targetTier = energyLevel || "basic";
        const autoKey = `${rawTarget?.generationId || rawTarget?.title || currentDish.title}:${targetTier}`;
        if (!autoHydratedKeysRef.current.has(autoKey)) {
          autoHydratedKeysRef.current.add(autoKey);
          handleHydrateDish(targetTier);
        }
      }
    }
  }, [
    activeDishIndex,
    currentDish,
    rawAllDishes,
    energyLevel,
    handleHydrateDish,
    hydrating,
    hydratingTier,
    selectedTier,
    setSelectedTier,
  ]);

  const handleSelectTier = (targetTier: TierId) => {
    void triggerLightHaptic();
    if (!currentDish) {
      setSelectedTier(targetTier);
      return;
    }
    const hasSteps = (currentDish.tiers?.[targetTier]?.steps?.length || 0) > 0;
    if (hasSteps) {
      setSelectedTier(targetTier);
    } else {
      if (hydrating) {
        toast.info(t.wizard.preparingStepsWaitToast);
        return;
      }
      setSelectedTier(targetTier);
      handleHydrateDish(targetTier);
    }
  };

  const effectiveTierId: TierId = selectedTier || "basic";
  const activeTier: TierData | null = (() => {
    if (!currentDish?.tiers) return null;
    if ((currentDish.tiers[effectiveTierId]?.steps?.length || 0) > 0) {
      return currentDish.tiers[effectiveTierId];
    }
    for (const tid of ["lazy", "basic", "chef"] as TierId[]) {
      if ((currentDish.tiers[tid]?.steps?.length || 0) > 0) {
        return currentDish.tiers[tid];
      }
    }
    return (
      currentDish.tiers[effectiveTierId] ||
      currentDish.tiers.lazy ||
      currentDish.tiers.basic ||
      currentDish.tiers.chef
    );
  })();

  const handleGenerateDish = async () => {
    if (!hasEdiblePantry) {
      toast.error(t.wizard.minTwoIngredientsError);
      return;
    }
    const genSeq = ++dishGenerationSeqRef.current;
    hydrationSeqRef.current += 1;
    void triggerLightHaptic();
    setLoading(true);
    setLoaderExiting(false);
    setHydrating(false);
    setHydratingTier(null);
    setAlternates([]);
    setAlternatesShown(false);
    setActiveDishIndex(0);
    try {
      const { generateDish } = await import("@/services/recipeService");
      const pastTitles = overlappingRecipes.map((r) => r.dishTitle);
      const result = await generateDish({
        pantry: pantryItems,
        vibeText: vibe || "Quick & comforting weeknight meal",
        vibeAttributes,
        cuisineFilter,
        equipment,
        servings,
        strictness: strictnessLevel,
        pastDishTitles: pastTitles,
        allergens: prefs?.excludedAllergens || [],
        customDietaryBlocks: prefs?.customDietaryBlocks || [],
        energyLevel,
        targetTier: energyLevel,
      });

      if (genSeq !== dishGenerationSeqRef.current) return;

      setDish(result);
      setSelectedTier(energyLevel);
      setScreenTransitionDirection("forward");
      setScreen("tiers");
      setLoaderExiting(true);
      if (loaderExitTimerRef.current) clearTimeout(loaderExitTimerRef.current);
      loaderExitTimerRef.current = setTimeout(() => {
        if (genSeq === dishGenerationSeqRef.current) {
          setLoading(false);
          setLoaderExiting(false);
        }
      }, 300);

      if (result.source === "offline_template") {
        toast.info(getTranslations().wizard.offlineRecipeGeneratedToast, {
          style: {
            background: "rgba(0, 0, 0, 0.8)",
            color: "white",
            border: "none",
          },
        });
      }
    } catch (err) {
      if (
        (err instanceof Error && err.name === "AbortError") ||
        genSeq !== dishGenerationSeqRef.current
      ) {
        return;
      }
      console.error("[MoodBite Investigation] Dish generation failed:", err);
      toast.error(getTranslations().wizard.dishGenerationFailedToast);
      setLoading(false);
      setLoaderExiting(false);
    }
  };

  const handleFetchAlternates = async (titleOverride?: string) => {
    if (!dish) return;
    const targetTitle = titleOverride || dish.title;
    const { generateAlternates, getFallbackAlternates } = await import("@/services/recipeService");
    if (dish.source === "offline_template") {
      const offlineAlts = getFallbackAlternates(
        {
          pantry: pantryItems,
          vibeText: vibe,
          vibeAttributes,
          cuisineFilter,
          equipment,
          servings,
          strictness: strictnessLevel,
          allergens: prefs?.excludedAllergens || [],
          customDietaryBlocks: prefs?.customDietaryBlocks || [],
        },
        targetTitle,
      );
      setAlternates(offlineAlts);
      setAlternatesShown(true);
      setAlternatesLoading(false);
      return;
    }
    setAlternatesLoading(true);
    setAlternatesShown(true);
    try {
      const alts = await generateAlternates(
        {
          pantry: pantryItems,
          vibeText: vibe,
          vibeAttributes,
          cuisineFilter,
          equipment,
          servings,
          strictness: strictnessLevel,
          allergens: prefs?.excludedAllergens || [],
          customDietaryBlocks: prefs?.customDietaryBlocks || [],
        },
        targetTitle,
      );
      if (alts.length === 0) {
        toast.info(getTranslations().wizard.alternatesFailedToast, {
          style: { background: "rgba(0, 0, 0, 0.8)", color: "white", border: "none" },
        });
        setAlternatesShown(false);
      }
      setAlternates(alts);
    } catch {
      toast.error(getTranslations().wizard.alternatesFailedToast);
      setAlternatesShown(false);
    } finally {
      setAlternatesLoading(false);
    }
  };

  const handleOpenPartnerVote = async () => {
    if (!currentDish) return;
    void triggerLightHaptic();

    const altParams = {
      pantry: pantryItems,
      vibeText: vibe,
      vibeAttributes,
      cuisineFilter,
      equipment,
      servings,
      strictness: strictnessLevel,
      allergens: prefs?.excludedAllergens || [],
      customDietaryBlocks: prefs?.customDietaryBlocks || [],
    };

    const { generateAlternates, getFallbackAlternates } = await import("@/services/recipeService");
    let candidateB: DishConcept | undefined = alternates.find((a) => a.title !== currentDish.title);
    if (!candidateB) {
      if (currentDish.source !== "offline_template") {
        try {
          setAlternatesLoading(true);
          const aiAlts = await generateAlternates(altParams, currentDish.title);
          if (aiAlts.length > 0) {
            setAlternates(aiAlts);
            setAlternatesShown(true);
            candidateB = aiAlts.find((a) => a.title !== currentDish.title) || aiAlts[0];
          }
        } catch {
          // Fall back to deterministic alternates below
        } finally {
          setAlternatesLoading(false);
        }
      }
      if (!candidateB) {
        const generatedFallbacks = getFallbackAlternates(altParams, currentDish.title);
        if (generatedFallbacks.length > 0) {
          setAlternates(generatedFallbacks);
          setAlternatesShown(true);
          candidateB = generatedFallbacks[0];
        }
      }
    }

    if (!candidateB) {
      toast.info(getTranslations().wizard.generateAlternateFirstToast);
      return;
    }

    const { createPartnerVoteSession, subscribeToPartnerVote } =
      await import("@/services/householdSyncService");
    const { session, shareUrl, notifiedHousehold } = await createPartnerVoteSession({
      dishA: currentDish,
      dishB: candidateB,
    });
    setPartnerVoteModalState({ session, mode: "share", shareUrl, notifiedHousehold });
    if (notifiedHousehold) {
      toast.success(getTranslations().wizard.partnerVoteSentHouseholdToast);
    }

    activeVoteUnsubRef.current?.();
    activeVoteUnsubRef.current = subscribeToPartnerVote(session.voteId, (resolved) => {
      setResolvedPartnerVote(resolved);
      setPartnerVoteModalState((prev) =>
        prev && prev.session.voteId === resolved.voteId ? { ...prev, session: resolved } : prev,
      );
      const picked =
        resolved.selectedOptionId === resolved.optionA.id ? resolved.optionA : resolved.optionB;
      const w = getTranslations().wizard;
      const msg = resolved.voterPledgedDishes
        ? w.partnerVotePickedWithDishesToast.replace("{title}", picked.title)
        : w.partnerVotePickedToast.replace("{title}", picked.title);
      toast.success(msg);
      void triggerPartnerVoteOsNotification({
        title: w.partnerVotePickedTitle,
        body: resolved.voterPledgedDishes
          ? w.partnerVotePickedDishesBody.replace("{title}", picked.title)
          : picked.title,
      });
    });
  };

  const handleLoadWinningVoteOption = async (optionId: string) => {
    const idx = rawAllDishes.findIndex(
      (d, i) => (d.id || (i === 0 ? "option_a" : "option_b")) === optionId,
    );
    if (idx >= 0) {
      setActiveDishIndex(idx);
      setPartnerVoteModalState(null);
      setScreenTransitionDirection("forward");
      setScreen("tiers");
      return;
    }
    const targetSession = partnerVoteModalState?.session || resolvedPartnerVote;
    const pickedOpt =
      targetSession?.optionA.id === optionId ? targetSession.optionA : targetSession?.optionB;
    if (pickedOpt) {
      const titleIdx = rawAllDishes.findIndex((d) => d.title === pickedOpt.title);
      if (titleIdx >= 0) {
        setActiveDishIndex(titleIdx);
        setPartnerVoteModalState(null);
        setScreenTransitionDirection("forward");
        setScreen("tiers");
        return;
      }

      const { resurrectSavedRecipeToDish } = await import("@/services/recipeService");
      const synthesizedDish = resurrectSavedRecipeToDish(
        {
          id: pickedOpt.id,
          dishTitle: pickedOpt.title,
          selectedTier: energyLevel || "basic",
          tierData: {
            id: energyLevel || "basic",
            title: pickedOpt.title,
            badge: (energyLevel || "basic").toUpperCase(),
            description: pickedOpt.subtitle || `Partner Vote Winner: ${pickedOpt.title}`,
            timeMinutes: pickedOpt.timeMinutes || 20,
            timeEstimate: `${pickedOpt.timeMinutes || 20}m`,
            equipment: equipment.length > 0 ? equipment : ["Stovetop"],
            keyTechnique: "Skillet Sear",
            ingredients: pantryItems.slice(0, 6).map((p) => ({
              name: p.name,
              amount: p.amount || "1 portion",
              status: "HAVE" as const,
              substitutes: [],
            })),
            steps: [],
          },
          vibeTags: ["Partner Pick"],
          cuisineTag: pickedOpt.cuisineTag,
          servings,
          dateCooked: new Date().toISOString(),
          isFavorite: false,
          userCategories: [],
        },
        servings,
        equipment,
      );
      setDish(synthesizedDish);
      setAlternates([]);
      setActiveDishIndex(0);
      setPartnerVoteModalState(null);
      setScreenTransitionDirection("forward");
      setScreen("tiers");
      return;
    }
    setPartnerVoteModalState(null);
    toast.info(getTranslations().wizard.partnerVoteRecordedToast);
  };

  return {
    loading,
    setLoading,
    loaderExiting,
    alternates,
    setAlternates,
    alternatesLoading,
    alternatesShown,
    setAlternatesShown,
    activeDishIndex,
    setActiveDishIndex,
    hydrating,
    hydratingTier,
    rawAllDishes,
    allDishes,
    currentDish,
    effectiveTierId,
    activeTier,
    handleGenerateDish,
    handleSelectTier,
    handleHydrateDish,
    handleFetchAlternates,
    handleOpenPartnerVote,
    handleLoadWinningVoteOption,
  };
}
