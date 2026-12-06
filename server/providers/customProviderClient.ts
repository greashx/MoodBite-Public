import { getRequestHeader, type H3Event } from "h3";
import type { ByokModelOption, ByokProviderId } from "../../src/lib/moodbite/byokConfig";
import { cleanBrokenJson } from "../utils/jsonRepair";
import { isProductionEnv, sanitizeProviderError } from "../utils/requestGuards";

export const BYOK_TIMEOUT_MS = 25_000;
export const VALID_BYOK_PROVIDERS = new Set<ByokProviderId>([
  "openrouter",
  "openai",
  "anthropic",
  "gemini",
  "custom",
]);

export interface ByokServerConfig {
  provider: ByokProviderId;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

export interface ByokConnectionTestResult {
  ok: boolean;
  latencyMs?: number;
  model?: string;
  error?: string;
}

export function parseByokHeadersFromEvent(event: H3Event): ByokServerConfig | null {
  const rawProvider = (getRequestHeader(event, "x-moodbite-ai-provider") || "")
    .trim()
    .toLowerCase();
  const rawKey = (getRequestHeader(event, "x-moodbite-ai-key") || "").trim();
  const rawModel = (getRequestHeader(event, "x-moodbite-ai-model") || "").trim();
  const rawBaseUrl = (getRequestHeader(event, "x-moodbite-ai-base-url") || "").trim();

  if (!rawProvider && !rawKey && !rawModel) {
    return null;
  }

  if (!VALID_BYOK_PROVIDERS.has(rawProvider as ByokProviderId)) {
    throw new Error(`Unsupported AI provider: ${rawProvider || "unknown"}`);
  }

  return {
    provider: rawProvider as ByokProviderId,
    apiKey: rawKey,
    model: rawModel,
    ...(rawBaseUrl ? { baseUrl: rawBaseUrl } : {}),
  };
}

export function redactByokSecret(message: string, apiKey?: string): string {
  let out = String(message || "");
  const trimmedKey = (apiKey || "").trim();
  if (trimmedKey.length >= 6) {
    out = out.split(trimmedKey).join("[REDACTED]");
  }
  return out;
}

export function sanitizeByokHeaderError(message: string, maxLength: number = 200): string {
  const singleLine = String(message || "Custom AI provider request failed")
    .replace(/[\r\n\t]+/g, " ")
    // Strip characters outside printable ASCII so HTTP header values never throw
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!singleLine) return "Custom AI provider request failed";
  return singleLine.length > maxLength ? `${singleLine.slice(0, maxLength - 3)}...` : singleLine;
}

function isPrivateOrBlockedIpv4(hostname: string): boolean {
  const parts = hostname.split(".");
  if (parts.length !== 4) return false;
  const octets = parts.map((p) => Number(p));
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = octets;
  if (a === 127 || a === 10 || a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b !== undefined && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b !== undefined && b >= 64 && b <= 127) return true;
  return false;
}

function isPrivateOrBlockedIpv6(rawHostname: string): boolean {
  const host = rawHostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!host.includes(":")) return false;
  if (host === "::1" || host === "::" || host === "0:0:0:0:0:0:0:1") return true;
  if (host.startsWith("fc") || host.startsWith("fd")) return true;
  if (
    host.startsWith("fe8") ||
    host.startsWith("fe9") ||
    host.startsWith("fea") ||
    host.startsWith("feb")
  ) {
    return true;
  }
  if (host.startsWith("::ffff:")) {
    const mappedV4 = host.slice("::ffff:".length);
    if (isPrivateOrBlockedIpv4(mappedV4)) return true;
    // Also reject hex-encoded mapped IPv4 in ::ffff:7f00:1 etc.
    if (/^[0-9a-f]{1,4}:[0-9a-f]{1,4}$/i.test(mappedV4)) return true;
  }
  return false;
}

