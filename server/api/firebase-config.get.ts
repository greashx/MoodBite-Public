import { defineEventHandler, setResponseHeaders } from "h3";
import { handleCorsAndRequestGuards } from "../utils/requestGuards";

/**
 * Runtime Firebase Web SDK Configuration Endpoint (`GET /api/firebase-config`)
 *
 * Serves non-secret Firebase client identifiers from server environment variables at runtime
 * so zero `AIzaSy...` strings are ever embedded into static client JS bundles (`dist/assets/*.js`).
 * Gracefully reports `{ configured: false, config: null }` when unconfigured.
 */
export default defineEventHandler((event) => {
  if (
    handleCorsAndRequestGuards(event, {
      allowedMethods: ["GET", "OPTIONS"],
      maxBodyBytes: 2048,
    })
  ) {
    return "";
  }

  setResponseHeaders(event, {
    "Cache-Control": "private, max-age=300",
  });

  type EventWithRuntime = typeof event & {
    context?: {
      cloudflare?: { env?: Record<string, string | undefined> };
      env?: Record<string, string | undefined>;
    };
  };
  const runtimeEvent = event as EventWithRuntime;
  const cfEnv = runtimeEvent?.context?.cloudflare?.env || runtimeEvent?.context?.env || {};
  const procEnv = (typeof process !== "undefined" && process.env ? process.env : {}) as Record<
    string,
    string | undefined
  >;
  const readEnv = (key: string): string => (procEnv[key] || cfEnv[key] || "").trim();

  const apiKey = readEnv("FIREBASE_API_KEY") || readEnv("VITE_FIREBASE_API_KEY");
  const projectId = readEnv("FIREBASE_PROJECT_ID") || readEnv("VITE_FIREBASE_PROJECT_ID");
  const appId = readEnv("FIREBASE_APP_ID") || readEnv("VITE_FIREBASE_APP_ID");
  const authDomain =
    readEnv("FIREBASE_AUTH_DOMAIN") ||
    readEnv("VITE_FIREBASE_AUTH_DOMAIN") ||
    (projectId ? `${projectId}.firebaseapp.com` : "");
  const storageBucket =
    readEnv("FIREBASE_STORAGE_BUCKET") || readEnv("VITE_FIREBASE_STORAGE_BUCKET");
  const messagingSenderId =
    readEnv("FIREBASE_MESSAGING_SENDER_ID") || readEnv("VITE_FIREBASE_MESSAGING_SENDER_ID");
  const databaseId = readEnv("FIREBASE_DATABASE_ID") || readEnv("VITE_FIREBASE_DATABASE_ID");

  if (!apiKey || !projectId || !appId) {
    return {
      configured: false,
      config: null,
    };
  }

  return {
    configured: true,
    config: {
      apiKey,
      authDomain,
      projectId,
      appId,
      ...(storageBucket ? { storageBucket } : {}),
      ...(messagingSenderId ? { messagingSenderId } : {}),
      ...(databaseId ? { databaseId } : {}),
    },
  };
});
