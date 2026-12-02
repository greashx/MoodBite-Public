import { SavedRecipeRecord, PantryItem } from "./types";
import { recordStreakTelemetry } from "./telemetry";
import { registerMemoryCacheReset } from "./memoryCacheRegistry";

export interface RescueStreakState {
  currentStreak: number;
  bestStreak: number;
  shieldsAvailable: number;
  lastCookDate: string | null;
  shieldUsedLastCook: boolean;
}

const RESCUE_STREAK_KEY = "moodbite_rescue_streak";
const RESURRECTION_DISMISSED_KEY = "moodbite_resurrection_dismissed";
const MAX_SHIELDS = 2;
const SHIELD_EARN_INTERVAL = 3;

export const DEFAULT_STREAK_STATE: RescueStreakState = {
  currentStreak: 0,
  bestStreak: 0,
  shieldsAvailable: 1, // Start with 1 courtesy shield
  lastCookDate: null,
  shieldUsedLastCook: false,
};

let memoryStreakState: RescueStreakState = { ...DEFAULT_STREAK_STATE };
let memoryResurrectionDismissed: string | null = null;

/**
 * Retrieves the current Rescue Score Streak & Streak Shield state from localStorage.
 */
export function getRescueStreak(): RescueStreakState {
  if (typeof window === "undefined" || !window.localStorage) {
    return { ...memoryStreakState };
  }
  try {
    const raw = localStorage.getItem(RESCUE_STREAK_KEY);
    if (!raw) return { ...DEFAULT_STREAK_STATE };
    const parsed = JSON.parse(raw);
    return {
      currentStreak: typeof parsed.currentStreak === "number" ? parsed.currentStreak : 0,
      bestStreak: typeof parsed.bestStreak === "number" ? parsed.bestStreak : 0,
      shieldsAvailable: typeof parsed.shieldsAvailable === "number" ? parsed.shieldsAvailable : 1,
      lastCookDate: parsed.lastCookDate || null,
      shieldUsedLastCook: Boolean(parsed.shieldUsedLastCook),
    };
  } catch {
    return { ...DEFAULT_STREAK_STATE };
  }
}

/**
 * Persists the Rescue Streak state to localStorage.
 */
export function saveRescueStreak(state: RescueStreakState): void {
  memoryStreakState = { ...state };
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    localStorage.setItem(RESCUE_STREAK_KEY, JSON.stringify(state));
  } catch (e) {
    console.warn("Failed to persist rescue streak:", e);
  }
}

/**
 * Evaluates the outcome of a cooking session, updating streaks and streak shield protection.
 * - Clean cook (no SOS triggers): Streak increments +1. Every 3 clean cooks awards +1 shield (max 2).
 * - SOS triggered cook: If shield available, shield absorbs penalty and preserves streak.
 *   If no shield, streak resets to 0.
 */
export function recordCookStreakOutcome(outcome: {
  cleanCook: boolean;
  rescueScore?: number | undefined;
  sosTriggers?: string[] | undefined;
}): {
  state: RescueStreakState;
  shielded: boolean;
  streakIncreased: boolean;
} {
  const current = getRescueStreak();
  const hadSos = Array.isArray(outcome.sosTriggers) && outcome.sosTriggers.length > 0;
  const isClean = outcome.cleanCook && !hadSos;

  let shielded = false;
  let streakIncreased = false;

  if (isClean) {
    current.currentStreak += 1;
    streakIncreased = true;
    if (current.currentStreak > current.bestStreak) {
      current.bestStreak = current.currentStreak;
    }
    // Earn a shield every 3 consecutive clean cooks
    if (
      current.currentStreak % SHIELD_EARN_INTERVAL === 0 &&
      current.shieldsAvailable < MAX_SHIELDS
    ) {
      current.shieldsAvailable += 1;
    }
    current.shieldUsedLastCook = false;
  } else {
    // Cook encountered an SOS panic trigger
    if (current.shieldsAvailable > 0) {
      current.shieldsAvailable -= 1;
      current.shieldUsedLastCook = true;
      shielded = true;
      // Streak preserved through shield!
    } else {
      current.currentStreak = 0;
      current.shieldUsedLastCook = false;
    }
  }

  current.lastCookDate = new Date().toISOString();
  saveRescueStreak(current);

  // Record in telemetry
  recordStreakTelemetry(
    current.currentStreak,
    current.bestStreak,
    shielded,
    current.shieldsAvailable,
  );

  return {
    state: current,
    shielded,
    streakIncreased,
  };
}

