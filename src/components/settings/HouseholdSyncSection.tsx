import React, { useState } from "react";
import { Check, Copy, LogOut, Users } from "lucide-react";
import { toast } from "sonner";
import type { LocalHouseholdConnection } from "@/services/householdSyncService";
import { useTranslation } from "@/lib/i18n";
import { SettingsActionRow, SettingsSection } from "./SettingsPrimitives";

interface HouseholdSyncSectionProps {
  householdConn: LocalHouseholdConnection | null;
  joinCodeInput: string;
  householdBusy: boolean;
  onJoinCodeChange: (value: string) => void;
  onCreateHousehold: () => Promise<void>;
  onJoinHousehold: (e: React.FormEvent) => Promise<void>;
  onLeaveHousehold: () => Promise<void>;
}

export function HouseholdSyncSection({
  householdConn,
  joinCodeInput,
  householdBusy,
  onJoinCodeChange,
  onCreateHousehold,
  onJoinHousehold,
  onLeaveHousehold,
}: HouseholdSyncSectionProps) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  const handleCopyCode = () => {
    if (!householdConn) return;
    if (navigator?.clipboard?.writeText) {
      void navigator.clipboard.writeText(householdConn.inviteCode);
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
    toast.success(t.settings.householdCodeCopied);
  };

  const statusBadge = householdConn ? (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
        householdConn.mode === "cloud"
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          : "border-border bg-muted/70 text-muted-foreground"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          householdConn.mode === "cloud" ? "bg-emerald-500" : "bg-muted-foreground"
        }`}
      />
      {householdConn.mode === "cloud" ? t.settings.liveCloudSyncBadge : t.settings.localReadyBadge}
    </span>
  ) : undefined;

  return (
    <SettingsSection
      title={t.settings.householdSyncTitle}
      icon={<Users size={16} />}
      badge={statusBadge}
      testId="settings-household-section"
    >
      <div className="p-4 space-y-3.5">
        <p className="text-xs text-muted-foreground leading-relaxed">
          {t.settings.householdSyncDesc}
        </p>

        {householdConn ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/6 px-3.5 py-3 min-w-0">
              <div className="min-w-0 space-y-0.5">
                <span className="editorial-kicker block truncate">
                  {t.settings.inviteCodeLabel.replace(
                    "{mode}",
                    householdConn.mode === "cloud"
                      ? t.settings.liveCloudSyncBadge
                      : t.settings.localReadyBadge,
                  )}
                </span>
                <span className="font-mono text-lg font-bold tracking-[0.18em] text-foreground tabular-nums">
                  {householdConn.inviteCode}
                </span>
              </div>
              <button
                type="button"
                onClick={handleCopyCode}
                className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-border/80 bg-card px-3 h-9 text-xs font-medium text-foreground shadow-2xs hover:bg-secondary/70 transition cursor-pointer"
              >
                {copied ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                <span>{t.settings.copyBtn}</span>
              </button>
            </div>
            {householdConn.mode === "local" && (
              <p
                data-testid="household-local-mode-notice"
                className="rounded-xl border border-border/70 bg-muted/50 px-3 py-2 text-[11px] text-muted-foreground leading-relaxed"
              >
                {t.settings.localModeSyncNotice}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3 min-w-0">
            <button
              type="button"
              disabled={householdBusy}
              onClick={() => void onCreateHousehold()}
              className="w-full h-10 rounded-xl editorial-button-primary px-4 text-xs font-semibold transition hover:opacity-95 cursor-pointer disabled:opacity-50 active-press"
            >
              {t.settings.createHouseholdBtn}
            </button>

            <form onSubmit={(e) => void onJoinHousehold(e)} className="flex flex-col gap-2 min-w-0">
              <input
                type="text"
                maxLength={6}
                placeholder={t.settings.inviteCodePlaceholder}
                value={joinCodeInput}
                onChange={(e) => onJoinCodeChange(e.target.value.toUpperCase())}
                className="min-w-0 w-full h-9 rounded-xl border border-input bg-background px-3 font-mono text-sm uppercase tracking-widest placeholder:font-sans placeholder:text-xs placeholder:normal-case placeholder:tracking-normal outline-none transition focus:border-primary/60 focus:ring-2 focus:ring-primary/15"
              />
              <button
                type="submit"
                disabled={householdBusy || joinCodeInput.trim().length < 6}
                className="w-full h-9 rounded-xl border border-primary/35 bg-primary/10 px-3.5 text-xs font-semibold text-primary hover:bg-primary/18 transition disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
              >
                {t.settings.joinHouseholdBtn}
              </button>
            </form>
          </div>
        )}
      </div>

      {householdConn && (
        <SettingsActionRow
          icon={<LogOut size={15} />}
          title={t.settings.leaveHouseholdBtn}
          disabled={householdBusy}
          onClick={() => void onLeaveHousehold()}
        />
      )}
    </SettingsSection>
  );
}
