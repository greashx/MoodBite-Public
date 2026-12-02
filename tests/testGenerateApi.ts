import { describe, test } from "node:test";
import assert from "node:assert";
import dotenv from "dotenv";
import { createApp, toWebHandler } from "h3";

dotenv.config();

if (process.env["RUN_LIVE_LLM_TESTS"] !== "true") {
  delete process.env["OPENROUTER_API_KEY"];
  delete process.env["VITE_OPENROUTER_API_KEY"];
}

describe("LLM Provider & Generate API Verification", () => {
  const openRouter = process.env["OPENROUTER_API_KEY"] || process.env["VITE_OPENROUTER_API_KEY"];
  const hasLiveKeys = Boolean(openRouter);

  test("Environment variables or deterministic offline fallback mode is active", () => {
    if (hasLiveKeys) {
      assert.ok(openRouter, "OPENROUTER_API_KEY is defined");
    } else {
      console.log(
        "[Test] Running in offline CI mode without paid keys: verifying deterministic archetype engine.",
      );
      assert.strictEqual(hasLiveKeys, false);
    }
  });

  test("Generate API executes Concept Roulette with live provider or deterministic fallback", async () => {
    const { default: handler } = await import("../server/api/generate.post");
    const app = createApp().use("/api/generate", handler);
    const webHandler = toWebHandler(app);

    const payload = {
      pantry: [
        { name: "Eggs", amount: "3" },
        { name: "Pasta", amount: "200g" },
        { name: "Parmesan Cheese", amount: "50g" },
      ],
      servings: 2,
      equipment: ["1 Pot", "1 Pan"],
      strictness: "staples",
      cuisineFilter: "Italian",
      isConceptRoulette: true,
      forceOfflineMode: false,
    };

    const req = new Request("http://localhost:5173/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const res = await webHandler(req);
    assert.strictEqual(res.status, 200, `Expected 200 OK, got ${res.status}`);

    const result = await res.json();
    assert.ok(result.generationId, "Result must contain generationId");
    assert.ok(Array.isArray(result.concepts), "Result must contain concepts array");
    assert.strictEqual(result.concepts.length, 3, "Concept roulette must return 3 concepts");

    const primarySource = result.concepts[0].source;
    console.log(`[Test] Concept Roulette generated via provider: ${primarySource}`);
    if (hasLiveKeys) {
      assert.strictEqual(
        primarySource,
        "openrouter",
        `Source must be openrouter, got: ${primarySource}`,
      );
    } else {
      assert.strictEqual(
        primarySource,
        "offline_template",
        "Should use offline_template in keyless test environment",
      );
    }
  });

  test("Cascade failover or offline fallback when OpenRouter is unavailable", async () => {
    // Temporarily mask OpenRouter
    const savedOR = process.env["OPENROUTER_API_KEY"];
    const savedViteOR = process.env["VITE_OPENROUTER_API_KEY"];
    delete process.env["OPENROUTER_API_KEY"];
    delete process.env["VITE_OPENROUTER_API_KEY"];

    try {
      const { default: handler } = await import("../server/api/generate.post");
      const app = createApp().use("/api/generate", handler);
      const webHandler = toWebHandler(app);

      const payload = {
        pantry: [
          { name: "Rice", amount: "1 cup" },
          { name: "Eggs", amount: "2" },
        ],
        servings: 2,
        equipment: ["1 Pan"],
        strictness: "staples",
        isConceptRoulette: true,
        forceOfflineMode: false,
      };

      const req = new Request("http://localhost:5173/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const res = await webHandler(req);
      assert.strictEqual(res.status, 200);
      const result = await res.json();
      const source = result.concepts[0].source;
      console.log(`[Test] Cascade without OpenRouter selected: ${source}`);
      assert.strictEqual(source, "offline_template");
    } finally {
      if (savedOR) process.env["OPENROUTER_API_KEY"] = savedOR;
      if (savedViteOR) process.env["VITE_OPENROUTER_API_KEY"] = savedViteOR;
    }
  });

  test("Generate API respects forceOfflineMode flag", async () => {
    const { default: handler } = await import("../server/api/generate.post");
    const app = createApp().use("/api/generate", handler);
    const webHandler = toWebHandler(app);

    const payload = {
      pantry: [
        { name: "Eggs", amount: "3" },
        { name: "Pasta", amount: "200g" },
      ],
      servings: 2,
      equipment: ["1 Pan"],
      strictness: "strict",
      isConceptRoulette: true,
      forceOfflineMode: true,
    };

    const req = new Request("http://localhost:5173/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const res = await webHandler(req);
    assert.strictEqual(res.status, 200);
    const result = await res.json();
    assert.strictEqual(result.concepts[0].source, "offline_template");
  });

  test("Generate API executes JIT Hydration successfully", async () => {
    const { default: handler } = await import("../server/api/generate.post");
    const app = createApp().use("/api/generate", handler);
    const webHandler = toWebHandler(app);

    const payload = {
      pantry: [
        { name: "Eggs", amount: "2" },
        { name: "Pasta", amount: "150g" },
        { name: "Parmesan Cheese", amount: "30g" },
      ],
      servings: 2,
      equipment: ["1 Pan"],
      strictness: "staples",
      isHydration: true,
      stubTitle: "Classic Carbonara Frittata",
      forceOfflineMode: false,
    };

    const req = new Request("http://localhost:5173/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const res = await webHandler(req);
    assert.strictEqual(res.status, 200);
    const result = await res.json();
    assert.ok(result.tiers, "Hydration result must include tiers");
    assert.ok(result.tiers.lazy, "Tiers must include lazy");
    assert.ok(result.tiers.basic, "Tiers must include basic");
    assert.ok(result.tiers.chef, "Tiers must include chef");
  });

  test("Generate API responds to CORS OPTIONS preflight", async () => {
    const { default: handler } = await import("../server/api/generate.post");
    const app = createApp().use("/api/generate", handler);
    const webHandler = toWebHandler(app);

    const req = new Request("http://localhost:5173/api/generate", {
      method: "OPTIONS",
      headers: {
        Origin: "https://localhost",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type",
      },
    });

    const res = await webHandler(req);
    assert.strictEqual(res.status, 204, `Expected 204 No Content for OPTIONS, got ${res.status}`);
    assert.strictEqual(res.headers.get("access-control-allow-origin"), "https://localhost");
    assert.ok(res.headers.get("access-control-allow-methods")?.includes("POST"));
  });

  test("Generate API permits cross-origin requests from mobile Capacitor origin", async () => {
    const { default: handler } = await import("../server/api/generate.post");
    const app = createApp().use("/api/generate", handler);
    const webHandler = toWebHandler(app);

    const payload = {
      pantry: [{ name: "Eggs", amount: "2" }],
      servings: 1,
      equipment: ["1 Pan"],
      strictness: "strict",
      isConceptRoulette: true,
      forceOfflineMode: true,
    };

    const req = new Request("https://cloud-api.run.app/api/generate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://localhost",
        "sec-fetch-site": "cross-site",
      },
      body: JSON.stringify(payload),
    });

    const res = await webHandler(req);
    assert.strictEqual(res.status, 200, `Expected 200 OK from mobile origin, got ${res.status}`);
    assert.strictEqual(res.headers.get("access-control-allow-origin"), "https://localhost");
  });

  test("Generate API rejects untrusted external cross-site requests", async () => {
    const { default: handler } = await import("../server/api/generate.post");
    const app = createApp().use("/api/generate", handler);
    const webHandler = toWebHandler(app);

    const req = new Request("https://cloud-api.run.app/api/generate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://evil-hacker.com",
        "sec-fetch-site": "cross-site",
      },
      body: JSON.stringify({ forceOfflineMode: true }),
    });

    const res = await webHandler(req);
    assert.strictEqual(res.status, 403, `Expected 403 Forbidden, got ${res.status}`);
  });

  test("Generate API attaches cost telemetry and provider headers", async () => {
    const { default: handler } = await import("../server/api/generate.post");
    const app = createApp().use("/api/generate", handler);
    const webHandler = toWebHandler(app);

    const payload = {
      pantry: [
        { name: "Eggs", amount: "2" },
        { name: "Spinach", amount: "1 cup" },
      ],
      servings: 1,
      equipment: ["1 Pan"],
      strictness: "staples",
      isConceptRoulette: true,
      forceOfflineMode: true,
    };

    const req = new Request("http://localhost:5173/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const res = await webHandler(req);
    assert.strictEqual(res.status, 200);
    assert.ok(res.headers.get("x-moodbite-provider"), "Must have X-MoodBite-Provider header");
    assert.ok(
      res.headers.get("x-moodbite-generation-cost"),
      "Must have X-MoodBite-Generation-Cost header",
    );
    assert.ok(res.headers.get("x-moodbite-latency-ms"), "Must have X-MoodBite-Latency-Ms header");
    assert.ok(
      res.headers.get("x-moodbite-cost-per-cook"),
      "Must have X-MoodBite-Cost-Per-Cook header",
    );
    assert.strictEqual(res.headers.get("x-moodbite-generation-cost"), "$0.00000");
  });

  test("Deterministic router routes simple strict pantry directly without cloud call", async () => {
    const { default: handler } = await import("../server/api/generate.post");
    const app = createApp().use("/api/generate", handler);
    const webHandler = toWebHandler(app);

    const payload = {
      pantry: [
        { name: "Chicken Breast", amount: "2" },
        { name: "Rice", amount: "1 cup" },
        { name: "Broccoli", amount: "1 head" },
      ],
      servings: 2,
      equipment: ["1 Pan"],
      strictness: "strict",
      preferDeterministic: true,
    };

    const req = new Request("http://localhost:5173/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const res = await webHandler(req);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers.get("x-moodbite-provider"), "deterministic_router");
    assert.strictEqual(res.headers.get("x-moodbite-generation-cost"), "$0.00000");
    const result = await res.json();
    assert.ok(result.title, "Must return valid generated dish");
    assert.ok(result.tiers?.basic, "Must contain basic tier");
  });

  test("Generate API generates 3-night depletion plan via live provider (OpenRouter) with creative non-generic archetypes, bypassing deterministic router even with <= 4 items", async () => {
    const { default: handler } = await import("../server/api/generate.post");
    const app = createApp().use("/api/generate", handler);
    const webHandler = toWebHandler(app);

    const payload = {
      pantry: [
        { name: "Chicken Breast", amount: "500g" },
        { name: "Broccoli", amount: "300g" },
        { name: "Pasta", amount: "400g" },
      ],
      servings: 2,
      equipment: ["1 Pot", "1 Pan"],
      strictness: "strict",
      isThreeNightPlan: true,
      forceOfflineMode: false,
    };

    const req = new Request("http://localhost:5173/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const res = await webHandler(req);
    assert.strictEqual(res.status, 200);
    const provider = res.headers.get("x-moodbite-provider");
    console.log(`[Test] 3-Night Plan provider: ${provider}`);
    if (hasLiveKeys) {
      assert.notStrictEqual(
        provider,
        "deterministic_router",
        "3-Night plan must not be intercepted by deterministic router",
      );
    }

    const result = await res.json();
    assert.ok(result.id, "Must return plan id");
    assert.ok(Array.isArray(result.nights), "Must return nights array");
    assert.strictEqual(result.nights.length, 3, "Must have exactly 3 nights");

    const titles = result.nights.map((n: any) => n.dish?.title || n.title);
    const archetypes = result.nights.map((n: any) => n.archetype);
    console.log("[Test] 3-Night Plan Titles:", titles);
    console.log("[Test] 3-Night Plan Archetypes:", archetypes);

    // Verify titles are not canned "Homestyle Toss"
    for (const title of titles) {
      assert.ok(title && title.length > 0, "Night title must be non-empty");
      assert.notStrictEqual(title, "Homestyle Toss", "Must not be generic Homestyle Toss");
    }

    // Verify 3 distinct nights
    assert.strictEqual(result.nights[0].nightNumber, 1);
    assert.strictEqual(result.nights[1].nightNumber, 2);
    assert.strictEqual(result.nights[2].nightNumber, 3);
  });
});
