import { useEffect } from "react";
import { Flame, LifeBuoy, Sparkles, Thermometer, Waves, X } from "lucide-react";
import type { DishConcept, TierData } from "@/lib/moodbite/types";
import { normalizeAppliance, type RecoveryProtocol } from "@/lib/moodbite/postRecoveryEngine";
import { useTranslation } from "@/lib/i18n";
import { getEquipmentTrackLabel } from "@/components/moodbite/cookingModeHelpers";

export interface SosRecoveryDrawerProps {
  open: boolean;
  activeTierData: TierData;
  dish?: DishConcept | null | undefined;
  stepIndex: number;
  onClose: () => void;
  onApplyProtocol: (protocol: RecoveryProtocol) => void;
}

/**
 * 1-Tap Kitchen SOS Recovery drawer tailored to the active cooking appliance.
 */
export function SosRecoveryDrawer({
  open,
  activeTierData,
  dish,
  stepIndex,
  onClose,
  onApplyProtocol,
}: SosRecoveryDrawerProps) {
  const { t } = useTranslation();

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const currentStepForSos = (activeTierData.steps || [])[stepIndex];
  const drawerAppliance = normalizeAppliance(
    getEquipmentTrackLabel(currentStepForSos, activeTierData, dish),
    currentStepForSos,
    activeTierData.equipment,
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.cooking.sosDrawerTitle}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-background/80 p-3 sm:p-4 backdrop-blur-sm animate-in fade-in"
    >
      <div className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto">
        <div className="w-10 h-1 bg-muted-foreground/30 rounded-full mx-auto -mt-1 mb-2 sm:hidden" />
        <div className="flex items-center justify-between border-b border-border/60 pb-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-destructive/10 text-destructive">
              <LifeBuoy size={20} />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-foreground">
                {t.cooking.sosDrawerTitle}
              </h3>
              <p className="text-[11px] text-muted-foreground">{t.cooking.sosDrawerSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-muted-foreground hover:text-foreground rounded-full hover:bg-secondary cursor-pointer active:scale-90 transition-all"
            aria-label={t.common.close}
          >
            <X size={18} />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          {/* 1. SCORCH */}
          <div className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/20 p-3.5 flex flex-col justify-between space-y-2.5">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-red-700 dark:text-red-300">
                <Flame className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                <span>
                  {drawerAppliance === "air_fryer"
                    ? t.cooking.airFryerScorchTitle
                    : drawerAppliance === "oven"
                      ? t.cooking.ovenScorchTitle
                      : t.cooking.scorchFondTitle}
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-1 leading-snug">
                {drawerAppliance === "air_fryer"
                  ? t.cooking.airFryerScorchDesc
                  : drawerAppliance === "oven"
                    ? t.cooking.ovenScorchDesc
                    : t.cooking.scorchFondDesc}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onApplyProtocol("SCORCH")}
              className="w-full py-2 px-3 rounded-xl bg-red-600 text-white font-bold text-xs hover:bg-red-700 active:scale-98 transition-all shadow-xs cursor-pointer"
            >
              {drawerAppliance === "air_fryer"
                ? t.cooking.airFryerScorchBtn
                : drawerAppliance === "oven"
                  ? t.cooking.ovenScorchBtn
                  : t.cooking.scorchFondBtn}
            </button>
          </div>

          {/* 2. BROKEN_EMULSION */}
          <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/50 dark:bg-amber-950/20 p-3.5 flex flex-col justify-between space-y-2.5">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-300">
                <Waves className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>{t.cooking.brokenEmulsionTitle}</span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-1 leading-snug">
                {drawerAppliance === "air_fryer"
                  ? t.cooking.airFryerEmulsionDesc
                  : drawerAppliance === "oven"
                    ? t.cooking.ovenEmulsionDesc
                    : t.cooking.brokenEmulsionDesc}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onApplyProtocol("BROKEN_EMULSION")}
              className="w-full py-2 px-3 rounded-xl bg-amber-600 text-white font-bold text-xs hover:bg-amber-700 active:scale-98 transition-all shadow-xs cursor-pointer"
            >
              {t.cooking.brokenEmulsionBtn}
            </button>
          </div>

          {/* 3. OVER_SALTED */}
          <div className="rounded-2xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20 p-3.5 flex flex-col justify-between space-y-2.5">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-blue-700 dark:text-blue-300">
                <Sparkles className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                <span>{t.cooking.overSaltedTitle}</span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-1 leading-snug">
                {t.cooking.overSaltedDesc}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onApplyProtocol("OVER_SALTED")}
              className="w-full py-2 px-3 rounded-xl bg-blue-600 text-white font-bold text-xs hover:bg-blue-700 active:scale-98 transition-all shadow-xs cursor-pointer"
            >
              {t.cooking.overSaltedBtn}
            </button>
          </div>

          {/* 4. UNDERCOOKED */}
          <div className="rounded-2xl border border-purple-200 dark:border-purple-900/60 bg-purple-50/50 dark:bg-purple-950/20 p-3.5 flex flex-col justify-between space-y-2.5">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-purple-700 dark:text-purple-300">
                <Thermometer className="h-4 w-4 shrink-0 text-purple-600 dark:text-purple-400" />
                <span>{t.cooking.undercookedTitle}</span>
              </div>
              <p className="text-[11px] text-muted-foreground mt-1 leading-snug">
                {drawerAppliance === "air_fryer"
                  ? t.cooking.airFryerUndercookedDesc
                  : drawerAppliance === "oven"
                    ? t.cooking.ovenUndercookedDesc
                    : t.cooking.undercookedDesc}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onApplyProtocol("UNDERCOOKED")}
              className="w-full py-2 px-3 rounded-xl bg-purple-600 text-white font-bold text-xs hover:bg-purple-700 active:scale-98 transition-all shadow-xs cursor-pointer"
            >
              {drawerAppliance === "air_fryer"
                ? t.cooking.airFryerUndercookedBtn
                : drawerAppliance === "oven"
                  ? t.cooking.ovenUndercookedBtn
                  : t.cooking.undercookedBtn}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
