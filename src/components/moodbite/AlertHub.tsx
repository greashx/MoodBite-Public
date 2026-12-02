import React from "react";
import {
  Flame,
  Calendar,
  ChevronRight,
  X,
  Play,
  AlertTriangle,
  Sparkles,
  Clock,
  Vote,
} from "lucide-react";
import type { ThreeNightPlan, PlannedNight } from "@/lib/moodbite/fridgePlanTypes";
import type { PantryItem, DishConcept } from "@/lib/moodbite/types";
import type { CookSession } from "@/lib/moodbite/cookSessionEngine";
import type {
  HouseholdActiveCookBanner,
  PartnerVoteSession,
} from "@/services/householdSyncService";
import { triggerLightHaptic, triggerMediumHaptic } from "@/lib/native/haptics";
import { useTranslation } from "@/lib/i18n";

export interface AlertHubCookData {
  title: string;
  stepNumber: number;
  session?: CookSession | null | undefined;
  dishSnapshot?: DishConcept | null | undefined;
  tier?: string;
}

export interface AlertHubProps {
  activeCookData: AlertHubCookData | null;
  activeFridgePlan: ThreeNightPlan | null;
  readyRolloverItem?: PantryItem | null | undefined;
  peakRescueNudge?: { itemName: string; hoursRemaining: number } | null | undefined;
  partnerActiveCook?: HouseholdActiveCookBanner | null | undefined;
  incomingPartnerVote?: PartnerVoteSession | null | undefined;
  resolvedPartnerVote?: PartnerVoteSession | null | undefined;
  onResumeCook: () => void;
  onDismissCook: () => void;
  onCookPlanNight: (night: PlannedNight) => void;
  onViewPlan: () => void;
  onDismissPlan: () => void;
  onCookRolloverMorph?: ((item: PantryItem) => void) | undefined;
  onActPeakRescue?: (() => void) | undefined;
  onDismissPeakRescue?: (() => void) | undefined;
  onOpenIncomingVote?: (() => void) | undefined;
  onDismissIncomingVote?: (() => void) | undefined;
  onOpenResolvedVote?: (() => void) | undefined;
  onDismissResolvedVote?: (() => void) | undefined;
}

/**
 * Consolidated Alert Hub for Step 1
 * Replaces dual stacked cards with a unified compact card and segmented pill actions:
 * - "Resume Cook: Step X"
 * - "3-Night Plan: Night X/3"
 * Plus compact contextual moat pills (8-Min Rollover Morph, Peak Freshness Nudge,
 * Live Household Partner Cooking, Incoming Partner Vote Ballot, and Partner Vibe Vote Winner).
 */
