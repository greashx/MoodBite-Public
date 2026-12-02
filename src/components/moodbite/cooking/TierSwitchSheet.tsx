import { useEffect } from "react";
import { Check, CheckCircle2, ChefHat, Loader2, Sparkles, Utensils, X } from "lucide-react";
import type { TierId } from "@/lib/moodbite/types";
import { useTranslation } from "@/lib/i18n";
import { triggerLightHaptic } from "@/lib/native/haptics";

export interface TierSwitchSheetProps {
  tierSelectorOpen: boolean;
  onCloseTierSelector: () => void;
  activeTierId: TierId;
  pendingTierSwitch: TierId | null;
  onSelectPendingTier: (tierId: TierId | null) => void;
  isReconstructing: boolean;
  onConfirmReconstruction: (tierId: TierId) => void;
  stepIndex: number;
  totalSteps: number;
}

/**
 * Effort-tier switcher drawer + AI remaining-step reconstruction confirmation sheet.
 */
export function TierSwitchSheet({
  tierSelectorOpen,
  onCloseTierSelector,
  activeTierId,
  pendingTierSwitch,
  onSelectPendingTier,
  isReconstructing,
  onConfirmReconstruction,
  stepIndex,
  totalSteps,
}: TierSwitchSheetProps) {
  const { t } = useTranslation();

  useEffect(() => {
    if ((!tierSelectorOpen && !pendingTierSwitch) || typeof window === "undefined") return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (pendingTierSwitch && !isReconstructing) {
        onSelectPendingTier(null);
      } else if (tierSelectorOpen) {
        onCloseTierSelector();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    tierSelectorOpen,
    pendingTierSwitch,
    isReconstructing,
    onCloseTierSelector,
    onSelectPendingTier,
  ]);

  return (
    <>
      {tierSelectorOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.cooking.tierSheetTitle}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in"
        >
          <div className="w-full max-w-sm rounded-t-3xl sm:rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-2xl space-y-4">
            <div className="w-10 h-1 bg-muted-foreground/30 rounded-full mx-auto -mt-1 mb-2 sm:hidden" />
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div>
                <h3 className="font-display text-base font-bold text-foreground">
                  {t.cooking.tierSheetTitle}
                </h3>
                <p className="text-[11px] text-muted-foreground">{t.cooking.tierSheetSubtitle}</p>
              </div>
              <button
                type="button"
                onClick={onCloseTierSelector}
                className="p-1.5 text-muted-foreground hover:text-foreground rounded-full hover:bg-secondary cursor-pointer"
                aria-label={t.cooking.closeTierSelectorAria}
              >
                <X size={18} />
              </button>
            </div>

            <div className="space-y-2">
              {(["lazy", "basic", "chef"] as const).map((tId) => {
                const isCurrent = activeTierId === tId;
                return (
                  <button
                    key={tId}
                    type="button"
                    onClick={() => {
                      onCloseTierSelector();
                      if (tId === activeTierId) return;
                      void triggerLightHaptic();
                      onSelectPendingTier(tId);
                    }}
                    className={`w-full flex items-center justify-between p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                      isCurrent
                        ? "border-primary bg-primary/10 text-primary font-bold shadow-xs ring-1 ring-primary/30"
                        : "border-border/80 bg-secondary/30 text-foreground hover:bg-secondary/60"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold capitalize flex items-center gap-1.5">
                          {tId === "lazy" ? (
                            <>
                              <Sparkles size={14} className="text-emerald-600" />
                              <span>{t.cooking.effortlessMode || "Effortless Mode"}</span>
                            </>
                          ) : tId === "basic" ? (
                            <>
                              <Utensils size={14} className="text-primary" />
                              <span>{t.cooking.balancedMode || "Balanced Mode"}</span>
                            </>
                          ) : (
                            <>
                              <ChefHat size={14} className="text-amber-600" />
                              <span>{t.cooking.craftedMode || "Crafted Mode"}</span>
                            </>
                          )}
                        </span>
                        {isCurrent && (
                          <span className="text-[10px] bg-primary text-primary-foreground px-2 py-0.5 rounded-full font-bold">
                            {t.cooking.activeBadge || "Active"}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {tId === "lazy"
                          ? t.cooking.lazyModeDesc
                          : tId === "basic"
                            ? t.cooking.basicModeDesc
                            : t.cooking.chefModeDesc}
                      </p>
                    </div>
                    {isCurrent && <Check size={18} className="text-primary shrink-0 ml-2" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {pendingTierSwitch && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in duration-200"
        >
          <div className="w-full max-w-sm sm:max-w-md rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-2xl animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200">
            <div className="w-10 h-1 bg-muted-foreground/30 rounded-full mx-auto -mt-1 mb-3 sm:hidden" />
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/10 text-primary shrink-0">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-base sm:text-lg font-bold text-foreground">
                    {t.cooking.switchTierTitle.replace(
                      "{tier}",
                      pendingTierSwitch === "lazy"
                        ? t.heroCard.tierLazy
                        : pendingTierSwitch === "chef"
                          ? t.heroCard.tierChef
                          : t.heroCard.tierBasic,
                    )}
                  </h3>
                  <span className="text-[11px] font-semibold text-primary">
                    {t.cooking.reconstructTitle}
                  </span>
                </div>
              </div>
              {!isReconstructing && (
                <button
                  type="button"
                  onClick={() => onSelectPendingTier(null)}
                  className="rounded-full p-1 text-muted-foreground hover:bg-muted transition-colors cursor-pointer shrink-0 active:scale-90"
                  aria-label={t.common.cancel}
                >
                  <X size={18} />
                </button>
              )}
            </div>

            <div className="space-y-2.5 mb-5">
              <p className="text-xs text-muted-foreground leading-relaxed">
                {t.cooking.reconstructStepProgress
                  .replace("{current}", String(stepIndex + 1))
                  .replace("{total}", String(totalSteps))
                  .replace("{completed}", String(stepIndex))}
              </p>

              <div className="rounded-2xl border border-primary/20 bg-primary/5 p-3.5 space-y-1.5 text-xs text-foreground">
                <div className="font-bold text-primary flex items-center gap-1.5">
                  <span>
                    {pendingTierSwitch === "lazy"
                      ? t.cooking.reconstructLazyTitle
                      : pendingTierSwitch === "chef"
                        ? t.cooking.reconstructChefTitle
                        : t.cooking.reconstructBasicTitle}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground leading-snug">
                  {pendingTierSwitch === "lazy"
                    ? t.cooking.reconstructLazyDesc.replace("{step}", String(stepIndex + 1))
                    : pendingTierSwitch === "chef"
                      ? t.cooking.reconstructChefDesc.replace("{step}", String(stepIndex + 1))
                      : t.cooking.reconstructBasicDesc.replace("{step}", String(stepIndex + 1))}
                </p>
              </div>

              <div className="flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>{t.cooking.reconstructSafetyNotice}</span>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={isReconstructing}
                onClick={() => onSelectPendingTier(null)}
                className="flex-1 rounded-xl bg-secondary py-2.5 text-xs font-bold text-secondary-foreground hover:bg-secondary/80 disabled:opacity-50 cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                disabled={isReconstructing}
                onClick={() => onConfirmReconstruction(pendingTierSwitch)}
                className="flex-2 flex items-center justify-center gap-2 rounded-xl bg-primary py-2.5 px-4 text-xs font-bold text-primary-foreground hover:opacity-90 shadow-sm active:scale-98 disabled:opacity-75 cursor-pointer"
              >
                {isReconstructing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin shrink-0" />
                    <span className="truncate">{t.cooking.reconstructingAction}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4 shrink-0" />
                    <span>{t.cooking.reconstructAction}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
