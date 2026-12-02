import { ThemePreference } from "./moodbite/types";
import { getPreferences } from "@/services/storageService";

export const THEME_COLOR_LIGHT = "#fbfaf8";
export const THEME_COLOR_DARK = "#1c1917";

/**
 * Returns the current operating system theme preference.
 */
export function getSystemTheme(): "light" | "dark" {
  if (typeof window === "undefined" || !window.matchMedia) {
    return "light";
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/**
 * Resolves effective theme ("light" | "dark") from user preference.
 */
export function getResolvedTheme(pref: ThemePreference): "light" | "dark" {
  if (pref === "system") {
    return getSystemTheme();
  }
  return pref;
}

/**
 * Synchronizes the mobile / browser <meta name="theme-color"> header
 * and notifies the native Android WebView bridge for status/nav bar icon contrast.
 */
export function syncThemeColorMeta(isDark: boolean): void {
  if (typeof document === "undefined") return;
  const color = isDark ? THEME_COLOR_DARK : THEME_COLOR_LIGHT;
  let meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement("meta");
    meta.setAttribute("name", "theme-color");
    document.head.appendChild(meta);
  }
  meta.setAttribute("content", color);

  try {
    const win = window as unknown as {
      MoodBiteNativeTheme?: { setDarkTheme?: (dark: boolean) => void };
    };
    win.MoodBiteNativeTheme?.setDarkTheme?.(isDark);
  } catch {
    // Ignore when running outside native Android WebView
  }
}

let transitionTimeout: ReturnType<typeof setTimeout> | null = null;

/**
 * Applies the given theme preference to the document element.
 * Optionally activates a brief CSS transition class to avoid harsh snaps.
 */
export function applyTheme(pref: ThemePreference, enableTransition = false): void {
  if (typeof document === "undefined") return;

  const root = document.documentElement;
  const isDark = getResolvedTheme(pref) === "dark";

  if (enableTransition) {
    root.classList.add("theme-transition");
    if (transitionTimeout) clearTimeout(transitionTimeout);
    transitionTimeout = setTimeout(() => {
      root.classList.remove("theme-transition");
      transitionTimeout = null;
    }, 250);
  }

  if (isDark) {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }

  syncThemeColorMeta(isDark);
}

/**
 * Initializes listeners for OS theme changes and cross-tab/runtime preferences updates.
 * Returns an unsubscribe cleanup callback.
 */
export function initThemeListener(): () => void {
  if (typeof window === "undefined") return () => {};

  // 1. Initial application based on saved preferences
  try {
    const prefs = getPreferences();
    applyTheme(prefs.themePreference || "system", false);
  } catch {
    applyTheme("system", false);
  }

  // 2. Media query listener for OS changes when preference is "system"
  const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
  const handleSystemChange = () => {
    try {
      const prefs = getPreferences();
      if ((prefs.themePreference || "system") === "system") {
        applyTheme("system", true);
      }
    } catch {
      applyTheme("system", true);
    }
  };

  if (mediaQuery?.addEventListener) {
    mediaQuery.addEventListener("change", handleSystemChange);
  } else if (mediaQuery?.addListener) {
    mediaQuery.addListener(handleSystemChange);
  }

  // 3. Custom event listener for when preferences change in app
  const handlePrefsUpdated = (e: Event) => {
    const customEvent = e as CustomEvent;
    const pref: ThemePreference = customEvent.detail?.themePreference || "system";
    applyTheme(pref, true);
  };
  window.addEventListener("moodbite-prefs-updated", handlePrefsUpdated);

  return () => {
    if (mediaQuery?.removeEventListener) {
      mediaQuery.removeEventListener("change", handleSystemChange);
    } else if (mediaQuery?.removeListener) {
      mediaQuery.removeListener(handleSystemChange);
    }
    window.removeEventListener("moodbite-prefs-updated", handlePrefsUpdated);
    if (transitionTimeout) {
      clearTimeout(transitionTimeout);
      transitionTimeout = null;
    }
  };
}
