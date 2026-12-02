import type {
  DishConcept,
  PantryItem,
  StrictnessLevel,
  TierId,
  UserPreferences,
  VibeAttributes,
} from "../types";
import type { PlannedNight, ThreeNightPlan } from "../fridgePlanTypes";
import type { AppLanguage } from "../../i18n/types";
import { localizeDishConcept } from "../../i18n/dictionaryHelpers";
import { isIngredientMatch } from "../ingredientMatcher";
import { calculateTierNutrition } from "../nutritionCalculator";
import { stepsToStepNodes } from "../postRecoveryEngine";
import { computeUrgencyWeightedPortions } from "../perishabilityEngine";
import { applyRolloverMorphToPlan } from "../rolloverMorphEngine";
import { getIngredientPhysics } from "./cookingDag";
import { generateVectorDagDish } from "./vectorDagGenerator";

export interface ThreeNightOfflinePlannerOptions {
  pantryItems: PantryItem[];
  vibe?: string | undefined;
  vibeAttributes?: VibeAttributes | undefined;
  servings?: number | undefined;
  equipment?: string[] | undefined;
  strictness?: StrictnessLevel | undefined;
  cuisineFilter?: string | undefined;
  energyLevel?: TierId | undefined;
  language?: AppLanguage | undefined;
  allergens?: string[] | undefined;
  customDietaryBlocks?: string[] | undefined;
  userPreferences?: Partial<UserPreferences> | undefined;
  enableRolloverMorph?: boolean | undefined;
}

function pickLocalizedNote(lang: AppLanguage, en: string, ru: string, de: string): string {
  if (lang === "ru") return ru;
  if (lang === "de") return de;
  return en;
}

function parseQuantityAndUnit(amountStr?: string): { value: number; unit: string } | null {
  if (!amountStr) return null;
  const str = amountStr.trim().toLowerCase();
  const match = str.match(/^([0-9]+(?:\.[0-9]+)?)\s*([a-zA-Z]+)?$/);
  if (!match) return null;

  const rawNum = parseFloat(match[1] || "0");
  const unit = (match[2] || "").trim();
  if (isNaN(rawNum) || rawNum <= 0) return null;

  if (unit === "kg") {
    return { value: rawNum * 1000, unit: "g" };
  }
  return { value: rawNum, unit };
}

function divideAmountInto3(amountStr?: string): [string, string, string] {
  const parsed = parseQuantityAndUnit(amountStr);
  if (!parsed) {
    const safeAmount = amountStr?.trim() || "To taste";
    return [safeAmount, safeAmount, safeAmount];
  }

  const { value, unit } = parsed;
  if (unit === "g" || unit === "ml") {
    const p1 = Math.round(value / 3);
    const p2 = Math.round(value / 3);
    const p3 = Math.max(0, Math.round(value - p1 - p2));
    return [`${p1}${unit}`, `${p2}${unit}`, `${p3}${unit}`];
  }

  const p1 = Math.floor(value / 3);
  const p2 = Math.floor(value / 3);
  const p3 = Math.max(0, Math.round(value - p1 - p2));
  const uSuffix = unit ? ` ${unit}` : "";
  return [
    `${Math.max(1, p1)}${uSuffix}`,
    `${Math.max(1, p2)}${uSuffix}`,
    `${Math.max(1, p3)}${uSuffix}`,
  ];
}

/**
 * Aligns ingredient amounts, step text amounts, stepNodes, and nutrition across all 3 tiers
 * with a planned night's allocated portions.
 */
export function alignTierIngredientsWithPortions(
  dish: DishConcept,
  portions?: Array<{ name: string; amount: string }>,
): DishConcept {
  if (!portions || portions.length === 0 || !dish?.tiers) return dish;

  const tierKeys: TierId[] = ["lazy", "basic", "chef"];
  for (const tKey of tierKeys) {
    const tier = dish.tiers[tKey];
    if (!tier || !Array.isArray(tier.ingredients)) continue;

    let anyAmountUpdated = false;
    for (const ing of tier.ingredients) {
      if (!ing?.name) continue;
      const match = portions.find((p) => isIngredientMatch(p.name, ing.name));
      if (match && match.amount) {
        const oldAmount = ing.amount;
        ing.amount = match.amount;
        anyAmountUpdated = true;

        if (oldAmount && oldAmount !== match.amount && Array.isArray(tier.steps)) {
          const escapedOldAmount = oldAmount.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const escapedName = ing.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const amountNameRegex = new RegExp(`${escapedOldAmount}\\s+${escapedName}`, "gi");
          tier.steps = tier.steps.map((s) => ({
            ...s,
            instruction: s.instruction.replace(amountNameRegex, `${match.amount} ${ing.name}`),
          }));
        }
      }
    }

    if (anyAmountUpdated) {
      tier.nutrition = calculateTierNutrition(tier.ingredients, dish.servings || 2, tKey);
      if (Array.isArray(tier.steps) && tier.steps.length > 0) {
        tier.stepNodes = stepsToStepNodes(tier.steps, tier.ingredients);
      }
    }
  }

  return dish;
}

