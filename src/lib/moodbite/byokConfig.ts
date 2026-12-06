export type ByokProviderId = "openrouter" | "openai" | "anthropic" | "gemini" | "custom";

export interface ByokModelOption {
  id: string;
  name: string;
}

export interface ByokConfig {
  enabled: boolean;
  provider: ByokProviderId;
  apiKey: string;
  model: string;
  baseUrl: string;
  updatedAt?: string;
}

export interface ByokProviderPreset {
  id: ByokProviderId;
  label: string;
  keyPlaceholder: string;
  defaultModel: string;
  requiresBaseUrl: boolean;
  baseUrlPlaceholder?: string;
  models: ByokModelOption[];
}

export const BYOK_STORAGE_KEY = "moodbite_byok_config_v1";
export const BYOK_CLIENT_TIMEOUT_MS = 28_000;

export const BYOK_HEADER_NAMES = {
  provider: "X-MoodBite-AI-Provider",
  apiKey: "X-MoodBite-AI-Key",
  model: "X-MoodBite-AI-Model",
  baseUrl: "X-MoodBite-AI-Base-Url",
} as const;

export const BYOK_PROVIDER_PRESETS: Record<ByokProviderId, ByokProviderPreset> = {
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    keyPlaceholder: "sk-or-v1-...",
    defaultModel: "google/gemini-2.5-flash",
    requiresBaseUrl: false,
    models: [
      { id: "google/gemini-2.5-flash", name: "Google: Gemini 2.5 Flash" },
      { id: "google/gemini-2.5-pro", name: "Google: Gemini 2.5 Pro" },
      { id: "anthropic/claude-sonnet-4.5", name: "Anthropic: Claude Sonnet 4.5" },
      { id: "openai/gpt-4.1-mini", name: "OpenAI: GPT-4.1 Mini" },
      { id: "deepseek/deepseek-chat-v3-0324", name: "DeepSeek: V3 0324" },
      { id: "meta-llama/llama-3.3-70b-instruct", name: "Meta: Llama 3.3 70B" },
    ],
  },
  openai: {
    id: "openai",
    label: "OpenAI",
    keyPlaceholder: "sk-...",
    defaultModel: "gpt-4.1-mini",
    requiresBaseUrl: false,
    models: [
      { id: "gpt-4.1-mini", name: "GPT-4.1 Mini" },
      { id: "gpt-4.1", name: "GPT-4.1" },
      { id: "gpt-4o-mini", name: "GPT-4o Mini" },
      { id: "gpt-4o", name: "GPT-4o" },
      { id: "o4-mini", name: "o4-mini" },
    ],
  },
  anthropic: {
    id: "anthropic",
    label: "Anthropic",
    keyPlaceholder: "sk-ant-...",
    defaultModel: "claude-haiku-4-5",
    requiresBaseUrl: false,
    models: [
      { id: "claude-haiku-4-5", name: "Claude Haiku 4.5" },
      { id: "claude-sonnet-4-5", name: "Claude Sonnet 4.5" },
      { id: "claude-sonnet-4-0", name: "Claude Sonnet 4" },
      { id: "claude-3-5-haiku-latest", name: "Claude 3.5 Haiku" },
    ],
  },
  gemini: {
    id: "gemini",
    label: "Google Gemini",
    keyPlaceholder: "AIza...",
    defaultModel: "gemini-2.5-flash",
    requiresBaseUrl: false,
    models: [
      { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash" },
      { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro" },
      { id: "gemini-2.0-flash", name: "Gemini 2.0 Flash" },
    ],
  },
  custom: {
    id: "custom",
    label: "Custom (OpenAI-Compatible)",
    keyPlaceholder: "sk-... or provider token",
    defaultModel: "gpt-4o-mini",
    requiresBaseUrl: true,
    baseUrlPlaceholder: "https://api.groq.com/openai/v1",
    models: [
      { id: "gpt-4o-mini", name: "gpt-4o-mini" },
      { id: "llama-3.3-70b-versatile", name: "llama-3.3-70b-versatile (Groq)" },
      { id: "qwen2.5-14b-instruct", name: "qwen2.5-14b-instruct" },
    ],
  },
};

export const BYOK_PROVIDER_ORDER: ByokProviderId[] = [
  "openrouter",
  "openai",
  "anthropic",
  "gemini",
  "custom",
];

function isValidProviderId(val: unknown): val is ByokProviderId {
  return (
    val === "openrouter" ||
    val === "openai" ||
    val === "anthropic" ||
    val === "gemini" ||
    val === "custom"
  );
}

export function getDefaultByokConfig(): ByokConfig {
  return {
    enabled: false,
    provider: "openrouter",
    apiKey: "",
    model: BYOK_PROVIDER_PRESETS.openrouter.defaultModel,
    baseUrl: "",
  };
}

function normalizeByokConfig(raw: Partial<ByokConfig> | null | undefined): ByokConfig {
  const defaults = getDefaultByokConfig();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return defaults;
  }
  const provider: ByokProviderId = isValidProviderId(raw.provider)
    ? raw.provider
    : defaults.provider;
  const preset = BYOK_PROVIDER_PRESETS[provider];
  const model =
    typeof raw.model === "string" && raw.model.trim() ? raw.model.trim() : preset.defaultModel;
  const apiKey = typeof raw.apiKey === "string" ? raw.apiKey.trim() : "";
  const baseUrl = typeof raw.baseUrl === "string" ? raw.baseUrl.trim() : "";

  return {
    enabled: Boolean(raw.enabled),
    provider,
    apiKey,
    model,
    baseUrl,
    ...(typeof raw.updatedAt === "string" ? { updatedAt: raw.updatedAt } : {}),
  };
}

