import type React from "react";
import { lazy, Suspense } from "react";
import { toast } from "sonner";
import { useTranslation } from "@/lib/i18n";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { LocalRepository } from "@/services/localRepository";
import { fridgePlanStorage } from "@/services/fridgePlanStorage";
import { getCookingHistory, getPreferences } from "@/services/storageService";
import { createInitialCookSession } from "@/lib/moodbite/cookSessionEngine";
import { recordCookStreakOutcome, type RescueStreakState } from "@/lib/moodbite/retentionEngine";
import { triggerSuccessHaptic } from "@/lib/native/haptics";
import type { RescueScenarioId } from "@/lib/moodbite/dinnerRescueEngine";
import type { PartnerVoteModalState } from "@/hooks/useHouseholdSyncListener";
import type { PartnerVoteSession } from "@/services/householdSyncService";
import type { IntakeItemReview } from "@/services/pantryIntakeService";
import type { PlannedNight, ThreeNightPlan } from "@/lib/moodbite/fridgePlanTypes";
import type {
  DishConcept,
  ExecutionMetrics,
  PantryItem,
  SavedRecipeRecord,
  StrictnessLevel,
  TierId,
  UserPreferences,
} from "@/lib/moodbite/types";

const PostCookModal = lazy(() =>
  import("@/components/moodbite/PostCookModal").then((m) => ({ default: m.PostCookModal })),
);
const RecipeInspectionModal = lazy(() =>
  import("@/components/moodbite/RecipeInspectionModal").then((m) => ({
    default: m.RecipeInspectionModal,
  })),
);
const PantryPreflightModal = lazy(() =>
  import("@/components/moodbite/PantryPreflightModal").then((m) => ({
    default: m.PantryPreflightModal,
  })),
);
const HistoryView = lazy(() =>
  import("@/components/moodbite/HistoryView").then((m) => ({ default: m.HistoryView })),
);
const SettingsView = lazy(() =>
  import("@/components/SettingsView").then((m) => ({ default: m.SettingsView })),
);
const StarterKitModal = lazy(() =>
  import("@/components/moodbite/StarterKitModal").then((m) => ({ default: m.StarterKitModal })),
);
const ThreeNightPlanModal = lazy(() =>
  import("@/components/moodbite/ThreeNightPlanModal").then((m) => ({
    default: m.ThreeNightPlanModal,
  })),
);
const PantryVoiceModal = lazy(() =>
  import("@/components/moodbite/PantryVoiceModal").then((m) => ({ default: m.PantryVoiceModal })),
);
const PantryIngredientReviewModal = lazy(() =>
  import("@/components/moodbite/PantryIngredientReviewModal").then((m) => ({
    default: m.PantryIngredientReviewModal,
  })),
);
const DinnerRescueModal = lazy(() =>
  import("@/components/moodbite/DinnerRescueModal").then((m) => ({
    default: m.DinnerRescueModal,
  })),
);
const PartnerVoteBallotModal = lazy(() =>
  import("@/components/moodbite/PartnerVoteBallotModal").then((m) => ({
    default: m.PartnerVoteBallotModal,
  })),
);

export interface RouteModalsNavigationSlice {
  screen: "input" | "tiers" | "cooking" | "done";
  setScreen: React.Dispatch<React.SetStateAction<"input" | "tiers" | "cooking" | "done">>;
  setScreenTransitionDirection: React.Dispatch<React.SetStateAction<"forward" | "backward">>;
  setWizardDirection: React.Dispatch<React.SetStateAction<"next" | "prev">>;
  setWizardStep: React.Dispatch<React.SetStateAction<1 | 2>>;
}

export interface RouteModalsDishSlice {
  currentDish: DishConcept | null;
  setDish: React.Dispatch<React.SetStateAction<DishConcept | null>>;
  setAlternates: React.Dispatch<React.SetStateAction<DishConcept[]>>;
  activeDishIndex: number;
  effectiveTierId: TierId;
  setSelectedTier: React.Dispatch<React.SetStateAction<TierId>>;
  lastExecutionMetrics: ExecutionMetrics | undefined;
}

