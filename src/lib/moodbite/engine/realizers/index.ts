import { translateCanonicalTerm } from "../../../i18n/morphology";
import type { AppLanguage } from "../../../i18n/types";
import type { CookingStep, DishArchetype, SerializedAstNode, TierData } from "../../types";
import { realizeAstStepsDe } from "./realizeAST.de";
import { realizeAstStepsEn } from "./realizeAST.en";
import { realizeAstStepsRu } from "./realizeAST.ru";
import { localizeSensoryCueForLocale, realizeTierMetadataLocale } from "./sensoryCueCatalog";

export * from "./sensoryCueCatalog";
export { realizeAstNodeTextEn, realizeAstStepsEn } from "./realizeAST.en";
export { realizeAstNodeTextRu, realizeAstStepsRu } from "./realizeAST.ru";
export { realizeAstNodeTextDe, realizeAstStepsDe } from "./realizeAST.de";

export type SupportedApplianceMode =
  "stovetop" | "air_fryer" | "sheet_pan" | "microwave" | "instant_pot";

/**
 * Realizes a language-neutral `SerializedAstNode[]` tree directly into
 * localized `CookingStep[]` for `en`, `ru`, or `de`.
 */
export function realizeAstStepsForLocale(
  astNodes: SerializedAstNode[],
  seasoningStaples: { salt?: string | undefined; pepper?: string | undefined },
  lang: AppLanguage = "en",
): CookingStep[] {
  if (lang === "ru") return realizeAstStepsRu(astNodes, seasoningStaples);
  if (lang === "de") return realizeAstStepsDe(astNodes, seasoningStaples);
  return realizeAstStepsEn(astNodes, seasoningStaples);
}

/**
 * Enforces the 5-step Chef culinary contract natively in any supported language.
 */
