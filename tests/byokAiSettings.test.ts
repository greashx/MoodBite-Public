import test, { describe } from "node:test";
import assert from "node:assert";
import { createApp, toWebHandler } from "h3";
import {
  BYOK_HEADER_NAMES,
  BYOK_STORAGE_KEY,
  clearByokConfig,
  getByokConfig,
  getByokRequestHeaders,
  isByokActive,
  saveByokConfig,
} from "../src/lib/moodbite/byokConfig";
import { eraseAllUserData, exportAllUserData } from "../src/services/storageService";
import {
  callCustomProviderAPI,
  redactByokSecret,
  validateCustomBaseUrl,
} from "../server/providers/customProviderClient";
import { getCircuitBreakerStatus, resetCircuitBreaker } from "../server/providers/openRouterClient";
import { sanitizeProviderError } from "../server/utils/requestGuards";
import generateHandler from "../server/api/generate.post";
import aiProviderHandler from "../server/api/ai-provider.post";

function installMockWindowStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    get length() {
      return store.size;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };

  const mockWindow = {
    localStorage: mockStorage,
    sessionStorage: mockStorage,
    dispatchEvent: () => true,
  };

  (globalThis as unknown as Record<string, unknown>)["window"] = mockWindow;
  (globalThis as unknown as Record<string, unknown>)["localStorage"] = mockStorage;
  if (typeof (globalThis as unknown as Record<string, unknown>)["CustomEvent"] !== "function") {
    (globalThis as unknown as Record<string, unknown>)["CustomEvent"] = class CustomEvent {
      type: string;
      detail: unknown;
      constructor(type: string, init?: { detail?: unknown }) {
        this.type = type;
        this.detail = init?.detail;
      }
    };
  }
  return store;
}

