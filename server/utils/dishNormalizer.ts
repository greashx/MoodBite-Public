import {
  type CookingStep,
  type DishConcept,
  type IngredientStatus,
  type PantryItem,
  type SensoryCue,
  type StrictnessLevel,
  type TierData,
  type TierId,
  type UserPreferences,
  type VerifiedIngredient,
  type VibeAttributes,
} from "../../src/lib/moodbite/types";
import {
  generateDiverseOfflineDishes,
  generateOfflineFallbackWithFlag as generatePantryAwareFallback,
} from "../../src/lib/moodbite/engine";
import { normalizeMissingAccent } from "../../src/lib/moodbite/pantryPreflightEngine";
import {
  calculateTierNutrition,
  isValidNutrition,
} from "../../src/lib/moodbite/nutritionCalculator";
import { isInedibleOrBizarre } from "../../src/lib/moodbite/ingredientNormalizer";
import type { AppLanguage } from "../../src/lib/i18n/types";
import {
  localizeDishConcept,
  localizeTierData,
  translateCuisineName,
} from "../../src/lib/i18n/dictionaryHelpers";

export function pickLocalized(
  lang: AppLanguage | undefined,
  en: string,
  ru: string,
  de: string,
): string {
  if (lang === "ru") return ru;
  if (lang === "de") return de;
  return en;
}

export interface FallbackGenParams {
  pantry?: PantryItem[];
  servings?: number;
  equipment?: string[];
  strictness?: StrictnessLevel;
  cuisineFilter?: string;
  language?: AppLanguage;
  vibeText?: string | undefined;
  vibeAttributes?: VibeAttributes | undefined;
  allergens?: string[] | undefined;
  customDietaryBlocks?: string[] | undefined;
  pastDishTitles?: string[] | undefined;
  userPreferences?: Partial<UserPreferences> | undefined;
}

type LooseRecord = Record<string, unknown>;

function pickLocalizedKeyFlavorAnchor(
  localized: DishConcept,
  raw: DishConcept,
  language: AppLanguage,
  fallbackEn: string,
  fallbackRu: string,
  fallbackDe: string,
): string {
  const candidate = localized.keyFlavorAnchor;
  if (language === "en") {
    return candidate || fallbackEn;
  }
  if (language === "ru" && candidate && /[А-Яа-яЁё]/.test(candidate)) {
    return candidate;
  }
  if (language === "de" && candidate && candidate !== raw.keyFlavorAnchor) {
    return candidate;
  }
  return pickLocalized(language, fallbackEn, fallbackRu, fallbackDe);
}

export function getFallbackAlternates(
  params: FallbackGenParams,
  primaryTitle: string,
): DishConcept[] {
  const {
    pantry,
    servings = 2,
    equipment = ["1 Pan"],
    strictness = "staples",
    cuisineFilter,
    language = "en",
    vibeText = "",
    vibeAttributes,
    allergens = [],
    customDietaryBlocks = [],
    pastDishTitles = [],
    userPreferences,
  } = params;
  const ediblePantry = (pantry || []).filter(
    (p) => !p?.isInedible && !isInedibleOrBizarre(p?.name || ""),
  );
  const baseExcludeTitles = [primaryTitle, ...pastDishTitles].filter(Boolean);
  const [dish1, dish2] = generateDiverseOfflineDishes(
    {
      pantry: ediblePantry,
      servings,
      equipment,
      strictness,
      cuisineFilter: cuisineFilter || "Any / Auto",
      excludeTitles: baseExcludeTitles,
      recentFlavorProfiles: [],
      vibeText,
      vibeAttributes,
      allergens,
      customDietaryBlocks,
      excludeArchetypes: [],
      userPreferences,
      language,
    },
    2,
  );
  const safe1 =
    dish1 ??
    generatePantryAwareFallback(
      ediblePantry,
      servings,
      equipment,
      strictness,
      cuisineFilter || "Any / Auto",
      baseExcludeTitles,
      [],
      vibeText,
      allergens,
      customDietaryBlocks,
      [],
      userPreferences,
      vibeAttributes,
      language,
    );
  const safe2 =
    dish2 ??
    generatePantryAwareFallback(
      ediblePantry,
      servings,
      equipment,
      strictness,
      cuisineFilter || "Any / Auto",
      [...baseExcludeTitles, safe1.title],
      [safe1.flavorProfile || ""].filter(Boolean),
      vibeText,
      allergens,
      customDietaryBlocks,
      [safe1.archetype || ""].filter(Boolean),
      userPreferences,
      vibeAttributes,
      language,
    );
  if (language === "en") return [safe1, safe2];
  return [localizeDishConcept(safe1, language), localizeDishConcept(safe2, language)];
}

