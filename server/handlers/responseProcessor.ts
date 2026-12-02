import { setResponseHeaders, type H3Event } from "h3";
import type {
  DishConcept,
  PantryItem,
  StrictnessLevel,
  TierId,
} from "../../src/lib/moodbite/types";
import type { ValidatedGenerationRequest } from "../../src/lib/moodbite/validationSchemas";
import { auditAndReconcileDish } from "../../src/lib/moodbite/pantryPreflightEngine";
import { auditIngredientsForAllergens } from "../../src/lib/moodbite/allergenSafety";
import { isIngredientMatch } from "../../src/lib/moodbite/multiDayPlanner";
import { resolveRecipePortion } from "../../src/utils/quantityDeduction";
import { enrichDishWithParallelismAndSinkLoad } from "../../src/lib/moodbite/parallelTimelineEngine";
import { auditCulinaryPhysicsSanity } from "../../src/lib/moodbite/engine/culinarySanityAuditor";
import { estimateProviderCost } from "../providers/openRouterClient";
import {
  getFallbackAlternates,
  getFallbackConceptRoulette,
  createServerStubTier,
  pickLocalized,
  validateDishConcept,
  normalizeTiersObject,
  clampTiersToNightPortions,
  normalizeDishConcept,
} from "../utils/dishNormalizer";
import type { AppLanguage } from "../../src/lib/i18n/types";
import { localizeDishConcept } from "../../src/lib/i18n/dictionaryHelpers";

type LooseRecord = Record<string, unknown>;

function collectTextAllergenViolations(
  texts: Array<string | undefined | null>,
  allergens: string[],
  customDietaryBlocks: string[],
) {
  if ((allergens?.length || 0) === 0 && (customDietaryBlocks?.length || 0) === 0) {
    return [];
  }
  const candidates = texts
    .map((t) => String(t || "").trim())
    .filter((t) => t.length > 0)
    .map((name) => ({ name }));
  if (candidates.length === 0) return [];
  return auditIngredientsForAllergens(candidates, allergens, customDietaryBlocks).violations;
}

function assertNoServerAllergenViolations(
  texts: Array<string | undefined | null>,
  allergens: string[],
  customDietaryBlocks: string[],
  stage: string,
): void {
  const violations = collectTextAllergenViolations(texts, allergens, customDietaryBlocks);
  if (violations.length > 0) {
    const summary = violations
      .slice(0, 3)
      .map((v) => `${v.allergen}:${v.ingredient}`)
      .join(", ");
    throw new Error(`Allergen/dietary violation detected in ${stage} (${summary})`);
  }
}

function collectTierTexts(tier: unknown): string[] {
  if (!tier || typeof tier !== "object") return [];
  const t = tier as {
    title?: unknown;
    ingredients?: Array<string | { name?: unknown }>;
    steps?: Array<string | { instruction?: unknown }>;
  };
  const out: string[] = [];
  if (typeof t.title === "string") out.push(t.title);
  if (Array.isArray(t.ingredients)) {
    for (const ing of t.ingredients) {
      if (typeof ing === "string") out.push(ing);
      else if (ing && typeof ing === "object" && typeof ing.name === "string") out.push(ing.name);
    }
  }
  if (Array.isArray(t.steps)) {
    for (const step of t.steps) {
      if (typeof step === "string") out.push(step);
      else if (step && typeof step === "object" && typeof step.instruction === "string") {
        out.push(step.instruction);
      }
    }
  }
  return out;
}

export interface ProcessResultContext {
  event?: H3Event | undefined;
  startTime: number;
  generationId: string;
  body: ValidatedGenerationRequest;
  ediblePantry: PantryItem[];
  pantry: PantryItem[];
  servings: number;
  equipment: string[];
  strictness: StrictnessLevel;
  allergens: string[];
  customDietaryBlocks?: string[] | undefined;
  isStepAdaptation?: boolean | undefined;
  adaptationContext?: Record<string, unknown> | undefined;
  isTierReconstruction?: boolean | undefined;
  tierReconstructionContext?: Record<string, unknown> | undefined;
  isConceptRoulette?: boolean | undefined;
  isHydration?: boolean | undefined;
  isAlternates?: boolean | undefined;
  targetTier?: TierId | undefined;
  stubTitle: string;
  primaryTitle: string;
  energyLevel: string;
  nightPortions?: Array<{ name: string; amount: string }> | undefined;
  vibeText?: string | undefined;
  shearsOnlyMode: boolean;
  promptBundleText: string;
}

