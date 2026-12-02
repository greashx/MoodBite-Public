import type React from "react";
import { ChevronLeft, Loader2, Play, RotateCcw, Sparkles, Vote } from "lucide-react";
import { useTranslation } from "@/lib/i18n";
import { HeroRecipeCard } from "@/components/moodbite/HeroRecipeCard";
import { triggerLightHaptic } from "@/lib/native/haptics";
import type { PlannedNight } from "@/lib/moodbite/fridgePlanTypes";
import type { DishConcept, PantryItem, TierId } from "@/lib/moodbite/types";

export interface ConceptTiersScreenProps {
  screenTransitionDirection: "forward" | "backward";
  currentDish: DishConcept;
  allDishes: DishConcept[];
  activeDishIndex: number;
  setActiveDishIndex: React.Dispatch<React.SetStateAction<number>>;
  effectiveTierId: TierId;
  pantryItems: PantryItem[];
  activeCookingPlanNight: PlannedNight | null;
  alternatesLoading: boolean;
  hydrating: boolean;
  hydratingTier: TierId | null;
  showNutrition?: boolean | undefined;
  handleWizardTouchStart: (e: React.TouchEvent) => void;
  handleWizardTouchEnd: (e: React.TouchEvent) => void;
  onBackToVibe: () => void;
  onSelectTier: (tier: TierId) => void;
  onStartCooking: (tier: TierId) => void;
  onGenerateDish: () => void;
  onFetchAlternates: () => Promise<void>;
  onOpenPartnerVote: () => Promise<void>;
  onSwapIngredient: (tierId: TierId, ingredientIndex: number, newName: string) => void;
  onToggleRolloverMorph: () => void;
}

/**
 * Step 3 of the MoodBite flow: displays the generated HeroRecipeCard across 3 effort tiers,
 * alternates pill bar, Partner Vibe Vote trigger, and the Start Cooking dock.
 */
