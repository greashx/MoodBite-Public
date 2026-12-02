import { cleanBrokenJson } from "../utils/jsonRepair";

export const ACTIVE_OPENROUTER_MODELS = ["google/gemini-2.5-flash"];

// Timeout budget per provider attempt (6.5s) and total cascade ceiling (13.5s)
export const TIMEOUT_MS = 6500;
export const TOTAL_CASCADE_DEADLINE_MS = 13500;

interface ProviderCircuitBreaker {
  failures: number;
  lastFailureTime: number;
  state: "CLOSED" | "OPEN" | "HALF_OPEN";
  openUntil: number;
}

const circuitBreaker: ProviderCircuitBreaker = {
  failures: 0,
  lastFailureTime: 0,
  state: "CLOSED",
  openUntil: 0,
};

const MAX_CONSECUTIVE_FAILURES = 5;
const CIRCUIT_RESET_MS = 60000;

export function getCircuitBreakerStatus(): {
  isOpen: boolean;
  openUntil: number;
  state: "CLOSED" | "OPEN" | "HALF_OPEN";
} {
  if (circuitBreaker.state === "OPEN") {
    if (Date.now() < circuitBreaker.openUntil) {
      return {
        isOpen: true,
        openUntil: circuitBreaker.openUntil,
        state: "OPEN",
      };
    }
    circuitBreaker.state = "HALF_OPEN";
    circuitBreaker.failures = 0;
  }
  return {
    isOpen: false,
    openUntil: circuitBreaker.openUntil,
    state: circuitBreaker.state,
  };
}

export function resetCircuitBreaker(): void {
  circuitBreaker.failures = 0;
  circuitBreaker.state = "CLOSED";
  circuitBreaker.openUntil = 0;
}

export function recordCircuitBreakerFailure(): void {
  const wasHalfOpen = circuitBreaker.state === "HALF_OPEN";
  circuitBreaker.failures += 1;
  circuitBreaker.lastFailureTime = Date.now();
  if (wasHalfOpen || circuitBreaker.failures >= MAX_CONSECUTIVE_FAILURES) {
    circuitBreaker.state = "OPEN";
    circuitBreaker.openUntil = Date.now() + CIRCUIT_RESET_MS;
    console.warn(
      `[GenerateAPI] Circuit breaker tripped to OPEN after ${
        wasHalfOpen
          ? "failed HALF_OPEN probe"
          : `${circuitBreaker.failures} consecutive provider failures`
      }.`,
    );
  }
}

export function estimateProviderCost(
  provider: string,
  promptText: string,
  completionObj: unknown,
): number {
  if (provider !== "openrouter") return 0.0;
  const promptTokens = Math.ceil((promptText || "").length / 4);
  const completionTokens = Math.ceil(JSON.stringify(completionObj || {}).length / 4);
  return ((promptTokens + completionTokens) / 1000) * 0.0002;
}

export async function callOpenRouterAPI(
  apiKey: string,
  model: string,
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number = 4096,
  timeoutMs: number = TIMEOUT_MS,
  parentSignal?: AbortSignal,
): Promise<unknown> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  const onParentAbort = () => controller.abort();

  if (parentSignal) {
    if (parentSignal.aborted) {
      clearTimeout(timeoutId);
      throw new Error("Client request aborted");
    }
    parentSignal.addEventListener("abort", onParentAbort, { once: true });
  }

  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        "HTTP-Referer": process.env["MOODBITE_SITE_URL"] || "https://moodbite.app",
        "X-Title": "MoodBite Server Proxy",
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        response_format: { type: "json_object" },
        temperature: 0.4,
        max_tokens: maxTokens,
      }),
      signal: controller.signal,
    });

    clearTimeout(timeoutId);
    parentSignal?.removeEventListener("abort", onParentAbort);

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`OpenRouter API error (${response.status}): ${errText}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    } | null;
    if (!data || !Array.isArray(data.choices) || data.choices.length === 0) {
      const apiErrMsg = data?.error?.message;
      throw new Error(
        apiErrMsg
          ? `OpenRouter returned error payload: ${apiErrMsg}`
          : "OpenRouter returned invalid response payload (missing choices array)",
      );
    }
    const content = data.choices[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) {
      throw new Error("OpenRouter returned empty completion content");
    }
    return cleanBrokenJson(content);
  } catch (err) {
    clearTimeout(timeoutId);
    parentSignal?.removeEventListener("abort", onParentAbort);
    throw err;
  }
}