export function enforceChefFiveStepContractLocale(
  rawSteps: CookingStep[],
  applianceMode: SupportedApplianceMode,
  primaryVesselLabel: string,
  hasMeatProtein: boolean = true,
  lang: AppLanguage = "en",
): CookingStep[] {
  const expanded = [...rawSteps];
  const hasPreheatStep = expanded.some((s) =>
    /^(?:warm the (?:pot|wok|skillet|pan)|preheat the (?:air fryer basket|lined sheet pan|instant pot)|set out a deep microwave|прогрейте (?:кастрюлю|вок|сковороду|корзину)|разогрейте противень|включите чашу скороварки|подготовьте глубокую миску|den korb der heißluftfritteuse|das mit backpapier|den schnellkochtopf|den topf|die pfanne|eine tiefe mikrowellengeeignete)/i.test(
      s.instruction,
    ),
  );
  const alreadyHeatsCookingFat = expanded.some(
    (s) =>
      /^(?:Heat|Warm|Melt|Разогрейте|Прогрейте|Растопите)\s+\*\*/i.test(s.instruction) ||
      /^\*\*[^*]+\*\*\s+.*?(?:erhitzen|schmelzen|erwärmen)\./i.test(s.instruction),
  );

  if (!hasPreheatStep && (hasMeatProtein || !alreadyHeatsCookingFat)) {
    const vesselText =
      lang === "ru"
        ? applianceMode === "air_fryer"
          ? "Прогрейте корзину аэрогриля 2 минуты, чтобы конвекция сразу дала румяную корочку."
          : applianceMode === "sheet_pan"
            ? "Разогрейте противень с пергаментом 2 минуты для ровного жара по всей поверхности."
            : applianceMode === "microwave"
              ? "Подготовьте глубокую миску для микроволновки и проверьте плотность крышки."
              : applianceMode === "instant_pot"
                ? "Включите чашу скороварки в режиме обжарки на 1 минуту до равномерного прогрева."
                : primaryVesselLabel === "pot"
                  ? "Прогрейте кастрюлю на среднем огне 1 минуту для равномерного распределения тепла."
                  : "Прогрейте сковороду на среднем огне 1 минуту для равномерного жара по всей поверхности."
        : lang === "de"
          ? applianceMode === "air_fryer"
            ? "Den Korb der Heißluftfritteuse 2 Minuten vorheizen, damit Heißluft sofort für krosse Ränder sorgt."
            : applianceMode === "sheet_pan"
              ? "Das mit Backpapier belegte Blech 2 Minuten vorheizen, um gleichmäßige Hitze aufzubauen."
              : applianceMode === "microwave"
                ? "Eine tiefe mikrowellengeeignete Schüssel mit passender Abdeckung bereitstellen."
                : applianceMode === "instant_pot"
                  ? "Den Schnellkochtopf 1 Minute im Anbratmodus gleichmäßig vorwärmen."
                  : primaryVesselLabel === "pot"
                    ? "Den Topf 1 Minute bei mittlerer Hitze gleichmäßig erwärmen."
                    : "Die Pfanne 1 Minute bei mittlerer Hitze gleichmäßig erwärmen."
          : applianceMode === "air_fryer"
            ? "Preheat the air fryer basket for 2 minutes so rapid convection heat crisps surfaces on contact."
            : applianceMode === "sheet_pan"
              ? "Preheat the lined sheet pan for 2 minutes to establish even radiant heat across the surface."
              : applianceMode === "microwave"
                ? "Set out a deep microwave-safe bowl and vented cover for even steam circulation."
                : applianceMode === "instant_pot"
                  ? "Preheat the Instant Pot inner pot on Sauté mode for 1 minute to establish even contact."
                  : `Warm the ${primaryVesselLabel} over medium heat for 1 minute to establish even thermal contact across the cooking surface.`;

    const preheatStep: CookingStep = {
      stepNumber: 1,
      phase: "base",
      instruction: vesselText,
      timerSeconds: 60,
      sensoryCue: localizeSensoryCueForLocale(
        {
          type: "touch",
          cueText: "Even radiant warmth rises steadily above the cooking surface",
        },
        lang,
      ),
    };
    const firstHeatIdx = expanded.findIndex((s) => s.phase !== "prep");
    expanded.splice(firstHeatIdx >= 0 ? firstHeatIdx : 0, 0, preheatStep);
  } else if (!hasMeatProtein && expanded.length < 5) {
    const miseText =
      lang === "ru"
        ? "Подготовьте и отмерьте все ингредиенты у плиты и слегка подогрейте тарелки для подачи."
        : lang === "de"
          ? "Alle Zutaten griffbereit neben dem Herd abmessen und Servierteller leicht vorwärmen."
          : "Measure and organize all ingredients by the stove (mise en place) and warm serving bowls so assembly stays seamless.";
    expanded.unshift({
      stepNumber: 1,
      phase: "prep",
      instruction: miseText,
      timerSeconds: 60,
      sensoryCue: localizeSensoryCueForLocale(
        {
          type: "sight",
          cueText: "Ingredients pre-measured within arm's reach and plates gently warmed",
        },
        lang,
      ),
    });
  }

  if (expanded.length < 5) {
    const restText =
      lang === "ru"
        ? applianceMode === "air_fryer"
          ? "Оставьте блюдо в корзине аэрогриля без нагрева на 1 минуту, чтобы корочка стабилизировалась."
          : "Снимите посуду с огня и дайте блюду постоять 1 минуту, чтобы соки и соус равномерно распределились."
        : lang === "de"
          ? applianceMode === "air_fryer"
            ? "Im Korb der Heißluftfritteuse 1 Minute ruhen lassen, damit die Kruste stabil bleibt."
            : "Das Kochgeschirr 1 Minute vom Herd nehmen, damit sich Säfte und Sauce gleichmäßig setzen."
          : applianceMode === "air_fryer"
            ? "Let rest in the basket for 1 minute off heat so internal juices and crisp exteriors settle evenly."
            : applianceMode === "sheet_pan"
              ? "Rest on the warm sheet pan for 1 minute so juices redistribute evenly."
              : `Remove the ${primaryVesselLabel} from direct heat and rest for 1 minute so carryover warmth and juices equalize before plating.`;
    const restCue = hasMeatProtein
      ? "Surface bubbling subsides into a glossy, settled finish"
      : "Sauce turns glossy and coats every piece cleanly without pooling";
    expanded.splice(Math.max(1, expanded.length - 1), 0, {
      stepNumber: expanded.length,
      phase: "finish",
      instruction: restText,
      timerSeconds: 60,
      sensoryCue: localizeSensoryCueForLocale({ type: "sight", cueText: restCue }, lang),
    });
  }

  if (expanded.length < 5) {
    const orgText =
      lang === "ru"
        ? "Подготовьте рабочее пространство, нож и разделочную доску перед началом готовки."
        : lang === "de"
          ? "Arbeitsfläche, Messer und Brett vor dem Kochstart geordnet bereitlegen."
          : "Organize your ingredients next to the workspace for smooth, uninterrupted cooking.";
    expanded.unshift({
      stepNumber: 1,
      phase: "prep",
      instruction: orgText,
      timerSeconds: 45,
      sensoryCue: localizeSensoryCueForLocale(
        {
          type: "sight",
          cueText:
            "All ingredients cut evenly, rinsed, or patted bone-dry so heat transfers without steaming",
        },
        lang,
      ),
    });
  }

  return expanded.map((s, idx) => ({ ...s, stepNumber: idx + 1 }));
}

