import { toast } from "sonner";
import {
  DishConcept,
  GenerationRequestParams,
  TierId,
  TierData,
  CookingStep,
} from "@/lib/moodbite/types";
import { getPreferences } from "./storageService";
import {
  getHydrationFallbackForDish,
  applyOfflineMicroDeltaSwap,
  computeOfflineMicroDelta,
  generateOfflineFallbackWithFlagAsync,
  generateVectorDagDish,
  auditCulinaryPhysicsSanity,
  polishDishWithLocalNanoAi,
} from "@/lib/moodbite/engine";
import { normalizeMissingAccent, normalizeIngredient } from "@/lib/moodbite/pantryPreflightEngine";
import { scaleDishConcept, scaleTier } from "@/lib/moodbite/culinaryScaling";
import { isInedibleOrBizarre } from "@/lib/moodbite/ingredientNormalizer";
import { fetchProtectedApi, readResponseErrorMessage, resolveApiUrl } from "@/lib/apiConfig";
import { getActiveLanguage, getTranslations } from "@/lib/i18n";
import { localizeDishConcept } from "@/lib/i18n/dictionaryHelpers";
import { registerMemoryCacheReset } from "@/lib/moodbite/memoryCacheRegistry";
import {
  validateSingleVesselCompliance,
  type SingleVesselValidationResult,
} from "./singleVesselValidator";
import { normalizeStep, reconcileDishWithPantry } from "./recipeReconciler";
import {
  createStubTier,
  getContrastingAlternates,
  getFallbackAlternates,
  getFallbackRoulette,
  resurrectSavedRecipeToDish,
} from "./offlineDishComposer";

export {
  normalizeMissingAccent,
  normalizeIngredient,
  scaleDishConcept,
  scaleTier,
  applyOfflineMicroDeltaSwap,
  computeOfflineMicroDelta,
  generateVectorDagDish,
  validateSingleVesselCompliance,
  normalizeStep,
  reconcileDishWithPantry,
  createStubTier,
  getContrastingAlternates,
  getFallbackAlternates,
  getFallbackRoulette,
  resurrectSavedRecipeToDish,
  type SingleVesselValidationResult,
};

/**
 * Scales a full recipe concept to target servings using sub-linear culinary physics.
 */
export function scaleDishToServings(dish: DishConcept, targetServings: number): DishConcept {
  return scaleDishConcept(dish, targetServings);
}

const MAX_HYDRATION_CACHE_ENTRIES = 64;
let activeGenerationId: string = "";
let currentAbortController: AbortController | null = null;
const hydrationCache = new Map<string, Partial<DishConcept["tiers"]>>();

registerMemoryCacheReset(() => {
  hydrationCache.clear();
});

function setBoundedHydrationCache(key: string, value: Partial<DishConcept["tiers"]>): void {
  if (hydrationCache.has(key)) {
    hydrationCache.delete(key);
  } else if (hydrationCache.size >= MAX_HYDRATION_CACHE_ENTRIES) {
    const oldest = hydrationCache.keys().next().value;
    if (oldest !== undefined) hydrationCache.delete(oldest);
  }
  hydrationCache.set(key, value);
}

function buildGenerationRequestSignal(timeoutMs: number = 15000): AbortSignal {
  if (currentAbortController && typeof AbortSignal.any === "function") {
    return AbortSignal.any([currentAbortController.signal, AbortSignal.timeout(timeoutMs)]);
  }
  return currentAbortController?.signal || AbortSignal.timeout(timeoutMs);
}

export function getGenerateApiEndpoint(): string {
  return resolveApiUrl("/api/generate");
}

export function getActiveGenerationId(): string {
  return activeGenerationId;
}

