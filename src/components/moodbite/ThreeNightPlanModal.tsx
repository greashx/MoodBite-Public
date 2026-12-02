import React, { useState, useEffect, useRef } from "react";
import {
  Calendar,
  Clock,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  Play,
  X,
  Leaf,
  Layers,
  Flame,
  AlertTriangle,
  RefreshCw,
  PackageCheck,
  Loader2,
  ChefHat,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Scale,
} from "lucide-react";
import type { ThreeNightPlan, PlannedNight } from "@/lib/moodbite/fridgePlanTypes";
import type { PantryItem } from "@/lib/moodbite/types";
import { triggerLightHaptic, triggerMediumHaptic } from "@/lib/native/haptics";
import { toast } from "sonner";
import { fridgePlanService } from "@/services/fridgePlanService";
import { LocalRepository } from "@/services/localRepository";
import {
  applyRolloverMorphToPlan,
  detectBatchableRolloverCandidate,
} from "@/lib/moodbite/rolloverMorphEngine";
import { NightPreparationModal } from "./NightPreparationModal";
import { useTranslation } from "@/lib/i18n";

interface ThreeNightPlanModalProps {
  isOpen: boolean;
  plan: ThreeNightPlan | null;
  currentPantry?: PantryItem[];
  activePlanId?: string | null | undefined;
  onClose: () => void;
  onCookNight: (night: PlannedNight) => Promise<void> | void;
  onReplanNight?: (nightNumber: 1 | 2 | 3) => Promise<void> | void;
  onResumePlan?: (plan: ThreeNightPlan) => void;
}

