import {
  createHmac,
  createPublicKey,
  createVerify,
  randomBytes,
  timingSafeEqual,
  type JsonWebKey as NodeJsonWebKey,
} from "node:crypto";
import {
  assertBodySize,
  createError,
  getMethod,
  getRequestHeader,
  getRequestIP,
  getRequestURL,
  setResponseHeaders,
  setResponseStatus,
  type H3Event,
} from "h3";
import type { PantryItem } from "../../src/lib/moodbite/types";

export type RateLimitStore = Map<string, { count: number; timestamp: number }>;

export interface CorsGuardOptions {
  allowedMethods?: string[];
  maxBodyBytes?: number;
  allowedHeaders?: string[];
}

export interface RateLimitOptions {
  store?: RateLimitStore;
  windowMs?: number;
  anonymousIpMax?: number;
  authenticatedMax?: number;
  caller?: VerifiedCallerContext;
  keyPrefix?: string;
}

export interface VerifiedCallerContext {
  authenticated: boolean;
  method: "app_check" | "guest_session" | "anonymous";
  identityKey: string;
}

interface GuestSessionPayload {
  v: 1;
  sid: string;
  iat: number;
  exp: number;
  origin?: string;
}

interface JwksCacheEntry {
  keys: Array<NodeJsonWebKey & { kid?: string; alg?: string; use?: string }>;
  fetchedAt: number;
}

const defaultRateLimitMap: RateLimitStore = new Map();
const RATE_LIMIT_WINDOW_MS = 60_000;
const CLIENT_SESSION_MAX_REQUESTS = 15;
const ANONYMOUS_IP_MAX_REQUESTS = 8;
const DEFAULT_MAX_BODY_BYTES = 65_536;
const DEFAULT_SESSION_TTL_MS = 15 * 60_000;
const APP_CHECK_JWKS_URL = "https://firebaseappcheck.googleapis.com/v1/jwks";
const APP_CHECK_JWKS_TTL_MS = 60 * 60_000;

const PRODUCTION_ALLOWED_ORIGINS = new Set<string>([
  "https://moodbite.app",
  "https://www.moodbite.app",
  "https://localhost",
  "capacitor://localhost",
  "ionic://localhost",
]);

const DEV_LOCAL_ORIGIN_REGEX = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;
const DEV_PREVIEW_ORIGIN_REGEX = /^https:\/\/[a-z0-9-]+\.(?:lovable\.app|lovableproject\.com)$/i;

let appCheckJwksCache: JwksCacheEntry | null = null;
let warnedEphemeralSecret = false;

export function cleanEnvKey(k?: unknown): string {
  return k
    ? String(k)
        .trim()
        .replace(/^["']|["']$/g, "")
        .replace(/\r/g, "")
    : "";
}

export function isProductionEnv(): boolean {
  const nodeEnv = cleanEnvKey(process.env["NODE_ENV"]).toLowerCase();
  return nodeEnv === "production" || Boolean(cleanEnvKey(process.env["K_SERVICE"]));
}

export function isApiAuthRequired(): boolean {
  const explicit = cleanEnvKey(process.env["REQUIRE_API_AUTH"]).toLowerCase();
  if (explicit === "true" || explicit === "1") return true;
  if (explicit === "false" || explicit === "0") return false;
  return isProductionEnv();
}

export function isAppCheckRequired(): boolean {
  const explicit = cleanEnvKey(process.env["REQUIRE_APP_CHECK"]).toLowerCase();
  return explicit === "true" || explicit === "1";
}

export function isExplicitSessionSecretRequired(): boolean {
  const explicit = cleanEnvKey(process.env["REQUIRE_EXPLICIT_SESSION_SECRET"]).toLowerCase();
  if (explicit === "true" || explicit === "1") return true;
  if (explicit === "false" || explicit === "0") return false;
  return isProductionEnv();
}

export function isCloudflareProxyTrusted(event: H3Event): boolean {
  const explicit = cleanEnvKey(process.env["TRUST_CLOUDFLARE_HEADERS"]).toLowerCase();
  if (explicit === "true" || explicit === "1") return true;
  if (explicit === "false" || explicit === "0") return false;
  const runtimeEvent = event as H3Event & { context?: { cloudflare?: unknown } };
  return Boolean(runtimeEvent?.context?.cloudflare);
}

export function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "");
}