export function getByokConfig(): ByokConfig {
  if (typeof window === "undefined" || typeof localStorage === "undefined") {
    return getDefaultByokConfig();
  }
  try {
    const raw = localStorage.getItem(BYOK_STORAGE_KEY);
    if (!raw) return getDefaultByokConfig();
    const parsed = JSON.parse(raw) as Partial<ByokConfig> | null;
    return normalizeByokConfig(parsed);
  } catch {
    return getDefaultByokConfig();
  }
}

export function saveByokConfig(partial: Partial<ByokConfig>): ByokConfig {
  const current = getByokConfig();
  const next = normalizeByokConfig({
    ...current,
    ...partial,
    updatedAt: new Date().toISOString(),
  });
  if (typeof window !== "undefined" && typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(BYOK_STORAGE_KEY, JSON.stringify(next));
    } catch (err) {
      console.warn("Failed to persist BYOK config:", err);
    }
  }
  return next;
}

export function clearByokConfig(): ByokConfig {
  if (typeof window !== "undefined" && typeof localStorage !== "undefined") {
    try {
      localStorage.removeItem(BYOK_STORAGE_KEY);
    } catch (err) {
      console.warn("Failed to clear BYOK config:", err);
    }
  }
  return getDefaultByokConfig();
}

export function isByokConfigComplete(cfg: ByokConfig): boolean {
  if (!cfg.apiKey.trim() || !cfg.model.trim()) return false;
  if (cfg.provider === "custom" && !cfg.baseUrl.trim()) return false;
  return true;
}

export function isByokActive(cfg?: ByokConfig): boolean {
  const resolved = cfg ?? getByokConfig();
  return Boolean(resolved.enabled && isByokConfigComplete(resolved));
}

export function buildByokHeaders(
  cfg: ByokConfig,
  options: { requireEnabled?: boolean } = {},
): Record<string, string> {
  const requireEnabled = options.requireEnabled ?? true;
  if (requireEnabled && !cfg.enabled) return {};
  if (!isByokConfigComplete(cfg)) return {};

  const headers: Record<string, string> = {
    [BYOK_HEADER_NAMES.provider]: cfg.provider,
    [BYOK_HEADER_NAMES.apiKey]: cfg.apiKey.trim(),
    [BYOK_HEADER_NAMES.model]: cfg.model.trim(),
  };

  if (cfg.provider === "custom" && cfg.baseUrl.trim()) {
    headers[BYOK_HEADER_NAMES.baseUrl] = cfg.baseUrl.trim();
  }

  return headers;
}

export function getByokRequestHeaders(overrideCfg?: ByokConfig): Record<string, string> {
  const resolved = overrideCfg ?? getByokConfig();
  return buildByokHeaders(resolved, { requireEnabled: true });
}
