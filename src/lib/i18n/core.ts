import { createContext, useContext } from "react";
import { registerMemoryCacheReset } from "@/lib/moodbite/memoryCacheRegistry";
import { type AppLanguage, SUPPORTED_LANGUAGES, LANGUAGE_LIST } from "./types";
import { type TranslationDictionary } from "./dictionary";
import { en } from "./locales/en";
import { ensureDishLocalizerLoaded, isDishLocalizerLoaded } from "./dishLocalizer";

const TRANSLATIONS: Partial<Record<AppLanguage, TranslationDictionary>> & {
  en: TranslationDictionary;
} = {
  en,
};

const localeLoadPromises: Partial<Record<AppLanguage, Promise<TranslationDictionary>>> = {};
export const MOODBITE_LOCALE_LOADED_EVENT = "moodbite-locale-loaded";

function isValidLocaleCode(lang: string): lang is AppLanguage {
  return lang === "en" || lang === "ru" || lang === "de";
}

export async function ensureLocaleLoaded(lang: AppLanguage): Promise<TranslationDictionary> {
  if (!isValidLocaleCode(lang) || lang === "en") {
    return TRANSLATIONS.en;
  }

  const cached = TRANSLATIONS[lang];
  if (cached && isDishLocalizerLoaded()) {
    return cached;
  }

  let pending = localeLoadPromises[lang];
  if (!pending) {
    pending = (async () => {
      const [dict] = await Promise.all([
        cached
          ? Promise.resolve(cached)
          : lang === "ru"
            ? import("./locales/ru").then((mod) => mod.ru)
            : import("./locales/de").then((mod) => mod.de),
        ensureDishLocalizerLoaded(),
      ]);
      TRANSLATIONS[lang] = dict;
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(MOODBITE_LOCALE_LOADED_EVENT, { detail: { lang } }));
      }
      return dict;
    })().catch((err) => {
      delete localeLoadPromises[lang];
      throw err;
    });
    localeLoadPromises[lang] = pending;
  }

  return pending;
}
import {
  translateIngredientName,
  translateEquipmentName,
  translateCategoryName,
  translateCuisineName,
  translateVibePreset,
  translateAllergenName,
  translateSensoryValue,
  translatePreset,
  resolveEnglishCanonicalIngredient,
  resolveCanonicalEquipment,
  resolveCanonicalBadge,
  translateBadgeName,
  translateTrackLabel,
  translateIngredientPhrase,
  translateStepInstruction,
  localizeDishConcept,
} from "./culinaryDictionary";
import {
  getLocalizedSafetyRuleTitle,
  getLocalizedSafetyPrompt,
  getLocalizedConservativeAlternative,
  getLocalizedSafetyCheckRule,
} from "./foodSafetyTranslations";

export {
  type AppLanguage,
  type TranslationDictionary,
  SUPPORTED_LANGUAGES,
  LANGUAGE_LIST,
  TRANSLATIONS,
  translateIngredientName,
  translateEquipmentName,
  translateCategoryName,
  translateCuisineName,
  translateVibePreset,
  translateAllergenName,
  translateSensoryValue,
  translatePreset,
  resolveEnglishCanonicalIngredient,
  resolveCanonicalEquipment,
  resolveCanonicalBadge,
  translateBadgeName,
  translateTrackLabel,
  translateIngredientPhrase,
  translateStepInstruction,
  localizeDishConcept,
  getLocalizedSafetyRuleTitle,
  getLocalizedSafetyPrompt,
  getLocalizedConservativeAlternative,
  getLocalizedSafetyCheckRule,
};

const LANG_STORAGE_KEY = "moodbite_lang";
const PREFS_STORAGE_KEY = "moodbite_prefs";

let memoryLanguage: AppLanguage | null = null;

registerMemoryCacheReset(() => {
  memoryLanguage = null;
});

export function isValidAppLanguage(val: unknown): val is AppLanguage {
  return val === "en" || val === "ru" || val === "de";
}

/**
 * Auto-detects language from browser/device navigator settings.
 * Falls back to "en" in non-browser/SSR/test environments.
 */
export function detectBrowserLanguage(): AppLanguage {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return "en";
  }
  try {
    const candidates: string[] = [];
    if (Array.isArray(navigator.languages)) {
      candidates.push(...navigator.languages);
    }
    if (navigator.language) {
      candidates.push(navigator.language);
    }
    for (const raw of candidates) {
      const lower = (raw || "").toLowerCase().trim();
      if (lower.startsWith("ru")) return "ru";
      if (lower.startsWith("de")) return "de";
      if (lower.startsWith("en")) return "en";
    }
  } catch {
    // ignore
  }
  return "en";
}

