/**
 * Fridge Depletion & 3-Night Planning Service
 * Manages coordinated multi-night recipe generation, local persistence,
 * and night-by-night cooking progress.
 */
import type { PantryItem, DishConcept, TierId } from "@/lib/moodbite/types";
import type { ThreeNightPlan, PlannedNight } from "@/lib/moodbite/fridgePlanTypes";
import { fetchProtectedApi, readResponseErrorMessage, resolveApiUrl } from "@/lib/apiConfig";
import { BYOK_CLIENT_TIMEOUT_MS, isByokActive } from "@/lib/moodbite/byokConfig";
import { getActiveLanguage } from "@/lib/i18n";
import { getPreferences } from "./storageService";
import {
  alignTierIngredientsWithPortions,
  buildDeterministicThreeNightPlan,
  generateOfflineFallbackWithFlag as generatePantryAwareFallback,
} from "@/lib/moodbite/engine";
import { isIngredientMatch } from "@/lib/moodbite/ingredientMatcher";
import { PLAN_HISTORY_KEY, fridgePlanStorage } from "./fridgePlanStorage";

export { PLAN_HISTORY_KEY, alignTierIngredientsWithPortions };

export function getFallbackThreeNightPlan(
  pantryItems: PantryItem[],
  vibe: string,
  servings = 2,
  equipment: string[] = ["Stovetop"],
  energyLevel: TierId = "lazy",
  enableRolloverMorph = false,
): ThreeNightPlan {
  const prefs = getPreferences();
  return buildDeterministicThreeNightPlan({
    pantryItems,
    vibe,
    servings,
    equipment,
    strictness: "staples",
    cuisineFilter: "Any / Auto",
    energyLevel,
    language: getActiveLanguage(),
    allergens: prefs.excludedAllergens || [],
    customDietaryBlocks: prefs.customDietaryBlocks || [],
    userPreferences: prefs,
    enableRolloverMorph,
  });
}

interface RawPortionPayload {
  name?: string;
  item?: string;
  amount?: string;
  portion?: string;
}

interface RawNightPayload {
  title?: string;
  subtitle?: string;
  timeMinutes?: number;
  archetype?: string;
  rolloverNote?: string;
  ingredientsUsed?: unknown[];
  portionDetails?: RawPortionPayload[];
  dish?: DishConcept & { ingredients?: Array<{ name?: string } | string> };
}

interface RawPlanPayload {
  id?: string;
  source?: string;
  fallback?: boolean;
  energyLevel?: TierId;
  equipment?: string[];
  perishablesExhausted?: string[];
  depletionPercent?: number;
  nights?: RawNightPayload[];
  plan?: { nights?: RawNightPayload[] };
  days?: RawNightPayload[];
  meals?: RawNightPayload[];
}