function isLoopbackHost(rawHostname: string): boolean {
  const host = rawHostname.replace(/^\[|\]$/g, "").toLowerCase();
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

function isMetadataHost(rawHostname: string): boolean {
  const host = rawHostname.replace(/^\[|\]$/g, "").toLowerCase();
  return (
    host === "169.254.169.254" ||
    host === "metadata.google.internal" ||
    host === "metadata.goog" ||
    host.startsWith("169.254.")
  );
}

/**
 * Validates and normalizes a user-supplied OpenAI-compatible base URL with SSRF guardrails.
 */
export function validateCustomBaseUrl(rawUrl: string): string {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) {
    throw new Error("Custom endpoint Base URL is required.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Custom Base URL is not a valid URL.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("Custom Base URL must not contain embedded credentials.");
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Custom Base URL must use https:// (or http://localhost in dev).");
  }

  const host = parsed.hostname.toLowerCase();
  const bareHost = host.replace(/^\[|\]$/g, "").replace(/\.+$/, "");

  if (isMetadataHost(bareHost)) {
    throw new Error("Custom Base URL targets a restricted metadata address.");
  }

  const prod = isProductionEnv();
  const isLoopback = isLoopbackHost(bareHost);

  if (prod) {
    if (parsed.protocol !== "https:") {
      throw new Error("Custom Base URL must use https:// in production.");
    }
    if (
      isLoopback ||
      bareHost.endsWith(".local") ||
      bareHost.endsWith(".internal") ||
      bareHost.endsWith(".localhost") ||
      isPrivateOrBlockedIpv4(bareHost) ||
      isPrivateOrBlockedIpv6(bareHost)
    ) {
      throw new Error("Custom Base URL cannot target localhost or private network addresses.");
    }
  } else {
    if (parsed.protocol === "http:" && !isLoopback) {
      throw new Error("Non-HTTPS Custom Base URLs are only allowed for localhost in development.");
    }
    if (
      !isLoopback &&
      (bareHost.endsWith(".local") ||
        bareHost.endsWith(".internal") ||
        isPrivateOrBlockedIpv4(bareHost) ||
        isPrivateOrBlockedIpv6(bareHost))
    ) {
      throw new Error("Custom Base URL cannot target private network addresses.");
    }
  }

  let cleanPath = parsed.pathname.replace(/\/+$/, "");
  if (cleanPath.toLowerCase().endsWith("/chat/completions")) {
    cleanPath = cleanPath.slice(0, -"/chat/completions".length).replace(/\/+$/, "");
  }

  return `${parsed.origin}${cleanPath}`;
}

function createLinkedSignal(
  timeoutMs: number,
  parentSignal?: AbortSignal,
): { signal: AbortSignal; cleanup: () => void } {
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

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timeoutId);
      parentSignal?.removeEventListener("abort", onParentAbort);
    },
  };
}

async function callOpenAiCompatibleChat(params: {
  url: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
  signal: AbortSignal;
  extraHeaders?: Record<string, string>;
  providerLabel: string;
  allowResponseFormatRetry: boolean;
}): Promise<unknown> {
  const {
    url,
    apiKey,
    model,
    systemPrompt,
    userPrompt,
    maxTokens,
    signal,
    extraHeaders = {},
    providerLabel,
    allowResponseFormatRetry,
  } = params;

  const send = async (includeResponseFormat: boolean): Promise<Response> => {
    const payload: Record<string, unknown> = {
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.4,
      max_tokens: maxTokens,
    };
    if (includeResponseFormat) {
      payload["response_format"] = { type: "json_object" };
    }
    return fetch(url, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
        ...extraHeaders,
      },
      body: JSON.stringify(payload),
      signal,
    });
  };

  let response = await send(true);
  if (
    !response.ok &&
    allowResponseFormatRetry &&
    (response.status === 400 || response.status === 422)
  ) {
    const errText = await response.text();
    if (/response_format|json_object/i.test(errText)) {
      response = await send(false);
    } else {
      throw new Error(`${providerLabel} API error (${response.status}): ${errText}`);
    }
  }

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`${providerLabel} API error (${response.status}): ${errText}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    error?: { message?: string };
  } | null;
  if (!data || !Array.isArray(data.choices) || data.choices.length === 0) {
    const apiErrMsg = data?.error?.message;
    throw new Error(
      apiErrMsg
        ? `${providerLabel} returned error payload: ${apiErrMsg}`
        : `${providerLabel} returned invalid response payload (missing choices array)`,
    );
  }
  const content = data.choices[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error(`${providerLabel} returned empty completion content`);
  }
  return cleanBrokenJson(content);
}

async function callAnthropicMessages(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
  signal: AbortSignal;
}): Promise<unknown> {
  const { apiKey, model, systemPrompt, userPrompt, maxTokens, signal } = params;
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      temperature: 0.4,
      system: systemPrompt,
      messages: [{ role: "user", content: userPrompt }],
    }),
    signal,
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Anthropic API error (${response.status}): ${errText}`);
  }

  const data = (await response.json()) as {
    content?: Array<{ type?: string; text?: string }>;
    error?: { message?: string };
  } | null;
  if (!data || !Array.isArray(data.content) || data.content.length === 0) {
    const apiErrMsg = data?.error?.message;
    throw new Error(
      apiErrMsg
        ? `Anthropic returned error payload: ${apiErrMsg}`
        : "Anthropic returned invalid response payload (missing content array)",
    );
  }

  const text = data.content
    .filter((block) => block?.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("\n")
    .trim();

  if (!text) {
    throw new Error("Anthropic returned empty completion content");
  }
  return cleanBrokenJson(text);
}

