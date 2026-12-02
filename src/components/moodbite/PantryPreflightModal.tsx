import { useState, useEffect } from "react";
import {
  X,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  ArrowRight,
  RefreshCw,
  Trash2,
  Check,
  ChevronDown,
  Info,
  Zap,
  Edit3,
} from "lucide-react";
import type { DishConcept, PantryItem, TierId, VerifiedIngredient } from "@/lib/moodbite/types";
import {
  getPreflightChecklist,
  resolveSubstituteInDish,
  dropNonCriticalAccentInDish,
  auditAllergensInDish,
  getHardGateStatus,
  getCulinaryMetadata,
  getSubstituteSuggestions,
  isQuantityUncertain,
  getAssumedStaplesStrictnessInfo,
  STRICT_STAPLES_WHITELIST,
  cleanName,
  type SubstituteSuggestion,
} from "@/lib/moodbite/pantryPreflightEngine";
import { recordPreflightCheckEvent } from "@/lib/moodbite/telemetry";
import { stripMarkdown } from "@/lib/moodbite/formatText";
import { useI18n } from "@/lib/i18n";

export interface PantryPreflightModalProps {
  isOpen: boolean;
  dish: DishConcept;
  pantry: PantryItem[];
  tierId: TierId;
  strictness: import("@/lib/moodbite/types").StrictnessLevel;
  onClose: () => void;
  onConfirmStartCooking: (updatedDish: DishConcept) => void;
  onRegenerateDish?: () => void;
  onDishUpdated: (updatedDish: DishConcept) => void;
  userAllergens?: string[];
}

function cleanNoticeText(text: string): string {
  if (!text) return "";
  return stripMarkdown(text)
    .replace(/\[\s*([^\]]+?)\s*\]/g, "$1")
    .replace(/[[\]]/g, "")
    .trim();
}