export interface RouteModalsKitchenSlice {
  pantryItems: PantryItem[];
  setPantryItems: React.Dispatch<React.SetStateAction<PantryItem[]>>;
  strictnessLevel: StrictnessLevel;
  equipment: string[];
  prefs: UserPreferences | null;
  setPrefs: React.Dispatch<React.SetStateAction<UserPreferences | null>>;
  setStreak: React.Dispatch<React.SetStateAction<RescueStreakState>>;
  history: SavedRecipeRecord[];
  setHistory: React.Dispatch<React.SetStateAction<SavedRecipeRecord[]>>;
  setVibe: React.Dispatch<React.SetStateAction<string>>;
}

export interface RouteModalsPlanSlice {
  activeFridgePlan: ThreeNightPlan | null;
  setActiveFridgePlan: React.Dispatch<React.SetStateAction<ThreeNightPlan | null>>;
  modalPlanToView: ThreeNightPlan | null;
  setModalPlanToView: React.Dispatch<React.SetStateAction<ThreeNightPlan | null>>;
  planHistory: ThreeNightPlan[];
  setPlanHistory: React.Dispatch<React.SetStateAction<ThreeNightPlan[]>>;
  activeCookingPlanNight: PlannedNight | null;
  setActiveCookingPlanNight: React.Dispatch<React.SetStateAction<PlannedNight | null>>;
  fridgePlanModalOpen: boolean;
  setFridgePlanModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  confirmPlanOverrideOpen: boolean;
  setConfirmPlanOverrideOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

export interface RouteModalsOverlaysSlice {
  viewingRecipe: SavedRecipeRecord | null;
  setViewingRecipe: React.Dispatch<React.SetStateAction<SavedRecipeRecord | null>>;
  preflightOpen: boolean;
  setPreflightOpen: React.Dispatch<React.SetStateAction<boolean>>;
  drawerOpen: boolean;
  setDrawerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  settingsOpen: boolean;
  setSettingsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  starterKitModalOpen: boolean;
  setStarterKitModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  pantryVoiceOpen: boolean;
  setPantryVoiceOpen: React.Dispatch<React.SetStateAction<boolean>>;
  pantryReviewOpen: boolean;
  setPantryReviewOpen: React.Dispatch<React.SetStateAction<boolean>>;
  reviewItems: IntakeItemReview[];
  dinnerRescueModalOpen: boolean;
  setDinnerRescueModalOpen: React.Dispatch<React.SetStateAction<boolean>>;
  activeRescueScenario: RescueScenarioId;
  partnerVoteModalState: PartnerVoteModalState | null;
  setPartnerVoteModalState: React.Dispatch<React.SetStateAction<PartnerVoteModalState | null>>;
  setIncomingPartnerVote: React.Dispatch<React.SetStateAction<PartnerVoteSession | null>>;
  setResolvedPartnerVote: React.Dispatch<React.SetStateAction<PartnerVoteSession | null>>;
}

export interface RouteModalsActionsSlice {
  onCookAgain: (recipe: SavedRecipeRecord) => void;
  onCookAgainWithPreflight: (recipe: SavedRecipeRecord) => void;
  onLoadIngredients: (recipe: SavedRecipeRecord) => void;
  onToggleFavorite: (id: string, isFav: boolean) => void;
  onDeleteRecipe: (id: string) => void;
  onGenerateDish: () => void;
  onCookCompleted: (dish: DishConcept, explicitNightNumber?: 1 | 2 | 3) => void;
  onPlanThreeNights: (force: boolean) => Promise<void>;
  onCookPlanNight: (night: PlannedNight) => Promise<void>;
  onReplanNight: (nightNumber: 1 | 2 | 3) => Promise<void>;
  onVoiceParsed: (items: IntakeItemReview[]) => void;
  onReviewConfirmed: (confirmedItems: PantryItem[]) => void;
  onStartRescueCooking: (rescueDish: DishConcept, tierId?: TierId) => void;
  onLoadWinningVoteOption: (optionId: string) => void;
}

export interface RouteModalsHostProps {
  navigation: RouteModalsNavigationSlice;
  dishState: RouteModalsDishSlice;
  kitchen: RouteModalsKitchenSlice;
  plan: RouteModalsPlanSlice;
  modals: RouteModalsOverlaysSlice;
  actions: RouteModalsActionsSlice;
}

/**
 * Lazy-loaded overlay, modal, and post-cook host mounted by the root MoodBite route.
 */
export function RouteModalsHost({
  navigation,
  dishState,
  kitchen,
  plan,
  modals,
  actions,
}: RouteModalsHostProps) {
  const { screen, setScreen, setScreenTransitionDirection, setWizardDirection, setWizardStep } =
    navigation;
  const {
    currentDish,
    setDish,
    setAlternates,
    activeDishIndex,
    effectiveTierId,
    setSelectedTier,
    lastExecutionMetrics,
  } = dishState;
  const {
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
  } = kitchen;
  const {
    activeFridgePlan,
    setActiveFridgePlan,
    modalPlanToView,
    setModalPlanToView,
    planHistory,
    setPlanHistory,
    activeCookingPlanNight,
    setActiveCookingPlanNight,
    fridgePlanModalOpen,
    setFridgePlanModalOpen,
    confirmPlanOverrideOpen,
    setConfirmPlanOverrideOpen,
  } = plan;
  const {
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
  } = modals;
  const {
    onCookAgain,
    onCookAgainWithPreflight,
    onLoadIngredients,
    onToggleFavorite,
    onDeleteRecipe,
    onGenerateDish,
    onCookCompleted,
    onPlanThreeNights,
    onCookPlanNight,
    onReplanNight,
    onVoiceParsed,
    onReviewConfirmed,
    onStartRescueCooking,
    onLoadWinningVoteOption,
  } = actions;
  const { t } = useTranslation();

  return (
    <>
      <Suspense fallback={null}>
        {screen === "done" && currentDish && (
          <PostCookModal
            isOpen={true}
            dish={currentDish}
            tier={effectiveTierId}
            executionMetrics={lastExecutionMetrics}
            onClose={() => {
              setPantryItems(LocalRepository.getActivePantrySync());
              setActiveFridgePlan(LocalRepository.getActivePlanSync());
              setPlanHistory(fridgePlanStorage.getPlanHistory());
              setHistory(getCookingHistory());
              setActiveCookingPlanNight(null);
              setScreenTransitionDirection("backward");
              setScreen("input");
              setWizardDirection("prev");
              setWizardStep(1);
              setDish(null);
            }}
            onFinish={() => {
              onCookCompleted(currentDish, activeCookingPlanNight?.nightNumber);
              const updatedPantry = LocalRepository.getActivePantrySync();
              const updatedPlan = LocalRepository.getActivePlanSync();
              setPantryItems(updatedPantry);
              setActiveFridgePlan(updatedPlan);
              setPlanHistory(fridgePlanStorage.getPlanHistory());
              setHistory(getCookingHistory());
              setActiveCookingPlanNight(null);

              const outcome = recordCookStreakOutcome({
                cleanCook: (lastExecutionMetrics?.sosTriggers?.length ?? 0) === 0,
                rescueScore: lastExecutionMetrics?.rescueScore,
                sosTriggers: lastExecutionMetrics?.sosTriggers,
              });
              setStreak(outcome.state);
              if (outcome.shielded) {
                toast.info(t.streak.streakShieldActivated);
              } else if (outcome.streakIncreased) {
                toast.success(
                  t.streak.streakCleanCooks.replace("{count}", String(outcome.state.currentStreak)),
                );
              }

              if (updatedPlan?.status === "completed") {
                toast.success(t.streak.fridgeArcComplete);
              } else if (updatedPlan && updatedPlan.activeNightIndex > 0) {
                toast.success(
                  t.streak.nightComplete
                    .replace("{current}", String(updatedPlan.activeNightIndex))
                    .replace("{next}", String(updatedPlan.activeNightIndex + 1)),
                );
              }
              setScreenTransitionDirection("backward");
              setScreen("input");
              setWizardDirection("prev");
              setWizardStep(1);
              setDish(null);
            }}
          />
        )}

        {viewingRecipe && (
          <RecipeInspectionModal
            recipe={viewingRecipe}
            onClose={() => setViewingRecipe(null)}
            onCookAgain={onCookAgain}
            onCookAgainWithPreflight={onCookAgainWithPreflight}
            onLoadIngredients={onLoadIngredients}
            onToggleFavorite={onToggleFavorite}
          />
        )}

        {preflightOpen && currentDish && (
          <PantryPreflightModal
            isOpen={preflightOpen}
            dish={currentDish}
            pantry={pantryItems}
            tierId={effectiveTierId}
            strictness={strictnessLevel}
            userAllergens={Array.from(
              new Set([...(prefs?.excludedAllergens || []), ...(prefs?.customDietaryBlocks || [])]),
            )}
            onClose={() => setPreflightOpen(false)}
            onConfirmStartCooking={(updatedDish) => {
              void triggerSuccessHaptic();
              setPreflightOpen(false);
              const targetDish = updatedDish || currentDish;
              if (activeDishIndex === 0) {
                setDish(targetDish);
              } else {
                setAlternates((prev) => {
                  const next = [...prev];
                  next[activeDishIndex - 1] = targetDish;
                  return next;
                });
              }
              setSelectedTier(effectiveTierId);
              if (targetDish) {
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
                  activeTier: effectiveTierId,
                  dishSnapshot: targetDish,
                  activePlan: activeCookingPlanNight ? latestPlan : null,
                  activeNightIndex: targetNightIdx,
                  activeNightNumber: targetNightNum,
                });
                void LocalRepository.saveCookSession(initialSession);
                void LocalRepository.savePantrySnapshot(pantryItems).then((snapshotId) => {
                  void LocalRepository.attachPantrySnapshotToSession(initialSession.id, snapshotId);
                });
              }
              setScreenTransitionDirection("forward");
              setScreen("cooking");
            }}
            onRegenerateDish={() => {
              setPreflightOpen(false);
              onGenerateDish();
            }}
            onDishUpdated={(updatedDish) => {
              if (activeDishIndex === 0) {
                setDish(updatedDish);
              } else {
                setAlternates((prev) => {
                  const next = [...prev];
                  next[activeDishIndex - 1] = updatedDish;
                  return next;
                });
              }
            }}
          />
        )}

