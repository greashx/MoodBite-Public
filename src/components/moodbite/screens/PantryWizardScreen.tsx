import type React from "react";
import {
  ArrowRight,
  BookOpen,
  Calendar,
  ChefHat,
  ChevronLeft,
  Flame,
  Loader2,
  Minus,
  Plus,
  Settings,
  Sparkles,
  Utensils,
  X,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { useTranslation } from "@/lib/i18n";
import { STRICTNESS_OPTIONS } from "@/components/moodbite/strictnessOptions";
import { QuickPantryInput } from "@/components/moodbite/QuickPantryInput";
import { StreakBadge } from "@/components/moodbite/StreakBadge";
import { CookAgainShelf } from "@/components/moodbite/CookAgainShelf";
import { AlertHub, type AlertHubCookData } from "@/components/moodbite/AlertHub";
import { VibeSelector } from "@/components/moodbite/VibeSelector";
import { LocalRepository } from "@/services/localRepository";
import { fridgePlanStorage } from "@/services/fridgePlanStorage";
import { triggerLightHaptic } from "@/lib/native/haptics";
import {
  dismissResurrectionForToday,
  type CookAgainCandidate,
  type RescueStreakState,
} from "@/lib/moodbite/retentionEngine";
import { dismissPeakRescueNudgeForToday } from "@/lib/moodbite/perishabilityEngine";
import type { PlannedNight, ThreeNightPlan } from "@/lib/moodbite/fridgePlanTypes";
import type {
  HouseholdActiveCookBanner,
  PartnerVoteSession,
} from "@/services/householdSyncService";
import type { PartnerVoteModalState } from "@/hooks/useHouseholdSyncListener";
import type {
  PantryItem,
  SavedRecipeRecord,
  StrictnessLevel,
  TierId,
  VibeAttributes,
} from "@/lib/moodbite/types";

export interface PantryWizardNavigationSlice {
  screenTransitionDirection: "forward" | "backward";
  wizardStep: 1 | 2;
  setWizardStep: React.Dispatch<React.SetStateAction<1 | 2>>;
  wizardDirection: "next" | "prev";
  setWizardDirection: React.Dispatch<React.SetStateAction<"next" | "prev">>;
  handleWizardTouchStart: (e: React.TouchEvent) => void;
  handleWizardTouchEnd: (e: React.TouchEvent) => void;
}

export interface PantryWizardInventorySlice {
  pantryItems: PantryItem[];
  setPantryItems: React.Dispatch<React.SetStateAction<PantryItem[]>>;
  ediblePantryItemsCount: number;
  hasEdiblePantry: boolean;
}

export interface PantryWizardPreferencesSlice {
  energyLevel: TierId;
  setEnergyLevel: React.Dispatch<React.SetStateAction<TierId>>;
  setSelectedTier: React.Dispatch<React.SetStateAction<TierId>>;
  vibe: string;
  setVibe: React.Dispatch<React.SetStateAction<string>>;
  vibeAttributes: VibeAttributes;
  setVibeAttributes: React.Dispatch<React.SetStateAction<VibeAttributes>>;
  cuisineFilter: string;
  setCuisineFilter: React.Dispatch<React.SetStateAction<string>>;
  equipment: string[];
  setEquipment: React.Dispatch<React.SetStateAction<string[]>>;
  servings: number;
  setServings: React.Dispatch<React.SetStateAction<number>>;
  strictnessLevel: StrictnessLevel;
  setStrictnessLevel: React.Dispatch<React.SetStateAction<StrictnessLevel>>;
  loading: boolean;
  fridgePlanLoading: boolean;
}

export interface PantryWizardAlertsSlice {
  activeCookData: AlertHubCookData | null;
  setActiveCookBannerDismissed: React.Dispatch<React.SetStateAction<boolean>>;
  handleResumeActiveCook: () => void;
  activeFridgePlan: ThreeNightPlan | null;
  setActiveFridgePlan: React.Dispatch<React.SetStateAction<ThreeNightPlan | null>>;
  setPlanHistory: React.Dispatch<React.SetStateAction<ThreeNightPlan[]>>;
  readyRolloverItem: PantryItem | null;
  peakRescueNudge: { itemName: string; hoursRemaining: number } | null;
  setPeakNudgeDismissed: React.Dispatch<React.SetStateAction<boolean>>;
  partnerActiveCook: HouseholdActiveCookBanner | null;
  incomingPartnerVote: PartnerVoteSession | null;
  setIncomingPartnerVote: React.Dispatch<React.SetStateAction<PartnerVoteSession | null>>;
  resolvedPartnerVote: PartnerVoteSession | null;
  setResolvedPartnerVote: React.Dispatch<React.SetStateAction<PartnerVoteSession | null>>;
  setPartnerVoteModalState: React.Dispatch<React.SetStateAction<PartnerVoteModalState | null>>;
}

export interface PantryWizardRetentionSlice {
  streak: RescueStreakState;
  historyCount: number;
  resurrectionCandidate: SavedRecipeRecord | null;
  resurrectionDismissed: boolean;
  setResurrectionDismissed: React.Dispatch<React.SetStateAction<boolean>>;
  cookAgainCandidates: CookAgainCandidate[];
}

export interface PantryWizardActionsSlice {
  onOpenRescueModal: () => void;
  onOpenDrawer: () => void;
  onOpenSettings: () => void;
  onOpenStarterKits: () => void;
  onOpenPantryVoice: () => void;
  onOpenFridgePlanModal: () => void;
  onPlanThreeNights: (force?: boolean) => Promise<void>;
  onCookPlanNight: (night: PlannedNight) => Promise<void>;
  onCookRolloverMorph: (item: PantryItem) => void;
  onCookAgainWithPreflight: (recipe: SavedRecipeRecord) => void;
  onViewRecipe: (recipe: SavedRecipeRecord) => void;
  onGenerateDish: () => Promise<void>;
}

export interface PantryWizardScreenProps {
  wizard: PantryWizardNavigationSlice;
  inventory: PantryWizardInventorySlice;
  preferences: PantryWizardPreferencesSlice;
  alerts: PantryWizardAlertsSlice;
  retention: PantryWizardRetentionSlice;
  actions: PantryWizardActionsSlice;
}

/**
 * Steps 1 & 2 of the MoodBite wizard: Kitchen Inventory (pantry intake,
 * active banners, cook-again shortcuts) and Mood & Energy (pace, craving, gear).
 */
export function PantryWizardScreen({
  wizard,
  inventory,
  preferences,
  alerts,
  retention,
  actions,
}: PantryWizardScreenProps) {
  const {
    screenTransitionDirection,
    wizardStep,
    setWizardStep,
    wizardDirection,
    setWizardDirection,
    handleWizardTouchStart,
    handleWizardTouchEnd,
  } = wizard;
  const { pantryItems, setPantryItems, ediblePantryItemsCount, hasEdiblePantry } = inventory;
  const {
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
    loading,
    fridgePlanLoading,
  } = preferences;
  const {
    activeCookData,
    setActiveCookBannerDismissed,
    handleResumeActiveCook,
    activeFridgePlan,
    setActiveFridgePlan,
    setPlanHistory,
    readyRolloverItem,
    peakRescueNudge,
    setPeakNudgeDismissed,
    partnerActiveCook,
    incomingPartnerVote,
    setIncomingPartnerVote,
    resolvedPartnerVote,
    setResolvedPartnerVote,
    setPartnerVoteModalState,
  } = alerts;
  const {
    streak,
    historyCount,
    resurrectionCandidate,
    resurrectionDismissed,
    setResurrectionDismissed,
    cookAgainCandidates,
  } = retention;
  const {
    onOpenRescueModal,
    onOpenDrawer,
    onOpenSettings,
    onOpenStarterKits,
    onOpenPantryVoice,
    onOpenFridgePlanModal,
    onPlanThreeNights,
    onCookPlanNight,
    onCookRolloverMorph,
    onCookAgainWithPreflight,
    onViewRecipe,
    onGenerateDish,
  } = actions;
  const { t, te } = useTranslation();
  const hasActiveAlertHub = Boolean(
    activeCookData ||
    activeFridgePlan ||
    (incomingPartnerVote && !incomingPartnerVote.selectedOptionId) ||
    resolvedPartnerVote ||
    partnerActiveCook ||
    readyRolloverItem ||
    peakRescueNudge,
  );

  return (
    <div
      key="screen-input"
      data-screen="input"
      className={`flex h-full flex-col relative overflow-hidden ${
        screenTransitionDirection === "forward" ? "screen-slide-forward" : "screen-slide-backward"
      }`}
    >
      {/* Top Chrome: Persistent Editorial Masthead Bar with Safe Area & Progress Hairline */}
      <header className="safe-top px-3.5 sm:px-4 pb-3 flex items-center justify-between gap-1.5 sm:gap-2 min-w-0 w-full border-b border-border/50 bg-background/90 backdrop-blur-xl z-30 shrink-0 relative">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 flex-1 overflow-hidden">
          <div
            className="flex items-center gap-1.5 sm:gap-2 text-left min-w-0 shrink-0"
            aria-label="MoodBite"
            title="MoodBite"
          >
            <div className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs shrink-0">
              <ChefHat size={18} />
            </div>
            <span className="inline font-display font-bold text-sm sm:text-lg tracking-tight text-foreground shrink-0">
              MoodBite
            </span>
          </div>
          <StreakBadge streak={streak} />
        </div>

        <div className="flex items-center gap-1.5 shrink-0 pr-0.5">
          {/* Contextual Quick Rescue Pill (<60s Dinner Emergency) */}
          <button
            type="button"
            onClick={() => {
              void triggerLightHaptic();
              onOpenRescueModal();
            }}
            className="flex items-center gap-1 px-2 sm:px-2.5 py-1 rounded-full bg-secondary hover:bg-secondary/80 border border-border/80 text-foreground text-xs font-semibold active:scale-95 transition-all shadow-2xs cursor-pointer shrink-0"
            title={t.header.rescueTooltip}
          >
            <Zap size={12} className="shrink-0 text-primary" />
            <span className="text-[10px] sm:text-[11px] whitespace-nowrap">{t.header.rescue}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              void triggerLightHaptic();
              onOpenDrawer();
            }}
            className="relative h-8 w-8 rounded-full bg-secondary/85 border border-border/60 text-muted-foreground transition-all hover:text-foreground hover:bg-secondary active:scale-90 flex items-center justify-center p-0 shrink-0 cursor-pointer"
            aria-label={t.header.openCookbook}
          >
            <BookOpen size={18} />
            {historyCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground ring-2 ring-background">
                {historyCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              void triggerLightHaptic();
              onOpenSettings();
            }}
            className="h-8 w-8 rounded-full bg-secondary/85 border border-border/60 text-muted-foreground transition-all hover:text-foreground hover:bg-secondary active:scale-90 flex items-center justify-center p-0 shrink-0 cursor-pointer"
            aria-label={t.header.settings}
          >
            <Settings size={18} />
          </button>
        </div>

        {/* Animated Editorial Step Progress Hairline */}
        <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-border/30 overflow-hidden pointer-events-none">
          <div
            className="h-full bg-primary/75 transition-all duration-300 ease-out"
            style={{ width: wizardStep === 1 ? "34%" : "68%" }}
          />
        </div>
      </header>

      {/* Persistent Active Cook Banner (Steps 2 & 3) */}
      {activeCookData && wizardStep !== 1 && (
        <div
          data-testid="active-cook-banner"
          className="editorial-card mx-3.5 sm:mx-4 mt-2.5 mb-1.5 p-3 rounded-2xl border-primary/30 flex items-center justify-between gap-2.5 animate-in fade-in slide-in-from-top-2 duration-200 relative z-20 shrink-0"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
              <Flame size={18} className="animate-pulse" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-bold uppercase tracking-wider text-primary bg-primary/10 px-1.5 py-0.5 rounded-md">
                  {t.header.cookingInProgress}
                </span>
                <span className="text-xs text-muted-foreground font-medium">
                  {t.common.step} {activeCookData.stepNumber}
                </span>
              </div>
              <p className="font-display text-sm font-bold text-foreground truncate mt-0.5">
                {activeCookData.title}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleResumeActiveCook}
              className="px-3 py-1.5 rounded-xl bg-primary hover:opacity-95 text-primary-foreground font-semibold text-xs shadow-xs active:scale-95 transition-all cursor-pointer flex items-center gap-1"
            >
              <span>{t.header.resumeCooking}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveCookBannerDismissed(true)}
              className="p-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
              aria-label={t.header.dismissBanner}
              title={t.header.dismissBanner}
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {/* Wizard Step 1: Smart Pantry & Fridge Inventory */}
      {wizardStep === 1 && (
        <div
          key="step-1"
          onTouchStart={handleWizardTouchStart}
          onTouchEnd={handleWizardTouchEnd}
          className={`flex-1 min-h-0 flex flex-col w-full max-w-full overflow-hidden ${
            wizardDirection === "next" ? "wizard-step-next" : "wizard-step-prev"
          }`}
        >
          <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar px-4 pb-6 pt-3.5 space-y-4">
            {/* Step 1 Editorial Masthead & Live Counter */}
            <div className="stagger-reveal-1 flex items-end justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 mb-0.5">
                  <span className="editorial-kicker text-primary">{t.wizard.step1Of3}</span>
                  <span className="text-border">•</span>
                  <span className="text-[11px] font-medium text-muted-foreground">
                    {t.wizard.kitchenInventory}
                  </span>
                </div>
                <h2 className="font-display text-xl sm:text-[22px] font-bold text-foreground leading-snug">
                  {t.wizard.whatsInYourKitchen}
                </h2>
              </div>
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-secondary text-foreground border border-border/80 shadow-2xs shrink-0">
                {pantryItems.length}{" "}
                {pantryItems.length === 1 ? t.wizard.itemCountOne : t.wizard.itemCountMany}
              </span>
            </div>

            {/* Consolidated Alert Hub (Step 1 Unified Active Cook & 3-Night Fridge Plan) */}
            <AlertHub
              activeCookData={activeCookData}
              activeFridgePlan={activeFridgePlan}
              readyRolloverItem={readyRolloverItem}
              peakRescueNudge={peakRescueNudge}
              partnerActiveCook={partnerActiveCook}
              incomingPartnerVote={incomingPartnerVote}
              resolvedPartnerVote={resolvedPartnerVote}
              onResumeCook={handleResumeActiveCook}
              onDismissCook={() => setActiveCookBannerDismissed(true)}
              onCookPlanNight={onCookPlanNight}
              onViewPlan={onOpenFridgePlanModal}
              onDismissPlan={() => {
                fridgePlanStorage.clearActivePlan();
                void LocalRepository.clearActivePlan();
                setActiveFridgePlan(null);
                setPlanHistory(fridgePlanStorage.getPlanHistory());
              }}
              onCookRolloverMorph={onCookRolloverMorph}
              onActPeakRescue={() => {
                dismissPeakRescueNudgeForToday();
                setPeakNudgeDismissed(true);
                void onGenerateDish();
              }}
              onDismissPeakRescue={() => {
                dismissPeakRescueNudgeForToday();
                setPeakNudgeDismissed(true);
              }}
              onOpenIncomingVote={() => {
                if (incomingPartnerVote) {
                  setPartnerVoteModalState({ session: incomingPartnerVote, mode: "ballot" });
                }
              }}
              onDismissIncomingVote={() => setIncomingPartnerVote(null)}
              onOpenResolvedVote={() => {
                if (resolvedPartnerVote) {
                  setPartnerVoteModalState({ session: resolvedPartnerVote, mode: "share" });
                }
              }}
              onDismissResolvedVote={() => setResolvedPartnerVote(null)}
            />

            {/* Quick Pantry Input */}
            <div className="stagger-reveal-3">
              <QuickPantryInput
                items={pantryItems}
                onChange={setPantryItems}
                onOpenStarterKits={onOpenStarterKits}
                onVoiceDump={onOpenPantryVoice}
                hideTitle={true}
              />
            </div>

            {/* Contextual Recipe Resurrection Banner (Dinner Time) */}
            {!hasActiveAlertHub && resurrectionCandidate && !resurrectionDismissed && (
              <div className="editorial-card rounded-2xl p-4">
                <div className="flex items-start justify-between">
                  <div>
                    <span className="inline-flex items-center gap-1 editorial-kicker text-primary">
                      <Utensils size={10} className="shrink-0" />
                      <span>{t.wizard.dinnerTimeSuggestion}</span>
                    </span>
                    <h3 className="mt-1 font-display text-base font-bold text-foreground">
                      {resurrectionCandidate.dishTitle}
                    </h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {t.wizard.revisitMealFrom.replace(
                        "{date}",
                        new Date(resurrectionCandidate.dateCooked).toLocaleDateString(),
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      dismissResurrectionForToday();
                      setResurrectionDismissed(true);
                    }}
                    className="rounded-full p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
                    aria-label={t.common.dismissSuggestion || "Dismiss suggestion"}
                  >
                    <X size={16} />
                  </button>
                </div>
                <div className="mt-3 flex gap-2">
                  <button
                    type="button"
                    onClick={() => onCookAgainWithPreflight(resurrectionCandidate)}
                    className="rounded-xl bg-primary px-3.5 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs transition-transform active:scale-95 hover:opacity-95 cursor-pointer"
                  >
                    {t.wizard.cookAgain}
                  </button>
                  <button
                    type="button"
                    onClick={() => onViewRecipe(resurrectionCandidate)}
                    className="rounded-xl border border-border bg-background px-3.5 py-1.5 text-xs font-medium text-foreground transition-all hover:bg-secondary cursor-pointer active:scale-95"
                  >
                    {t.wizard.viewRecipe}
                  </button>
                </div>
              </div>
            )}

            {/* Empty Pantry Shortcuts: Cook Again Shelf */}
            {pantryItems.length === 0 && cookAgainCandidates.length > 0 && (
              <CookAgainShelf
                candidates={cookAgainCandidates}
                onCookNow={onCookAgainWithPreflight}
                onViewRecipe={onViewRecipe}
              />
            )}
          </div>

          {/* Footer Navigation for Step 1 */}
          <div className="glass-dock safe-bottom shrink-0 p-3.5 px-4 border-t border-border/50 pb-[max(1.25rem,calc(env(safe-area-inset-bottom,16px)+0.75rem))] z-30 flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                onOpenStarterKits();
              }}
              className="py-3 px-3 sm:px-3.5 rounded-2xl border border-border/80 bg-card text-foreground font-semibold text-xs hover:bg-secondary active:scale-[0.98] transition-all flex items-center gap-1.5 shrink-0 cursor-pointer shadow-2xs"
              title={t.wizard.starterKits}
            >
              <Sparkles size={14} className="text-primary shrink-0" />
              <span className="whitespace-nowrap">{t.wizard.starterKits}</span>
            </button>

            <button
              type="button"
              disabled={!hasEdiblePantry}
              onClick={() => {
                if (!hasEdiblePantry) {
                  toast.info(t.wizard.minTwoIngredientsError);
                  return;
                }
                void triggerLightHaptic();
                setWizardDirection("next");
                setWizardStep(2);
              }}
              className={`flex-1 min-w-0 py-3 px-3.5 sm:px-4 rounded-2xl font-display font-bold text-xs xs:text-sm transition-all flex items-center justify-center gap-1.5 sm:gap-2 active:scale-[0.98] ${
                hasEdiblePantry
                  ? "editorial-button-primary hover:opacity-95 cursor-pointer"
                  : "bg-muted text-muted-foreground opacity-60 cursor-not-allowed"
              }`}
            >
              <span className="truncate">
                {ediblePantryItemsCount === 0
                  ? t.wizard.addOneMoreIngredient
                  : t.wizard.nextChooseVibe}
              </span>
              <ArrowRight size={16} className="shrink-0" />
            </button>
          </div>
        </div>
      )}

      {/* Wizard Step 2: Mood & Energy */}
      {wizardStep === 2 && (
        <div
          key="step-2"
          onTouchStart={handleWizardTouchStart}
          onTouchEnd={handleWizardTouchEnd}
          className={`flex-1 min-h-0 flex flex-col w-full max-w-full overflow-hidden ${
            wizardDirection === "next" ? "wizard-step-next" : "wizard-step-prev"
          }`}
        >
          {/* 61.8% Primary Choice Zone: Energy, Vibe, and Servings */}
          <div className="phi-primary-flex flex-1 min-h-0 overflow-y-auto no-scrollbar px-4 pb-6 pt-3 space-y-4">
            <div className="stagger-reveal-1 flex items-end justify-between gap-2 min-w-0 pt-0.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                  <span className="editorial-kicker text-primary">{t.wizard.step2Of3}</span>
                  <span className="text-border">•</span>
                  <span className="text-[11px] font-medium text-muted-foreground">
                    {t.wizard.paceAndCraving}
                  </span>
                </div>
                <h2 className="font-display text-xl sm:text-[22px] font-bold tracking-tight text-foreground leading-tight truncate">
                  {t.wizard.moodAndEnergy}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  void triggerLightHaptic();
                  setWizardDirection("prev");
                  setWizardStep(1);
                }}
                className="text-xs font-semibold text-foreground hover:text-primary flex items-center gap-1 px-3 py-1.5 rounded-full bg-secondary/90 border border-border/70 cursor-pointer active:scale-[0.98] transition-all shrink-0"
              >
                <ChevronLeft size={14} className="shrink-0" />
                <span>{t.wizard.backToPantry}</span>
              </button>
            </div>

            {/* Section 1: Tactile Energy Switcher */}
            <section className="stagger-reveal-2 w-full min-w-0">
              <div className="flex items-center gap-2 mb-2">
                <span className="editorial-kicker">{t.wizard.howMuchEnergy}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 w-full min-w-0">
                {[
                  {
                    id: "lazy" as const,
                    icon: Sparkles,
                    title: t.wizard.energyLazyTitle,
                    desc: t.wizard.energyLazyDesc,
                  },
                  {
                    id: "basic" as const,
                    icon: Utensils,
                    title: t.wizard.energyBasicTitle,
                    desc: t.wizard.energyBasicDesc,
                  },
                  {
                    id: "chef" as const,
                    icon: ChefHat,
                    title: t.wizard.energyChefTitle,
                    desc: t.wizard.energyChefDesc,
                  },
                ].map((lvl) => {
                  const isSelected = energyLevel === lvl.id;
                  const LvlIcon = lvl.icon;
                  return (
                    <button
                      key={lvl.id}
                      type="button"
                      onClick={() => {
                        void triggerLightHaptic();
                        setEnergyLevel(lvl.id);
                        setSelectedTier(lvl.id);
                        LocalRepository.saveUserEnergyLevel(lvl.id);
                      }}
                      className={`py-3 px-2 sm:px-3 rounded-2xl border text-center transition-all duration-200 cursor-pointer min-w-0 w-full overflow-hidden active:scale-95 ${
                        isSelected
                          ? "bg-card border-primary text-foreground shadow-md ring-1 ring-primary/30 font-semibold scale-[1.01]"
                          : "editorial-card text-muted-foreground hover:text-foreground hover:border-primary/35"
                      }`}
                    >
                      <div className="flex items-center justify-center mb-2">
                        <span
                          className={`inline-flex h-8 w-8 items-center justify-center rounded-xl transition-colors ${
                            isSelected
                              ? "bg-primary text-primary-foreground shadow-2xs"
                              : "bg-secondary text-muted-foreground"
                          }`}
                        >
                          <LvlIcon className="h-4 w-4" />
                        </span>
                      </div>
                      <div className="font-display text-xs font-bold leading-tight break-words text-foreground">
                        {lvl.title}
                      </div>
                      <div className="text-[10px] text-muted-foreground mt-0.5 leading-tight break-words">
                        {lvl.desc}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Section 2: Expressive Visual Mood Tiles & Craving Bar */}
            <section className="stagger-reveal-3">
              <div className="flex items-center gap-2 mb-2">
                <span className="editorial-kicker">{t.wizard.theVibeAndFlavor}</span>
              </div>
              <VibeSelector
                vibe={vibe}
                onChange={setVibe}
                attributes={vibeAttributes}
                onChangeAttributes={setVibeAttributes}
                cuisine={cuisineFilter}
                onChangeCuisine={setCuisineFilter}
                hideTitle={true}
              />
            </section>

            {/* Section 3: Servings & Kitchen Gear */}
            <section className="stagger-reveal-4 pb-3">
              <div className="editorial-card rounded-2xl p-4 space-y-3.5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="font-display text-sm font-bold text-foreground">
                      {t.wizard.servings}
                    </h3>
                    <p className="text-[11px] text-muted-foreground">
                      {t.wizard.portionsToPrepare}
                    </p>
                  </div>
                  <div
                    data-testid="servings-stepper"
                    className="editorial-well inline-flex items-center gap-1 rounded-xl p-1"
                  >
                    <button
                      type="button"
                      disabled={servings <= 1}
                      aria-label={t.wizard.decreaseServingsAria}
                      onClick={() => {
                        void triggerLightHaptic();
                        setServings(Math.max(1, servings - 1));
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-foreground transition-all hover:bg-card disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer active:scale-95"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="min-w-[2rem] text-center font-display text-sm font-bold tabular-nums text-foreground">
                      {servings}
                    </span>
                    <button
                      type="button"
                      disabled={servings >= 8}
                      aria-label={t.wizard.increaseServingsAria}
                      onClick={() => {
                        void triggerLightHaptic();
                        setServings(Math.min(8, servings + 1));
                      }}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-foreground transition-all hover:bg-card disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer active:scale-95"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                </div>

                <div className="pt-3 border-t border-border/50">
                  <div className="flex items-center justify-between mb-2">
                    <span className="editorial-kicker">{t.wizard.availableEquipment}</span>
                    <span className="text-[10px] text-muted-foreground">
                      {t.wizard.tapToToggle}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {["Stovetop", "Oven", "Air Fryer", "Microwave"].map((eq) => {
                      const isActive = equipment.includes(eq);
                      return (
                        <button
                          key={eq}
                          type="button"
                          onClick={() => {
                            void triggerLightHaptic();
                            setEquipment((prev) => {
                              if (isActive && prev.length <= 1) {
                                toast.info(t.wizard.minOneEquipment);
                                return prev;
                              }
                              const next = isActive ? prev.filter((e) => e !== eq) : [...prev, eq];
                              LocalRepository.saveUserEquipment(next);
                              return next;
                            });
                          }}
                          className={`rounded-full px-3 py-1 text-xs font-semibold transition-all border cursor-pointer active:scale-95 ${
                            isActive
                              ? "bg-primary/12 text-primary border-primary/35 shadow-2xs"
                              : "border-border/70 bg-secondary/40 text-muted-foreground hover:border-border hover:text-foreground"
                          }`}
                        >
                          {te(eq)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="pt-3 border-t border-border/50">
                  <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
                    <span className="editorial-kicker">{t.wizard.pantryStrictness}</span>
                    <span className="text-[10px] text-muted-foreground">
                      {strictnessLevel === "strict"
                        ? t.wizard.strictDesc
                        : strictnessLevel === "staples"
                          ? t.wizard.flexibleDesc
                          : t.wizard.inspireDesc}
                    </span>
                  </div>
                  <div className="editorial-well grid grid-cols-3 gap-1 rounded-xl p-1">
                    {STRICTNESS_OPTIONS.map((opt) => {
                      const isActive = strictnessLevel === opt.id;
                      const label =
                        opt.id === "strict"
                          ? t.wizard.strictLabel
                          : opt.id === "staples"
                            ? t.wizard.flexibleLabel
                            : t.wizard.inspireLabel;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            void triggerLightHaptic();
                            setStrictnessLevel(opt.id);
                          }}
                          className={`py-1.5 px-2 text-xs font-semibold rounded-lg transition-all cursor-pointer active:scale-95 ${
                            isActive
                              ? "bg-card shadow-xs font-bold text-foreground border border-border/60"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* 38.2% Secondary Action Dock for Step 2 */}
          <div className="phi-secondary-flex safe-bottom shrink-0 p-3.5 px-4 border-t border-border/60 pb-[max(1.25rem,calc(env(safe-area-inset-bottom,16px)+0.75rem))] glass-dock z-30">
            {pantryItems.length >= 3 && (
              <div className="mb-2.5">
                <button
                  type="button"
                  onClick={() => void onPlanThreeNights(false)}
                  disabled={loading || fridgePlanLoading}
                  className="w-full py-2 px-3.5 rounded-xl bg-emerald-700/10 hover:bg-emerald-700/15 border border-emerald-700/25 active:scale-[0.98] text-emerald-900 dark:text-emerald-200 font-display font-semibold text-xs shadow-2xs transition-all flex items-center justify-between cursor-pointer disabled:opacity-50"
                >
                  <span className="flex items-center gap-1.5 min-w-0 flex-1 pr-2">
                    <Calendar
                      size={14}
                      className="text-emerald-700 dark:text-emerald-400 shrink-0"
                    />
                    <span className="truncate">{t.wizard.multiNightDepletion}</span>
                  </span>
                  <span className="font-bold flex items-center gap-1 shrink-0">
                    {fridgePlanLoading ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <>
                        <span>{t.wizard.threeNightArc}</span>
                        <ArrowRight size={13} />
                      </>
                    )}
                  </span>
                </button>
              </div>
            )}

            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => {
                  void triggerLightHaptic();
                  setWizardDirection("prev");
                  setWizardStep(1);
                }}
                className="h-12 w-12 rounded-2xl border border-border/80 bg-card text-muted-foreground hover:text-foreground hover:bg-secondary/50 flex items-center justify-center shrink-0 cursor-pointer active:scale-[0.98] transition-all shadow-2xs"
                title={t.wizard.backToPantry}
                aria-label={t.wizard.backToPantry}
              >
                <ChevronLeft size={20} />
              </button>

              <button
                type="button"
                onClick={() => void onGenerateDish()}
                disabled={loading || fridgePlanLoading || !hasEdiblePantry}
                className="editorial-button-primary flex-1 min-w-0 py-3.5 px-4 rounded-2xl hover:opacity-95 active:scale-[0.98] font-display font-bold text-sm transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? (
                  <>
                    <span className="truncate">{t.wizard.cookingIdeas}</span>
                    <Loader2 size={16} className="animate-spin shrink-0" />
                  </>
                ) : (
                  <>
                    <span className="truncate">
                      {t.wizard.getDinnerPlan} (
                      {energyLevel === "lazy" ? "15m" : energyLevel === "basic" ? "25m" : "35m"})
                    </span>
                    <Sparkles size={16} className="shrink-0" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