export function PantryPreflightModal({
  isOpen,
  dish,
  pantry,
  tierId,
  strictness,
  onClose,
  onConfirmStartCooking,
  onRegenerateDish,
  onDishUpdated,
  userAllergens = [],
}: PantryPreflightModalProps) {
  const { t, ti, tPreset } = useI18n();
  const [activeSubstituteDropdown, setActiveSubstituteDropdown] = useState<string | null>(null);
  const [appliedActions, setAppliedActions] = useState<("SUBSTITUTE" | "DROP" | "REGENERATE")[]>(
    [],
  );
  const [showMissingAlarm, setShowMissingAlarm] = useState(false);
  const [showAllergenDialog, setShowAllergenDialog] = useState(false);
  const [editingPortionFor, setEditingPortionFor] = useState<string | null>(null);
  const [customPortionText, setCustomPortionText] = useState("");
  const initialStatusRef = useState(() => dish.preflight?.status || "PASS")[0];

  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    const prevOverflow = typeof document !== "undefined" ? document.body.style.overflow : "";
    if (typeof document !== "undefined") {
      document.body.style.overflow = "hidden";
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (showAllergenDialog) {
        setShowAllergenDialog(false);
        return;
      }
      if (showMissingAlarm) {
        setShowMissingAlarm(false);
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (typeof document !== "undefined") {
        document.body.style.overflow = prevOverflow;
      }
    };
  }, [isOpen, showAllergenDialog, showMissingAlarm, onClose]);

  if (!isOpen) return null;

  const checklist = getPreflightChecklist(dish, tierId, pantry);
  const allergenAudit = auditAllergensInDish(dish, userAllergens);
  const hardGateResult = getHardGateStatus(dish, tierId, pantry, strictness, userAllergens);
  const strictnessInfo = getAssumedStaplesStrictnessInfo(strictness);

  const getLocalizedGateInfo = () => {
    switch (hardGateResult.gate) {
      case "READY":
        return {
          gateText: t.preflight.gateReady,
          headline: t.preflight.headlineAllConfirmed,
          detail: t.preflight.detailAllConfirmed,
        };
      case "CONDITIONAL":
        return {
          gateText: t.preflight.gateConditional,
          headline:
            checklist.missingRequired.length > 0
              ? t.preflight.headlineSafeSubs
              : t.preflight.headlineOptionalMissing,
          detail:
            checklist.missingRequired.length > 0
              ? t.preflight.detailSafeSubs
              : t.preflight.detailOptionalMissing.replace(
                  "{count}",
                  String(checklist.optionalAccents.length),
                ),
        };
      case "BLOCKED":
      default:
        if (hardGateResult.isAllergenHazard) {
          return {
            gateText: t.preflight.gateBlocked,
            headline: t.preflight.headlineAllergenBlock,
            detail: hardGateResult.detail,
          };
        }
        if (/Expired Cooked Rollover/i.test(hardGateResult.headline)) {
          return {
            gateText: t.preflight.gateBlocked,
            headline: t.preflight.headlineExpiredRollover,
            detail: t.preflight.detailExpiredRollover,
          };
        }
        if (strictness === "strict") {
          return {
            gateText: t.preflight.gateBlocked,
            headline: t.preflight.headlineStrictMissing,
            detail: t.preflight.detailStrictMissing.replace(
              "{count}",
              String(checklist.missingRequired.length),
            ),
          };
        }
        return {
          gateText: t.preflight.gateBlocked,
          headline: t.preflight.headlineMissingRequired,
          detail: t.preflight.detailMissingRequired.replace(
            "{count}",
            String(checklist.missingRequired.length),
          ),
        };
    }
  };

  const localizedGateInfo = getLocalizedGateInfo();

  const isAllergenHazard = !allergenAudit.safe || Boolean(hardGateResult.isAllergenHazard);
  const offendingIngredients =
    allergenAudit.offendingIngredients && allergenAudit.offendingIngredients.length > 0
      ? allergenAudit.offendingIngredients
      : hardGateResult.offendingIngredients || [];

  const handleApplySubstitute = (oldIngredient: string, sub: SubstituteSuggestion) => {
    const updated = resolveSubstituteInDish(dish, oldIngredient, sub.name);
    setAppliedActions((prev) => [...prev, "SUBSTITUTE"]);
    setActiveSubstituteDropdown(null);
    onDishUpdated(updated);
  };

  const handleDropAccent = (accentName: string) => {
    const updated = dropNonCriticalAccentInDish(dish, accentName);
    setAppliedActions((prev) => [...prev, "DROP"]);
    onDishUpdated(updated);
  };

  const handleRemoveOffendingIngredient = (ingredientName: string) => {
    const updated = dropNonCriticalAccentInDish(dish, ingredientName);
    setAppliedActions((prev) => [...prev, "DROP"]);
    onDishUpdated(updated);
  };

  const handleSubstituteOffendingIngredient = (ingredientName: string, subName: string) => {
    const updated = resolveSubstituteInDish(dish, ingredientName, subName);
    setAppliedActions((prev) => [...prev, "SUBSTITUTE"]);
    onDishUpdated(updated);
  };

  const handleUpdatePortion = (ingredientName: string, newAmount: string) => {
    if (!newAmount.trim()) return;
    const cleanTarget = cleanName(ingredientName);
    const updatedDish: DishConcept = JSON.parse(JSON.stringify(dish));
    const tierKeys: (keyof DishConcept["tiers"])[] = ["lazy", "basic", "chef"];

    for (const k of tierKeys) {
      const tier = updatedDish.tiers?.[k];
      if (!tier) continue;
      for (const ing of tier.ingredients || []) {
        if (!ing) continue;
        if (cleanName(ing.name) === cleanTarget) {
          ing.amount = newAmount.trim();
          ing.portionConfirmed = true;
        }
      }
    }

    onDishUpdated(updatedDish);
    setEditingPortionFor(null);
    setCustomPortionText("");
  };

  const handleApplyAllPantrySubstitutes = () => {
    let updatedDish = dish;
    for (const item of hardGateResult.missingItemsWithPantrySubs) {
      updatedDish = resolveSubstituteInDish(updatedDish, item.missingName, item.substitute.name);
    }
    setAppliedActions((prev) => [...prev, "SUBSTITUTE"]);
    setActiveSubstituteDropdown(null);
    onDishUpdated(updatedDish);
  };

  const handleRegenerate = () => {
    setAppliedActions((prev) => [...prev, "REGENERATE"]);
    recordPreflightCheckEvent({
      dishId: dish.id || dish.title,
      strictness,
      initialStatus: initialStatusRef,
      hadMissingRequired: checklist.missingRequired.length > 0,
      missingRequiredCount: checklist.missingRequired.length,
      actionsApplied: [...appliedActions, "REGENERATE"],
      passedFirstPass: false,
      blockedByStrictMode: initialStatusRef === "BLOCKED" && strictness === "strict",
      hadSubstitutionOverride: appliedActions.includes("SUBSTITUTE"),
      droppedOffDueToMissing: true,
      timestamp: Date.now(),
    });
    onClose();
    if (onRegenerateDish) {
      onRegenerateDish();
    }
  };

  const handleProceed = (force: boolean = false) => {
    // HARD LOCK: Never allow cooking if an allergen hazard is detected
    if (isAllergenHazard) {
      setShowAllergenDialog(true);
      return;
    }

    if (hardGateResult.gate === "BLOCKED" && !force) {
      setShowMissingAlarm(true);
      return;
    }

    const passedFirstPass =
      appliedActions.length === 0 &&
      checklist.missingRequired.length === 0 &&
      initialStatusRef === "PASS";

    recordPreflightCheckEvent({
      dishId: dish.id || dish.title,
      strictness,
      initialStatus: initialStatusRef,
      hadMissingRequired: checklist.missingRequired.length > 0,
      missingRequiredCount: checklist.missingRequired.length,
      actionsApplied: appliedActions,
      passedFirstPass,
      blockedByStrictMode: hardGateResult.gate === "BLOCKED",
      hadSubstitutionOverride: appliedActions.includes("SUBSTITUTE"),
      droppedOffDueToMissing: false,
      timestamp: Date.now(),
    });

    onConfirmStartCooking(dish);
  };

  const handleProceedClick = () => {
    if (isAllergenHazard) {
      setShowAllergenDialog(true);
      return;
    }
    if (checklist.missingRequired.length > 0) {
      setShowMissingAlarm(true);
    } else {
      handleProceed(false);
    }
  };

  const handleProceedAnyway = () => {
    if (isAllergenHazard) {
      setShowAllergenDialog(true);
      return;
    }
    setShowMissingAlarm(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.preflight.modalTitle}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] animate-in fade-in duration-200"
    >
      <div className="w-full max-w-2xl rounded-3xl border border-border bg-card p-4 sm:p-6 shadow-2xl animate-in zoom-in-95 duration-150 max-h-[90dvh] flex flex-col overflow-hidden">
        {/* Modal Header with Hard Status Gate Badge */}
        <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-border/60 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl font-bold shadow-sm ${
                hardGateResult.gate === "READY"
                  ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                  : hardGateResult.gate === "CONDITIONAL"
                    ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                    : "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300"
              }`}
            >
              {hardGateResult.gate === "READY" ? (
                <CheckCircle2 size={22} />
              ) : hardGateResult.gate === "CONDITIONAL" ? (
                <AlertTriangle size={22} />
              ) : (
                <ShieldAlert size={22} />
              )}
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-bold text-foreground leading-tight">
                {t.preflight.modalTitle}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5 leading-snug">
                {t.preflight.modalSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.preflight.closeAria}
            className="rounded-full p-2 text-muted-foreground hover:bg-secondary transition-colors shrink-0"
          >
            <X size={20} />
          </button>
        </div>

        {/* Unified Scrollable Trust Contract Layout (Status Gate + Three-Card Checklist) */}
        <div className="flex-1 min-h-0 overflow-y-auto py-3.5 space-y-3.5 pr-1">
          {/* Hard Status Gate Banner (Scrolls cleanly with cards to prevent mid-card clipping) */}
          <div
            className={`p-3.5 sm:p-4 rounded-2xl border transition-all ${
              hardGateResult.gate === "READY"
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-950 dark:text-emerald-200"
                : hardGateResult.gate === "CONDITIONAL"
                  ? "bg-amber-500/10 border-amber-500/30 text-amber-950 dark:text-amber-300"
                  : "bg-red-500/10 border-red-500/30 text-red-950 dark:text-red-200"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-xl font-bold flex-shrink-0 mt-0.5 ${
                    hardGateResult.gate === "READY"
                      ? "bg-emerald-500/20 text-emerald-600 dark:text-emerald-300"
                      : hardGateResult.gate === "CONDITIONAL"
                        ? "bg-amber-500/20 text-amber-600 dark:text-amber-300"
                        : "bg-red-500/20 text-red-600 dark:text-red-300"
                  }`}
                >
                  {hardGateResult.gate === "READY" ? (
                    <CheckCircle2 size={18} />
                  ) : hardGateResult.gate === "CONDITIONAL" ? (
                    <AlertTriangle size={18} />
                  ) : (
                    <ShieldAlert size={18} />
                  )}
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase border border-border/60 bg-background/80 whitespace-nowrap shrink-0">
                      <span
                        className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                          hardGateResult.gate === "READY"
                            ? "bg-emerald-600"
                            : hardGateResult.gate === "CONDITIONAL"
                              ? "bg-amber-600"
                              : "bg-red-600"
                        }`}
                      />
                      <span>{localizedGateInfo.gateText}</span>
                    </span>
                    <span className="text-xs font-semibold text-foreground/85 leading-snug">
                      &bull; {localizedGateInfo.headline}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1 leading-snug">
                    {localizedGateInfo.detail}
                  </p>
                </div>
              </div>
              <div className="text-right flex-shrink-0 hidden sm:block">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                  {t.preflight.contractMatch}
                </span>
                <span className="text-xs font-bold text-foreground">
                  {checklist.have.length + checklist.assumedStaples.length} /{" "}
                  {checklist.have.length +
                    checklist.assumedStaples.length +
                    checklist.missingRequired.length +
                    checklist.optionalAccents.length}{" "}
                  items
                </span>
              </div>
            </div>
          </div>

          {/* Allergen Warning Banner */}
          {isAllergenHazard && (
            <div className="p-3.5 rounded-2xl text-xs border bg-destructive/15 text-destructive border-destructive/40 leading-relaxed shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <strong className="font-bold text-sm flex items-center gap-1.5 text-destructive">
                    <ShieldAlert size={16} className="shrink-0" />
                    <span>{t.preflight.allergenHardLockBanner}</span>
                  </strong>
                  <p className="text-xs text-destructive/90">
                    {allergenAudit.violations.join(". ")}
                  </p>
                  <p className="text-[11px] text-destructive/80 font-medium">
                    {t.preflight.allergenHardLockDesc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAllergenDialog(true)}
                  className="px-3 py-1.5 text-xs font-bold rounded-xl bg-destructive text-destructive-foreground hover:bg-destructive/90 shrink-0 shadow-sm"
                >
                  {t.preflight.resolveBtn}
                </button>
              </div>
            </div>
          )}

          {/* CARD 1: YOU HAVE */}
          <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-3.5 sm:p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 size={16} />
                </span>
                <div className="min-w-0">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-900 dark:text-emerald-300">
                    {t.preflight.confirmedTitle.replace("{count}", String(checklist.have.length))}
                  </h3>
                  <p className="text-[11px] text-muted-foreground leading-tight mt-0.5">
                    {t.preflight.confirmedSubtitle}
                  </p>
                </div>
              </div>
              <span className="text-[10px] bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 px-2.5 py-0.5 rounded-full font-bold whitespace-nowrap shrink-0">
                {t.preflight.verifiedBadge}
              </span>
            </div>

            <div className="space-y-2">
              {checklist.have.map((ing) => {
                const displayName = ti(
                  stripMarkdown(ing.name)
                    .replace(/[\n\r]+/g, " ")
                    .trim(),
                );
                const displayAmount = stripMarkdown(ing.amount || "")
                  .replace(/[\n\r]+/g, " ")
                  .trim();
                const uncertain = isQuantityUncertain(ing, pantry);
                const isEditing = editingPortionFor === ing.name;

                return (
                  <div
                    key={ing.name}
                    className="rounded-xl border border-border/70 bg-card p-2.5 text-xs transition-colors shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-[7.5rem] flex-1">
                        <Check size={14} className="text-emerald-600 flex-shrink-0" />
                        <span className="font-bold text-foreground truncate">{displayName}</span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {uncertain ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPortionFor(isEditing ? null : ing.name);
                              setCustomPortionText(
                                displayAmount && displayAmount !== "To taste" ? displayAmount : "",
                              );
                            }}
                            title={
                              t.preflight.quantityUncertainTitle ||
                              "Quantity uncertain — tap to set"
                            }
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-100 hover:bg-amber-200 dark:bg-amber-950/60 dark:text-amber-300 px-2.5 py-1 rounded-lg border border-amber-300/60 dark:border-amber-800 transition-colors whitespace-nowrap"
                          >
                            <AlertTriangle size={11} className="text-amber-600 shrink-0" />
                            <span className="sm:hidden">
                              {t.preflight.setPortionLabel || "Set portion"}
                            </span>
                            <span className="hidden sm:inline">
                              {t.preflight.quantityUncertainTitle ||
                                "Quantity uncertain — tap to set"}
                            </span>
                            <Edit3 size={11} className="shrink-0" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPortionFor(isEditing ? null : ing.name);
                              setCustomPortionText(displayAmount);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground bg-muted/60 px-2 py-0.5 rounded-md hover:bg-muted transition-colors whitespace-nowrap"
                            title={t.preflight.tapToEditPortionTitle || "Tap to edit portion"}
                          >
                            <span>{displayAmount || t.preflight.portionSetFallback}</span>
                            <Edit3 size={10} className="opacity-60 shrink-0" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Inline Portion Setter */}
                    {isEditing && (
                      <div className="mt-2.5 pt-2.5 border-t border-border/60 space-y-2 animate-in fade-in duration-150">
                        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                          <span>
                            {t.preflight.setConfirmedPortionFor.replace("{name}", displayName)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setEditingPortionFor(null)}
                            className="text-[10px] text-muted-foreground hover:text-foreground"
                          >
                            {t.common.cancel}
                          </button>
                        </div>
                        {/* Quick 1-Tap Preset Chips */}
                        <div className="flex flex-wrap gap-1.5">
                          {["100g", "200g", "1 cup", "2 pcs", "To taste"].map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() => handleUpdatePortion(ing.name, preset)}
                              className="text-[11px] font-bold bg-secondary hover:bg-primary hover:text-primary-foreground text-secondary-foreground px-2.5 py-1 rounded-lg border border-border transition-colors"
                            >
                              {tPreset(preset)}
                            </button>
                          ))}
                        </div>
                        {/* Custom Input */}
                        <div className="flex items-center gap-1.5 mt-1">
                          <input
                            type="text"
                            value={customPortionText}
                            onChange={(e) => setCustomPortionText(e.target.value)}
                            placeholder={t.preflight.portionInputPlaceholder}
                            className="flex-1 rounded-lg border border-input bg-background px-2.5 py-1 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                handleUpdatePortion(ing.name, customPortionText);
                              }
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => handleUpdatePortion(ing.name, customPortionText)}
                            className="rounded-lg bg-primary text-primary-foreground font-bold px-3 py-1 text-xs hover:opacity-95 transition-opacity"
                          >
                            {t.common.save}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* ASSUMED PANTRY STAPLES */}
          <div className="rounded-2xl border border-blue-500/20 bg-blue-500/5 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-blue-500/20 text-blue-600 dark:text-blue-400">
                  <Info size={14} />
                </span>
                <h3 className="text-xs font-bold uppercase tracking-wider text-blue-900 dark:text-blue-300 leading-tight">
                  {t.preflight.assumedTitle.replace(
                    "{count}",
                    String(checklist.assumedStaples.length),
                  )}
                </h3>
              </div>
              <span className="text-[10px] bg-blue-500/20 text-blue-800 dark:text-blue-300 px-2.5 py-0.5 rounded-full font-bold whitespace-nowrap shrink-0">
                {strictness === "strict" ? t.preflight.assumedStrictBadge : strictnessInfo.badge}
              </span>
            </div>

            {checklist.assumedStaples.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">
                No assumed staples required — all ingredients are verified in your fridge.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {checklist.assumedStaples.map((staple) => {
                  const displayName = ti(
                    stripMarkdown(staple.name)
                      .replace(/[\n\r]+/g, " ")
                      .trim(),
                  );
                  const displayAmount = stripMarkdown(staple.amount || "To taste")
                    .replace(/[\n\r]+/g, " ")
                    .trim();

                  return (
                    <div
                      key={staple.name}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200/70 dark:border-blue-900/40 bg-card px-2.5 py-1 text-xs shadow-xs"
                    >
                      <span className="font-semibold text-foreground">{displayName}</span>
                      <span className="text-[10px] text-muted-foreground bg-muted/60 px-1.5 py-0.5 rounded">
                        {displayAmount}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* MISSING REQUIRED */}
          {checklist.missingRequired.length > 0 && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-400">
                    <AlertTriangle size={14} />
                  </span>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-amber-900 dark:text-amber-300 leading-tight">
                    {t.preflight.missingTitle.replace(
                      "{count}",
                      String(checklist.missingRequired.length),
                    )}
                  </h3>
                </div>
                <span className="text-[10px] px-2.5 py-0.5 rounded-full font-bold bg-amber-500/20 text-amber-800 dark:text-amber-300 whitespace-nowrap shrink-0">
                  {t.preflight.actionRequiredBadge}
                </span>
              </div>

              <div className="space-y-2">
                {checklist.missingRequired.map((ing) => {
                  const suggestions = getSubstituteSuggestions(ing.name, pantry);
                  const isDropdownOpen = activeSubstituteDropdown === ing.name;
                  const displayName = ti(
                    stripMarkdown(ing.name)
                      .replace(/[\n\r]+/g, " ")
                      .trim(),
                  );
                  const displayAmount = stripMarkdown(ing.amount || "Required")
                    .replace(/[\n\r]+/g, " ")
                    .trim();
                  const bestPantrySub = suggestions.find((s) => s.isInPantry);

                  return (
                    <div
                      key={ing.name}
                      className="rounded-xl border border-amber-300/70 dark:border-amber-900/50 bg-card p-3 shadow-xs space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-[7.5rem] flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-foreground">{displayName}</span>
                            <span className="text-[11px] text-muted-foreground bg-muted/60 px-2 py-0.5 rounded-md whitespace-nowrap">
                              {displayAmount}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 flex-wrap flex-shrink-0">
                          {bestPantrySub && (
                            <button
                              type="button"
                              onClick={() => handleApplySubstitute(ing.name, bestPantrySub)}
                              className="inline-flex items-center gap-1 text-[11px] font-bold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-2.5 py-1 shadow-xs transition-all active:scale-[0.98]"
                              title={`Swap to ${ti(bestPantrySub.name)}`}
                            >
                              <Zap size={11} className="shrink-0" />
                              <span>
                                {t.preflight.swapTo} {ti(stripMarkdown(bestPantrySub.name))}
                              </span>
                              <span className="text-[9px] bg-emerald-800/80 px-1 py-0.2 rounded font-semibold text-emerald-100 whitespace-nowrap">
                                {t.preflight.inPantryBadge}
                              </span>
                            </button>
                          )}

                          {suggestions.length > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setActiveSubstituteDropdown(isDropdownOpen ? null : ing.name)
                              }
                              className="flex items-center gap-1 text-[11px] font-semibold rounded-lg bg-secondary px-2.5 py-1 text-secondary-foreground hover:bg-secondary/80 transition-colors whitespace-nowrap"
                            >
                              <span>
                                {isDropdownOpen ? t.preflight.hideBtn : t.preflight.alternativesBtn}
                              </span>
                              <ChevronDown
                                size={12}
                                className={`transition-transform duration-200 ${isDropdownOpen ? "rotate-180" : ""}`}
                              />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Substitute Options Accordion */}
                      {isDropdownOpen && (
                        <div className="pt-2 border-t border-border space-y-1.5 animate-in fade-in duration-150">
                          <p className="text-[10px] font-semibold text-muted-foreground">
                            {t.preflight.availableSubs}
                          </p>
                          {suggestions.map((sub) => (
                            <button
                              key={sub.name}
                              type="button"
                              onClick={() => handleApplySubstitute(ing.name, sub)}
                              className="w-full text-left rounded-lg border border-border p-2 hover:border-primary hover:bg-primary/5 transition-all text-xs flex items-center justify-between"
                            >
                              <span className="font-semibold text-foreground flex items-center gap-1.5">
                                {ti(stripMarkdown(sub.name))}
                                {sub.isInPantry && (
                                  <span className="text-[9px] bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 px-1.5 py-0.2 rounded font-semibold">
                                    {t.preflight.inPantryBadge}
                                  </span>
                                )}
                              </span>
                              <span className="text-[10px] text-primary font-bold">
                                {t.preflight.applySwap} &rarr;
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Optional Accents (Non-Critical) */}
          {checklist.optionalAccents.length > 0 && (
            <div className="rounded-2xl border border-purple-200 bg-purple-50/40 p-4 dark:bg-purple-950/20">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-purple-900 dark:text-purple-300 flex items-center gap-1.5 min-w-0 leading-tight">
                  Optional Accents ({checklist.optionalAccents.length})
                </span>
                <span className="text-[10px] bg-purple-100 text-purple-800 px-2.5 py-0.5 rounded-full font-medium whitespace-nowrap shrink-0">
                  Non-Critical Garnish
                </span>
              </div>
              <p className="text-xs text-muted-foreground mb-3">{t.preflight.accentsSubtitle}</p>

              <div className="space-y-2">
                {checklist.optionalAccents.map((accent) => {
                  const displayName = ti(
                    stripMarkdown(accent.name)
                      .replace(/[\n\r]+/g, " ")
                      .trim(),
                  );
                  const displayAmount = stripMarkdown(accent.amount || "To taste")
                    .replace(/[\n\r]+/g, " ")
                    .trim();

                  return (
                    <div
                      key={accent.name}
                      className="flex items-center justify-between rounded-xl border border-purple-200 bg-background p-3 text-xs shadow-sm"
                    >
                      <div>
                        <span className="font-bold text-foreground block">{displayName}</span>
                        <span className="text-[11px] text-muted-foreground">{displayAmount}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDropAccent(accent.name)}
                        className="flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-semibold text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                      >
                        <Trash2 size={12} />
                        <span>{t.preflight.dropBtn}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Modal Action Buttons */}
        <div className="pt-3 border-t border-border flex flex-col gap-2 flex-shrink-0">
          {isAllergenHazard ? (
            /* Allergen Hazard Hard-Lock: Strictly No 1-tap bypass allowed */
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowAllergenDialog(true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl py-3.5 font-display text-sm font-bold bg-destructive text-destructive-foreground hover:bg-destructive/90 shadow-lg shadow-destructive/25 transition-all active:scale-[0.99]"
              >
                <ShieldAlert size={18} />
                <span>{t.preflight.cookingHardLockedBtn}</span>
              </button>
              <p className="text-center text-[11px] text-destructive font-medium">
                {t.preflight.cookingHardLockedFootnote}
              </p>
            </div>
          ) : hardGateResult.gate === "READY" ? (
            <button
              type="button"
              onClick={handleProceedClick}
              className="flex w-full items-center justify-center gap-2 rounded-xl py-3.5 font-display text-base font-bold bg-primary text-primary-foreground hover:opacity-95 shadow-lg transition-all active:scale-[0.98]"
            >
              <span>{t.preflight.confirmAndStart}</span>
              <ArrowRight size={18} />
            </button>
          ) : hardGateResult.gate === "CONDITIONAL" ? (
            <button
              type="button"
              onClick={handleProceedClick}
              className="flex w-full items-center justify-center gap-2 rounded-xl py-3.5 font-display text-base font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-lg shadow-amber-600/20 transition-all active:scale-[0.98]"
            >
              <span>{t.preflight.confirmWithSwaps}</span>
              <ArrowRight size={18} />
            </button>
          ) : (
            /* BLOCKED Gate (Benign Missing Pantry Ingredients: Bypass Allowed) */
            <div className="space-y-2">
              {hardGateResult.missingItemsWithPantrySubs.length > 0 && (
                <button
                  type="button"
                  onClick={handleApplyAllPantrySubstitutes}
                  className="flex w-full items-center justify-center gap-2 rounded-xl py-3.5 font-display text-sm font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-600/20 transition-all active:scale-[0.98]"
                >
                  <Zap size={16} />
                  <span>
                    {t.preflight.applyPantrySubsBtn.replace(
                      "{count}",
                      String(hardGateResult.missingItemsWithPantrySubs.length),
                    )}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={handleProceedAnyway}
                className="flex w-full items-center justify-center gap-2 rounded-xl py-3 border border-border bg-secondary hover:bg-secondary/80 text-secondary-foreground font-semibold text-xs transition-colors"
              >
                <AlertTriangle size={14} className="text-amber-600" />
                <span>{t.preflight.proceedAnyway}</span>
              </button>
            </div>
          )}

          {onRegenerateDish && checklist.missingRequired.length > 0 && (
            <button
              type="button"
              onClick={handleRegenerate}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-muted/60 py-2.5 text-xs font-bold text-muted-foreground hover:text-foreground transition-colors"
            >
              <RefreshCw size={14} />
              <span>{t.preflight.regenerateCurrent}</span>
            </button>
          )}
        </div>
      </div>

      {/* Alarm Pop-up Modal for Missing Ingredients */}
      {showMissingAlarm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.preflight.missingWarningTitle}
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-150"
        >
          <div className="w-full max-w-md rounded-2xl border-2 border-amber-500/40 bg-card p-6 shadow-2xl animate-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3 mb-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400">
                <AlertTriangle size={24} className="animate-pulse" />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-foreground">
                  {t.preflight.missingWarningTitle}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {t.preflight.missingWarningCount.replace(
                    "{count}",
                    String(checklist.missingRequired.length),
                  )}
                </p>
              </div>
            </div>

            <div className="my-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 text-xs text-amber-950 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200 leading-relaxed">
              <p className="font-medium mb-2">{t.preflight.missingWarningLead}</p>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {checklist.missingRequired.map((ing) => (
                  <span
                    key={ing.name}
                    className="inline-flex items-center rounded-md bg-amber-200/90 dark:bg-amber-900/60 px-2 py-0.5 text-xs font-bold text-amber-950 dark:text-amber-200"
                  >
                    {ti(stripMarkdown(ing.name).replace(/[[\]]/g, "").trim())}
                  </span>
                ))}
              </div>
              <p className="text-[11px] text-muted-foreground dark:text-amber-300/80">
                {t.preflight.missingWarningBalance}
              </p>
            </div>

            <div className="mt-4 flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => {
                  if (isAllergenHazard) {
                    setShowMissingAlarm(false);
                    setShowAllergenDialog(true);
                    return;
                  }
                  setShowMissingAlarm(false);
                  handleProceed(true);
                }}
                className="flex-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold py-3 text-xs shadow-md transition-colors"
              >
                {t.preflight.missingWarningProceed}
              </button>
              <button
                type="button"
                onClick={() => setShowMissingAlarm(false)}
                className="rounded-xl border border-border bg-secondary hover:bg-secondary/80 text-secondary-foreground font-semibold px-4 py-3 text-xs transition-colors"
              >
                {t.preflight.missingWarningBack}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Allergen Safety Alert Pop-up Modal (Strictly Hard-Locked, No 1-Tap Bypass) */}
      {showAllergenDialog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.preflight.allergenLockTitle}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 backdrop-blur-md p-4 animate-in fade-in duration-150"
        >
          <div className="w-full max-w-lg rounded-3xl border-2 border-destructive/60 bg-card p-6 shadow-2xl animate-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col">
            <div className="flex items-center gap-3 mb-3 flex-shrink-0">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-destructive/20 text-destructive">
                <ShieldAlert size={28} className="animate-pulse" />
              </div>
              <div>
                <h3 className="font-display text-lg font-bold text-foreground flex items-center gap-2">
                  <span>{t.preflight.allergenLockTitle}</span>
                  <span className="text-[10px] bg-destructive/20 text-destructive px-2 py-0.5 rounded-full uppercase tracking-wider font-bold">
                    {t.preflight.allergenLockBlockedBadge}
                  </span>
                </h3>
                <p className="text-xs text-muted-foreground">{t.preflight.allergenLockSubtext}</p>
              </div>
            </div>

            <div className="my-2 rounded-2xl border border-destructive/40 bg-destructive/10 p-4 text-xs text-destructive flex-shrink-0 leading-relaxed space-y-1.5">
              <p className="font-bold text-sm flex items-center gap-1.5">
                <AlertTriangle size={15} />
                {t.preflight.allergenLockCookingLocked}
              </p>
              <p className="text-xs text-foreground/90">{t.preflight.allergenViolationsDetected}</p>
              <ul className="list-disc list-inside space-y-1 text-xs text-destructive font-medium pl-1">
                {allergenAudit.violations.map((violation, i) => (
                  <li key={i}>{violation}</li>
                ))}
              </ul>
              <p className="text-[11px] text-muted-foreground pt-1">
                {t.preflight.allergenBypassDisabledNote}
              </p>
            </div>

            {/* Offending Ingredients Resolution Panel */}
            <div className="flex-1 overflow-y-auto space-y-3 my-2 pr-1 min-h-0">
              {offendingIngredients.length === 0 ? (
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-5 text-center space-y-2">
                  <div className="flex justify-center text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 size={32} />
                  </div>
                  <p className="font-bold text-sm text-foreground">
                    {t.preflight.allergenResolvedTitle}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t.preflight.allergenResolvedDesc}
                  </p>
                </div>
              ) : (
                <>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    {t.preflight.offendingIngredientsHeading.replace(
                      "{count}",
                      String(offendingIngredients.length),
                    )}
                  </h4>
                  {offendingIngredients.map((offendingName) => {
                    const suggestions = getSubstituteSuggestions(offendingName, pantry).filter(
                      (s) => {
                        return auditAllergensInDish(
                          {
                            title: s.name,
                            tiers: {
                              lazy: { ingredients: [{ name: s.name, amount: "1" }] },
                            },
                          } as unknown as DishConcept,
                          userAllergens,
                        ).safe;
                      },
                    );
                    const bestPantrySub = suggestions.find((s) => s.isInPantry);

                    return (
                      <div
                        key={offendingName}
                        className="rounded-2xl border border-border bg-muted/40 p-3.5 text-xs space-y-2.5 shadow-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-bold text-foreground text-sm block truncate">
                              {ti(stripMarkdown(offendingName))}
                            </span>
                            <span className="text-[10px] text-destructive font-semibold">
                              {t.preflight.violatesAllergen}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveOffendingIngredient(offendingName)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-destructive hover:bg-destructive/10 px-2.5 py-1.5 rounded-lg border border-destructive/30 transition-colors shrink-0"
                            title={t.preflight.removeAllergenBtn}
                          >
                            <Trash2 size={12} />
                            <span>{t.preflight.removeAllergenBtn}</span>
                          </button>
                        </div>

                        {bestPantrySub && (
                          <div className="pt-2 border-t border-border/60 flex items-center justify-between gap-2">
                            <span className="text-[11px] text-muted-foreground">
                              {t.preflight.safePantrySwapPrefix}{" "}
                              <strong>{ti(stripMarkdown(bestPantrySub.name))}</strong>
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleSubstituteOffendingIngredient(
                                  offendingName,
                                  bestPantrySub.name,
                                )
                              }
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-white bg-emerald-600 hover:bg-emerald-700 px-2.5 py-1 rounded-lg shadow-xs transition-colors shrink-0"
                            >
                              <Zap size={11} />
                              <span>
                                {t.preflight.swapToItemBtn.replace(
                                  "{item}",
                                  ti(stripMarkdown(bestPantrySub.name)),
                                )}
                              </span>
                            </button>
                          </div>
                        )}

                        {!bestPantrySub && suggestions.length > 0 && (
                          <div className="pt-2 border-t border-border/60 space-y-1.5">
                            <span className="text-[10px] font-semibold text-muted-foreground">
                              {t.preflight.safeAlternativesTitle}
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {suggestions.slice(0, 3).map((sub) => (
                                <button
                                  key={sub.name}
                                  type="button"
                                  onClick={() =>
                                    handleSubstituteOffendingIngredient(offendingName, sub.name)
                                  }
                                  className="text-[11px] font-medium bg-background hover:bg-primary/10 hover:text-primary px-2.5 py-1 rounded-lg border border-border transition-colors text-foreground"
                                >
                                  {t.preflight.swapTo}: {ti(stripMarkdown(sub.name))}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </>
              )}
            </div>

            {/* Dialog Footer: STRICTLY NO BYPASS BUTTON */}
            <div className="mt-3 pt-3 border-t border-border flex items-center justify-end gap-2 flex-shrink-0">
              <button
                type="button"
                onClick={() => setShowAllergenDialog(false)}
                className={`w-full rounded-xl font-bold py-3 text-xs transition-colors ${
                  !isAllergenHazard
                    ? "bg-primary text-primary-foreground hover:bg-primary/90"
                    : "bg-secondary hover:bg-secondary/80 text-secondary-foreground"
                }`}
              >
                {!isAllergenHazard ? t.preflight.returnToPreflightBtn : t.preflight.backToReviewBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
