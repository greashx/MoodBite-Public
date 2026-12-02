import { useEffect } from "react";
import { Sparkles, X, ChevronRight, ShoppingBag, Clock } from "lucide-react";
import { triggerLightHaptic } from "@/lib/native/haptics";
import { useTranslation } from "@/lib/i18n";
import { STARTER_KITS, type StarterKit } from "./starterKits";

export type { StarterKit };

interface StarterKitModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectKit: (kit: StarterKit) => void;
}

export function StarterKitModal({ isOpen, onClose, onSelectKit }: StarterKitModalProps) {
  const { t, ti } = useTranslation();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.pantry.starterKitTitle}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-background/80 p-0 sm:p-4 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div className="w-full max-w-md rounded-t-3xl sm:rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-2xl animate-in slide-in-from-bottom-5 duration-200 flex flex-col max-h-[90dvh]">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-border/40">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <ShoppingBag size={18} />
            </div>
            <div>
              <h2 className="font-display text-base sm:text-lg font-bold text-foreground">
                {t.pantry.starterKitTitle}
              </h2>
              <p className="text-[11px] text-muted-foreground">{t.pantry.starterKitSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.common.close}
            className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Kits List */}
        <div className="flex-1 overflow-y-auto no-scrollbar py-3 space-y-2.5">
          {STARTER_KITS.map((kit) => {
            const localizedTitle =
              kit.id === "college_dorm"
                ? t.pantry.kitDormTitle
                : kit.id === "family_weeknight"
                  ? t.pantry.kitFamilyTitle
                  : kit.id === "minimalist_italian"
                    ? t.pantry.kitItalianTitle
                    : kit.id === "high_protein"
                      ? t.pantry.kitProteinTitle
                      : kit.title;

            const localizedTagline =
              kit.id === "college_dorm"
                ? t.pantry.kitDormTagline
                : kit.id === "family_weeknight"
                  ? t.pantry.kitFamilyTagline
                  : kit.id === "minimalist_italian"
                    ? t.pantry.kitItalianTagline
                    : kit.id === "high_protein"
                      ? t.pantry.kitProteinTagline
                      : kit.tagline;

            const localizedPrepTime = kit.prepTime.replace(/\bmins?\b/gi, t.common.min);

            return (
              <button
                key={kit.id}
                type="button"
                onClick={() => {
                  triggerLightHaptic();
                  onSelectKit(kit);
                }}
                className="w-full text-left p-3.5 rounded-2xl border border-border/70 bg-card hover:bg-muted/50 hover:border-primary/40 transition-all flex items-start justify-between gap-3 group active:scale-[0.99] shadow-xs"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <span className="text-2xl mt-0.5 shrink-0">{kit.emoji}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <h3 className="text-xs sm:text-sm font-bold text-foreground group-hover:text-primary transition-colors break-words min-w-0">
                        {localizedTitle}
                      </h3>
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-muted-foreground bg-secondary px-1.5 py-0.5 rounded-md shrink-0">
                        <Clock size={10} />
                        {localizedPrepTime}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-0.5 break-words">
                      {localizedTagline}
                    </p>
                    <div className="flex flex-wrap gap-1 mt-2">
                      {kit.items.map((item, idx) => (
                        <span
                          key={idx}
                          className="text-[10px] bg-secondary/80 text-secondary-foreground px-2 py-0.5 rounded-full font-medium"
                        >
                          {ti(item.name)}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
                <ChevronRight
                  size={18}
                  className="text-muted-foreground group-hover:text-primary shrink-0 mt-2 transition-transform group-hover:translate-x-0.5"
                />
              </button>
            );
          })}
        </div>

        {/* Footer */}
        <div className="pt-2 border-t border-border/40 text-center">
          <button
            type="button"
            onClick={onClose}
            className="text-xs text-muted-foreground hover:text-foreground font-medium py-1.5 transition-colors"
          >
            {t.pantry.scratchBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
