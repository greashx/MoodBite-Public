import { defineEventHandler, readBody, createError, setResponseHeaders } from "h3";
import type { TierId } from "../../src/lib/moodbite/types";
import { validateRequestBody } from "../../src/lib/moodbite/validationSchemas";
import { isInedibleOrBizarre } from "../../src/lib/moodbite/ingredientNormalizer";
import {
  cleanEnvKey,
  enforceApiCallerGuard,
  enforceRateLimit,
  handleCorsAndRequestGuards,
  sanitizeProviderError,
} from "../utils/requestGuards";
import {
  ACTIVE_OPENROUTER_MODELS,
  TOTAL_CASCADE_DEADLINE_MS,
  callOpenRouterAPI,
  getCircuitBreakerStatus,
  recordCircuitBreakerFailure,
  resetCircuitBreaker,
} from "../providers/openRouterClient";
import {
  BYOK_TIMEOUT_MS,
  callCustomProviderAPI,
  parseByokHeadersFromEvent,
  redactByokSecret,
  sanitizeByokHeaderError,
  type ByokServerConfig,
} from "../providers/customProviderClient";
import { buildCulinaryClauses, buildPromptsAndBudgets } from "../handlers/promptBuilder";
import { executeOfflineFallback } from "../handlers/offlineFallbackHandler";
import { processProviderResult } from "../handlers/responseProcessor";

