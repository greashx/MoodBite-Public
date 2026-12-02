import { setResponseHeaders, type H3Event } from "h3";
import type {
  PantryItem,
  StrictnessLevel,
  TierId,
  UserPreferences,
  VibeAttributes,
} from "../../src/lib/moodbite/types";
import type { ValidatedGenerationRequest } from "../../src/lib/moodbite/validationSchemas";
import {
  buildDeterministicThreeNightPlan,
  getHydrationFallbackForDish,
  generateOfflineFallbackWithFlag as generatePantryAwareFallback,
} from "../../src/lib/moodbite/engine";
import { auditAndReconcileDish } from "../../src/lib/moodbite/pantryPreflightEngine";
import { enrichDishWithParallelismAndSinkLoad } from "../../src/lib/moodbite/parallelTimelineEngine";
import {
  getFallbackAlternates,
  getFallbackConceptRoulette,
  getFallbackStepAdaptation,
  getFallbackTierReconstruction,
  createServerStubTier,
  pickLocalized,
  type RawStepInput,
} from "../utils/dishNormalizer";
import type { AppLanguage } from "../../src/lib/i18n/types";
import { localizeDishConcept, localizeTierData } from "../../src/lib/i18n/dictionaryHelpers";

export interface OfflineFallbackParams {
  body: ValidatedGenerationRequest;
  event?: H3Event | undefined;
  startTime: number;
  generationId: string;
  ediblePantry: PantryItem[];
  pantry: PantryItem[];
  servings: number;
  equipment: string[];
  strictness: StrictnessLevel;
  cuisineFilter: string;
  allergens: string[];
  customDietaryBlocks?: string[] | undefined;
  targetTier?: TierId | undefined;
  stubTitle: string;
  primaryTitle: string;
  energyLevel: string;
  nightPortions?: Array<{ name: string; amount: string }> | undefined;
  shearsOnlyMode: boolean;
  adaptationContext?: Record<string, unknown> | undefined;
  tierReconstructionContext?: Record<string, unknown> | undefined;
  enrichSingleDish?: boolean | undefined;
  providerLabel?: string | undefined;
}

export function attachFallbackHeaders<T>(
  event: H3Event | undefined,
  startTime: number,
  payload: T,
  providerLabel: string = "deterministic_archetype",
): T {
  const latencyMs = Date.now() - startTime;
  if (event) {
    setResponseHeaders(event, {
      "X-MoodBite-Provider": providerLabel,
      "X-MoodBite-Generation-Cost": "$0.00000",
      "X-MoodBite-Latency-Ms": String(latencyMs),
      "X-MoodBite-Cost-Per-Cook": "$0.0000",
    });
  }
  return payload;
}

export function buildThreeNightPlanFallback(
  pantryItems: PantryItem[],
  servings: number,
  equipment: string[],
  strictness: StrictnessLevel,
  cuisineFilter: string,
  energyLevel: string,
  language: AppLanguage = "en",
  vibeText: string = "",
  allergens: string[] = [],
  customDietaryBlocks: string[] = [],
  vibeAttributes?: VibeAttributes,
  userPreferences?: Partial<UserPreferences>,
  enableRolloverMorph: boolean = false,
) {
  const normalizedTier: TierId =
    energyLevel === "lazy" || energyLevel === "chef" ? energyLevel : "basic";
  return buildDeterministicThreeNightPlan({
    pantryItems,
    vibe: vibeText || "Balanced & Zero-Waste",
    vibeAttributes,
    servings,
    equipment,
    strictness,
    cuisineFilter: cuisineFilter || "Any / Auto",
    energyLevel: normalizedTier,
    language,
    allergens,
    customDietaryBlocks,
    userPreferences,
    enableRolloverMorph,
  });
}

