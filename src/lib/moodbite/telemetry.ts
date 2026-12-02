import {
  type CanonicalTier,
  type TransitionReason,
  type SymptomType,
  type RecoveryOutcome,
  type SymptomEvent,
  type StrictnessLevel,
  type PreflightStatus,
} from "./types";
import { registerMemoryCacheReset } from "./memoryCacheRegistry";

export interface CookingSessionTelemetry {
  id: string;
  dishId: string;
  generationId?: string | undefined;
  startedAt: number;
  completedAt?: number | undefined;
  initialTier: CanonicalTier;
  finalTier: CanonicalTier;
  hadTransition: boolean;
  timeSavedSeconds: number;
  status: "STARTED" | "COMPLETED" | "ABANDONED";
}

export interface TierTransitionTelemetry {
  id: string;
  dishId: string;
  fromTier: CanonicalTier;
  toTier: CanonicalTier;
  reason: TransitionReason;
  timeSavedSeconds: number;
  escalatedFromSos: boolean;
  timestamp: number;
}

export interface RecoveryTelemetry {
  dishId: string;
  archetype: string;
  symptom: SymptomType;
  outcome: RecoveryOutcome;
  userRating?: number | undefined;
  escalatedToTransition: boolean;
  timestamp: number;
}

export interface PreflightTelemetry {
  dishId: string;
  strictness: StrictnessLevel;
  initialStatus: PreflightStatus;
  hadMissingRequired: boolean;
  missingRequiredCount: number;
  actionsApplied: ("SUBSTITUTE" | "DROP" | "REGENERATE")[];
  passedFirstPass: boolean;
  blockedByStrictMode: boolean;
  hadSubstitutionOverride: boolean;
  droppedOffDueToMissing: boolean;
  timestamp: number;
}

export interface StreakTelemetry {
  currentStreak: number;
  bestStreak: number;
  shieldUsed: boolean;
  shieldsRemaining: number;
  timestamp: number;
}

export interface TelemetryStore {
  sessions: CookingSessionTelemetry[];
  transitions: TierTransitionTelemetry[];
  recoveries: RecoveryTelemetry[];
  preflights: PreflightTelemetry[];
  streaks: StreakTelemetry[];
}

const TELEMETRY_STORAGE_KEY = "moodbite_p1_telemetry";

function createEmptyTelemetryStore(): TelemetryStore {
  return {
    sessions: [],
    transitions: [],
    recoveries: [],
    preflights: [],
    streaks: [],
  };
}

// In-memory fallback if localStorage is unavailable
let memoryStore: TelemetryStore = createEmptyTelemetryStore();

registerMemoryCacheReset(() => {
  memoryStore = createEmptyTelemetryStore();
});

export function getTelemetryStore(): TelemetryStore {
  if (typeof window === "undefined" || !window.localStorage) {
    return memoryStore;
  }
  try {
    const raw = localStorage.getItem(TELEMETRY_STORAGE_KEY);
    if (!raw) {
      memoryStore = createEmptyTelemetryStore();
      return memoryStore;
    }
    const parsed = JSON.parse(raw);
    return {
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      transitions: Array.isArray(parsed.transitions) ? parsed.transitions : [],
      recoveries: Array.isArray(parsed.recoveries) ? parsed.recoveries : [],
      preflights: Array.isArray(parsed.preflights) ? parsed.preflights : [],
      streaks: Array.isArray(parsed.streaks) ? parsed.streaks : [],
    };
  } catch (e) {
    return memoryStore;
  }
}

function saveTelemetryStore(store: TelemetryStore): void {
  memoryStore = store;
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    // Trim arrays to prevent quota exhaustion (keep last 150 each)
    const trimmed: TelemetryStore = {
      sessions: store.sessions.slice(-150),
      transitions: store.transitions.slice(-150),
      recoveries: store.recoveries.slice(-150),
      preflights: store.preflights.slice(-150),
      streaks: (store.streaks || []).slice(-150),
    };
    localStorage.setItem(TELEMETRY_STORAGE_KEY, JSON.stringify(trimmed));
  } catch (e) {
    console.warn("Failed to persist telemetry store:", e);
  }
}

// ----------------------------------------------------
// Recording API
// ----------------------------------------------------

export function recordCookingStart(
  session: Omit<
    CookingSessionTelemetry,
    "startedAt" | "hadTransition" | "timeSavedSeconds" | "status"
  >,
): CookingSessionTelemetry {
  const store = getTelemetryStore();
  const newSession: CookingSessionTelemetry = {
    ...session,
    startedAt: Date.now(),
    hadTransition: false,
    timeSavedSeconds: 0,
    status: "STARTED",
  };
  store.sessions.push(newSession);
  saveTelemetryStore(store);
  return newSession;
}