export function getFallbackConceptRoulette(
  params: FallbackGenParams,
): Array<Record<string, unknown>> {
  const {
    pantry,
    servings = 2,
    equipment = ["1 Pan"],
    strictness = "staples",
    cuisineFilter,
    language = "en",
    vibeText = "",
    vibeAttributes,
    allergens = [],
    customDietaryBlocks = [],
    pastDishTitles = [],
    userPreferences,
  } = params;
  const ediblePantry = (pantry || []).filter(
    (p) => !p?.isInedible && !isInedibleOrBizarre(p?.name || ""),
  );
  const [raw1, raw2, raw3] = generateDiverseOfflineDishes(
    {
      pantry: ediblePantry,
      servings,
      equipment,
      strictness,
      cuisineFilter: cuisineFilter || "Any / Auto",
      excludeTitles: pastDishTitles,
      recentFlavorProfiles: [],
      vibeText,
      vibeAttributes,
      allergens,
      customDietaryBlocks,
      excludeArchetypes: [],
      userPreferences,
      language,
    },
    3,
  );
  const rawDish1 =
    raw1 ??
    generatePantryAwareFallback(
      ediblePantry,
      servings,
      equipment,
      strictness,
      cuisineFilter || "Any / Auto",
      pastDishTitles,
      [],
      vibeText,
      allergens,
      customDietaryBlocks,
      [],
      userPreferences,
      vibeAttributes,
      language,
    );
  const rawDish2 =
    raw2 ??
    generatePantryAwareFallback(
      ediblePantry,
      servings,
      equipment,
      strictness,
      cuisineFilter || "Any / Auto",
      [...pastDishTitles, rawDish1.title],
      [rawDish1.flavorProfile || ""].filter(Boolean),
      vibeText,
      allergens,
      customDietaryBlocks,
      [rawDish1.archetype || ""].filter(Boolean),
      userPreferences,
      vibeAttributes,
      language,
    );
  const rawDish3 =
    raw3 ??
    generatePantryAwareFallback(
      ediblePantry,
      servings,
      equipment,
      strictness,
      cuisineFilter || "Any / Auto",
      [...pastDishTitles, rawDish1.title, rawDish2.title],
      [rawDish1.flavorProfile || "", rawDish2.flavorProfile || ""].filter(Boolean),
      vibeText,
      allergens,
      customDietaryBlocks,
      [rawDish1.archetype || "", rawDish2.archetype || ""].filter(Boolean),
      userPreferences,
      vibeAttributes,
      language,
    );
  const dish1 = language === "en" ? rawDish1 : localizeDishConcept(rawDish1, language);
  const dish2 = language === "en" ? rawDish2 : localizeDishConcept(rawDish2, language);
  const dish3 = language === "en" ? rawDish3 : localizeDishConcept(rawDish3, language);

  return [
    {
      id: "concept-1",
      title: dish1.title,
      subtitle:
        dish1.subtitle ||
        pickLocalized(
          language,
          "A comforting one-pan classic using what you have",
          "Уютная классика в одной сковороде из доступных продуктов",
          "Ein wärmender Ein-Pfannen-Klassiker aus Ihren Vorräten",
        ),
      shortDescription:
        dish1.subtitle ||
        pickLocalized(
          language,
          "A flavorful, comforting dish built around your primary pantry starches.",
          "Ароматное сытное блюдо на основе ключевых продуктов из вашей кладовой.",
          "Ein aromatisches Wohlfühlgericht rund um Ihre vorhandenen Vorräte.",
        ),
      keyFlavorAnchor: pickLocalizedKeyFlavorAnchor(
        dish1,
        rawDish1,
        language,
        "Pantry harmony & balanced savoriness",
        "Баланс вкуса и гармония продуктов",
        "Vorrats-Harmonie & ausgewogene Würze",
      ),
      archetype: dish1.archetype,
      cuisineTag: translateCuisineName(dish1.cuisineTag || "Homestyle", language),
      vibeTags: dish1.vibeTags,
      estimatedBaseMinutes: dish1.tiers?.basic?.timeMinutes || 20,
      servings,
      missingAccents: dish1.missingAccents || [],
      tiers: dish1.tiers,
      isHydrated: true,
      source: "offline_template",
    },
    {
      id: "concept-2",
      title: dish2.title,
      subtitle:
        dish2.subtitle ||
        pickLocalized(
          language,
          "A distinct savory approach using alternate cooking mechanics",
          "Яркий насыщенный вариант с иной техникой приготовления",
          "Eine herzhafte Variante mit alternativer Kochtechnik",
        ),
      shortDescription:
        dish2.subtitle ||
        pickLocalized(
          language,
          "Deep seared aromatics and reduced sauce for maximum satisfaction.",
          "Подрумяненные ароматы и густой соус для максимума вкуса.",
          "Kräftig angebratene Aromen und eingekochte Sauce für vollen Geschmack.",
        ),
      keyFlavorAnchor: pickLocalizedKeyFlavorAnchor(
        dish2,
        rawDish2,
        language,
        "Deep seared fond & toasted spices",
        "Карамелизованная корочка и тёплые специи",
        "Röstaromen & geröstete Gewürze",
      ),
      archetype: dish2.archetype,
      cuisineTag: translateCuisineName(dish2.cuisineTag || "Homestyle", language),
      vibeTags: dish2.vibeTags,
      estimatedBaseMinutes: dish2.tiers?.basic?.timeMinutes || 25,
      servings,
      missingAccents: dish2.missingAccents || [],
      tiers: dish2.tiers,
      isHydrated: true,
      source: "offline_template",
    },
    {
      id: "concept-3",
      title: dish3.title,
      subtitle:
        dish3.subtitle ||
        pickLocalized(
          language,
          "A vibrant third archetype making the most of your cookware",
          "Лёгкий и быстрый третий вариант с минимумом посуды",
          "Eine lebendige dritte Option mit minimalem Abwasch",
        ),
      shortDescription:
        dish3.subtitle ||
        pickLocalized(
          language,
          "A lighter, textured option that cooks quickly with minimal cleanup.",
          "Свежая текстура и быстрая готовка практически без мытья посуды.",
          "Eine leichtere, knackige Variante mit schneller Garzeit.",
        ),
      keyFlavorAnchor: pickLocalizedKeyFlavorAnchor(
        dish3,
        rawDish3,
        language,
        "Bright aroma & crisp finish",
        "Свежий аромат и хрустящий финиш",
        "Frisches Aroma & knuspriges Finish",
      ),
      archetype: dish3.archetype,
      cuisineTag: translateCuisineName(dish3.cuisineTag || "Homestyle", language),
      vibeTags: dish3.vibeTags,
      estimatedBaseMinutes: dish3.tiers?.basic?.timeMinutes || 15,
      servings,
      missingAccents: dish3.missingAccents || [],
      tiers: dish3.tiers,
      isHydrated: true,
      source: "offline_template",
    },
  ];
}

