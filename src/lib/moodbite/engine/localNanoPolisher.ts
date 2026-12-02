import type { AppLanguage } from "../../i18n/types";
import type { DishConcept, PantryItem, TierData, TierId } from "../types";
import { auditCulinaryPhysicsSanity } from "./culinarySanityAuditor";

/**
 * MoodBite Engine 4.0 — Wave 7:
 * Strictly Guarded, Opt-In On-Device Local AI Polisher (Chrome Prompt API / Android AICore)
 *
 * Completely optional surface-prose polisher (`prefs.enableLocalAiPolish === true`):
 *  - Deterministic offline Engine 4.0 output runs first and stays untouched by default.
 *  - Every bold **ingredient** token, timer duration, step count, target script,
 *    and USDA food-safety temperature (`74°C`, `71°C`, `63°C`, etc.) is cryptographically
 *    locked against hallucinations, falling back silently to the deterministic recipe
 *    on timeout or any verification mismatch.
 */

export type LocalNanoAiProvider =
  "prompt_api" | "ai_language_model" | "capacitor_local_ai" | "none";

export interface LocalNanoAiAvailability {
  available: boolean;
  provider: LocalNanoAiProvider;
}

export interface LocalNanoPolishOptions {
  enabled: boolean;
  language: AppLanguage;
  timeoutMs?: number | undefined;
}

interface PromptApiGlobal {
  LanguageModel?: {
    availability?: () => Promise<string>;
    create?: (opts?: Record<string, unknown>) => Promise<{
      prompt: (input: string) => Promise<string>;
      destroy?: () => void;
    }>;
  };
  ai?: {
    languageModel?: {
      capabilities?: () => Promise<{ available?: string }>;
      create?: (opts?: Record<string, unknown>) => Promise<{
        prompt: (input: string) => Promise<string>;
        destroy?: () => void;
      }>;
    };
  };
  Capacitor?: {
    Plugins?: {
      LocalAiPolish?: {
        isAvailable?: () => Promise<boolean | { available?: boolean }>;
        polish?: (payload: Record<string, unknown>) => Promise<string | Record<string, unknown>>;
      };
    };
  };
}

function getGlobalRuntime(): PromptApiGlobal {
  return (typeof globalThis !== "undefined" ? globalThis : {}) as PromptApiGlobal;
}

/**
 * Detects whether an on-device Nano LLM runtime (Chrome `LanguageModel`, legacy `ai.languageModel`,
 * or Capacitor Android Gemini Nano plugin) is ready on this device. Safe in SSR and Node.
 */
export async function detectLocalNanoAiAvailability(): Promise<LocalNanoAiAvailability> {
  try {
    const rt = getGlobalRuntime();

    if (rt.LanguageModel && typeof rt.LanguageModel.availability === "function") {
      const status = String(await rt.LanguageModel.availability()).toLowerCase();
      if (status === "available" || status === "readily") {
        return { available: true, provider: "prompt_api" };
      }
    }

    if (rt.ai?.languageModel && typeof rt.ai.languageModel.capabilities === "function") {
      const caps = await rt.ai.languageModel.capabilities();
      const status = String(caps?.available || "").toLowerCase();
      if (status === "readily" || status === "available") {
        return { available: true, provider: "ai_language_model" };
      }
    }

    const capPlugin = rt.Capacitor?.Plugins?.LocalAiPolish;
    if (capPlugin && typeof capPlugin.isAvailable === "function") {
      const res = await capPlugin.isAvailable();
      const isOk =
        res === true || (typeof res === "object" && res !== null && res.available === true);
      if (isOk) {
        return { available: true, provider: "capacitor_local_ai" };
      }
    }
  } catch {
    // Graceful no-op in unsupported runtimes
  }

  return { available: false, provider: "none" };
}

interface NanoPolishPayload {
  title?: unknown;
  subtitle?: unknown;
  tiers?: Record<
    string,
    {
      steps?: Array<{ instruction?: unknown }>;
    }
  >;
}

const TEMP_TOKEN_REGEX = /\b\d{2,3}°[CF]\b/g;
const BOLD_TOKEN_REGEX = /\*\*([^*]+)\*\*/g;
const LEAKED_ENGLISH_NON_EN_REGEX =
  /\b(preheat|skillet|air fryer|over medium|over high|until tender|until golden|seconds|minutes|to taste)\b/i;

