import { createError, defineEventHandler, getRequestHeader, setResponseHeaders } from "h3";
import {
  enforceRateLimit,
  handleCorsAndRequestGuards,
  isApiAuthRequired,
  isAppCheckRequired,
  isOriginAllowedForEvent,
  isProductionEnv,
  issueGuestSessionToken,
  normalizeOrigin,
  verifyFirebaseAppCheckToken,
  type RateLimitStore,
} from "../utils/requestGuards";

const sessionRateLimitMap: RateLimitStore = new Map();

function resolveTrustedSessionOrigin(
  originHeader?: string,
  refererHeader?: string,
): string | undefined {
  if (originHeader) {
    const normalized = normalizeOrigin(originHeader);
    if (normalized && normalized !== "null") {
      return normalized;
    }
  }
  if (refererHeader) {
    try {
      const normalized = normalizeOrigin(new URL(refererHeader).origin);
      if (normalized && normalized !== "null") {
        return normalized;
      }
    } catch {
      // Ignore malformed Referer
    }
  }
  return undefined;
}

/**
 * Mints short-lived HMAC-SHA256 guest session tokens (`POST /api/session`)
 * bound to validated browser/Capacitor origins without requiring user sign-in.
 */
export default defineEventHandler(async (event) => {
  if (
    handleCorsAndRequestGuards(event, {
      allowedMethods: ["POST", "OPTIONS"],
      maxBodyBytes: 2048,
    })
  ) {
    return "";
  }

  enforceRateLimit(event, {
    store: sessionRateLimitMap,
    keyPrefix: "session",
    anonymousIpMax: 20,
    authenticatedMax: 20,
  });

  if (isAppCheckRequired()) {
    const appCheckToken = getRequestHeader(event, "x-firebase-appcheck");
    const check = appCheckToken ? await verifyFirebaseAppCheckToken(appCheckToken) : null;
    if (!check?.valid) {
      throw createError({
        statusCode: 401,
        statusMessage: "Unauthorized",
        message: "Valid Firebase App Check token required to mint session token.",
      });
    }
  }

  const resolvedOrigin = resolveTrustedSessionOrigin(
    getRequestHeader(event, "origin"),
    getRequestHeader(event, "referer"),
  );

  if (
    (isApiAuthRequired() || isProductionEnv()) &&
    (!resolvedOrigin || !isOriginAllowedForEvent(event, resolvedOrigin))
  ) {
    throw createError({
      statusCode: 403,
      statusMessage: "Forbidden",
      message: "Trusted Origin required to mint guest session token.",
    });
  }

  const session = issueGuestSessionToken(resolvedOrigin);

  setResponseHeaders(event, {
    "Cache-Control": "no-store, private",
  });

  return {
    token: session.token,
    expiresAt: session.expiresAt,
  };
});