/**
 * Returns the currently active language ("en" | "ru" | "de").
 * Checks explicit user preference first, then localStorage, then browser auto-detection.
 */
export function getActiveLanguage(): AppLanguage {
  if (typeof window === "undefined") {
    return memoryLanguage || "en";
  }
  try {
    const explicitLang = window.localStorage?.getItem(LANG_STORAGE_KEY);
    if (isValidAppLanguage(explicitLang)) {
      memoryLanguage = explicitLang;
      return explicitLang;
    }
    const rawPrefs = window.localStorage?.getItem(PREFS_STORAGE_KEY);
    if (rawPrefs) {
      const parsed = JSON.parse(rawPrefs);
      if (isValidAppLanguage(parsed?.language)) {
        memoryLanguage = parsed.language;
        return parsed.language;
      }
    }
  } catch {
    // ignore storage read errors
  }
  if (memoryLanguage) return memoryLanguage;
  return detectBrowserLanguage();
}

/**
 * Persists and broadcasts a new active language across the app.
 */
export function setActiveLanguage(lang: AppLanguage): void {
  if (!isValidAppLanguage(lang)) return;
  memoryLanguage = lang;
  if (lang !== "en") {
    void ensureLocaleLoaded(lang);
  }

  if (typeof window !== "undefined") {
    try {
      window.localStorage?.setItem(LANG_STORAGE_KEY, lang);
      const rawPrefs = window.localStorage?.getItem(PREFS_STORAGE_KEY);
      if (rawPrefs) {
        const parsed = JSON.parse(rawPrefs);
        parsed.language = lang;
        parsed.updatedAt = new Date().toISOString();
        window.localStorage?.setItem(PREFS_STORAGE_KEY, JSON.stringify(parsed));
      }
    } catch {
      // ignore storage errors
    }

    if (typeof document !== "undefined" && document.documentElement) {
      document.documentElement.lang = lang;
    }

    window.dispatchEvent(new CustomEvent("moodbite-language-changed", { detail: lang }));
  }
}

export function getTranslations(lang?: AppLanguage): TranslationDictionary {
  const active = lang && isValidAppLanguage(lang) ? lang : getActiveLanguage();
  return TRANSLATIONS[active] || TRANSLATIONS.en;
}

export function getSpeechLocale(lang?: AppLanguage): string {
  const active = lang && isValidAppLanguage(lang) ? lang : getActiveLanguage();
  return SUPPORTED_LANGUAGES[active]?.speechLocale || "en-US";
}

export interface I18nContextValue {
  lang: AppLanguage;
  setLang: (lang: AppLanguage) => void;
  t: TranslationDictionary;
  speechLocale: string;
  /** Translate ingredient name into active language */
  ti: (name: string) => string;
  /** Translate equipment name into active language */
  te: (equip: string) => string;
  /** Translate category name into active language */
  tc: (cat: string) => string;
  /** Translate vibe preset into active language */
  tv: (vibe: string) => string;
  /** Translate cuisine tag into active language */
  tCuisine: (cuisine: string) => string;
  /** Translate allergen into active language */
  tAllergen: (allergen: string) => string;
  /** Alias for tAllergen */
  ta: (allergen: string) => string;
  /** Translate sensory axis value into active language */
  tsSensory: (val: string) => string;
  /** Translate quantity/portion preset into active language */
  tPreset: (preset: string) => string;
}

export const I18nContext = createContext<I18nContextValue | null>(null);

export function useTranslation(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (ctx) return ctx;

  // Fallback when used outside I18nProvider (e.g. isolated component tests)
  const lang = getActiveLanguage();
  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;
  const allergenFn = (allergen: string) => translateAllergenName(allergen, lang);
  return {
    lang,
    setLang: setActiveLanguage,
    t,
    speechLocale: SUPPORTED_LANGUAGES[lang]?.speechLocale || "en-US",
    ti: (name: string) => translateIngredientName(name, lang),
    te: (equip: string) => translateEquipmentName(equip, lang),
    tc: (cat: string) => translateCategoryName(cat, lang),
    tv: (vibe: string) => translateVibePreset(vibe, lang),
    tCuisine: (cuisine: string) => translateCuisineName(cuisine, lang),
    tAllergen: allergenFn,
    ta: allergenFn,
    tsSensory: (val: string) => translateSensoryValue(val, lang),
    tPreset: (preset: string) => translatePreset(preset, lang),
  };
}

export { useTranslation as useI18n };