export type RawStepInput =
  | string
  | {
      stepNumber?: number;
      number?: number;
      id?: number;
      instruction?: string;
      step?: string;
      text?: string;
      desc?: string;
      description?: string;
      timerSeconds?: number;
      sensoryCue?: SensoryCue;
    };

interface TierReconstructionContextInput {
  targetTier?: string;
  currentStep?: { instruction?: string; timerSeconds?: number };
  remainingSteps?: Array<{ instruction?: string; timerSeconds?: number }>;
  currentStepIndex?: number;
}

interface MutableTier {
  id?: TierId | string;
  title?: string;
  badge?: string;
  description?: string;
  timeMinutes?: number;
  timeEstimate?: string;
  equipment?: string[];
  keyTechnique?: string;
  ingredients?: unknown[];
  steps?: unknown[];
  nutrition?: { calories: number; proteinG: number; carbsG: number; fatG: number };
}

interface MutableDish {
  title?: string;
  servings?: number;
  dish?: MutableDish;
  recipe?: MutableDish;
  data?: MutableDish;
  tiers?: Record<string, MutableTier> | MutableTier[];
  tier?: MutableTier;
  lazy?: MutableTier;
  basic?: MutableTier;
  chef?: MutableTier;
  steps?: unknown[];
  ingredients?: unknown[];
  missingAccents?: unknown;
  [key: string]: unknown;
}

export function getFallbackStepAdaptation(
  remainingSteps: RawStepInput[] = [],
  startIndex: number = 2,
): { adaptedSteps: CookingStep[] } {
  const adapted: CookingStep[] = (remainingSteps || []).map((s, idx: number) => ({
    stepNumber: startIndex + idx,
    instruction: typeof s === "string" ? s : String(s?.instruction || s?.step || "").trim(),
    timerSeconds: typeof s === "object" && s !== null ? Number(s?.timerSeconds) || 0 : 0,
    sensoryCue: typeof s === "object" && s !== null && s?.sensoryCue ? s.sensoryCue : undefined,
  }));
  return { adaptedSteps: adapted };
}

