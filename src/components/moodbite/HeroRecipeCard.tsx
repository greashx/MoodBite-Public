import { useState } from "react";
import {
  Clock,
  Utensils,
  Sparkles,
  ChefHat,
  Play,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Eye,
  Sliders,
  ChevronDown,
  ChevronUp,
  Loader2,
  Flame,
} from "lucide-react";
import type { DishConcept, PantryItem, TierId } from "@/lib/moodbite/types";
import { useTranslation } from "@/lib/i18n";
import { renderFormattedInstruction } from "@/lib/moodbite/formatText";
import { getPreferences } from "@/services/storageService";
import { detectBatchableRolloverCandidate } from "@/lib/moodbite/rolloverMorphEngine";
import { computeSinkLoadContract } from "@/lib/moodbite/parallelTimelineEngine";
import { translateVesselGuarantee } from "@/lib/i18n/culinaryDictionary";

interface HeroRecipeCardProps {
  dish: DishConcept;
  selectedTier: TierId;
  pantry?: PantryItem[] | undefined;
  onSelectTier: (tier: TierId) => void;
  onStartCooking?: (() => void) | undefined;
  onRegenerate?: (() => void) | undefined;
  onSwapIngredient?:
    ((tierId: TierId, ingredientIndex: number, newName: string) => void) | undefined;
  onToggleRolloverMorph?: (() => void) | undefined;
  showFooterActions?: boolean | undefined;
  isHydrating?: boolean | undefined;
  hydratingTier?: TierId | null | undefined;
  showNutrition?: boolean | undefined;
}

const TIER_META: Record<
  TierId,
  {
    label: string;
    icon: typeof Sparkles;
    subtitle: string;
    color: string;
    activeClass: string;
    guarantee: string;
    techniqueSummary: string;
  }
> = {
  lazy: {
    label: "Lazy",
    icon: Sparkles,
    subtitle: "Fastest • 1-Pan",
    color: "emerald",
    activeClass: "bg-emerald-700/10 border-emerald-700/25 text-emerald-800 dark:text-emerald-300",
    guarantee: "1-Pan Guarantee • Rapid Assembly",
    techniqueSummary: "Minimal prep and 1-vessel cooking with zero separate sauce pans.",
  },
  basic: {
    label: "Basic",
    icon: Utensils,
    subtitle: "Balanced • Classic",
    color: "primary",
    activeClass: "bg-primary/10 border-primary/25 text-primary",
    guarantee: "Weeknight Balance • Standard Technique",
    techniqueSummary: "Classic weeknight balance using standard kitchen cookware.",
  },
  chef: {
    label: "Chef",
    icon: ChefHat,
    subtitle: "Elevated • Flavor+",
    color: "amber",
    activeClass: "bg-amber-600/10 border-amber-600/25 text-amber-800 dark:text-amber-300",
    guarantee: "Elevated Fond • Layered Finish",
    techniqueSummary: "Deep flavor extraction, fond deglazing, and herb finishing.",
  },
};