export function startNewGenerationSession(): string {
  if (currentAbortController) {
    currentAbortController.abort();
  }
  currentAbortController = new AbortController();
  activeGenerationId = `gen_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  return activeGenerationId;
}

export function cancelActiveGeneration(): void {
  if (currentAbortController) {
    currentAbortController.abort();
    currentAbortController = null;
  }
}

export const config = {
  get useMock(): boolean {
    return false;
  },
  model: "gemini-2.5-flash",
};

export function isRecoverableOutageError(error: unknown): boolean {
  const errName = error instanceof Error ? error.name : "";
  const errMsg = error instanceof Error ? error.message : String(error || "");
  return (
    error instanceof TypeError ||
    errName === "TimeoutError" ||
    /failed to fetch|networkerror|network error|econnrefused|disconnected|offline|timeout|\[(429|5\d{2})\]/i.test(
      errMsg,
    )
  );
}

/**
 * Rapid Concept Roulette: Generates 3 divergent concepts in <1.5s
 */
export async function generateConceptRoulette(
  params: GenerationRequestParams & { pastDishTitles?: string[] },
): Promise<DishConcept[]> {
  const prefs = getPreferences();
  const generationId = params.generationId || startNewGenerationSession();
  const customDietaryBlocks = params.customDietaryBlocks || prefs.customDietaryBlocks || [];
  const cleanPantry = (params.pantry || []).filter(
    (p) => !p.isInedible && !isInedibleOrBizarre(p.name),
  );
  if (cleanPantry.length === 0) {
    throw new Error("Pantry cannot be empty. Please provide at least one edible ingredient.");
  }
  const activeLang = params.language || getActiveLanguage();
  const alwaysAssumeStaples = params.alwaysAssumeStaples ?? prefs.alwaysAssumeStaples;
  const sanitizedParams: GenerationRequestParams = {
    ...params,
    pantry: cleanPantry,
    customDietaryBlocks,
    ...(alwaysAssumeStaples ? { alwaysAssumeStaples } : {}),
    language: activeLang,
  };

  const finalizeRouletteConcepts = (concepts: DishConcept[], localizeAll: boolean) =>
    concepts.map((c, idx) => {
      c.id = c.id || `concept-${idx + 1}`;
      c.generationId = generationId;
      c.isHydrated = c.isHydrated ?? Boolean(c.tiers?.lazy?.steps?.length);
      c.tiers = {
        lazy: c.tiers?.lazy || createStubTier("lazy"),
        basic: c.tiers?.basic || createStubTier("basic"),
        chef: c.tiers?.chef || createStubTier("chef"),
      };
      const reconciled = reconcileDishWithPantry(
        c,
        cleanPantry,
        params.strictness,
        params.equipment,
        params.allergens,
        customDietaryBlocks,
        params.energyLevel,
      );
      const sanity = auditCulinaryPhysicsSanity(reconciled, cleanPantry);
      const safeConcept = sanity.valid
        ? reconciled
        : (() => {
            console.warn(
              "[RecipeService] Roulette concept failed culinary physics sanity, regenerating via Engine 3.0:",
              sanity.violations,
            );
            const regenerated = generateVectorDagDish(
              cleanPantry,
              params.servings || 2,
              params.equipment || ["1 Pan"],
              params.strictness || "staples",
              params.cuisineFilter || "Any / Auto",
              params.pastDishTitles || [],
              [],
              params.vibeText || "",
              params.allergens || [],
              customDietaryBlocks,
              [],
              alwaysAssumeStaples ? { ...prefs, alwaysAssumeStaples } : prefs,
              params.vibeAttributes,
              activeLang,
            );
            regenerated.id = reconciled.id;
            regenerated.generationId = generationId;
            return reconcileDishWithPantry(
              regenerated,
              cleanPantry,
              params.strictness,
              params.equipment,
              params.allergens,
              customDietaryBlocks,
              params.energyLevel,
            );
          })();
      return activeLang !== "en" && (localizeAll || safeConcept.source === "offline_template")
        ? localizeDishConcept(safeConcept, activeLang)
        : safeConcept;
    });

  const effectivePrefs = alwaysAssumeStaples ? { ...prefs, alwaysAssumeStaples } : prefs;
  const isClientOffline =
    prefs.forceOfflineMode === true ||
    (typeof navigator !== "undefined" && navigator.onLine === false);

  if (isClientOffline) {
    return finalizeRouletteConcepts(
      getFallbackRoulette({ ...sanitizedParams, userPreferences: effectivePrefs }),
      true,
    );
  }

  try {
    const response = await fetchProtectedApi(getGenerateApiEndpoint(), {
      method: "POST",
      body: JSON.stringify({
        ...sanitizedParams,
        language: activeLang,
        generationId,
        isConceptRoulette: true,
        forceOfflineMode: prefs.forceOfflineMode,
      }),
      signal: buildGenerationRequestSignal(15000),
    });

    if (!response.ok || response.status === 429) {
      const msg = await readResponseErrorMessage(response);
      throw new Error(`Roulette generation failed [${response.status}]: ${msg}`);
    }

    const data = await response.json();
    const concepts = (data.concepts || []) as DishConcept[];
    if (!concepts || concepts.length === 0) {
      throw new Error("No concepts returned by AI provider");
    }

    return finalizeRouletteConcepts(concepts, false);
  } catch (error: unknown) {
    if (error instanceof Error && error.name === "AbortError") {
      console.log("Roulette generation aborted");
      return [];
    }
    if (isRecoverableOutageError(error)) {
      console.warn(
        "[RecipeService] Cloud roulette request failed or timed out, falling back to local offline concepts:",
        error,
      );
      return finalizeRouletteConcepts(
        getFallbackRoulette({ ...sanitizedParams, userPreferences: effectivePrefs }),
        true,
      );
    }
    console.error("[RecipeService] Error during roulette generation:", error);
    throw error;
  }
}

export async function generateDish(
  params: GenerationRequestParams & { pastDishTitles?: string[] },
): Promise<DishConcept> {
  const prefs = getPreferences();
  const generationId = params.generationId || startNewGenerationSession();
  const customDietaryBlocks = params.customDietaryBlocks || prefs.customDietaryBlocks || [];
  const cleanPantry = (params.pantry || []).filter(
    (p) => !p.isInedible && !isInedibleOrBizarre(p.name),
  );
  if (cleanPantry.length === 0) {
    throw new Error("Pantry cannot be empty. Please provide at least one edible ingredient.");
  }
  const activeTier = params.targetTier || params.energyLevel || "basic";
  const alwaysAssumeStaples = params.alwaysAssumeStaples ?? prefs.alwaysAssumeStaples;
  const effectivePrefs = alwaysAssumeStaples ? { ...prefs, alwaysAssumeStaples } : prefs;
  const activeLang = params.language || getActiveLanguage();
  const sanitizedParams: GenerationRequestParams = {
    ...params,
    pantry: cleanPantry,
    customDietaryBlocks,
    ...(alwaysAssumeStaples ? { alwaysAssumeStaples } : {}),
    targetTier: activeTier,
    energyLevel: params.energyLevel || activeTier,
  };

  const isClientOffline =
    prefs.forceOfflineMode === true ||
    (typeof navigator !== "undefined" && navigator.onLine === false);

  if (isClientOffline) {
    try {
      toast.info(getTranslations().wizard.offlineRecipeGeneratedToast);
    } catch {
      // safe fallback for headless/test environments
    }
    const fallback = await generateOfflineFallbackWithFlagAsync(
      cleanPantry,
      params.servings,
      params.equipment,
      params.strictness,
      params.cuisineFilter || "Any / Auto",
      params.pastDishTitles || [],
      [],
      params.vibeText || "",
      params.allergens || [],
      customDietaryBlocks,
      [],
      effectivePrefs,
      params.vibeAttributes,
      activeLang,
    );
    fallback.generationId = generationId;
    const reconciled = reconcileDishWithPantry(
      fallback,
      cleanPantry,
      params.strictness,
      params.equipment,
      params.allergens,
      customDietaryBlocks,
      params.energyLevel,
    );
    const localized =
      activeLang === "en" ? reconciled : localizeDishConcept(reconciled, activeLang);
    return effectivePrefs.enableLocalAiPolish === true
      ? polishDishWithLocalNanoAi(localized, cleanPantry, {
          enabled: true,
          language: activeLang,
        })
      : localized;
  }

  try {
    const signal =
      currentAbortController && typeof AbortSignal.any === "function"
        ? AbortSignal.any([currentAbortController.signal, AbortSignal.timeout(15000)])
        : currentAbortController?.signal || AbortSignal.timeout(15000);

    const response = await fetchProtectedApi(getGenerateApiEndpoint(), {
      method: "POST",
      body: JSON.stringify({
        ...sanitizedParams,
        language: params.language || getActiveLanguage(),
        generationId,
        isAlternates: false,
        targetTier: activeTier,
        energyLevel: params.energyLevel || activeTier,
        forceOfflineMode: prefs.forceOfflineMode,
      }),
      signal,
    });

    if (!response.ok || response.status === 429) {
      const msg = await readResponseErrorMessage(response);
      throw new Error(`Dish generation failed [${response.status}]: ${msg}`);
    }

    const rawDish = await response.json();
    if (!rawDish || typeof rawDish !== "object") {
      throw new Error("Invalid dish object received from server");
    }
    const dish = rawDish as DishConcept;
    dish.generationId = generationId;
    const reconciled = reconcileDishWithPantry(
      dish,
      cleanPantry,
      params.strictness,
      params.equipment,
      params.allergens,
      customDietaryBlocks,
      params.energyLevel,
    );
    const sanity = auditCulinaryPhysicsSanity(reconciled, cleanPantry);
    if (!sanity.valid) {
      console.warn(
        "[RecipeService] Remote dish failed culinary physics sanity, falling back to Engine 3.0:",
        sanity.violations,
      );
      const fallback = await generateOfflineFallbackWithFlagAsync(
        cleanPantry,
        params.servings,
        params.equipment,
        params.strictness,
        params.cuisineFilter || "Any / Auto",
        params.pastDishTitles || [],
        [],
        params.vibeText || "",
        params.allergens || [],
        customDietaryBlocks,
        [],
        effectivePrefs,
        params.vibeAttributes,
        activeLang,
      );
      fallback.generationId = generationId;
      const safeReconciled = reconcileDishWithPantry(
        fallback,
        cleanPantry,
        params.strictness,
        params.equipment,
        params.allergens,
        customDietaryBlocks,
        params.energyLevel,
      );
      const safeLocalized =
        activeLang === "en" ? safeReconciled : localizeDishConcept(safeReconciled, activeLang);
      return effectivePrefs.enableLocalAiPolish === true
        ? polishDishWithLocalNanoAi(safeLocalized, cleanPantry, {
            enabled: true,
            language: activeLang,
          })
        : safeLocalized;
    }
    return reconciled;
  } catch (error: unknown) {
    if (error instanceof Error && error.name === "AbortError") {
      throw error;
    }
    if (isRecoverableOutageError(error)) {
      console.warn(
        "[RecipeService] Cloud request failed or timed out, falling back to local offline generation:",
        error,
      );
      try {
        toast.info(getTranslations().wizard.offlineRecipeGeneratedToast);
      } catch {
        // safe fallback for headless/test environments
      }
      const fallback = await generateOfflineFallbackWithFlagAsync(
        cleanPantry,
        params.servings,
        params.equipment,
        params.strictness,
        params.cuisineFilter || "Any / Auto",
        params.pastDishTitles || [],
        [],
        params.vibeText || "",
        params.allergens || [],
        customDietaryBlocks,
        [],
        effectivePrefs,
        params.vibeAttributes,
        activeLang,
      );
      fallback.generationId = generationId;
      const reconciled = reconcileDishWithPantry(
        fallback,
        cleanPantry,
        params.strictness,
        params.equipment,
        params.allergens,
        customDietaryBlocks,
        params.energyLevel,
      );
      const localized =
        activeLang === "en" ? reconciled : localizeDishConcept(reconciled, activeLang);
      return effectivePrefs.enableLocalAiPolish === true
        ? polishDishWithLocalNanoAi(localized, cleanPantry, {
            enabled: true,
            language: activeLang,
          })
        : localized;
    }

    console.error("[RecipeService] Error during generation:", error);
    throw error;
  }
}

export async function generateAlternates(
  params: GenerationRequestParams & { pastDishTitles?: string[] },
  primaryTitle: string,
): Promise<DishConcept[]> {
  const prefs = getPreferences();
  const generationId = params.generationId || activeGenerationId || startNewGenerationSession();
  const customDietaryBlocks = params.customDietaryBlocks || prefs.customDietaryBlocks || [];
  const activeLang = params.language || getActiveLanguage();
  const cleanPantry = (params.pantry || []).filter(
    (p) => !p.isInedible && !isInedibleOrBizarre(p.name),
  );
  if (cleanPantry.length === 0) {
    throw new Error("Pantry cannot be empty. Please provide at least one edible ingredient.");
  }
  const alwaysAssumeStaples = params.alwaysAssumeStaples ?? prefs.alwaysAssumeStaples;
  const sanitizedParams: GenerationRequestParams = {
    ...params,
    pantry: cleanPantry,
    customDietaryBlocks,
    ...(alwaysAssumeStaples ? { alwaysAssumeStaples } : {}),
    language: activeLang,
  };

  const reconcileAndLocalizeAlternates = (list: DishConcept[], forceLocalize: boolean) =>
    list.map((alt) => {
      alt.generationId = generationId;
      alt.isHydrated = alt.isHydrated ?? false;
      alt.tiers = {
        lazy: alt.tiers?.lazy || createStubTier("lazy"),
        basic: alt.tiers?.basic || createStubTier("basic"),
        chef: alt.tiers?.chef || createStubTier("chef"),
      };
      const reconciled = reconcileDishWithPantry(
        alt,
        cleanPantry,
        params.strictness,
        params.equipment,
        params.allergens,
        customDietaryBlocks,
        params.energyLevel,
      );
      return activeLang !== "en" && (forceLocalize || reconciled.source === "offline_template")
        ? localizeDishConcept(reconciled, activeLang)
        : reconciled;
    });

  const effectivePrefs = alwaysAssumeStaples ? { ...prefs, alwaysAssumeStaples } : prefs;
  const isClientOffline =
    prefs.forceOfflineMode === true ||
    (typeof navigator !== "undefined" && navigator.onLine === false);

  if (isClientOffline) {
    try {
      toast.info(getTranslations().wizard.offlineAlternatesGeneratedToast);
    } catch {
      // safe fallback for headless/test environments
    }
    return reconcileAndLocalizeAlternates(
      getContrastingAlternates(
        { ...sanitizedParams, userPreferences: effectivePrefs },
        primaryTitle,
        generationId,
      ),
      true,
    );
  }

  try {
    const signal =
      currentAbortController && typeof AbortSignal.any === "function"
        ? AbortSignal.any([currentAbortController.signal, AbortSignal.timeout(15000)])
        : currentAbortController?.signal || AbortSignal.timeout(15000);

    const response = await fetchProtectedApi(getGenerateApiEndpoint(), {
      method: "POST",
      body: JSON.stringify({
        ...sanitizedParams,
        language: activeLang,
        generationId,
        isAlternates: true,
        primaryTitle,
        forceOfflineMode: prefs.forceOfflineMode,
      }),
      signal,
    });

    if (!response.ok || response.status === 429) {
      const msg = await readResponseErrorMessage(response);
      throw new Error(`Alternates generation failed [${response.status}]: ${msg}`);
    }

    const rawData = await response.json();
    const alternatesList: DishConcept[] = Array.isArray(rawData)
      ? rawData
      : rawData?.alternates || rawData?.concepts || rawData?.dishes || rawData?.recipes || [];

    if (alternatesList.length === 0) {
      throw new Error("No alternates returned by AI provider");
    }

    return reconcileAndLocalizeAlternates(
      alternatesList.filter((alt): alt is DishConcept => Boolean(alt && typeof alt === "object")),
      false,
    );
  } catch (error: unknown) {
    const errName = error instanceof Error ? error.name : "";
    if (errName === "AbortError") return [];

    if (isRecoverableOutageError(error)) {
      console.warn(
        "[RecipeService] Cloud request failed during alternates generation, falling back to local offline generation:",
        error,
      );
      try {
        toast.info(getTranslations().wizard.offlineAlternatesGeneratedToast);
      } catch {
        // safe fallback for headless/test environments
      }
      return reconcileAndLocalizeAlternates(
        getContrastingAlternates(
          { ...sanitizedParams, userPreferences: effectivePrefs },
          primaryTitle,
          generationId,
        ),
        true,
      );
    }

    console.error("[RecipeService] Error during alternate generation:", error);
    throw error;
  }
}

/**
 * JIT Progressive Tier Hydration: Hydrates specific tier or all tiers for a concept stub.
 */
export async function expandDishTiers(
  stub: DishConcept,
  params: GenerationRequestParams,
  targetTier?: TierId,
): Promise<DishConcept> {
  const prefs = getPreferences();
  const sessionGenId = stub.generationId || activeGenerationId;
  const activeLang = params.language || getActiveLanguage();
  const sortedEquip = [...(params.equipment || [])].sort().join(",");
  const cacheKey = `${sessionGenId || "anon"}|${stub.id || stub.title}|${targetTier || "all"}|${activeLang}|${params.servings || 2}|${sortedEquip}`;

  const customDietaryBlocks = params.customDietaryBlocks || prefs.customDietaryBlocks || [];
  const cleanPantry = (params.pantry || []).filter(
    (p) => !p.isInedible && !isInedibleOrBizarre(p.name),
  );
  const alwaysAssumeStaples = params.alwaysAssumeStaples ?? prefs.alwaysAssumeStaples;
  const sanitizedParams: GenerationRequestParams = {
    ...params,
    pantry: cleanPantry,
    customDietaryBlocks,
    ...(alwaysAssumeStaples ? { alwaysAssumeStaples } : {}),
  };

  if (hydrationCache.has(cacheKey)) {
    stub.tiers = { ...stub.tiers, ...hydrationCache.get(cacheKey) };
    stub.isHydrated = true;
    const reconciled = reconcileDishWithPantry(
      stub,
      cleanPantry,
      params.strictness,
      params.equipment,
      params.allergens,
      customDietaryBlocks,
      params.energyLevel,
    );
    const sanity = auditCulinaryPhysicsSanity(reconciled, cleanPantry);
    if (!sanity.valid) {
      console.warn(
        "[RecipeService] Hydrated remote tiers failed culinary physics sanity, applying Engine 3.0 fallback:",
        sanity.violations,
      );
      const fallbackTiers = getHydrationFallbackForDish(
        stub.title,
        cleanPantry,
        undefined,
        params.servings,
        params.equipment,
      );
      stub.tiers = {
        lazy: fallbackTiers["lazy"] || createStubTier("lazy"),
        basic: fallbackTiers["basic"] || createStubTier("basic"),
        chef: fallbackTiers["chef"] || createStubTier("chef"),
      };
      const safeReconciled = reconcileDishWithPantry(
        stub,
        cleanPantry,
        params.strictness,
        params.equipment,
        params.allergens,
        customDietaryBlocks,
        params.energyLevel,
      );
      return activeLang === "en" ? safeReconciled : localizeDishConcept(safeReconciled, activeLang);
    }
    return reconciled;
  }

  try {
    const signal = buildGenerationRequestSignal(15000);

    const response = await fetchProtectedApi(getGenerateApiEndpoint(), {
      method: "POST",
      body: JSON.stringify({
        ...sanitizedParams,
        language: activeLang,
        generationId: sessionGenId,
        isHydration: true,
        stubTitle: stub.title,
        targetTier,
        forceOfflineMode: prefs.forceOfflineMode,
      }),
      signal,
    });

    if (!response.ok || response.status === 429) {
      const msg = await readResponseErrorMessage(response);
      throw new Error(`Hydration failed [${response.status}]: ${msg}`);
    }

    const result = await response.json();

    if (result.generationId && sessionGenId && result.generationId !== sessionGenId) {
      console.warn("Discarding stale hydration response from past generation session.");
      return stub;
    }

    if (result.tiers) {
      stub.tiers = {
        lazy: result.tiers.lazy || stub.tiers?.lazy || createStubTier("lazy"),
        basic: result.tiers.basic || stub.tiers?.basic || createStubTier("basic"),
        chef: result.tiers.chef || stub.tiers?.chef || createStubTier("chef"),
      };
      setBoundedHydrationCache(cacheKey, result.tiers);

      if (!stub.hydratedTiers) stub.hydratedTiers = [];
      Object.keys(result.tiers).forEach((k) => {
        if (!stub.hydratedTiers!.includes(k as TierId)) {
          stub.hydratedTiers!.push(k as TierId);
        }
      });
    }
    stub.isHydrated = true;
    const reconciled = reconcileDishWithPantry(
      stub,
      cleanPantry,
      params.strictness,
      params.equipment,
      params.allergens,
      customDietaryBlocks,
      params.energyLevel,
    );
    const sanity = auditCulinaryPhysicsSanity(reconciled, cleanPantry);
    if (!sanity.valid) {
      console.warn(
        "[RecipeService] Hydrated remote tiers failed culinary physics sanity, applying Engine 3.0 fallback:",
        sanity.violations,
      );
      const fallbackTiers = getHydrationFallbackForDish(
        stub.title,
        cleanPantry,
        undefined,
        params.servings,
        params.equipment,
      );
      stub.tiers = {
        lazy: fallbackTiers["lazy"] || createStubTier("lazy"),
        basic: fallbackTiers["basic"] || createStubTier("basic"),
        chef: fallbackTiers["chef"] || createStubTier("chef"),
      };
      const safeReconciled = reconcileDishWithPantry(
        stub,
        cleanPantry,
        params.strictness,
        params.equipment,
        params.allergens,
        customDietaryBlocks,
        params.energyLevel,
      );
      return activeLang === "en" ? safeReconciled : localizeDishConcept(safeReconciled, activeLang);
    }
    return reconciled;
  } catch (error: unknown) {
    if (
      error instanceof Error &&
      error.name === "AbortError" &&
      currentAbortController?.signal?.aborted
    ) {
      return stub;
    }
    console.warn(
      "[RecipeService] Hydration network/server error, applying offline tier fallback:",
      error,
    );
    const fallbackTiers = getHydrationFallbackForDish(
      stub.title,
      cleanPantry,
      undefined,
      params.servings,
      params.equipment,
    );
    const existingTier = targetTier ? stub.tiers?.[targetTier] : undefined;
    const hasExistingCraftedTier =
      existingTier &&
      Array.isArray(existingTier.steps) &&
      existingTier.steps.length >= 3 &&
      !existingTier.steps[0]?.instruction?.startsWith("Mise en place: finely dice");

    stub.tiers = {
      lazy:
        targetTier === "lazy" || !targetTier
          ? hasExistingCraftedTier && targetTier === "lazy"
            ? stub.tiers!.lazy
            : fallbackTiers["lazy"] || createStubTier("lazy")
          : stub.tiers?.lazy || createStubTier("lazy"),
      basic:
        targetTier === "basic" || !targetTier
          ? hasExistingCraftedTier && targetTier === "basic"
            ? stub.tiers!.basic
            : fallbackTiers["basic"] || createStubTier("basic")
          : stub.tiers?.basic || createStubTier("basic"),
      chef:
        targetTier === "chef" || !targetTier
          ? hasExistingCraftedTier && targetTier === "chef"
            ? stub.tiers!.chef
            : fallbackTiers["chef"] || createStubTier("chef")
          : stub.tiers?.chef || createStubTier("chef"),
    };
    stub.isHydrated = true;
    const reconciled = reconcileDishWithPantry(
      stub,
      cleanPantry,
      params.strictness,
      params.equipment,
      params.allergens,
      customDietaryBlocks,
      params.energyLevel,
    );
    const activeLang = params.language || getActiveLanguage();
    return activeLang === "en" ? reconciled : localizeDishConcept(reconciled, activeLang);
  }
}

export async function adaptRemainingStepsWithAI(
  dish: DishConcept,
  tierId: TierId | string,
  currentStepIndex: number,
  recoveryStepInstruction: string,
  symptomDescription: string = "Kitchen recovery remedy",
): Promise<CookingStep[]> {
  const payload = {
    isStepAdaptation: true,
    language: getActiveLanguage(),
    adaptationContext: {
      dish,
      tierId,
      currentStepIndex,
      recoveryStepInstruction,
      symptomDescription,
    },
  };

  try {
    const response = await fetchProtectedApi(getGenerateApiEndpoint(), {
      method: "POST",
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(`API returned ${response.status}`);
    }

    const data = await response.json();
    if (Array.isArray(data?.adaptedSteps) && data.adaptedSteps.length > 0) {
      return data.adaptedSteps;
    }
  } catch (err) {
    console.warn("Step adaptation fallback triggered:", err);
  }

  const tier = (dish.tiers as Record<string, TierData | undefined> | undefined)?.[tierId];
  const allSteps: CookingStep[] = tier?.steps || [];
  const remaining = allSteps.slice(currentStepIndex + 1);
  return remaining.map((s, idx) => ({
    ...s,
    stepNumber: currentStepIndex + 2 + idx,
  }));
}

export interface TierReconstructionParams {
  dish: DishConcept;
  activeTier: TierData;
  targetTier: TierId;
  currentStepIndex: number;
  completedSteps: CookingStep[];
  currentStep: CookingStep;
  remainingSteps: CookingStep[];
}

export interface TierReconstructionResult {
  reconstructedSteps: CookingStep[];
  timeAdjustmentMinutes?: number;
  summary?: string;
  source: "ai" | "fallback";
}

export async function reconstructRemainingStepsWithAI(
  params: TierReconstructionParams,
): Promise<TierReconstructionResult> {
  const payload = {
    isTierReconstruction: true,
    language: getActiveLanguage(),
    tierReconstructionContext: {
      dishTitle: params.dish?.title || "Current Dish",
      archetype: params.dish?.archetype || "Main",
      keyFlavorAnchor: params.dish?.keyFlavorAnchor,
      activeTier: params.activeTier.id,
      targetTier: params.targetTier,
      currentStepIndex: params.currentStepIndex,
      completedSteps: params.completedSteps.map((s) => ({
        stepNumber: s.stepNumber,
        instruction: s.instruction,
        timerSeconds: s.timerSeconds,
      })),
      currentStep: {
        stepNumber: params.currentStep.stepNumber,
        instruction: params.currentStep.instruction,
        timerSeconds: params.currentStep.timerSeconds,
      },
      remainingSteps: params.remainingSteps.map((s) => ({
        stepNumber: s.stepNumber,
        instruction: s.instruction,
        timerSeconds: s.timerSeconds,
      })),
      safetyGates: (params.activeTier.steps || [])
        .filter((s) => s.safetyGate)
        .map((s) => s.safetyGate),
    },
  };

  try {
    const response = await fetchProtectedApi(getGenerateApiEndpoint(), {
      method: "POST",
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(`API returned ${response.status}`);
    }

    const data = await response.json();
    if (Array.isArray(data?.reconstructedSteps) && data.reconstructedSteps.length > 0) {
      return {
        reconstructedSteps: data.reconstructedSteps,
        timeAdjustmentMinutes:
          typeof data.timeAdjustmentMinutes === "number" ? data.timeAdjustmentMinutes : 0,
        summary: data.summary,
        source: "ai",
      };
    }
  } catch (err) {
    console.warn("AI tier step reconstruction failed, using local rule engine:", err);
  }

  const startIdx = params.currentStepIndex + 1;
  const fallbackSteps: CookingStep[] = [
    {
      ...params.currentStep,
      stepNumber: startIdx,
      instruction:
        params.targetTier === "lazy"
          ? `${params.currentStep.instruction.replace(/separate (pot|pan|vessel)/gi, "active skillet")} Keep everything in your single active skillet over medium heat.`
          : params.currentStep.instruction,
    },
    ...params.remainingSteps.map((s, idx) => ({
      ...s,
      stepNumber: startIdx + 1 + idx,
      instruction:
        params.targetTier === "lazy"
          ? `In the same pan, ${s.instruction.toLowerCase().replace(/boil in a separate pot/gi, "simmer together in the pan")}`
          : s.instruction,
    })),
  ];

  return {
    reconstructedSteps: fallbackSteps,
    timeAdjustmentMinutes: params.targetTier === "lazy" ? -6 : params.targetTier === "chef" ? 6 : 0,
    summary: `Adapted to ${params.targetTier.toUpperCase()} using local culinary safety engine.`,
    source: "fallback",
  };
}