        {drawerOpen && (
          <HistoryView
            history={history}
            planHistory={planHistory}
            activePlanId={activeFridgePlan?.id}
            suppressEscape={Boolean(viewingRecipe)}
            onClose={() => setDrawerOpen(false)}
            onViewRecipe={(recipe) => {
              setViewingRecipe(recipe);
            }}
            onDeleteRecipe={onDeleteRecipe}
            onToggleFavorite={onToggleFavorite}
            onShareRecipe={(recipe) => {
              const summary = `🍳 Cooked with MoodBite: ${recipe.dishTitle} (${recipe.selectedTier.toUpperCase()} Mode)\n⏱️ Time: ${recipe.tierData.timeEstimate || "20 mins"}`;
              if (typeof navigator !== "undefined" && navigator.clipboard) {
                navigator.clipboard.writeText(summary);
                toast.success("Cook summary copied to clipboard!");
              }
            }}
            onViewPlan={(selectedPlan) => {
              setModalPlanToView(selectedPlan);
              setDrawerOpen(false);
              setFridgePlanModalOpen(true);
            }}
            onResumePlan={(restoredPlan) => {
              void LocalRepository.saveActivePlan(restoredPlan);
              setActiveFridgePlan(restoredPlan);
              setModalPlanToView(null);
              setPlanHistory(fridgePlanStorage.getPlanHistory());
              toast.success(`Resumed "${restoredPlan.vibe || "3-Night"}" plan! 🌿`);
            }}
            onDeletePlan={(deletedId) => {
              if (activeFridgePlan?.id === deletedId) {
                void LocalRepository.clearActivePlan();
                setActiveFridgePlan(null);
              }
              setPlanHistory(fridgePlanStorage.getPlanHistory());
              toast.info("Plan removed from History.");
            }}
          />
        )}