export function AlertHub({
  activeCookData,
  activeFridgePlan,
  readyRolloverItem,
  peakRescueNudge,
  partnerActiveCook,
  incomingPartnerVote,
  resolvedPartnerVote,
  onResumeCook,
  onDismissCook,
  onCookPlanNight,
  onViewPlan,
  onDismissPlan,
  onCookRolloverMorph,
  onActPeakRescue,
  onDismissPeakRescue,
  onOpenIncomingVote,
  onDismissIncomingVote,
  onOpenResolvedVote,
  onDismissResolvedVote,
}: AlertHubProps) {
  const { t, ti } = useTranslation();
  const [showAllUpdates, setShowAllUpdates] = React.useState(false);

  const hasIncomingVote = Boolean(incomingPartnerVote && !incomingPartnerVote.selectedOptionId);
  const winningVoteOption = !resolvedPartnerVote
    ? null
    : resolvedPartnerVote.selectedOptionId === resolvedPartnerVote.optionA.id
      ? resolvedPartnerVote.optionA
      : resolvedPartnerVote.selectedOptionId === resolvedPartnerVote.optionB.id
        ? resolvedPartnerVote.optionB
        : null;

  const hasContextualPills = Boolean(
    (hasIncomingVote && incomingPartnerVote) ||
    (winningVoteOption && resolvedPartnerVote) ||
    partnerActiveCook ||
    (readyRolloverItem && onCookRolloverMorph) ||
    (peakRescueNudge && onActPeakRescue),
  );
  if (!activeCookData && !activeFridgePlan && !hasContextualPills) return null;

  const currentNight =
    activeFridgePlan && activeFridgePlan.nights
      ? activeFridgePlan.nights[activeFridgePlan.activeNightIndex] || activeFridgePlan.nights[0]
      : null;

  const hasPrimaryHub = Boolean(activeCookData || (activeFridgePlan && currentNight));

  const contextualItems: Array<{ key: string; render: (compact: boolean) => React.ReactNode }> = [];

  if (hasIncomingVote && incomingPartnerVote) {
    contextualItems.push({
      key: "incoming_vote",
      render: (compact) => (
        <div
          key="incoming_vote"
          data-testid="partner-vote-incoming-banner"
          className={`editorial-card border-primary/40 bg-primary/12 flex items-center justify-between gap-2 ${
            compact ? "rounded-xl p-2 px-2.5" : "rounded-2xl p-2.5 px-3"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Vote size={14} className="text-primary animate-pulse shrink-0" />
            <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-primary shrink-0">
                {t.wizard.partnerVoteAsks.replace("{name}", incomingPartnerVote.creatorName)}
              </span>
              <p className="text-xs font-bold text-foreground truncate">
                {t.wizard.partnerVoteVs
                  .replace("{optionA}", incomingPartnerVote.optionA.title)
                  .replace("{optionB}", incomingPartnerVote.optionB.title)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onOpenIncomingVote && (
              <button
                type="button"
                onClick={onOpenIncomingVote}
                className="px-2.5 py-1 rounded-xl bg-primary hover:opacity-95 text-primary-foreground font-bold text-xs cursor-pointer"
              >
                {t.wizard.voteNow}
              </button>
            )}
            {onDismissIncomingVote && (
              <button
                type="button"
                onClick={onDismissIncomingVote}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label={t.wizard.dismissIncomingVoteAria}
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      ),
    });
  }

  if (winningVoteOption && resolvedPartnerVote) {
    contextualItems.push({
      key: "resolved_vote",
      render: (compact) => (
        <div
          key="resolved_vote"
          data-testid="partner-vote-winner-banner"
          className={`editorial-card border-emerald-500/35 bg-emerald-500/10 flex items-center justify-between gap-2 ${
            compact ? "rounded-xl p-2 px-2.5" : "rounded-2xl p-2.5 px-3"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Vote size={14} className="text-emerald-600 shrink-0" />
            <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 shrink-0">
                {t.wizard.partnerPicked}{" "}
                {resolvedPartnerVote.voterPledgedDishes ? t.wizard.dishesPledgedBadge : ""}:
              </span>
              <p className="text-xs font-bold text-foreground truncate">
                {winningVoteOption.title}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onOpenResolvedVote && (
              <button
                type="button"
                onClick={onOpenResolvedVote}
                className="px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs cursor-pointer"
              >
                {t.wizard.viewBtn}
              </button>
            )}
            {onDismissResolvedVote && (
              <button
                type="button"
                onClick={onDismissResolvedVote}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label={t.wizard.dismissVoteBannerAria}
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      ),
    });
  }

  if (partnerActiveCook) {
    contextualItems.push({
      key: "partner_cook",
      render: (compact) => (
        <div
          key="partner_cook"
          data-testid="household-partner-cooking-banner"
          className={`editorial-card border-primary/35 bg-primary/10 flex items-center justify-between gap-2 ${
            compact ? "rounded-xl p-2 px-2.5" : "rounded-2xl p-2.5 px-3"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Flame size={14} className="text-primary animate-pulse shrink-0" />
            <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-primary shrink-0">
                {t.wizard.partnerCookingNow.replace("{name}", partnerActiveCook.cookName)}
              </span>
              <p className="text-xs font-bold text-foreground truncate">
                {partnerActiveCook.dishTitle} (~{partnerActiveCook.etaMinutes}
                {t.common.min})
              </p>
            </div>
          </div>
        </div>
      ),
    });
  }

  if (readyRolloverItem && onCookRolloverMorph) {
    contextualItems.push({
      key: "rollover_morph",
      render: (compact) => (
        <div
          key="rollover_morph"
          data-testid="rollover-morph-ready-banner"
          className={`editorial-card border-amber-500/35 bg-amber-500/10 flex items-center justify-between gap-2 ${
            compact ? "rounded-xl p-2 px-2.5" : "rounded-2xl p-2.5 px-3"
          }`}
        >
          <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-800 dark:text-amber-300 shrink-0">
              {t.wizard.morphReadyLabel}
            </span>
            <p className="text-xs font-bold text-foreground truncate">
              {ti(readyRolloverItem.name)}{" "}
              {readyRolloverItem.amount ? `(${readyRolloverItem.amount})` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              void triggerMediumHaptic();
              onCookRolloverMorph(readyRolloverItem);
            }}
            className="px-2.5 py-1 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shrink-0 shadow-xs active:scale-95 transition-all cursor-pointer"
          >
            {t.wizard.morphBtn}
          </button>
        </div>
      ),
    });
  }

  if (peakRescueNudge && onActPeakRescue) {
    contextualItems.push({
      key: "peak_rescue",
      render: (compact) => (
        <div
          key="peak_rescue"
          data-testid="peak-rescue-nudge-banner"
          className={`editorial-card border-orange-500/35 bg-orange-500/10 flex items-center justify-between gap-2 ${
            compact ? "rounded-xl p-2 px-2.5" : "rounded-2xl p-2.5 px-3"
          }`}
        >
          <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-orange-800 dark:text-orange-300 shrink-0">
              {t.wizard.peakFreshnessHours.replace(
                "{hours}",
                String(Math.max(1, Math.round(peakRescueNudge.hoursRemaining))),
              )}
            </span>
            <p className="text-xs font-bold text-foreground truncate">
              {t.wizard.rescueTonightPrompt.replace("{item}", ti(peakRescueNudge.itemName))}
            </p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                void triggerMediumHaptic();
                onActPeakRescue();
              }}
              className="px-2.5 py-1 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs shadow-xs active:scale-95 transition-all cursor-pointer"
            >
              {t.pantry.cookNow}
            </button>
            {onDismissPeakRescue && (
              <button
                type="button"
                onClick={onDismissPeakRescue}
                className="p-1 rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label={t.wizard.dismissFreshnessAria}
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>
      ),
    });
  }

  const isCompactLayout = hasPrimaryHub || contextualItems.length > 1;
  const hasUrgentIncomingVote = contextualItems[0]?.key === "incoming_vote";
  const defaultVisibleCount = hasPrimaryHub && !hasUrgentIncomingVote ? 0 : 1;
  const visibleContextualItems = showAllUpdates
    ? contextualItems
    : contextualItems.slice(0, defaultVisibleCount);
  const hiddenContextualCount = contextualItems.length - visibleContextualItems.length;
  const hidePrimaryBehindToggle = hasPrimaryHub && hasUrgentIncomingVote && !showAllUpdates;
  const effectiveHiddenCount = hiddenContextualCount + (hidePrimaryBehindToggle ? 1 : 0);
  const canToggleUpdates =
    effectiveHiddenCount > 0 ||
    (showAllUpdates &&
      (contextualItems.length > defaultVisibleCount || (hasPrimaryHub && hasUrgentIncomingVote)));

  const extraContextualPills =
    contextualItems.length > 0 ? (
      <div className={`${isCompactLayout ? "space-y-1.5 mb-2.5" : "space-y-2 mb-3"}`}>
        {visibleContextualItems.map((item) => item.render(isCompactLayout))}
        {canToggleUpdates && (
          <button
            type="button"
            data-testid="alert-hub-more-updates-btn"
            onClick={() => setShowAllUpdates((prev) => !prev)}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-xl border border-border/60 bg-secondary/45 hover:bg-secondary/75 text-[11px] font-semibold text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <span>
              {showAllUpdates
                ? t.wizard.hideExtraUpdates
                : effectiveHiddenCount === 1
                  ? t.wizard.moreKitchenUpdatesOne
                  : t.wizard.moreKitchenUpdatesMany.replace(
                      "{count}",
                      String(effectiveHiddenCount),
                    )}
            </span>
          </button>
        )}
      </div>
    ) : null;

  const isPlanCompleted =
    activeFridgePlan?.nights && activeFridgePlan.nights.every((n) => n.isCompleted);

  let primaryHubCard: React.ReactNode = null;

  // CASE 1: BOTH active cook and active fridge plan exist -> Sleek Unified Consolidated Hub
  if (activeCookData && activeFridgePlan && currentNight && !isPlanCompleted) {
    primaryHubCard = (
      <div
        data-testid="consolidated-alert-hub"
        className="editorial-card rounded-2xl p-3 sm:p-3.5 relative z-20 shrink-0 mb-3 animate-in fade-in slide-in-from-top-2 duration-200"
      >
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold uppercase tracking-wider text-primary bg-primary/12 px-2 py-0.5 rounded-md shrink-0">
              <Clock size={11} className="shrink-0" />
              <span>{t.wizard.activeKitchenTasks.replace("{count}", "2")}</span>
            </span>
            <span className="font-display text-xs font-bold text-foreground truncate">
              {activeCookData.title}
            </span>
          </div>
          <button
            type="button"
            onClick={onDismissCook}
            className="p-1 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer shrink-0"
            aria-label={t.wizard.dismissAlertHubAria}
            title={t.wizard.dismissActiveCookTitle}
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex items-center gap-1.5 xs:gap-2">
          <button
            type="button"
            onClick={() => {
              void triggerLightHaptic();
              onResumeCook();
            }}
            className="flex-1 min-w-0 flex items-center justify-center gap-1 xs:gap-1.5 py-2 px-2.5 rounded-xl bg-primary hover:opacity-95 text-primary-foreground font-bold text-xs shadow-xs active:scale-95 transition-all cursor-pointer"
          >
            <Flame size={13} className="shrink-0 animate-pulse" />
            <span className="hidden sm:inline truncate">
              {t.wizard.resumeCookStep.replace("{step}", String(activeCookData.stepNumber))}
            </span>
            <span className="sm:hidden truncate">
              {t.wizard.resumeStepShort.replace("{step}", String(activeCookData.stepNumber))}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              void triggerMediumHaptic();
              onCookPlanNight(currentNight);
            }}
            className="flex-1 min-w-0 flex items-center justify-center gap-1 xs:gap-1.5 py-2 px-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs shadow-xs active:scale-95 transition-all cursor-pointer"
          >
            {currentNight.feasibilityStatus === "depleted_early" ? (
              <AlertTriangle size={13} className="shrink-0 text-amber-300" />
            ) : (
              <Calendar size={13} className="shrink-0" />
            )}
            <span className="hidden sm:inline truncate">
              {t.wizard.planNightFraction.replace("{night}", String(currentNight.nightNumber))}
            </span>
            <span className="sm:hidden truncate">
              {t.wizard.planNightShort.replace("{night}", String(currentNight.nightNumber))}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              void triggerLightHaptic();
              onViewPlan();
            }}
            className="p-2 rounded-xl border border-border/80 bg-background hover:bg-secondary text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
            title={t.wizard.view3NightArc}
            aria-label={t.wizard.view3NightArc}
          >
            <ChevronRight size={15} />
          </button>
        </div>
      </div>
    );
  } else if (activeCookData) {
    // CASE 2: ONLY activeCookData exists
    primaryHubCard = (
      <div
        data-testid="active-cook-banner"
        className="editorial-card p-3 sm:p-3.5 rounded-2xl flex items-center justify-between gap-2.5 animate-in fade-in slide-in-from-top-2 duration-200 relative z-20 shrink-0 mb-3"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
            <Flame size={18} className="animate-pulse" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-bold uppercase tracking-wider text-primary bg-primary/10 px-1.5 py-0.5 rounded-md">
                {t.header.cookingInProgress}
              </span>
              <span className="text-xs text-muted-foreground font-medium">
                {t.common.step} {activeCookData.stepNumber}
              </span>
            </div>
            <p className="font-display text-sm font-bold text-foreground truncate mt-0.5">
              {activeCookData.title}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onResumeCook}
            className="px-3.5 py-1.5 rounded-xl bg-primary hover:opacity-95 text-primary-foreground font-bold text-xs shadow-xs active:scale-95 transition-all cursor-pointer flex items-center gap-1"
          >
            <span>{t.header.resumeCooking}</span>
          </button>
          <button
            type="button"
            onClick={onDismissCook}
            className="p-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors cursor-pointer"
            aria-label={t.header.dismissBanner}
            title={t.header.dismissBanner}
          >
            <X size={16} />
          </button>
        </div>
      </div>
    );
  } else if (activeFridgePlan && currentNight) {
    // CASE 3: ONLY activeFridgePlan exists
    if (isPlanCompleted) {
      primaryHubCard = (
        <div className="mb-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3 shadow-sm animate-in fade-in relative z-20 shrink-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Sparkles className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div>
                <h4 className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                  {t.wizard.fridgeExhaustedTitle}
                </h4>
                <p className="text-[11px] text-muted-foreground">{t.wizard.fridgeExhaustedDesc}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissPlan}
              className="p-1 rounded-full text-muted-foreground hover:text-foreground"
              aria-label={t.wizard.dismissCompletionAria}
            >
              <X size={15} />
            </button>
          </div>
        </div>
      );
    } else {
      primaryHubCard = (
        <div
          data-testid="consolidated-alert-hub"
          className="mb-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/5 p-3 sm:p-3.5 shadow-sm animate-in fade-in relative z-20 shrink-0"
        >
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {currentNight.feasibilityStatus === "depleted_early" ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="h-3 w-3" />
                    {t.wizard.pantryDepletedEarly.replace(
                      "{night}",
                      String(currentNight.nightNumber),
                    )}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                    <Calendar className="h-3 w-3" />
                    {t.wizard.nightReady.replace("{night}", String(currentNight.nightNumber))}
                  </span>
                )}
                {activeFridgePlan.source === "offline_template" && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    <Sparkles className="h-3 w-3" />
                    {t.wizard.offlineBadge}
                  </span>
                )}
                <span className="text-[11px] font-semibold text-muted-foreground">
                  • {currentNight.timeMinutes}m
                </span>
              </div>
              <h3 className="mt-1 text-sm font-bold text-foreground">
                {currentNight.dish?.title ||
                  t.wizard.nightNumberTitle.replace("{night}", String(currentNight.nightNumber))}
              </h3>
              {currentNight.rolloverNote && (
                <p className="mt-0.5 text-xs text-muted-foreground line-clamp-1">
                  {currentNight.rolloverNote}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={onDismissPlan}
              className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              aria-label={t.wizard.dismissPlanBannerAria}
            >
              <X size={16} />
            </button>
          </div>

          <div className="mt-2.5 flex items-center gap-2 flex-wrap sm:flex-nowrap">
            <button
              type="button"
              onClick={() => {
                void triggerMediumHaptic();
                onCookPlanNight(currentNight);
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 sm:px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition-transform active:scale-95 hover:bg-emerald-700 cursor-pointer shrink-0"
            >
              <Play className="h-3 w-3 fill-current shrink-0" />
              <span className="hidden sm:inline">
                {t.wizard.planNightFraction.replace("{night}", String(currentNight.nightNumber))}
              </span>
              <span className="sm:hidden">
                {t.wizard.planNightShort.replace("{night}", String(currentNight.nightNumber))}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                void triggerLightHaptic();
                onViewPlan();
              }}
              className="rounded-xl border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors flex items-center gap-1 cursor-pointer shrink-0"
            >
              {t.wizard.viewArc}
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      );
    }
  }

  return (
    <>
      {hasPrimaryHub && !hasUrgentIncomingVote ? (
        <>
          {primaryHubCard}
          {extraContextualPills}
        </>
      ) : (
        <>
          {extraContextualPills}
          {!hidePrimaryBehindToggle && primaryHubCard}
        </>
      )}
    </>
  );
}
