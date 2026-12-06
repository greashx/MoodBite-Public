import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  Trash2,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { fetchProtectedApi, readResponseErrorMessage, resolveApiUrl } from "@/lib/apiConfig";
import { useTranslation } from "@/lib/i18n";
import {
  BYOK_PROVIDER_ORDER,
  BYOK_PROVIDER_PRESETS,
  buildByokHeaders,
  clearByokConfig,
  getByokConfig,
  isByokActive,
  saveByokConfig,
  type ByokConfig,
  type ByokModelOption,
  type ByokProviderId,
} from "@/lib/moodbite/byokConfig";
import { SettingsRow, SettingsSection, SettingsSwitch } from "./SettingsPrimitives";

type ConnectionStatus =
  { state: "idle" } | { state: "success"; latencyMs: number } | { state: "error"; message: string };

export function AiProviderSection() {
  const { t } = useTranslation();
  const [config, setConfig] = useState<ByokConfig>(() => getByokConfig());
  const [showKey, setShowKey] = useState(false);
  const [fetchedModels, setFetchedModels] = useState<ByokModelOption[]>([]);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [testingConnection, setTestingConnection] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>({ state: "idle" });

  useEffect(() => {
    setConfig(getByokConfig());
    const onErased = () => {
      setConfig(getByokConfig());
      setFetchedModels([]);
      setConnectionStatus({ state: "idle" });
      setShowKey(false);
    };
    window.addEventListener("moodbite-data-erased", onErased);
    return () => {
      window.removeEventListener("moodbite-data-erased", onErased);
    };
  }, []);

  const preset = BYOK_PROVIDER_PRESETS[config.provider];
  const active = isByokActive(config);

  const updateConfig = (partial: Partial<ByokConfig>) => {
    setConfig((prev) => {
      const merged: ByokConfig = { ...prev, ...partial };
      return saveByokConfig(merged);
    });
  };

  const handleToggleEnabled = () => {
    const nextEnabled = !config.enabled;
    updateConfig({ enabled: nextEnabled });
    toast.success(t.settings.aiProviderSavedToast);
  };

  const handleProviderChange = (nextProvider: ByokProviderId) => {
    const nextPreset = BYOK_PROVIDER_PRESETS[nextProvider];
    setFetchedModels([]);
    setConnectionStatus({ state: "idle" });
    updateConfig({
      provider: nextProvider,
      model: nextPreset.defaultModel,
    });
  };

  const handleClearKey = () => {
    const cleared = clearByokConfig();
    setConfig(cleared);
    setFetchedModels([]);
    setConnectionStatus({ state: "idle" });
    setShowKey(false);
    toast.info(t.settings.aiProviderClearedToast);
  };

  const modelOptions = useMemo(() => {
    const map = new Map<string, ByokModelOption>();
    for (const m of preset.models) {
      map.set(m.id, m);
    }
    for (const m of fetchedModels) {
      if (!map.has(m.id)) {
        map.set(m.id, m);
      }
    }
    const trimmedCurrent = config.model.trim();
    if (trimmedCurrent && !map.has(trimmedCurrent)) {
      map.set(trimmedCurrent, { id: trimmedCurrent, name: trimmedCurrent });
    }
    return Array.from(map.values());
  }, [preset.models, fetchedModels, config.model]);

  const validateBeforeServerAction = (requireModel: boolean): string | null => {
    if (!config.apiKey.trim()) {
      return t.settings.aiProviderMissingKeyError;
    }
    if (config.provider === "custom" && !config.baseUrl.trim()) {
      return t.settings.aiProviderMissingBaseUrlError;
    }
    if (requireModel && !config.model.trim()) {
      return t.settings.aiProviderCustomModelPlaceholder;
    }
    return null;
  };

  const handleFetchModels = async () => {
    const validationError = validateBeforeServerAction(false);
    if (validationError) {
      toast.error(validationError);
      return;
    }

    setFetchingModels(true);
    try {
      const headers = buildByokHeaders(
        { ...config, model: config.model.trim() || preset.defaultModel },
        { requireEnabled: false },
      );
      const response = await fetchProtectedApi(
        resolveApiUrl("/api/ai-provider"),
        {
          method: "POST",
          signal: AbortSignal.timeout(15_000),
          body: JSON.stringify({ action: "models" }),
        },
        headers,
      );

      if (!response.ok) {
        const msg = await readResponseErrorMessage(response);
        throw new Error(msg);
      }

      const data = (await response.json()) as {
        ok?: boolean;
        models?: ByokModelOption[];
        error?: string;
      };

      if (!data.ok || !Array.isArray(data.models)) {
        throw new Error(data.error || t.settings.aiProviderModelsFetchFailed);
      }

      setFetchedModels(data.models);
      const firstModel = data.models[0];
      if (firstModel && !data.models.some((m) => m.id === config.model.trim())) {
        updateConfig({ model: firstModel.id });
      }
      toast.success(
        t.settings.aiProviderModelsFetchedToast.replace("{count}", String(data.models.length)),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : t.settings.aiProviderModelsFetchFailed;
      toast.error(`${t.settings.aiProviderModelsFetchFailed}: ${msg}`);
    } finally {
      setFetchingModels(false);
    }
  };

  const handleTestConnection = async () => {
    const validationError = validateBeforeServerAction(true);
    if (validationError) {
      setConnectionStatus({ state: "error", message: validationError });
      toast.error(validationError);
      return;
    }

    setTestingConnection(true);
    setConnectionStatus({ state: "idle" });
    try {
      const headers = buildByokHeaders(config, { requireEnabled: false });
      const response = await fetchProtectedApi(
        resolveApiUrl("/api/ai-provider"),
        {
          method: "POST",
          signal: AbortSignal.timeout(20_000),
          body: JSON.stringify({ action: "test" }),
        },
        headers,
      );

      if (!response.ok) {
        const msg = await readResponseErrorMessage(response);
        throw new Error(msg);
      }

      const data = (await response.json()) as {
        ok?: boolean;
        latencyMs?: number;
        error?: string;
      };

      if (!data.ok) {
        const errMsg = data.error || t.settings.aiProviderTestFailed;
        setConnectionStatus({ state: "error", message: errMsg });
        toast.error(errMsg);
        return;
      }

      const latency = typeof data.latencyMs === "number" ? data.latencyMs : 0;
      setConnectionStatus({ state: "success", latencyMs: latency });
      toast.success(t.settings.aiProviderTestSuccess.replace("{ms}", String(latency)));
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : t.settings.aiProviderTestFailed;
      setConnectionStatus({ state: "error", message: errMsg });
      toast.error(errMsg);
    } finally {
      setTestingConnection(false);
    }
  };

  const statusBadge = (
    <span
      data-testid="byok-status-badge"
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
        active
          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
          : "border-border bg-muted/70 text-muted-foreground"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${active ? "bg-emerald-500" : "bg-muted-foreground"}`}
      />
      {active ? t.settings.aiProviderActiveBadge : t.settings.aiProviderDefaultBadge}
    </span>
  );

  return (
    <SettingsSection
      title={t.settings.aiProviderTitle}
      description={t.settings.aiProviderDesc}
      icon={<KeyRound size={16} />}
      badge={statusBadge}
      testId="settings-ai-provider-section"
    >
      <SettingsRow
        title={t.settings.aiProviderEnableLabel}
        description={t.settings.aiProviderEnableDesc}
        control={
          <SettingsSwitch
            checked={config.enabled}
            onToggle={handleToggleEnabled}
            ariaLabel={t.settings.aiProviderEnableLabel}
          />
        }
      />

      <div className="p-4 space-y-4">
        {/* Provider Selector */}
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-muted-foreground">
            {t.settings.aiProviderSelectLabel}
          </label>
          <div className="flex flex-wrap gap-1.5">
            {BYOK_PROVIDER_ORDER.map((providerId) => {
              const p = BYOK_PROVIDER_PRESETS[providerId];
              const isSelected = config.provider === providerId;
              return (
                <button
                  key={providerId}
                  type="button"
                  onClick={() => handleProviderChange(providerId)}
                  aria-pressed={isSelected}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                    isSelected
                      ? "border-primary/60 bg-primary/12 text-primary shadow-2xs"
                      : "border-border/70 bg-background text-muted-foreground hover:text-foreground hover:bg-muted/50"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Custom Base URL (only for custom OpenAI-compatible provider) */}
        {config.provider === "custom" && (
          <div className="space-y-1.5">
            <label
              htmlFor="byok-base-url-input"
              className="block text-xs font-medium text-muted-foreground"
            >
              {t.settings.aiProviderCustomBaseUrlLabel}
            </label>
            <input
              id="byok-base-url-input"
              type="url"
              value={config.baseUrl}
              onChange={(e) => {
                setConnectionStatus({ state: "idle" });
                updateConfig({ baseUrl: e.target.value });
              }}
              placeholder={preset.baseUrlPlaceholder || "https://api.example.com/v1"}
              autoComplete="off"
              spellCheck={false}
              className="w-full h-9 rounded-xl border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground/75 outline-none transition focus:border-primary/60 focus:ring-2 focus:ring-primary/15"
            />
          </div>
        )}

        {/* API Key Input */}
        <div className="space-y-1.5">
          <label
            htmlFor="byok-api-key-input"
            className="block text-xs font-medium text-muted-foreground"
          >
            {t.settings.aiProviderApiKeyLabel}
          </label>
          <div className="flex items-center gap-2 min-w-0">
            <div className="relative flex-1 min-w-0">
              <input
                id="byok-api-key-input"
                type={showKey ? "text" : "password"}
                value={config.apiKey}
                onChange={(e) => {
                  setConnectionStatus({ state: "idle" });
                  updateConfig({ apiKey: e.target.value });
                }}
                placeholder={preset.keyPlaceholder}
                autoComplete="off"
                spellCheck={false}
                className="w-full h-9 rounded-xl border border-input bg-background pl-3 pr-9 font-mono text-xs text-foreground placeholder:font-sans placeholder:text-xs placeholder:text-muted-foreground/75 outline-none transition focus:border-primary/60 focus:ring-2 focus:ring-primary/15"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={
                  showKey ? t.settings.aiProviderHideKeyAria : t.settings.aiProviderShowKeyAria
                }
                className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted/60 transition cursor-pointer"
              >
                {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
            {config.apiKey.trim().length > 0 && (
              <button
                type="button"
                onClick={handleClearKey}
                aria-label={t.settings.aiProviderClearKeyBtn}
                className="shrink-0 inline-flex items-center gap-1 h-9 rounded-xl border border-destructive/25 bg-destructive/8 px-2.5 text-xs font-medium text-destructive hover:bg-destructive/15 transition cursor-pointer"
              >
                <Trash2 size={13} />
                <span>{t.settings.aiProviderClearKeyBtn}</span>
              </button>
            )}
          </div>
          <p className="text-[11px] text-muted-foreground leading-relaxed">
            {t.settings.aiProviderKeyLocalNotice}
          </p>
        </div>

        {/* Model Selector + Fetch Live Models */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="byok-model-select"
              className="block text-xs font-medium text-muted-foreground"
            >
              {t.settings.aiProviderModelSelectLabel}
            </label>
            <button
              type="button"
              disabled={fetchingModels || !config.apiKey.trim()}
              onClick={() => void handleFetchModels()}
              className="inline-flex items-center gap-1 rounded-lg border border-border/70 bg-secondary/70 px-2.5 py-1 text-[11px] font-medium text-foreground hover:bg-secondary transition disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
            >
              <RefreshCw size={11} className={fetchingModels ? "animate-spin" : ""} />
              <span>
                {fetchingModels
                  ? t.settings.aiProviderFetchingModelsBtn
                  : t.settings.aiProviderFetchModelsBtn}
              </span>
            </button>
          </div>
          <select
            id="byok-model-select"
            value={config.model}
            onChange={(e) => {
              setConnectionStatus({ state: "idle" });
              updateConfig({ model: e.target.value });
            }}
            className="w-full h-9 rounded-xl border border-input bg-background px-3 text-sm text-foreground outline-none transition focus:border-primary/60 focus:ring-2 focus:ring-primary/15"
          >
            {modelOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.name === opt.id ? opt.id : `${opt.name} (${opt.id})`}
              </option>
            ))}
          </select>
        </div>

        {/* Custom Model ID Override */}
        <div className="space-y-1.5">
          <label
            htmlFor="byok-custom-model-input"
            className="block text-xs font-medium text-muted-foreground"
          >
            {t.settings.aiProviderCustomModelLabel}
          </label>
          <input
            id="byok-custom-model-input"
            type="text"
            value={config.model}
            onChange={(e) => {
              setConnectionStatus({ state: "idle" });
              updateConfig({ model: e.target.value });
            }}
            placeholder={t.settings.aiProviderCustomModelPlaceholder}
            autoComplete="off"
            spellCheck={false}
            className="w-full h-9 rounded-xl border border-input bg-background px-3 font-mono text-xs text-foreground placeholder:font-sans placeholder:text-xs placeholder:text-muted-foreground/75 outline-none transition focus:border-primary/60 focus:ring-2 focus:ring-primary/15"
          />
        </div>

        {/* Test Connection & Status */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <button
            type="button"
            disabled={testingConnection || !config.apiKey.trim()}
            onClick={() => void handleTestConnection()}
            className="inline-flex items-center gap-1.5 h-9 rounded-xl border border-primary/35 bg-primary/10 px-3.5 text-xs font-semibold text-primary hover:bg-primary/18 transition disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
          >
            {testingConnection ? <Loader2 size={13} className="animate-spin" /> : <Zap size={13} />}
            <span>
              {testingConnection
                ? t.settings.aiProviderTestingBtn
                : t.settings.aiProviderTestConnectionBtn}
            </span>
          </button>

          {connectionStatus.state === "success" && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 size={14} />
              <span>
                {t.settings.aiProviderTestSuccess.replace(
                  "{ms}",
                  String(connectionStatus.latencyMs),
                )}
              </span>
            </span>
          )}

          {connectionStatus.state === "error" && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-destructive max-w-full break-words">
              <AlertCircle size={14} className="shrink-0" />
              <span>{connectionStatus.message}</span>
            </span>
          )}
        </div>
      </div>
    </SettingsSection>
  );
}