export default defineEventHandler(async (event) => {
  const startTime = Date.now();

  if (handleCorsAndRequestGuards(event)) {
    return "";
  }
  const caller = await enforceApiCallerGuard(event);
  enforceRateLimit(event, { caller, keyPrefix: "generate" });

  const rawBody: unknown = await readBody(event);
  if (rawBody && typeof rawBody === "object") {
    const bodyObj = rawBody as Record<string, unknown>;
    if (bodyObj["isVoiceParsing"] && !bodyObj["isVoiceExtraction"]) {
      bodyObj["isVoiceExtraction"] = true;
    }
    if (typeof bodyObj["transcript"] === "string" && !bodyObj["voiceTranscript"]) {
      bodyObj["voiceTranscript"] = bodyObj["transcript"];
    }
  }

  const validation = validateRequestBody(rawBody);
  if (!validation.success) {
    throw createError({
      statusCode: 400,
      statusMessage: "Bad Request",
      message: `Invalid request payload: ${validation.error}`,
    });
  }

  const body = validation.data;
  const generationId =
    body.generationId || `gen_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

  const {
    pantry,
    vibeText,
    vibeAttributes,
    cuisineFilter,
    equipment,
    servings,
    strictness,
    allergens,
    customDietaryBlocks,
    isConceptRoulette,
    isAlternates,
    isHydration,
    targetTier,
    stubTitle,
    primaryTitle,
    forceOfflineMode,
    isStepAdaptation,
    adaptationContext,
    isTierReconstruction,
    tierReconstructionContext,
    energyLevel = "basic",
    nightPortions,
    shearsOnlyMode = false,
  } = body;

  const ediblePantry = (pantry || []).filter(
    (p) => !p?.isInedible && !isInedibleOrBizarre(p?.name || ""),
  );

  if (
    !isStepAdaptation &&
    !isTierReconstruction &&
    !body.isVoiceExtraction &&
    ediblePantry.length === 0
  ) {
    throw createError({
      statusCode: 400,
      statusMessage: "Bad Request",
      message: "Pantry cannot be empty. Please provide at least one edible ingredient.",
    });
  }

  const fallbackParams = {
    body,
    event,
    startTime,
    generationId,
    ediblePantry,
    pantry,
    servings,
    equipment,
    strictness,
    cuisineFilter,
    allergens,
    customDietaryBlocks,
    targetTier: targetTier as TierId | undefined,
    stubTitle,
    primaryTitle,
    energyLevel,
    nightPortions,
    shearsOnlyMode,
    adaptationContext,
    tierReconstructionContext,
  };

  if (forceOfflineMode) {
    return executeOfflineFallback({ ...fallbackParams, enrichSingleDish: false });
  }

  // Deterministic router for trivial single-ingredient strict requests
  const isSimpleDeterministicCandidate =
    !isStepAdaptation &&
    !isTierReconstruction &&
    !isConceptRoulette &&
    !isAlternates &&
    !isHydration &&
    !body.isThreeNightPlan &&
    (Boolean(body.preferDeterministic) ||
      (strictness === "strict" && pantry.length <= 1 && !vibeText));

  if (isSimpleDeterministicCandidate) {
    return executeOfflineFallback({
      ...fallbackParams,
      enrichSingleDish: false,
      providerLabel: "deterministic_router",
    });
  }

  const clauses = buildCulinaryClauses(
    ediblePantry,
    strictness,
    cuisineFilter,
    allergens,
    customDietaryBlocks,
    vibeAttributes,
  );
  const userStaples = Array.isArray(body.alwaysAssumeStaples)
    ? body.alwaysAssumeStaples.map((s) => s.trim()).filter(Boolean)
    : [];
  const resolvedStaplesList =
    userStaples.length > 0 ? userStaples.join(", ") : "cooking oil, water, salt, black pepper";

  const { systemInstruction, userPrompt, maxTokenBudget, timeoutBudgetMs, maxTotalAttempts } =
    buildPromptsAndBudgets({
      body,
      ediblePantry,
      staplesList: resolvedStaplesList,
      ...clauses,
    });

  type EventWithRuntime = typeof event & {
    context?: { cloudflare?: { env?: Record<string, string> }; env?: Record<string, string> };
    web?: { request?: { signal?: AbortSignal } };
    node?: { req?: NodeJS.EventEmitter; res?: { writableEnded?: boolean } };
  };
  const runtimeEvent = event as EventWithRuntime;
  const cfEnv = runtimeEvent?.context?.cloudflare?.env || runtimeEvent?.context?.env || {};
  const openRouterKey = cleanEnvKey(
    process.env["OPENROUTER_API_KEY"] || cfEnv["OPENROUTER_API_KEY"],
  );

  const clientAbortController = new AbortController();
  const webReqSignal: AbortSignal | undefined =
    (runtimeEvent as { req?: { signal?: AbortSignal } })?.req?.signal ||
    runtimeEvent?.web?.request?.signal;
  if (webReqSignal) {
    if (webReqSignal.aborted) {
      clientAbortController.abort();
    } else {
      webReqSignal.addEventListener("abort", () => clientAbortController.abort(), { once: true });
    }
  }
  const nodeReq = runtimeEvent?.node?.req;
  const nodeRes = runtimeEvent?.node?.res;
  const onNodeClose = () => {
    if (!nodeRes?.writableEnded) {
      clientAbortController.abort();
    }
  };
  nodeReq?.once?.("aborted", onNodeClose);

  // BYOK path: if the user supplied their own AI provider key in request headers,
  // route directly to that provider without touching the shared server circuit breaker
  // and never silently fall back to MoodBite's server OpenRouter key.
  let byokConfig: ByokServerConfig | null = null;
  try {
    byokConfig = parseByokHeadersFromEvent(event);
  } catch (err) {
    nodeReq?.removeListener?.("aborted", onNodeClose);
    const sanitized = sanitizeProviderError(err, pantry, vibeText, allergens);
    setResponseHeaders(event, {
      "X-MoodBite-BYOK-Error": sanitizeByokHeaderError(sanitized),
    });
    return executeOfflineFallback({
      ...fallbackParams,
      enrichSingleDish: true,
      providerLabel: "byok_invalid_fallback",
    });
  }

  if (byokConfig) {
    if (clientAbortController.signal.aborted) {
      nodeReq?.removeListener?.("aborted", onNodeClose);
      return executeOfflineFallback({
        ...fallbackParams,
        enrichSingleDish: true,
        providerLabel: `byok_${byokConfig.provider}_aborted`,
      });
    }

    try {
      const byokAttemptTimeoutMs = Math.max(2000, BYOK_TIMEOUT_MS - (Date.now() - startTime));
      const result = await callCustomProviderAPI(
        byokConfig,
        systemInstruction,
        userPrompt,
        maxTokenBudget,
        byokAttemptTimeoutMs,
        clientAbortController.signal,
      );
      nodeReq?.removeListener?.("aborted", onNodeClose);
      return processProviderResult(result, `byok_${byokConfig.provider}`, {
        ...fallbackParams,
        isConceptRoulette,
        isAlternates,
        isHydration,
        isStepAdaptation,
        isTierReconstruction,
        vibeText,
        promptBundleText: systemInstruction + userPrompt,
      });
    } catch (err) {
      nodeReq?.removeListener?.("aborted", onNodeClose);
      const sanitized = redactByokSecret(
        sanitizeProviderError(err, pantry, vibeText, allergens),
        byokConfig.apiKey,
      );
      console.warn(
        `[GenerateAPI] BYOK (${byokConfig.provider}/${byokConfig.model || "unset"}) failed for generation ${generationId}:`,
        sanitized,
      );
      setResponseHeaders(event, {
        "X-MoodBite-BYOK-Error": sanitizeByokHeaderError(sanitized),
      });
      return executeOfflineFallback({
        ...fallbackParams,
        enrichSingleDish: true,
        providerLabel: `byok_${byokConfig.provider}_fallback`,
      });
    }
  }

  let providerAttempts = 0;
  const providerFailures: string[] = [];

  const getAttemptTimeoutMs = (): number => {
    const remaining = TOTAL_CASCADE_DEADLINE_MS - (Date.now() - startTime);
    return Math.max(1500, Math.min(timeoutBudgetMs, remaining));
  };

  const shouldStopCascade = (): boolean => {
    if (clientAbortController.signal.aborted) return true;
    if (providerAttempts >= maxTotalAttempts) return true;
    if (providerAttempts > 0 && Date.now() - startTime >= TOTAL_CASCADE_DEADLINE_MS - 1000) {
      return true;
    }
    return false;
  };

  const breaker = getCircuitBreakerStatus();
  if (breaker.isOpen) {
    providerFailures.push(
      `Circuit breaker is OPEN (cooldown until ${new Date(breaker.openUntil).toISOString()})`,
    );
  }

  if (!breaker.isOpen && !clientAbortController.signal.aborted) {
    if (openRouterKey && !shouldStopCascade()) {
      for (const model of ACTIVE_OPENROUTER_MODELS) {
        if (shouldStopCascade()) break;
        providerAttempts++;
        try {
          const result = await callOpenRouterAPI(
            openRouterKey,
            model,
            systemInstruction,
            userPrompt,
            maxTokenBudget,
            getAttemptTimeoutMs(),
            clientAbortController.signal,
          );
          nodeReq?.removeListener?.("aborted", onNodeClose);
          resetCircuitBreaker();
          return processProviderResult(result, "openrouter", {
            ...fallbackParams,
            isConceptRoulette,
            isAlternates,
            isHydration,
            isStepAdaptation,
            isTierReconstruction,
            vibeText,
            promptBundleText: systemInstruction + userPrompt,
          });
        } catch (err) {
          const sanitized = sanitizeProviderError(err, pantry, vibeText, allergens);
          providerFailures.push(`OpenRouter (${model}): ${sanitized}`);
          console.warn(
            `[GenerateAPI] OpenRouter model ${model} failed (attempt ${providerAttempts}/${maxTotalAttempts}):`,
            sanitized,
          );
        }
      }
    } else if (!openRouterKey) {
      providerFailures.push("OpenRouter: API key not set or empty");
    }

    nodeReq?.removeListener?.("aborted", onNodeClose);
    if (providerAttempts > 0 && !clientAbortController.signal.aborted) {
      recordCircuitBreakerFailure();
    }
  }

  const failureSummary =
    providerFailures.length > 0
      ? providerFailures.join(" | ")
      : `No AI provider executed (Attempts: ${providerAttempts}, Circuit: ${breaker.state})`;
  console.warn(
    `[GenerateAPI] OpenRouter skipped or failed for generation ${generationId}. Returning Engine 3.0 offline fallback. Summary: ${failureSummary}`,
  );

  return executeOfflineFallback({ ...fallbackParams, enrichSingleDish: true });
});
