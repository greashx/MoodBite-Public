import type React from "react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { fridgePlanStorage } from "@/services/fridgePlanStorage";
import { LocalRepository } from "@/services/localRepository";
import { getTranslations } from "@/lib/i18n";
import type {
  DishConcept,
  PantryItem,
  StrictnessLevel,
  TierId,
  UserPreferences,
} from "@/lib/moodbite/types";
import type { PlannedNight, ThreeNightPlan } from "@/lib/moodbite/fridgePlanTypes";

export interface UseThreeNightPlanFlowOptions {
  pantryItems: PantryItem[];
  vibe: string;
  servings: number;
  equipment: string[];
  energyLevel: TierId;
  strictnessLevel: StrictnessLevel;
  prefs: UserPreferences | null;
  setDish: React.Dispatch<React.SetStateAction<DishConcept | null>>;
  setSelectedTier: React.Dispatch<React.SetStateAction<TierId>>;
  setActiveDishIndex: React.Dispatch<React.SetStateAction<number>>;
  setScreenTransitionDirection: React.Dispatch<React.SetStateAction<"forward" | "backward">>;
  setScreen: React.Dispatch<React.SetStateAction<"input" | "tiers" | "cooking" | "done">>;
}

/**
 * Manages the 3-Night Fridge Depletion Arc lifecycle: planning, night JIT hydration,
 * cooking completion progression, and mid-arc night replanning.
 */