/**
 * Unified deterministic 3-night offline fridge depletion planner shared by client and server.
 */
export function buildDeterministicThreeNightPlan(
  options: ThreeNightOfflinePlannerOptions,
): ThreeNightPlan {
  const {
    pantryItems,
    vibe = "Balanced & Zero-Waste",
    vibeAttributes,
    servings = 2,
    equipment = ["Stovetop"],
    strictness = "staples",
    cuisineFilter = "Any / Auto",
    energyLevel = "lazy",
    language = "en",
    allergens = [],
    customDietaryBlocks = [],
    userPreferences,
    enableRolloverMorph = false,
  } = options;

  const pantryNames = pantryItems.map((p) => p.name).filter(Boolean);
  const allocation = computeUrgencyWeightedPortions(pantryItems);

  const night1Portions: Array<{ name: string; amount: string }> = [];
  const night2Portions: Array<{ name: string; amount: string }> = [];
  const night3Portions: Array<{ name: string; amount: string }> = [];

  let pantryForNight1: PantryItem[];
  let pantryForNight2: PantryItem[];
  let pantryForNight3: PantryItem[];
  let hasProteinPartition = false;

  if (allocation.hasUrgencyRouting) {
    night1Portions.push(...allocation.night1Portions);
    night2Portions.push(...allocation.night2Portions);
    night3Portions.push(...allocation.night3Portions);
    pantryForNight1 = allocation.night1Items;
    pantryForNight2 = allocation.night2Items;
    pantryForNight3 = allocation.night3Items;
  } else {
    const distinctProteins = pantryItems.filter(
      (item) => item?.name && getIngredientPhysics(item.name).role === "protein",
    );
    hasProteinPartition = distinctProteins.length >= 2;

    if (hasProteinPartition) {
      const proteinNightMap = new Map<string, number>();
      distinctProteins.forEach((protein, idx) => {
        proteinNightMap.set(protein.name.toLowerCase(), idx % 3);
      });

      const n1Items: PantryItem[] = [];
      const n2Items: PantryItem[] = [];
      const n3Items: PantryItem[] = [];

      for (const item of pantryItems) {
        if (!item.name) continue;
        const assignedNight = proteinNightMap.get(item.name.toLowerCase());
        if (assignedNight !== undefined) {
          const fullAmount = item.amount?.trim() || "To taste";
          const entry = { name: item.name, amount: fullAmount };
          const pantryEntry = { ...item, amount: fullAmount };
          if (assignedNight === 0) {
            night1Portions.push(entry);
            n1Items.push(pantryEntry);
          } else if (assignedNight === 1) {
            night2Portions.push(entry);
            n2Items.push(pantryEntry);
          } else {
            night3Portions.push(entry);
            n3Items.push(pantryEntry);
          }
          continue;
        }

        const [a1, a2, a3] = divideAmountInto3(item.amount);
        night1Portions.push({ name: item.name, amount: a1 });
        night2Portions.push({ name: item.name, amount: a2 });
        night3Portions.push({ name: item.name, amount: a3 });
        n1Items.push({ ...item, amount: a1 });
        n2Items.push({ ...item, amount: a2 });
        n3Items.push({ ...item, amount: a3 });
      }

      pantryForNight1 = n1Items;
      pantryForNight2 = n2Items;
      pantryForNight3 = n3Items;
    } else {
      for (const item of pantryItems) {
        if (!item.name) continue;
        const [a1, a2, a3] = divideAmountInto3(item.amount);
        night1Portions.push({ name: item.name, amount: a1 });
        night2Portions.push({ name: item.name, amount: a2 });
        night3Portions.push({ name: item.name, amount: a3 });
      }

      pantryForNight1 = pantryItems.map((p) => {
        const port = night1Portions.find((np) => np.name === p.name);
        return { ...p, amount: port?.amount || p.amount };
      });
      pantryForNight2 = pantryItems.map((p) => {
        const port = night2Portions.find((np) => np.name === p.name);
        return { ...p, amount: port?.amount || p.amount };
      });
      pantryForNight3 = pantryItems.map((p) => {
        const port = night3Portions.find((np) => np.name === p.name);
        return { ...p, amount: port?.amount || p.amount };
      });
    }
  }

  const rawDish1 = generateVectorDagDish(
    pantryForNight1,
    servings,
    equipment,
    strictness,
    cuisineFilter || "Any / Auto",
    [],
    [],
    vibe,
    allergens,
    customDietaryBlocks,
    [],
    userPreferences,
    vibeAttributes,
    language,
  );
  const rawDish2 = generateVectorDagDish(
    pantryForNight2,
    servings,
    equipment,
    strictness,
    cuisineFilter || "Any / Auto",
    [rawDish1.title],
    [rawDish1.flavorProfile || ""].filter(Boolean),
    vibe,
    allergens,
    customDietaryBlocks,
    [rawDish1.archetype || ""].filter(Boolean),
    userPreferences,
    vibeAttributes,
    language,
  );
  const rawDish3 = generateVectorDagDish(
    pantryForNight3,
    servings,
    equipment,
    strictness,
    cuisineFilter || "Any / Auto",
    [rawDish1.title, rawDish2.title],
    [rawDish1.flavorProfile || "", rawDish2.flavorProfile || ""].filter(Boolean),
    vibe,
    allergens,
    customDietaryBlocks,
    [rawDish1.archetype || "", rawDish2.archetype || ""].filter(Boolean),
    userPreferences,
    vibeAttributes,
    language,
  );

  const aligned1 = alignTierIngredientsWithPortions(rawDish1, night1Portions);
  const aligned2 = alignTierIngredientsWithPortions(rawDish2, night2Portions);
  const aligned3 = alignTierIngredientsWithPortions(rawDish3, night3Portions);

  const nights: PlannedNight[] = [
    {
      nightNumber: 1,
      dish: aligned1,
      timeMinutes:
        aligned1.tiers?.[energyLevel]?.timeMinutes ||
        aligned1.tiers?.basic?.timeMinutes ||
        (energyLevel === "lazy" ? 15 : 20),
      archetype: aligned1.archetype || "glazed-skillet",
      rolloverNote:
        allocation.hasUrgencyRouting && allocation.urgentNight1Items.length > 0
          ? pickLocalizedNote(
              language,
              `Rescue peak-window items tonight (${allocation.urgentNight1Items.join(", ")}); reserve hardier stock for Nights 2 & 3.`,
              `Используйте продукты с коротким сроком сегодня (${allocation.urgentNight1Items.join(", ")}); стойкие запасы оставьте для Дней 2 и 3.`,
              `Verbrauchen Sie empfindliche Zutaten heute (${allocation.urgentNight1Items.join(", ")}); haltbarere Vorräte für Tag 2 & 3 aufheben.`,
            )
          : pickLocalizedNote(
              language,
              "Cook ~1/3 of proteins and fresh produce tonight; reserve 2/3 for Nights 2 & 3.",
              "Приготовьте ~1/3 белка и свежих овощей сегодня; оставшиеся 2/3 отложите на Дни 2 и 3.",
              "Etwa 1/3 der Proteine und des Gemüses heute garen; 2/3 für Tag 2 & 3 aufbewahren.",
            ),
      ingredientsUsed:
        allocation.hasUrgencyRouting || hasProteinPartition
          ? night1Portions.map((p) => p.name)
          : pantryNames,
      portionDetails: night1Portions,
      isCompleted: false,
    },
    {
      nightNumber: 2,
      dish: aligned2,
      timeMinutes:
        aligned2.tiers?.[energyLevel]?.timeMinutes ||
        aligned2.tiers?.basic?.timeMinutes ||
        (energyLevel === "lazy" ? 15 : 20),
      archetype: aligned2.archetype || "grain-bowl",
      rolloverNote: pickLocalizedNote(
        language,
        "Use second-stage produce and protein portions; reserve hardy anchors for Night 3 finale.",
        "Используйте оставшиеся продукты и специи для сытного ужина второго дня.",
        "Verbleibende Zutaten & Gewürze zu einer sättigenden Bowl kombinieren.",
      ),
      ingredientsUsed:
        allocation.hasUrgencyRouting || hasProteinPartition
          ? night2Portions.map((p) => p.name)
          : pantryNames,
      portionDetails: night2Portions,
      isCompleted: false,
    },
    {
      nightNumber: 3,
      dish: aligned3,
      timeMinutes:
        aligned3.tiers?.[energyLevel]?.timeMinutes ||
        aligned3.tiers?.basic?.timeMinutes ||
        (energyLevel === "lazy" ? 12 : 15),
      archetype: aligned3.archetype || "crispy-hash",
      rolloverNote: pickLocalizedNote(
        language,
        "Cook final hardy portion and exhaust all remaining staples and aromatics.",
        "Доиспользуйте оставшиеся продукты и зелень, чтобы холодильник был чист на 100%.",
        "Restliche Vorräte, Kräuter & Saucen für einen komplett genutzten Kühlschrank verbrauchen.",
      ),
      ingredientsUsed:
        allocation.hasUrgencyRouting || hasProteinPartition
          ? night3Portions.map((p) => p.name)
          : pantryNames,
      portionDetails: night3Portions,
      isCompleted: false,
    },
  ];

  let plan: ThreeNightPlan = {
    id: `plan_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    source: "offline_template",
    createdAt: new Date().toISOString(),
    pantryItemsSnapshot: pantryItems,
    vibe,
    energyLevel,
    equipment,
    nights,
    perishablesExhausted: pantryNames,
    depletionPercent: 100,
    activeNightIndex: 0,
    status: "in_progress",
  };

  if (enableRolloverMorph) {
    plan = applyRolloverMorphToPlan(plan, pantryItems);
  }

  if (language !== "en") {
    plan = {
      ...plan,
      nights: plan.nights.map((n) => ({
        ...n,
        dish: localizeDishConcept(n.dish, language),
      })),
    };
  }

  return plan;
}