function getConfiguredAllowedOrigins(): Set<string> {
  const raw =
    cleanEnvKey(process.env["ALLOWED_ORIGINS"]) ||
    cleanEnvKey(process.env["MOODBITE_ALLOWED_ORIGINS"]);
  const allowed = new Set<string>(PRODUCTION_ALLOWED_ORIGINS);
  if (!raw) return allowed;

  for (const part of raw.split(",")) {
    const cleaned = normalizeOrigin(part);
    if (cleaned && cleaned !== "*" && cleaned !== "null") {
      allowed.add(cleaned);
    }
  }
  return allowed;
}

export function isOriginAllowed(rawOrigin: string): boolean {
  const origin = normalizeOrigin(rawOrigin);
  if (!origin || origin === "null" || origin === "*") {
    return false;
  }

  const configured = getConfiguredAllowedOrigins();
  if (configured.has(origin)) {
    return true;
  }

  if (!isProductionEnv()) {
    if (DEV_LOCAL_ORIGIN_REGEX.test(origin) || DEV_PREVIEW_ORIGIN_REGEX.test(origin)) {
      return true;
    }
  }

  return false;
}

export function getEffectiveRequestOrigin(event: H3Event): string | null {
  try {
    const url = getRequestURL(event, { xForwardedHost: false, xForwardedProto: true });
    const origin = normalizeOrigin(url.origin);
    return origin && origin !== "null" ? origin : null;
  } catch {
    return null;
  }
}

export function isSameOriginRequest(event: H3Event, candidateOrigin: string): boolean {
  const normalized = normalizeOrigin(candidateOrigin);
  if (!normalized || normalized === "null" || normalized === "*") {
    return false;
  }
  const secFetchSite = cleanEnvKey(getRequestHeader(event, "sec-fetch-site")).toLowerCase();
  if (secFetchSite === "cross-site") {
    return false;
  }
  const requestOrigin = getEffectiveRequestOrigin(event);
  if (!requestOrigin) {
    return false;
  }
  return normalized.toLowerCase() === requestOrigin.toLowerCase();
}

export function isOriginAllowedForEvent(event: H3Event, rawOrigin: string): boolean {
  return isOriginAllowed(rawOrigin) || isSameOriginRequest(event, rawOrigin);
}

function getSessionSecret(): Buffer {
  const configured =
    cleanEnvKey(process.env["MOODBITE_API_SESSION_SECRET"]) ||
    cleanEnvKey(process.env["SESSION_SECRET"]);
  if (configured) {
    return Buffer.from(configured, "utf8");
  }

  if (isExplicitSessionSecretRequired()) {
    throw createError({
      statusCode: 503,
      statusMessage: "Service Unavailable",
      message: "MOODBITE_API_SESSION_SECRET must be configured in production.",
    });
  }

  const g = globalThis as typeof globalThis & { __moodbiteFallbackSessionSecret?: Buffer };
  if (!g.__moodbiteFallbackSessionSecret) {
    g.__moodbiteFallbackSessionSecret = randomBytes(32);
    if (isProductionEnv() && !warnedEphemeralSecret) {
      warnedEphemeralSecret = true;
      console.warn(
        "[MoodBite Auth] MOODBITE_API_SESSION_SECRET is not set; using ephemeral per-instance session key.",
      );
    }
  }
  return g.__moodbiteFallbackSessionSecret;
}

function toBase64Url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function fromBase64Url(input: string): Buffer {
  return Buffer.from(input, "base64url");
}

function signTokenPayload(encodedPayload: string): string {
  return createHmac("sha256", getSessionSecret())
    .update(`v1.${encodedPayload}`)
    .digest("base64url");
}