export function ThreeNightPlanModal({
  isOpen,
  plan: propPlan,
  currentPantry,
  activePlanId,
  onClose,
  onCookNight,
  onReplanNight,
  onResumePlan,
}: ThreeNightPlanModalProps) {
  const { t, ti } = useTranslation();
  const [replanningNight, setReplanningNight] = useState<number | null>(null);
  const [preparingNight, setPreparingNight] = useState<PlannedNight | null>(null);
  const [isStockExpanded, setIsStockExpanded] = useState<boolean>(false);
  const [selectedNightIndex, setSelectedNightIndex] = useState<number>(0);
  const [internalPlan, setInternalPlan] = useState<ThreeNightPlan | null>(propPlan);

  useEffect(() => {
    setInternalPlan(propPlan);
  }, [propPlan]);

  const plan = internalPlan || propPlan;

  const carouselRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLDivElement | null)[]>([]);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Body scroll-lock and Escape dismissal when modal is open
  useEffect(() => {
    if (!isOpen || !plan || typeof window === "undefined") return;
    const prevOverflow = typeof document !== "undefined" ? document.body.style.overflow : "";
    if (typeof document !== "undefined") {
      document.body.style.overflow = "hidden";
    }
    const handleKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && preparingNight === null && replanningNight === null) {
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      if (typeof document !== "undefined") {
        document.body.style.overflow = prevOverflow;
      }
    };
  }, [isOpen, plan, preparingNight, replanningNight]);

  // Synchronize initial active night on open
  useEffect(() => {
    if (isOpen && plan) {
      const initialIdx =
        plan.activeNightIndex >= 0 && plan.activeNightIndex < plan.nights.length
          ? plan.activeNightIndex
          : 0;
      setSelectedNightIndex(initialIdx);

      const timer = setTimeout(() => {
        cardRefs.current[initialIdx]?.scrollIntoView({
          behavior: "smooth",
          inline: "center",
          block: "nearest",
        });
      }, 120);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [isOpen, plan]);

  if (!isOpen || !plan) return null;

  const completedCount = plan.nights.filter((n) => n.isCompleted).length;

  const scrollToNight = (idx: number) => {
    if (idx < 0 || idx >= plan.nights.length) return;
    setSelectedNightIndex(idx);
    void triggerLightHaptic();
    cardRefs.current[idx]?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  };

  const handleCarouselScroll = () => {
    if (!carouselRef.current || !plan) return;
    const container = carouselRef.current;
    const scrollLeft = container.scrollLeft;
    const firstChild = container.firstElementChild as HTMLElement | null;
    if (!firstChild || firstChild.offsetWidth <= 0) return;
    const cardWidth = firstChild.offsetWidth + 16; // card width + gap-4 (16px)
    const newIdx = Math.max(
      0,
      Math.min(plan.nights.length - 1, Math.round(scrollLeft / cardWidth)),
    );
    if (newIdx !== selectedNightIndex) {
      setSelectedNightIndex(newIdx);
    }
  };

  const handleCookNightClick = async (night: PlannedNight) => {
    if (preparingNight !== null || replanningNight !== null) return;
    void triggerMediumHaptic();
    setPreparingNight(night);
    try {
      await onCookNight(night);
    } finally {
      setPreparingNight(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="three-night-plan-title"
      className={`fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-2 sm:p-4 md:p-6 backdrop-blur-sm animate-in fade-in duration-200 ${
        preparingNight ? "overflow-hidden touch-none select-none" : "overflow-y-auto"
      }`}
    >
      <div className="w-full max-w-lg lg:max-w-4xl xl:max-w-5xl h-[92vh] sm:h-auto sm:max-h-[92vh] lg:h-[720px] flex flex-col rounded-3xl border border-border bg-card p-3 sm:p-6 shadow-2xl my-auto overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-border shrink-0 min-w-0">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
              <Calendar className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                <h2
                  id="three-night-plan-title"
                  className="text-base sm:text-lg lg:text-xl font-bold text-foreground leading-tight"
                >
                  {t.wizard.threeNightArcTitle}
                </h2>
                <span className="rounded-full bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1 shrink-0">
                  <Leaf className="h-2.5 w-2.5" />
                  {t.wizard.zeroWasteBadge}
                </span>
                {plan.source === "offline_template" && (
                  <span className="rounded-full bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-600 dark:text-amber-400 inline-flex items-center gap-1 shrink-0">
                    <Sparkles className="h-2.5 w-2.5" />
                    {t.wizard.offlineTemplatesBadge}
                  </span>
                )}
              </div>
              <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 leading-snug">
                {t.wizard.threeNightSubtitle}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={preparingNight !== null || replanningNight !== null}
            onClick={onClose}
            className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:opacity-40 disabled:pointer-events-none cursor-pointer shrink-0"
            aria-label={t.wizard.closeThreeNightPlanAria}
          >
            <X size={18} />
          </button>
        </div>

        {/* Offline Generation Notice Banner */}
        {plan.source === "offline_template" && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 shrink-0">
            <Sparkles className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <strong>{t.wizard.offlineGenPrefix}</strong> {t.wizard.offlineGenNotice}
            </span>
          </div>
        )}

        {/* Banner if viewing an archived / non-active plan */}
        {activePlanId && plan && activePlanId !== plan.id && (
          <div className="mt-3 flex items-center justify-between rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2 text-xs text-amber-800 dark:text-amber-200 shrink-0">
            <span>{t.wizard.viewingPastPlan}</span>
            <button
              type="button"
              onClick={() => {
                const restored = fridgePlanService.restorePlanFromHistory(plan.id);
                if (restored) {
                  onResumePlan?.(restored);
                  toast.success(t.wizard.activeArcRestoredToast);
                }
              }}
              className="font-bold underline hover:text-amber-900 dark:hover:text-amber-100 cursor-pointer ml-2 shrink-0"
            >
              {t.wizard.setAsActiveArc}
            </button>
          </div>
        )}

        {/* Unified Collapsible Header Bar (Depletion + Surviving Stock) */}
        <div className="mt-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/5 transition-all overflow-hidden shrink-0">
          <button
            type="button"
            onClick={() => {
              void triggerLightHaptic();
              setIsStockExpanded((prev) => !prev);
            }}
            aria-expanded={isStockExpanded}
            className="w-full flex items-center justify-between p-2.5 sm:p-3 text-left hover:bg-emerald-500/10 transition-colors cursor-pointer select-none"
          >
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap flex-1 min-w-0 pr-2">
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400">
                  <Leaf className="h-3 w-3" />
                </span>
                <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  {t.wizard.percentDepletedStat.replace("{percent}", String(plan.depletionPercent))}
                </span>
              </div>

              <div className="w-16 sm:w-24 bg-muted/80 rounded-full h-1.5 overflow-hidden shrink-0">
                <div
                  className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                  style={{ width: `${Math.max(10, (completedCount / 3) * 100)}%` }}
                />
              </div>

              <span className="text-muted-foreground/40 hidden md:inline">•</span>

              <span className="text-[11px] text-muted-foreground font-medium truncate">
                {t.wizard.cookedNightsStat.replace("{count}", String(completedCount))}
              </span>

              {currentPantry && currentPantry.length > 0 && (
                <>
                  <span className="text-muted-foreground/40 hidden md:inline">•</span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-foreground/80 bg-background/70 border border-border/60 px-2 py-0.5 rounded-full">
                    <PackageCheck className="h-3 w-3 text-primary" />
                    {t.wizard.pantryItemsCount.replace("{count}", String(currentPantry.length))}
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 shrink-0">
              <span className="text-[11px] hidden xs:inline">
                {isStockExpanded ? t.wizard.hideDetails : t.wizard.viewDetails}
              </span>
              {isStockExpanded ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </div>
          </button>

          {/* Expanded Drawer */}
          {isStockExpanded && (
            <div className="px-3 pb-3 pt-1 border-t border-emerald-500/15 space-y-2.5 animate-in fade-in slide-in-from-top-1 duration-200 max-h-[25vh] overflow-y-auto pr-1">
              {/* Perishables Exhausted */}
              {plan.perishablesExhausted.length > 0 && (
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                    {t.wizard.targetPerishablesToExhaust}
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {plan.perishablesExhausted.map((item) => (
                      <span
                        key={item}
                        className="rounded-md bg-background/80 border border-border/60 px-1.5 py-0.5 text-[10px] font-medium text-foreground"
                      >
                        ✓ {ti(item)}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Surviving Stock Inventory */}
              {currentPantry && currentPantry.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      {t.wizard.survivingPantryStock.replace(
                        "{count}",
                        String(currentPantry.length),
                      )}
                    </span>
                    <span className="text-[9px] text-muted-foreground">
                      {t.wizard.updatedRealtime}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {currentPantry.map((item) => (
                      <span
                        key={item.name}
                        className="inline-flex items-center gap-1 rounded-md bg-background border border-border/80 px-1.5 py-0.5 text-[11px] font-medium text-foreground shadow-2xs"
                      >
                        <span>{ti(item.name)}</span>
                        {item.amount && (
                          <span className="rounded bg-primary/10 px-1 py-0.2 font-mono text-[9px] font-semibold text-primary">
                            {item.amount}
                          </span>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2x Base Night 1 -> 8m Night 2 Rollover Morph Ribbon */}
        {!plan.nights[0]?.isCompleted &&
          (plan.rolloverMorphEnabled ||
            Boolean(
              detectBatchableRolloverCandidate(plan.nights[0]?.dish, currentPantry || []),
            )) && (
            <div className="mt-2.5 flex items-center justify-between gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs shrink-0">
              <div className="min-w-0">
                <span className="font-bold text-amber-900 dark:text-amber-200">
                  {t.wizard.planRolloverMorphTitle}
                </span>
                <span className="hidden sm:inline text-muted-foreground ml-1.5">
                  {plan.rolloverMorphEnabled
                    ? t.wizard.planRolloverMorphActiveDesc
                    : t.wizard.planRolloverMorphPromptDesc}
                </span>
              </div>
              {!plan.rolloverMorphEnabled ? (
                <button
                  type="button"
                  data-testid="enable-plan-rollover-morph"
                  onClick={() => {
                    void triggerMediumHaptic();
                    const morphed = applyRolloverMorphToPlan(plan, currentPantry || []);
                    setInternalPlan(morphed);
                    if (!activePlanId || activePlanId === plan.id) {
                      fridgePlanService.saveActivePlan(morphed);
                      void LocalRepository.saveActivePlan(morphed);
                      onResumePlan?.(morphed);
                    }
                    toast.success(t.wizard.planRolloverEnabledToast);
                  }}
                  className="px-2.5 py-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] shrink-0 transition-all cursor-pointer active:scale-95"
                >
                  {t.wizard.enableMorphBtn}
                </button>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-amber-600/20 text-amber-800 dark:text-amber-200 font-bold text-[10px] shrink-0">
                  {t.wizard.morphActiveBadge}
                </span>
              )}
            </div>
          )}

        {/* Connected Visual Stepper Ribbon */}
        <div className="mt-2 sm:mt-3.5 mb-1 px-1 shrink-0">
          <div className="relative flex items-center justify-between">
            {plan.nights.map((night, idx) => {
              const isSelected = selectedNightIndex === idx;
              const isCooked = night.isCompleted;
              const isCurrentNight = !night.isCompleted && idx === plan.activeNightIndex;
              const isDepletedEarly =
                !night.isCompleted && night.feasibilityStatus === "depleted_early";

              return (
                <React.Fragment key={night.nightNumber}>
                  {/* Step Node Button */}
                  <button
                    type="button"
                    onClick={() => scrollToNight(idx)}
                    className={`group relative z-10 flex flex-col items-center gap-1 transition-all focus:outline-hidden cursor-pointer ${
                      isSelected ? "scale-105" : "hover:opacity-90 opacity-75 lg:opacity-100"
                    }`}
                    aria-label={`Jump to Night ${night.nightNumber}: ${night.dish?.title || "Dinner"}`}
                    title={`Jump to Night ${night.nightNumber}: ${night.dish?.title || "Dinner"}`}
                  >
                    <div
                      className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-xl text-xs font-bold transition-all shadow-xs ${
                        isCooked
                          ? "bg-emerald-500 text-white shadow-emerald-500/20"
                          : isSelected
                            ? "bg-primary text-primary-foreground ring-2 ring-primary ring-offset-2 ring-offset-background shadow-primary/30"
                            : isDepletedEarly
                              ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30"
                              : isCurrentNight
                                ? "bg-primary/20 text-primary border border-primary/40"
                                : "bg-muted text-muted-foreground border border-border"
                      }`}
                    >
                      {isCooked ? (
                        <CheckCircle2 className="h-4 w-4" />
                      ) : (
                        <span>N{night.nightNumber}</span>
                      )}
                    </div>

                    <div className="text-center">
                      <span
                        className={`text-[11px] font-bold block leading-none transition-colors ${
                          isSelected
                            ? "text-primary"
                            : isCooked
                              ? "text-emerald-600 dark:text-emerald-400"
                              : "text-muted-foreground group-hover:text-foreground"
                        }`}
                      >
                        {t.wizard.nightNumberTitle.replace("{night}", String(night.nightNumber))}
                      </span>
                      <span
                        className="text-[9px] text-muted-foreground font-medium hidden sm:inline-block mt-0.5 max-w-[85px] truncate"
                        title={`Jump to Night ${night.nightNumber}: ${night.dish?.title || "Dinner"}`}
                      >
                        {night.dish?.title || night.archetype}
                      </span>
                    </div>
                  </button>

                  {/* Interconnecting Rollover Line */}
                  {idx < plan.nights.length - 1 && (
                    <div className="flex-1 mx-2 sm:mx-4 relative flex items-center justify-center min-w-8">
                      {/* Line */}
                      <div
                        className={`h-0.5 w-full rounded-full transition-colors ${
                          night.isCompleted ? "bg-emerald-500/60" : "bg-border dark:bg-border/60"
                        }`}
                      />
                      {/* Mini Rollover Badge */}
                      <div
                        className="absolute px-1.5 py-0.5 rounded-full bg-background border border-border shadow-2xs text-[9px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-0.5 select-none"
                        title={t.wizard.ingredientHandoff}
                      >
                        <RefreshCw className="h-2.5 w-2.5 shrink-0" />
                        <span className="hidden sm:inline">{t.wizard.rolloverBadge}</span>
                      </div>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>

        {/* 3 Nights Carousel / Desktop Grid Container */}
        <div
          ref={carouselRef}
          onScroll={handleCarouselScroll}
          className="mt-2.5 flex-1 min-h-0 flex lg:grid lg:grid-cols-3 gap-4 lg:gap-3 overflow-x-auto lg:overflow-x-visible snap-x snap-mandatory py-1 scroll-smooth [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {plan.nights.map((night, idx) => {
            const isCurrentNight = !night.isCompleted && idx === plan.activeNightIndex;
            const isSelected = selectedNightIndex === idx;
            const dishTitle = night.dish?.title || `Night ${night.nightNumber} Dinner`;
            const dishSubtitle = night.dish?.subtitle || night.dish?.shortDescription || "";
            const isDepletedEarly =
              !night.isCompleted && night.feasibilityStatus === "depleted_early";

            return (
              <div
                key={night.nightNumber}
                ref={(el) => {
                  cardRefs.current[idx] = el;
                }}
                className={`w-full min-w-full lg:w-auto lg:min-w-0 shrink-0 snap-center flex flex-col h-full rounded-2xl border transition-all overflow-hidden shadow-xs ${
                  night.isCompleted
                    ? "border-emerald-500/30 bg-emerald-500/5 opacity-85"
                    : isDepletedEarly
                      ? "border-amber-500/40 bg-amber-500/5 shadow-xs"
                      : isCurrentNight
                        ? "border-primary bg-primary/5 shadow-md ring-1 ring-primary/40"
                        : isSelected
                          ? "border-border/90 bg-card shadow-sm"
                          : "border-border bg-card/80 hover:bg-card"
                }`}
              >
                {/* Scrollable Card Body */}
                <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-2.5">
                  {/* Badges Bar */}
                  <div className="flex items-center justify-between gap-1.5 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                          night.isCompleted
                            ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                            : isDepletedEarly
                              ? "bg-amber-500/20 text-amber-800 dark:text-amber-300"
                              : isCurrentNight
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {t.wizard.planNightShort.replace("{night}", String(night.nightNumber))}
                      </span>
                      <span className="flex items-center gap-1 text-[11px] text-muted-foreground font-semibold">
                        <Clock className="h-3 w-3" />
                        {night.timeMinutes}
                        {t.common.min}
                      </span>
                      <span className="rounded-md bg-secondary/80 px-1.5 py-0.5 text-[10px] font-medium text-foreground truncate max-w-[110px]">
                        {night.archetype}
                      </span>
                    </div>

                    {night.isCompleted ? (
                      <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                        <CheckCircle2 className="h-3 w-3" /> {t.wizard.cookedNightBadge}
                      </span>
                    ) : isDepletedEarly ? (
                      <span className="flex items-center gap-1 text-[10px] font-bold text-amber-600 dark:text-amber-400 shrink-0">
                        <AlertTriangle className="h-3 w-3" /> {t.wizard.earlyDepletionBadge}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 shrink-0">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
                        <span>{t.wizard.readyNightBadge}</span>
                      </span>
                    )}
                  </div>

                  {/* Title & Description */}
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-foreground leading-snug line-clamp-2">
                      {dishTitle}
                    </h3>
                    {dishSubtitle && (
                      <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">
                        {dishSubtitle}
                      </p>
                    )}
                  </div>

                  {/* Dedicated Tonight's Portion 2-Column Grid */}
                  {night.portionDetails && night.portionDetails.length > 0 && (
                    <div className="space-y-1.5 pt-0.5">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        <Scale className="h-3 w-3 text-primary" />
                        <span>{t.wizard.tonightsPortion}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {night.portionDetails.map((portion, pIdx) => (
                          <div
                            key={`${portion.name}-${pIdx}`}
                            className="flex items-center justify-between gap-1 rounded-lg bg-background/90 border border-border/70 px-2 py-1 text-[11px] shadow-2xs min-w-0"
                          >
                            <span
                              className="font-semibold text-foreground/90 truncate mr-1"
                              title={portion.name}
                            >
                              {ti(portion.name)}
                            </span>
                            <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[9px] font-bold text-primary shrink-0">
                              {portion.amount}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Chained Rollover Hand-Off Callout */}
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 dark:bg-amber-950/20 p-2.5 text-xs text-amber-900 dark:text-amber-200 space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-[11px] text-amber-800 dark:text-amber-300">
                      <RefreshCw className="h-3 w-3 shrink-0" />
                      <span>{t.wizard.ingredientHandoff}</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-amber-900/90 dark:text-amber-200/90 line-clamp-3">
                      {night.rolloverNote}
                    </p>
                  </div>

                  {/* Depleted early warning box */}
                  {isDepletedEarly && (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                      <div className="flex items-center gap-1.5 text-[11px]">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span>
                          <strong>{t.wizard.missingPrefix}</strong>{" "}
                          <span className="font-semibold">
                            {night.missingIngredients && night.missingIngredients.length > 0
                              ? night.missingIngredients.map((m) => ti(m)).join(", ")
                              : t.wizard.survivingItemsFallback}
                          </span>
                        </span>
                      </div>
                      {onReplanNight && (
                        <button
                          type="button"
                          disabled={replanningNight === night.nightNumber}
                          onClick={async () => {
                            void triggerMediumHaptic();
                            setReplanningNight(night.nightNumber);
                            try {
                              await onReplanNight(night.nightNumber);
                              const fresh = fridgePlanService.getActivePlan();
                              if (fresh && (!propPlan || fresh.id === propPlan.id)) {
                                setInternalPlan(fresh);
                              }
                            } finally {
                              setReplanningNight(null);
                            }
                          }}
                          className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white py-1 text-xs font-bold transition-all shadow-xs active:scale-95 disabled:opacity-50"
                        >
                          {replanningNight === night.nightNumber ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <RefreshCw className="h-3 w-3" />
                          )}
                          {t.wizard.replanNight.replace("{night}", String(night.nightNumber))}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Bottom CTA Action Button - Pinned at bottom of card */}
                <div className="shrink-0 p-3 sm:p-3.5 border-t border-border/50 bg-background/50">
                  <button
                    type="button"
                    disabled={preparingNight !== null || replanningNight !== null}
                    onClick={() => handleCookNightClick(night)}
                    className={`w-full flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-3 text-xs font-bold transition-all active:scale-95 shadow-xs disabled:opacity-50 disabled:pointer-events-none cursor-pointer ${
                      night.isCompleted
                        ? "bg-secondary text-foreground hover:bg-secondary/80"
                        : isCurrentNight
                          ? "bg-primary text-primary-foreground hover:bg-primary/90"
                          : "bg-secondary text-foreground hover:bg-secondary/80"
                    }`}
                  >
                    {preparingNight?.nightNumber === night.nightNumber ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Play className="h-3.5 w-3.5 fill-current" />
                    )}
                    {preparingNight?.nightNumber === night.nightNumber
                      ? t.wizard.preparingRecipe
                      : night.isCompleted
                        ? t.wizard.cookAgain
                        : isCurrentNight
                          ? t.wizard.cookTonight
                          : t.wizard.cookNight.replace("{night}", String(night.nightNumber))}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Mobile Pagination Dots */}
        <div className="flex items-center justify-center gap-1.5 pt-2 pb-1 lg:hidden shrink-0">
          {plan.nights.map((_, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => scrollToNight(idx)}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                selectedNightIndex === idx
                  ? "w-5 bg-primary"
                  : "w-1.5 bg-muted-foreground/30 hover:bg-muted-foreground/50"
              }`}
              aria-label={t.wizard.jumpToSlideAria.replace("{slide}", String(idx + 1))}
            />
          ))}
        </div>

        {/* Footer info */}
        <div className="mt-2 flex items-center justify-between pt-2.5 border-t border-border text-[11px] sm:text-xs text-muted-foreground shrink-0">
          <span className="truncate flex items-center gap-1.5">
            <Leaf size={12} className="text-primary shrink-0" />
            <span>{t.wizard.groceriesChainedFooter}</span>
          </span>
          <button
            type="button"
            disabled={preparingNight !== null || replanningNight !== null}
            onClick={() => {
              if (plan) {
                fridgePlanService.savePlanToHistory(plan);
                toast.success(t.wizard.planSavedToHistoryToast);
              }
              onClose();
            }}
            className="font-semibold text-primary hover:underline disabled:opacity-40 disabled:pointer-events-none cursor-pointer shrink-0 ml-2"
          >
            {t.wizard.keepPlanForLater}
          </button>
        </div>
      </div>

      {/* Generation in Progress Pop-up Dialog Portaled to Document Body */}
      <NightPreparationModal night={preparingNight} />
    </div>
  );
}