        {settingsOpen && (
          <SettingsView
            onClose={() => {
              setSettingsOpen(false);
              setPrefs(getPreferences());
            }}
          />
        )}

        {starterKitModalOpen && (
          <StarterKitModal
            isOpen={starterKitModalOpen}
            onClose={() => {
              setStarterKitModalOpen(false);
              if (typeof window !== "undefined") {
                localStorage.setItem("moodbite_starter_kits_seen", "true");
              }
            }}
            onSelectKit={(kit) => {
              setPantryItems(kit.items);
              if (kit.vibe) {
                setVibe(kit.vibe);
              }
              setStarterKitModalOpen(false);
              if (typeof window !== "undefined") {
                localStorage.setItem("moodbite_starter_kits_seen", "true");
              }
              toast.success(t.wizard.loadedStarterKitToast.replace("{title}", kit.title));
            }}
          />
        )}

        {fridgePlanModalOpen && (
          <ThreeNightPlanModal
            isOpen={fridgePlanModalOpen}
            plan={modalPlanToView || activeFridgePlan}
            currentPantry={pantryItems}
            activePlanId={activeFridgePlan?.id}
            onClose={() => {
              setFridgePlanModalOpen(false);
              setModalPlanToView(null);
            }}
            onCookNight={onCookPlanNight}
            onReplanNight={onReplanNight}
            onResumePlan={(restoredPlan) => {
              void LocalRepository.saveActivePlan(restoredPlan);
              setActiveFridgePlan(restoredPlan);
              setModalPlanToView(null);
              setPlanHistory(fridgePlanStorage.getPlanHistory());
            }}
          />
        )}