export function issueGuestSessionToken(
  origin?: string,
  ttlMs: number = DEFAULT_SESSION_TTL_MS,
): { token: string; sid: string; expiresAt: number } {
  const now = Date.now();
  const expiresAt = now + ttlMs;
  const sid = randomBytes(16).toString("hex");
  const normalizedOrigin = origin ? normalizeOrigin(origin) : undefined;
  const payload: GuestSessionPayload = {
    v: 1,
    sid,
    iat: now,
    exp: expiresAt,
    ...(normalizedOrigin && normalizedOrigin !== "null" ? { origin: normalizedOrigin } : {}),
  };

  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signature = signTokenPayload(encodedPayload);
  return {
    token: `v1.${encodedPayload}.${signature}`,
    sid,
    expiresAt,
  };
}

export function verifyGuestSessionToken(
  token: string,
  requestOrigin?: string,
): { valid: boolean; sid?: string; origin?: string; reason?: string } {
  const trimmed = token.trim();
  const parts = trimmed.split(".");
  if (parts.length !== 3 || parts[0] !== "v1") {
    return { valid: false, reason: "malformed_token" };
  }

  const encodedPayload = parts[1];
  const providedSig = parts[2];
  if (!encodedPayload || !providedSig) {
    return { valid: false, reason: "malformed_token" };
  }

  const expectedSig = signTokenPayload(encodedPayload);
  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return { valid: false, reason: "invalid_signature" };
  }

  try {
    const parsed = JSON.parse(
      fromBase64Url(encodedPayload).toString("utf8"),
    ) as GuestSessionPayload;
    if (
      parsed.v !== 1 ||
      typeof parsed.sid !== "string" ||
      !parsed.sid ||
      typeof parsed.iat !== "number" ||
      typeof parsed.exp !== "number"
    ) {
      return { valid: false, reason: "invalid_payload" };
    }

    const now = Date.now();
    if (now > parsed.exp) {
      return { valid: false, reason: "expired_token" };
    }
    if (parsed.iat > now + 60_000) {
      return { valid: false, reason: "future_issued_token" };
    }

    if (parsed.origin) {
      const normalizedReqOrigin = requestOrigin ? normalizeOrigin(requestOrigin) : "";
      if (!normalizedReqOrigin || normalizedReqOrigin !== parsed.origin) {
        return { valid: false, reason: "origin_mismatch" };
      }
    }

    return {
      valid: true,
      sid: parsed.sid,
      ...(parsed.origin ? { origin: parsed.origin } : {}),
    };
  } catch {
    return { valid: false, reason: "corrupt_payload" };
  }
}

const APP_CHECK_JWKS_REFRESH_COOLDOWN_MS = 60_000;

export function resetAppCheckJwksCacheForTests(): void {
  appCheckJwksCache = null;
}

async function fetchAppCheckJwks(forceRefresh = false): Promise<JwksCacheEntry["keys"]> {
  const now = Date.now();
  if (
    appCheckJwksCache &&
    now - appCheckJwksCache.fetchedAt < APP_CHECK_JWKS_TTL_MS &&
    (!forceRefresh || now - appCheckJwksCache.fetchedAt < APP_CHECK_JWKS_REFRESH_COOLDOWN_MS)
  ) {
    return appCheckJwksCache.keys;
  }

  const res = await fetch(APP_CHECK_JWKS_URL, {
    method: "GET",
    signal: AbortSignal.timeout(3000),
  });
  if (!res.ok) {
    throw new Error(`JWKS fetch failed (${res.status})`);
  }
  const data = (await res.json()) as {
    keys?: Array<NodeJsonWebKey & { kid?: string; alg?: string; use?: string }>;
  };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  if (keys.length === 0) {
    throw new Error("Empty JWKS keyset");
  }
  appCheckJwksCache = { keys, fetchedAt: now };
  return keys;
}