export function HeroRecipeCard({
  dish,
  selectedTier,
  pantry,
  onSelectTier,
  onStartCooking,
  onRegenerate,
  onSwapIngredient,
  onToggleRolloverMorph,
  showFooterActions = false,
  isHydrating = false,
  hydratingTier = null,
  showNutrition: showNutritionProp,
}: HeroRecipeCardProps) {
  const { t, ti, te, tCuisine, lang } = useTranslation();
  const currentTierData = dish.tiers[selectedTier] || dish.tiers.basic || dish.tiers.lazy;
  const [showIngredients, setShowIngredients] = useState(false);
  const [showSteps, setShowSteps] = useState(true);
  const showNutrition =
    showNutritionProp !== undefined ? showNutritionProp : getPreferences().showNutrition !== false;
  const nutrition = currentTierData?.nutrition;
  const rolloverCandidate = dish.rolloverStaging
    ? null
    : detectBatchableRolloverCandidate(dish, pantry || []);

  // Compute confidence / match percentage
  const ingredients = currentTierData?.ingredients || [];
  const haveCount = ingredients.filter(
    (i) => i.status === "HAVE" || i.status === "ASSUMED_STAPLE",
  ).length;
  const matchPercent =
    ingredients.length > 0 ? Math.round((haveCount / ingredients.length) * 100) : 100;

  // Equipment / Pan summary
  const equipmentList = currentTierData?.equipment || ["1 Pan"];
  const equipmentSummary =
    equipmentList.length <= 1
      ? te(equipmentList[0] || "1 Pan")
      : `${equipmentList.length} ${t.wizard.itemCountMany}`;

  const getLocalizedTierLabel = (tierKey: TierId) =>
    tierKey === "lazy"
      ? t.heroCard.tierLazy
      : tierKey === "basic"
        ? t.heroCard.tierBasic
        : t.heroCard.tierChef;

  const getTierGuarantee = (tierKey: TierId) =>
    tierKey === "lazy"
      ? t.heroCard.lazyGuarantee
      : tierKey === "basic"
        ? t.heroCard.basicGuarantee
        : t.heroCard.chefGuarantee;

  const getTierSummary = (tierKey: TierId) =>
    tierKey === "lazy"
      ? t.heroCard.lazySummary
      : tierKey === "basic"
        ? t.heroCard.basicSummary
        : t.heroCard.chefSummary;

  // First sensory cue snippet
  const firstSensoryCue = currentTierData?.steps?.find((s) =>
    s.sensoryCue?.cueText?.trim(),
  )?.sensoryCue;

  return (
    <div className="editorial-card w-full max-w-xl lg:max-w-2xl mx-auto rounded-3xl overflow-hidden transition-all">
      {/* 61.8% Primary Focal Zone (Editorial Masthead & Tactile 3-Segment Switcher) */}
      <div className="phi-primary-weight px-5 sm:px-6 pt-5 sm:pt-6 pb-4 border-b border-border/50 bg-gradient-to-b from-secondary/55 via-secondary/15 to-transparent min-w-0">
        {/* Clean 2-item top eyebrow bar: Cuisine kicker & Pantry Match seal */}
        <div className="flex items-center justify-between gap-2 mb-2.5 min-w-0">
          <div>
            {dish.cuisineTag ? (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-secondary text-foreground border border-border/70 uppercase tracking-[0.1em] shrink-0">
                {tCuisine(dish.cuisineTag)}
              </span>
            ) : (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-secondary text-foreground border border-border/70 uppercase tracking-[0.1em] shrink-0">
                {t.heroCard.recipeTag}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-700/10 border border-emerald-700/20 text-emerald-800 dark:text-emerald-300 text-[11px] font-semibold shrink-0">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>
              {matchPercent}% {t.heroCard.haveBadge}
            </span>
          </div>
        </div>

        {/* Editorial Dish Title */}
        <h2 className="font-display text-xl sm:text-2xl font-bold tracking-normal text-foreground leading-[1.28] break-words">
          {dish.title}
        </h2>

        {/* Subtitle & Subtle Inline Vibe Tags */}
        <div className="mt-1.5 min-w-0">
          {dish.subtitle && (
            <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed line-clamp-2 break-words">
              {dish.subtitle}
            </p>
          )}
          {dish.vibeTags && dish.vibeTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 mt-2.5 min-w-0">
              {dish.vibeTags.slice(0, 3).map((tag, i) => (
                <span
                  key={i}
                  className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold tracking-wide bg-secondary/80 text-muted-foreground border border-border/50 shrink-0"
                >
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Tactile 3-Segment Tier Switcher */}
        <div data-testid="tier-switcher" className="mt-4 pt-3.5 border-t border-border/45 min-w-0">
          <div className="flex items-center justify-between gap-1 mb-2 min-w-0">
            <span className="editorial-kicker flex items-center gap-1.5 min-w-0">
              <Sliders className="w-3 h-3 text-primary shrink-0" />
              {/* Effort Level */}
              <span className="truncate">{t.heroCard.effortLevel}</span>
            </span>
            <span className="text-[11px] font-semibold text-foreground flex items-center gap-1.5 shrink-0">
              {(() => {
                const ActiveIcon = TIER_META[selectedTier].icon;
                return <ActiveIcon className="w-3.5 h-3.5 text-primary" />;
              })()}
              <span className="font-display italic font-semibold">
                {getLocalizedTierLabel(selectedTier)} {t.heroCard.mode}
              </span>
            </span>
          </div>

          <div
            role="tablist"
            aria-label={t.heroCard.effortTierSelectorAria}
            className="editorial-well grid grid-cols-3 p-1 rounded-2xl gap-1 min-w-0"
          >
            {(["lazy", "basic", "chef"] as TierId[]).map((tierKey) => {
              const meta = TIER_META[tierKey];
              const TierIcon = meta.icon;
              const isSelected = selectedTier === tierKey;
              const tierData = dish.tiers[tierKey];
              const tierStepsCount = tierData?.steps?.length || 0;
              const isTierHydrating = Boolean(
                (hydratingTier ? hydratingTier === tierKey : isHydrating && isSelected) &&
                tierStepsCount === 0,
              );

              return (
                <button
                  key={tierKey}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  title={`${getLocalizedTierLabel(tierKey)}: ${getTierGuarantee(tierKey)}`}
                  onClick={() => onSelectTier(tierKey)}
                  disabled={isHydrating}
                  className={`py-2 px-1 sm:px-2.5 rounded-xl text-center transition-all duration-200 cursor-pointer flex items-center justify-center gap-1.5 min-w-0 active:scale-[0.98] ${
                    isSelected
                      ? "bg-card shadow-sm text-foreground font-bold border border-border/80 scale-[1.01]"
                      : "text-muted-foreground hover:text-foreground font-medium hover:bg-card/40"
                  } ${isHydrating && !isSelected ? "opacity-60 cursor-not-allowed" : ""}`}
                >
                  {isTierHydrating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-primary shrink-0" />
                  ) : (
                    <TierIcon
                      className={`w-3.5 h-3.5 shrink-0 ${isSelected ? "text-primary" : ""}`}
                    />
                  )}
                  <span className="text-[11px] sm:text-xs font-semibold tracking-normal truncate">
                    {getLocalizedTierLabel(tierKey)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* 38.2% Secondary Utility Zone (Animated Active Tier Body & Full-Flow Editorial Sections) */}
      <div key={selectedTier} className="phi-secondary-weight tier-content-morph">
        {/* Unified Active Tier Hero Card */}
        <div className="px-5 sm:px-6 py-4 border-b border-border/45 bg-card min-w-0">
          {/* Active Tier Guarantee & Inline Quick Stats */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3 min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border ${TIER_META[selectedTier].activeClass}`}
            >
              <Sparkles className="w-3 h-3 shrink-0" />
              <span className="truncate">{getTierGuarantee(selectedTier)}</span>
            </span>

            {/* Quick Metrics Badges */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground font-medium min-w-0">
              <span className="flex items-center gap-1 bg-secondary/80 border border-border/50 px-2.5 py-0.5 rounded-full">
                <Clock className="w-3 h-3 text-primary shrink-0" />
                <span className="font-semibold text-foreground">
                  {currentTierData?.timeEstimate || `${currentTierData?.timeMinutes || 20}m`}
                </span>
              </span>
              <span className="flex items-center gap-1 bg-secondary/80 border border-border/50 px-2.5 py-0.5 rounded-full">
                <Utensils className="w-3 h-3 text-primary shrink-0" />
                <span>
                  {translateVesselGuarantee(
                    currentTierData
                      ? (currentTierData.sinkLoad || computeSinkLoadContract(currentTierData))
                          .summaryBadge
                      : equipmentSummary,
                    lang,
                  )}
                </span>
              </span>
              {currentTierData?.activeHandsOnMinutes &&
                currentTierData.activeHandsOnMinutes <
                  (currentTierData.wallClockMinutes || currentTierData.timeMinutes) && (
                  <span className="flex items-center gap-1 bg-emerald-500/10 border border-emerald-500/25 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 rounded-full font-semibold">
                    <span>
                      ⚡{" "}
                      {translateVesselGuarantee(
                        `${currentTierData.activeHandsOnMinutes}m hands-on`,
                        lang,
                      )}
                    </span>
                  </span>
                )}
              <span className="flex items-center gap-1 bg-secondary/80 border border-border/50 px-2.5 py-0.5 rounded-full">
                <span className="font-bold text-foreground">
                  {isHydrating && (currentTierData?.steps?.length || 0) === 0
                    ? t.heroCard.draftingSteps
                    : `${currentTierData?.steps?.length || 0} ${t.heroCard.guidedSteps}`}
                </span>
              </span>
            </div>
          </div>

          {/* Key Technique Narrative */}
          <p className="text-xs sm:text-sm text-foreground/90 font-medium leading-golden leading-[1.618] break-words mb-3">
            {translateVesselGuarantee(
              currentTierData?.keyTechnique || getTierSummary(selectedTier),
              lang,
            )}
          </p>

          {/* Cook Once, Morph Twice Rollover Toggle */}
          {onToggleRolloverMorph && (dish.rolloverStaging || rolloverCandidate) && (
            <div
              data-testid="rollover-morph-toggle-card"
              className={`mb-3 rounded-2xl border p-3 transition-all ${
                dish.rolloverStaging
                  ? "bg-amber-500/12 border-amber-500/35 text-foreground"
                  : "bg-secondary/45 border-border/60 text-foreground"
              }`}
            >
              <div className="flex items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold">
                    <span>🍱</span>
                    <span className="truncate">{t.heroCard.rolloverToggleHeadline}</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
                    {dish.rolloverStaging
                      ? t.heroCard.rolloverStagingActiveDesc
                          .replace("{amount}", dish.rolloverStaging.reservedAmount)
                          .replace("{item}", ti(dish.rolloverStaging.reservedCookedName))
                          .replace(
                            "{batchNote}",
                            dish.rolloverStaging.panCrowdingBatched
                              ? t.heroCard.rolloverBatchSearNote
                              : "",
                          )
                      : t.heroCard.rolloverStagingPromptDesc
                          .replace("{doubled}", rolloverCandidate?.doubledAmount || "")
                          .replace("{raw}", ti(rolloverCandidate?.rawIngredientName || ""))
                          .replace("{reserved}", rolloverCandidate?.reservedAmount || "")
                          .replace("{target}", rolloverCandidate?.targetMorphHeadline || "")}
                  </p>
                </div>
                <button
                  type="button"
                  data-testid="toggle-rollover-morph-btn"
                  onClick={onToggleRolloverMorph}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold shrink-0 transition-all cursor-pointer active:scale-95 ${
                    dish.rolloverStaging
                      ? "bg-amber-600 text-white shadow-xs"
                      : "bg-card border border-border hover:border-primary/40 text-foreground"
                  }`}
                >
                  {dish.rolloverStaging ? t.heroCard.active2x : t.heroCard.enable2x}
                </button>
              </div>
            </div>
          )}

          {/* Approximate Nutrition Strip (when enabled in preferences) */}
          {showNutrition && nutrition && nutrition.calories > 0 && (
            <div
              data-testid="tier-nutrition-summary"
              className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-secondary/50 border border-border/50 px-3 py-1.5 text-[11px] text-muted-foreground"
            >
              <span className="inline-flex items-center gap-1 font-semibold text-foreground">
                <Flame className="w-3.5 h-3.5 text-primary shrink-0" />
                <span>
                  ~{nutrition.calories} {t.heroCard.calories}
                </span>
              </span>
              <span className="opacity-40">•</span>
              <span>
                <strong className="text-foreground">{nutrition.proteinG}g</strong>{" "}
                {t.heroCard.protein}
              </span>
              <span className="opacity-40">•</span>
              <span>
                <strong className="text-foreground">{nutrition.carbsG}g</strong> {t.heroCard.carbs}
              </span>
              <span className="opacity-40">•</span>
              <span>
                <strong className="text-foreground">{nutrition.fatG}g</strong> {t.heroCard.fat}
              </span>
            </div>
          )}

          {/* Culinary Graph 5-Axis Flavor Balance & Pairing Coherence Strip */}
          {dish.flavorVector && (
            <div
              data-testid="flavor-vector-summary"
              className="mb-3 rounded-xl bg-secondary/35 border border-border/45 px-3 py-2 space-y-1.5"
            >
              <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <span className="flex items-center gap-1 text-foreground/85">
                  <Sliders className="w-3 h-3 text-primary shrink-0" />
                  <span>{t.heroCard.flavorBalance}</span>
                </span>
                {typeof dish.pairingCoherence === "number" && (
                  <span className="text-primary font-bold">
                    {Math.round(dish.pairingCoherence * 100)}% {t.heroCard.harmony}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-5 gap-2 pt-0.5">
                {(
                  [
                    { key: "fat", label: t.heroCard.flavorRich },
                    { key: "acid", label: t.heroCard.flavorBright },
                    { key: "salt", label: t.heroCard.flavorSavory },
                    { key: "heat", label: t.heroCard.flavorHeat },
                    { key: "crunch", label: t.heroCard.flavorCrisp },
                  ] as const
                ).map(({ key, label }) => {
                  const rawVal = dish.flavorVector?.[key] ?? 0.5;
                  const pct = Math.max(12, Math.min(100, Math.round(rawVal * 100)));
                  return (
                    <div key={key} className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                        <span>{label}</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary/80 transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Embedded Sensory Cue Tip Callout */}
          {firstSensoryCue && (
            <div className="p-3 rounded-xl bg-secondary/55 border border-border/60 flex items-start gap-2.5 text-xs text-foreground/85 break-words">
              <Eye className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <div className="min-w-0 leading-relaxed">
                <span className="font-display italic font-bold text-primary">
                  {t.heroCard.sensoryCueLabel}{" "}
                </span>
                <span>{firstSensoryCue.cueText}</span>
              </div>
            </div>
          )}
        </div>

        {/* Editorial Ingredients Section (Full-Flow, Zero Nested Scrollbars) */}
        <div className="px-5 sm:px-6 py-3.5 border-b border-border/45">
          <button
            type="button"
            onClick={() => setShowIngredients(!showIngredients)}
            className="w-full flex items-center justify-between text-xs font-semibold text-foreground hover:text-primary transition-colors cursor-pointer active:scale-[0.99]"
          >
            <span className="editorial-kicker text-foreground/80">
              {t.heroCard.ingredientsHeading} ({ingredients.length}) — {haveCount}{" "}
              {t.heroCard.haveBadge}
            </span>
            {showIngredients ? (
              <ChevronUp className="w-4 h-4 text-muted-foreground" />
            ) : (
              <ChevronDown className="w-4 h-4 text-muted-foreground" />
            )}
          </button>
          {showIngredients && (
            <ul className="mt-3 space-y-2.5 divide-y divide-border/30 text-xs animate-in fade-in duration-150">
              {ingredients.map((ing, idx) => (
                <li key={idx} className="pt-2 first:pt-0 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-foreground font-medium">{ti(ing.name)}</span>
                    <span className="font-mono text-[11px] text-muted-foreground shrink-0">
                      {ing.amount || t.heroCard.toTaste}
                    </span>
                  </div>
                  {onSwapIngredient &&
                    Array.isArray(ing.substitutes) &&
                    ing.substitutes.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                          {t.heroCard.swapIngredient}:
                        </span>
                        {ing.substitutes.slice(0, 3).map((sub) => (
                          <button
                            key={sub}
                            type="button"
                            onClick={() => onSwapIngredient(selectedTier, idx, sub)}
                            className="inline-flex items-center gap-1 rounded-full bg-secondary/70 hover:bg-primary/15 hover:text-primary border border-border/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-2.5 h-2.5 shrink-0" />
                            <span>{ti(sub)}</span>
                          </button>
                        ))}
                      </div>
                    )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Editorial Cooking Instructions Section (Full-Flow Timeline, Zero Nested Scrollbars) */}
        <div className="px-5 sm:px-6 py-3.5 border-b border-border/45">
          <button
            type="button"
            onClick={() => setShowSteps(!showSteps)}
            className="w-full flex items-center justify-between text-xs font-semibold text-foreground hover:text-primary transition-colors cursor-pointer active:scale-[0.99]"
          >
            <span className="flex items-center gap-1.5">
              <Utensils className="w-3.5 h-3.5 text-primary" />
              <span className="editorial-kicker text-foreground/80">
                {t.heroCard.stepsHeading} ({(currentTierData?.steps || []).length}{" "}
                {t.heroCard.stepsUnit || "steps"})
              </span>
            </span>
            {showSteps ? (
              <ChevronUp className="w-4 h-4 text-muted-foreground" />
            ) : (
              <ChevronDown className="w-4 h-4 text-muted-foreground" />
            )}
          </button>

          {showSteps && (
            <div className="mt-3.5 space-y-3.5 text-xs divide-y divide-border/25 animate-in fade-in duration-150">
              {isHydrating && (currentTierData?.steps?.length || 0) === 0 ? (
                <div className="py-6 flex flex-col items-center justify-center gap-2 text-muted-foreground">
                  <Loader2 className="w-5 h-5 animate-spin text-primary" />
                  <span className="text-xs font-medium">
                    {t.heroCard.preparingTier.replace(
                      "{tier}",
                      getLocalizedTierLabel(selectedTier),
                    )}
                  </span>
                </div>
              ) : (currentTierData?.steps?.length || 0) === 0 ? (
                <div className="py-4 text-center text-muted-foreground">
                  <p>
                    {t.heroCard.stepsNotLoaded.replace(
                      "{tier}",
                      getLocalizedTierLabel(selectedTier),
                    )}
                  </p>
                  <button
                    type="button"
                    onClick={() => onSelectTier(selectedTier)}
                    className="mt-2 text-xs font-semibold text-primary underline"
                  >
                    {t.heroCard.loadTierSteps.replace(
                      "{tier}",
                      getLocalizedTierLabel(selectedTier),
                    )}
                  </button>
                </div>
              ) : (
                (currentTierData?.steps || []).map((step, idx) => (
                  <div key={idx} className="pt-3 first:pt-0 flex gap-3 items-start">
                    <span className="font-display flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-secondary border border-border/70 text-xs font-bold text-foreground mt-0.5">
                      {step.stepNumber || idx + 1}
                    </span>
                    <div className="flex-1 min-w-0 leading-relaxed">
                      {step.isRolloverReserve && (
                        <span className="inline-flex items-center gap-1 mb-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/30 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                          {t.heroCard.rolloverReserveBadge}
                        </span>
                      )}
                      <p className="text-foreground/90 font-medium leading-golden leading-[1.618] break-words">
                        {renderFormattedInstruction(step.instruction)}
                      </p>
                      {step.sensoryCue?.cueText && (
                        <p className="mt-1.5 text-[11px] text-muted-foreground italic flex items-center gap-1.5">
                          <Eye className="w-3 h-3 text-primary shrink-0" />
                          <span>{step.sensoryCue.cueText}</span>
                        </p>
                      )}
                    </div>
                    {(step.timerSeconds ?? 0) > 0 && (
                      <span className="shrink-0 px-2 py-0.5 rounded-full bg-secondary border border-border/50 text-[10px] font-mono font-semibold text-foreground/80 flex items-center gap-1">
                        <Clock className="w-3 h-3 text-primary" />
                        {Math.floor((step.timerSeconds ?? 0) / 60)}m
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Missing Accents (Non-blocking) */}
        {dish.missingAccents && dish.missingAccents.length > 0 && (
          <div className="px-6 py-3 bg-secondary/35 text-xs text-muted-foreground flex items-center gap-2">
            <AlertCircle className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>
              {t.heroCard.optionalAccents}{" "}
              <span className="font-semibold text-foreground">
                {dish.missingAccents.map((a) => a.name).join(", ")}
              </span>
            </span>
          </div>
        )}
      </div>

      {/* Footer Actions */}
      {showFooterActions && (
        <div className="p-6 bg-card flex flex-col sm:flex-row items-center gap-3">
          {onStartCooking && (
            <button
              type="button"
              disabled={isHydrating && (currentTierData?.steps?.length || 0) === 0}
              onClick={onStartCooking}
              className={`editorial-button-primary w-full py-4 px-6 rounded-2xl font-display font-bold text-base transition-all flex items-center justify-center gap-2.5 active:scale-[0.98] ${
                isHydrating && (currentTierData?.steps?.length || 0) === 0
                  ? "opacity-60 cursor-not-allowed"
                  : "hover:opacity-95"
              }`}
            >
              {isHydrating && (currentTierData?.steps?.length || 0) === 0 ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin text-current" />
                  <span>
                    {t.heroCard.preparingTier.replace(
                      "{tier}",
                      getLocalizedTierLabel(selectedTier),
                    )}
                  </span>
                </>
              ) : (
                <>
                  <Play className="w-5 h-5 fill-current" />
                  <span>
                    {t.wizard.startCooking} ({currentTierData?.timeEstimate || "20m"})
                  </span>
                </>
              )}
            </button>
          )}

          {onRegenerate && (
            <button
              type="button"
              onClick={onRegenerate}
              className="w-full sm:w-auto py-3 px-4 rounded-xl border border-border/80 hover:bg-secondary text-xs font-semibold text-muted-foreground hover:text-foreground active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t.wizard.shuffleDish}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
