import { useEffect, useState } from "react";
import {
  ChevronLeft,
  Star,
  Trash2,
  BookOpen,
  Plus,
  ShieldCheck,
  Share2,
  Calendar,
  CheckCircle2,
  RotateCcw,
} from "lucide-react";
import type { SavedRecipeRecord } from "@/lib/moodbite/types";
import { useTranslation } from "@/lib/i18n";
import type { ThreeNightPlan } from "@/lib/moodbite/fridgePlanTypes";
import { fridgePlanService } from "@/services/fridgePlanService";
import { getPreferences } from "@/services/storageService";
import {
  getWasteLedgerSummary,
  formatRescuedCurrency,
  formatRescuedWeight,
} from "@/lib/moodbite/wasteLedgerEngine";

interface HistoryViewProps {
  history: SavedRecipeRecord[];
  onClose: () => void;
  onViewRecipe: (recipe: SavedRecipeRecord) => void;
  onDeleteRecipe: (id: string) => void;
  onToggleFavorite: (id: string, isFav: boolean) => void;
  onShareRecipe?: (recipe: SavedRecipeRecord) => void;
  planHistory?: ThreeNightPlan[];
  activePlanId?: string | null | undefined;
  onViewPlan?: (plan: ThreeNightPlan) => void;
  onResumePlan?: (plan: ThreeNightPlan) => void;
  onDeletePlan?: (planId: string) => void;
  suppressEscape?: boolean;
}

