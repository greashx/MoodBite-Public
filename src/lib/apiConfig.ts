import { Capacitor } from "@capacitor/core";
import { getByokRequestHeaders } from "@/lib/moodbite/byokConfig";

/**
 * Resolves API endpoints dynamically based on platform (Native Android Capacitor vs Web)
 * and environment (Cloud Run, Localhost, etc.)
 */
export function getApiBaseUrl(): string {
  const processBase =
    typeof process !== "undefined" && process.env ? process.env["VITE_API_BASE_URL"] : undefined;
  const metaBase =
    typeof import.meta !== "undefined" ? import.meta.env?.VITE_API_BASE_URL : undefined;
  const envBase =
    typeof process !== "undefined" && process.env ? (processBase ?? "") : (metaBase ?? "");
  return String(envBase).trim().replace(/\/+$/, "");
}

function isCapacitorWindowNative(): boolean {
  if (typeof window === "undefined") return false;
  const win = window as Window & { Capacitor?: { isNativePlatform?: () => boolean } };
  return Boolean(win.Capacitor?.isNativePlatform?.());
}

const DEFAULT_PUBLIC_APP_BASE_URL = "https://moodbite.app";

export function resolveApiUrl(endpointPath: string): string {
  const path = endpointPath.startsWith("/") ? endpointPath : `/${endpointPath}`;
  const baseUrl = getApiBaseUrl();

  if (typeof window !== "undefined") {
    const hasLocation = Boolean(window.location);
    const isCapacitorNative = Boolean(
      Capacitor.isNativePlatform() ||
      isCapacitorWindowNative() ||
      (hasLocation &&
        (window.location.protocol === "capacitor:" || window.location.protocol === "ionic:")),
    );
    const hostname = (hasLocation && window.location.hostname) || "";
    const isLocalhost =
      hostname === "localhost" || hostname === "127.0.0.1" || hostname === "0.0.0.0";

    // In local web dev browser, use the local proxy
    if (isLocalhost && !isCapacitorNative) {
      return path;
    }

    // When hosted directly on Cloud Run in a web browser, use same-origin relative path
    if (!isCapacitorNative && hostname.includes("run.app")) {
      return path;
    }

    // In native mobile or external web hosting, use the absolute base URL
    if (baseUrl) {
      return `${baseUrl}${path}`;
    }
    if (isCapacitorNative) {
      return `${DEFAULT_PUBLIC_APP_BASE_URL}${path}`;
    }
    return path;
  }

  return baseUrl ? `${baseUrl}${path}` : path;
}

/**
 * Resolves a public hosted base URL for shareable links (e.g., Partner Vibe Vote),
 * ensuring Capacitor native builds (`https://localhost`) and local dev servers never
 * produce un-routable `localhost` links.
 */
export function getPublicAppBaseUrl(): string {
  const configuredBase = getApiBaseUrl();

  if (typeof window !== "undefined" && window.location) {
    const isCapacitorNative = Boolean(
      Capacitor.isNativePlatform() ||
      isCapacitorWindowNative() ||
      window.location.protocol === "capacitor:" ||
      window.location.protocol === "ionic:",
    );
    const origin = window.location.origin || "";
    let hostname = window.location.hostname || "";
    if (!hostname && origin) {
      try {
        hostname = new URL(origin).hostname;
      } catch {
        // Ignore parse error
      }
    }
    const isLocalhost =
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "0.0.0.0" ||
      origin.includes("//localhost") ||
      origin.includes("//127.0.0.1");

    if (!isCapacitorNative && !isLocalhost && origin.startsWith("http")) {
      return origin.replace(/\/+$/, "");
    }
  }

  if (configuredBase && configuredBase.startsWith("http")) {
    return configuredBase;
  }

  return DEFAULT_PUBLIC_APP_BASE_URL;
}

interface ApiSessionCache {
  token: string;
  expiresAt: number;
}

const SESSION_REFRESH_BUFFER_MS = 60_000;
const SESSION_UNAVAILABLE_COOLDOWN_MS = 5 * 60_000;
const SESSION_TRANSIENT_BACKOFF_MS = 5_000;
let cachedApiSession: ApiSessionCache | null = null;
let inflightSessionPromise: Promise<ApiSessionCache | null> | null = null;
const sessionEndpointCooldowns = new Map<string, number>();
let onlineListenerRegistered = false;
let optionalAppCheckTokenProvider: (() => Promise<string | null>) | null = null;

function ensureOnlineSessionResetListener(): void {
  if (onlineListenerRegistered || typeof window === "undefined" || !window.addEventListener) {
    return;
  }
  onlineListenerRegistered = true;
  window.addEventListener("online", () => {
    sessionEndpointCooldowns.clear();
  });
}

export function registerAppCheckTokenProvider(
  provider: (() => Promise<string | null>) | null,
): void {
  optionalAppCheckTokenProvider = provider;
}

export function resetApiSessionCacheForTests(): void {
  cachedApiSession = null;
  inflightSessionPromise = null;
  sessionEndpointCooldowns.clear();
}

export function invalidateApiSessionCache(): void {
  cachedApiSession = null;
  sessionEndpointCooldowns.clear();
}

