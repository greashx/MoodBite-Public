import { createError, defineEventHandler, readBody } from "h3";
import {
  enforceApiCallerGuard,
  enforceRateLimit,
  handleCorsAndRequestGuards,
  sanitizeProviderError,
} from "../utils/requestGuards";
import {
  fetchProviderModels,
  parseByokHeadersFromEvent,
  redactByokSecret,
  testProviderConnection,
  type ByokServerConfig,
} from "../providers/customProviderClient";

export default defineEventHandler(async (event) => {
  if (handleCorsAndRequestGuards(event)) {
    return "";
  }

  const caller = await enforceApiCallerGuard(event);
  enforceRateLimit(event, { caller, keyPrefix: "ai_provider" });

  const rawBody = (await readBody(event).catch(() => ({}))) as {
    action?: unknown;
  } | null;
  const action = typeof rawBody?.action === "string" ? rawBody.action.trim() : "";

  if (action !== "models" && action !== "test") {
    throw createError({
      statusCode: 400,
      statusMessage: "Bad Request",
      message: 'Invalid action. Expected "models" or "test".',
    });
  }

  let byokConfig: ByokServerConfig | null = null;
  try {
    byokConfig = parseByokHeadersFromEvent(event);
  } catch (err) {
    throw createError({
      statusCode: 400,
      statusMessage: "Bad Request",
      message: sanitizeProviderError(err, []),
    });
  }

  if (!byokConfig || !byokConfig.apiKey) {
    throw createError({
      statusCode: 400,
      statusMessage: "Bad Request",
      message: "API key and provider headers are required.",
    });
  }

  if (action === "models") {
    try {
      const models = await fetchProviderModels(byokConfig);
      return { ok: true, models };
    } catch (err) {
      return {
        ok: false,
        models: [],
        error: redactByokSecret(sanitizeProviderError(err, []), byokConfig.apiKey),
      };
    }
  }

  if (!byokConfig.model) {
    return {
      ok: false,
      error: "Model ID is required to test connection.",
    };
  }

  return testProviderConnection(byokConfig);
});
