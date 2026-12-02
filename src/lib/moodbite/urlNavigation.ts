export type AppScreen = "input" | "tiers" | "cooking" | "done";
export type AppViewQuery = "pantry" | "vibe" | "tiers" | "cooking" | "done";

export interface ViewResolutionCapabilities {
  hasEdiblePantry: boolean;
  hasDish: boolean;
  canEnterCooking: boolean;
  hasDoneMetrics?: boolean;
}

export interface ResolvedViewState {
  screen: AppScreen;
  wizardStep: 1 | 2;
  view: AppViewQuery;
  needsUrlReplace: boolean;
}

const VALID_VIEWS = new Set<string>(["pantry", "vibe", "tiers", "cooking", "done"]);

/** Maps React screen + wizardStep into the URL `?view=` query value. */
export function stateToViewQuery(screen: AppScreen, wizardStep: 1 | 2): AppViewQuery {
  if (screen === "input") return wizardStep === 2 ? "vibe" : "pantry";
  return screen;
}

/** Extracts a validated `view` query parameter from a search string, or null if absent/invalid. */
export function parseViewQueryParam(search: string): AppViewQuery | null {
  try {
    const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
    const raw = params.get("view");
    return raw && VALID_VIEWS.has(raw) ? (raw as AppViewQuery) : null;
  } catch {
    return null;
  }
}

/**
 * Resolves a requested URL `?view=` into a safe `(screen, wizardStep)` pair,
 * downgrading gracefully when prerequisites (dish, cook session, pantry) are missing.
 */
export function resolveViewNavigationTarget(
  requestedView: AppViewQuery | null,
  caps: ViewResolutionCapabilities,
): ResolvedViewState {
  if (!requestedView || requestedView === "pantry") {
    return { screen: "input", wizardStep: 1, view: "pantry", needsUrlReplace: false };
  }
  if (requestedView === "vibe") {
    if (caps.hasEdiblePantry) {
      return { screen: "input", wizardStep: 2, view: "vibe", needsUrlReplace: false };
    }
    return { screen: "input", wizardStep: 1, view: "pantry", needsUrlReplace: true };
  }
  if (requestedView === "cooking") {
    if (caps.canEnterCooking) {
      return { screen: "cooking", wizardStep: 2, view: "cooking", needsUrlReplace: false };
    }
    if (caps.hasDish) {
      return { screen: "tiers", wizardStep: 2, view: "tiers", needsUrlReplace: true };
    }
    return caps.hasEdiblePantry
      ? { screen: "input", wizardStep: 2, view: "vibe", needsUrlReplace: true }
      : { screen: "input", wizardStep: 1, view: "pantry", needsUrlReplace: true };
  }
  if (requestedView === "tiers") {
    if (caps.hasDish) {
      return { screen: "tiers", wizardStep: 2, view: "tiers", needsUrlReplace: false };
    }
    return caps.hasEdiblePantry
      ? { screen: "input", wizardStep: 2, view: "vibe", needsUrlReplace: true }
      : { screen: "input", wizardStep: 1, view: "pantry", needsUrlReplace: true };
  }
  if (requestedView === "done") {
    if (caps.hasDoneMetrics) {
      return { screen: "done", wizardStep: 2, view: "done", needsUrlReplace: false };
    }
    return { screen: "input", wizardStep: 1, view: "pantry", needsUrlReplace: true };
  }
  return { screen: "input", wizardStep: 1, view: "pantry", needsUrlReplace: true };
}

/**
 * Builds a relative URL path + search + hash for `view` while preserving existing
 * query parameters such as `?vote=` or `?b=`.
 */
export function buildUrlForView(href: string, view: AppViewQuery): string {
  const url = new URL(href, "https://moodbite.local");
  if (view === "pantry") {
    url.searchParams.delete("view");
  } else {
    url.searchParams.set("view", view);
  }
  return `${url.pathname}${url.search}${url.hash}`;
}
