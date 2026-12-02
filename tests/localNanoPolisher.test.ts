import { afterEach, describe, test } from "node:test";
import assert from "node:assert";
import {
  auditCulinaryPhysicsSanity,
  detectLocalNanoAiAvailability,
  getOfflineRecipe,
  polishDishWithLocalNanoAi,
} from "../src/lib/moodbite/engine";
import type { DishConcept, PantryItem } from "../src/lib/moodbite/types";

const savedGlobals: Array<{ key: string; existed: boolean; value: unknown }> = [];

function setGlobalMock(key: string, value: unknown) {
  const g = globalThis as Record<string, unknown>;
  savedGlobals.push({
    key,
    existed: Object.prototype.hasOwnProperty.call(g, key),
    value: g[key],
  });
  if (value === undefined) {
    delete g[key];
  } else {
    g[key] = value;
  }
}

afterEach(() => {
  const g = globalThis as Record<string, unknown>;
  while (savedGlobals.length > 0) {
    const entry = savedGlobals.pop()!;
    if (!entry.existed) delete g[entry.key];
    else g[entry.key] = entry.value;
  }
});

const SAMPLE_PANTRY: PantryItem[] = [
  { name: "Chicken Breast", amount: "350g" },
  { name: "Broccoli", amount: "200g" },
  { name: "Garlic", amount: "3 cloves" },
  { name: "Olive Oil", amount: "2 tbsp" },
];

