import React, { useState } from "react";
import { Check, Copy, Download, FileText, Info, ShieldCheck, Trash2, X } from "lucide-react";
import { useTranslation } from "@/lib/i18n";
import { SettingsActionRow, SettingsSection } from "./SettingsPrimitives";

interface AppDebugInfo {
  version: string;
  build: string;
  platform: string;
  environment: string;
}

interface PrivacyAndAboutSectionProps {
  debugInfo: AppDebugInfo;
  onExportData: () => void;
  onRequestEraseAll: () => void;
  onOpenPrivacy: () => void;
  onOpenTerms: () => void;
  onCopyDebugInfo: () => void;
}

export function PrivacyAndAboutSection({
  debugInfo,
  onExportData,
  onRequestEraseAll,
  onOpenPrivacy,
  onOpenTerms,
  onCopyDebugInfo,
}: PrivacyAndAboutSectionProps) {
  const { t } = useTranslation();
  const [copiedDebug, setCopiedDebug] = useState(false);

  const handleCopyDebug = () => {
    onCopyDebugInfo();
    setCopiedDebug(true);
    window.setTimeout(() => setCopiedDebug(false), 1800);
  };

  return (
    <>
      <SettingsSection title={t.settings.dataPrivacy} icon={<ShieldCheck size={16} />}>
        <div className="p-4 space-y-3.5">
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t.settings.dataPrivacyDesc}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onExportData}
              className="flex items-center justify-center gap-2 h-10 rounded-xl border border-border/80 bg-background px-3 text-xs font-medium text-foreground hover:bg-muted/50 transition cursor-pointer"
            >
              <Download size={14} className="text-muted-foreground" />
              <span>{t.settings.exportData}</span>
            </button>

            <button
              type="button"
              onClick={onRequestEraseAll}
              className="flex items-center justify-center gap-2 h-10 rounded-xl border border-destructive/25 bg-destructive/8 text-destructive px-3 text-xs font-medium hover:bg-destructive/15 transition cursor-pointer"
            >
              <Trash2 size={14} />
              <span>{t.settings.eraseAllData}</span>
            </button>
          </div>
        </div>

        <SettingsActionRow
          icon={<FileText size={15} />}
          title={t.settings.privacyPolicy}
          onClick={onOpenPrivacy}
        />

        <SettingsActionRow
          icon={<FileText size={15} />}
          title={t.settings.termsOfService}
          onClick={onOpenTerms}
        />
      </SettingsSection>

      {/* Quiet App Version & Build Colophon */}
      <footer className="rounded-2xl border border-border/60 bg-muted/25 px-4 py-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Info size={14} className="text-muted-foreground" />
            <span className="text-xs font-medium text-foreground">{t.settings.appVersion}</span>
          </div>
          <button
            type="button"
            onClick={handleCopyDebug}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border/60 bg-background/80 px-2.5 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-background transition cursor-pointer"
            title={t.settings.copyDebugInfo}
          >
            {copiedDebug ? <Check size={11} className="text-emerald-500" /> : <Copy size={11} />}
            <span>{t.settings.copyDebugInfo}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl bg-background/70 border border-border/50 px-3 py-2">
            <span className="editorial-kicker block">{t.settings.version}</span>
            <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
              v{debugInfo.version}
            </span>
            <span className="text-[11px] text-muted-foreground ml-1.5">({debugInfo.build})</span>
          </div>
          <div className="rounded-xl bg-background/70 border border-border/50 px-3 py-2">
            <span className="editorial-kicker block">{t.settings.environment}</span>
            <span className="font-mono text-xs font-semibold text-foreground capitalize">
              {debugInfo.environment}
            </span>
            <span className="text-[11px] text-muted-foreground ml-1.5">({debugInfo.platform})</span>
          </div>
        </div>
      </footer>
    </>
  );
}

