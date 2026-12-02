import { createSign } from "node:crypto";
import { readFileSync } from "node:fs";
import { defineEventHandler, readBody, setResponseHeaders, setResponseStatus } from "h3";
import {
  enforceApiCallerGuard,
  enforceRateLimit,
  handleCorsAndRequestGuards,
  type RateLimitStore,
} from "../utils/requestGuards";

interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
  token_uri?: string;
}

interface TtsSynthesizeRequest {
  input: { ssml: string } | { text: string };
  voice: {
    languageCode: string;
    name: string;
    ssmlGender: string;
  };
  audioConfig: {
    audioEncoding: "MP3";
    speakingRate: number;
    pitch?: number;
  };
}

export interface TtsAuthDescriptor {
  mode: "service_account" | "adc";
  credentials?: ServiceAccountCredentials;
}

let cachedAuthDescriptor: TtsAuthDescriptor | null = null;
let cachedCreds: string | null = null;
let cachedServiceAccountToken: { token: string; expiresAt: number; cacheKey: string } | null = null;
let cachedMetadataToken: { token: string; expiresAt: number } | null = null;
let cachedMetadataUnavailableUntil = 0;

export function resetTtsClient(): void {
  cachedAuthDescriptor = null;
  cachedCreds = null;
  cachedServiceAccountToken = null;
  cachedMetadataToken = null;
  cachedMetadataUnavailableUntil = 0;
}

/**
 * Strips SSML tags that are unsupported by Journey/Studio/Chirp voices (such as <emphasis>)
 * to prevent INVALID_ARGUMENT failures from Google Cloud TTS.
 */
export function sanitizeSsmlForVoice(ssml: string, voiceName: string): string {
  if (!ssml) return "";
  const isJourneyOrStudio =
    voiceName.includes("Journey") || voiceName.includes("Studio") || voiceName.includes("Chirp");
  if (isJourneyOrStudio) {
    return ssml.replace(/<emphasis[^>]*>([\s\S]*?)<\/emphasis>/gi, "$1");
  }
  return ssml;
}

/**
 * Resolves and caches Google Cloud TTS authentication credentials using either:
 * 1. An inline JSON string in GOOGLE_APPLICATION_CREDENTIALS or GOOGLE_CREDENTIALS_JSON
 * 2. A file path pointed to by GOOGLE_APPLICATION_CREDENTIALS
 * 3. Application Default Credentials (ADC) via metadata server on Google Cloud Run
 */
export async function getTtsClient(): Promise<TtsAuthDescriptor | null> {
  const creds =
    process.env["GOOGLE_APPLICATION_CREDENTIALS"] || process.env["GOOGLE_CREDENTIALS_JSON"];

  const trimmed = creds?.trim();
  const isCloudRunOrGcp = Boolean(
    process.env["K_SERVICE"] ||
    process.env["FUNCTION_NAME"] ||
    process.env["GAE_SERVICE"] ||
    process.env["GOOGLE_CLOUD_PROJECT"] ||
    process.env["GCLOUD_PROJECT"] ||
    process.env["GCP_PROJECT"] ||
    process.env["GOOGLE_USE_ADC"] === "true",
  );

  if (!trimmed && !isCloudRunOrGcp) {
    cachedAuthDescriptor = null;
    cachedCreds = null;
    return null;
  }

  const cacheKey = trimmed || "default-adc";
  if (cachedAuthDescriptor && cachedCreds === cacheKey) {
    return cachedAuthDescriptor;
  }

  try {
    if (trimmed) {
      const rawJson = trimmed.startsWith("{") ? trimmed : readFileSync(trimmed, "utf8");
      const parsed = JSON.parse(rawJson) as Partial<ServiceAccountCredentials>;
      if (
        typeof parsed?.client_email !== "string" ||
        !parsed.client_email ||
        typeof parsed?.private_key !== "string" ||
        !parsed.private_key
      ) {
        throw new Error("Invalid Google service account credentials JSON");
      }
      cachedAuthDescriptor = {
        mode: "service_account",
        credentials: {
          client_email: parsed.client_email,
          private_key: parsed.private_key,
          ...(typeof parsed.token_uri === "string" && parsed.token_uri
            ? { token_uri: parsed.token_uri }
            : {}),
        },
      };
      cachedCreds = trimmed;
      cachedServiceAccountToken = null;
      return cachedAuthDescriptor;
    }

    // Fall back to Application Default Credentials (ADC) on Cloud Run / GCP
    cachedAuthDescriptor = { mode: "adc" };
    cachedCreds = "default-adc";
    return cachedAuthDescriptor;
  } catch (err) {
    console.error("[TTS Server] Error initializing TTS credentials:", err);
    cachedAuthDescriptor = null;
    cachedCreds = null;
    cachedServiceAccountToken = null;
    return null;
  }
}