// ----------------------------------------------------
// Contextual Recipe Resurrection Engine
// ----------------------------------------------------

/**
 * Determines whether the current local time falls into typical dinner preparation hours (4:30 PM - 9:00 PM).
 */
export function isDinnerTimeWindow(date: Date = new Date()): boolean {
  const hours = date.getHours();
  const minutes = date.getMinutes();

  // 16:30 to 20:59 (4:30 PM to 8:59 PM)
  if (hours === 16) return minutes >= 30;
  return hours >= 17 && hours <= 20;
}

/**
 * Checks if the user dismissed recipe resurrection for today.
 */
export function isResurrectionDismissedToday(): boolean {
  if (typeof window === "undefined" || !window.localStorage) {
    return memoryResurrectionDismissed === new Date().toDateString();
  }
  try {
    const raw = localStorage.getItem(RESURRECTION_DISMISSED_KEY);
    if (!raw) return false;
    const today = new Date().toDateString();
    return raw === today;
  } catch {
    return false;
  }
}

/**
 * Dismisses the resurrection banner for the rest of today.
 */
export function dismissResurrectionForToday(): void {
  const today = new Date().toDateString();
  memoryResurrectionDismissed = today;
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    localStorage.setItem(RESURRECTION_DISMISSED_KEY, today);
  } catch (e) {
    console.warn("Failed to set resurrection dismissal:", e);
  }
}

/**
 * Identifies past successful dishes to resurface at dinner time based on:
 * 1. Favorite status or makeAgain: true
 * 2. High rescue score (>= 80) with zero SOS panic triggers
 * 3. Matching currently available pantry items
 * 4. Not already cooked today
 */