export function executeOfflineFallback(params: OfflineFallbackParams): unknown {
  const {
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
    customDietaryBlocks = [],
    targetTier,
    stubTitle,
    primaryTitle,
    energyLevel,
    nightPortions,
    shearsOnlyMode,
    adaptationContext,
    tierReconstructionContext,
    enrichSingleDish = false,
    providerLabel = "deterministic_archetype",
  } = params;

  const lang = (body.language || "en") as AppLanguage;
  const serverPrefs: Partial<UserPreferences> = {
    shearsOnlyMode,
    ...(body.alwaysAssumeStaples ? { alwaysAssumeStaples: body.alwaysAssumeStaples } : {}),
  };

  const returnPayload = <T>(payload: T) =>
    attachFallbackHeaders(event, startTime, payload, providerLabel);

  if (body.isVoiceExtraction) {
    const rawItems = (body.voiceTranscript || "")
      .replace(/^i('ve| have) got/i, "")
      .replace(/^i have/i, "")
      .split(/,|\band\b|\bplus\b/i)
      .map((s: string) => s.trim())
      .filter((s: string) => s.length > 1)
      .map((name: string) => ({
        name: name.charAt(0).toUpperCase() + name.slice(1),
        confidence: "high" as const,
        category: "Pantry",
      }));
    return returnPayload({
      detectedIngredients:
        rawItems.length > 0
          ? rawItems
          : [
              {
                name: pickLocalized(lang, "Eggs", "Яйца", "Eier"),
                confidence: "high",
                category: "Dairy & Eggs",
              },
            ],
    });
  }

  if (body.isTierReconstruction) {
    return returnPayload(getFallbackTierReconstruction(tierReconstructionContext, lang));
  }

  if (body.isStepAdaptation) {
    const tierId =
      typeof adaptationContext?.["tierId"] === "string" ? adaptationContext["tierId"] : "basic";
    const dish = adaptationContext?.["dish"] as
      { tiers?: Record<string, { steps?: RawStepInput[] }> } | undefined;
    const allSteps = dish?.tiers?.[tierId]?.steps || [];
    const currentStepIdx = Number(adaptationContext?.["currentStepIndex"] ?? 0);
    const remainingSteps = allSteps.slice(currentStepIdx + 1);
    return returnPayload(getFallbackStepAdaptation(remainingSteps, currentStepIdx + 2));
  }

  if (body.isConceptRoulette) {
    const concepts = getFallbackConceptRoulette({
      ...body,
      allergens,
      customDietaryBlocks,
      language: lang,
      userPreferences: serverPrefs,
    }).map((c) => ({
      ...c,
      generationId,
    }));
    return returnPayload({ generationId, concepts });
  }

  if (body.isHydration) {
    const tailoredFallback = getHydrationFallbackForDish(
      stubTitle,
      pantry,
      nightPortions,
      servings,
      equipment,
    );
    const localizedTiers =
      lang === "en"
        ? tailoredFallback
        : {
            ...(tailoredFallback["lazy"]
              ? { lazy: localizeTierData(tailoredFallback["lazy"], lang) }
              : {}),
            ...(tailoredFallback["basic"]
              ? { basic: localizeTierData(tailoredFallback["basic"], lang) }
              : {}),
            ...(tailoredFallback["chef"]
              ? { chef: localizeTierData(tailoredFallback["chef"], lang) }
              : {}),
          };
    return returnPayload({ generationId, tiers: localizedTiers });
  }

  if (body.isAlternates) {
    return returnPayload(
      getFallbackAlternates(
        {
          ...body,
          allergens,
          customDietaryBlocks,
          language: lang,
          userPreferences: serverPrefs,
        },
        primaryTitle,
      ).map((alt) => ({
        ...alt,
        generationId,
        isHydrated: true,
      })),
    );
  }

  if (body.isThreeNightPlan) {
    return returnPayload(
      buildThreeNightPlanFallback(
        ediblePantry,
        servings,
        equipment,
        strictness,
        cuisineFilter,
        energyLevel,
        lang,
        body.vibeText || "",
        allergens,
        customDietaryBlocks,
        body.vibeAttributes,
        serverPrefs,
        Boolean(body.enableRolloverMorph),
      ),
    );
  }

  const fallback = generatePantryAwareFallback(
    pantry,
    servings,
    equipment,
    strictness,
    cuisineFilter,
    [],
    [],
    body.vibeText || "",
    allergens,
    customDietaryBlocks,
    [],
    serverPrefs,
    body.vibeAttributes,
    lang,
  );
  fallback.generationId = generationId;
  if (targetTier && (targetTier === "lazy" || targetTier === "basic" || targetTier === "chef")) {
    (["lazy", "basic", "chef"] as const).forEach((tKey) => {
      if (tKey !== targetTier) {
        fallback.tiers[tKey] = createServerStubTier(
          tKey,
          fallback.title || stubTitle || "Dinner",
          lang,
        );
      }
    });
  }
  fallback.isHydrated = true;
  fallback.hydratedTiers = (["lazy", "basic", "chef"] as const).filter(
    (tKey) => (fallback.tiers?.[tKey]?.steps?.length || 0) > 0,
  );
  const audited = auditAndReconcileDish(
    fallback,
    pantry,
    strictness,
    equipment,
    allergens,
    undefined,
    customDietaryBlocks,
  ).dish;
  const enriched = enrichSingleDish
    ? enrichDishWithParallelismAndSinkLoad(audited, { shearsOnlyMode })
    : audited;
  const finalDish = lang === "en" ? enriched : localizeDishConcept(enriched, lang);
  return returnPayload(finalDish);
}