export function recordCookingComplete(
  sessionId: string,
  finalTier?: CanonicalTier,
  timeSavedSeconds: number = 0,
): void {
  const store = getTelemetryStore();
  const session = store.sessions.find((s) => s.id === sessionId);
  if (session) {
    session.completedAt = Date.now();
    session.status = "COMPLETED";
    if (finalTier) session.finalTier = finalTier;
    session.timeSavedSeconds = Math.max(session.timeSavedSeconds, timeSavedSeconds);
    saveTelemetryStore(store);
  }
}

export function recordCookingAbandoned(sessionId: string): void {
  const store = getTelemetryStore();
  const session = store.sessions.find((s) => s.id === sessionId);
  if (session) {
    session.completedAt = Date.now();
    session.status = "ABANDONED";
    saveTelemetryStore(store);
  }
}

export function recordTierTransitionEvent(
  transition: Omit<TierTransitionTelemetry, "id" | "timestamp">,
  sessionId?: string,
): TierTransitionTelemetry {
  const store = getTelemetryStore();
  const newTrans: TierTransitionTelemetry = {
    ...transition,
    id: `trans_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    timestamp: Date.now(),
  };
  store.transitions.push(newTrans);

  // Link to active session if provided
  if (sessionId) {
    const session = store.sessions.find((s) => s.id === sessionId);
    if (session) {
      session.hadTransition = true;
      session.finalTier = transition.toTier;
      session.timeSavedSeconds += transition.timeSavedSeconds || 0;
    }
  } else if (store.sessions.length > 0) {
    // Link to most recent active session
    const last = store.sessions[store.sessions.length - 1];
    if (last && last.status === "STARTED") {
      last.hadTransition = true;
      last.finalTier = transition.toTier;
      last.timeSavedSeconds += transition.timeSavedSeconds || 0;
    }
  }

  saveTelemetryStore(store);
  return newTrans;
}

export function recordSymptomEvent(event: SymptomEvent, archetype: string = "toss"): void {
  const store = getTelemetryStore();
  store.recoveries.push({
    dishId: event.dishId,
    archetype,
    symptom: event.symptom,
    outcome: event.outcome,
    userRating: event.userRating,
    escalatedToTransition: Boolean(event.escalatedToTransition),
    timestamp: Date.now(),
  });
  saveTelemetryStore(store);
}

export function recordPreflightCheckEvent(event: PreflightTelemetry): void {
  const store = getTelemetryStore();
  store.preflights.push({
    ...event,
    timestamp: event.timestamp || Date.now(),
  });
  saveTelemetryStore(store);
}

export function recordStreakTelemetry(
  currentStreak: number,
  bestStreak: number,
  shieldUsed: boolean,
  shieldsRemaining: number,
): void {
  const store = getTelemetryStore();
  if (!store.streaks) store.streaks = [];
  store.streaks.push({
    currentStreak,
    bestStreak,
    shieldUsed,
    shieldsRemaining,
    timestamp: Date.now(),
  });
  saveTelemetryStore(store);
}

export function clearTelemetry(): void {
  memoryStore = createEmptyTelemetryStore();
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      localStorage.removeItem(TELEMETRY_STORAGE_KEY);
    } catch {
      // ignore storage errors in restricted contexts
    }
  }
}

// ----------------------------------------------------
// Metrics Calculation (P1.1, P1.2, P1.3 Requirements)
// ----------------------------------------------------

export interface P1TransitionsMetrics {
  totalCookingSessions: number;
  totalTransitions: number;
  triggerRate: number; // transitions triggered / cooking sessions started
  transitionCompletionRate: number; // completed sessions with transition / total transitions
  sosEscalationRatio: number; // ratio of SOS events escalating to transitions vs. total SOS
  totalTimeSavedMinutes: number; // total time saved against initial baseline
}

export interface P1RecoveryMetrics {
  totalSymptomEvents: number;
  outcomeDistribution: {
    SAVED: number;
    PARTIALLY_SAVED: number;
    ABANDONED: number;
    percentages: {
      SAVED: number;
      PARTIALLY_SAVED: number;
      ABANDONED: number;
    };
  };
  helpfulnessRatings: {
    averageRating: number;
    totalRated: number;
    distribution: Record<1 | 2 | 3 | 4 | 5, number>;
  };
  highFrequencyFailurePointsByArchetype: Record<string, Record<string, number>>;
}

export interface P1PreflightMetrics {
  totalPreflights: number;
  firstPassApprovalRate: number; // first-pass approval without overrides or blocks
  strictModeBlockFrequency: number; // strict mode hard block frequency
  substitutionOverrideRate: number; // substitution override rate
  dropOffDueToMissingRate: number; // drop-off due to missing items
}

export interface FullTelemetryMetrics {
  transitions: P1TransitionsMetrics;
  recovery: P1RecoveryMetrics;
  preflight: P1PreflightMetrics;
}

export function getTransitionsMetrics(): P1TransitionsMetrics {
  const store = getTelemetryStore();
  const sessions = store.sessions;
  const transitions = store.transitions;
  const recoveries = store.recoveries;

  const totalCookingSessions = sessions.length;
  const totalTransitions = transitions.length;

  const triggerRate =
    totalCookingSessions > 0 ? Number((totalTransitions / totalCookingSessions).toFixed(3)) : 0;

  const completedSessionsWithTransition = sessions.filter(
    (s) => s.status === "COMPLETED" && s.hadTransition,
  ).length;

  const transitionCompletionRate =
    totalTransitions > 0
      ? Number((completedSessionsWithTransition / totalTransitions).toFixed(3))
      : 0;

  const totalSosEvents = recoveries.length;
  const sosEscalatedCount = recoveries.filter((r) => r.escalatedToTransition).length;

  const sosEscalationRatio =
    totalSosEvents > 0 ? Number((sosEscalatedCount / totalSosEvents).toFixed(3)) : 0;

  const totalTimeSavedSeconds = transitions.reduce((acc, t) => acc + (t.timeSavedSeconds || 0), 0);
  const totalTimeSavedMinutes = Number((totalTimeSavedSeconds / 60).toFixed(1));

  return {
    totalCookingSessions,
    totalTransitions,
    triggerRate,
    transitionCompletionRate,
    sosEscalationRatio,
    totalTimeSavedMinutes,
  };
}

export function getRecoveryMetrics(): P1RecoveryMetrics {
  const store = getTelemetryStore();
  const recoveries = store.recoveries;
  const total = recoveries.length;

  let saved = 0;
  let partiallySaved = 0;
  let abandoned = 0;

  let ratingSum = 0;
  let ratedCount = 0;
  const distribution: Record<1 | 2 | 3 | 4 | 5, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  const archetypeMap: Record<string, Record<string, number>> = {};

  for (const r of recoveries) {
    if (r.outcome === "SAVED") saved++;
    else if (r.outcome === "PARTIALLY_SAVED") partiallySaved++;
    else if (r.outcome === "ABANDONED") abandoned++;

    if (typeof r.userRating === "number" && r.userRating >= 1 && r.userRating <= 5) {
      ratingSum += r.userRating;
      ratedCount++;
      const star = Math.round(r.userRating) as 1 | 2 | 3 | 4 | 5;
      if (distribution[star] !== undefined) distribution[star]++;
    }

    const arch = r.archetype || "unknown";
    if (!archetypeMap[arch]) archetypeMap[arch] = {};
    archetypeMap[arch][r.symptom] = (archetypeMap[arch][r.symptom] || 0) + 1;
  }

  const percentages = {
    SAVED: total > 0 ? Number(((saved / total) * 100).toFixed(1)) : 0,
    PARTIALLY_SAVED: total > 0 ? Number(((partiallySaved / total) * 100).toFixed(1)) : 0,
    ABANDONED: total > 0 ? Number(((abandoned / total) * 100).toFixed(1)) : 0,
  };

  const averageRating = ratedCount > 0 ? Number((ratingSum / ratedCount).toFixed(2)) : 0;

  return {
    totalSymptomEvents: total,
    outcomeDistribution: {
      SAVED: saved,
      PARTIALLY_SAVED: partiallySaved,
      ABANDONED: abandoned,
      percentages,
    },
    helpfulnessRatings: {
      averageRating,
      totalRated: ratedCount,
      distribution,
    },
    highFrequencyFailurePointsByArchetype: archetypeMap,
  };
}

export function getPreflightMetrics(): P1PreflightMetrics {
  const store = getTelemetryStore();
  const preflights = store.preflights;
  const total = preflights.length;

  if (total === 0) {
    return {
      totalPreflights: 0,
      firstPassApprovalRate: 0,
      strictModeBlockFrequency: 0,
      substitutionOverrideRate: 0,
      dropOffDueToMissingRate: 0,
    };
  }

  const firstPassApprovals = preflights.filter((p) => p.passedFirstPass).length;
  const strictBlocks = preflights.filter((p) => p.blockedByStrictMode).length;
  const substitutionOverrides = preflights.filter((p) => p.hadSubstitutionOverride).length;
  const droppedOff = preflights.filter((p) => p.droppedOffDueToMissing).length;

  return {
    totalPreflights: total,
    firstPassApprovalRate: Number((firstPassApprovals / total).toFixed(3)),
    strictModeBlockFrequency: Number((strictBlocks / total).toFixed(3)),
    substitutionOverrideRate: Number((substitutionOverrides / total).toFixed(3)),
    dropOffDueToMissingRate: Number((droppedOff / total).toFixed(3)),
  };
}

export function getTelemetryMetrics(): FullTelemetryMetrics {
  return {
    transitions: getTransitionsMetrics(),
    recovery: getRecoveryMetrics(),
    preflight: getPreflightMetrics(),
  };
}
