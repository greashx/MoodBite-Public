import { useEffect } from "react";
import { BookOpen, X } from "lucide-react";
import type { TierData } from "@/lib/moodbite/types";
import { InteractiveMeasurement } from "@/components/moodbite/InteractiveMeasurement";
import { useTranslation } from "@/lib/i18n";

export interface CookingPantryDrawerProps {
  open: boolean;
  ingredients: TierData["ingredients"];
  onClose: () => void;
}

/**
 * In-cook ingredient quantities modal for quick measurement lookup without losing step state.
 */
export function CookingPantryDrawer({ open, ingredients, onClose }: CookingPantryDrawerProps) {
  const { t, ti } = useTranslation();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.cooking.pantryRefTitle}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in"
    >
      <div className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-2xl space-y-4 max-h-[80vh] overflow-y-auto">
        <div className="w-10 h-1 bg-muted-foreground/30 rounded-full mx-auto -mt-1 mb-2 sm:hidden" />
        <div className="flex items-center justify-between border-b border-border/60 pb-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-primary/10 text-primary">
              <BookOpen size={18} />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-foreground">
                {t.cooking.pantryRefTitle}
              </h3>
              <p className="text-[11px] text-muted-foreground">{t.cooking.pantryRefSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-muted-foreground hover:text-foreground rounded-full hover:bg-secondary cursor-pointer"
            aria-label={t.cooking.closePantryRefAria}
          >
            <X size={18} />
          </button>
        </div>

        <ul className="space-y-2 text-sm max-h-[55vh] overflow-y-auto pr-1">
          {(ingredients || []).map((rawIng, idx) => {
            const ing =
              typeof rawIng === "object" && rawIng !== null
                ? rawIng
                : { name: String(rawIng), amount: "To taste" };
            const isToTaste =
              !ing.amount ||
              ing.amount.toLowerCase() === "to taste" ||
              /по вкусу|nach geschmack/i.test(ing.amount);
            return (
              <li
                key={ing.name || idx}
                className="flex justify-between items-center border-b border-border/50 pb-2 last:border-0 last:pb-0"
              >
                <span className="font-medium text-foreground">{ti(ing.name || "Ingredient")}</span>
                {isToTaste ? (
                  <span className="text-xs text-muted-foreground italic px-2 py-0.5 bg-secondary/60 rounded-full font-medium">
                    {t.common.toTaste}
                  </span>
                ) : (
                  <InteractiveMeasurement
                    text={ing.amount}
                    className="font-semibold text-xs text-primary bg-primary/10 px-2 py-0.5 rounded-full"
                  />
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
