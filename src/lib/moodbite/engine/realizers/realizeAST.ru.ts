import { formatLocalizedBoldList, inflectRu, lookupLocalizedTerm } from "../../../i18n/morphology";
import type { CookingStep, SerializedAstNode, WhileWaitingTask } from "../../types";
import {
  isBonelessCutletPoultry,
  isColdEmulsionOrDipSauce,
  isCouscousStarch,
  isDrySpiceOrSeasoning,
  isFreshSaladOrCoolItem,
  isMeltingOrSoftCheese,
  isOatPorridgeStarch,
  isRawAbsorptionGrain,
  isRawBoilPasta,
  isReadyOrFlatbreadStarch,
  isSugarOrThickPasteGlaze,
  isSweetFruitItem,
  type PrepCutType,
} from "../cookingDag";
import { localizeSensoryCueForLocale, localizeWhileWaitingTaskText } from "./sensoryCueCatalog";

/**
 * MoodBite Engine 4.0 — Wave 5.3b:
 * Native Russian Surface Realizer with Morphological Inflections
 */

function canonEn(name: string): string {
  const hit = lookupLocalizedTerm(name);
  return (hit?.canonical || name || "").toLowerCase().trim();
}

function splitNoticeNames(notice?: string): string[] {
  if (!notice) return [];
  const matches = notice.match(/\*\*([^*]+)\*\*/g);
  if (matches && matches.length > 0) {
    return matches.map((m) => m.replace(/\*\*/g, "").trim()).filter(Boolean);
  }
  return notice
    .replace(/\*\*/g, "")
    .split(/\s*(?:,|\band\b|\bи\b|\bund\b)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

function durRu(seconds: number): string {
  if (seconds < 90) return `${seconds} секунд`;
  const m = Math.max(1, Math.round(seconds / 60));
  const mod10 = m % 10;
  const mod100 = m % 100;
  if (mod10 === 1 && mod100 !== 11) return `${m} минуту`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${m} минуты`;
  return `${m} минут`;
}

function vesselRu(node: SerializedAstNode, isInto = false): string {
  if (node.applianceMode === "air_fryer") {
    return isInto ? "в корзину аэрогриля" : "в корзине аэрогриля";
  }
  if (node.applianceMode === "sheet_pan") {
    return isInto ? "на противень с пергаментом" : "на противне с пергаментом";
  }
  if (node.applianceMode === "microwave") {
    return isInto ? "в посуду для микроволновки" : "в миске для микроволновки";
  }
  if (node.applianceMode === "instant_pot") {
    return isInto ? "в чашу скороварки" : "в чаше скороварки";
  }
  if (/separate pot/i.test(node.vesselPhrase)) {
    return isInto
      ? "в отдельную кастрюлю с кипящей подсоленной водой"
      : "в отдельной кастрюле с кипящей подсоленной водой";
  }
  if (/\bpot\b/i.test(node.vesselPhrase)) {
    return isInto ? "в глубокую кастрюлю" : "в кастрюле";
  }
  return isInto ? "в сковороду" : "в сковороде";
}

function heatRu(node: SerializedAstNode): string {
  if (node.applianceMode === "air_fryer") {
    const t = node.tempC >= 190 ? 200 : node.tempC >= 165 ? 180 : 160;
    return `при ${t}°C`;
  }
  if (node.applianceMode === "sheet_pan") {
    const t = node.tempC >= 195 ? 215 : 200;
    return `при ${t}°C`;
  }
  if (node.applianceMode === "microwave") {
    return "на высокой мощности (900 Вт)";
  }
  if (node.applianceMode === "instant_pot") {
    if (node.heatLevel === "off") return "в режиме поддержания тепла";
    return node.tempC >= 160 ? "в режиме обжарки" : "при высоком давлении";
  }
  switch (node.heatLevel) {
    case "high":
      return "на сильном огне";
    case "medium_high":
      return "на средне-сильном огне";
    case "medium":
      return "на среднем огне";
    case "medium_low":
      return "на средне-слабом огне";
    case "low":
      return "на слабом огне";
    case "off":
    default:
      return "сняв с огня";
  }
}

function cutAdjRu(cut: string): string {
  switch (cut as PrepCutType) {
    case "dice":
      return "нарезанный ";
    case "cube":
      return "кубиками ";
    case "slice":
      return "ломтиками ";
    case "florets":
      return "разобранную на соцветия ";
    case "mince":
      return "измельчённый ";
    case "tear":
      return "рваную зелень ";
    default:
      return "";
  }
}

function formatPrepRu(cut: string, names: string[], saltName?: string): string {
  const accList = formatLocalizedBoldList(names, "ru", "acc");
  const isPoultry = names.some((n) => isBonelessCutletPoultry(canonEn(n)));
  const saltClause = saltName ? ` и приправьте **${inflectRu(saltName, "ins")}**` : "";
  switch (cut as PrepCutType) {
    case "pat_dry":
      return isPoultry
        ? `нарежьте ${accList} ровными кусочками по 1,5 см, обсушите бумажным полотенцем${saltClause}`
        : `тщательно обсушите ${accList} бумажным полотенцем${saltClause}`;
    case "cube":
      return `нарежьте ${accList} ровными кубиками`;
    case "dice":
      return `мелко нарежьте ${accList}`;
    case "slice":
      return names.some((n) => isReadyOrFlatbreadStarch(n))
        ? `нарежьте ${accList} ломтиками для поджаривания или подачи`
        : `нарежьте ${accList} тонкими ломтиками`;
    case "florets":
      return `разберите ${accList} на ровные соцветия`;
    case "mince":
      return `мелко измельчите ${accList}`;
    case "tear":
      return `крупно порвите ${accList} руками`;
    case "whisk":
      return `взбейте ${accList} в миске${saltName ? ` со щепоткой **${inflectRu(saltName, "gen")}**` : ""} до однородности`;
    case "rinse":
      return `тщательно промойте и откиньте ${accList} на дуршлаг`;
    default:
      return `подготовьте ${accList}`;
  }
}

export function realizeAstNodeTextRu(
  node: SerializedAstNode,
  seasoningStaples: { salt?: string | undefined; pepper?: string | undefined },
): string {
  const durStr = durRu(node.durationSeconds);
  const targetNames = node.immediateTargets.map((t) => t.name);
  const accBold = formatLocalizedBoldList(targetNames, "ru", "acc");
  const insBold = formatLocalizedBoldList(targetNames, "ru", "ins");
  const vessel = vesselRu(node);
  const intoVessel = vesselRu(node, true);
  const heat = heatRu(node);
  const cuisineLower = (node.cuisineFilter || "").toLowerCase();

  if (node.operation === "prep") {
    const grouped = new Map<string, string[]>();
    for (const t of node.immediateTargets) {
      const list = grouped.get(t.cut) || [];
      list.push(t.name);
      grouped.set(t.cut, list);
    }
    const clauses: string[] = [];
    for (const [cut, names] of grouped.entries()) {
      clauses.push(formatPrepRu(cut, names, seasoningStaples.salt));
    }
    if (clauses.length === 0) {
      return "Подготовьте все продукты рядом с рабочей поверхностью для спокойной и чёткой готовки.";
    }
    const joined = clauses.join("; ");
    return `${joined.charAt(0).toUpperCase() + joined.slice(1)}.`;
  }

  if (node.operation === "bloom_infuse") {
    const fatName = node.cookingFat ? `**${inflectRu(node.cookingFat, "acc")}**` : "масло";
    return `Прогрейте ${fatName} ${vessel} на умеренном огне. Добавьте ${accBold || "пряности"} и прогревайте 45 секунд, слегка покачивая посуду, чтобы эфирные масла раскрыли аромат без подгорания.`;
  }

  if (node.operation === "whisk_dressing") {
    const fatPart = node.cookingFat ? `**${inflectRu(node.cookingFat, "acc")}**, ` : "";
    const saltPart = seasoningStaples.salt
      ? `, **${inflectRu(seasoningStaples.salt, "acc")}**`
      : "";
    const pepPart = seasoningStaples.pepper
      ? ` и **${inflectRu(seasoningStaples.pepper, "acc")}**`
      : "";
    return `В небольшой миске венчиком соедините ${fatPart}${accBold || "основу заправки"}${saltPart}${pepPart} до однородной глянцевой эмульсии.`;
  }

  if (node.operation === "assemble_cold") {
    const baseParts: string[] = [];
    const boiledNames = splitNoticeNames(node.returnBoiledStarchNotice);
    const restedNames = splitNoticeNames(node.returnRestedProteinNotice);
    if (boiledNames.length > 0)
      baseParts.push(`тёплую основу (${formatLocalizedBoldList(boiledNames, "ru", "acc")})`);
    if (restedNames.length > 0)
      baseParts.push(`тёплый белок (${formatLocalizedBoldList(restedNames, "ru", "acc")})`);
    const baseLead =
      baseParts.length > 0
        ? `Выложите в миски для подачи ${baseParts.join(" и ")}, а сверху секциями разложите `
        : "Красиво выложите в миски ";
    const seasonings = [seasoningStaples.salt, seasoningStaples.pepper].filter(Boolean) as string[];
    const seasonSuffix =
      seasonings.length > 0
        ? `, приправив по вкусу ${formatLocalizedBoldList(seasonings, "ru", "ins")}`
        : "";
    return `${baseLead}${accBold || "свежие ингредиенты"}. Полейте заправкой${seasonSuffix} и сразу подавайте, сохраняя контраст температур и хруст.`;
  }

  if (node.operation === "toast_wrap") {
    const wraps = accBold || "**тортильи**";
    if (node.applianceMode === "microwave") {
      return `Аккуратно заверните начинку в ${wraps}, прикройте слегка влажной салфеткой и прогревайте на высокой мощности (900 Вт) 60–90 секунд, пока сыр не расплавится.`;
    }
    if (node.applianceMode === "air_fryer") {
      return `Сложите начинку внутрь (${wraps}) и запекайте в корзине аэрогриля при 190°C ${durStr} до румяной хрустящей корочки.`;
    }
    if (node.applianceMode === "sheet_pan") {
      return `Выложите фаршированные ${wraps} на противень и запекайте при 200°C ${durStr} до хрустящих краёв и расплавленной середины.`;
    }
    return `Сложите тёплую начинку в ${wraps} и подрумяньте ${vessel} на среднем огне по ${durStr} с каждой стороны, слегка прижимая лопаткой до золотистых подпалин и расплавленного сыра.`;
  }

  if (node.operation === "bake_gratin") {
    const tops = insBold || "сырной корочкой";
    const safeSuffix = node.requiredSafeTempC ? ` (внутри до ${node.requiredSafeTempC}°C)` : "";
    if (node.applianceMode === "air_fryer") {
      return `Переложите основу в форму для аэрогриля, посыпьте ${tops} и готовьте при 180°C ${durStr} до пузырящейся золотистой корочки${safeSuffix}. Оставьте на 5 минут перед подачей.`;
    }
    if (node.applianceMode === "microwave") {
      return `Выложите слои в форму для микроволновки под ${tops} и готовьте на высокой мощности (900 Вт) интервалами по 2 минуты всего ${durStr}${safeSuffix}. Дайте постоять 3 минуты.`;
    }
    return `Переложите основу в форму для запекания или жаропрочную сковороду, покройте ${tops} и запекайте при 195°C ${durStr} до румяной пузырящейся корочки${safeSuffix}. Перед подачей дайте постоять 5 минут.`;
  }

  if (node.operation === "boil_starch") {
    if (node.applianceMode === "microwave") {
      return `Поместите ${accBold} ${intoVessel}, добавьте воду и готовьте под неплотной крышкой ${heat} ${durStr} (интервалами по 2 минуты) до мягкости, затем слейте лишнюю воду.`;
    }
    if (node.applianceMode === "instant_pot") {
      return `Сложите ${accBold} ${intoVessel} с подсоленной водой или бульоном, закройте крышку и готовьте при высоком давлении ${Math.max(4, Math.round(node.durationSeconds / 90))} минут, затем аккуратно сбросьте давление и слейте лишнее.`;
    }
    if (
      node.immediateTargets.some(
        (t) => isReadyOrFlatbreadStarch(t.name) && !/\bcooked|leftover\b/i.test(t.name),
      )
    ) {
      return `Прогрейте ${accBold} на сухой сковороде на среднем огне 1–2 минуты до мягкости и лёгкого румянца, затем снимите на тарелку.`;
    }
    if (node.immediateTargets.some((t) => isCouscousStarch(t.name))) {
      return `Залейте ${accBold} кипящей подсоленной водой (1:1), накройте и оставьте без огня на 5 минут, затем взрыхлите вилкой.`;
    }
    if (
      node.immediateTargets.some((t) =>
        /\b(cooked|leftover|day[\s-]?old|pre[\s-]?cooked)\b/i.test(canonEn(t.name)),
      )
    ) {
      return `Прогрейте ${accBold} с парой ложек воды под крышкой 2–3 минуты до горячего и рассыпчатого состояния.`;
    }
    if (node.immediateTargets.some((t) => isOatPorridgeStarch(t.name))) {
      return `Томите ${accBold} с водой или молоком под крышкой на средне-слабом огне 5 минут до нежной кремовой консистенции.`;
    }
    if (node.immediateTargets.some((t) => isRawAbsorptionGrain(t.name))) {
      return `Варите ${accBold} под крышкой ${vessel} на слабом огне ${durStr} до полного впитывания воды, затем дайте постоять 5 минут и взрыхлите вилкой.`;
    }
    if (
      node.immediateTargets.some((t) =>
        /\b(potato|potatoes|sweet potato|yam)\b/i.test(canonEn(t.name)),
      )
    ) {
      return `Отварите нарезанный кубиками ${accBold} ${vessel} ${heat} ${durStr} до мягкости при проколе вилкой и слейте воду.`;
    }
    const isNonStarchy = node.immediateTargets.every((t) =>
      /\b(rice\s*noodles?|vermicelli|glass\s*noodles?)\b/i.test(canonEn(t.name)),
    );
    if (isNonStarchy) {
      return `Отварите ${accBold} ${vessel} ${heat} ${durStr} до мягкости и откиньте на дуршлаг.`;
    }
    return `Отварите ${accBold} ${vessel} ${heat} ${durStr} до упругой готовности, оставив немного крахмалистого отвара перед сливом воды.`;
  }

  if (node.operation === "custard_set") {
    const eggItems = node.immediateTargets.filter(
      (t) => t.cut === "whisk" || /egg/i.test(canonEn(t.name)),
    );
    const additions = Array.from(
      new Set([
        ...node.immediateTargets.filter((t) => !eggItems.includes(t)).map((t) => t.name),
        ...node.staggeredClauses.map((s) => s.name),
      ]),
    );
    const eggBold =
      formatLocalizedBoldList(
        eggItems.map((e) => e.name),
        "ru",
        "acc",
      ) || "**яйца**";
    const addBold = formatLocalizedBoldList(additions, "ru", "acc");
    const fatLead = node.cookingFat
      ? `Растопите **${inflectRu(node.cookingFat, "acc")}** ${vessel} ${heat}. `
      : "";
    const foldClause = addBold ? `, аккуратно вмешав ${addBold}` : "";

    if (node.applianceMode === "air_fryer") {
      return `Перелейте взбитые ${eggBold} в смазанную форму для аэрогриля${foldClause} и готовьте ${heat} ${durStr}, пока края не поднимутся, а середина не схватится.`;
    }
    if (node.applianceMode === "sheet_pan") {
      return `Вылейте взбитые ${eggBold} на смазанный пергамент${foldClause} и запекайте ${heat} ${durStr} до воздушной золотистой текстуры.`;
    }
    if (node.archetype === "skillet-omelet" || node.id === "set_omelet_baveuse") {
      return `${fatLead}Влейте взбитые ${eggBold} ${intoVessel}${foldClause}. Быстрыми круговыми движениями слегка потряхивайте сковороду для нежных хлопьев, дайте низу схватиться за ${durStr}, сохранив кремовую середину, и сложите пополам.`;
    }
    return `${fatLead}Влейте взбитые ${eggBold} ${intoVessel}${foldClause}. Соберите края лопаткой в первые 30 секунд и готовьте не перемешивая ${durStr} до нежной пышной основы.`;
  }

  if (node.operation === "sear_protein") {
    const eggItems = node.immediateTargets.filter(
      (t) =>
        t.proceduralHint === "gentle_egg_curd" ||
        (/\b(eggs?)\b/i.test(canonEn(t.name)) && !/eggplant|egg\s*noodle/i.test(canonEn(t.name))),
    );
    const legumes = node.immediateTargets.filter(
      (t) =>
        /\b(beans?|chickpeas?|lentils?|edamame)\b/i.test(canonEn(t.name)) &&
        !/green\s*beans?/i.test(canonEn(t.name)),
    );
    const cookedProtein = node.immediateTargets.filter(
      (t) => t.proceduralHint === "warm_cooked_protein",
    );
    const bacon = node.immediateTargets.filter((t) => t.proceduralHint === "render_crisp_fat");
    const mince = node.immediateTargets.filter((t) => t.proceduralHint === "brown_mince");
    const skinSide = node.immediateTargets.filter((t) => t.proceduralHint === "skin_side_sear");
    const tofu = node.immediateTargets.filter((t) => t.proceduralHint === "undisturbed_tofu_crust");
    const wholeMeats = node.immediateTargets.filter(
      (t) =>
        !eggItems.includes(t) &&
        !legumes.includes(t) &&
        !cookedProtein.includes(t) &&
        !bacon.includes(t) &&
        !mince.includes(t) &&
        !skinSide.includes(t) &&
        !tofu.includes(t),
    );

    const saltClause = seasoningStaples.salt
      ? ` и посолите **${inflectRu(seasoningStaples.salt, "ins")}**`
      : "";
    const inlinePrep =
      node.tier === "lazy" && mince.length === 0 && eggItems.length === 0
        ? legumes.length > 0 && wholeMeats.length === 0
          ? `Промойте ${accBold}. `
          : node.immediateTargets.some((t) => isBonelessCutletPoultry(canonEn(t.name)))
            ? `Нарежьте ${accBold} кусочками по 1,5 см${saltClause}. `
            : wholeMeats.length > 0 || skinSide.length > 0
              ? `Обсушите ${accBold} бумажным полотенцем${saltClause}. `
              : ""
        : "";

    const safeSuffix = node.requiredSafeTempC ? ` (внутри до ${node.requiredSafeTempC}°C)` : "";
    const restedList = splitNoticeNames(node.restWholeProteinNotice);
    const restNotice =
      restedList.length > 0
        ? ` Переложите готовое (${formatLocalizedBoldList(restedList, "ru", "acc")}) на тарелку отдохнуть.`
        : "";

    if (node.applianceMode === "air_fryer") {
      const coat = node.cookingFat
        ? `Смешайте ${accBold} с **${inflectRu(node.cookingFat, "ins")}** и выложите `
        : `Выложите ${accBold} `;
      return `${inlinePrep}${coat}${intoVessel}. Готовьте в аэрогриле ${heat} ${durStr} до хрустящей корочки${safeSuffix}.${restNotice}`.replace(
        /\s+/g,
        " ",
      );
    }
    if (node.applianceMode === "sheet_pan") {
      const coat = node.cookingFat
        ? `Смажьте ${accBold} **${inflectRu(node.cookingFat, "ins")}** и разложите `
        : `Разложите ${accBold} `;
      return `${inlinePrep}${coat}${vessel}; запекайте ${heat} ${durStr} до румяной корочки${safeSuffix}.${restNotice}`.replace(
        /\s+/g,
        " ",
      );
    }
    if (node.applianceMode === "microwave") {
      const coat = node.cookingFat
        ? `Смешайте ${accBold} с **${inflectRu(node.cookingFat, "ins")}** и ложкой воды `
        : `Выложите ${accBold} с ложкой воды `;
      return `${inlinePrep}${coat}${intoVessel}, неплотно накройте и готовьте ${heat} интервалами по 60 секунд всего ${durStr} до сочной готовности${safeSuffix}.`.replace(
        /\s+/g,
        " ",
      );
    }
    if (node.applianceMode === "instant_pot") {
      const fatLead = node.cookingFat
        ? `Разогрейте **${inflectRu(node.cookingFat, "acc")}** ${vessel} ${heat}. `
        : "";
      return `${inlinePrep}${fatLead}Обжарьте ${accBold} в режиме обжарки ${durStr} до золотистой корочки${safeSuffix}.${restNotice}`.replace(
        /\s+/g,
        " ",
      );
    }

    const fatClause = node.cookingFat
      ? `Разогрейте **${inflectRu(node.cookingFat, "acc")}** ${vessel} ${heat} до лёгкого мерцания. `
      : "";
    const loc = fatClause ? "" : ` ${vessel} ${heat}`;
    let detail = "";
    if (
      eggItems.length > 0 &&
      wholeMeats.length === 0 &&
      bacon.length === 0 &&
      mince.length === 0 &&
      legumes.length === 0 &&
      cookedProtein.length === 0
    ) {
      detail = `Сделайте небольшие углубления${loc || ` ${vessel}`} и аккуратно вбейте ${formatLocalizedBoldList(
        eggItems.map((e) => e.name),
        "ru",
        "acc",
      )}, готовьте ${durStr} до нежного белка и мягкого желтка`;
    } else if (skinSide.length > 0) {
      detail = `Выложите ${formatLocalizedBoldList(
        skinSide.map((s) => s.name),
        "ru",
        "acc",
      )} кожей вниз${loc}, слегка прижмите на 10 секунд и жарьте не переворачивая ${durStr} до хрустящей кожицы, перевернув в последнюю минуту`;
    } else if (tofu.length > 0) {
      detail = `Обжарьте кубики (${formatLocalizedBoldList(
        tofu.map((t) => t.name),
        "ru",
        "gen",
      )})${loc} ${durStr} не мешая до образования румяной корочки со всех сторон`;
    } else if (legumes.length > 0 && wholeMeats.length === 0 && cookedProtein.length === 0) {
      detail = `Прогрейте ${formatLocalizedBoldList(
        legumes.map((l) => l.name),
        "ru",
        "acc",
      )}${loc} ${durStr} до лёгкого поджаривания и румянца`;
    } else if (cookedProtein.length > 0 && wholeMeats.length === 0) {
      detail = `Прогрейте готовое блюдо (${formatLocalizedBoldList(
        cookedProtein.map((p) => p.name),
        "ru",
        "acc",
      )})${loc} ${durStr} до аппетитной горячей корочки`;
    } else if (bacon.length > 0) {
      detail = `Вытопите ${formatLocalizedBoldList(
        bacon.map((b) => b.name),
        "ru",
        "acc",
      )}${loc} ${durStr} до хруста, оставив ароматный жир на дне`;
    } else if (mince.length > 0) {
      detail = `Обжарьте ${formatLocalizedBoldList(
        mince.map((m) => m.name),
        "ru",
        "acc",
      )}${loc} ${durStr}, разбивая комочки лопаткой до насыщенного румяного цвета`;
    } else {
      detail = `Обжарьте ${accBold}${loc} не переворачивая ${durStr} до глубокой золотисто-румяной корочки`;
    }
    return `${inlinePrep}${fatClause}${detail}${safeSuffix}.${restNotice}`.replace(/\s+/g, " ");
  }

  if (node.operation === "saute_vegetables") {
    const fatLead =
      node.cookingFat && node.applianceMode === "stovetop"
        ? `Разогрейте **${inflectRu(node.cookingFat, "acc")}** ${vessel} ${heat} до мерцания. `
        : "";
    const hasTuber = node.immediateTargets.some((t) =>
      /\b(potato|potatoes|sweet potato|yam|taro)\b/i.test(canonEn(t.name)),
    );
    let suffix = "до мягкости";
    if (hasTuber) suffix = "до золотистой румяной корочки и мягкости внутри";
    else if (cuisineLower.includes("asian"))
      suffix = "при быстром помешивании до хрустящей сочности";
    else if (cuisineLower.includes("italian") || cuisineLower.includes("mediterranean"))
      suffix = "в ароматную золотистую основу";

    const cutNames = node.immediateTargets.map((t) =>
      node.tier === "lazy" && t.cut !== "whole"
        ? `${cutAdjRu(t.cut)}**${inflectRu(t.name, "acc")}**`
        : `**${inflectRu(t.name, "acc")}**`,
    );
    const joined =
      cutNames.length === 1
        ? cutNames[0]!
        : cutNames.length === 2
          ? `${cutNames[0]} и ${cutNames[1]}`
          : `${cutNames.slice(0, -1).join(", ")} и ${cutNames[cutNames.length - 1]}`;
    const allDelicate =
      node.staggeredClauses.length === 0 &&
      node.immediateTargets.every(
        (t) =>
          /\b(garlic|ginger|chili|jalapeno)\b/i.test(canonEn(t.name)) ||
          isDrySpiceOrSeasoning(canonEn(t.name)),
      );
    const allFruits =
      !node.cookingFat &&
      node.staggeredClauses.length === 0 &&
      node.immediateTargets.every((t) => isSweetFruitItem(canonEn(t.name)));

    let mainClause = "";
    if (node.immediateTargets.length > 0) {
      if (node.applianceMode === "air_fryer")
        mainClause = `Запекайте ${joined} ${vessel} ${heat} ${durStr} до румяной нежности`;
      else if (node.applianceMode === "sheet_pan")
        mainClause = `Запекайте ${joined} ${vessel} ${heat} ${durStr} до золотистых краёв`;
      else if (node.applianceMode === "microwave")
        mainClause = `Выложите ${joined} с 2 ложками воды ${intoVessel} и приготовьте под крышкой ${heat} ${durStr} до мягкости`;
      else if (node.applianceMode === "instant_pot")
        mainClause = `Пассеруйте ${joined} ${vessel} в режиме обжарки ${durStr} ${suffix}`;
      else if (allFruits)
        mainClause = `Припустите ${joined} ${vessel} на умеренно-слабом огне с ложкой воды 2 минуты до мягкости и сладости`;
      else if (allDelicate)
        mainClause = `Добавьте ${joined}${fatLead ? "" : ` ${vessel}`} и прогревайте на среднем огне 45 секунд до яркого аромата, не давая подгореть`;
      else
        mainClause = fatLead
          ? `Добавьте ${joined} и готовьте ${durStr} ${suffix}`
          : `Выложите ${joined} ${vessel} и готовьте ${heat} ${durStr} ${suffix}`;
    }

    let staggered = "";
    if (node.staggeredClauses.length > 0) {
      const burnGuards = node.staggeredClauses.filter((c) => c.isBurnGuard);
      const tenders = node.staggeredClauses.filter((c) => !c.isBurnGuard);
      const parts: string[] = [];
      if (tenders.length > 0) {
        const minRem = Math.max(1, Math.round(tenders[0]!.finalSeconds / 60));
        parts.push(
          `за ${durRu(minRem * 60)} до конца вмешайте ${formatLocalizedBoldList(
            tenders.map((t) => t.name),
            "ru",
            "acc",
          )}`,
        );
      }
      if (burnGuards.length > 0) {
        const secRem = burnGuards[0]!.finalSeconds;
        parts.push(
          `в последние ${durRu(secRem)} добавьте ${formatLocalizedBoldList(
            burnGuards.map((g) => g.name),
            "ru",
            "acc",
          )}, слегка пассеруя до аромата без подгорания`,
        );
      }
      if (parts.length > 0) staggered = `; ${parts.join(", затем ")}`;
    }
    return `${fatLead}${mainClause}${staggered}.`.replace(/\s+/g, " ");
  }

  if (node.operation === "deglaze_simmer") {
    const restedList = splitNoticeNames(node.returnRestedProteinNotice);
    const boiledList = splitNoticeNames(node.returnBoiledStarchNotice);
    const returnProtein =
      restedList.length > 0
        ? ` Верните ${formatLocalizedBoldList(restedList, "ru", "acc")} с выделившимся соком обратно для объединения вкусов.`
        : "";
    const returnStarch =
      boiledList.length > 0
        ? ` Переложите и аккуратно перемешайте ${formatLocalizedBoldList(boiledList, "ru", "acc")} с соусом.`
        : "";

    const rawGrains = node.immediateTargets.filter((t) => isRawAbsorptionGrain(t.name));
    const rawPasta = node.immediateTargets.filter((t) => isRawBoilPasta(t.name));
    const couscous = node.immediateTargets.filter((t) => isCouscousStarch(t.name));

    if (node.applianceMode === "microwave") {
      return `Влейте ${accBold || "2 ложки воды"} ${intoVessel}, накройте неплотной крышкой и готовьте ${heat} ${durStr} до равномерного прогрева.${returnProtein}`.trim();
    }
    if (node.applianceMode === "instant_pot") {
      const pressureMins = Math.max(4, Math.min(18, Math.round(node.durationSeconds / 60)));
      return `Влейте ${accBold || "120 мл воды или бульона"} ${intoVessel}, соберите пригарки со дна, закройте клапан и готовьте под высоким давлением ${durRu(pressureMins * 60)}, затем аккуратно сбросьте давление.${returnProtein}${returnStarch}`.trim();
    }
    if (node.archetype === "broth" || node.id === "steep_aromatic_broth") {
      return `Влейте ${accBold || "ароматный бульон"} с горячей водой ${intoVessel}, соберите лопаткой пригарки и томите на тихом огне ${durStr} до насыщенного прозрачного бульона.${returnProtein}`.trim();
    }
    if (couscous.length > 0) {
      return `Всыпьте ${accBold} ${intoVessel}, залейте равным объёмом кипятка, накройте без огня на 5 минут и взрыхлите вилкой.${returnProtein}`.trim();
    }
    if (rawGrains.length > 0) {
      if (rawGrains.some((g) => isOatPorridgeStarch(g.name))) {
        return `Томите ${formatLocalizedBoldList(
          rawGrains.map((g) => g.name),
          "ru",
          "acc",
        )} с водой или молоком ${vessel} на средне-слабом огне 5 минут до нежной кремовой каши.`.trim();
      }
      return `Всыпьте ${accBold} ${intoVessel}, добавьте воду или бульон (2:1) и томите под крышкой на слабом огне ${durStr} до полного впитывания.${returnProtein}`.trim();
    }
    if (rawPasta.length > 0) {
      return `Выложите ${accBold} ${intoVessel}, залейте водой или бульоном и томите ${heat} ${durStr} до упругой готовности и глянцевого соуса.${returnProtein}`.trim();
    }
    if (
      node.immediateTargets.length > 0 &&
      node.immediateTargets.every((t) => isSugarOrThickPasteGlaze(canonEn(t.name)))
    ) {
      return `Разведите ${accBold} тремя ложками тёплой воды, влейте ${intoVessel} и уварите ${heat} ${durStr} до гладкой глянцевой глазури.${returnStarch}${returnProtein}`.trim();
    }
    if (
      node.immediateTargets.length > 0 &&
      node.immediateTargets.every((t) =>
        /soy\s*sauce|tamari|fish\s*sauce|miso|balsamic/i.test(canonEn(t.name)),
      )
    ) {
      return `Влейте ${accBold} с тремя ложками воды ${intoVessel} и томите ${heat} ${durStr} до сбалансированной глянцевой глазури.${returnStarch}${returnProtein}`.trim();
    }
    const deglazeVerb = node.hasPriorBrownedFond
      ? "деглазируйте дно и соберите ароматный нагар"
      : "соберите лёгкий соус";
    return `Влейте ${accBold || "немного воды"} ${intoVessel}, ${deglazeVerb} и томите ${heat} ${durStr} до лёгкого загустения.${returnStarch}${returnProtein}`.trim();
  }

  if (node.operation === "emulsify_mount") {
    if (node.archetype === "skillet-omelet" || node.id === "gloss_omelet_butter") {
      return `Сняв с огня, смажьте верх тёплого омлета (${insBold || "**сливочным маслом**"}) для аппетитного глянца.`;
    }
    if (node.emulsifyCue === "brown_butter") {
      return `На остаточном тепле растопите ${accBold || "**сливочное масло**"} до лёгкого орехового аромата (бёр нуазет) и полейте им блюдо.`;
    }
    if (node.emulsifyCue === "starchy_emulsion") {
      return `Снимите с прямого огня и энергично перемешайте с ${insBold || "крахмалистым отваром"} до шелковистого обволакивающего соуса.`;
    }
    return `Снимите с огня и вмешивайте ${accBold} (монте о бер) круговыми движениями до бархатистой эмульсии.`;
  }

  // finish_garnish
  const finishParts: string[] = [];
  const restedFinish = splitNoticeNames(node.returnRestedProteinNotice);
  const boiledFinish = splitNoticeNames(node.returnBoiledStarchNotice);
  if (restedFinish.length > 0)
    finishParts.push(
      `верните ${formatLocalizedBoldList(restedFinish, "ru", "acc")} ${intoVessel} для прогрева`,
    );
  if (boiledFinish.length > 0)
    finishParts.push(
      `смешайте с готовой основой (${formatLocalizedBoldList(boiledFinish, "ru", "ins")})`,
    );

  const cheeses = node.immediateTargets.filter((t) => isMeltingOrSoftCheese(canonEn(t.name)));
  const coldDips = node.immediateTargets.filter(
    (t) => !cheeses.includes(t) && isColdEmulsionOrDipSauce(canonEn(t.name)),
  );
  const coolVeg = node.immediateTargets.filter(
    (t) => !cheeses.includes(t) && !coldDips.includes(t) && isFreshSaladOrCoolItem(canonEn(t.name)),
  );
  const rest = node.immediateTargets.filter(
    (t) => !cheeses.includes(t) && !coldDips.includes(t) && !coolVeg.includes(t),
  );

  if (cheeses.length > 0)
    finishParts.push(
      `вмешайте ${formatLocalizedBoldList(
        cheeses.map((c) => c.name),
        "ru",
        "acc",
      )} без огня до мягкого плавления`,
    );
  if (coldDips.length > 0)
    finishParts.push(
      `дополните ложкой (${formatLocalizedBoldList(
        coldDips.map((c) => c.name),
        "ru",
        "gen",
      )}) для нежного контраста`,
    );
  if (rest.length > 0)
    finishParts.push(
      `вмешайте ${formatLocalizedBoldList(
        rest.map((r) => r.name),
        "ru",
        "acc",
      )} на остаточном тепле для свежего аромата`,
    );
  if (coolVeg.length > 0)
    finishParts.push(
      `украсьте свежей нарезкой (${formatLocalizedBoldList(
        coolVeg.map((c) => c.name),
        "ru",
        "ins",
      )})`,
    );

  const seasonings = [seasoningStaples.salt, seasoningStaples.pepper].filter(Boolean) as string[];
  if (node.sodiumBaseSource) {
    finishParts.push(
      `попробуйте на соль (с учётом **${inflectRu(node.sodiumBaseSource, "gen")}**)${seasoningStaples.pepper ? ` и приправьте **${inflectRu(seasoningStaples.pepper, "ins")}**` : ""}`,
    );
  } else if (seasonings.length > 0) {
    finishParts.push(`доведите вкус ${formatLocalizedBoldList(seasonings, "ru", "ins")}`);
  }

  const serveEnding =
    node.archetype === "broth"
      ? "и разлейте по тёплым глубоким мискам."
      : "и сразу подавайте к столу.";
  if (finishParts.length === 0) return `Проверьте баланс специй ${serveEnding}`;
  const combined = finishParts.join(", ");
  return `${combined.charAt(0).toUpperCase() + combined.slice(1)} ${serveEnding}`.replace(
    /\s+/g,
    " ",
  );
}

export function realizeAstStepsRu(
  astNodes: SerializedAstNode[],
  seasoningStaples: { salt?: string | undefined; pepper?: string | undefined },
): CookingStep[] {
  return astNodes.map((node, idx) => {
    const instruction = realizeAstNodeTextRu(node, seasoningStaples);
    const whileWaitingTasks: WhileWaitingTask[] = [];
    if (node.parallelPrepClause) {
      whileWaitingTasks.push({
        id: `dag_wait_${node.id}`,
        instruction: localizeWhileWaitingTaskText(node.parallelPrepClause, "ru"),
        estimatedSeconds: 90,
      });
    }
    const restTimerSeconds = node.restWholeProteinNotice ? 180 : null;
    if (node.restWholeProteinNotice && whileWaitingTasks.length === 0) {
      const restedNames = splitNoticeNames(node.restWholeProteinNotice)
        .map((n) => inflectRu(n, "acc"))
        .join(", ");
      whileWaitingTasks.push({
        id: `dag_wait_rest_${node.id}`,
        instruction: localizeWhileWaitingTaskText(
          `Allow seared ${node.restWholeProteinNotice} to rest`,
          "ru",
          restedNames,
        ),
        estimatedSeconds: 180,
      });
    }
    return {
      stepNumber: idx + 1,
      instruction,
      phase: node.phase,
      timerSeconds:
        node.operation === "prep" ||
        node.operation === "finish_garnish" ||
        node.operation === "assemble_cold"
          ? null
          : node.operation === "bloom_infuse"
            ? 45
            : node.durationSeconds,
      ...(restTimerSeconds ? { restTimerSeconds } : {}),
      sensoryCue: localizeSensoryCueForLocale(node.sensoryCue, "ru"),
      ...(whileWaitingTasks.length > 0 ? { whileWaitingTasks } : {}),
    };
  });
}
