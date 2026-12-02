import React, { useEffect, useState } from "react";
import { BellRing, Check, Clock, Copy, Share2, Sparkles, Utensils, Vote, X } from "lucide-react";
import { toast } from "sonner";
import {
  castPartnerVote,
  isPartnerVoteExpired,
  type PartnerVoteOption,
  type PartnerVoteSession,
} from "@/services/householdSyncService";
import { triggerLightHaptic, triggerSuccessHaptic } from "@/lib/native/haptics";
import { useTranslation } from "@/lib/i18n";

interface PartnerVoteBallotModalProps {
  session: PartnerVoteSession;
  mode: "share" | "ballot";
  shareUrl?: string | undefined;
  notifiedHousehold?: boolean | undefined;
  onClose: () => void;
  onVoteCast?: ((updated: PartnerVoteSession) => void) | undefined;
  onCookWinningOption?: ((optionId: string) => void) | undefined;
}

export function PartnerVoteBallotModal({
  session,
  mode,
  shareUrl,
  notifiedHousehold,
  onClose,
  onVoteCast,
  onCookWinningOption,
}: PartnerVoteBallotModalProps) {
  const { t, tCuisine } = useTranslation();
  const [pledgeDishes, setPledgeDishes] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [localSession, setLocalSession] = useState<PartnerVoteSession>(session);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const activeSession = session.selectedOptionId ? session : localSession;
  const expired = isPartnerVoteExpired(activeSession);
  const winningOption: PartnerVoteOption | null =
    activeSession.selectedOptionId === activeSession.optionA.id
      ? activeSession.optionA
      : activeSession.selectedOptionId === activeSession.optionB.id
        ? activeSession.optionB
        : null;

  const writeToClipboardSafely = async (text: string, successToast: string): Promise<boolean> => {
    if (typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      toast.error(t.settings.ballotClipboardError);
      return false;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast.success(successToast);
      return true;
    } catch {
      toast.error(t.settings.ballotClipboardError);
      return false;
    }
  };

  const handleCopyShareLink = async () => {
    if (!shareUrl) return;
    void triggerLightHaptic();
    const message = t.settings.ballotShareMessage.replace("{url}", shareUrl);
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: t.settings.ballotShareTitle,
          text: t.settings.ballotShareText,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or share unsupported; fall back to clipboard
      }
    }
    await writeToClipboardSafely(message, t.settings.ballotCopiedToast);
  };

  const handlePickOption = async (option: PartnerVoteOption) => {
    if (submitting || expired || Boolean(activeSession.selectedOptionId)) return;
    setSubmitting(true);
    try {
      const updated = await castPartnerVote({
        session: activeSession,
        selectedOptionId: option.id,
        pledgeDishes,
      });
      setLocalSession(updated);
      void triggerSuccessHaptic();
      toast.success(t.settings.ballotVotedSuccessToast.replace("{title}", option.title));
      onVoteCast?.(updated);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t.settings.ballotSubmitError);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === "ballot" ? t.settings.ballotKickerBallot : t.settings.ballotKickerShare}
      data-testid="partner-vote-modal"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-xs p-3 sm:p-4 animate-in fade-in"
    >
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-5 sm:p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3 border-b border-border/60 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/12 text-primary shrink-0">
              <Vote size={20} />
            </div>
            <div>
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-primary block">
                {mode === "ballot" ? t.settings.ballotKickerBallot : t.settings.ballotKickerShare}
              </span>
              <h3 className="font-display text-base sm:text-lg font-bold text-foreground leading-tight">
                {winningOption
                  ? t.settings.ballotWinnerTitle.replace("{title}", winningOption.title)
                  : mode === "ballot"
                    ? t.settings.ballotCreatorAsks.replace("{name}", activeSession.creatorName)
                    : notifiedHousehold || Boolean(activeSession.householdId)
                      ? t.settings.ballotSentTitle
                      : t.settings.ballotSendTitle}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
            aria-label={t.common.close}
          >
            <X size={18} />
          </button>
        </div>

        {mode === "share" &&
          !winningOption &&
          (notifiedHousehold || Boolean(activeSession.householdId)) && (
            <div
              data-testid="partner-vote-household-sent-banner"
              className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-3 flex items-center gap-2.5 text-xs text-emerald-900 dark:text-emerald-200"
            >
              <BellRing size={16} className="text-emerald-600 shrink-0 animate-pulse" />
              <div>
                <span className="font-bold block">{t.settings.ballotNotifiedBanner}</span>
                <span className="text-[11px] text-muted-foreground">
                  {t.settings.ballotWaitingSubtext}
                </span>
              </div>
            </div>
          )}

        {expired && !winningOption ? (
          <div className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4 text-xs text-destructive font-semibold">
            {t.settings.ballotExpiredNotice}
          </div>
        ) : null}

        {/* Head-to-Head 2-Option Cards */}
        <div className="grid grid-cols-1 gap-3">
          {[
            { label: t.settings.ballotOptionA, opt: activeSession.optionA },
            { label: t.settings.ballotOptionB, opt: activeSession.optionB },
          ].map(({ label, opt }) => {
            const isSelected = activeSession.selectedOptionId === opt.id;
            return (
              <div
                key={opt.id}
                className={`rounded-2xl border p-4 transition-all ${
                  isSelected
                    ? "border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/35"
                    : "border-border/80 bg-secondary/25"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-primary bg-primary/10 px-2 py-0.5 rounded-full">
                    {label} • {tCuisine(opt.cuisineTag)}
                  </span>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                    <Clock size={12} />
                    <span>
                      {opt.timeMinutes} {t.common.min}
                    </span>
                  </div>
                </div>
                <h4 className="font-display text-base font-bold text-foreground">{opt.title}</h4>
                {opt.subtitle && (
                  <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                    {opt.subtitle}
                  </p>
                )}
                <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1 rounded-md bg-background/80 border border-border/60 px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                    <Utensils size={10} />
                    <span>{opt.sinkSummary}</span>
                  </span>

                  {mode === "ballot" && !winningOption && !expired && (
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => void handlePickOption(opt)}
                      className="px-3.5 py-1.5 rounded-xl bg-primary text-primary-foreground text-xs font-bold shadow-xs hover:opacity-95 active:scale-95 transition-all cursor-pointer"
                    >
                      {t.settings.ballotPickBtn.replace("{label}", label)}
                    </button>
                  )}

                  {isSelected && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                      <Check size={14} strokeWidth={2.5} /> {t.settings.ballotChosenBadge}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Dish-Washing Pledge Toggle on Ballot */}
        {mode === "ballot" && !winningOption && !expired && (
          <label className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/8 p-3 cursor-pointer select-none">
            <div className="text-xs">
              <span className="font-bold text-foreground block">
                {t.settings.ballotPledgeTitle}
              </span>
              <span className="text-[11px] text-muted-foreground">
                {t.settings.ballotPledgeSubtext}
              </span>
            </div>
            <input
              type="checkbox"
              checked={pledgeDishes}
              onChange={(e) => setPledgeDishes(e.target.checked)}
              className="h-4 w-4 accent-emerald-600 shrink-0"
            />
          </label>
        )}

        {/* Winning Banner + Cook Action */}
        {winningOption && (
          <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/12 p-3.5 space-y-2.5">
            <div className="text-xs font-semibold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
              <Sparkles size={14} className="text-emerald-600 shrink-0" />
              <span>
                {activeSession.voterPledgedDishes
                  ? t.settings.ballotLockedWithPledge
                  : t.settings.ballotLockedReady}
              </span>
            </div>
            {onCookWinningOption && (
              <button
                type="button"
                onClick={() => onCookWinningOption(winningOption.id)}
                className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition-all active:scale-98 cursor-pointer"
              >
                {t.settings.ballotLoadWinnerBtn.replace("{title}", winningOption.title)}
              </button>
            )}
          </div>
        )}

        {/* Share Controls for Cook */}
        {mode === "share" && shareUrl && !winningOption && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyShareLink()}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold shadow-xs transition-all cursor-pointer active:scale-98 ${
                  notifiedHousehold || Boolean(activeSession.householdId)
                    ? "border border-primary/40 bg-primary/10 hover:bg-primary/18 text-primary"
                    : "bg-primary text-primary-foreground hover:opacity-95"
                }`}
              >
                <Share2 size={14} />
                <span>
                  {notifiedHousehold || Boolean(activeSession.householdId)
                    ? t.settings.ballotShareBackupBtn
                    : t.settings.ballotShareLinkBtn}
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  void writeToClipboardSafely(shareUrl, t.settings.ballotUrlCopiedToast)
                }
                className="py-2.5 px-3 rounded-xl border border-border bg-secondary/50 hover:bg-secondary text-foreground text-xs font-semibold cursor-pointer"
                title={t.settings.copyBtn}
                aria-label={t.settings.copyBtn}
              >
                <Copy size={14} />
              </button>
            </div>
            <p className="text-[11px] text-center text-muted-foreground">
              {t.settings.ballotZeroInstallSubtext}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