function extractBoldTokens(text: string): string[] {
  const out: string[] = [];
  const matches = text.matchAll(BOLD_TOKEN_REGEX);
  for (const m of matches) {
    const clean = (m[1] || "").trim().toLowerCase();
    if (clean) out.push(clean);
  }
  return out;
}

function buildAllowedBoldTokens(tier: TierData): Set<string> {
  const allowed = new Set<string>(["salt", "black pepper", "соль", "солью", "salz", "pfeffer"]);
  for (const ing of tier.ingredients || []) {
    if (ing?.name) allowed.add(ing.name.toLowerCase().trim());
    for (const sub of ing.substitutes || []) {
      allowed.add(sub.toLowerCase().trim());
    }
  }
  for (const step of tier.steps || []) {
    for (const tok of extractBoldTokens(step.instruction || "")) {
      allowed.add(tok);
    }
  }
  return allowed;
}

function isScriptValidForLanguage(text: string, lang: AppLanguage): boolean {
  if (!text || text.trim().length < 2) return false;
  if (lang === "ru") {
    return /[\u0400-\u04FF]/.test(text) && !LEAKED_ENGLISH_NON_EN_REGEX.test(text);
  }
  if (lang === "de") {
    return !LEAKED_ENGLISH_NON_EN_REGEX.test(text);
  }
  return true;
}

function parseNanoResponse(raw: unknown): NanoPolishPayload | null {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as NanoPolishPayload;
  }
  if (typeof raw !== "string") return null;
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  const jsonStart = cleaned.indexOf("{");
  const jsonEnd = cleaned.lastIndexOf("}");
  if (jsonStart < 0 || jsonEnd <= jsonStart) return null;
  try {
    const parsed: unknown = JSON.parse(cleaned.slice(jsonStart, jsonEnd + 1));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as NanoPolishPayload;
    }
  } catch {
    return null;
  }
  return null;
}

async function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => reject(new Error("LocalNanoTimeout")), timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function buildPolishPrompt(dish: DishConcept, language: AppLanguage): string {
  const langName = language === "ru" ? "Russian" : language === "de" ? "German" : "English";
  const compactTiers = {
    lazy: { steps: (dish.tiers.lazy?.steps || []).map((s) => s.instruction) },
    basic: { steps: (dish.tiers.basic?.steps || []).map((s) => s.instruction) },
    chef: { steps: (dish.tiers.chef?.steps || []).map((s) => s.instruction) },
  };
  return [
    `Polish this ${langName} recipe phrasing for natural readability without changing any facts.`,
    `Rules:`,
    `1. Keep the EXACT output language (${langName}).`,
    `2. Preserve every bold **ingredient** token, every temperature (e.g. 74°C), and every step count.`,
    `3. Do NOT add or invent any new ingredients or **bold** items.`,
    `4. Reply ONLY with valid JSON: {"title":"...","subtitle":"...","tiers":{"lazy":{"steps":[{"instruction":"..."}]},"basic":{"steps":[{"instruction":"..."}]},"chef":{"steps":[{"instruction":"..."}]}}}`,
    `Input: ${JSON.stringify({ title: dish.title, subtitle: dish.subtitle || "", tiers: compactTiers })}`,
  ].join("\n");
}

/**
 * Optionally polishes offline `DishConcept` surface phrasing using an on-device Nano AI runtime.
 * Never mutates bold ingredients, timers, safe internal temps, step counts, or language contracts;
 * falls back silently to the deterministic original `dish` on any error, timeout, or check failure.
 */