export function getFallbackTierReconstruction(
  ctx: TierReconstructionContextInput | undefined,
  lang: AppLanguage = "en",
) {
  const targetTier = String(ctx?.targetTier || "basic").toLowerCase();
  const currentStep = ctx?.currentStep || {
    instruction: pickLocalized(
      lang,
      "Continue cooking main ingredients.",
      "Продолжайте готовить основные ингредиенты.",
      "Hauptzutaten weiter garen.",
    ),
    timerSeconds: 0,
  };
  const remaining = ctx?.remainingSteps || [];
  const currentStepIdx = ctx?.currentStepIndex ?? 0;
  const startIdx = currentStepIdx + 1;

  const reconstructed: Array<{
    stepNumber: number;
    instruction: string;
    timerSeconds: number;
    visualCue?: string;
    stoveActionAdvice?: string;
  }> = [];

  if (targetTier === "lazy") {
    reconstructed.push({
      stepNumber: startIdx,
      instruction: `${String(currentStep.instruction || "").replace(/separate (pot|pan|vessel)/gi, "active skillet")} ${pickLocalized(
        lang,
        "Keep everything in your single active skillet over medium heat.",
        "Готовьте всё в одной активной сковороде на среднем огне.",
        "Alles in derselben Pfanne bei mittlerer Hitze weitergaren.",
      )}`,
      timerSeconds: currentStep.timerSeconds || 120,
      visualCue: pickLocalized(
        lang,
        "Ingredients harmonize and sizzle in one pan.",
        "Ингредиенты равномерно подрумяниваются в одной сковороде.",
        "Zutaten brutzeln gleichmäßig zusammen in einer Pfanne.",
      ),
      stoveActionAdvice: pickLocalized(lang, "Medium heat", "Средний огонь", "Mittlere Hitze"),
    });
    for (let i = 0; i < remaining.length; i++) {
      const s = remaining[i]!;
      reconstructed.push({
        stepNumber: startIdx + 1 + i,
        instruction: `${pickLocalized(
          lang,
          "In the same pan, ",
          "В той же сковороде ",
          "In derselben Pfanne ",
        )}${String(s.instruction || "")
          .toLowerCase()
          .replace(/boil in a separate pot/gi, "simmer together in the pan")}`,
        timerSeconds: Math.max(60, Math.floor((s.timerSeconds || 180) * 0.8)),
        visualCue: pickLocalized(
          lang,
          "Sauce bubbles gently and clings to ingredients.",
          "Соус мягко кипит и обволакивает ингредиенты.",
          "Die Sauce köchelt sanft und umhüllt die Zutaten.",
        ),
        stoveActionAdvice: pickLocalized(
          lang,
          "Medium-low heat",
          "Средне-слабый огонь",
          "Mittlere bis niedrige Hitze",
        ),
      });
    }
  } else if (targetTier === "chef") {
    reconstructed.push({
      stepNumber: startIdx,
      instruction: `${currentStep.instruction || ""} ${pickLocalized(
        lang,
        "Develop a deep golden fond on the bottom of the pan before deglazing with a splash of liquid.",
        "Сформируйте золотистую корочку на дне сковороды и деглазируйте небольшим количеством жидкости.",
        "Einen goldbraunen Bratensatz am Pfannenboden bilden und mit etwas Flüssigkeit ablöschen.",
      )}`,
      timerSeconds: (currentStep.timerSeconds || 120) + 60,
      visualCue: pickLocalized(
        lang,
        "A rich brown fond adheres to the pan without burning.",
        "Насыщенный золотисто-коричневый аромат без подгорания.",
        "Kräftiger goldbrauner Bratensatz ohne Anbrennen.",
      ),
      stoveActionAdvice: pickLocalized(
        lang,
        "Medium-high heat, then adjust",
        "Огонь выше среднего, затем убавить",
        "Mittelstarke Hitze, dann reduzieren",
      ),
    });
    for (let i = 0; i < remaining.length; i++) {
      const s = remaining[i]!;
      reconstructed.push({
        stepNumber: startIdx + 1 + i,
        instruction: `${s.instruction || ""} ${pickLocalized(
          lang,
          "Emulsify gently and finish with fresh aromatic accents and delicate seasoning.",
          "Аккуратно эмульгируйте и завершите свежими ароматами и специями.",
          "Sanft emulgieren und mit frischen Kräutern und Gewürzen abrunden.",
        )}`,
        timerSeconds: (s.timerSeconds || 180) + 60,
        visualCue: pickLocalized(
          lang,
          "Silky emulsification with vibrant aroma.",
          "Шелковистая текстура соуса и яркий аромат.",
          "Seidige Emulsion mit frischem Aroma.",
        ),
      });
    }
  } else {
    reconstructed.push({
      stepNumber: startIdx,
      instruction:
        currentStep.instruction ||
        pickLocalized(
          lang,
          "Continue cooking balanced weeknight dish.",
          "Продолжайте готовить сбалансированное блюдо.",
          "Ausgewogenes Gericht weiter zubereiten.",
        ),
      timerSeconds: currentStep.timerSeconds || 120,
      visualCue: pickLocalized(
        lang,
        "Even sizzle and aromatic release.",
        "Ровное шипение и раскрытие аромата.",
        "Gleichmäßiges Brutzeln und feines Aroma.",
      ),
    });
    for (let i = 0; i < remaining.length; i++) {
      const s = remaining[i]!;
      reconstructed.push({
        stepNumber: startIdx + 1 + i,
        instruction:
          s.instruction ||
          pickLocalized(
            lang,
            "Cook through to finish.",
            "Доведите до готовности.",
            "Bis zur Fertigstellung garen.",
          ),
        timerSeconds: s.timerSeconds || 180,
      });
    }
  }

  return {
    reconstructedSteps: reconstructed,
    timeAdjustmentMinutes: targetTier === "lazy" ? -6 : targetTier === "chef" ? 8 : 0,
    summary: pickLocalized(
      lang,
      `Adapted remaining steps into ${targetTier.toUpperCase()} workflow.`,
      `Оставшиеся шаги адаптированы под уровень ${targetTier.toUpperCase()}.`,
      `Verbleibende Schritte an den Modus ${targetTier.toUpperCase()} angepasst.`,
    ),
  };
}