        <AlertDialog open={confirmPlanOverrideOpen} onOpenChange={setConfirmPlanOverrideOpen}>
          <AlertDialogContent className="max-w-md rounded-3xl p-6">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-base sm:text-lg font-bold">
                {t.wizard.replaceActivePlanTitle}
              </AlertDialogTitle>
              <AlertDialogDescription className="text-xs sm:text-sm text-muted-foreground space-y-2">
                {activeFridgePlan && (
                  <span>
                    {t.wizard.replaceActivePlanCurrentStatus
                      .replace(
                        "{completed}",
                        String(activeFridgePlan.nights.filter((n) => n.isCompleted).length),
                      )
                      .replace("{percent}", String(activeFridgePlan.depletionPercent))}
                  </span>
                )}
                <span className="block mt-1">{t.wizard.replaceActivePlanBody}</span>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="mt-4 gap-2 sm:gap-2">
              <AlertDialogCancel
                onClick={() => setConfirmPlanOverrideOpen(false)}
                className="rounded-xl text-xs font-semibold cursor-pointer"
              >
                {t.wizard.keepCurrentPlanBtn}
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={() => void onPlanThreeNights(true)}
                className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                {t.wizard.archiveAndStartNewBtn}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {pantryVoiceOpen && (
          <PantryVoiceModal
            isOpen={pantryVoiceOpen}
            onClose={() => setPantryVoiceOpen(false)}
            onTranscriptParsed={onVoiceParsed}
          />
        )}

        {pantryReviewOpen && (
          <PantryIngredientReviewModal
            isOpen={pantryReviewOpen}
            initialItems={reviewItems}
            onClose={() => setPantryReviewOpen(false)}
            onConfirmAdd={onReviewConfirmed}
          />
        )}

        {dinnerRescueModalOpen && (
          <DinnerRescueModal
            open={dinnerRescueModalOpen}
            onOpenChange={setDinnerRescueModalOpen}
            initialScenario={activeRescueScenario}
            onSelectRescueDish={(rescueDish, tierId) => onStartRescueCooking(rescueDish, tierId)}
            onStartCooking={(rescueDish, tierId) => onStartRescueCooking(rescueDish, tierId)}
            pantryItems={pantryItems}
            equipment={equipment}
          />
        )}

        {partnerVoteModalState && (
          <PartnerVoteBallotModal
            session={partnerVoteModalState.session}
            mode={partnerVoteModalState.mode}
            shareUrl={partnerVoteModalState.shareUrl}
            notifiedHousehold={partnerVoteModalState.notifiedHousehold}
            onClose={() => setPartnerVoteModalState(null)}
            onVoteCast={(updated) => {
              setIncomingPartnerVote(null);
              setResolvedPartnerVote(updated);
              setPartnerVoteModalState((prev) => (prev ? { ...prev, session: updated } : null));
            }}
            onCookWinningOption={onLoadWinningVoteOption}
          />
        )}
      </Suspense>
    </>
  );
}
