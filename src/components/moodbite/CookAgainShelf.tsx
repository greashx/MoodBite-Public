import React from "react";
import {
  Play,
  Eye,
  Clock,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  Star,
  RotateCcw,
} from "lucide-react";
import type { CookAgainCandidate } from "@/lib/moodbite/retentionEngine";
import type { SavedRecipeRecord } from "@/lib/moodbite/types";
import { useTranslation } from "@/lib/i18n";

interface CookAgainShelfProps {
  candidates: CookAgainCandidate[];
  onCookNow: (dish: SavedRecipeRecord) => void;
  onViewRecipe: (dish: SavedRecipeRecord) => void;
}

export function CookAgainShelf({ candidates, onCookNow, onViewRecipe }: CookAgainShelfProps) {
  const { t } = useTranslation();
  if (!candidates || candidates.length === 0) return null;

  return (
    <section className="mb-6">
      <div className="flex items-center justify-between mb-2.5">
        <div className="flex items-center gap-1.5">
          <RotateCcw className="h-4 w-4 text-primary shrink-0" />
          <h2 className="font-display text-sm font-bold text-foreground">{t.wizard.cookAgain}</h2>
          <span className="text-[11px] text-muted-foreground font-normal">
            • {t.pantry.repeatFavorite}
          </span>
        </div>
        <span className="text-[11px] font-medium text-muted-foreground">
          {candidates.length}{" "}
          {candidates.length === 1 ? t.pantry.dishSingular : t.pantry.dishPlural}
        </span>
      </div>

      <div className="flex gap-3 overflow-x-auto pb-2 pt-0.5 scrollbar-none snap-x -mx-1 px-1">
        {candidates.map((c) => {
          const { dish, cookTimeMinutes, pantryReadiness, missingIngredientCount, daysAgo } = c;
          const isFav = Boolean(dish.isFavorite);

          return (
            <div
              key={dish.id || dish.dishTitle}
              className="flex flex-col justify-between min-w-[240px] max-w-[260px] snap-start rounded-2xl border border-border/50 bg-card p-3.5 shadow-xs hover:shadow-md hover:border-primary/40 transition-all"
            >
              <div>
                <div className="flex items-center justify-between gap-1 mb-2">
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      {cookTimeMinutes}
                      {t.common.min}
                    </span>
                    {pantryReadiness === "ready" && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                        <CheckCircle2 className="h-3 w-3" />
                        {t.pantry.inPantryReady}
                      </span>
                    )}
                    {pantryReadiness === "needs_items" && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/10 border border-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 dark:text-amber-400">
                        <AlertCircle className="h-3 w-3" />
                        {t.pantry.needsItems.replace("{count}", String(missingIngredientCount))}
                      </span>
                    )}
                  </div>
                  {isFav && <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400 shrink-0" />}
                </div>

                <h3
                  className="font-display text-xs font-bold text-foreground line-clamp-1 group-hover:text-primary transition-colors"
                  title={dish.dishTitle}
                >
                  {dish.dishTitle}
                </h3>

                <p className="mt-1 text-[11px] text-muted-foreground">
                  {daysAgo === 0
                    ? t.pantry.cookedToday
                    : daysAgo === 1
                      ? t.pantry.cookedYesterday
                      : t.pantry.cookedDaysAgo.replace("{days}", String(daysAgo))}
                </p>
              </div>

              <div className="mt-3.5 flex items-center gap-2 pt-2 border-t border-border/60">
                <button
                  type="button"
                  onClick={() => onCookNow(dish)}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground shadow-xs transition-all hover:bg-primary/90 active:scale-95"
                >
                  <Play className="h-3 w-3 fill-current" />
                  {t.pantry.cookNow}
                </button>
                <button
                  type="button"
                  onClick={() => onViewRecipe(dish)}
                  className="rounded-xl border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
                  title={t.pantry.viewRecipeDetails}
                  aria-label={t.pantry.viewRecipeDetails}
                >
                  <Eye className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
