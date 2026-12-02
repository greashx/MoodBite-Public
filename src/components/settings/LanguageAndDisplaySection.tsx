import React from "react";
import { Check, Globe, Monitor, Moon, Sun } from "lucide-react";
import type { CurrencyPreference, ThemePreference, UserPreferences } from "@/lib/moodbite/types";
import { LANGUAGE_LIST, useTranslation, type AppLanguage } from "@/lib/i18n";
import { SettingsSection } from "./SettingsPrimitives";

interface LanguageAndDisplaySectionProps {
  lang: AppLanguage;
  prefs: UserPreferences;
  onLanguageSelect: (nextLang: AppLanguage) => void;
  onThemeChange: (nextTheme: ThemePreference) => void;
  onSave: (nextPrefs: UserPreferences) => void;
}

export function LanguageSection({
  lang,
  onLanguageSelect,
}: {
  lang: AppLanguage;
  onLanguageSelect: (nextLang: AppLanguage) => void;
}) {
  const { t } = useTranslation();
  return (
    <SettingsSection
      title={t.settings.languageSection}
      icon={<Globe size={16} />}
      testId="settings-language-section"
    >
      <div className="p-4 space-y-3">
        <p className="text-xs text-muted-foreground leading-relaxed">
          {t.settings.languageSubtitle}
        </p>
        <div className="grid grid-cols-3 gap-2">
          {LANGUAGE_LIST.map((item) => {
            const isActive = lang === item.code;
            return (
              <button
                key={item.code}
                type="button"
                data-testid={`lang-option-${item.code}`}
                onClick={() => onLanguageSelect(item.code)}
                aria-pressed={isActive}
                className={`relative flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl border text-xs font-medium transition-all cursor-pointer ${
                  isActive
                    ? "bg-primary/8 text-foreground border-primary/60 shadow-2xs ring-1 ring-primary/20 font-semibold"
                    : "bg-background/60 text-muted-foreground border-border/70 hover:text-foreground hover:border-border hover:bg-muted/35"
                }`}
              >
                {isActive && (
                  <span className="absolute top-1.5 right-1.5 flex h-3.5 w-3.5 items-center justify-center rounded-full bg-primary text-primary-foreground">
                    <Check size={9} strokeWidth={3} />
                  </span>
                )}
                <span className="text-base leading-none">{item.flag}</span>
                <span className="truncate max-w-full">{item.nativeLabel}</span>
              </button>
            );
          })}
        </div>
      </div>
    </SettingsSection>
  );
}

export function DisplayAppearanceControls({
  prefs,
  onThemeChange,
}: Pick<LanguageAndDisplaySectionProps, "prefs" | "onThemeChange">) {
  const { t } = useTranslation();

  const themeOptions: Array<{
    id: ThemePreference;
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: "system", label: t.settings.themeSystem, icon: <Monitor size={14} /> },
    {
      id: "light",
      label: t.settings.themeLight,
      icon: <Sun size={14} className="text-amber-500" />,
    },
    {
      id: "dark",
      label: t.settings.themeDark,
      icon: <Moon size={14} className="text-primary" />,
    },
  ];

  return (
    <div className="px-4 py-4 space-y-3">
      <div className="space-y-0.5">
        <h4 className="text-sm font-medium text-foreground">{t.settings.appearance}</h4>
        <p className="text-xs text-muted-foreground leading-relaxed">{t.settings.appearanceDesc}</p>
      </div>

      {/* 3-Option Segmented Control */}
      <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-muted/65 border border-border/50">
        {themeOptions.map((opt) => {
          const isActive = prefs.themePreference === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => onThemeChange(opt.id)}
              className={`flex flex-col sm:flex-row items-center justify-center gap-1.5 py-2 px-2 rounded-lg text-xs transition-all cursor-pointer ${
                isActive
                  ? "bg-card text-foreground shadow-xs font-semibold border border-border/50"
                  : "text-muted-foreground font-medium hover:text-foreground hover:bg-background/40"
              }`}
            >
              {opt.icon}
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>

      <p className="text-[11px] text-muted-foreground leading-relaxed">
        {prefs.themePreference === "system" && t.settings.themeSystemDesc}
        {prefs.themePreference === "light" && t.settings.themeLightDesc}
        {prefs.themePreference === "dark" && t.settings.themeDarkDesc}
      </p>
    </div>
  );
}

export function MeasurementAndCurrencyControls({
  prefs,
  onSave,
}: Pick<LanguageAndDisplaySectionProps, "prefs" | "onSave">) {
  const { t } = useTranslation();

  const unitOptions: Array<{
    id: UserPreferences["unitSystem"];
    label: string;
    desc: string;
  }> = [
    {
      id: "smart_hybrid",
      label: t.settings.smartHybrid,
      desc: t.settings.smartHybridDesc,
    },
    {
      id: "metric",
      label: t.settings.metric,
      desc: t.settings.metricDesc,
    },
    {
      id: "imperial_spoons",
      label: t.settings.imperialSpoons,
      desc: t.settings.imperialSpoonsDesc,
    },
  ];

  const currencyOptions: Array<{ id: CurrencyPreference; label: string }> = [
    { id: "auto", label: t.settings.currencyAuto.split(" ")[0] || "Auto" },
    { id: "USD", label: "$ USD" },
    { id: "EUR", label: "€ EUR" },
    { id: "RUB", label: "₽ RUB" },
    { id: "GBP", label: "£ GBP" },
  ];

  return (
    <>
      {/* Measurement System */}
      <div className="px-4 py-4 space-y-3">
        <p className="text-sm font-medium text-foreground">{t.settings.measurementSystem}</p>
        <div className="rounded-xl border border-border/70 divide-y divide-border/60 overflow-hidden bg-background/45">
          {unitOptions.map((opt) => {
            const isSelected = prefs.unitSystem === opt.id;
            return (
              <label
                key={opt.id}
                className={`flex items-start gap-3 px-3.5 py-3 cursor-pointer transition-colors ${
                  isSelected ? "bg-primary/6" : "hover:bg-muted/40"
                }`}
              >
                <input
                  type="radio"
                  name="unitSystem"
                  value={opt.id}
                  checked={isSelected}
                  onChange={() => onSave({ ...prefs, unitSystem: opt.id })}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                    isSelected
                      ? "border-primary bg-primary"
                      : "border-muted-foreground/40 bg-background"
                  }`}
                >
                  {isSelected && (
                    <span className="h-1.5 w-1.5 rounded-full bg-primary-foreground" />
                  )}
                </span>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-medium text-foreground leading-snug">{opt.label}</p>
                  <p className="text-xs text-muted-foreground leading-relaxed">{opt.desc}</p>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* Rescued Grocery Currency Selector */}
      <div className="px-4 py-4 space-y-3">
        <div className="space-y-0.5">
          <p className="text-sm font-medium text-foreground">{t.settings.currencyLabel}</p>
          <p className="text-xs text-muted-foreground leading-relaxed">{t.settings.currencyDesc}</p>
        </div>
        <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-muted/65 border border-border/50">
          {currencyOptions.map((opt) => {
            const active = (prefs.currencyPreference || "auto") === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSave({ ...prefs, currencyPreference: opt.id })}
                className={`py-2 px-1 rounded-lg text-xs transition-all cursor-pointer min-w-0 truncate ${
                  active
                    ? "bg-card text-foreground shadow-xs font-semibold border border-border/50"
                    : "text-muted-foreground font-medium hover:text-foreground hover:bg-background/40"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
}