export function buildPlanFromPayload(
  data: RawPlanPayload | RawNightPayload[] | null | undefined,
  pantryItems: PantryItem[],
  vibe: string,
  servings = 2,
  energyLevel: TierId = "lazy",
  equipment: string[] = ["Stovetop"],
): ThreeNightPlan {
  const payloadObj = Array.isArray(data) ? null : data;
  let rawNights: RawNightPayload[] = [];
  if (Array.isArray(payloadObj?.nights)) rawNights = payloadObj.nights;
  else if (Array.isArray(payloadObj?.plan?.nights)) rawNights = payloadObj.plan.nights;
  else if (Array.isArray(payloadObj?.days)) rawNights = payloadObj.days;
  else if (Array.isArray(payloadObj?.meals)) rawNights = payloadObj.meals;
  else if (Array.isArray(data)) rawNights = data;

  if (rawNights.length < 3) {
    throw new Error("Invalid 3-night payload structure from API");
  }

  const pantryNames = pantryItems.map((p) => p.name).filter(Boolean);

  return {
    id: payloadObj?.id || `plan_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    source: (payloadObj?.source ||
      (payloadObj?.fallback ? "offline_template" : undefined)) as ThreeNightPlan["source"],
    createdAt: new Date().toISOString(),
    pantryItemsSnapshot: pantryItems,
    vibe,
    energyLevel: payloadObj?.energyLevel || energyLevel,
    equipment:
      Array.isArray(payloadObj?.equipment) && payloadObj.equipment.length > 0
        ? payloadObj.equipment
        : equipment,
    nights: rawNights.slice(0, 3).map((n: RawNightPayload, idx: number) => {
      const nightNum = (idx + 1) as 1 | 2 | 3;
      const title = String(n.title || n.dish?.title || `Night ${nightNum} Dinner`).trim();
      const subtitle = String(
        n.subtitle || n.dish?.subtitle || "A zero-waste weeknight dinner.",
      ).trim();
      const timeMinutes = Number(n.timeMinutes) || n.dish?.tiers?.basic?.timeMinutes || 20;
      const archetype = String(
        n.archetype ||
          n.dish?.archetype ||
          (idx === 0 ? "glazed-skillet" : idx === 1 ? "grain-bowl" : "crispy-hash"),
      ).trim();
      const rolloverNote = String(
        n.rolloverNote ||
          `Cook tonight's dinner; save remaining for Night ${nightNum < 3 ? nightNum + 1 : "leftovers"}.`,
      ).trim();
      const ingredientsUsed = Array.isArray(n.ingredientsUsed)
        ? n.ingredientsUsed.map((i) => String(i))
        : Array.isArray(n.dish?.ingredients)
          ? n.dish.ingredients.map((i) => (typeof i === "string" ? i : i.name || String(i)))
          : pantryNames.slice(0, 3);

      let portionDetails: Array<{ name: string; amount: string }> | undefined = undefined;
      if (Array.isArray(n.portionDetails) && n.portionDetails.length > 0) {
        const cleaned = n.portionDetails
          .map((p: RawPortionPayload) => {
            const name = String(p?.name || p?.item || "").trim();
            const amount = String(p?.amount || p?.portion || "").trim();
            return name && amount ? { name, amount } : null;
          })
          .filter((x): x is { name: string; amount: string } => Boolean(x));
        if (cleaned.length > 0) {
          portionDetails = cleaned;
        }
      } else if (Array.isArray(n.ingredientsUsed)) {
        const parsedFromStrings: Array<{ name: string; amount: string }> = [];
        for (const item of n.ingredientsUsed) {
          if (typeof item === "string") {
            const match = item.match(
              /^(.+?)\s*[:(-]\s*([0-9]+(?:\.[0-9]+)?\s*[a-zA-Z]+|[0-9]+\s*(?:cloves?|pieces?|slices?|cans?|tbsp|tsp|cups?))\s*\)?$/i,
            );
            if (match && match[1] && match[2]) {
              parsedFromStrings.push({ name: match[1].trim(), amount: match[2].trim() });
            }
          }
        }
        if (parsedFromStrings.length > 0) {
          portionDetails = parsedFromStrings;
        }
      }

      const getPortionAmountFor = (name: string): string => {
        if (!portionDetails) return "To taste";
        const found = portionDetails.find((p) => isIngredientMatch(p.name, name));
        return found?.amount || "To taste";
      };

      const rawDishObj = (n.dish || {
        id: `dish_plan_${nightNum}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title,
        subtitle,
        description: subtitle,
        timeMinutes,
        archetype,
        servings,
        vibeTags: [vibe || "Zero-Waste", archetype],
        isHydrated: false,
        tiers: {
          lazy: {
            id: "lazy",
            title: `${title} (Quick)`,
            timeMinutes: Math.max(12, timeMinutes - 5),
            ingredients: ingredientsUsed.map((name: string) => ({
              name,
              amount: getPortionAmountFor(name),
            })),
            steps: [
              {
                stepNumber: 1,
                instruction: `Prep ${ingredientsUsed.slice(0, 2).join(" and ") || "ingredients"}.`,
              },
              {
                stepNumber: 2,
                instruction: `Cook in skillet over medium heat for ${Math.max(10, timeMinutes - 5)} minutes.`,
              },
              { stepNumber: 3, instruction: "Season to taste and serve immediately." },
            ],
          },
          basic: {
            id: "basic",
            title,
            timeMinutes,
            ingredients: ingredientsUsed.map((name: string) => ({
              name,
              amount: getPortionAmountFor(name),
            })),
            steps: [
              {
                stepNumber: 1,
                instruction: `Portion and prep ${ingredientsUsed.join(", ") || "ingredients"}.`,
              },
              {
                stepNumber: 2,
                instruction: `Heat pan and cook aromatics and main items, about ${Math.floor(timeMinutes * 0.6)} minutes.`,
              },
              {
                stepNumber: 3,
                instruction: "Combine remaining ingredients, reduce sauce, and adjust seasoning.",
              },
              { stepNumber: 4, instruction: "Plate hot and garnish." },
            ],
          },
          chef: {
            id: "chef",
            title: `${title} (Elevated)`,
            timeMinutes: timeMinutes + 10,
            ingredients: ingredientsUsed.map((name: string) => ({
              name,
              amount: getPortionAmountFor(name),
            })),
            steps: [
              {
                stepNumber: 1,
                instruction: `Mise en place: prep ${ingredientsUsed.join(", ") || "ingredients"}.`,
              },
              {
                stepNumber: 2,
                instruction: "Build deep fond in pan and balance heat transitions.",
              },
              {
                stepNumber: 3,
                instruction: "Incorporate aromatics, baste, and adjust acid and seasoning.",
              },
              {
                stepNumber: 4,
                instruction: "Rest protein if applicable, then plate with visual contrast.",
              },
            ],
          },
        },
      }) as unknown as DishConcept;

      const dishObj = alignTierIngredientsWithPortions(rawDishObj, portionDetails);

      return {
        nightNumber: nightNum,
        dish: dishObj,
        timeMinutes,
        archetype,
        rolloverNote,
        ingredientsUsed,
        ...(portionDetails && portionDetails.length > 0 ? { portionDetails } : {}),
        isCompleted: false,
      };
    }),
    perishablesExhausted: Array.isArray(payloadObj?.perishablesExhausted)
      ? payloadObj.perishablesExhausted
      : pantryNames,
    depletionPercent:
      typeof payloadObj?.depletionPercent === "number" ? payloadObj.depletionPercent : 100,
    activeNightIndex: 0,
    status: "in_progress",
  };
}

export const fridgePlanService = {
  getFallbackThreeNightPlan,

  /**
   * Generates a 3-night fridge depletion arc coordinating 3 weeknight meals.
   */
  async generateThreeNightPlan(
    pantryItems: PantryItem[],
    vibe = "Balanced & Zero-Waste",
    servings = 2,
    equipment: string[] = ["Stovetop"],
    energyLevel: TierId = "lazy",
    enableRolloverMorph = false,
  ): Promise<ThreeNightPlan> {
    const prefs = getPreferences();
    const allergens = prefs.excludedAllergens || [];
    const customDietaryBlocks = prefs.customDietaryBlocks || [];
    const isClientOffline =
      prefs.forceOfflineMode === true ||
      (typeof navigator !== "undefined" && navigator.onLine === false);
    const endpoint = resolveApiUrl("/api/generate");

    const executeRequest = async (timeoutMs: number) => {
      const response = await fetchProtectedApi(endpoint, {
        method: "POST",
        signal: AbortSignal.timeout(timeoutMs),
        body: JSON.stringify({
          pantry: pantryItems,
          vibeText: vibe,
          servings,
          equipment,
          energyLevel,
          allergens,
          customDietaryBlocks,
          language: getActiveLanguage(),
          isThreeNightPlan: true,
          enableRolloverMorph,
        }),
      });

      if (!response.ok) {
        const msg = await readResponseErrorMessage(response);
        throw new Error(msg);
      }

      const data = await response.json();
      return buildPlanFromPayload(data, pantryItems, vibe, servings, energyLevel, equipment);
    };

    const activatePlan = (newPlan: ThreeNightPlan) => {
      const existing = this.getActivePlan();
      if (existing && existing.id !== newPlan.id) {
        if (existing.status === "in_progress") {
          existing.status = "archived";
          existing.archivedAt = new Date().toISOString();
        }
        this.savePlanToHistory(existing);
      }
      this.saveActivePlan(newPlan);
      return newPlan;
    };

    if (isClientOffline) {
      const offlinePlan = getFallbackThreeNightPlan(
        pantryItems,
        vibe,
        servings,
        equipment,
        energyLevel,
        enableRolloverMorph,
      );
      return activatePlan(offlinePlan);
    }

    try {
      const plan = await executeRequest(55000);
      activatePlan(plan);
      // Pre-hydrate cooking steps for Night 1 in the background for zero-delay cooking launch
      void this.hydrateNightDish(plan.id, 1);
      return plan;
    } catch (firstErr: unknown) {
      console.warn(
        "[FridgePlanService] Backend API request failed. Gracefully generating pantry-aware 3-night arc fallback:",
        firstErr,
      );
      const fallbackPlan = getFallbackThreeNightPlan(
        pantryItems,
        vibe,
        servings,
        equipment,
        energyLevel,
        enableRolloverMorph,
      );
      activatePlan(fallbackPlan);
      return fallbackPlan;
    }
  },

  /**
   * Pre-hydrates or on-demand hydrates full chef cooking steps for a planned night.
   */
  async hydrateNightDish(planId: string, nightNumber: 1 | 2 | 3): Promise<DishConcept | null> {
    const plan = this.getActivePlan();
    if (!plan || plan.id !== planId) return null;

    const night = plan.nights.find((n) => n.nightNumber === nightNumber);
    if (!night) return null;

    const targetTier = (plan.energyLevel || "basic") as TierId;
    if (night.dish.isHydrated && (night.dish.tiers?.[targetTier]?.steps?.length || 0) > 4) {
      return night.dish;
    }

    const prefs = getPreferences();
    const allergens = prefs.excludedAllergens || [];
    const customDietaryBlocks = prefs.customDietaryBlocks || [];
    const isClientOffline =
      prefs.forceOfflineMode === true ||
      (typeof navigator !== "undefined" && navigator.onLine === false);

    const nightPantry: PantryItem[] = plan.pantryItemsSnapshot.map((item) => {
      const match = night.portionDetails?.find((p) => isIngredientMatch(p.name, item.name));
      return {
        ...item,
        amount: match?.amount || item.amount,
      };
    });

    const planEquipment =
      plan.equipment && plan.equipment.length > 0 ? plan.equipment : ["Stovetop"];
    const commitHydratedTiers = (
      incomingTiers: Partial<DishConcept["tiers"]> | Record<string, unknown>,
    ): DishConcept | null => {
      // Re-read the latest plan from storage so concurrent night completions/replans/archives are never clobbered
      const latestPlan = this.getActivePlan();
      if (!latestPlan || latestPlan.id !== planId || latestPlan.status === "archived") {
        return null;
      }
      const latestNight = latestPlan.nights.find((n) => n.nightNumber === nightNumber);
      if (!latestNight) return null;

      latestNight.dish.tiers = {
        ...latestNight.dish.tiers,
        ...(incomingTiers as Partial<DishConcept["tiers"]>),
      } as DishConcept["tiers"];
      alignTierIngredientsWithPortions(latestNight.dish, latestNight.portionDetails);
      latestNight.dish.isHydrated = true;
      this.saveActivePlan(latestPlan);
      return latestNight.dish;
    };

    const endpoint = resolveApiUrl("/api/generate");
    let apiError: string | null = null;

    if (!isClientOffline) {
      try {
        const response = await fetchProtectedApi(endpoint, {
          method: "POST",
          signal: AbortSignal.timeout(30000),
          body: JSON.stringify({
            pantry: nightPantry,
            vibeText: `${plan.vibe || "Zero-Waste"} (${night.dish.title})`,
            servings: night.dish.servings || 2,
            equipment: planEquipment,
            targetTier,
            allergens,
            customDietaryBlocks,
            isHydration: true,
            language: getActiveLanguage(),
            stubTitle: night.dish.title,
            nightPortions: night.portionDetails,
            nightNumber: night.nightNumber,
          }),
        });

        if (response.ok) {
          const data = await response.json();
          if (
            data?.tiers &&
            (data.tiers.basic ||
              data.tiers.lazy ||
              data.tiers.chef ||
              (data.tiers as Record<string, unknown>)[targetTier])
          ) {
            return commitHydratedTiers(data.tiers) || night.dish;
          }
        } else {
          apiError = await readResponseErrorMessage(response);
        }
      } catch (e: unknown) {
        apiError = e instanceof Error ? e.message : String(e);
        console.warn(`[FridgePlanService] Failed to hydrate Night ${nightNumber} via API:`, e);
      }
    } else {
      apiError = "offline_mode";
    }

    console.warn(
      `[FridgePlanService] Live hydration unavailable for Night ${nightNumber} ("${night.dish.title}"). API: [${apiError || "unresponsive"}]. Using pantry-aware fallback cooking steps.`,
    );
    const { getHydrationFallbackForDish } = await import("@/lib/moodbite/engine");
    const fallbackTiers = getHydrationFallbackForDish(
      night.dish.title,
      nightPantry,
      night.portionDetails,
      night.dish.servings || 2,
      planEquipment,
    );
    if (fallbackTiers) {
      return (
        commitHydratedTiers(fallbackTiers as unknown as Partial<DishConcept["tiers"]>) || night.dish
      );
    }

    return night.dish;
  },

  ...fridgePlanStorage,

  /**
   * Re-plans a specific night using only current surviving pantry inventory.
   */
  async replanNight(
    nightNumber: 1 | 2 | 3,
    currentPantry: PantryItem[],
    vibe = "Balanced & Zero-Waste",
    servings = 2,
    equipment?: string[],
  ): Promise<ThreeNightPlan | null> {
    const current = this.getActivePlan();
    if (!current) return null;

    const targetIndex = current.nights.findIndex((n) => n.nightNumber === nightNumber);
    if (targetIndex === -1) return null;

    const planEquipment =
      equipment && equipment.length > 0 && equipment[0] !== "Stovetop"
        ? equipment
        : current.equipment?.length
          ? current.equipment
          : equipment || ["Stovetop"];
    const planEnergyTier = current.energyLevel || "basic";
    const prefs = getPreferences();
    const allergens = prefs.excludedAllergens || [];
    const customDietaryBlocks = prefs.customDietaryBlocks || [];
    const isClientOffline =
      prefs.forceOfflineMode === true ||
      (typeof navigator !== "undefined" && navigator.onLine === false);

    // Avoid duplicating titles, flavor profiles, or archetypes of other nights
    const otherNights = current.nights.filter(
      (n) => n.nightNumber !== nightNumber && n.dish?.title,
    );
    const otherTitles = otherNights.map((n) => n.dish.title);
    const otherFlavors = otherNights.map((n) => n.dish.flavorProfile || "").filter(Boolean);
    const otherArchetypes = otherNights
      .map((n) => n.archetype || n.dish.archetype || "")
      .filter(Boolean);

    // Attempt AI generation via OpenRouter API with 10s timeout, falling back gracefully
    let newDish: DishConcept | null = null;
    if (!isClientOffline) {
      const endpoint = resolveApiUrl("/api/generate");
      try {
        const response = await fetchProtectedApi(endpoint, {
          method: "POST",
          signal: AbortSignal.timeout(isByokActive() ? BYOK_CLIENT_TIMEOUT_MS : 10000),
          body: JSON.stringify({
            pantry: currentPantry,
            vibeText: vibe || current.vibe || "Balanced & Zero-Waste",
            servings,
            equipment: planEquipment,
            energyLevel: planEnergyTier,
            targetTier: planEnergyTier,
            allergens,
            customDietaryBlocks,
            language: getActiveLanguage(),
            pastDishTitles: otherTitles,
          }),
        });
        if (response.ok) {
          const dishData = await response.json();
          if (
            dishData?.title &&
            (dishData.tiers?.basic || dishData.tiers?.lazy || dishData.tiers?.chef)
          ) {
            newDish = dishData;
          } else {
            throw new Error("Invalid dish response structure from API");
          }
        } else {
          const errMsg = await readResponseErrorMessage(response);
          throw new Error(errMsg);
        }
      } catch (e) {
        console.warn(
          "[FridgePlanService] AI replanNight failed, using local zero-waste template:",
          e,
        );
      }
    }

    if (!newDish) {
      newDish = generatePantryAwareFallback(
        currentPantry,
        servings,
        planEquipment,
        "staples",
        "Any / Auto",
        otherTitles,
        otherFlavors,
        vibe || current.vibe || "Balanced & Zero-Waste",
        allergens,
        customDietaryBlocks,
        otherArchetypes,
        prefs,
        undefined,
        getActiveLanguage(),
      );
    }

    // 1. Reconcile newDish with current surviving pantry holdings
    const { reconcileDishWithPantry } = await import("./recipeService");
    const reconciledDish = reconcileDishWithPantry(
      newDish,
      currentPantry,
      "staples",
      planEquipment,
      allergens,
      customDietaryBlocks,
      planEnergyTier,
    );

    // 2. Extract or map clean portion details from new dish, clearing stale ghost portions
    let newPortionDetails: Array<{ name: string; amount: string }> = [];
    const dishWithPortions = newDish as unknown as {
      portionDetails?: RawPortionPayload[];
    };

    if (
      Array.isArray(dishWithPortions.portionDetails) &&
      dishWithPortions.portionDetails.length > 0
    ) {
      newPortionDetails = dishWithPortions.portionDetails
        .map((p) => ({
          name: String(p?.name || p?.item || "").trim(),
          amount: String(p?.amount || p?.portion || "").trim() || "To taste",
        }))
        .filter((p) => Boolean(p.name));
    } else {
      const activeTier =
        reconciledDish.tiers?.[planEnergyTier as "lazy" | "basic" | "chef"] ||
        reconciledDish.tiers?.basic ||
        reconciledDish.tiers?.lazy ||
        reconciledDish.tiers?.chef;

      if (activeTier?.ingredients && Array.isArray(activeTier.ingredients)) {
        newPortionDetails = activeTier.ingredients
          .filter((ing) => Boolean(ing?.name))
          .map((ing) => ({
            name: String(ing.name).trim(),
            amount: String(ing.amount || "To taste").trim(),
          }));
      }
    }

    if (newPortionDetails.length > 0) {
      alignTierIngredientsWithPortions(reconciledDish, newPortionDetails);
    }

    // 3. Compute actual missing ingredients against surviving pantry
    const activeTier =
      reconciledDish.tiers?.[planEnergyTier as "lazy" | "basic" | "chef"] ||
      reconciledDish.tiers?.basic ||
      reconciledDish.tiers?.lazy ||
      reconciledDish.tiers?.chef;

    const recipeIngredients: Array<{ name: string; status?: string }> =
      activeTier?.ingredients && activeTier.ingredients.length > 0
        ? activeTier.ingredients
        : newPortionDetails.map((p) => ({ name: p.name }));

    const missingIngredients: string[] = [];
    for (const req of recipeIngredients) {
      if (
        "status" in req &&
        (req.status === "ASSUMED_STAPLE" || req.status === "OPTIONAL_ACCENT")
      ) {
        continue;
      }
      const exists = currentPantry.some((p) => isIngredientMatch(p.name, req.name));
      if (!exists && !missingIngredients.some((m) => isIngredientMatch(m, req.name))) {
        missingIngredients.push(req.name);
      }
    }

    if (Array.isArray(reconciledDish.preflight?.unverifiedMissing)) {
      for (const item of reconciledDish.preflight.unverifiedMissing) {
        if (!missingIngredients.some((m) => isIngredientMatch(m, item))) {
          const exists = currentPantry.some((p) => isIngredientMatch(p.name, item));
          if (!exists) {
            missingIngredients.push(item);
          }
        }
      }
    }

    const feasibilityStatus: "ready" | "depleted_early" =
      missingIngredients.length > 0 ? "depleted_early" : "ready";

    const dishIngredients = newPortionDetails.map((p) => p.name);
    const pantryNames = currentPantry.map((p) => p.name).filter(Boolean);

    current.nights[targetIndex] = {
      ...current.nights[targetIndex]!,
      dish: reconciledDish,
      timeMinutes:
        reconciledDish.tiers?.[planEnergyTier as "lazy" | "basic" | "chef"]?.timeMinutes ||
        reconciledDish.tiers?.basic?.timeMinutes ||
        20,
      archetype: reconciledDish.archetype || "toss",
      rolloverNote: "Re-planned using your current surviving fridge ingredients.",
      ingredientsUsed:
        dishIngredients.length > 0
          ? dishIngredients
          : pantryNames.slice(0, Math.min(3, pantryNames.length)),
      portionDetails: newPortionDetails.length > 0 ? newPortionDetails : undefined,
      feasibilityStatus,
      missingIngredients,
    };

    this.saveActivePlan(current);
    return current;
  },
};

export const auditPlanFeasibility = (plan: ThreeNightPlan, currentPantry: PantryItem[]) =>
  fridgePlanService.auditPlanFeasibility(plan, currentPantry);

export const replanNight = (
  nightNumber: 1 | 2 | 3,
  currentPantry: PantryItem[],
  vibe?: string,
  servings?: number,
  equipment?: string[],
) => fridgePlanService.replanNight(nightNumber, currentPantry, vibe, servings, equipment);