export function createServerStubTier(
  id: TierId,
  stubTitle: string,
  lang: AppLanguage = "en",
): TierData {
  const configs: Record<TierId, { badge: string; title: string; mins: number; eq: string[] }> = {
    lazy: {
      badge: "1-Vessel",
      title: `${stubTitle} (Quick)`,
      mins: 15,
      eq: ["1 Pan"],
    },
    basic: {
      badge: "2-Pan Basic",
      title: stubTitle,
      mins: 22,
      eq: ["1 Pot", "1 Skillet"],
    },
    chef: {
      badge: "Layered Chef",
      title: `${stubTitle} (Elevated)`,
      mins: 32,
      eq: ["2 Skillets", "Prep Bowl"],
    },
  };
  const config = configs[id] || configs.basic;

  const baseTier: TierData = {
    id,
    title: config.title,
    badge: config.badge,
    description: "",
    timeMinutes: config.mins,
    timeEstimate: `${config.mins} min`,
    equipment: config.eq,
    keyTechnique: "",
    ingredients: [],
    steps: [],
  };

  return lang === "en" ? baseTier : localizeTierData(baseTier, lang);
}

export function validateDishConcept(dish: MutableDish, requiredTier?: TierId) {
  if (!dish || typeof dish !== "object") {
    throw new Error("LLM response is not a valid object");
  }

  if (dish.dish && typeof dish.dish === "object") {
    Object.assign(dish, dish.dish);
  } else if (dish.recipe && typeof dish.recipe === "object") {
    Object.assign(dish, dish.recipe);
  } else if (dish.data && typeof dish.data === "object") {
    Object.assign(dish, dish.data);
  }

  if (Array.isArray(dish.tiers)) {
    const mapped: Record<string, MutableTier> = {};
    dish.tiers.forEach((t, idx: number) => {
      const key = String(t?.id || (idx === 0 ? "lazy" : idx === 1 ? "basic" : "chef"));
      mapped[key] = t;
    });
    dish.tiers = mapped;
  }

  if (!dish.tiers) {
    if (dish.tier && typeof dish.tier === "object") {
      dish.tiers = { [requiredTier || "basic"]: dish.tier };
    } else if (requiredTier && dish[requiredTier] && typeof dish[requiredTier] === "object") {
      dish.tiers = { [requiredTier]: dish[requiredTier] as MutableTier };
    } else if (dish.lazy || dish.basic || dish.chef) {
      dish.tiers = {
        ...(dish.lazy ? { lazy: dish.lazy } : {}),
        ...(dish.basic ? { basic: dish.basic } : {}),
        ...(dish.chef ? { chef: dish.chef } : {}),
      };
    } else if (Array.isArray(dish.steps) && dish.steps.length > 0) {
      dish.tiers = {
        [requiredTier || "basic"]: {
          id: requiredTier || "basic",
          title: dish.title || "Dinner",
          steps: dish.steps,
          ingredients: dish.ingredients || [],
        },
      };
    }
  }

  if (!dish.tiers || typeof dish.tiers !== "object" || Array.isArray(dish.tiers)) {
    throw new Error("LLM response missing required tiers object");
  }

  const tiers = dish.tiers;
  if (tiers["chef"] && Array.isArray(tiers["chef"].steps) && tiers["chef"].steps.length > 0) {
    if (tiers["chef"].steps.length < 5) {
      throw new Error(
        `Chef tier under-delivered steps: requires >= 5 steps across 5 physical culinary phases (got ${tiers["chef"].steps.length})`,
      );
    }
  }
  if (tiers["basic"] && Array.isArray(tiers["basic"].steps) && tiers["basic"].steps.length > 0) {
    if (tiers["basic"].steps.length < 3) {
      throw new Error(
        `Basic tier under-delivered steps: requires >= 3 steps (got ${tiers["basic"].steps.length})`,
      );
    }
  }
  if (tiers["lazy"] && Array.isArray(tiers["lazy"].steps) && tiers["lazy"].steps.length > 0) {
    if (tiers["lazy"].steps.length < 2) {
      throw new Error(
        `Lazy tier under-delivered steps: requires >= 2 steps (got ${tiers["lazy"].steps.length})`,
      );
    }
  }

  if (requiredTier) {
    const target = tiers[requiredTier];
    if (!target) {
      throw new Error(`LLM response missing required active tier '${requiredTier}'`);
    }
    const minSteps = requiredTier === "chef" ? 5 : requiredTier === "basic" ? 3 : 2;
    const stepCount = Array.isArray(target.steps) ? target.steps.length : 0;
    if (stepCount < minSteps) {
      throw new Error(
        `Active tier '${requiredTier}' failed step count validation: requires >= ${minSteps} steps (got ${stepCount})`,
      );
    }
  } else {
    if (!tiers["lazy"] || !tiers["basic"] || !tiers["chef"]) {
      throw new Error("LLM response missing one or more required tiers (lazy, basic, chef)");
    }
    const lazySteps = Array.isArray(tiers["lazy"].steps) ? tiers["lazy"].steps.length : 0;
    const basicSteps = Array.isArray(tiers["basic"].steps) ? tiers["basic"].steps.length : 0;
    const chefSteps = Array.isArray(tiers["chef"].steps) ? tiers["chef"].steps.length : 0;
    if (lazySteps < 2) throw new Error(`Lazy tier requires >= 2 steps (got ${lazySteps})`);
    if (basicSteps < 3) throw new Error(`Basic tier requires >= 3 steps (got ${basicSteps})`);
    if (chefSteps < 5) throw new Error(`Chef tier requires >= 5 steps (got ${chefSteps})`);
  }
}