export async function verifyFirebaseAppCheckToken(
  token: string,
): Promise<{ valid: boolean; subject?: string; reason?: string }> {
  const projectNumber =
    cleanEnvKey(process.env["FIREBASE_PROJECT_NUMBER"]) ||
    cleanEnvKey(process.env["FIREBASE_APP_CHECK_PROJECT_NUMBER"]);
  if (!projectNumber) {
    return { valid: false, reason: "app_check_not_configured" };
  }

  const parts = token.trim().split(".");
  if (parts.length !== 3) {
    return { valid: false, reason: "malformed_jwt" };
  }
  const [encodedHeader, encodedPayload, encodedSig] = parts;
  if (!encodedHeader || !encodedPayload || !encodedSig) {
    return { valid: false, reason: "malformed_jwt" };
  }

  try {
    const header = JSON.parse(fromBase64Url(encodedHeader).toString("utf8")) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== "RS256" || !header.kid) {
      return { valid: false, reason: "unsupported_jwt_header" };
    }

    const payload = JSON.parse(fromBase64Url(encodedPayload).toString("utf8")) as {
      iss?: string;
      aud?: string | string[];
      exp?: number;
      sub?: string;
    };
    const nowSec = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== "number" || payload.exp <= nowSec) {
      return { valid: false, reason: "expired_app_check" };
    }

    const expectedIss = `https://firebaseappcheck.googleapis.com/${projectNumber}`;
    const expectedAud = `projects/${projectNumber}`;
    const audList = Array.isArray(payload.aud)
      ? payload.aud
      : typeof payload.aud === "string"
        ? [payload.aud]
        : [];
    if (payload.iss !== expectedIss || !audList.includes(expectedAud)) {
      return { valid: false, reason: "invalid_app_check_claims" };
    }

    let keys = await fetchAppCheckJwks();
    let jwk = keys.find((k) => k.kid === header.kid);
    if (!jwk) {
      keys = await fetchAppCheckJwks(true);
      jwk = keys.find((k) => k.kid === header.kid);
    }
    if (!jwk) {
      return { valid: false, reason: "unknown_app_check_kid" };
    }

    const keyObj = createPublicKey({ key: jwk, format: "jwk" });
    const verifier = createVerify("RSA-SHA256");
    verifier.update(`${encodedHeader}.${encodedPayload}`);
    verifier.end();

    const verified = verifier.verify(keyObj, fromBase64Url(encodedSig));
    if (!verified) {
      return { valid: false, reason: "invalid_app_check_signature" };
    }

    return { valid: true, subject: payload.sub || "app_check_client" };
  } catch {
    return { valid: false, reason: "app_check_verification_error" };
  }
}

export async function enforceApiCallerGuard(event: H3Event): Promise<VerifiedCallerContext> {
  const appCheckToken = getRequestHeader(event, "x-firebase-appcheck");
  if (appCheckToken) {
    const check = await verifyFirebaseAppCheckToken(appCheckToken);
    if (check.valid) {
      return {
        authenticated: true,
        method: "app_check",
        identityKey: `appcheck:${(check.subject || "client").slice(0, 32)}`,
      };
    }
  }

  if (isAppCheckRequired()) {
    throw createError({
      statusCode: 401,
      statusMessage: "Unauthorized",
      message: "Valid Firebase App Check token required.",
    });
  }

  const sessionToken = getRequestHeader(event, "x-moodbite-session");
  const requestOrigin = getRequestHeader(event, "origin");
  if (sessionToken) {
    const verified = verifyGuestSessionToken(sessionToken, requestOrigin);
    if (verified.valid && verified.sid) {
      return {
        authenticated: true,
        method: "guest_session",
        identityKey: `sess:${verified.sid}`,
      };
    }
  }

  if (isApiAuthRequired()) {
    throw createError({
      statusCode: 401,
      statusMessage: "Unauthorized",
      message: "Valid API session or App Check token required.",
    });
  }

  return {
    authenticated: false,
    method: "anonymous",
    identityKey: "anon",
  };
}

/**
 * Handles CORS preflight/response headers, origin CSRF protection, HTTP method enforcement,
 * and body size ceiling checks. Returns `true` if the request was a handled OPTIONS preflight.
 */