export function useThreeNightPlanFlow({
  pantryItems,
  vibe,
  servings,
  equipment,
  energyLevel,
  strictnessLevel,
  prefs,
  setDish,
  setSelectedTier,
  setActiveDishIndex,
  setScreenTransitionDirection,
  setScreen,
}: UseThreeNightPlanFlowOptions) {
  const [activeFridgePlan, setActiveFridgePlan] = useState<ThreeNightPlan | null>(null);
  const [fridgePlanModalOpen, setFridgePlanModalOpen] = useState(false);
  const [fridgePlanLoading, setFridgePlanLoading] = useState(false);
  const [fridgePlanLoaderExiting, setFridgePlanLoaderExiting] = useState(false);
  const [confirmPlanOverrideOpen, setConfirmPlanOverrideOpen] = useState(false);
  const [modalPlanToView, setModalPlanToView] = useState<ThreeNightPlan | null>(null);
  const [planHistory, setPlanHistory] = useState<ThreeNightPlan[]>([]);

  useEffect(() => {
    const plan = fridgePlanStorage.getActivePlan();
    if (
      plan &&
      (plan.status === "completed" ||
        (Array.isArray(plan.nights) &&
          plan.nights.length > 0 &&
          plan.nights.every((n) => n.isCompleted)))
    ) {
      fridgePlanStorage.archiveActivePlan();
      void LocalRepository.clearActivePlan();
      setActiveFridgePlan(null);
    } else {
      setActiveFridgePlan(plan);
    }
    setPlanHistory(fridgePlanStorage.getPlanHistory());
  }, []);
  const [activeCookingPlanNight, setActiveCookingPlanNight] = useState<PlannedNight | null>(null);
  const [preparingPlanNight, setPreparingPlanNight] = useState<PlannedNight | null>(null);
  const modalOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (modalOpenTimerRef.current) {
        clearTimeout(modalOpenTimerRef.current);
      }
    };
  }, []);

  const handlePlanThreeNights = async (force: boolean | React.SyntheticEvent = false) => {
    const t = getTranslations();
    if (pantryItems.length < 2) {
      toast.info(t.wizard.needTwoIngredientsToast);
      return;
    }

    const isExplicitForce = typeof force === "boolean" && force === true;

    const hasUnfinishedPlan =
      activeFridgePlan &&
      (activeFridgePlan.status === "in_progress" ||
        activeFridgePlan.nights.some((n) => !n.isCompleted)) &&
      !activeFridgePlan.nights.every((n) => n.isCompleted);

    if (!isExplicitForce && hasUnfinishedPlan) {
      setConfirmPlanOverrideOpen(true);
      return;
    }

    setConfirmPlanOverrideOpen(false);
    setFridgePlanLoading(true);
    try {
      if (activeFridgePlan) {
        fridgePlanStorage.archiveActivePlan();
        await LocalRepository.clearActivePlan();
      }

      const { fridgePlanService } = await import("@/services/fridgePlanService");
      const plan = await fridgePlanService.generateThreeNightPlan(
        pantryItems,
        vibe || "Zero-Waste & Balanced",
        servings,
        equipment,
        energyLevel,
      );
      await LocalRepository.saveActivePlan(plan);
      setActiveFridgePlan(plan);
      setModalPlanToView(null);
      setPlanHistory(fridgePlanStorage.getPlanHistory());
      if (plan.source === "offline_template") {
        toast.info(t.wizard.offlinePlanTemplateToast, {
          style: {
            background: "rgba(0, 0, 0, 0.8)",
            color: "white",
            border: "none",
          },
        });
      } else {
        toast.success(t.wizard.planCreatedToast);
      }
      setFridgePlanLoaderExiting(true);
      if (modalOpenTimerRef.current) clearTimeout(modalOpenTimerRef.current);
      modalOpenTimerRef.current = setTimeout(() => {
        setFridgePlanLoading(false);
        setFridgePlanLoaderExiting(false);
        setFridgePlanModalOpen(true);
      }, 300);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Could not generate 3-night plan";
      console.error("[MoodBite Investigation] Plan generation failed:", e);
      toast.error(`❌ ${t.wizard.planCreationErrorPrefix.replace("{message}", msg)}`, {
        duration: 10000,
      });
      setFridgePlanLoading(false);
      setFridgePlanLoaderExiting(false);
    }
  };

  const handleCookPlanNight = async (night: PlannedNight) => {
    const t = getTranslations();
    setPreparingPlanNight(night);
    setActiveCookingPlanNight(night);
    setFridgePlanModalOpen(false);

    try {
      const { fridgePlanService, alignTierIngredientsWithPortions } =
        await import("@/services/fridgePlanService");
      let targetDish = night.dish;
      const activeTierKey = activeFridgePlan?.energyLevel || "basic";
      if (
        activeFridgePlan &&
        (!night.dish.isHydrated || (night.dish.tiers?.[activeTierKey]?.steps?.length || 0) <= 4)
      ) {
        const hydratedDish = await fridgePlanService.hydrateNightDish(
          activeFridgePlan.id,
          night.nightNumber,
        );
        if (hydratedDish) {
          targetDish = hydratedDish;
        }
      }
      const alignedDish = alignTierIngredientsWithPortions(targetDish, night.portionDetails);
      if (!alignedDish.id && targetDish.id) {
        alignedDish.id = targetDish.id;
      }
      const { auditAndReconcileDish } = await import("@/lib/moodbite/pantryPreflightEngine");
      const { dish: reconciledDish } = auditAndReconcileDish(
        alignedDish,
        pantryItems,
        strictnessLevel,
        equipment,
        prefs?.excludedAllergens || [],
        undefined,
        prefs?.customDietaryBlocks || [],
      );
      setDish(reconciledDish);

      const freshPlan = LocalRepository.getActivePlanSync() || activeFridgePlan;
      if (freshPlan) {
        setActiveFridgePlan(freshPlan);
      }

      setSelectedTier(activeFridgePlan?.energyLevel || energyLevel || "basic");
      setActiveDishIndex(0);
      setScreenTransitionDirection("forward");
      setScreen("tiers");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to hydrate dish";
      console.error("[MoodBite Investigation] Hydration failed:", err);
      toast.error(`❌ ${t.wizard.planHydrationErrorPrefix.replace("{message}", msg)}`, {
        duration: 10000,
      });
      setActiveCookingPlanNight(null);
    } finally {
      setPreparingPlanNight(null);
    }
  };

  const handleCookCompleted = (cookedDish: DishConcept, explicitNightNumber?: 1 | 2 | 3) => {
    const t = getTranslations();
    const currentPlan = LocalRepository.getActivePlanSync() || activeFridgePlan;
    if (
      currentPlan &&
      (currentPlan.status === "in_progress" || currentPlan.nights.some((n) => !n.isCompleted))
    ) {
      let targetNight: PlannedNight | undefined;

      // 1. Explicit night number
      if (explicitNightNumber) {
        targetNight = currentPlan.nights.find((n) => n.nightNumber === explicitNightNumber);
      }

      // 2. Dish title / ID matching (stripping tier suffixes)
      if (!targetNight && cookedDish) {
        const cookedTitle = String(cookedDish.title || "")
          .toLowerCase()
          .trim();
        const baseCooked = cookedTitle
          .replace(/\s*\((?:quick|elevated|basic|remix|.*?)\)/gi, "")
          .trim();
        targetNight = currentPlan.nights.find((n) => {
          if (n.isCompleted) return false;
          const nightTitle = String(n.dish?.title || "")
            .toLowerCase()
            .trim();
          const baseNight = nightTitle
            .replace(/\s*\((?:quick|elevated|basic|remix|.*?)\)/gi, "")
            .trim();
          return (
            (n.dish?.id && cookedDish?.id && n.dish.id === cookedDish.id) ||
            nightTitle === cookedTitle ||
            (baseCooked.length > 0 && (nightTitle === baseCooked || baseNight === baseCooked))
          );
        });
      }

      // Only advance a plan night if this cooking session was explicitly for a plan night or matched the plan dish
      if (targetNight && !targetNight.isCompleted) {
        const updated = fridgePlanStorage.markNightCompleted(targetNight.nightNumber);
        if (updated) {
          void LocalRepository.saveActivePlan(updated);
          setActiveFridgePlan(updated);
          setPlanHistory(fridgePlanStorage.getPlanHistory());
          if (updated.status === "completed") {
            toast.success(t.wizard.planCompleteZeroWasteToast);
          } else {
            toast.success(
              t.wizard.nightCompleteNextUpToast
                .replace("{current}", String(targetNight.nightNumber))
                .replace("{next}", String(targetNight.nightNumber + 1)),
            );
          }
        }
      }
    }
  };

  const handleReplanNight = async (nightNumber: 1 | 2 | 3) => {
    const t = getTranslations();
    try {
      const { fridgePlanService } = await import("@/services/fridgePlanService");
      const storedPantry = LocalRepository.getActivePantrySync();
      const currentPantry = storedPantry.length > 0 ? storedPantry : pantryItems;
      const updatedPlan = await fridgePlanService.replanNight(
        nightNumber,
        currentPantry,
        activeFridgePlan?.vibe,
        servings,
        equipment,
      );
      if (updatedPlan) {
        setActiveFridgePlan(updatedPlan);
        if (modalPlanToView && modalPlanToView.id === updatedPlan.id) {
          setModalPlanToView(updatedPlan);
        }
        setPlanHistory(fridgePlanStorage.getPlanHistory());
        toast.success(t.wizard.nightReplannedToast.replace("{night}", String(nightNumber)));
      } else {
        toast.error(t.wizard.nightReplanFailedToast.replace("{night}", String(nightNumber)));
      }
    } catch (err) {
      console.error("Failed to replan night:", err);
      toast.error(t.wizard.planReplanErrorToast);
    }
  };

  return {
    activeFridgePlan,
    setActiveFridgePlan,
    fridgePlanModalOpen,
    setFridgePlanModalOpen,
    fridgePlanLoading,
    fridgePlanLoaderExiting,
    confirmPlanOverrideOpen,
    setConfirmPlanOverrideOpen,
    modalPlanToView,
    setModalPlanToView,
    planHistory,
    setPlanHistory,
    activeCookingPlanNight,
    setActiveCookingPlanNight,
    preparingPlanNight,
    handlePlanThreeNights,
    handleCookPlanNight,
    handleCookCompleted,
    handleReplanNight,
  };
}
