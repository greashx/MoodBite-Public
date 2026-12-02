import React, { useState, useEffect, useCallback, useMemo } from "react";
import { SUPPORTED_LANGUAGES, type AppLanguage } from "./types";
import type { TranslationDictionary } from "./dictionary";
import {
  I18nContext,
  type I18nContextValue,
  MOODBITE_LOCALE_LOADED_EVENT,
  TRANSLATIONS,
  ensureLocaleLoaded,
  getActiveLanguage,
  isValidAppLanguage,
  setActiveLanguage,
  translateAllergenName,
  translateCategoryName,
  translateCuisineName,
  translateEquipmentName,
  translateIngredientName,
  translatePreset,
  translateSensoryValue,
  translateVibePreset,
} from "./core";

export function I18nProvider({ children }: { children: React.ReactNode }) {
  // Always start with "en" so SSR/prerendered dist/index.html matches the initial hydration pass;
  // useEffect below immediately restores saved/detected locale on mount.
  const [lang, setLangState] = useState<AppLanguage>("en");
  const [loadedLocales, setLoadedLocales] = useState<
    Partial<Record<AppLanguage, TranslationDictionary>>
  >(() => ({ ...TRANSLATIONS }));

  useEffect(() => {
    const resolved = getActiveLanguage();
    setLangState(resolved);
    if (resolved !== "en" && !TRANSLATIONS[resolved]) {
      void ensureLocaleLoaded(resolved);
    }
    if (typeof document !== "undefined" && document.documentElement) {
      document.documentElement.lang = resolved;
    }

    const handleLangEvent = (e: Event) => {
      const custom = e as CustomEvent<AppLanguage>;
      if (custom.detail && isValidAppLanguage(custom.detail)) {
        setLangState(custom.detail);
      } else {
        setLangState(getActiveLanguage());
      }
    };

    const handlePrefsUpdate = () => {
      setLangState(getActiveLanguage());
    };

    const handleLocaleLoaded = () => {
      setLoadedLocales({ ...TRANSLATIONS });
    };

    window.addEventListener("moodbite-language-changed", handleLangEvent);
    window.addEventListener("moodbite-prefs-updated", handlePrefsUpdate);
    window.addEventListener("storage", handlePrefsUpdate);
    window.addEventListener(MOODBITE_LOCALE_LOADED_EVENT, handleLocaleLoaded);
    return () => {
      window.removeEventListener("moodbite-language-changed", handleLangEvent);
      window.removeEventListener("moodbite-prefs-updated", handlePrefsUpdate);
      window.removeEventListener("storage", handlePrefsUpdate);
      window.removeEventListener(MOODBITE_LOCALE_LOADED_EVENT, handleLocaleLoaded);
    };
  }, []);

  useEffect(() => {
    if (lang !== "en" && !TRANSLATIONS[lang]) {
      void ensureLocaleLoaded(lang).then((dict) => {
        setLoadedLocales((prev) => (prev[lang] === dict ? prev : { ...prev, [lang]: dict }));
      });
    }
  }, [lang]);

  const setLang = useCallback((nextLang: AppLanguage) => {
    setActiveLanguage(nextLang);
    setLangState(nextLang);
  }, []);

  const value = useMemo<I18nContextValue>(() => {
    const t = loadedLocales[lang] || TRANSLATIONS[lang] || TRANSLATIONS.en;
    const allergenFn = (allergen: string) => translateAllergenName(allergen, lang);
    return {
      lang,
      setLang,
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
  }, [lang, setLang, loadedLocales]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