export function handleCorsAndRequestGuards(
  event: H3Event,
  options: CorsGuardOptions = {},
): boolean {
  const allowedMethods = options.allowedMethods ?? ["POST", "OPTIONS"];
  const maxBodyBytes = options.maxBodyBytes ?? DEFAULT_MAX_BODY_BYTES;
  const allowedHeaders = options.allowedHeaders ?? [
    "Content-Type",
    "Authorization",
    "x-user-fingerprint",
    "X-MoodBite-Session",
    "X-Firebase-AppCheck",
    "X-MoodBite-AI-Provider",
    "X-MoodBite-AI-Key",
    "X-MoodBite-AI-Model",
    "X-MoodBite-AI-Base-Url",
    "sec-fetch-mode",
    "sec-fetch-site",
  ];

  const rawOrigin = getRequestHeader(event, "origin");
  const method = getMethod(event);
  const secFetchSite = getRequestHeader(event, "sec-fetch-site");

  if (rawOrigin) {
    const normalized = normalizeOrigin(rawOrigin);
    if (!isOriginAllowedForEvent(event, normalized)) {
      setResponseHeaders(event, { Vary: "Origin" });
      throw createError({
        statusCode: 403,
        statusMessage: "Forbidden",
        message: "Cross-origin request rejected.",
      });
    }

    setResponseHeaders(event, {
      "Access-Control-Allow-Origin": normalized,
      Vary: "Origin",
      "Access-Control-Allow-Methods": allowedMethods.join(", "),
      "Access-Control-Allow-Headers": allowedHeaders.join(", "),
      "Access-Control-Expose-Headers": "X-MoodBite-Provider, X-MoodBite-BYOK-Error",
    });
  } else {
    const referer = getRequestHeader(event, "referer");
    let refererOrigin = "";
    if (referer) {
      try {
        refererOrigin = normalizeOrigin(new URL(referer).origin);
      } catch {
        refererOrigin = "";
      }
    }
    if (
      secFetchSite === "cross-site" ||
      (refererOrigin && isProductionEnv() && !isOriginAllowedForEvent(event, refererOrigin))
    ) {
      setResponseHeaders(event, { Vary: "Origin" });
      throw createError({
        statusCode: 403,
        statusMessage: "Forbidden",
        message: "Cross-site request without trusted origin rejected.",
      });
    }
    setResponseHeaders(event, {
      Vary: "Origin",
    });
  }

  if (method === "OPTIONS") {
    setResponseHeaders(event, {
      "Access-Control-Allow-Methods": allowedMethods.join(", "),
      "Access-Control-Allow-Headers": allowedHeaders.join(", "),
      "Access-Control-Expose-Headers": "X-MoodBite-Provider, X-MoodBite-BYOK-Error",
      "Access-Control-Max-Age": "86400",
    });
    setResponseStatus(event, 204);
    return true;
  }

  if (!allowedMethods.includes(method)) {
    throw createError({
      statusCode: 405,
      statusMessage: "Method Not Allowed",
      message: `HTTP method ${method} is not allowed on this endpoint.`,
    });
  }

  const contentLength = getRequestHeader(event, "content-length");
  if (contentLength) {
    const parsedLength = parseInt(contentLength, 10);
    if (Number.isFinite(parsedLength) && parsedLength > maxBodyBytes) {
      throw createError({
        statusCode: 413,
        statusMessage: "Payload Too Large",
        message: `Request payload exceeds ${Math.round(maxBodyBytes / 1024)}KB limit.`,
      });
    }
  }
  assertBodySize(event, maxBodyBytes);

  return false;
}

export function getTrustedClientIp(event: H3Event): string {
  if (isCloudflareProxyTrusted(event)) {
    const cfConnectingIp = cleanEnvKey(getRequestHeader(event, "cf-connecting-ip"));
    if (cfConnectingIp) {
      return cfConnectingIp;
    }
  }
  const rawForwarded = getRequestHeader(event, "x-forwarded-for");
  const forwardedIps = rawForwarded
    ? rawForwarded
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  return (
    (forwardedIps.length > 0 ? forwardedIps[forwardedIps.length - 1] : getRequestIP(event)) ||
    "127.0.0.1"
  );
}