export function HistoryView({
  history,
  onClose,
  onViewRecipe,
  onDeleteRecipe,
  onToggleFavorite,
  onShareRecipe,
  planHistory,
  activePlanId,
  onViewPlan,
  onResumePlan,
  onDeletePlan,
  suppressEscape = false,
}: HistoryViewProps) {
  const { lang, t } = useTranslation();
  const [viewTab, setViewTab] = useState<"recipes" | "plans">("recipes");
  const wasteSummary = getWasteLedgerSummary();
  const userPrefs = getPreferences();
  const [plans, setPlans] = useState<ThreeNightPlan[]>(
    () => planHistory || fridgePlanService.getPlanHistory(),
  );
  useEffect(() => {
    if (planHistory) {
      setPlans(planHistory);
    }
  }, [planHistory]);
  const [filter, setFilter] = useState<string>("All Recipes");
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [pendingDeleteRecipe, setPendingDeleteRecipe] = useState<SavedRecipeRecord | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (suppressEscape) return;
      if (pendingDeleteRecipe) {
        setPendingDeleteRecipe(null);
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose, pendingDeleteRecipe, suppressEscape]);

  const categories = Array.from(new Set(history.flatMap((r) => r.userCategories || [])));

  // Average Rescue Score across the last 10 completed recipes
  const recentScores = history
    .slice(0, 10)
    .map((r) => r.execution?.rescueScore ?? r.feedbackRating?.execution?.rescueScore)
    .filter((s): s is number => typeof s === "number");

  const avgScore =
    recentScores.length > 0
      ? Math.round(recentScores.reduce((a, b) => a + b, 0) / recentScores.length)
      : null;

  const handleAddCategory = () => {
    if (newCatName.trim()) {
      setFilter(newCatName.trim());
    }
    setAddingCategory(false);
    setNewCatName("");
  };

  const handleDeletePlan = (planId: string) => {
    fridgePlanService.deletePlanFromHistory(planId);
    setPlans((prev) => prev.filter((p) => p.id !== planId));
    if (onDeletePlan) onDeletePlan(planId);
  };

  const handleResumePlan = (plan: ThreeNightPlan) => {
    const restored = fridgePlanService.restorePlanFromHistory(plan.id);
    if (restored) {
      if (onResumePlan) onResumePlan(restored);
      onClose();
    }
  };

  const filteredHistory = history.filter((r) => {
    if (filter === "All Recipes") return true;
    if (filter === "Favorites") return r.isFavorite;
    return r.userCategories?.includes(filter);
  });

  const dateLocale = lang === "ru" ? "ru-RU" : lang === "de" ? "de-DE" : undefined;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.history.title}
      className="absolute inset-0 z-40 flex flex-col bg-background"
    >
      <div className="flex items-center gap-3 border-b border-border px-4 pb-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <button
          type="button"
          onClick={onClose}
          className="rounded-full bg-secondary p-2 text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
          aria-label={t.common.back}
        >
          <ChevronLeft size={20} />
        </button>
        <h2 className="flex items-center gap-2 font-display text-xl font-bold">
          <BookOpen size={20} className="text-primary" />
          {t.history.title}
        </h2>
      </div>

      {/* Top Segmented Tab Switcher */}
      <div className="flex border-b border-border bg-card/40 px-4 pt-1">
        <button
          type="button"
          onClick={() => setViewTab("recipes")}
          className={`flex items-center gap-2 pb-2.5 px-3 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
            viewTab === "recipes"
              ? "border-primary text-primary"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <BookOpen size={15} />
          <span>
            {t.history.savedRecipesTab} ({history.length})
          </span>
        </button>
        <button
          type="button"
          onClick={() => {
            setPlans(planHistory || fridgePlanService.getPlanHistory());
            setViewTab("plans");
          }}
          className={`flex items-center gap-2 pb-2.5 px-3 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
            viewTab === "plans"
              ? "border-emerald-600 text-emerald-700 dark:text-emerald-400"
              : "border-transparent text-muted-foreground hover:text-foreground"
          }`}
        >
          <Calendar size={15} />
          <span>
            {t.history.threeNightPlansTab} ({plans.length})
          </span>
        </button>
      </div>

      {viewTab === "recipes" && (
        <>
          {/* Money & Weight Rescued Ledger Banner */}
          {wasteSummary.monthMealsCount > 0 && (
            <div className="border-b border-border bg-emerald-500/8 px-4 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  🌱 {t.history.rescuedThisMonthTitle}
                </p>
                <p className="text-xs font-bold text-foreground truncate">
                  {t.history.rescuedSummarySubtext
                    .replace(
                      "{value}",
                      formatRescuedCurrency(
                        wasteSummary.monthValueSavedUsd,
                        lang,
                        userPrefs.currencyPreference || "auto",
                      ),
                    )
                    .replace("{weight}", formatRescuedWeight(wasteSummary.monthGramsRescued, lang))
                    .replace("{meals}", String(wasteSummary.monthMealsCount))}
                </p>
              </div>
              <span className="shrink-0 text-xs font-extrabold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/25">
                {formatRescuedCurrency(
                  wasteSummary.monthValueSavedUsd,
                  lang,
                  userPrefs.currencyPreference || "auto",
                )}
              </span>
            </div>
          )}

          {/* Kitchen Confidence Metric Banner */}
          <div className="border-b border-border bg-card/60 px-4 py-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary">
                  <ShieldCheck size={20} />
                </span>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    {t.history.kitchenConfidence}
                  </p>
                  <p className="text-xs font-bold text-foreground">
                    {avgScore !== null
                      ? t.history.avgExecution.replace("{score}", String(avgScore))
                      : t.history.readyForFirstCook}
                    {recentScores.length > 0 && (
                      <span className="text-[10px] text-muted-foreground font-normal ml-1.5">
                        {t.history.recentCooksCount.replace("{count}", String(recentScores.length))}
                      </span>
                    )}
                  </p>
                </div>
              </div>
              {avgScore !== null && (
                <span
                  className={`text-xs font-bold px-2.5 py-1 rounded-full border ${
                    avgScore >= 85
                      ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-700 dark:text-emerald-400"
                      : avgScore >= 70
                        ? "bg-amber-500/10 border-amber-500/20 text-amber-700 dark:text-amber-400"
                        : "bg-rose-500/10 border-rose-500/20 text-rose-700 dark:text-rose-400"
                  }`}
                >
                  🛡️ {avgScore}/100
                </span>
              )}
            </div>
          </div>

          <div className="border-b border-border p-4">
            <div className="flex gap-2 overflow-x-auto pb-2 hide-scrollbar">
              <button
                onClick={() => setFilter("All Recipes")}
                className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-semibold transition-colors cursor-pointer ${
                  filter === "All Recipes"
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary text-muted-foreground"
                }`}
              >
                {t.history.allRecipesFilter}
              </button>
              <button
                onClick={() => setFilter("Favorites")}
                className={`flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-semibold transition-colors cursor-pointer ${
                  filter === "Favorites"
                    ? "bg-amber-100 text-amber-600"
                    : "bg-secondary text-muted-foreground"
                }`}
              >
                <Star size={14} fill={filter === "Favorites" ? "currentColor" : "none"} />
                {t.history.favoritesFilter}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setFilter(cat)}
                  className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-semibold transition-colors cursor-pointer ${
                    filter === cat
                      ? "bg-primary text-primary-foreground"
                      : "bg-secondary text-muted-foreground"
                  }`}
                >
                  {cat}
                </button>
              ))}

              {addingCategory ? (
                <div className="flex items-center gap-1 whitespace-nowrap rounded-full bg-secondary px-2 py-0.5">
                  <input
                    autoFocus
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleAddCategory()}
                    onBlur={handleAddCategory}
                    className="w-24 bg-transparent text-sm font-semibold text-foreground outline-none"
                    placeholder={t.history.categoryNamePlaceholder || "Name..."}
                  />
                </div>
              ) : (
                <button
                  onClick={() => setAddingCategory(true)}
                  className="flex items-center gap-1 whitespace-nowrap rounded-full border border-dashed border-border px-3 py-1.5 text-sm font-semibold text-muted-foreground hover:bg-secondary cursor-pointer"
                >
                  <Plus size={14} />
                  {t.history.addCategory}
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
            {filteredHistory.length === 0 ? (
              <div className="mt-20 text-center text-muted-foreground">
                <BookOpen size={48} className="mx-auto mb-4 opacity-20" />
                <p>{t.history.noHistoryYet}</p>
              </div>
            ) : (
              <ul className="space-y-3">
                {filteredHistory.map((recipe) => (
                  <li
                    key={recipe.id}
                    className="group flex flex-col gap-2 rounded-xl border border-border bg-card p-4 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div
                        className="flex-1 min-w-0 cursor-pointer"
                        onClick={() => onViewRecipe(recipe)}
                      >
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <h3 className="font-bold leading-tight break-words min-w-0">
                            {recipe.dishTitle}
                          </h3>
                          {(recipe.execution?.rescueScore ??
                            recipe.feedbackRating?.execution?.rescueScore) !== undefined && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-secondary text-muted-foreground border border-border/50 shrink-0">
                              🛡️{" "}
                              {recipe.execution?.rescueScore ??
                                recipe.feedbackRating?.execution?.rescueScore}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {new Date(recipe.dateCooked).toLocaleDateString(dateLocale)} &bull;{" "}
                          <span className="capitalize">
                            {recipe.selectedTier === "lazy"
                              ? t.heroCard.tierLazy
                              : recipe.selectedTier === "basic"
                                ? t.heroCard.tierBasic
                                : t.heroCard.tierChef}
                          </span>{" "}
                          {t.history.tierUnit || "tier"}
                          {recipe.tierData.timeMinutes &&
                            ` \u2022 ${recipe.tierData.timeMinutes} ${t.common.min}`}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        {onShareRecipe && (
                          <button
                            type="button"
                            onClick={() => onShareRecipe(recipe)}
                            className="p-1.5 rounded-full text-muted-foreground hover:bg-primary/10 hover:text-primary transition-colors cursor-pointer"
                            title={t.history.shareToFeed || "Share to Community Feed"}
                            aria-label={t.history.shareToFeed || "Share to Community Feed"}
                          >
                            <Share2 size={17} />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onToggleFavorite(recipe.id, !recipe.isFavorite)}
                          aria-label={(recipe.isFavorite
                            ? t.history.unfavoriteAria
                            : t.history.starFavoriteAria
                          ).replace("{title}", recipe.dishTitle)}
                          title={(recipe.isFavorite
                            ? t.history.unfavoriteAria
                            : t.history.starFavoriteAria
                          ).replace("{title}", recipe.dishTitle)}
                          className={`p-1.5 rounded-full transition-colors cursor-pointer ${
                            recipe.isFavorite
                              ? "text-amber-500 bg-amber-500/10"
                              : "text-muted-foreground hover:bg-secondary"
                          }`}
                        >
                          <Star size={18} fill={recipe.isFavorite ? "currentColor" : "none"} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDeleteRecipe(recipe)}
                          aria-label={t.history.deleteRecipeAria.replace(
                            "{title}",
                            recipe.dishTitle,
                          )}
                          title={t.history.deleteRecipeAria.replace("{title}", recipe.dishTitle)}
                          className="p-1.5 rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors cursor-pointer"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      {viewTab === "plans" && (
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {plans.length === 0 ? (
            <div className="mt-20 text-center text-muted-foreground">
              <Calendar size={48} className="mx-auto mb-4 opacity-20 text-emerald-500" />
              <p className="font-semibold text-foreground">{t.history.noPlansYet}</p>
              <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
                {t.history.noPlansDesc}
              </p>
            </div>
          ) : (
            <ul className="space-y-3">
              {plans.map((p) => {
                const isActive =
                  (activePlanId && activePlanId === p.id) ||
                  (p.status === "in_progress" && (!activePlanId || activePlanId === p.id));
                const isCompleted =
                  p.status === "completed" || p.nights.every((n) => n.isCompleted);
                const isArchived = p.status === "archived";
                const completedCount = p.nights.filter((n) => n.isCompleted).length;

                return (
                  <li
                    key={p.id}
                    className={`group flex flex-col gap-3 rounded-2xl border p-4 shadow-xs transition-all ${
                      isActive
                        ? "border-emerald-500/40 bg-emerald-500/5 ring-1 ring-emerald-500/20"
                        : "border-border bg-card hover:border-border/80"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                              isActive
                                ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                : isCompleted
                                  ? "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30"
                                  : "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30"
                            }`}
                          >
                            {isActive
                              ? t.history.activeArcBadge
                              : isCompleted
                                ? t.history.hundredPercentDepleted
                                : t.history.archivedPlanBadge}
                          </span>
                          <span className="text-[11px] font-semibold text-muted-foreground">
                            {p.vibe || t.history.zeroWasteArc}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {t.history.createdDate.replace(
                            "{date}",
                            new Date(p.createdAt).toLocaleDateString(dateLocale),
                          )}
                          {p.archivedAt &&
                            ` • ${t.history.archivedDate.replace("{date}", new Date(p.archivedAt).toLocaleDateString(dateLocale))}`}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeletePlan(p.id)}
                        className="p-1.5 rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors cursor-pointer"
                        title={t.common.remove || "Delete"}
                        aria-label={t.common.remove || "Delete"}
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>

                    {/* Progress bar */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-foreground">
                          {t.history.dinnersCooked.replace("{completed}", String(completedCount))}
                        </span>
                        <span className="font-bold text-emerald-600 dark:text-emerald-400">
                          {t.history.percentDepleted.replace(
                            "{percent}",
                            String(p.depletionPercent),
                          )}
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 rounded-full transition-all"
                          style={{ width: `${Math.max(5, p.depletionPercent)}%` }}
                        />
                      </div>
                    </div>

                    {/* 3 Nights Mini-Stepper */}
                    <div className="space-y-1.5 pt-1 border-t border-border/50">
                      {p.nights.map((night) => (
                        <div
                          key={night.nightNumber}
                          className="flex items-center justify-between text-xs py-0.5"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            {night.isCompleted ? (
                              <CheckCircle2 size={13} className="text-emerald-500 shrink-0" />
                            ) : (
                              <span className="w-3.5 h-3.5 rounded-full border border-muted-foreground/40 text-[9px] font-bold flex items-center justify-center text-muted-foreground shrink-0">
                                {night.nightNumber}
                              </span>
                            )}
                            <span
                              className={`truncate ${
                                night.isCompleted
                                  ? "line-through text-muted-foreground"
                                  : "text-foreground font-medium"
                              }`}
                            >
                              {night.dish?.title ||
                                t.wizard.cookNight.replace("{night}", String(night.nightNumber))}
                            </span>
                          </div>
                          <span className="text-[10px] text-muted-foreground shrink-0 ml-2">
                            {night.timeMinutes}
                            {t.common.min}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 pt-2 border-t border-border/50">
                      <button
                        type="button"
                        onClick={() => onViewPlan?.(p)}
                        className="flex-1 py-1.5 px-3 rounded-xl border border-border bg-secondary/50 hover:bg-secondary text-xs font-semibold text-foreground transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <span>{t.history.viewPlan}</span>
                      </button>

                      {!isActive && (
                        <button
                          type="button"
                          onClick={() => handleResumePlan(p)}
                          className="flex-1 py-1.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-xs font-semibold text-white transition-colors flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
                        >
                          <RotateCcw size={13} />
                          <span>{isCompleted ? t.history.reopenArc : t.history.setAsActive}</span>
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {pendingDeleteRecipe && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.history.confirmDeleteRecipeTitle}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setPendingDeleteRecipe(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-border bg-card p-5 shadow-2xl space-y-4"
          >
            <h3 className="font-display text-base font-bold text-foreground">
              {t.history.confirmDeleteRecipeTitle}
            </h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {t.history.confirmDeleteRecipeBody.replace("{title}", pendingDeleteRecipe.dishTitle)}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteRecipe(null)}
                className="flex-1 rounded-xl bg-secondary py-2.5 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteRecipe(pendingDeleteRecipe.id);
                  setPendingDeleteRecipe(null);
                }}
                className="flex-1 rounded-xl bg-destructive py-2.5 text-xs font-semibold text-destructive-foreground hover:opacity-90 cursor-pointer"
              >
                {t.common.remove}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