function canAttemptClientSessionFetch(): boolean {
  if (typeof fetch !== "function") return false;
  ensureOnlineSessionResetListener();
  const sessionEndpoint = resolveApiUrl("/api/session");
  const cooldownUntil = sessionEndpointCooldowns.get(sessionEndpoint) ?? 0;
  if (Date.now() < cooldownUntil) return false;
  if (sessionEndpoint.startsWith("http://") || sessionEndpoint.startsWith("https://")) {
    return true;
  }
  return typeof window !== "undefined" && Boolean(window.location?.origin?.startsWith("http"));
}

async function fetchFreshApiSession(): Promise<ApiSessionCache | null> {
  if (!canAttemptClientSessionFetch()) {
    return null;
  }

  const sessionEndpoint = resolveApiUrl("/api/session");
  try {
    const res = await fetch(sessionEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(3500),
    });
    if (!res.ok) {
      const backoffMs =
        res.status === 404 || res.status === 405
          ? SESSION_UNAVAILABLE_COOLDOWN_MS
          : SESSION_TRANSIENT_BACKOFF_MS;
      sessionEndpointCooldowns.set(sessionEndpoint, Date.now() + backoffMs);
      return null;
    }
    sessionEndpointCooldowns.delete(sessionEndpoint);
    const data = (await res.json()) as { token?: unknown; expiresAt?: unknown };
    if (typeof data?.token === "string" && typeof data?.expiresAt === "number") {
      cachedApiSession = { token: data.token, expiresAt: data.expiresAt };
      return cachedApiSession;
    }
  } catch {
    // Graceful degradation offline, in unit tests, or against an older server without /api/session;
    // use brief backoff rather than 5-minute lockout on transient connectivity drops.
    sessionEndpointCooldowns.set(sessionEndpoint, Date.now() + SESSION_TRANSIENT_BACKOFF_MS);
  }
  return null;
}

async function getOrRefreshApiSession(): Promise<string | null> {
  const now = Date.now();
  if (cachedApiSession && now + SESSION_REFRESH_BUFFER_MS < cachedApiSession.expiresAt) {
    return cachedApiSession.token;
  }

  if (!inflightSessionPromise) {
    inflightSessionPromise = fetchFreshApiSession().finally(() => {
      inflightSessionPromise = null;
    });
  }

  const resolved = await inflightSessionPromise;
  return resolved?.token ?? null;
}

/**
 * Builds standard JSON request headers plus zero-login caller verification headers
 * (`X-MoodBite-Session` and optional `X-Firebase-AppCheck`) for protected endpoints.
 */
export async function getProtectedApiHeaders(
  extraHeaders: Record<string, string> = {},
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...extraHeaders,
  };

  if (optionalAppCheckTokenProvider) {
    try {
      const appCheckToken = await optionalAppCheckTokenProvider();
      if (appCheckToken) {
        headers["X-Firebase-AppCheck"] = appCheckToken;
      }
    } catch {
      // Ignore App Check lookup errors and fall back to guest session token
    }
  }

  const sessionToken = await getOrRefreshApiSession();
  if (sessionToken) {
    headers["X-MoodBite-Session"] = sessionToken;
  }

  return headers;
}

function notifyIfByokErrorHeader(res: Response): void {
  if (typeof window === "undefined" || typeof window.dispatchEvent !== "function") return;
  try {
    const byokError = res.headers?.get?.("X-MoodBite-BYOK-Error");
    if (byokError && byokError.trim()) {
      window.dispatchEvent(
        new CustomEvent("moodbite-byok-error", {
          detail: { message: byokError.trim() },
        }),
      );
    }
  } catch {
    // Ignore header inspection errors in mocked environments
  }
}

/**
 * Executes a protected API fetch with zero-login verification headers and automatically
 * refreshes the cached guest session token once if the server responds with HTTP 401.
 */
export async function fetchProtectedApi(
  url: string,
  init: RequestInit = {},
  extraHeaders: Record<string, string> = {},
): Promise<Response> {
  const byokHeaders = url.includes("/api/generate") ? getByokRequestHeaders() : {};
  const mergedExtraHeaders = { ...byokHeaders, ...extraHeaders };
  const headers = await getProtectedApiHeaders(mergedExtraHeaders);
  let res = await fetch(url, { ...init, headers });

  if (res.status === 401 && !init.signal?.aborted) {
    invalidateApiSessionCache();
    const refreshedHeaders = await getProtectedApiHeaders(mergedExtraHeaders);
    res = await fetch(url, { ...init, headers: refreshedHeaders });
  }

  notifyIfByokErrorHeader(res);
  return res;
}

/**
 * Safely reads an HTTP error payload by consuming the response stream once via `.text()`
 * before attempting JSON parsing, avoiding `TypeError: Body has already been used`.
 */
export async function readResponseErrorMessage(response: Response): Promise<string> {
  try {
    const rawText = await response.text();
    if (rawText) {
      try {
        const parsed = JSON.parse(rawText) as {
          error?: unknown;
          message?: unknown;
          data?: { error?: unknown; message?: unknown };
        };
        const msg =
          parsed?.data?.error || parsed?.data?.message || parsed?.error || parsed?.message;
        if (typeof msg === "string" && msg.trim()) {
          return msg.trim();
        }
      } catch {
        const cleaned = rawText
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim();
        if (cleaned) {
          return cleaned.slice(0, 240);
        }
      }
    }
  } catch {
    // Ignore stream read failures
  }
  return `Server returned HTTP ${response.status}`;
}