/**
 * Enforces bounded per-caller + aggregate per-IP sliding-window rate limits.
 * Elevated caller quotas are granted ONLY to verified callers (signed session or App Check),
 * never from self-asserted `x-user-fingerprint` headers alone.
 */
export function enforceRateLimit(event: H3Event, options: RateLimitOptions = {}): void {
  const store = options.store ?? defaultRateLimitMap;
  const windowMs = options.windowMs ?? RATE_LIMIT_WINDOW_MS;
  const anonymousIpMax = options.anonymousIpMax ?? ANONYMOUS_IP_MAX_REQUESTS;
  const authenticatedMax = options.authenticatedMax ?? CLIENT_SESSION_MAX_REQUESTS;
  const keyPrefix = options.keyPrefix ? `${options.keyPrefix}:` : "";

  const clientIp = getTrustedClientIp(event);
  const caller = options.caller;

  let clientKey = `${keyPrefix}ip:${clientIp}`;
  let maxAllowedRequests = anonymousIpMax;

  if (caller?.authenticated) {
    clientKey = `${keyPrefix}${caller.identityKey}:${clientIp}`;
    maxAllowedRequests = authenticatedMax;
  }

  const now = Date.now();
  if (store.size > 500) {
    for (const [k, v] of store.entries()) {
      if (now - v.timestamp > windowMs) {
        store.delete(k);
      }
    }
    while (store.size >= 2000) {
      const oldestKey = store.keys().next().value;
      if (!oldestKey) break;
      store.delete(oldestKey);
    }
  }

  const ipAggregateKey = `${keyPrefix}ip_agg:${clientIp}`;
  const ipRecord = store.get(ipAggregateKey);
  if (ipRecord) {
    if (now - ipRecord.timestamp > windowMs) {
      store.set(ipAggregateKey, { count: 1, timestamp: now });
    } else {
      ipRecord.count += 1;
      if (ipRecord.count > authenticatedMax * 2) {
        throw createError({
          statusCode: 429,
          statusMessage: "Too Many Requests",
          message: "Rate limit exceeded. Please try again in a moment.",
        });
      }
    }
  } else {
    store.set(ipAggregateKey, { count: 1, timestamp: now });
  }

  const record = store.get(clientKey);
  if (record) {
    if (now - record.timestamp > windowMs) {
      store.set(clientKey, { count: 1, timestamp: now });
    } else {
      record.count += 1;
      if (record.count > maxAllowedRequests) {
        throw createError({
          statusCode: 429,
          statusMessage: "Too Many Requests",
          message: "Rate limit exceeded. Please try again in a moment.",
        });
      }
    }
  } else {
    store.set(clientKey, { count: 1, timestamp: now });
  }
}

export function sanitizeProviderError(
  err: unknown,
  pantry: PantryItem[],
  vibeText?: string,
  allergens?: string[],
): string {
  const errObj = err as { message?: string } | undefined;
  let msg = String(errObj?.message || err || "Unknown provider error")
    .replace(/Bearer\s+[A-Za-z0-9_\-.]+/gi, "Bearer [REDACTED]")
    .replace(/(?:key|token|auth|api_key|apiKey)=[A-Za-z0-9_\-.]+/gi, "$1=[REDACTED]")
    .replace(/(?:sk-ant-|sk-or-|sk-proj-|sk-|gsk_|key-|AIza)[a-zA-Z0-9_-]{8,}/gi, "[REDACTED]")
    .replace(/https?:\/\/[^\s]+/gi, "[URL_REDACTED]");

  for (const p of pantry) {
    if (p?.name && p.name.length > 2) {
      msg = msg.split(p.name).join("[REDACTED_PANTRY]");
    }
  }
  if (vibeText && vibeText.length > 2) {
    msg = msg.split(vibeText).join("[REDACTED_VIBE]");
  }
  for (const a of allergens || []) {
    if (a && a.length > 2) {
      msg = msg.split(a).join("[REDACTED_ALLERGEN]");
    }
  }
  return msg;
}