export function findResurrectionCandidate(
  history: SavedRecipeRecord[],
  currentPantry: PantryItem[] = [],
): SavedRecipeRecord | null {
  if (!Array.isArray(history) || history.length === 0) return null;
  const today = new Date().toDateString();

  // Filter for dishes not cooked today
  const eligible = history.filter((r) => {
    if (!r || !r.dateCooked) return false;
    const cookDate = new Date(r.dateCooked).toDateString();
    if (cookDate === today) return false;

    // Must be a successful dish
    const isFav = Boolean(r.isFavorite);
    const wouldMakeAgain = r.feedbackRating?.makeAgain === true;
    const highRescueScore =
      (r.execution?.rescueScore ?? 0) >= 80 &&
      (!r.execution?.sosTriggers || r.execution.sosTriggers.length === 0);

    return isFav || wouldMakeAgain || highRescueScore;
  });

  if (eligible.length === 0) return null;

  const pantryNames = currentPantry.map((p) => p.name.toLowerCase().trim()).filter(Boolean);

  // Score candidates
  const scored = eligible.map((dish) => {
    let score = 0;
    if (dish.isFavorite) score += 5;
    if (dish.feedbackRating?.makeAgain) score += 4;
    if (dish.execution?.rescueScore && dish.execution.rescueScore >= 90) score += 3;

    // Check pantry match
    const ingredients = (dish.tierData?.ingredients || []).map((i) => i.name.toLowerCase().trim());
    if (pantryNames.length > 0 && ingredients.length > 0) {
      const matches = ingredients.filter((ing) =>
        pantryNames.some((p) => ing.includes(p) || p.includes(ing)),
      ).length;
      score += (matches / ingredients.length) * 5;
    }

    return { dish, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0]?.dish || null;
}

export interface CookAgainCandidate {
  dish: SavedRecipeRecord;
  score: number;
  cookTimeMinutes: number;
  pantryReadiness: "ready" | "needs_items" | "unknown";
  matchingIngredientCount: number;
  missingIngredientCount: number;
  daysAgo: number;
}

/**
 * Returns a prioritized list of past successful meals for the "Cook Again" shelf.
 * Deduplicates multiple cooks of the same dish title and ranks by favorites, recency,
 * clean cook history, and current pantry ingredient overlap.
 */
export function getCookAgainCandidates(
  history: SavedRecipeRecord[],
  currentPantry: PantryItem[] = [],
  limit = 5,
): CookAgainCandidate[] {
  if (!Array.isArray(history) || history.length === 0) return [];

  const pantryNames = currentPantry.map((p) => p.name.toLowerCase().trim()).filter(Boolean);

  // Group by normalized title to deduplicate, retaining the most recent cook
  const uniqueByTitle = new Map<string, SavedRecipeRecord>();
  for (const record of history) {
    if (!record || !record.dishTitle) continue;
    const key = record.dishTitle.toLowerCase().trim();
    const existing = uniqueByTitle.get(key);
    if (!existing) {
      uniqueByTitle.set(key, record);
    } else {
      const existingDate = new Date(existing.dateCooked).getTime();
      const recordDate = new Date(record.dateCooked).getTime();
      if (recordDate > existingDate) {
        uniqueByTitle.set(key, record);
      }
    }
  }

  const now = Date.now();
  const candidates: CookAgainCandidate[] = [];

  for (const dish of uniqueByTitle.values()) {
    const cookDate = new Date(dish.dateCooked).getTime();
    const diffMs = Math.max(0, now - cookDate);
    const daysAgo = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    let score = 0;
    if (dish.isFavorite) score += 5;
    if (dish.feedbackRating?.makeAgain) score += 4;

    // Recency bonus: recent wins feel fresh and achievable
    if (daysAgo <= 7) score += 3;
    else if (daysAgo <= 14) score += 1;

    // Clean cook bonus
    const isClean =
      (dish.execution?.rescueScore ?? 0) >= 80 &&
      (!dish.execution?.sosTriggers || dish.execution.sosTriggers.length === 0);
    if (isClean) score += 2;

    // Pantry match audit
    const ingredients = (dish.tierData?.ingredients || []).map((i) => i.name.toLowerCase().trim());
    let matches = 0;
    if (pantryNames.length > 0 && ingredients.length > 0) {
      matches = ingredients.filter((ing) =>
        pantryNames.some((p) => ing.includes(p) || p.includes(ing)),
      ).length;
      score += (matches / ingredients.length) * 5;
    }

    const missingCount = Math.max(0, ingredients.length - matches);
    let pantryReadiness: "ready" | "needs_items" | "unknown" = "unknown";
    if (pantryNames.length > 0 && ingredients.length > 0) {
      pantryReadiness = missingCount === 0 ? "ready" : "needs_items";
    }

    const cookTimeMinutes = dish.tierData?.timeMinutes || 20;

    candidates.push({
      dish,
      score,
      cookTimeMinutes,
      pantryReadiness,
      matchingIngredientCount: matches,
      missingIngredientCount: missingCount,
      daysAgo,
    });
  }

  // Sort descending by score, tiebreak with recency
  candidates.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.daysAgo - b.daysAgo;
  });

  return candidates.slice(0, limit);
}

export function resetRetentionMemoryCaches(): void {
  memoryStreakState = { ...DEFAULT_STREAK_STATE };
  memoryResurrectionDismissed = null;
}

registerMemoryCacheReset(resetRetentionMemoryCaches);