export function LegalDocumentModal({
  doc,
  onClose,
}: {
  doc: "privacy" | "terms";
  onClose: () => void;
}) {
  const { t } = useTranslation();

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={doc === "privacy" ? t.settings.privacyPolicy : t.settings.termsOfService}
      onClick={onClose}
      className="absolute inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[82vh] w-full max-w-md flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between border-b border-border/70 px-5 py-3.5">
          <h3 className="font-display text-base font-semibold flex items-center gap-2 text-foreground">
            <FileText size={16} className="text-primary" />
            {doc === "privacy" ? t.settings.privacyPolicy : t.settings.termsOfService}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition cursor-pointer"
            aria-label={t.settings.closeLegalDocAria}
          >
            <X size={17} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 text-xs text-muted-foreground space-y-3 leading-relaxed">
          {doc === "privacy" ? (
            <>
              <p className="font-semibold text-foreground">Effective Date: October 2026</p>
              <p>
                <strong className="text-foreground">1. Local-First Data Storage:</strong> MoodBite
                stores your pantry inventory, cooking history, dietary preferences, and active
                cooking timers locally on your device using browser storage (
                <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground">
                  localStorage
                </code>
                ,{" "}
                <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground">
                  sessionStorage
                </code>
                , IndexedDB, and offline PWA cache). No personal account or sign-up is required.
              </p>
              <p>
                <strong className="text-foreground">
                  2. Online Recipe, Voice &amp; Household Cloud Features:
                </strong>{" "}
                When you generate recipes online or use Studio narration, your ingredient list,
                equipment, dietary filters, or active step text are sent over encrypted HTTPS to
                OpenRouter or Google Cloud Text-to-Speech strictly to fulfill your request. If you
                opt into Household Sync or Partner Dinner Voting, MoodBite signs in anonymously via
                Firebase Authentication and stores your anonymous UID, optional cook display name,
                shared pantry items, active cook status, and 12-hour vote ballots in Google Cloud
                Firestore. No advertising SDKs are used.
              </p>
              <p>
                <strong className="text-foreground">3. Microphone &amp; Device Permissions:</strong>{" "}
                Microphone access (
                <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground">
                  RECORD_AUDIO
                </code>
                ) is used only when you actively enable hands-free voice commands or voice pantry
                input. Audio is processed transiently for speech recognition and is never stored.
              </p>
              <p>
                <strong className="text-foreground">4. Data Portability &amp; Deletion:</strong> You
                can export a full JSON copy of your local data or erase all stored device data at
                any time using the &quot;Export My Cooking Data&quot; and &quot;Erase All Kitchen
                Data&quot; controls in Settings. Erasing data wipes local storage, IndexedDB, and
                cached audio, and removes your anonymous UID from any synced household (deleting the
                household document if you are the last member; shared pantry entries remain visible
                to remaining household members until edited or removed).
              </p>
            </>
          ) : (
            <>
              <p className="font-semibold text-foreground">Effective Date: October 2026</p>
              <p>
                <strong className="text-foreground">
                  1. Culinary &amp; Food Safety Responsibility:
                </strong>{" "}
                MoodBite provides algorithmic and AI-assisted cooking suggestions based on the
                ingredients you enter. You are responsible for inspecting ingredient freshness,
                preventing kitchen hazards, and verifying safe internal cooking temperatures (e.g.,
                165°F / 74°C for poultry) using a food thermometer.
              </p>
              <p>
                <strong className="text-foreground">2. Allergen &amp; Dietary Disclaimer:</strong>{" "}
                While MoodBite includes allergen and dietary hard-block filters, automated
                suggestions cannot verify packaged food labels or manufacturing cross-contamination.
                Always check product packaging for allergens before consumption.
              </p>
              <p>
                <strong className="text-foreground">3. Nutritional Estimates:</strong> Calorie and
                macronutrient figures are approximate estimates for general meal planning and do not
                constitute medical or certified dietetic advice.
              </p>
            </>
          )}
        </div>
        <div className="border-t border-border/70 px-5 py-3 flex items-center justify-between bg-muted/20">
          <a
            href={doc === "privacy" ? "/privacy.html" : "/terms.html"}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-medium text-primary hover:underline"
          >
            {t.settings.openStandalonePage}
          </a>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90 transition cursor-pointer"
          >
            {t.common.done}
          </button>
        </div>
      </div>
    </div>
  );
}