export function normalizeIngredient(
  raw: unknown,
  defaultStatus: IngredientStatus = "HAVE",
): VerifiedIngredient {
  if (!raw)
    return { name: "Ingredient", amount: "To taste", status: defaultStatus, substitutes: [] };

  let name = "";
  let amount = "";
  let status: IngredientStatus = defaultStatus;
  let substitutes: string[] = [];

  if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
    const obj = raw as LooseRecord;
    const rawName = obj["name"] || obj["item"] || obj["ingredient"] || obj["title"] || "";
    if (typeof rawName === "object" && rawName !== null) {
      const nameObj = rawName as LooseRecord;
      name = String(nameObj["name"] || nameObj["text"] || nameObj["title"] || "");
    } else {
      name = String(rawName || "");
    }
    const rawAmount =
      obj["amount"] || obj["quantity"] || obj["measurement"] || obj["portion"] || "";
    if (typeof rawAmount === "object" && rawAmount !== null) {
      const amtObj = rawAmount as LooseRecord;
      amount = String(amtObj["amount"] || amtObj["value"] || "");
    } else {
      amount = String(rawAmount || "");
    }
    status = (obj["status"] as IngredientStatus) || defaultStatus;
    substitutes = Array.isArray(obj["substitutes"]) ? (obj["substitutes"] as string[]) : [];
  } else {
    name = String(raw).trim();
  }

  if (name.includes("**")) {
    const leadingBoldMatch = name.match(/^\*\*([^*]+)\*\*\s*(.*)/s);
    if (leadingBoldMatch && leadingBoldMatch[1]) {
      const boldContent = leadingBoldMatch[1].trim();
      const remainder = (leadingBoldMatch[2] || "").trim();
      const splitMatch = boldContent.match(
        /^([\d/.\s]+(?:\s*(?:oz|g|kg|ml|l|tbsp|tsp|cup|cups|cloves?|slices?|pinch|can|cans|pieces?|pcs))?)\s+(.*)/i,
      );
      if (splitMatch && splitMatch[1] && splitMatch[2]) {
        if (!amount || amount === "To taste") amount = splitMatch[1].trim();
        name = (splitMatch[2] + (remainder ? " " + remainder : "")).trim();
      } else {
        if (!amount || amount === "To taste") amount = boldContent;
        name = remainder || boldContent;
      }
      if (name.toLowerCase() === "to taste") {
        name = amount;
        amount = "To taste";
      }
    } else {
      const trailingBoldMatch = name.match(/^(.*?)(?:\s*[\n\r]+\s*|\s+)\*\*([^*]+)\*\*\s*$/s);
      if (trailingBoldMatch && trailingBoldMatch[1] && trailingBoldMatch[2]) {
        const leadingText = trailingBoldMatch[1].trim();
        const boldText = trailingBoldMatch[2].trim();
        if (!amount || amount === "To taste") {
          amount = boldText;
        }
        name = leadingText;
      } else {
        const genericMatch = name.match(/\*\*([^*]+)\*\*/);
        if (genericMatch && genericMatch[1] && (!amount || amount === "To taste")) {
          const matchedVal = genericMatch[1].trim();
          if (
            /^[\d/.\s]+(?:oz|g|kg|ml|l|tbsp|tsp|cup|cups|cloves?|slices?|pinch|can|cans|pieces?|pcs)?$/i.test(
              matchedVal,
            )
          ) {
            amount = matchedVal;
            name = name.replace(/\*\*([^*]+)\*\*/, "").trim();
          }
        }
      }
    }
  }

  if (!amount || amount === "To taste") {
    const parenMatch = name.match(/^(.*?)\s*\((.*?)\)$/);
    if (parenMatch && parenMatch[1] && parenMatch[2]) {
      name = parenMatch[1].trim();
      amount = parenMatch[2].trim();
    } else {
      const parsedMatch = name.match(
        /^([\d/.\s]+(?:\s*(?:oz|g|kg|ml|l|tbsp|tsp|cup|cups|cloves?|slices?|pinch|can|cans))?)\s+(.*)/i,
      );
      if (parsedMatch && parsedMatch[1] && parsedMatch[2]) {
        amount = parsedMatch[1].trim();
        name = parsedMatch[2].trim();
      }
    }
  }

  name = name
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*\*/g, "")
    .replace(/^\*+|\*+$/g, "")
    .replace(/[\n\r]+/g, " ")
    .replace(/^,\s*/, "")
    .replace(/^of\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();

  amount = amount
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*\*/g, "")
    .replace(/^\*+|\*+$/g, "")
    .replace(/[\n\r]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!name) name = "Ingredient";
  if (!amount) amount = "To taste";

  return { name, amount, status, substitutes };
}