export function ConceptTiersScreen({
  screenTransitionDirection,
  currentDish,
  allDishes,
  activeDishIndex,
  setActiveDishIndex,
  effectiveTierId,
  pantryItems,
  activeCookingPlanNight,
  alternatesLoading,
  hydrating,
  hydratingTier,
  showNutrition,
  handleWizardTouchStart,
  handleWizardTouchEnd,
  onBackToVibe,
  onSelectTier,
  onStartCooking,
  onGenerateDish,
  onFetchAlternates,
  onOpenPartnerVote,
  onSwapIngredient,
  onToggleRolloverMorph,
}: ConceptTiersScreenProps) {
  const { t } = useTranslation();

  return (
    <div
      key="screen-tiers"
      data-screen="tiers"
      onTouchStart={handleWizardTouchStart}
      onTouchEnd={handleWizardTouchEnd}
      className={`flex h-full flex-col relative overflow-hidden w-full max-w-full ${
        screenTransitionDirection === "forward" ? "screen-slide-forward" : "screen-slide-backward"
      }`}
    >
      <div className="safe-top flex items-center justify-between px-4 pb-3 shrink-0 border-b border-border/50 bg-background/90 backdrop-blur-xl z-30 relative">
        <button
          type="button"
          aria-label={t.common.back}
          onClick={() => {
            void triggerLightHaptic();
            onBackToVibe();
          }}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-border/80 bg-card shadow-2xs hover:bg-secondary active:scale-[0.98] transition-all cursor-pointer"
        >
          <ChevronLeft size={18} />
        </button>
        {activeCookingPlanNight ? (
          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-700/10 border border-emerald-700/25 text-emerald-800 dark:text-emerald-300">
            <span className="text-xs font-bold uppercase tracking-wider">
              {t.wizard.nightOf3Arc.replace("{night}", String(activeCookingPlanNight.nightNumber))}
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span className="editorial-kicker text-primary">{t.wizard.step3Of3}</span>
            <span className="text-border">•</span>
            <span className="font-display italic text-sm font-semibold text-foreground">
              {t.wizard.dishAndTiers}
            </span>
          </div>
        )}
        <div className="w-9" />
        <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-primary/80 pointer-events-none" />
      </div>

      {/* 61.8% Primary Dish & Tier Hero Surface */}
      <div className="phi-primary-flex flex-1 min-h-0 overflow-y-auto no-scrollbar px-4 pb-6 pt-3 pb-28">
        {!activeCookingPlanNight && (
          <div className="mb-3 flex items-center justify-between gap-2 max-w-xl lg:max-w-2xl mx-auto">
            {allDishes.length > 1 ? (
              <div
                data-horizontal-scroll="true"
                className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 min-w-0 flex-1"
              >
                {allDishes.map((d, idx) => {
                  const isActiveDish = activeDishIndex === idx;
                  return (
                    <button
                      key={d.id || idx}
                      type="button"
                      onClick={() => {
                        void triggerLightHaptic();
                        setActiveDishIndex(idx);
                      }}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all shrink-0 max-w-[180px] truncate cursor-pointer active:scale-95 ${
                        isActiveDish
                          ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                          : "bg-card text-muted-foreground border-border/80 hover:text-foreground"
                      }`}
                    >
                      {idx === 0 ? "★ " : `${idx + 1}. `}
                      {d.title}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex items-center justify-end gap-1.5 flex-1">
                <button
                  type="button"
                  disabled={alternatesLoading}
                  onClick={() => {
                    void triggerLightHaptic();
                    void onFetchAlternates();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-secondary/80 hover:bg-secondary border border-border/70 text-foreground transition-all cursor-pointer active:scale-95 disabled:opacity-60"
                >
                  {alternatesLoading ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin text-primary" />
                      <span>{t.wizard.findingAlternates}</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3 h-3 text-primary" />
                      <span>{t.wizard.tryAlternateDishes}</span>
                    </>
                  )}
                </button>
              </div>
            )}

            <button
              type="button"
              data-testid="open-partner-vote-btn"
              onClick={() => void onOpenPartnerVote()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold bg-primary/10 hover:bg-primary/18 border border-primary/30 text-primary transition-all cursor-pointer active:scale-95 shrink-0"
              title={t.wizard.sendPartnerVoteTooltip}
            >
              <Vote className="w-3.5 h-3.5 shrink-0" />
              <span>{t.heroCard.askPartner}</span>
            </button>
          </div>
        )}

        <HeroRecipeCard
          dish={currentDish}
          selectedTier={effectiveTierId}
          pantry={pantryItems}
          onSelectTier={onSelectTier}
          onStartCooking={() => onStartCooking(effectiveTierId)}
          onRegenerate={activeCookingPlanNight ? undefined : onGenerateDish}
          onSwapIngredient={onSwapIngredient}
          onToggleRolloverMorph={activeCookingPlanNight ? undefined : onToggleRolloverMorph}
          isHydrating={hydrating}
          hydratingTier={hydratingTier}
          showNutrition={showNutrition}
        />
      </div>

      {/* 38.2% Sticky Bottom Floating Bar with Safe Area */}
      <div className="phi-secondary-flex safe-bottom shrink-0 p-3.5 px-4 border-t border-border/60 pb-[max(1.25rem,calc(env(safe-area-inset-bottom,16px)+0.75rem))] glass-dock z-30 flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          disabled={hydrating && (currentDish.tiers[effectiveTierId]?.steps?.length || 0) === 0}
          onClick={() => onStartCooking(effectiveTierId)}
          className={`editorial-button-primary flex-1 min-w-0 py-3.5 px-5 rounded-2xl font-display font-bold text-sm transition-all flex items-center justify-center gap-2 active:scale-[0.98] ${
            hydrating && (currentDish.tiers[effectiveTierId]?.steps?.length || 0) === 0
              ? "opacity-60 cursor-not-allowed"
              : "hover:opacity-95"
          }`}
        >
          {hydrating && (currentDish.tiers[effectiveTierId]?.steps?.length || 0) === 0 ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-current shrink-0" />
              <span className="truncate">
                {t.wizard.preparingSteps}{" "}
                {effectiveTierId === "chef"
                  ? t.heroCard.tierChef
                  : effectiveTierId === "lazy"
                    ? t.heroCard.tierLazy
                    : t.heroCard.tierBasic}
                ...
              </span>
            </>
          ) : (
            <>
              <Play className="w-4 h-4 fill-current shrink-0" />
              <span className="truncate">
                {t.wizard.startCooking} ({currentDish.tiers[effectiveTierId]?.timeEstimate || "20m"}
                )
              </span>
            </>
          )}
        </button>
        {!activeCookingPlanNight && (
          <button
            type="button"
            onClick={onGenerateDish}
            className="p-3.5 rounded-2xl border border-border/80 bg-card hover:bg-secondary text-muted-foreground hover:text-foreground active:scale-[0.98] transition-all flex items-center justify-center shrink-0 cursor-pointer shadow-2xs"
            title={t.wizard.shuffleDish}
            aria-label={t.wizard.shuffleDish}
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