function createJsonWebRequest(url: string, body: unknown, headers: Record<string, string> = {}) {
  return new Request(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

describe("BYOK AI Provider Settings & Server Routing", () => {
  test("1. byokConfig persists to dedicated localStorage key, builds headers when active, and stays excluded from exportAllUserData while wiped by eraseAllUserData", () => {
    const store = installMockWindowStorage();

    clearByokConfig();
    assert.strictEqual(isByokActive(), false);
    assert.deepStrictEqual(getByokRequestHeaders(), {});

    const saved = saveByokConfig({
      enabled: true,
      provider: "anthropic",
      apiKey: "sk-ant-test-secret-key-1234567890",
      model: "claude-sonnet-4-5",
    });
    assert.strictEqual(saved.enabled, true);
    assert.strictEqual(saved.provider, "anthropic");
    assert.strictEqual(isByokActive(), true);
    assert.ok(store.has(BYOK_STORAGE_KEY));

    const headers = getByokRequestHeaders();
    assert.strictEqual(headers[BYOK_HEADER_NAMES.provider], "anthropic");
    assert.strictEqual(headers[BYOK_HEADER_NAMES.apiKey], "sk-ant-test-secret-key-1234567890");
    assert.strictEqual(headers[BYOK_HEADER_NAMES.model], "claude-sonnet-4-5");
    assert.strictEqual(headers[BYOK_HEADER_NAMES.baseUrl], undefined);

    // Disable toggle preserves key but stops sending headers
    saveByokConfig({ enabled: false });
    assert.strictEqual(isByokActive(), false);
    assert.strictEqual(getByokConfig().apiKey, "sk-ant-test-secret-key-1234567890");
    assert.deepStrictEqual(getByokRequestHeaders(), {});

    // Export must NEVER include BYOK API keys
    saveByokConfig({ enabled: true });
    const exported = exportAllUserData();
    assert.ok(!exported.includes("sk-ant-test-secret-key-1234567890"));
    assert.ok(!exported.includes(BYOK_STORAGE_KEY));

    // Erase all data must remove BYOK key from storage
    eraseAllUserData();
    assert.strictEqual(store.has(BYOK_STORAGE_KEY), false);
    assert.strictEqual(getByokConfig().apiKey, "");
    assert.strictEqual(isByokActive(), false);
  });

  test("2. validateCustomBaseUrl enforces SSRF guardrails in production and allows localhost in dev", () => {
    const prevNodeEnv = process.env["NODE_ENV"];
    try {
      process.env["NODE_ENV"] = "development";
      assert.strictEqual(
        validateCustomBaseUrl("http://localhost:11434/v1/chat/completions/"),
        "http://localhost:11434/v1",
      );
      assert.strictEqual(
        validateCustomBaseUrl("https://api.groq.com/openai/v1/"),
        "https://api.groq.com/openai/v1",
      );
      assert.throws(() => validateCustomBaseUrl("http://169.254.169.254/latest/meta-data"));
      assert.throws(() => validateCustomBaseUrl("http://192.168.1.50:8080/v1"));

      process.env["NODE_ENV"] = "production";
      assert.strictEqual(
        validateCustomBaseUrl("https://api.together.xyz/v1/chat/completions"),
        "https://api.together.xyz/v1",
      );
      assert.throws(() => validateCustomBaseUrl("http://api.together.xyz/v1"));
      assert.throws(() => validateCustomBaseUrl("https://localhost:11434/v1"));
      assert.throws(() => validateCustomBaseUrl("https://127.0.0.1/v1"));
      assert.throws(() => validateCustomBaseUrl("https://10.0.0.5/v1"));
      assert.throws(() => validateCustomBaseUrl("https://[::1]/v1"));
      assert.throws(() => validateCustomBaseUrl("https://ollama.internal/v1"));
      assert.throws(() => validateCustomBaseUrl("https://localhost./v1"));
      assert.throws(() => validateCustomBaseUrl("https://meta.internal./v1"));
    } finally {
      if (prevNodeEnv === undefined) delete process.env["NODE_ENV"];
      else process.env["NODE_ENV"] = prevNodeEnv;
    }
  });

  test("3. sanitizeProviderError redacts OpenRouter, Anthropic, OpenAI, and Gemini keys", () => {
    const raw =
      "Failed with sk-or-v1-abc1234567890, sk-ant-api03-xyz987654321, sk-proj-hello12345678, and AIzaSyDummyGeminiKey123456";
    const cleaned = sanitizeProviderError(new Error(raw), []);
    assert.ok(!cleaned.includes("sk-or-v1-"));
    assert.ok(!cleaned.includes("sk-ant-api03-"));
    assert.ok(!cleaned.includes("sk-proj-"));
    assert.ok(!cleaned.includes("AIzaSy"));

    const customSecret = "custom_provider_secret_xyz99";
    const redactedCustom = redactByokSecret(
      `Endpoint rejected token ${customSecret}`,
      customSecret,
    );
    assert.ok(!redactedCustom.includes(customSecret));
    assert.ok(redactedCustom.includes("[REDACTED]"));
  });

  test("4. /api/generate routes BYOK requests directly and on failure sets X-MoodBite-BYOK-Error without tripping circuit breaker or falling back to server key", async () => {
    const prevAuth = process.env["REQUIRE_API_AUTH"];
    const prevServerKey = process.env["OPENROUTER_API_KEY"];
    const originalFetch = globalThis.fetch;

    process.env["REQUIRE_API_AUTH"] = "false";
    process.env["OPENROUTER_API_KEY"] = "sk-or-v1-server-should-not-be-called-123456";
    resetCircuitBreaker();

    const app = createApp();
    app.use("/api/generate", generateHandler);
    const handler = toWebHandler(app);

    const requestBody = {
      pantry: [{ name: "chicken breast" }, { name: "garlic" }],
      vibeText: "quick weeknight skillet",
      servings: 2,
      equipment: ["skillet"],
      strictness: "flexible",
      isConceptRoulette: true,
    };

    try {
      // 4a. Successful BYOK call to Anthropic
      const calledUrls: string[] = [];
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calledUrls.push(url);
        const hdrs = (init?.headers || {}) as Record<string, string>;
        assert.strictEqual(hdrs["x-api-key"], "sk-ant-user-key-99999999");
        return new Response(
          JSON.stringify({
            content: [
              {
                type: "text",
                text: JSON.stringify({
                  concepts: [
                    {
                      title: "Garlic Skillet Chicken",
                      tagline: "Crisp seared chicken with golden garlic",
                      cuisine: "Mediterranean",
                      archetype: "Pan Sear",
                      prepTimeMinutes: 20,
                      servings: 2,
                    },
                    {
                      title: "Roasted Garlic Herb Pan",
                      tagline: "Savory pan roast",
                      cuisine: "Italian",
                      archetype: "Skillet",
                      prepTimeMinutes: 25,
                      servings: 2,
                    },
                    {
                      title: "Speedy Garlic Stir",
                      tagline: "Fast weeknight pan",
                      cuisine: "Fusion",
                      archetype: "Stir Fry",
                      prepTimeMinutes: 15,
                      servings: 2,
                    },
                  ],
                }),
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }) as typeof fetch;

      const okRes = await handler(
        createJsonWebRequest("http://localhost/api/generate", requestBody, {
          [BYOK_HEADER_NAMES.provider]: "anthropic",
          [BYOK_HEADER_NAMES.apiKey]: "sk-ant-user-key-99999999",
          [BYOK_HEADER_NAMES.model]: "claude-haiku-4-5",
        }),
      );
      assert.strictEqual(okRes.status, 200);
      assert.strictEqual(okRes.headers.get("X-MoodBite-Provider"), "byok_anthropic");
      assert.strictEqual(okRes.headers.get("X-MoodBite-BYOK-Error"), null);
      assert.deepStrictEqual(calledUrls, ["https://api.anthropic.com/v1/messages"]);

      // 4b. Failed BYOK call must NOT trip shared breaker and must NOT fall back to server OPENROUTER_API_KEY
      calledUrls.length = 0;
      globalThis.fetch = (async (input: RequestInfo | URL) => {
        calledUrls.push(String(input));
        return new Response("Invalid API key sk-proj-usersecret12345678", { status: 401 });
      }) as typeof fetch;

      const failRes = await handler(
        createJsonWebRequest("http://localhost/api/generate", requestBody, {
          [BYOK_HEADER_NAMES.provider]: "openai",
          [BYOK_HEADER_NAMES.apiKey]: "sk-proj-usersecret12345678",
          [BYOK_HEADER_NAMES.model]: "gpt-4.1-mini",
        }),
      );
      assert.strictEqual(failRes.status, 200);
      assert.strictEqual(failRes.headers.get("X-MoodBite-Provider"), "byok_openai_fallback");
      const byokErrHeader = failRes.headers.get("X-MoodBite-BYOK-Error");
      assert.ok(byokErrHeader && byokErrHeader.includes("401"));
      assert.ok(!byokErrHeader.includes("sk-proj-usersecret12345678"));
      assert.deepStrictEqual(calledUrls, ["https://api.openai.com/v1/chat/completions"]);
      assert.strictEqual(getCircuitBreakerStatus().state, "CLOSED");
    } finally {
      globalThis.fetch = originalFetch;
      resetCircuitBreaker();
      if (prevAuth === undefined) delete process.env["REQUIRE_API_AUTH"];
      else process.env["REQUIRE_API_AUTH"] = prevAuth;
      if (prevServerKey === undefined) delete process.env["OPENROUTER_API_KEY"];
      else process.env["OPENROUTER_API_KEY"] = prevServerKey;
    }
  });

  test("5. /api/ai-provider supports models fetching (Gemini header auth) and connection testing", async () => {
    const prevAuth = process.env["REQUIRE_API_AUTH"];
    const originalFetch = globalThis.fetch;
    process.env["REQUIRE_API_AUTH"] = "false";

    const app = createApp();
    app.use("/api/ai-provider", aiProviderHandler);
    const handler = toWebHandler(app);

    try {
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const hdrs = (init?.headers || {}) as Record<string, string>;
        if (url === "https://generativelanguage.googleapis.com/v1beta/models") {
          assert.strictEqual(hdrs["x-goog-api-key"], "AIzaTestGeminiKey1234567890");
          return new Response(
            JSON.stringify({
              models: [
                {
                  name: "models/gemini-2.5-flash",
                  displayName: "Gemini 2.5 Flash",
                  supportedGenerationMethods: ["generateContent"],
                },
                {
                  name: "models/text-embedding-004",
                  displayName: "Embedding",
                  supportedGenerationMethods: ["embedContent"],
                },
              ],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url.includes(":generateContent")) {
          assert.strictEqual(hdrs["x-goog-api-key"], "AIzaTestGeminiKey1234567890");
          assert.ok(!url.includes("AIzaTestGeminiKey1234567890"));
          return new Response(
            JSON.stringify({
              candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }],
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        throw new Error(`Unexpected fetch URL: ${url}`);
      }) as typeof fetch;

      const modelsRes = await handler(
        createJsonWebRequest(
          "http://localhost/api/ai-provider",
          { action: "models" },
          {
            [BYOK_HEADER_NAMES.provider]: "gemini",
            [BYOK_HEADER_NAMES.apiKey]: "AIzaTestGeminiKey1234567890",
          },
        ),
      );
      assert.strictEqual(modelsRes.status, 200);
      const modelsPayload = (await modelsRes.json()) as {
        ok: boolean;
        models: Array<{ id: string; name: string }>;
      };
      assert.strictEqual(modelsPayload.ok, true);
      assert.deepStrictEqual(modelsPayload.models, [
        { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash" },
      ]);

      const testRes = await handler(
        createJsonWebRequest(
          "http://localhost/api/ai-provider",
          { action: "test" },
          {
            [BYOK_HEADER_NAMES.provider]: "gemini",
            [BYOK_HEADER_NAMES.apiKey]: "AIzaTestGeminiKey1234567890",
            [BYOK_HEADER_NAMES.model]: "gemini-2.5-flash",
          },
        ),
      );
      assert.strictEqual(testRes.status, 200);
      const testPayload = (await testRes.json()) as { ok: boolean; model?: string };
      assert.strictEqual(testPayload.ok, true);
      assert.strictEqual(testPayload.model, "gemini-2.5-flash");
    } finally {
      globalThis.fetch = originalFetch;
      if (prevAuth === undefined) delete process.env["REQUIRE_API_AUTH"];
      else process.env["REQUIRE_API_AUTH"] = prevAuth;
    }
  });

  test("6. callCustomProviderAPI disables HTTP redirects (redirect: error) to prevent SSRF redirect bypass", async () => {
    const originalFetch = globalThis.fetch;
    let capturedRedirect: RequestRedirect | undefined;
    try {
      globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
        capturedRedirect = init?.redirect;
        return new Response(
          JSON.stringify({
            choices: [{ message: { content: '{"ok":true}' } }],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }) as typeof fetch;

      await callCustomProviderAPI(
        {
          provider: "custom",
          apiKey: "custom_token_123456",
          model: "llama-3.3-70b-versatile",
          baseUrl: "https://api.groq.com/openai/v1",
        },
        "Return JSON.",
        "Ping",
      );
      assert.strictEqual(capturedRedirect, "error");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