async function callGeminiGenerateContent(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  maxTokens: number;
  signal: AbortSignal;
}): Promise<unknown> {
  const { apiKey, model, systemPrompt, userPrompt, maxTokens, signal } = params;
  const cleanModel = model.replace(/^models\//i, "");
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cleanModel)}:generateContent`;

  const response = await fetch(endpoint, {
    method: "POST",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: [
        {
          role: "user",
          parts: [{ text: userPrompt }],
        },
      ],
      generationConfig: {
        temperature: 0.4,
        maxOutputTokens: maxTokens,
        responseMimeType: "application/json",
      },
    }),
    signal,
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API error (${response.status}): ${errText}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    error?: { message?: string };
  } | null;

  if (!data || !Array.isArray(data.candidates) || data.candidates.length === 0) {
    const apiErrMsg = data?.error?.message;
    throw new Error(
      apiErrMsg
        ? `Gemini returned error payload: ${apiErrMsg}`
        : "Gemini returned invalid response payload (missing candidates array)",
    );
  }

  const parts = data.candidates[0]?.content?.parts || [];
  const text = parts
    .map((p) => (typeof p?.text === "string" ? p.text : ""))
    .join("\n")
    .trim();

  if (!text) {
    throw new Error("Gemini returned empty completion content");
  }
  return cleanBrokenJson(text);
}

export async function callCustomProviderAPI(
  config: ByokServerConfig,
  systemPrompt: string,
  userPrompt: string,
  maxTokens: number = 4096,
  timeoutMs: number = BYOK_TIMEOUT_MS,
  parentSignal?: AbortSignal,
): Promise<unknown> {
  const apiKey = config.apiKey.trim();
  const model = config.model.trim();
  if (!apiKey) throw new Error("API key is required.");
  if (!model) throw new Error("Model ID is required.");

  const { signal, cleanup } = createLinkedSignal(timeoutMs, parentSignal);

  try {
    switch (config.provider) {
      case "openrouter":
        return await callOpenAiCompatibleChat({
          url: "https://openrouter.ai/api/v1/chat/completions",
          apiKey,
          model,
          systemPrompt,
          userPrompt,
          maxTokens,
          signal,
          providerLabel: "OpenRouter",
          allowResponseFormatRetry: true,
          extraHeaders: {
            "HTTP-Referer": process.env["MOODBITE_SITE_URL"] || "https://moodbite.app",
            "X-Title": "MoodBite BYOK",
          },
        });
      case "openai":
        return await callOpenAiCompatibleChat({
          url: "https://api.openai.com/v1/chat/completions",
          apiKey,
          model,
          systemPrompt,
          userPrompt,
          maxTokens,
          signal,
          providerLabel: "OpenAI",
          allowResponseFormatRetry: true,
        });
      case "anthropic":
        return await callAnthropicMessages({
          apiKey,
          model,
          systemPrompt,
          userPrompt,
          maxTokens,
          signal,
        });
      case "gemini":
        return await callGeminiGenerateContent({
          apiKey,
          model,
          systemPrompt,
          userPrompt,
          maxTokens,
          signal,
        });
      case "custom": {
        const baseUrl = validateCustomBaseUrl(config.baseUrl || "");
        return await callOpenAiCompatibleChat({
          url: `${baseUrl}/chat/completions`,
          apiKey,
          model,
          systemPrompt,
          userPrompt,
          maxTokens,
          signal,
          providerLabel: "Custom Endpoint",
          allowResponseFormatRetry: true,
        });
      }
      default:
        throw new Error(`Unsupported AI provider: ${String(config.provider)}`);
    }
  } finally {
    cleanup();
  }
}

export async function fetchProviderModels(config: ByokServerConfig): Promise<ByokModelOption[]> {
  const apiKey = config.apiKey.trim();
  if (!apiKey) {
    throw new Error("API key is required to fetch models.");
  }

  const { signal, cleanup } = createLinkedSignal(12_000);
  try {
    let rawModels: ByokModelOption[] = [];

    if (config.provider === "openrouter") {
      const res = await fetch("https://openrouter.ai/api/v1/models", {
        method: "GET",
        redirect: "error",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "HTTP-Referer": process.env["MOODBITE_SITE_URL"] || "https://moodbite.app",
          "X-Title": "MoodBite BYOK",
        },
        signal,
      });
      if (!res.ok) {
        throw new Error(`OpenRouter models error (${res.status}): ${await res.text()}`);
      }
      const data = (await res.json()) as { data?: Array<{ id?: string; name?: string }> };
      rawModels = (data?.data || [])
        .filter((m) => typeof m?.id === "string" && m.id.trim().length > 0)
        .map((m) => ({
          id: m.id!.trim(),
          name: typeof m.name === "string" && m.name.trim() ? m.name.trim() : m.id!.trim(),
        }));
    } else if (config.provider === "openai") {
      const res = await fetch("https://api.openai.com/v1/models", {
        method: "GET",
        redirect: "error",
        headers: { Authorization: `Bearer ${apiKey}` },
        signal,
      });
      if (!res.ok) {
        throw new Error(`OpenAI models error (${res.status}): ${await res.text()}`);
      }
      const data = (await res.json()) as { data?: Array<{ id?: string }> };
      rawModels = (data?.data || [])
        .map((m) => (typeof m?.id === "string" ? m.id.trim() : ""))
        .filter(
          (id) =>
            Boolean(id) &&
            /^(gpt-|o1|o3|o4|chatgpt-)/i.test(id) &&
            !/(audio|realtime|transcribe|tts|image|dall-e|whisper|embedding)/i.test(id),
        )
        .map((id) => ({ id, name: id }));
    } else if (config.provider === "anthropic") {
      const res = await fetch("https://api.anthropic.com/v1/models", {
        method: "GET",
        redirect: "error",
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
        },
        signal,
      });
      if (!res.ok) {
        throw new Error(`Anthropic models error (${res.status}): ${await res.text()}`);
      }
      const data = (await res.json()) as {
        data?: Array<{ id?: string; display_name?: string }>;
      };
      rawModels = (data?.data || [])
        .filter((m) => typeof m?.id === "string" && m.id.trim().length > 0)
        .map((m) => ({
          id: m.id!.trim(),
          name:
            typeof m.display_name === "string" && m.display_name.trim()
              ? m.display_name.trim()
              : m.id!.trim(),
        }));
    } else if (config.provider === "gemini") {
      const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models", {
        method: "GET",
        redirect: "error",
        headers: {
          "x-goog-api-key": apiKey,
        },
        signal,
      });
      if (!res.ok) {
        throw new Error(`Gemini models error (${res.status}): ${await res.text()}`);
      }
      const data = (await res.json()) as {
        models?: Array<{
          name?: string;
          displayName?: string;
          supportedGenerationMethods?: string[];
        }>;
      };
      rawModels = (data?.models || [])
        .filter(
          (m) =>
            typeof m?.name === "string" &&
            (!Array.isArray(m.supportedGenerationMethods) ||
              m.supportedGenerationMethods.includes("generateContent")),
        )
        .map((m) => {
          const cleanId = m.name!.replace(/^models\//i, "").trim();
          return {
            id: cleanId,
            name:
              typeof m.displayName === "string" && m.displayName.trim()
                ? m.displayName.trim()
                : cleanId,
          };
        })
        .filter((m) => Boolean(m.id));
    } else if (config.provider === "custom") {
      const baseUrl = validateCustomBaseUrl(config.baseUrl || "");
      const res = await fetch(`${baseUrl}/models`, {
        method: "GET",
        redirect: "error",
        headers: { Authorization: `Bearer ${apiKey}` },
        signal,
      });
      if (!res.ok) {
        throw new Error(`Custom endpoint models error (${res.status}): ${await res.text()}`);
      }
      const data = (await res.json()) as { data?: Array<{ id?: string }> };
      rawModels = (data?.data || [])
        .filter((m) => typeof m?.id === "string" && m.id.trim().length > 0)
        .map((m) => ({ id: m.id!.trim(), name: m.id!.trim() }));
    }

    const seen = new Set<string>();
    const deduped: ByokModelOption[] = [];
    for (const item of rawModels) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        deduped.push(item);
      }
    }
    return deduped.slice(0, 150);
  } finally {
    cleanup();
  }
}

export async function testProviderConnection(
  config: ByokServerConfig,
): Promise<ByokConnectionTestResult> {
  const startedAt = Date.now();
  try {
    await callCustomProviderAPI(
      config,
      "You must respond with valid JSON only.",
      'Reply with {"ok":true}',
      64,
      15_000,
    );
    return {
      ok: true,
      latencyMs: Date.now() - startedAt,
      model: config.model.trim(),
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
      error: redactByokSecret(sanitizeProviderError(err, []), config.apiKey),
    };
  }
}