const ARCHETYPE_TITLE_TEMPLATES: Record<DishArchetype, { en: string; ru: string; de: string }> = {
  "pan-sear": {
    en: "Pan-Seared {pair} Skillet",
    ru: "Румяное жаркое на сковороде: {pair}",
    de: "Pfannengebratene {pair}-Pfanne",
  },
  toss: {
    en: "{pair} Skillet Toss",
    ru: "Быстрое жаркое-вокинг: {pair}",
    de: "Aromatische {pair}-Schwenkpfanne",
  },
  braise: {
    en: "One-Pan Braised {pair}",
    ru: "Томлёное рагу в одной сковороде: {pair}",
    de: "Geschmortes Ein-Pfannen-Gericht: {pair}",
  },
  hash: {
    en: "Crispy {pair} Skillet Hash",
    ru: "Хрустящий картофельный хэш: {pair}",
    de: "Knuspriges Pfannen-Hash: {pair}",
  },
  broth: {
    en: "Aromatic {pair} Broth Bowl",
    ru: "Ароматный бульон-боул: {pair}",
    de: "Aromatische {pair}-Brühe-Bowl",
  },
  frittata: {
    en: "Skillet {pair} Frittata",
    ru: "Пышная фриттата на сковороде: {pair}",
    de: "Pfannen-Frittata: {pair}",
  },
  "skillet-omelet": {
    en: "Folded {pair} Skillet Omelet",
    ru: "Нежный свёрнутый омлет: {pair}",
    de: "Gefaltetes Pfannen-Omelett: {pair}",
  },
  "composed-bowl": {
    en: "Vibrant {pair} Power Bowl",
    ru: "Свежий боул с {pair}",
    de: "Frische {pair}-Power-Bowl",
  },
  "handheld-wrap": {
    en: "Golden {pair} Skillet Wrap",
    ru: "Хрустящий ролл-мелт с {pair}",
    de: "Goldbrauner {pair}-Pfannen-Wrap",
  },
  "baked-gratin": {
    en: "Bubbling Baked {pair} Gratin",
    ru: "Золотистый гратен из духовки: {pair}",
    de: "Goldbraun überbackenes {pair}-Gratin",
  },
};