async function getServiceAccountAccessToken(
  creds: ServiceAccountCredentials,
  cacheKey: string,
): Promise<string> {
  const now = Date.now();
  if (
    cachedServiceAccountToken &&
    cachedServiceAccountToken.cacheKey === cacheKey &&
    cachedServiceAccountToken.expiresAt > now + 60_000
  ) {
    return cachedServiceAccountToken.token;
  }

  const nowSec = Math.floor(now / 1000);
  const tokenUri = creds.token_uri || "https://oauth2.googleapis.com/token";
  const encodedHeader = Buffer.from(JSON.stringify({ alg: "RS256", typ: "JWT" }), "utf8").toString(
    "base64url",
  );
  const encodedClaims = Buffer.from(
    JSON.stringify({
      iss: creds.client_email,
      scope: "https://www.googleapis.com/auth/cloud-platform",
      aud: tokenUri,
      iat: nowSec,
      exp: nowSec + 3600,
    }),
    "utf8",
  ).toString("base64url");

  const signingInput = `${encodedHeader}.${encodedClaims}`;
  const signer = createSign("RSA-SHA256");
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(creds.private_key).toString("base64url");
  const jwt = `${signingInput}.${signature}`;

  const res = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }).toString(),
    signal: AbortSignal.timeout(5000),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google OAuth token exchange failed (${res.status}): ${errText}`);
  }

  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data?.access_token) {
    throw new Error("Google OAuth returned empty access_token.");
  }

  cachedServiceAccountToken = {
    token: data.access_token,
    expiresAt: now + (data.expires_in || 3600) * 1000,
    cacheKey,
  };
  return data.access_token;
}

export function getExplicitCloudAccessToken(): string | null {
  const explicitToken = process.env["GOOGLE_OAUTH_TOKEN"] || process.env["GCP_ACCESS_TOKEN"];
  return explicitToken?.trim() ? explicitToken.trim() : null;
}

export async function getCloudAccessToken(): Promise<string | null> {
  const explicit = getExplicitCloudAccessToken();
  if (explicit) {
    return explicit;
  }

  // Check cache for metadata server token
  const now = Date.now();
  if (cachedMetadataToken && cachedMetadataToken.expiresAt > now + 60000) {
    return cachedMetadataToken.token;
  }
  if (now < cachedMetadataUnavailableUntil) {
    return null;
  }

  try {
    const res = await fetch(
      "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token",
      {
        headers: { "Metadata-Flavor": "Google" },
        signal: AbortSignal.timeout(1500),
      },
    );
    if (res.ok) {
      const data = (await res.json()) as { access_token?: string; expires_in?: number };
      if (data?.access_token) {
        cachedMetadataToken = {
          token: data.access_token,
          expiresAt: now + (data.expires_in || 3600) * 1000,
        };
        return data.access_token;
      }
    }
  } catch {
    // Cache short negative result outside GCP to avoid 1500ms metadata stalls on every request
    cachedMetadataUnavailableUntil = now + 60000;
  }

  return null;
}

async function synthesizeViaRest(
  requestPayload: Record<string, unknown>,
  token: string,
): Promise<string> {
  const res = await fetch("https://texttospeech.googleapis.com/v1/text:synthesize", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(requestPayload),
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Cloud TTS API error ${res.status}: ${errText}`);
  }

  const data = (await res.json()) as { audioContent?: string };
  if (!data?.audioContent) {
    throw new Error("Google Cloud TTS returned empty audio payload.");
  }
  return data.audioContent;
}

const ttsRateLimitMap: RateLimitStore = new Map();
const TTS_RATE_LIMIT_WINDOW_MS = 60000;
const TTS_MAX_REQUESTS_PER_MIN = 30;
const TTS_MAX_BODY_BYTES = 16384;

