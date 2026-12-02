import { useEffect, useMemo, useState } from "react";
import {
  X,
  Star,
  Calendar,
  ChefHat,
  Play,
  Download,
  ShieldCheck,
  Shield,
  Minus,
  Plus,
  Clock,
  Sparkles,
  CheckCircle2,
} from "lucide-react";
import type { SavedRecipeRecord } from "@/lib/moodbite/types";
import { getPreferences } from "@/services/storageService";
import { stripMarkdown } from "@/lib/moodbite/formatText";
import { scaleTier } from "@/lib/moodbite/culinaryScaling";
import { useTranslation } from "@/lib/i18n";

interface RecipeInspectionModalProps {
  recipe: SavedRecipeRecord;
  onClose: () => void;
  onCookAgain: (recipe: SavedRecipeRecord) => void;
  onCookAgainWithPreflight?: (recipe: SavedRecipeRecord) => void;
  onLoadIngredients: (recipe: SavedRecipeRecord) => void;
  onToggleFavorite: (id: string, isFav: boolean) => void;
}

export function RecipeInspectionModal({
  recipe,
  onClose,
  onCookAgain,
  onCookAgainWithPreflight,
  onLoadIngredients,
  onToggleFavorite,
}: RecipeInspectionModalProps) {
  const { lang, t, ti, tCuisine } = useTranslation();
  const [isFav, setIsFav] = useState(recipe.isFavorite);
  const [prefs] = useState(() => getPreferences());
  const baseServings = recipe.servings && recipe.servings > 0 ? recipe.servings : 2;
  const [targetServings, setTargetServings] = useState<number>(baseServings);

  useEffect(() => {
    setIsFav(recipe.isFavorite);
  }, [recipe.isFavorite]);

  useEffect(() => {
    if (recipe.id !== undefined) {
      setTargetServings(baseServings);
    }
  }, [recipe.id, baseServings]);

  const scaledTier = useMemo(
    () => scaleTier(recipe.tierData, targetServings, baseServings),
    [recipe.tierData, targetServings, baseServings],
  );

  const scaledRecipe = useMemo<SavedRecipeRecord>(
    () =>
      targetServings === baseServings
        ? recipe
        : {
            ...recipe,
            servings: targetServings,
            tierData: scaledTier,
          },
    [recipe, targetServings, baseServings, scaledTier],
  );

  const handleFavToggle = () => {
    const next = !isFav;
    setIsFav(next);
    onToggleFavorite(recipe.id, next);
  };

  const exec = recipe.execution || recipe.feedbackRating?.execution;
  const localizedTierName =
    recipe.selectedTier === "lazy"
      ? t.heroCard.tierLazy
      : recipe.selectedTier === "chef"
        ? t.heroCard.tierChef
        : t.heroCard.tierBasic;
  const dateLocale = lang === "ru" ? "ru-RU" : lang === "de" ? "de-DE" : undefined;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={recipe.dishTitle}
      className="absolute inset-0 z-50 flex flex-col overflow-hidden bg-background pt-[max(1.25rem,env(safe-area-inset-top))]"
    >
      <div className="shrink-0 px-6 pb-4 flex items-center justify-between">
        <button
          type="button"
          onClick={onClose}
          aria-label={t.history.closeRecipeDetailsAria}
          className="rounded-full bg-secondary p-2 text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
        >
          <X size={24} />
        </button>
        <button
          type="button"
          onClick={handleFavToggle}
          aria-label={isFav ? t.history.removeFromFavoritesAria : t.history.addToFavoritesAria}
          className={`rounded-full p-2 transition-colors cursor-pointer ${
            isFav ? "text-amber-500 bg-amber-500/10" : "text-muted-foreground bg-secondary"
          }`}
        >
          <Star size={24} fill={isFav ? "currentColor" : "none"} />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-6 pb-6">
        {(recipe.userCategories.length > 0 || recipe.cuisineTag || recipe.archetype) && (
          <div className="mb-3 flex flex-wrap gap-1.5">
            {recipe.cuisineTag && (
              <span className="rounded-md bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {tCuisine(recipe.cuisineTag)}
              </span>
            )}
            {recipe.archetype && (
              <span className="rounded-md bg-secondary px-2 py-0.5 text-xs font-semibold capitalize text-muted-foreground">
                {recipe.archetype}
              </span>
            )}
            {recipe.userCategories.map((cat) => (
              <span
                key={cat}
                className="rounded-md bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary"
              >
                {cat}
              </span>
            ))}
          </div>
        )}

        <h1 className="mb-2 font-display text-3xl font-bold leading-tight">{recipe.dishTitle}</h1>

        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-sm font-medium text-muted-foreground">
            <span className="flex items-center gap-1">
              <Calendar size={15} />
              {new Date(recipe.dateCooked).toLocaleDateString(dateLocale)}
            </span>
            <span className="flex items-center gap-1 capitalize">
              <ChefHat size={15} />
              {t.history.selectedTierLabel.replace("{tier}", localizedTierName)}
            </span>
            {scaledTier.timeMinutes && (
              <span className="flex items-center gap-1">
                <Clock size={15} />
                {scaledTier.timeMinutes} {t.common.min}
              </span>
            )}
          </div>

          {/* Interactive Servings Scaler */}
          <div className="flex items-center gap-1.5 rounded-xl border border-border/70 bg-secondary/50 px-2 py-1">
            <button
              type="button"
              onClick={() => setTargetServings((s) => Math.max(1, s - 1))}
              disabled={targetServings <= 1}
              aria-label={t.history.decreaseServingsAria}
              className="flex h-6 w-6 items-center justify-center rounded-lg bg-background text-foreground shadow-2xs transition-colors hover:bg-muted disabled:opacity-40 cursor-pointer"
            >
              <Minus size={13} />
            </button>
            <span className="min-w-[4.75rem] text-center text-xs font-bold text-foreground">
              {targetServings}{" "}
              {targetServings === 1 ? t.history.servingSingular : t.history.servingsPlural}
            </span>
            <button
              type="button"
              onClick={() => setTargetServings((s) => Math.min(8, s + 1))}
              disabled={targetServings >= 8}
              aria-label={t.history.increaseServingsAria}
              className="flex h-6 w-6 items-center justify-center rounded-lg bg-background text-foreground shadow-2xs transition-colors hover:bg-muted disabled:opacity-40 cursor-pointer"
            >
              <Plus size={13} />
            </button>
          </div>
        </div>

        {/* Rescue Score & Kitchen Execution Note */}
        {exec && (
          <div className="mb-6 rounded-xl border border-border bg-secondary/30 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                <ShieldCheck size={16} className="text-primary" />
                {t.history.kitchenRescueScore}
              </span>
              <span
                className={`text-xs font-bold px-2.5 py-0.5 rounded-full border flex items-center gap-1 ${
                  exec.rescueScore >= 85
                    ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-400"
                    : exec.rescueScore >= 70
                      ? "bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-400"
                      : "bg-rose-500/10 border-rose-500/20 text-rose-700 dark:text-rose-400"
                }`}
              >
                <Shield size={11} className="shrink-0" />
                <span>{exec.rescueScore}/100</span>
              </span>
            </div>
            {exec.sosTriggers && exec.sosTriggers.length > 0 && (
              <p className="text-[11px] text-muted-foreground">
                {t.history.salvagedIssuesPrefix}{" "}
                <span className="font-semibold text-foreground">{exec.sosTriggers.join(", ")}</span>
              </p>
            )}
            {exec.savedLesson && (
              <div className="rounded-lg bg-background/80 border border-border/60 p-2 text-xs text-foreground/90">
                <span className="font-bold text-primary mr-1">{t.history.kitchenNotePrefix}</span>
                <span>"{exec.savedLesson}"</span>
              </div>
            )}
          </div>
        )}

        {prefs.showNutrition && scaledTier.nutrition && (
          <div className="mb-6">
            <div className="grid grid-cols-4 divide-x divide-border/60 rounded-xl bg-secondary/50 border border-border/60 py-2.5 text-center text-foreground shadow-2xs">
              <div className="flex flex-col items-center justify-center px-1">
                <span className="text-xs font-bold font-mono">
                  ~{scaledTier.nutrition.calories}
                </span>
                <span className="text-[9px] uppercase tracking-wider text-muted-foreground mt-0.5">
                  {t.history.kcalUnit}
                </span>
              </div>
              <div className="flex flex-col items-center justify-center px-1">
                <span className="text-xs font-bold font-mono">
                  {scaledTier.nutrition.proteinG}g
                </span>
                <span className="text-[9px] uppercase tracking-wider text-muted-foreground mt-0.5">
                  {t.history.proteinMacro}
                </span>
              </div>
              <div className="flex flex-col items-center justify-center px-1">
                <span className="text-xs font-bold font-mono">{scaledTier.nutrition.carbsG}g</span>
                <span className="text-[9px] uppercase tracking-wider text-muted-foreground mt-0.5">
                  {t.history.carbsMacro}
                </span>
              </div>
              <div className="flex flex-col items-center justify-center px-1">
                <span className="text-xs font-bold font-mono">{scaledTier.nutrition.fatG}g</span>
                <span className="text-[9px] uppercase tracking-wider text-muted-foreground mt-0.5">
                  {t.history.fatMacro}
                </span>
              </div>
            </div>
            <p className="mt-1.5 text-[10px] text-center text-muted-foreground/75 leading-tight">
              {t.history.approxEstimatesNote}
            </p>
          </div>
        )}

        <section className="mb-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display text-xl font-bold">{t.history.ingredientsHeading}</h2>
            {targetServings !== baseServings && (
              <button
                type="button"
                onClick={() => setTargetServings(baseServings)}
                className="text-xs font-semibold text-primary hover:underline cursor-pointer"
              >
                {t.history.resetToServings.replace("{count}", String(baseServings))}
              </button>
            )}
          </div>
          <ul className="space-y-3">
            {scaledTier.ingredients.map((ing, i) => (
              <li
                key={i}
                className="flex justify-between items-center border-b border-border/50 pb-2"
              >
                <span className="text-foreground">{ti(stripMarkdown(ing.name))}</span>
                <span className="font-semibold text-muted-foreground">
                  {stripMarkdown(ing.amount)}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {scaledTier.steps && scaledTier.steps.length > 0 && (
          <section className="mb-2">
            <h2 className="mb-3 font-display text-xl font-bold">{t.history.cookingStepsHeading}</h2>
            <ol className="space-y-3">
              {scaledTier.steps.map((step, idx) => (
                <li
                  key={step.stepNumber || idx}
                  className="rounded-xl border border-border/60 bg-secondary/20 p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-primary">
                      {t.history.stepNumberHeading.replace(
                        "{step}",
                        String(step.stepNumber || idx + 1),
                      )}
                    </span>
                    {step.timerSeconds && step.timerSeconds > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-secondary px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                        <Clock size={11} />
                        {step.timerSeconds >= 60
                          ? `${Math.round(step.timerSeconds / 60)} ${t.common.min}`
                          : `${step.timerSeconds} ${t.history.secShort}`}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-sm text-foreground leading-relaxed">
                    {stripMarkdown(step.instruction)}
                  </p>
                  {step.sensoryCue?.cueText && (
                    <p className="flex items-center gap-1.5 text-xs text-muted-foreground pt-0.5">
                      <Sparkles size={12} className="text-amber-500 shrink-0" />
                      <span>{step.sensoryCue.cueText}</span>
                    </p>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>

      <div className="shrink-0 border-t border-border/60 bg-background px-6 pt-3.5 pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col gap-2.5">
        <div className="flex gap-2">
          {onCookAgainWithPreflight && (
            <button
              type="button"
              onClick={() => onCookAgainWithPreflight(scaledRecipe)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-primary/30 bg-secondary py-3.5 font-display text-sm font-semibold text-primary transition-colors hover:bg-secondary/80 cursor-pointer"
            >
              <CheckCircle2 size={17} />
              {t.history.preflightCheckBtn}
            </button>
          )}
          <button
            type="button"
            onClick={() => onCookAgain(scaledRecipe)}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-primary py-3.5 font-display text-base font-semibold text-primary-foreground shadow-lg transition-colors hover:bg-primary/90 cursor-pointer"
          >
            {t.history.cookThisAgainBtn}
            <Play size={18} fill="currentColor" />
          </button>
        </div>
        <button
          type="button"
          onClick={() => onLoadIngredients(scaledRecipe)}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-secondary py-2.5 text-sm font-semibold text-secondary-foreground transition-colors hover:bg-secondary/80 cursor-pointer"
        >
          {t.history.addIngredientsToFridgeBtn}
          <Download size={16} />
        </button>
      </div>
    </div>
  );
}