export function normalizeStep(raw: unknown, idx: number): CookingStep {
  if (!raw)
    return {
      stepNumber: idx + 1,
      instruction: "Cook ingredients according to recipe directions.",
      timerSeconds: 0,
    };
  if (typeof raw === "string") {
    const timerMatch = raw.match(/(\d+)(?:-(\d+))?\s*(?:minutes|mins|minute|min)/i);
    let timerSeconds = 0;
    if (timerMatch && (timerMatch[2] || timerMatch[1])) {
      const minNum = parseInt((timerMatch[2] || timerMatch[1]) as string, 10);
      if (!isNaN(minNum)) timerSeconds = minNum * 60;
    }
    return { stepNumber: idx + 1, instruction: raw, timerSeconds };
  }
  const obj = raw as LooseRecord;
  const rawInstruction =
    obj["instruction"] || obj["step"] || obj["text"] || obj["desc"] || obj["description"];
  const instruction =
    typeof rawInstruction === "string" &&
    rawInstruction.trim() &&
    rawInstruction !== "[object Object]"
      ? rawInstruction.trim()
      : "Prepare ingredients and cook evenly.";
  const rawTimerNum = Number(obj["timerSeconds"]);
  let timerSeconds = Number.isFinite(rawTimerNum) && rawTimerNum > 0 ? Math.round(rawTimerNum) : 0;
  if (!timerSeconds && typeof instruction === "string") {
    const timerMatch = instruction.match(/(\d+)(?:-(\d+))?\s*(?:minutes|mins|minute|min)/i);
    if (timerMatch && (timerMatch[2] || timerMatch[1])) {
      const minNum = parseInt((timerMatch[2] || timerMatch[1]) as string, 10);
      if (!isNaN(minNum)) timerSeconds = minNum * 60;
    }
  }
  return {
    stepNumber: Number(obj["stepNumber"] || obj["number"] || obj["id"] || idx + 1),
    instruction,
    timerSeconds,
    sensoryCue: obj["sensoryCue"] as SensoryCue | undefined,
  };
}

