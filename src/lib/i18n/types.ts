export type AppLanguage = "en" | "ru" | "de";

export interface LanguageMetadata {
  code: AppLanguage;
  label: string;
  nativeLabel: string;
  flag: string;
  speechLocale: string;
}

export const SUPPORTED_LANGUAGES: Record<AppLanguage, LanguageMetadata> = {
  en: {
    code: "en",
    label: "English",
    nativeLabel: "English",
    flag: "🇺🇸",
    speechLocale: "en-US",
  },
  ru: {
    code: "ru",
    label: "Russian",
    nativeLabel: "Русский",
    flag: "🇷🇺",
    speechLocale: "ru-RU",
  },
  de: {
    code: "de",
    label: "German",
    nativeLabel: "Deutsch",
    flag: "🇩🇪",
    speechLocale: "de-DE",
  },
};

export const LANGUAGE_LIST: LanguageMetadata[] = [
  SUPPORTED_LANGUAGES.en,
  SUPPORTED_LANGUAGES.ru,
  SUPPORTED_LANGUAGES.de,
];