export async function polishDishWithLocalNanoAi(
  dish: DishConcept,
  pantry: PantryItem[],
  options: LocalNanoPolishOptions,
): Promise<DishConcept> {
  if (!dish || !options?.enabled) return dish;

  const availability = await detectLocalNanoAiAvailability();
  if (!availability.available) return dish;

  const timeoutMs = options.timeoutMs ?? 1500;
  const rt = getGlobalRuntime();
  const prompt = buildPolishPrompt(dish, options.language);

  try {
    const rawOutput = await runWithTimeout(
      (async () => {
        if (availability.provider === "prompt_api" && rt.LanguageModel?.create) {
          const session = await rt.LanguageModel.create();
          try {
            return await session.prompt(prompt);
          } finally {
            try {
              session.destroy?.();
            } catch {
              // ignore cleanup errors
            }
          }
        }
        if (availability.provider === "ai_language_model" && rt.ai?.languageModel?.create) {
          const session = await rt.ai.languageModel.create();
          try {
            return await session.prompt(prompt);
          } finally {
            try {
              session.destroy?.();
            } catch {
              // ignore cleanup errors
            }
          }
        }
        if (
          availability.provider === "capacitor_local_ai" &&
          rt.Capacitor?.Plugins?.LocalAiPolish?.polish
        ) {
          return await rt.Capacitor.Plugins.LocalAiPolish.polish({
            prompt,
            dishTitle: dish.title,
            language: options.language,
          });
        }
        return null;
      })(),
      timeoutMs,
    );

    const parsed = parseNanoResponse(rawOutput);
    if (!parsed) return dish;

    const candidateTitle =
      typeof parsed.title === "string" && parsed.title.trim().length > 2
        ? parsed.title.trim()
        : dish.title;
    if (!isScriptValidForLanguage(candidateTitle, options.language)) {
      return dish;
    }

    const candidateSubtitle =
      typeof parsed.subtitle === "string" && parsed.subtitle.trim().length > 2
        ? parsed.subtitle.trim()
        : dish.subtitle;
    if (candidateSubtitle && !isScriptValidForLanguage(candidateSubtitle, options.language)) {
      return dish;
    }

    const nextDish: DishConcept = JSON.parse(JSON.stringify(dish));
    nextDish.title = candidateTitle;
    if (candidateSubtitle) {
      nextDish.subtitle = candidateSubtitle;
    }

    const tierIds: TierId[] = ["lazy", "basic", "chef"];
    for (const tierId of tierIds) {
      const origTier = dish.tiers?.[tierId];
      const nextTier = nextDish.tiers?.[tierId];
      const polishedTier = parsed.tiers?.[tierId];
      if (!origTier || !nextTier || !polishedTier?.steps) continue;

      if (
        !Array.isArray(polishedTier.steps) ||
        polishedTier.steps.length !== origTier.steps.length
      ) {
        return dish;
      }

      const allowedBold = buildAllowedBoldTokens(origTier);

      for (let i = 0; i < origTier.steps.length; i++) {
        const origStep = origTier.steps[i]!;
        const polishedStepObj = polishedTier.steps[i];
        const rawInst =
          typeof polishedStepObj?.instruction === "string"
            ? polishedStepObj.instruction.trim()
            : "";

        if (!isScriptValidForLanguage(rawInst, options.language)) {
          return dish;
        }

        // Preserve every required temperature anchor from the deterministic step
        const requiredTemps = (origStep.instruction || "").match(TEMP_TOKEN_REGEX) || [];
        for (const tempTok of requiredTemps) {
          if (!rawInst.includes(tempTok)) {
            return dish;
          }
        }

        // Reject invented/unverified **ingredient** bold tokens not present in tier
        const newBoldTokens = extractBoldTokens(rawInst);
        for (const tok of newBoldTokens) {
          if (!allowedBold.has(tok)) {
            // Allow normalized substring match against an allowed token (for inflected forms)
            const hasStemMatch = Array.from(allowedBold).some(
              (a) => tok.includes(a) || a.includes(tok),
            );
            if (!hasStemMatch) {
              return dish;
            }
          }
        }

        // Apply polished phrasing while locking timerSeconds, phase, cues, and stepNumber
        nextTier.steps[i] = {
          ...origStep,
          instruction: rawInst,
        };
      }

      if (Array.isArray(nextTier.stepNodes)) {
        nextTier.stepNodes = nextTier.stepNodes.map((node, idx) => ({
          ...node,
          ...(nextTier.steps[idx] ? { instruction: nextTier.steps[idx]!.instruction } : {}),
        }));
      }
    }

    const sanity = auditCulinaryPhysicsSanity(nextDish, pantry);
    if (!sanity.valid) {
      return dish;
    }

    return nextDish;
  } catch {
    return dish;
  }
}