function countSpokenSsmlCharacters(ssml: string): number {
  return ssml
    .replace(/<[^>]+>/g, " ")
    .replace(/&(amp|lt|gt|quot|apos);/g, "x")
    .replace(/\s+/g, " ")
    .trim().length;
}

const MAX_SPOKEN_TTS_CHARS = 600;
const MAX_RAW_SSML_CHARS = 1200;

function extractErrorMessage(raw: unknown): string {
  if (raw instanceof Error) return raw.message;
  if (typeof raw === "object" && raw !== null && "message" in raw) {
    return String((raw as { message?: unknown }).message || "");
  }
  return String(raw || "");
}

function sanitizeTtsError(raw: unknown): string {
  const msg = extractErrorMessage(raw) || "Failed to synthesize speech via Google Cloud TTS";
  return msg
    .replace(/Bearer\s+[A-Za-z0-9_\-.]+/gi, "Bearer [REDACTED]")
    .replace(/(?:key|token|auth)=[A-Za-z0-9_\-.]+/gi, "$1=[REDACTED]")
    .replace(/(?:sk-|AIza|ya29\.)[a-zA-Z0-9_\-.]{10,}/gi, "[REDACTED]")
    .slice(0, 240);
}

export default defineEventHandler(async (event) => {
  try {
    if (
      handleCorsAndRequestGuards(event, {
        allowedMethods: ["POST", "OPTIONS"],
        maxBodyBytes: TTS_MAX_BODY_BYTES,
      })
    ) {
      return null;
    }

    const caller = await enforceApiCallerGuard(event);
    enforceRateLimit(event, {
      store: ttsRateLimitMap,
      windowMs: TTS_RATE_LIMIT_WINDOW_MS,
      anonymousIpMax: 20,
      authenticatedMax: TTS_MAX_REQUESTS_PER_MIN,
      caller,
      keyPrefix: "tts",
    });
  } catch (guardErr) {
    const errObj = guardErr as {
      statusCode?: number;
      statusMessage?: string;
      message?: string;
    };
    const statusCode = typeof errObj?.statusCode === "number" ? errObj.statusCode : 403;
    setResponseStatus(event, statusCode);
    if (statusCode === 405) {
      return { error: "Method Not Allowed" };
    }
    return {
      error: errObj?.message || errObj?.statusMessage || "Request rejected.",
      fallback: true,
    };
  }

  // Prefer explicit OAuth token or service-account credentials before metadata server fallback
  const explicitToken = getExplicitCloudAccessToken();
  const authDescriptor = !explicitToken ? await getTtsClient() : null;
  const metadataToken =
    !explicitToken && (!authDescriptor || authDescriptor.mode === "adc")
      ? await getCloudAccessToken()
      : null;
  const hasCredentials = Boolean(
    explicitToken || metadataToken || authDescriptor?.mode === "service_account",
  );

  if (!hasCredentials) {
    setResponseStatus(event, 503);
    return {
      error:
        "GOOGLE_APPLICATION_CREDENTIALS is not configured on the server. Falling back to native device speech.",
      fallback: true,
    };
  }

  try {
    const body = (await readBody(event)) as Record<string, unknown> | undefined;
    const {
      text,
      ssml,
      voiceName = "en-US-Neural2-F",
      languageCode = "en-US",
      ssmlGender = "FEMALE",
      speakingRate = 1.0,
      pitch = 0.0,
    } = body || {};

    const trimmedText = typeof text === "string" ? text.trim() : "";
    const trimmedSsml = typeof ssml === "string" ? ssml.trim() : "";
    const safeVoiceName =
      typeof voiceName === "string" && voiceName.trim().length > 0
        ? voiceName.trim()
        : "en-US-Neural2-F";
    const safeLanguageCode =
      typeof languageCode === "string" && languageCode.trim().length > 0
        ? languageCode.trim()
        : "en-US";
    const safeGender =
      typeof ssmlGender === "string" && ssmlGender.trim().length > 0
        ? ssmlGender.trim()
        : "NEUTRAL";

    if (!trimmedText && !trimmedSsml) {
      setResponseStatus(event, 400);
      return { error: "Either 'text' or 'ssml' must be provided.", fallback: true };
    }

    const effectiveSpokenLength = trimmedText
      ? trimmedText.length
      : countSpokenSsmlCharacters(trimmedSsml);

    if (effectiveSpokenLength > MAX_SPOKEN_TTS_CHARS || trimmedSsml.length > MAX_RAW_SSML_CHARS) {
      setResponseStatus(event, 400);
      return {
        error: "Character limit exceeded: steps must be 600 characters or fewer to protect budget.",
        fallback: true,
      };
    }

    const isJourneyOrStudio =
      safeVoiceName.includes("Journey") ||
      safeVoiceName.includes("Studio") ||
      safeVoiceName.includes("Chirp");

    // Journey & Studio voices throw INVALID_ARGUMENT when <emphasis> or pitch is provided
    const preparedSsml = trimmedSsml ? sanitizeSsmlForVoice(trimmedSsml, safeVoiceName) : undefined;
    const input = preparedSsml ? { ssml: preparedSsml } : { text: trimmedText };

    const audioConfig: TtsSynthesizeRequest["audioConfig"] = {
      audioEncoding: "MP3",
      speakingRate: Math.max(0.25, Math.min(Number(speakingRate) || 1.0, 2.0)),
    };
    if (!isJourneyOrStudio && typeof pitch === "number" && pitch !== 0) {
      audioConfig.pitch = Math.max(-20.0, Math.min(pitch, 20.0));
    }

    const request: TtsSynthesizeRequest = {
      input,
      voice: {
        languageCode: safeLanguageCode,
        name: safeVoiceName,
        ssmlGender: safeGender,
      },
      audioConfig,
    };

    const bearerToken =
      explicitToken ||
      metadataToken ||
      (authDescriptor?.credentials
        ? await getServiceAccountAccessToken(authDescriptor.credentials, cachedCreds || "sa")
        : null);

    if (!bearerToken) {
      throw new Error("Google Cloud TTS default credentials unavailable");
    }

    let base64Audio: string;
    try {
      base64Audio = await synthesizeViaRest(
        request as unknown as Record<string, unknown>,
        bearerToken,
      );
    } catch (synthErr: unknown) {
      const synthMsg = extractErrorMessage(synthErr);
      if (
        preparedSsml &&
        synthMsg &&
        (synthMsg.includes("emphasis") || synthMsg.includes("SSML") || synthMsg.includes("tag"))
      ) {
        const fallbackSsml = preparedSsml.replace(/<emphasis[^>]*>([\s\S]*?)<\/emphasis>/gi, "$1");
        const retryRequest: TtsSynthesizeRequest = { ...request, input: { ssml: fallbackSsml } };
        base64Audio = await synthesizeViaRest(
          retryRequest as unknown as Record<string, unknown>,
          bearerToken,
        );
      } else {
        throw synthErr;
      }
    }

    setResponseHeaders(event, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });

    return {
      audioContent: base64Audio,
      contentType: "audio/mp3",
      voice: safeVoiceName,
    };
  } catch (err: unknown) {
    const httpErr = err as { statusCode?: unknown; status?: unknown; message?: unknown };
    const httpStatus =
      typeof httpErr?.statusCode === "number"
        ? httpErr.statusCode
        : typeof httpErr?.status === "number"
          ? httpErr.status
          : null;
    if (httpStatus === 413 || httpStatus === 400) {
      setResponseStatus(event, httpStatus);
      return {
        error:
          httpStatus === 413
            ? "Request payload exceeds 16KB limit."
            : sanitizeTtsError(err) || "Invalid request payload.",
        fallback: true,
      };
    }
    console.error("[TTS Server] Synthesis failed:", sanitizeTtsError(err));
    setResponseStatus(event, 503);
    const msg = extractErrorMessage(err);
    const errCode =
      typeof err === "object" && err !== null && "code" in err
        ? (err as { code?: unknown }).code
        : undefined;
    const isCredsError =
      msg.includes("default credentials") ||
      msg.includes("credentials") ||
      msg.includes("authentication") ||
      msg.includes("401") ||
      msg.includes("403") ||
      errCode === 16 ||
      errCode === 7;
    const errorMessage = isCredsError
      ? "Google Cloud TTS service authentication not available or insufficient permissions. Falling back to native device speech."
      : sanitizeTtsError(err);
    return {
      error: errorMessage,
      fallback: true,
    };
  }
});