export function attachProviderHeaders<T>(
  event: H3Event | undefined,
  startTime: number,
  source: string,
  promptBundleText: string,
  finalPayload: T,
): T {
  const costUsd = estimateProviderCost(source, promptBundleText, finalPayload);
  const latencyMs = Date.now() - startTime;
  if (event) {
    setResponseHeaders(event, {
      "X-MoodBite-Provider": source,
      "X-MoodBite-Generation-Cost": `$${costUsd.toFixed(5)}`,
      "X-MoodBite-Latency-Ms": String(latencyMs),
      "X-MoodBite-Cost-Per-Cook": `$${Math.min(costUsd, 0.05).toFixed(4)}`,
    });
  }
  return finalPayload;
}

export function processProviderResult(
  rawResult: unknown,
  source: string,
  ctx: ProcessResultContext,
): unknown {
  let resultObj = (rawResult && typeof rawResult === "object" ? rawResult : {}) as LooseRecord;
  const {
    event,
    startTime,
    generationId,
    body,
    ediblePantry,
    pantry,
    servings,
    equipment,
    strictness,
    allergens,
    customDietaryBlocks = [],
    isStepAdaptation,
    adaptationContext,
    isTierReconstruction,
    tierReconstructionContext,
    isConceptRoulette,
    isHydration,
    isAlternates,
    targetTier,
    stubTitle,
    primaryTitle,
    energyLevel,
    nightPortions,
    vibeText,
    shearsOnlyMode,
    promptBundleText,
  } = ctx;

  const lang = (body.language || "en") as AppLanguage;

  const returnWithHeaders = <T>(payload: T) =>
    attachProviderHeaders(event, startTime, source, promptBundleText, payload);

  if (isStepAdaptation) {
    const adapted = Array.isArray(resultObj["adaptedSteps"])
      ? (resultObj["adaptedSteps"] as unknown[])
      : Array.isArray(resultObj["steps"])
        ? (resultObj["steps"] as unknown[])
        : Array.isArray(rawResult)
          ? (rawResult as unknown[])
          : [];
    if (adapted.length === 0) {
      throw new Error("No adapted steps returned in response");
    }
    const startIndex = Number(adaptationContext?.["currentStepIndex"] ?? 0) + 2;
    const adaptedSteps = adapted.map((rawStep, idx: number) => {
      const s = (typeof rawStep === "object" && rawStep !== null ? rawStep : {}) as LooseRecord;
      return {
        stepNumber: typeof s["stepNumber"] === "number" ? s["stepNumber"] : startIndex + idx,
        instruction:
          typeof rawStep === "string"
            ? rawStep
            : String(s["instruction"] || s["step"] || "").trim(),
        timerSeconds:
          typeof rawStep === "object" && rawStep !== null ? Number(s["timerSeconds"]) || 0 : 0,
        sensoryCue:
          typeof rawStep === "object" && rawStep !== null && s["sensoryCue"]
            ? s["sensoryCue"]
            : undefined,
      };
    });
    assertNoServerAllergenViolations(
      adaptedSteps.map((s) => s.instruction),
      allergens,
      customDietaryBlocks,
      "step_adaptation",
    );
    return returnWithHeaders({
      adaptedSteps,
    });
  }

  if (isTierReconstruction) {
    const reconstructed = Array.isArray(resultObj["reconstructedSteps"])
      ? (resultObj["reconstructedSteps"] as unknown[])
      : Array.isArray(resultObj["steps"])
        ? (resultObj["steps"] as unknown[])
        : Array.isArray(rawResult)
          ? (rawResult as unknown[])
          : [];
    if (reconstructed.length === 0) {
      throw new Error("No reconstructed steps returned in response");
    }
    const startIndex = Number(tierReconstructionContext?.["currentStepIndex"] ?? 0) + 1;
    const reconstructedSteps = reconstructed.map((rawStep, idx: number) => {
      const s = (typeof rawStep === "object" && rawStep !== null ? rawStep : {}) as LooseRecord;
      const sensoryCue = s["sensoryCue"] as LooseRecord | undefined;
      return {
        stepNumber: typeof s["stepNumber"] === "number" ? s["stepNumber"] : startIndex + idx,
        instruction:
          typeof rawStep === "string"
            ? rawStep
            : String(s["instruction"] || s["step"] || "").trim(),
        timerSeconds:
          typeof rawStep === "object" && rawStep !== null ? Number(s["timerSeconds"]) || 0 : 0,
        visualCue:
          typeof rawStep === "object" && rawStep !== null
            ? s["visualCue"] || sensoryCue?.["cueText"]
            : undefined,
        stoveActionAdvice:
          typeof rawStep === "object" && rawStep !== null ? s["stoveActionAdvice"] : undefined,
      };
    });
    const summary = String(resultObj["summary"] || "").trim();
    assertNoServerAllergenViolations(
      [...reconstructedSteps.map((s) => s.instruction), summary],
      allergens,
      customDietaryBlocks,
      "tier_reconstruction",
    );
    return returnWithHeaders({
      reconstructedSteps,
      timeAdjustmentMinutes: Number(resultObj["timeAdjustmentMinutes"]) || 0,
      summary,
    });
  }

  if (body.isThreeNightPlan) {
    const planObj = resultObj["plan"] as LooseRecord | undefined;
    let rawNights: LooseRecord[] = [];
    if (Array.isArray(resultObj["nights"])) rawNights = resultObj["nights"] as LooseRecord[];
    else if (Array.isArray(planObj?.["nights"])) rawNights = planObj["nights"] as LooseRecord[];
    else if (Array.isArray(resultObj["days"])) rawNights = resultObj["days"] as LooseRecord[];
    else if (Array.isArray(resultObj["meals"])) rawNights = resultObj["meals"] as LooseRecord[];
    else if (Array.isArray(rawResult)) rawNights = rawResult as LooseRecord[];

    if (rawNights.length < 3 && rawNights.length > 0) {
      const archetypesPool = [
        "glazed-skillet",
        "grain-bowl",
        "crispy-hash",
        "curry-stew",
        "wrap-flatbread",
        "pasta-emulsion",
      ];
      while (rawNights.length < 3) {
        const nextNightNum = rawNights.length + 1;
        const usedArchetypes = new Set(
          rawNights.map((n) => {
            const d = n["dish"] as LooseRecord | undefined;
            return String(n["archetype"] || d?.["archetype"] || "").toLowerCase();
          }),
        );
        const chosenArchetype = archetypesPool.find((a) => !usedArchetypes.has(a)) || "crispy-hash";
        const usedIngNames = new Set(
          rawNights
            .flatMap((n) => {
              const ingUsed = Array.isArray(n["ingredientsUsed"])
                ? (n["ingredientsUsed"] as string[])
                : [];
              const pDetails = Array.isArray(n["portionDetails"])
                ? (n["portionDetails"] as Array<{ name?: string }>).map((p) =>
                    String(p?.name || ""),
                  )
                : [];
              return ingUsed.concat(pDetails);
            })
            .map((s: string) =>
              String(s)
                .toLowerCase()
                .replace(/\s*\([^)]*\)/g, "")
                .trim(),
            ),
        );
        const remainingPantry = ediblePantry.filter(
          (p) => !usedIngNames.has(p.name.toLowerCase().trim()),
        );
        const finaleIngredients = (
          remainingPantry.length > 0 ? remainingPantry : ediblePantry
        ).slice(0, 3);
        const primaryIngName = finaleIngredients[0]?.name || "Pantry";

        rawNights.push({
          nightNumber: nextNightNum,
          title:
            nextNightNum === 3
              ? pickLocalized(
                  lang,
                  `Grand ${primaryIngName} Finale Skillet`,
                  `Финальная сковорода с ${primaryIngName}`,
                  `Finale Pfanne mit ${primaryIngName}`,
                )
              : pickLocalized(
                  lang,
                  `Crispy Savory ${primaryIngName} Sizzle`,
                  `Ароматная сковорода с ${primaryIngName}`,
                  `Knusprige Pfanne mit ${primaryIngName}`,
                ),
          subtitle:
            nextNightNum === 3
              ? pickLocalized(
                  lang,
                  "A satisfying grand finale dinner utilizing remaining fresh ingredients.",
                  "Сытный финальный ужин из оставшихся свежих продуктов.",
                  "Ein sättigendes Abschlussgericht aus den restlichen frischen Zutaten.",
                )
              : pickLocalized(
                  lang,
                  "A hearty weeknight meal keeping momentum in your fridge depletion arc.",
                  "Сытный ужин, который помогает полностью использовать запасы холодильника.",
                  "Ein herzhaftes Feierabendgericht für Ihren 3-Tage-Vorratsplan.",
                ),
          archetype: chosenArchetype,
          timeMinutes: 20,
          rolloverNote:
            nextNightNum === 3
              ? pickLocalized(
                  lang,
                  "Exhaust remaining produce, dairy, and seasonings to leave an empty crisper drawer.",
                  "Доиспользуйте оставшиеся овощи, молочные продукты и специи до чистого холодильника.",
                  "Restliches Gemüse, Milchprodukte und Gewürze vollständig aufbrauchen.",
                )
              : pickLocalized(
                  lang,
                  "Portion ingredients evenly and reserve remaining items for tomorrow night's finale.",
                  "Разделите продукты равномерно и сохраните остаток для финала завтрашнего дня.",
                  "Zutaten gleichmäßig aufteilen und den Rest für das Finale morgen aufbewahren.",
                ),
          ingredientsUsed: finaleIngredients.map((i) => i.name),
          portionDetails: finaleIngredients.map((i) => ({
            name: i.name,
            amount: i.amount || "100g",
          })),
        });
      }
    }

    if (rawNights.length < 3) {
      throw new Error("3-Night plan response must contain at least 3 nights");
    }
    rawNights = rawNights.slice(0, 3);

    const mappedNights = rawNights.map((n, idx: number) => {
      const nightNum = (idx + 1) as 1 | 2 | 3;
      const nDish = (n["dish"] || {}) as LooseRecord;
      const nDishTiers = (nDish["tiers"] || {}) as Record<string, LooseRecord>;
      const dishTitle = String(
        n["title"] ||
          nDish["title"] ||
          pickLocalized(
            lang,
            `Night ${nightNum} Dinner`,
            `Ужин ${nightNum}`,
            `Abendessen ${nightNum}`,
          ),
      ).trim();
      const dishSubtitle = String(
        n["subtitle"] ||
          nDish["subtitle"] ||
          pickLocalized(
            lang,
            "A zero-waste weeknight dinner.",
            "Ужин без остатков на каждый день.",
            "Ein Zero-Waste-Abendessen für den Alltag.",
          ),
      ).trim();
      const timeMins =
        Number(n["timeMinutes"]) || Number(nDishTiers["basic"]?.["timeMinutes"]) || 20;
      const archetype = String(n["archetype"] || nDish["archetype"] || "toss").trim();
      const usedIngs: string[] = Array.isArray(n["ingredientsUsed"])
        ? (n["ingredientsUsed"] as string[])
        : Array.isArray(nDish["ingredients"])
          ? (nDish["ingredients"] as Array<string | { name?: string }>).map((i) =>
              typeof i === "string" ? i : String(i?.name || ""),
            )
          : [];

      const initialIngredients = usedIngs.map((ingName: string) => {
        const pMatch = ediblePantry.find((p) => isIngredientMatch(p.name, ingName));
        const lower = ingName.toLowerCase();
        let defaultPortionG = 200;
        const targetServings = servings || 2;
        if (/chicken|beef|pork|tofu|salmon|tuna|fish|turkey|shrimp|meat|steak|egg/i.test(lower)) {
          defaultPortionG = 150 * targetServings;
        } else if (
          /pasta|noodle|rice|spaghetti|quinoa|oat|potato|couscous|buckwheat/i.test(lower)
        ) {
          defaultPortionG = 100 * targetServings;
        } else if (
          /broccoli|spinach|carrot|pepper|onion|mushroom|zucchini|cabbage|tomato/i.test(lower)
        ) {
          defaultPortionG = 80 * targetServings;
        }
        return {
          name: ingName,
          amount: resolveRecipePortion(`${defaultPortionG}g`, pMatch?.amount),
        };
      });

      const existingTiers = (n["tiers"] || nDish["tiers"]) as
        Record<string, { steps?: unknown[] }> | undefined;
      const hasHydratedTiers = Boolean(
        existingTiers && (existingTiers["basic"]?.steps?.length || 0) > 0,
      );
      const dishObj: LooseRecord = {
        id: `dish_plan_${nightNum}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        title: dishTitle,
        subtitle: dishSubtitle,
        description: dishSubtitle,
        timeMinutes: timeMins,
        archetype,
        servings: servings || 2,
        vibeTags: [vibeText || "Zero-Waste", archetype],
        source,
        isHydrated: hasHydratedTiers,
        tiers: hasHydratedTiers
          ? existingTiers
          : {
              lazy: {
                id: "lazy",
                title: pickLocalized(
                  lang,
                  `${dishTitle} (Quick)`,
                  `${dishTitle} (Быстро)`,
                  `${dishTitle} (Schnell)`,
                ),
                timeMinutes: Math.max(12, timeMins - 5),
                ingredients: initialIngredients,
                steps: [
                  {
                    stepNumber: 1,
                    instruction: pickLocalized(
                      lang,
                      `Prep ${usedIngs.slice(0, 2).join(" and ") || "ingredients"}.`,
                      `Подготовьте ${usedIngs.slice(0, 2).join(" и ") || "ингредиенты"}.`,
                      `${usedIngs.slice(0, 2).join(" und ") || "Zutaten"} vorbereiten.`,
                    ),
                  },
                  {
                    stepNumber: 2,
                    instruction: pickLocalized(
                      lang,
                      `Cook in skillet over medium heat for ${Math.max(10, timeMins - 5)} minutes until tender.`,
                      `Готовьте на сковороде на среднем огне ${Math.max(10, timeMins - 5)} минут до готовности.`,
                      `In der Pfanne bei mittlerer Hitze ${Math.max(10, timeMins - 5)} Minuten gar braten.`,
                    ),
                  },
                  {
                    stepNumber: 3,
                    instruction: pickLocalized(
                      lang,
                      "Season to taste and serve immediately.",
                      "Приправьте по вкусу и сразу подавайте.",
                      "Nach Geschmack würzen und sofort servieren.",
                    ),
                  },
                ],
              },
              basic: {
                id: "basic",
                title: dishTitle,
                timeMinutes: timeMins,
                ingredients: initialIngredients,
                steps: [
                  {
                    stepNumber: 1,
                    instruction: pickLocalized(
                      lang,
                      `Portion and prep ${usedIngs.join(", ") || "ingredients"}.`,
                      `Разделите и подготовьте ${usedIngs.join(", ") || "ингредиенты"}.`,
                      `${usedIngs.join(", ") || "Zutaten"} portionieren und vorbereiten.`,
                    ),
                  },
                  {
                    stepNumber: 2,
                    instruction: pickLocalized(
                      lang,
                      `Heat pan and cook aromatics and main items, about ${Math.floor(timeMins * 0.6)} minutes.`,
                      `Разогрейте сковороду и обжарьте основу около ${Math.floor(timeMins * 0.6)} минут.`,
                      `Pfanne erhitzen und Hauptzutaten ca. ${Math.floor(timeMins * 0.6)} Minuten anbraten.`,
                    ),
                  },
                  {
                    stepNumber: 3,
                    instruction: pickLocalized(
                      lang,
                      "Combine remaining ingredients, reduce sauce, and adjust seasoning.",
                      "Добавьте оставшиеся продукты, уварите соус и отрегулируйте вкус.",
                      "Restliche Zutaten zugeben, Sauce einkochen und abschmecken.",
                    ),
                  },
                  {
                    stepNumber: 4,
                    instruction: pickLocalized(
                      lang,
                      "Plate hot and garnish.",
                      "Выложите горячим и украсьте перед подачей.",
                      "Heiß anrichten und garnieren.",
                    ),
                  },
                ],
              },
              chef: {
                id: "chef",
                title: pickLocalized(
                  lang,
                  `${dishTitle} (Elevated)`,
                  `${dishTitle} (Шеф)`,
                  `${dishTitle} (Verfeinert)`,
                ),
                timeMinutes: timeMins + 10,
                ingredients: initialIngredients,
                steps: [
                  {
                    stepNumber: 1,
                    instruction: pickLocalized(
                      lang,
                      `Mise en place: prep ${usedIngs.join(", ") || "ingredients"}.`,
                      `Подготовка: нарежьте и подготовьте ${usedIngs.join(", ") || "ингредиенты"}.`,
                      `Mise en place: ${usedIngs.join(", ") || "Zutaten"} fein vorbereiten.`,
                    ),
                  },
                  {
                    stepNumber: 2,
                    instruction: pickLocalized(
                      lang,
                      "Build deep fond in pan and balance heat transitions.",
                      "Создайте насыщенную золотистую корочку и контролируйте температуру.",
                      "Kräftigen Bratensatz in der Pfanne aufbauen und Hitze gezielt steuern.",
                    ),
                  },
                  {
                    stepNumber: 3,
                    instruction: pickLocalized(
                      lang,
                      "Incorporate aromatics, baste, and adjust acid and seasoning.",
                      "Добавьте ароматные акценты, глазируйте и сбалансируйте вкус.",
                      "Aromaten einarbeiten, begießen und Säure sowie Würze abstimmen.",
                    ),
                  },
                  {
                    stepNumber: 4,
                    instruction: pickLocalized(
                      lang,
                      "Rest protein if applicable, then plate with visual contrast.",
                      "Дайте основе немного отдохнуть и аккуратно выложите на тарелку.",
                      "Kurz ruhen lassen und kontrastreich auf dem Teller anrichten.",
                    ),
                  },
                ],
              },
            },
      };
      normalizeDishConcept(dishObj as Parameters<typeof normalizeDishConcept>[0]);
      const localizedDishObj =
        !hasHydratedTiers && lang !== "en"
          ? localizeDishConcept(dishObj as unknown as DishConcept, lang)
          : dishObj;

      return {
        nightNumber: nightNum,
        dish: localizedDishObj,
        timeMinutes: timeMins,
        archetype,
        rolloverNote: String(
          n["rolloverNote"] ||
            pickLocalized(
              lang,
              `Cook tonight's dinner; save remaining for Night ${nightNum < 3 ? nightNum + 1 : "leftovers"}.`,
              `Приготовьте сегодняшний ужин; остаток используйте для ${nightNum < 3 ? `Дня ${nightNum + 1}` : "следующего приёма пищи"}.`,
              `Heutiges Abendessen zubereiten; Rest für ${nightNum < 3 ? `Tag ${nightNum + 1}` : "Resteessen"} aufbewahren.`,
            ),
        ).trim(),
        ingredientsUsed: usedIngs,
        isCompleted: false,
      };
    });

    const threeNightAuditTexts: string[] = [];
    rawNights.forEach((rawNight, idx) => {
      const pDetails = Array.isArray(rawNight["portionDetails"])
        ? (rawNight["portionDetails"] as Array<{ name?: unknown }>)
        : [];
      for (const p of pDetails) {
        if (typeof p?.name === "string") threeNightAuditTexts.push(p.name);
      }
      const mapped = mappedNights[idx];
      if (!mapped) return;
      const d = mapped.dish as LooseRecord;
      if (typeof d["title"] === "string") threeNightAuditTexts.push(d["title"]);
      if (typeof d["subtitle"] === "string") threeNightAuditTexts.push(d["subtitle"]);
      threeNightAuditTexts.push(...mapped.ingredientsUsed);
      const dTiers = (d["tiers"] || {}) as Record<string, unknown>;
      threeNightAuditTexts.push(
        ...collectTierTexts(dTiers["lazy"]),
        ...collectTierTexts(dTiers["basic"]),
        ...collectTierTexts(dTiers["chef"]),
      );
    });
    assertNoServerAllergenViolations(
      threeNightAuditTexts,
      allergens,
      customDietaryBlocks,
      "three_night_plan",
    );

    return returnWithHeaders({
      id: `plan_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      nights: mappedNights,
      perishablesExhausted: Array.isArray(resultObj["perishablesExhausted"])
        ? resultObj["perishablesExhausted"]
        : ediblePantry.map((p) => p.name),
      depletionPercent:
        typeof resultObj["depletionPercent"] === "number" ? resultObj["depletionPercent"] : 100,
    });
  }

  if (body.isVoiceExtraction) {
    const rawDetected = Array.isArray(resultObj["detectedIngredients"])
      ? (resultObj["detectedIngredients"] as unknown[])
      : Array.isArray(resultObj["ingredients"])
        ? (resultObj["ingredients"] as unknown[])
        : [];
    return returnWithHeaders({
      detectedIngredients: rawDetected
        .map((rawItem) => {
          const i = (typeof rawItem === "object" && rawItem !== null ? rawItem : {}) as LooseRecord;
          return {
            name: String(i["name"] || (typeof rawItem === "string" ? rawItem : "")).trim(),
            amount: i["amount"] ? String(i["amount"]).trim() : undefined,
            confidence: i["confidence"] === "medium" ? "medium" : "high",
            category: i["category"] ? String(i["category"]).trim() : "Pantry",
          };
        })
        .filter((i) => i.name.length > 0),
    });
  }

  if (isConceptRoulette) {
    let concepts = Array.isArray(resultObj["concepts"])
      ? ([...resultObj["concepts"]] as LooseRecord[])
      : [];
    if (concepts.length === 0 && Array.isArray(rawResult)) {
      concepts = [...(rawResult as LooseRecord[])];
    }
    concepts = concepts.filter(
      (c) =>
        c &&
        typeof c === "object" &&
        collectTextAllergenViolations(
          [
            typeof c["title"] === "string" ? c["title"] : "",
            typeof c["subtitle"] === "string" ? c["subtitle"] : "",
          ],
          allergens,
          customDietaryBlocks,
        ).length === 0,
    );
    if (concepts.length < 3) {
      const fallbacks = getFallbackConceptRoulette({ ...body, language: lang });
      for (const fb of fallbacks) {
        if (concepts.length >= 3) break;
        if (!concepts.some((c) => c["title"] === fb["title"])) {
          concepts.push({ ...fb, source });
        }
      }
    }
    concepts = concepts.slice(0, 3);
    concepts.forEach((c, idx: number) => {
      c["source"] = c["source"] || source;
      c["generationId"] = generationId;
      c["id"] = c["id"] || `concept-${idx + 1}`;
      c["isHydrated"] = false;
      c["tiers"] = c["tiers"] || {};
      normalizeDishConcept(c as Parameters<typeof normalizeDishConcept>[0]);
    });
    return returnWithHeaders({ generationId, concepts });
  }

  if (isHydration) {
    if (resultObj["dish"] && typeof resultObj["dish"] === "object") {
      resultObj = { ...resultObj, ...(resultObj["dish"] as LooseRecord) };
    } else if (resultObj["recipe"] && typeof resultObj["recipe"] === "object") {
      resultObj = { ...resultObj, ...(resultObj["recipe"] as LooseRecord) };
    } else if (resultObj["data"] && typeof resultObj["data"] === "object") {
      resultObj = { ...resultObj, ...(resultObj["data"] as LooseRecord) };
    }

    const targetTierKey =
      body.targetTier === "lazy" || body.targetTier === "chef" || body.targetTier === "basic"
        ? body.targetTier
        : "basic";

    const dishSub = resultObj["dish"] as LooseRecord | undefined;
    const recipeSub = resultObj["recipe"] as LooseRecord | undefined;
    const singleTier =
      resultObj["tier"] ||
      resultObj[targetTierKey] ||
      (resultObj["steps"] ? resultObj : null) ||
      (dishSub?.["steps"] ? dishSub : null) ||
      (recipeSub?.["steps"] ? recipeSub : null);

    let rawTiers =
      resultObj["tiers"] ||
      (resultObj["lazy"] || resultObj["basic"] || resultObj["chef"] ? resultObj : null) ||
      dishSub?.["tiers"] ||
      recipeSub?.["tiers"];

    if (Array.isArray(rawTiers)) {
      const mapped: LooseRecord = {};
      (rawTiers as LooseRecord[]).forEach((t, idx: number) => {
        const key = String(t?.["id"] || (idx === 0 ? "lazy" : idx === 1 ? "basic" : "chef"));
        mapped[key] = t;
      });
      rawTiers = mapped;
    }

    if (!rawTiers && singleTier && typeof singleTier === "object") {
      rawTiers = { [targetTierKey]: singleTier };
    }
    if (!rawTiers || typeof rawTiers !== "object") {
      throw new Error("Hydration response missing tiers object");
    }

    const tiersObj = { ...(rawTiers as Record<string, { steps?: unknown[] }>) };
    const chefLen = tiersObj["chef"]?.steps?.length ?? 0;
    const basicLen = tiersObj["basic"]?.steps?.length ?? 0;
    const lazyLen = tiersObj["lazy"]?.steps?.length ?? 0;
    if (chefLen > 0 && chefLen < 5) {
      throw new Error(
        `Chef tier hydration under-delivered steps: requires >= 5 steps (got ${chefLen})`,
      );
    }
    if (basicLen > 0 && basicLen < 3) {
      throw new Error(
        `Basic tier hydration under-delivered steps: requires >= 3 steps (got ${basicLen})`,
      );
    }
    if (lazyLen > 0 && lazyLen < 2) {
      throw new Error(
        `Lazy tier hydration under-delivered steps: requires >= 2 steps (got ${lazyLen})`,
      );
    }

    if (targetTier) {
      if (!tiersObj[targetTierKey]?.steps?.length) {
        throw new Error(`Hydration response missing requested tier '${targetTierKey}'`);
      }
    } else if (lazyLen < 2 || basicLen < 3 || chefLen < 5) {
      throw new Error(
        "Hydration response missing or under-delivered steps across required tiers (lazy, basic, chef)",
      );
    }

    normalizeTiersObject(tiersObj as Parameters<typeof normalizeTiersObject>[0], servings);
    clampTiersToNightPortions(
      tiersObj as Parameters<typeof clampTiersToNightPortions>[0],
      nightPortions,
    );
    assertNoServerAllergenViolations(
      [
        ...collectTierTexts(tiersObj["lazy"]),
        ...collectTierTexts(tiersObj["basic"]),
        ...collectTierTexts(tiersObj["chef"]),
      ],
      allergens,
      customDietaryBlocks,
      "hydration",
    );
    const hydrationAudit = auditCulinaryPhysicsSanity(
      {
        title: stubTitle || "Dinner",
        tiers: tiersObj as unknown as DishConcept["tiers"],
      } as DishConcept,
      pantry,
    );
    if (!hydrationAudit.valid) {
      throw new Error(
        `LLM hydration violated culinary physics sanity: ${hydrationAudit.violations[0]}`,
      );
    }
    return returnWithHeaders({ generationId, tiers: tiersObj, source });
  }

  if (isAlternates) {
    const rawAlts = Array.isArray(rawResult)
      ? rawResult
      : resultObj["alternates"] ||
        resultObj["dishes"] ||
        resultObj["concepts"] ||
        resultObj["alternatives"] ||
        resultObj["recipes"] ||
        [];
    if (!Array.isArray(rawAlts) || rawAlts.length === 0) {
      throw new Error("No alternates returned in response");
    }
    const alts = (rawAlts as LooseRecord[])
      .filter((a) => a && typeof a === "object")
      .filter(
        (a) =>
          collectTextAllergenViolations(
            [
              typeof a["title"] === "string" ? a["title"] : "",
              typeof a["subtitle"] === "string" ? a["subtitle"] : "",
            ],
            allergens,
            customDietaryBlocks,
          ).length === 0,
      )
      .map((a, idx: number) => {
        a["source"] = source;
        a["generationId"] = generationId;
        a["id"] = a["id"] || `alt-${generationId}-${idx + 1}`;
        a["isHydrated"] = false;
        normalizeDishConcept(a as Parameters<typeof normalizeDishConcept>[0]);
        return a as unknown as DishConcept;
      });

    if (alts.length < 2) {
      const fallbacks = getFallbackAlternates({ ...body, language: lang }, primaryTitle);
      while (alts.length < 2 && fallbacks.length > 0) {
        const fb = fallbacks.shift();
        if (fb) {
          fb.generationId = generationId;
          fb.isHydrated = true;
          alts.push(fb);
        }
      }
    }
    return returnWithHeaders(alts.slice(0, 2));
  }

  // Standard single-dish flow
  if (resultObj["dish"] && typeof resultObj["dish"] === "object") {
    resultObj = { ...resultObj, ...(resultObj["dish"] as LooseRecord) };
  } else if (resultObj["recipe"] && typeof resultObj["recipe"] === "object") {
    resultObj = { ...resultObj, ...(resultObj["recipe"] as LooseRecord) };
  } else if (resultObj["data"] && typeof resultObj["data"] === "object") {
    resultObj = { ...resultObj, ...(resultObj["data"] as LooseRecord) };
  }

  resultObj["source"] = source;
  resultObj["generationId"] = generationId;
  const activeTierKey = (targetTier || energyLevel || "basic") as TierId;

  if (Array.isArray(resultObj["tiers"])) {
    const mapped: LooseRecord = {};
    (resultObj["tiers"] as LooseRecord[]).forEach((t, idx: number) => {
      const key = String(t?.["id"] || (idx === 0 ? "lazy" : idx === 1 ? "basic" : "chef"));
      mapped[key] = t;
    });
    resultObj["tiers"] = mapped;
  }

  if (!resultObj["tiers"]) {
    if (resultObj["tier"] && typeof resultObj["tier"] === "object") {
      resultObj["tiers"] = { [activeTierKey]: resultObj["tier"] };
    } else if (resultObj[activeTierKey] && typeof resultObj[activeTierKey] === "object") {
      resultObj["tiers"] = { [activeTierKey]: resultObj[activeTierKey] };
    } else if (resultObj["lazy"] || resultObj["basic"] || resultObj["chef"]) {
      resultObj["tiers"] = {
        ...(resultObj["lazy"] ? { lazy: resultObj["lazy"] } : {}),
        ...(resultObj["basic"] ? { basic: resultObj["basic"] } : {}),
        ...(resultObj["chef"] ? { chef: resultObj["chef"] } : {}),
      };
    } else if (Array.isArray(resultObj["steps"]) && (resultObj["steps"] as unknown[]).length > 0) {
      const mins =
        Number(resultObj["timeMinutes"]) ||
        (activeTierKey === "lazy" ? 15 : activeTierKey === "chef" ? 32 : 22);
      resultObj["tiers"] = {
        [activeTierKey]: {
          id: activeTierKey,
          title: resultObj["title"] || "Dinner",
          badge:
            activeTierKey === "lazy"
              ? "1-Vessel"
              : activeTierKey === "chef"
                ? "Layered Chef"
                : "2-Pan Basic",
          description: resultObj["subtitle"] || resultObj["description"] || "",
          timeMinutes: mins,
          timeEstimate: `${mins} min`,
          equipment,
          ingredients: resultObj["ingredients"] || [],
          steps: resultObj["steps"],
        },
      };
    }
  }

  validateDishConcept(resultObj as Parameters<typeof validateDishConcept>[0], activeTierKey);
  const tiersRecord = resultObj["tiers"] as Record<string, { steps?: unknown[] }>;
  (["lazy", "basic", "chef"] as const).forEach((tKey) => {
    if (!tiersRecord[tKey]?.steps?.length) {
      tiersRecord[tKey] = createServerStubTier(
        tKey,
        String(resultObj["title"] || stubTitle || "Dinner"),
        lang,
      );
    }
  });
  resultObj["isHydrated"] = true;
  resultObj["hydratedTiers"] = (["lazy", "basic", "chef"] as const).filter(
    (tKey) => (tiersRecord[tKey]?.steps?.length || 0) > 0,
  );
  normalizeDishConcept(resultObj as Parameters<typeof normalizeDishConcept>[0]);
  const audited = auditAndReconcileDish(
    resultObj as unknown as DishConcept,
    pantry,
    strictness,
    equipment,
    allergens,
    undefined,
    customDietaryBlocks,
  );
  const physicsSanity = auditCulinaryPhysicsSanity(audited.dish, pantry);
  if (!physicsSanity.valid) {
    throw new Error(`LLM dish violated culinary physics sanity: ${physicsSanity.violations[0]}`);
  }
  return returnWithHeaders(enrichDishWithParallelismAndSinkLoad(audited.dish, { shearsOnlyMode }));
}