describe("Wave 7: Opt-In Local Nano AI Polisher & Sanity Hardening", () => {
  test("detectLocalNanoAiAvailability resolves safely across absent and supported runtimes", async () => {
    setGlobalMock("LanguageModel", undefined);
    setGlobalMock("ai", undefined);
    setGlobalMock("Capacitor", undefined);

    const noneRes = await detectLocalNanoAiAvailability();
    assert.strictEqual(noneRes.available, false);
    assert.strictEqual(noneRes.provider, "none");

    setGlobalMock("LanguageModel", {
      availability: async () => "available",
      create: async () => ({ prompt: async () => "{}" }),
    });
    const promptApiRes = await detectLocalNanoAiAvailability();
    assert.strictEqual(promptApiRes.available, true);
    assert.strictEqual(promptApiRes.provider, "prompt_api");

    setGlobalMock("LanguageModel", undefined);
    setGlobalMock("ai", {
      languageModel: {
        capabilities: async () => ({ available: "readily" }),
      },
    });
    const legacyAiRes = await detectLocalNanoAiAvailability();
    assert.strictEqual(legacyAiRes.available, true);
    assert.strictEqual(legacyAiRes.provider, "ai_language_model");

    setGlobalMock("ai", undefined);
    setGlobalMock("Capacitor", {
      Plugins: {
        LocalAiPolish: {
          isAvailable: async () => true,
        },
      },
    });
    const capRes = await detectLocalNanoAiAvailability();
    assert.strictEqual(capRes.available, true);
    assert.strictEqual(capRes.provider, "capacitor_local_ai");
  });

  test("returns original dish immediately when enableLocalAiPolish is false", async () => {
    let called = false;
    setGlobalMock("LanguageModel", {
      availability: async () => "available",
      create: async () => ({
        prompt: async () => {
          called = true;
          return "{}";
        },
      }),
    });

    const dish = getOfflineRecipe({ pantry: SAMPLE_PANTRY, language: "en" });
    const out = await polishDishWithLocalNanoAi(dish, SAMPLE_PANTRY, {
      enabled: false,
      language: "en",
    });

    assert.strictEqual(called, false);
    assert.strictEqual(out, dish);
  });

  test("happy-path polish refines prose while preserving bold ingredients, timers, and 74°C", async () => {
    const dish = getOfflineRecipe({ pantry: SAMPLE_PANTRY, language: "en" });

    const buildValidPolishedPayload = () => {
      const tiersPayload: Record<string, { steps: Array<{ instruction: string }> }> = {};
      for (const tierKey of ["lazy", "basic", "chef"] as const) {
        tiersPayload[tierKey] = {
          steps: dish.tiers[tierKey].steps.map((s, idx) => ({
            instruction: `Step tone ${idx + 1}: ${s.instruction}`,
          })),
        };
      }
      return JSON.stringify({
        title: `${dish.title} (Warm Home Finish)`,
        subtitle: dish.subtitle || "Balanced home dinner",
        tiers: tiersPayload,
      });
    };

    setGlobalMock("LanguageModel", {
      availability: async () => "available",
      create: async () => ({
        prompt: async () => buildValidPolishedPayload(),
      }),
    });

    const polished = await polishDishWithLocalNanoAi(dish, SAMPLE_PANTRY, {
      enabled: true,
      language: "en",
    });

    assert.strictEqual(polished.title, `${dish.title} (Warm Home Finish)`);
    assert.strictEqual(polished.tiers.basic.steps.length, dish.tiers.basic.steps.length);
    assert.strictEqual(
      polished.tiers.basic.steps[0]?.timerSeconds,
      dish.tiers.basic.steps[0]?.timerSeconds,
    );
    assert.ok(polished.tiers.basic.steps.some((s) => s.instruction.includes("74°C")));
  });

  test("adversarial outputs (dropped 74°C, invented bold ingredient, wrong script, bad JSON, timeout) fall back to original dish", async () => {
    const dishEn = getOfflineRecipe({ pantry: SAMPLE_PANTRY, language: "en" });
    const dishRu = getOfflineRecipe({ pantry: SAMPLE_PANTRY, language: "ru" });

    // 1. Dropped 74°C temperature
    setGlobalMock("LanguageModel", {
      availability: async () => "available",
      create: async () => ({
        prompt: async () =>
          JSON.stringify({
            title: dishEn.title,
            subtitle: dishEn.subtitle,
            tiers: {
              basic: {
                steps: dishEn.tiers.basic.steps.map((s) => ({
                  instruction: s.instruction.replace(/\s*\(74°C internal\)/gi, ""),
                })),
              },
            },
          }),
      }),
    });
    const resDroppedTemp = await polishDishWithLocalNanoAi(dishEn, SAMPLE_PANTRY, {
      enabled: true,
      language: "en",
    });
    assert.strictEqual(
      resDroppedTemp.tiers.basic.steps[0]?.instruction,
      dishEn.tiers.basic.steps[0]?.instruction,
    );
    assert.ok(resDroppedTemp.tiers.basic.steps.some((s) => s.instruction.includes("74°C")));

    // 2. Invented bold ingredient (**Truffle Oil**)
    setGlobalMock("LanguageModel", {
      availability: async () => "available",
      create: async () => ({
        prompt: async () =>
          JSON.stringify({
            title: dishEn.title,
            subtitle: dishEn.subtitle,
            tiers: {
              basic: {
                steps: dishEn.tiers.basic.steps.map((s, idx) => ({
                  instruction:
                    idx === 0 ? `${s.instruction} Finish with **Truffle Oil**.` : s.instruction,
                })),
              },
            },
          }),
      }),
    });
    const resInventedIng = await polishDishWithLocalNanoAi(dishEn, SAMPLE_PANTRY, {
      enabled: true,
      language: "en",
    });
    assert.strictEqual(resInventedIng, dishEn);

    // 3. Wrong script returned when target language is Russian
    setGlobalMock("LanguageModel", {
      availability: async () => "available",
      create: async () => ({
        prompt: async () =>
          JSON.stringify({
            title: "English Title Overwrite",
            subtitle: "Over medium heat",
            tiers: {
              basic: {
                steps: dishRu.tiers.basic.steps.map(() => ({
                  instruction: "Cook chicken in skillet until golden.",
                })),
              },
            },
          }),
      }),
    });
    const resWrongLang = await polishDishWithLocalNanoAi(dishRu, SAMPLE_PANTRY, {
      enabled: true,
      language: "ru",
    });
    assert.strictEqual(resWrongLang, dishRu);

    // 4. Invalid JSON payload
    setGlobalMock("LanguageModel", {
      availability: async () => "available",
      create: async () => ({
        prompt: async () => "Not valid JSON at all {{{",
      }),
    });
    const resInvalidJson = await polishDishWithLocalNanoAi(dishEn, SAMPLE_PANTRY, {
      enabled: true,
      language: "en",
    });
    assert.strictEqual(resInvalidJson, dishEn);

    // 5. Timeout exceeded
    setGlobalMock("LanguageModel", {
      availability: async () => "available",
      create: async () => ({
        prompt: async () =>
          await new Promise<string>((resolve) => {
            setTimeout(() => resolve("{}"), 300);
          }),
      }),
    });
    const resTimeout = await polishDishWithLocalNanoAi(dishEn, SAMPLE_PANTRY, {
      enabled: true,
      language: "en",
      timeoutMs: 25,
    });
    assert.strictEqual(resTimeout, dishEn);
  });

  test("culinarySanityAuditor enforces Rule 15 (Instant Pot moisture) and Rule 16 (Lazy single-vessel)", () => {
    const baseDish: DishConcept = getOfflineRecipe({ pantry: SAMPLE_PANTRY, language: "en" });
    const badClone: DishConcept = JSON.parse(JSON.stringify(baseDish));

    badClone.tiers.lazy.equipment = ["1 Pan", "1 Pot"];
    badClone.tiers.basic.equipment = ["Instant Pot"];
    badClone.tiers.basic.ingredients = [
      { name: "Chicken Breast", amount: "350g", status: "HAVE", substitutes: [] },
    ];
    badClone.tiers.basic.steps = [
      {
        stepNumber: 1,
        instruction:
          "Lock lid and pressure-cook **Chicken Breast** at High Pressure for 10 minutes.",
        timerSeconds: 600,
      },
    ];

    const audit = auditCulinaryPhysicsSanity(badClone, SAMPLE_PANTRY);
    assert.strictEqual(audit.valid, false);
    assert.ok(
      audit.violations.some((v) =>
        v.includes("Instant Pot pressure-cook step lacks required cooking liquid"),
      ),
      audit.violations.join("; "),
    );
    assert.ok(
      audit.violations.some((v) => v.includes("Lazy tier violates single-vessel contract")),
      audit.violations.join("; "),
    );
  });
});