export function normalizeTiersObject(
  tiers: Record<string, MutableTier> | undefined,
  servings: number = 2,
) {
  if (!tiers || typeof tiers !== "object") return;
  const safeServings = Math.max(servings || 2, 1);
  (["lazy", "basic", "chef"] as const).forEach((key) => {
    const tier = tiers[key];
    if (tier) {
      if (Array.isArray(tier.ingredients)) {
        tier.ingredients = tier.ingredients.map((ing) => normalizeIngredient(ing));
      } else {
        tier.ingredients = [];
      }
      if (Array.isArray(tier.steps)) {
        tier.steps = tier.steps.map((s, idx: number) => normalizeStep(s, idx));
      } else {
        tier.steps = [];
      }
      if (!isValidNutrition(tier.nutrition)) {
        tier.nutrition = calculateTierNutrition(
          tier.ingredients as VerifiedIngredient[],
          safeServings,
          key,
        );
      } else {
        tier.nutrition = {
          calories: Math.round(Number(tier.nutrition.calories)),
          proteinG: Math.round(Number(tier.nutrition.proteinG)),
          carbsG: Math.round(Number(tier.nutrition.carbsG)),
          fatG: Math.round(Number(tier.nutrition.fatG)),
        };
      }
    }
  });
}

export function clampTiersToNightPortions(
  tiers: Record<string, MutableTier> | undefined,
  portions?: Array<{ name: string; amount: string }>,
) {
  if (!tiers || !Array.isArray(portions) || portions.length === 0) return tiers;
  (["lazy", "basic", "chef"] as const).forEach((key) => {
    const tier = tiers[key];
    if (tier && Array.isArray(tier.ingredients)) {
      tier.ingredients.forEach((rawIng) => {
        const ing = rawIng as { name?: string; amount?: string };
        if (!ing?.name) return;
        const ingNameLower = ing.name.toLowerCase();
        const match = portions.find((p) => {
          if (!p?.name) return false;
          const pLower = p.name.toLowerCase();
          return (
            pLower === ingNameLower ||
            pLower.includes(ingNameLower) ||
            ingNameLower.includes(pLower)
          );
        });
        if (match && match.amount) {
          ing.amount = match.amount;
        }
      });
    }
  });
  return tiers;
}

export function safeNormalizeAccent(raw: unknown) {
  if (typeof normalizeMissingAccent === "function") {
    return normalizeMissingAccent(raw);
  }
  if (!raw || typeof raw === "boolean") {
    return { name: "Garnish", amount: "to taste", reason: "Enhances flavor" };
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return { name: trimmed || "Garnish", amount: "to taste", reason: "Enhances flavor" };
  }
  if (typeof raw === "object" && raw !== null) {
    const obj = raw as LooseRecord;
    let name = obj["name"] || obj["item"] || obj["ingredient"] || obj["accent"] || obj["title"];
    if (typeof name === "object" && name !== null) {
      const nameObj = name as LooseRecord;
      name =
        nameObj["name"] || nameObj["text"] || nameObj["title"] || nameObj["value"] || "Garnish";
    }
    const amount = obj["amount"] || obj["quantity"] || obj["portion"];
    const reason = obj["reason"] || obj["description"];
    const validRoles = ["acid", "crunch", "herb", "umami", "sweet_heat"];
    let role: string | undefined = undefined;
    if (typeof obj["role"] === "string") {
      const cleanRole = obj["role"].toLowerCase().trim().replace(/[-\s]/g, "_");
      if (validRoles.includes(cleanRole)) role = cleanRole;
    }
    return {
      name:
        String(name || "Garnish")
          .trim()
          .slice(0, 100) || "Garnish",
      amount:
        String(amount || "to taste")
          .trim()
          .slice(0, 50) || "to taste",
      reason:
        String(reason || "Enhances flavor")
          .trim()
          .slice(0, 200) || "Enhances flavor",
      ...(role ? { role } : {}),
    };
  }
  return {
    name: String(raw).trim().slice(0, 100) || "Garnish",
    amount: "to taste",
    reason: "Enhances flavor",
  };
}

export function normalizeDishConcept(dish: MutableDish) {
  if (!dish || typeof dish !== "object") return;
  if (dish.tiers && !Array.isArray(dish.tiers)) {
    normalizeTiersObject(dish.tiers, dish.servings || 2);
  }
  if (typeof dish.missingAccents === "boolean") {
    dish.missingAccents = [];
  } else if (typeof dish.missingAccents === "string") {
    const trimmed = dish.missingAccents.trim();
    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          dish.missingAccents = parsed;
        }
      } catch {
        // Fall back to single string
      }
    }
  }

  if (Array.isArray(dish.missingAccents)) {
    dish.missingAccents = dish.missingAccents.filter(Boolean).map((a) => safeNormalizeAccent(a));
  } else if (dish.missingAccents) {
    dish.missingAccents = [safeNormalizeAccent(dish.missingAccents)];
  } else {
    dish.missingAccents = [];
  }
}
