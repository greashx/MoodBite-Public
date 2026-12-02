import { useEffect } from "react";
import { ShieldAlert } from "lucide-react";
import { useTranslation } from "@/lib/i18n";

export interface CookingExitConfirmModalProps {
  open: boolean;
  onCancel: () => void;
  onConfirmExit: () => void;
}

/**
 * Confirmation dialog preventing accidental exits out of an active cook session.
 */
export function CookingExitConfirmModal({
  open,
  onCancel,
  onConfirmExit,
}: CookingExitConfirmModalProps) {
  const { t } = useTranslation();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.cooking.exitConfirmTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm animate-in fade-in"
    >
      <div className="w-full max-w-sm rounded-3xl border border-border bg-card p-6 shadow-2xl">
        <h3 className="mb-2 font-display text-lg font-bold flex items-center gap-2">
          <ShieldAlert className="text-amber-500" size={20} />
          {t.cooking.exitConfirmTitle}
        </h3>
        <p className="mb-5 text-xs text-muted-foreground leading-relaxed">
          {t.cooking.exitConfirmBody}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-xl bg-secondary py-2.5 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80 active:scale-95 transition-all cursor-pointer"
          >
            {t.cooking.keepCooking}
          </button>
          <button
            type="button"
            onClick={onConfirmExit}
            className="flex-1 rounded-xl bg-destructive py-2.5 text-xs font-semibold text-destructive-foreground hover:opacity-90 active:scale-95 transition-all cursor-pointer"
          >
            {t.cooking.exitCooking}
          </button>
        </div>
      </div>
    </div>
  );
}