export function localizeSynthesizedTitleForLocale(params: {
  archetype: DishArchetype;
  primaryName: string;
  secondaryName?: string | undefined;
  cuisineFilter?: string | undefined;
  applianceMode?: SupportedApplianceMode | undefined;
  isSweetBreakfast?: boolean | undefined;
  hasCheeseWrap?: boolean | undefined;
  lang: AppLanguage;
}): string {
  const {
    archetype,
    primaryName,
    secondaryName,
    cuisineFilter,
    applianceMode,
    isSweetBreakfast,
    hasCheeseWrap,
    lang,
  } = params;

  const pLoc = translateCanonicalTerm(primaryName, lang);
  const sLoc = secondaryName ? translateCanonicalTerm(secondaryName, lang) : "";
  const conj = lang === "ru" ? " и " : lang === "de" ? " & " : " & ";
  const pair = sLoc ? `${pLoc}${conj}${sLoc}` : pLoc;

  let pattern =
    ARCHETYPE_TITLE_TEMPLATES[archetype]?.[lang] ?? ARCHETYPE_TITLE_TEMPLATES["pan-sear"][lang];

  if (isSweetBreakfast) {
    pattern =
      lang === "ru"
        ? `Нежная тёплая овсянка: ${pair}`
        : lang === "de"
          ? `Cremiger warmer Haferbrei: ${pair}`
          : `Creamy Stovetop ${pair} Porridge`;
    return pattern;
  }

  if (archetype === "handheld-wrap" && hasCheeseWrap) {
    pattern =
      lang === "ru"
        ? `Хрустящий мелт с сыром: {pair}`
        : lang === "de"
          ? `Goldbrauner Käse-Melt: {pair}`
          : `Golden {pair} Skillet Melt`;
  } else if (applianceMode === "air_fryer" && archetype === "pan-sear") {
    pattern =
      lang === "ru"
        ? `Хрустящее блюдо в аэрогриле: {pair}`
        : lang === "de"
          ? `Knusprig aus der Heißluftfritteuse: {pair}`
          : `Crisp Air-Fryer {pair}`;
  } else if (applianceMode === "sheet_pan" && archetype === "pan-sear") {
    pattern =
      lang === "ru"
        ? `Запечённое на противне: {pair}`
        : lang === "de"
          ? `Vom Backblech geröstet: {pair}`
          : `Roasted Sheet-Pan {pair}`;
  } else if (applianceMode === "microwave") {
    pattern =
      lang === "ru"
        ? `Быстрый паровой боул: {pair}`
        : lang === "de"
          ? `Schnelle Dampf-Bowl: {pair}`
          : `Quick Steamed {pair} Bowl`;
  } else if (applianceMode === "instant_pot") {
    pattern =
      lang === "ru"
        ? `Томлёное в скороварке: {pair}`
        : lang === "de"
          ? `Schnellkochtopf-Gericht: {pair}`
          : `Pressure-Braised {pair}`;
  }

  const base = pattern.replace("{pair}", pair);
  if (
    cuisineFilter &&
    cuisineFilter !== "Any / Auto" &&
    cuisineFilter.toLowerCase() !== "auto" &&
    cuisineFilter.toLowerCase() !== "homestyle" &&
    cuisineFilter.toLowerCase() !== "chef contemporary" &&
    lang === "en"
  ) {
    return `${cuisineFilter} ${base}`.trim();
  }
  return base;
}

/**
 * Losslessly re-realizes an entire Engine 4.0 `TierData` into any target language
 * directly from its embedded `astSnapshot` without regex string rewriting.
 */
export function realizeTierFromAstSnapshot(tier: TierData, lang: AppLanguage): TierData {
  const snap = tier.astSnapshot;
  if (!snap) return tier;

  let steps = realizeAstStepsForLocale(snap.nodes, snap.seasoningStaples, lang);
  if (tier.id === "chef") {
    steps = enforceChefFiveStepContractLocale(
      steps,
      snap.applianceMode,
      snap.primaryVesselLabel ?? "skillet",
      snap.hasMeatProtein ?? true,
      lang,
    );
  }

  const meta = realizeTierMetadataLocale({
    tierId: tier.id,
    archetype: snap.archetype,
    equipment: tier.equipment,
    timeMinutes: tier.timeMinutes,
    shearsFriendlyPrep: snap.shearsFriendlyPrep,
    emulsifyCue: snap.emulsifyCue,
    lang,
  });

  const toTasteLoc = lang === "ru" ? "по вкусу" : lang === "de" ? "nach Geschmack" : "To taste";

  const ingredients = (tier.ingredients || []).map((ing) => ({
    ...ing,
    name: translateCanonicalTerm(ing.name, lang),
    amount:
      ing.amount && /to taste|по вкусу|nach geschmack/i.test(ing.amount) ? toTasteLoc : ing.amount,
    substitutes: (ing.substitutes || []).map((s) => translateCanonicalTerm(s, lang)),
  }));

  return {
    ...tier,
    title: meta.title,
    badge: meta.badge,
    description: meta.description,
    keyTechnique: meta.keyTechnique,
    equipment: meta.equipment,
    timeEstimate: meta.timeEstimate,
    ingredients,
    steps,
    astSnapshot: snap,
  };
}
