import type { AppLanguage } from "./types";
import type { DishConcept, TierData } from "@/lib/moodbite/types";
import { getMotifById } from "@/lib/moodbite/engine/culinaryMotifs";
import {
  localizeSynthesizedTitleForLocale,
  realizeTierFromAstSnapshot,
} from "@/lib/moodbite/engine/realizers";
import { lookupLocalizedTerm } from "./morphology";
import { INGREDIENT_TRANSLATIONS } from "./dictionaryIngredients";
import { BADGE_TRANSLATIONS, VIBE_PRESET_TRANSLATIONS } from "./dictionaryEquipmentAndVibes";
import {
  resolveCanonicalBadge,
  resolveEnglishCanonicalIngredient,
  translateCuisineName,
  translateEquipmentName,
  translateIngredientName,
  translateTrackLabel,
} from "./canonicalLookup";

function escapeRegexLiteral(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const MULTILINGUAL_TITLE_INGREDIENT_EXCLUSIONS =
  /^(oil|water|broth|salt|pepper|sauce|pan|масло|вода|бульон|соль|перец|соус|сковорода|кастрюля|противень|öl|wasser|brühe|salz|pfeffer|soße|pfanne|topf|blech)$/i;

let cachedMultilingualTitleRegex: RegExp | null | undefined;
function getMultilingualTitleIngredientRegex(): RegExp | null {
  if (cachedMultilingualTitleRegex !== undefined) return cachedMultilingualTitleRegex;
  const terms = Array.from(
    new Set(
      Object.values(INGREDIENT_TRANSLATIONS)
        .flatMap((entry) => [entry.en.trim(), entry.ru.trim(), entry.de.trim()])
        .filter((term) => term.length >= 3 && !MULTILINGUAL_TITLE_INGREDIENT_EXCLUSIONS.test(term)),
    ),
  ).sort((a, b) => b.length - a.length);
  cachedMultilingualTitleRegex =
    terms.length > 0
      ? new RegExp(
          `(^|[^\\p{L}])(${terms.map(escapeRegexLiteral).join("|")})(?=$|[^\\p{L}])`,
          "giu",
        )
      : null;
  return cachedMultilingualTitleRegex;
}

export function translateIngredientPhrase(phrase: string, lang: AppLanguage): string {
  if (!phrase) return phrase;
  const trimmed = phrase.trim();

  // Special "to taste" check
  if (/^(?:salt\s*(?:&|and)\s*pepper\s+)?to\s*taste$/i.test(trimmed)) {
    if (lang === "ru") return "соль и перец по вкусу";
    if (lang === "de") return "Salz & Pfeffer nach Geschmack";
    return "Salt & Pepper to taste";
  }
  if (
    trimmed.toLowerCase() === "to taste" ||
    trimmed.toLowerCase() === "по вкусу" ||
    trimmed.toLowerCase() === "nach geschmack"
  ) {
    if (lang === "ru") return "по вкусу";
    if (lang === "de") return "nach Geschmack";
    return "to taste";
  }

  // Parse: number + optional unit + ingredient name
  // e.g. "250g Spinach", "250г шпинат", "1 tsp Salt", "2 cloves Garlic"
  const match = trimmed.match(/^(\d+(?:[.,/]\d+)?)\s*([a-zA-Zа-яА-ЯёЁäöüß.]+)?\s+(.+)$/u);
  if (match && match[1] && match[3]) {
    const numPart = match[1];
    const rawUnit = (match[2] || "").toLowerCase().replace(/\.$/, "");
    const ingPart = match[3].trim();
    const canonicalIng = resolveEnglishCanonicalIngredient(ingPart) || ingPart;

    // Normalize unit to canonical English unit
    let canonicalUnit = rawUnit;
    if (canonicalUnit === "г" || canonicalUnit === "gram" || canonicalUnit === "grams")
      canonicalUnit = "g";
    else if (
      canonicalUnit === "кг" ||
      canonicalUnit === "kilogram" ||
      canonicalUnit === "kilograms"
    )
      canonicalUnit = "kg";
    else if (canonicalUnit === "мл") canonicalUnit = "ml";
    else if (canonicalUnit === "л") canonicalUnit = "l";
    else if (
      canonicalUnit === "ст" ||
      canonicalUnit === "ст.л" ||
      canonicalUnit === "ст. л" ||
      canonicalUnit === "el" ||
      canonicalUnit === "tablespoon" ||
      canonicalUnit === "tablespoons"
    )
      canonicalUnit = "tbsp";
    else if (
      canonicalUnit === "ч" ||
      canonicalUnit === "ч.л" ||
      canonicalUnit === "ч. л" ||
      canonicalUnit === "tl" ||
      canonicalUnit === "teaspoon" ||
      canonicalUnit === "teaspoons"
    )
      canonicalUnit = "tsp";
    else if (
      canonicalUnit === "зуб" ||
      canonicalUnit === "зубчик" ||
      canonicalUnit === "зубчика" ||
      canonicalUnit === "зубчиков" ||
      canonicalUnit === "zehe" ||
      canonicalUnit === "zehen" ||
      canonicalUnit === "clove"
    )
      canonicalUnit = "cloves";
    else if (
      canonicalUnit === "стак" ||
      canonicalUnit === "стакан" ||
      canonicalUnit === "стакана" ||
      canonicalUnit === "tasse" ||
      canonicalUnit === "tassen" ||
      canonicalUnit === "cup"
    )
      canonicalUnit = "cups";
    else if (
      canonicalUnit === "щепотка" ||
      canonicalUnit === "щепотки" ||
      canonicalUnit === "prise"
    )
      canonicalUnit = "pinch";
    else if (
      canonicalUnit === "ломтик" ||
      canonicalUnit === "ломтика" ||
      canonicalUnit === "ломтиков" ||
      canonicalUnit === "scheibe" ||
      canonicalUnit === "scheiben"
    )
      canonicalUnit = "slice";
    else if (canonicalUnit === "банка" || canonicalUnit === "банки" || canonicalUnit === "dose")
      canonicalUnit = "can";

    if (lang === "en") {
      if (
        canonicalUnit === "g" ||
        canonicalUnit === "kg" ||
        canonicalUnit === "ml" ||
        canonicalUnit === "l"
      ) {
        return `${numPart}${canonicalUnit} ${canonicalIng}`;
      }
      return `${numPart}${canonicalUnit ? ` ${canonicalUnit}` : ""} ${canonicalIng}`
        .replace(/\s+/g, " ")
        .trim();
    }

    if (lang === "ru") {
      let ruUnit = canonicalUnit;
      if (canonicalUnit === "g") ruUnit = "г";
      else if (canonicalUnit === "kg") ruUnit = "кг";
      else if (canonicalUnit === "ml") ruUnit = "мл";
      else if (canonicalUnit === "l") ruUnit = "л";
      else if (canonicalUnit === "tbsp") ruUnit = "ст. л.";
      else if (canonicalUnit === "tsp") ruUnit = "ч. л.";
      else if (canonicalUnit === "cups") ruUnit = "стак.";
      else if (canonicalUnit === "cloves") ruUnit = "зуб.";
      else if (canonicalUnit === "pinch") ruUnit = "щепотка";
      else if (canonicalUnit === "slice") ruUnit = "ломтик";
      else if (canonicalUnit === "can") ruUnit = "банка";

      const translatedIng = translateIngredientName(canonicalIng, "ru").toLowerCase();
      if (ruUnit === "г" || ruUnit === "кг" || ruUnit === "мл" || ruUnit === "л") {
        return `${numPart}${ruUnit} ${translatedIng}`;
      }
      return `${numPart}${ruUnit ? ` ${ruUnit}` : ""} ${translatedIng}`.replace(/\s+/g, " ").trim();
    }

    if (lang === "de") {
      let deUnit = canonicalUnit;
      if (canonicalUnit === "tbsp") deUnit = "EL";
      else if (canonicalUnit === "tsp") deUnit = "TL";
      else if (canonicalUnit === "cups") deUnit = "Tassen";
      else if (canonicalUnit === "cloves") deUnit = "Zehen";
      else if (canonicalUnit === "pinch") deUnit = "Prise";
      else if (canonicalUnit === "slice") deUnit = "Scheiben";
      else if (canonicalUnit === "can") deUnit = "Dose(n)";

      const translatedIng = translateIngredientName(canonicalIng, "de");
      if (deUnit === "g" || deUnit === "kg" || deUnit === "ml" || deUnit === "l") {
        return `${numPart}${deUnit} ${translatedIng}`;
      }
      return `${numPart}${deUnit ? ` ${deUnit}` : ""} ${translatedIng}`.replace(/\s+/g, " ").trim();
    }

    return trimmed;
  }

  return translateIngredientName(trimmed, lang);
}

const SENSORY_CUE_TRANSLATIONS: Record<string, { ru: string; de: string }> = {
  "even radiant warmth rises steadily above the cooking surface": {
    ru: "Над поверхностью посуды поднимается ровное, устойчивое тепло.",
    de: "Über der Kochfläche steigt gleichmäßige Strahlungswärme auf.",
  },
  "surface bubbling subsides into a glossy, settled finish": {
    ru: "Бурление на поверхности стихает, оставляя глянцевый, однородный соус.",
    de: "Das Sprudeln lässt nach und geht in ein glänzendes, ruhiges Finish über.",
  },
  "deep golden-brown charred edges with tender-crisp centers": {
    ru: "Глубокая золотисто-румяная корочка по краям и хрустяще-сочная середина.",
    de: "Kräftig goldbraun geröstete Ränder bei zart-knackigem Kern.",
  },
  "steady air rush with light sizzling as edges crisp in the basket": {
    ru: "Ровный поток горячего воздуха и лёгкое шипение по мере подрумянивания краёв в корзине.",
    de: "Gleichmäßiger Luftstrom und leichtes Zischen, während die Ränder im Korb knusprig werden.",
  },
  "deep roasted aroma with caramelized edges on parchment": {
    ru: "Глубокий аромат запекания и карамелизованные края на пергаменте.",
    de: "Intensives Röstaroma mit karamellisierten Rändern auf dem Backpapier.",
  },
  "eggs are uniform pale gold with no streaks of unmixed albumen": {
    ru: "Яйца взбиты до однородного бледно-золотистого цвета без прожилок белка.",
    de: "Die Eier sind gleichmäßig hellgelb ohne ungemischte Eiweißschlieren.",
  },
  "aromatics smell sweet and vegetables are tender-crisp with moisture evaporated": {
    ru: "Пряности сладко благоухают, влага выпарилась, а овощи мягко-хрустящие.",
    de: "Aromaten duften süßlich, das Gemüse ist bissfest und überschüssige Feuchtigkeit verdampft.",
  },
  "edges are softly set and puffed while the center retains a gentle custardy sheen": {
    ru: "Края мягко схватились и поднялись, а середина сохраняет нежный кремовый блеск.",
    de: "Die Ränder sind sanft gestockt und leicht aufgegangen, während die Mitte einen cremigen Glanz behält.",
  },
  "slides cleanly onto a warm plate with tender, velvety curds": {
    ru: "Омлет легко соскальзывает на тёплую тарелку с нежными бархатистыми хлопьями.",
    de: "Gleitet mühelos mit zarter, samtiger Struktur auf einen vorgewärmten Teller.",
  },
  "eggs are beaten until homogenous and fillings are finely cut for a clean fold": {
    ru: "Яйца взбиты до гладкости, а начинка мелко нарезана для аккуратного сворачивания.",
    de: "Die Eier sind glatt verquirlt und die Füllung fein geschnitten für ein sauberes Falten.",
  },
  "savory fillings are fragrant, browned, and free of excess pan moisture": {
    ru: "Начинка подрумянена, ароматна и избавлена от лишней влаги на сковороде.",
    de: "Die herzhafte Füllung ist duftend angebraten und frei von überschüssiger Feuchtigkeit.",
  },
  "thin ribboned curds set into a supple sheet with a glossy baveuse interior ready to fold": {
    ru: "Тонкие слои схватываются в пластичный омлет с нежной кремовой серединкой, готовый к сворачиванию.",
    de: "Feine Eimasse stockt zu einer geschmeidigen Schicht mit cremig-weichem Kern zum Einschlagen.",
  },
  "cold butter rubbed across the folded omelet creates a mirror-like french bistro sheen": {
    ru: "Холодное сливочное масло создаёт на сложенном омлете зеркальный глянец французского бистро.",
    de: "Kalte Butter verleiht dem gefalteten Omelett einen seidig-spiegelnden Bistro-Glanz.",
  },
  "rolled seam-side down onto a warm plate with a tender, pillowy center": {
    ru: "Выложено швом вниз на тёплую тарелку с пышной, воздушной серединой.",
    de: "Mit der Naht nach unten auf einem warmen Teller angerichtet, innen locker und saftig.",
  },
  "pieces are cut evenly so dense items cook at the exact same rate": {
    ru: "Кусочки нарезаны одинаково, чтобы плотные ингредиенты готовились равномерно.",
    de: "Die Stücke sind gleichmäßig geschnitten, damit feste Zutaten exakt gleich schnell garen.",
  },
  "steady, energetic sizzle with golden-brown fond forming on the vessel floor": {
    ru: "Уверенное бодрое шипение и образование золотисто-румяной корочки на дне посуды.",
    de: "Kräftiges, stetiges Zischen mit goldbraunem Bratensatz am Gefäßboden.",
  },
  "rich aromatic bloom rises without any acrid browning on delicate garlic": {
    ru: "Раскрывается богатый пряный аромат без подгорания и горечи деликатного чеснока.",
    de: "Reiches Aroma entfaltet sich, ohne dass empfindlicher Knoblauch bitter wird oder verbrennt.",
  },
  "gentle lazy bubbles reduce the braising liquid into a glossy, spoon-coating glaze": {
    ru: "Лёгкое томление выпаривает жидкость в глянцевую глазурь, обволакивающую ложку.",
    de: "Sanftes Köcheln reduziert die Flüssigkeit zu einer glänzenden, löffeldeckenden Glasur.",
  },
  "sauce turns velvety and coats the back of a spoon without separating": {
    ru: "Соус становится бархатистым, обволакивает ложку и не расслаивается.",
    de: "Die Sauce wird samtig und überzieht den Löffelrücken, ohne sich zu trennen.",
  },
  "bright finishing aromatics lift the deep savory braise": {
    ru: "Свежие финальные штрихи подчёркивают глубокий насыщенный вкус тушёного блюда.",
    de: "Frische Abschlussaromen heben das tiefe, herzhafte Schmorgericht.",
  },
  "aromatics and proteins are thinly sliced for rapid poaching in hot broth": {
    ru: "Пряности и белки тонко нарезаны для быстрого томления в горячем бульоне.",
    de: "Aromaten und Proteine sind dünn geschnitten für schnelles Ziehen in heißer Brühe.",
  },
  "light golden sear builds savory depth on the pot floor before broth infusion": {
    ru: "Лёгкая золотистая обжарка создаёт насыщенную основу вкуса на дне кастрюли.",
    de: "Leichtes goldbraunes Anbraten baut herzhafte Tiefe am Topfboden für die Brühe auf.",
  },
  "fragrant aromatic oils perfume the pot without scorching": {
    ru: "Эфирные масла пряностей наполняют кастрюлю ароматом без пригорания.",
    de: "Duftende ätherische Öle aromatisieren den Topf ohne Anbrennen.",
  },
  "clear, shimmering broth ripples gently with aromatic oil droplets on the surface": {
    ru: "Прозрачный искрящийся бульон мягко колышется с каплями ароматного масла на поверхности.",
    de: "Klare, schimmernde Brühe wallt sanft mit feinen aromatischen Fettaugen an der Oberfläche.",
  },
  "steaming aromatic bouillon ladled over tender fillings with bright fresh garnishes": {
    ru: "Горячий ароматный бульон разлит поверх нежной начинки со свежей зеленью.",
    de: "Dampfende, aromatische Bouillon über zarter Einlage mit frischen Garnituren.",
  },
  "uniform bite-sized cuts ready next to the stove for rapid high-heat cooking": {
    ru: "Одинаковые кусочки на один укус подготовлены у плиты для быстрой обжарки на сильном огне.",
    de: "Gleichmäßige mundgerechte Stücke stehen am Herd für schnelles Garen bei starker Hitze bereit.",
  },
  "tender bite with cooking water reserved for emulsification": {
    ru: "Нежная текстура аль денте, а часть отвара сохранена для эмульсии соуса.",
    de: "Bissfest gegart, etwas Kochwasser für die Saucenemulsion aufgehoben.",
  },
  "crisp sizzle as edges caramelize quickly over high heat": {
    ru: "Чёткое шипение: края быстро карамелизуются на сильном огне.",
    de: "Kräftiges Zischen, während die Ränder bei großer Hitze schnell karamellisieren.",
  },
  "vibrant color and blistered edges while retaining crisp snap": {
    ru: "Яркий цвет и подпечённые края при сохранении свежего хруста.",
    de: "Kräftige Farbe und leicht geröstete Kanten bei knackigem Biss.",
  },
  "glossy sauce clings tightly to every strand and piece": {
    ru: "Глянцевый соус плотно обволакивает каждый кусочек.",
    de: "Glänzende Sauce haftet gleichmäßig an jedem Stück.",
  },
  "silky restaurant-style sheen wraps around the toss": {
    ru: "Шелковистый ресторанный глянец равномерно покрывает всё блюдо.",
    de: "Ein seidiger Restaurant-Glanz umhüllt das Pfannengericht.",
  },
  "fresh aromatic pop and crisp textural contrast on top": {
    ru: "Яркий свежий аромат и хрустящий контраст текстур сверху.",
    de: "Frischer Aromakick und knackiger Texturkontrast obendrauf.",
  },
  "uniform 1.5 cm cubes maximize surface contact against the hot pan": {
    ru: "Ровные кубики 1,5 см обеспечивают максимальный контакт с горячей сковородой.",
    de: "Gleichmäßige 1,5-cm-Würfel maximieren die Kontaktfläche in der heißen Pfanne.",
  },
  "deep golden-brown crust on cube undersides with fluffy interiors": {
    ru: "Насыщенная золотисто-румяная корочка снизу и нежная мягкая середина.",
    de: "Tiefe goldbraune Kruste an der Unterseite bei lockerem Inneren.",
  },
  "crisp sizzle as protein browns alongside the crispy hash base": {
    ru: "Бодрое шипение: основа подрумянивается рядом с хрустящей базой.",
    de: "Knackiges Brutzeln, während das Protein neben der krossen Basis bräunt.",
  },
  "savory fond lifts from the skillet to glaze the crispy cubes": {
    ru: "Ароматный сок со дна сковороды растворяется и покрывает хрустящие кубики глазурью.",
    de: "Herzhafter Bratensatz löst sich vom Boden und glasiert die knusprigen Würfel.",
  },
  "crisp golden edges contrasted with bright finishing greens": {
    ru: "Хрустящие золотистые края в контрасте со свежей зеленью.",
    de: "Knusprig-goldene Ränder im Kontrast zu frischem Abschlussgrün.",
  },
  "surface moisture blotted dry so heat goes straight into maillard browning": {
    ru: "Поверхность обсушена, чтобы жар сразу формировал румяную корочку Майяра.",
    de: "Oberflächenfeuchte abgetupft, damit die Hitze direkt eine Maillard-Kruste bildet.",
  },
  "starches are cooked tender in a separate pot while the main skillet sears": {
    ru: "Гарнир варится до мягкости в отдельной кастрюле, пока основная сковорода разогревается и жарит.",
    de: "Die Sättigungsbeilage gart im separaten Topf weich, während die Hauptpfanne anbrät.",
  },
  "brisk, steady sizzle with deep golden-brown crust releasing naturally from the pan": {
    ru: "Уверенное шипение и глубокая золотистая корочка, которая легко отстаёт от сковороды.",
    de: "Kräftiges Zischen mit tiefer goldbrauner Kruste, die sich natürlich vom Pfannenboden löst.",
  },
  "nutty seared fond mingles with sweet, fragrant aromatics": {
    ru: "Ореховые ноты обжаренного дна соединяются со сладковатым ароматом пряностей.",
    de: "Nussiger Bratensatz verbindet sich mit süß duftenden Aromaten.",
  },
  "simmering liquid dissolves caramelized fond into a concentrated pan jus": {
    ru: "Кипящая жидкость растворяет карамелизованный налёт на дне в насыщенный соус жу.",
    de: "Köchelnde Flüssigkeit löst karamellisierten Bratensatz zu einem konzentrierten Jus.",
  },
  "glossy, emulsified pan glaze coats the seared centerpiece": {
    ru: "Глянцевая эмульгированная глазурь ровно обволакивает обжаренное блюдо.",
    de: "Eine glänzende, emulgierte Pfannenglasur überzieht das angebratene Hauptstück.",
  },
  "rested juices redistribute evenly with a bright, vibrant finish": {
    ru: "Соки равномерно распределяются после отдыха, а подача получается яркой и свежей.",
    de: "Beim Ruhen verteilen sich die Säfte gleichmäßig für ein frisches Finish.",
  },
};

const KEY_TECHNIQUE_TRANSLATIONS: Record<string, { ru: string; de: string }> = {
  "low-heat custard control": {
    ru: "Деликатный контроль кремовой текстуры",
    de: "Sanfte Temperaturführung",
  },
  "staged fond & deglaze": {
    ru: "Поэтапная обжарка и деглазирование",
    de: "Stufenweises Anbraten & Ablöschen",
  },
  "thermal density staging": {
    ru: "Поэтапная закладка по плотности",
    de: "Hitzestaffelung nach Zutatendichte",
  },
  "pan-sear": {
    ru: "Обжарка на сковороде",
    de: "Scharfes Anbraten",
  },
};

type StepRuleReplacement = string | ((substring: string, ...args: string[]) => string);

function applyInstructionRules(text: string, rules: Array<[RegExp, StepRuleReplacement]>): string {
  let out = text;
  for (const [pattern, replacement] of rules) {
    out =
      typeof replacement === "string"
        ? out.replace(pattern, replacement)
        : out.replace(pattern, replacement as (substring: string, ...args: unknown[]) => string);
  }
  return out;
}

const AST_STEP_RULES_RU: Array<[RegExp, StepRuleReplacement]> = [
  // Chef 5-step preheat & rest contract
  [
    /Preheat the air fryer basket for 2 minutes so rapid convection heat crisps surfaces on contact\.?/gi,
    "Предварительно разогрейте корзину аэрогриля 2 минуты, чтобы конвекция сразу дала хрустящую корочку.",
  ],
  [
    /Preheat the lined sheet pan for 2 minutes to establish even radiant heat across the surface\.?/gi,
    "Предварительно разогрейте противень с пергаментом 2 минуты для равномерного жара по всей поверхности.",
  ],
  [
    /Warm the (pot|wok|skillet|pan) over medium heat for 1 minute to establish even thermal contact across the cooking surface\.?/gi,
    (_, v) =>
      `Прогрейте ${/pot/i.test(v) ? "кастрюлю" : /wok/i.test(v) ? "вок" : "сковороду"} на среднем огне 1 минуту для равномерного распределения тепла.`,
  ],
  [
    /Let rest in the basket for 1 minute off heat so internal juices and carryover warmth settle evenly\.?/gi,
    "Оставьте отдохнуть в корзине 1 минуту без нагрева, чтобы соки и остаточное тепло распределились равномерно.",
  ],
  [
    /Rest on the warm sheet pan for 1 minute so juices redistribute evenly\.?/gi,
    "Дайте блюду отдохнуть на тёплом противне 1 минуту, чтобы соки равномерно распределились.",
  ],
  [
    /Remove the (pot|wok|skillet|pan) from direct heat and rest for 1 minute so carryover warmth and juices equalize before plating\.?/gi,
    (_, v) =>
      `Снимите ${/pot/i.test(v) ? "кастрюлю" : /wok/i.test(v) ? "вок" : "сковороду"} с огня и дайте отдохнуть 1 минуту, чтобы соки и температура выровнялись перед подачей.`,
  ],
  [
    /Organize your ingredients next to the workspace for smooth, uninterrupted cooking\.?/gi,
    "Подготовьте все ингредиенты рядом с плитой для спокойной и быстрой готовки.",
  ],
  [
    /Measure and organize all ingredients by the stove \(mise en place\) and warm serving bowls so assembly stays seamless\.?/gi,
    "Заранее подготовьте все ингредиенты у плиты и прогрейте миски для подачи, чтобы сборка прошла без спешки.",
  ],
  [
    /Let the (pot|wok|skillet|pan) sit off direct heat for 1 minute, tossing gently so the sauce thickens and clings evenly to every bite\.?/gi,
    (_, v) =>
      `Снимите ${/pot/i.test(v) ? "кастрюлю" : /wok/i.test(v) ? "вок" : "сковороду"} с прямого нагрева на 1 минуту и аккуратно перемешайте, чтобы соус слегка загустел и равномерно покрыл каждый кусочек.`,
  ],
  [
    /Let stand in the basket off heat for 1 minute so crisp exteriors settle before serving\.?/gi,
    "Оставьте в корзине на 1 минуту без нагрева, чтобы хрустящая корочка устоялась перед подачей.",
  ],
  [
    /Let stand on the warm sheet pan for 1 minute so flavors settle evenly before plating\.?/gi,
    "Оставьте на тёплом противне на 1 минуту, чтобы вкусы равномерно соединились перед подачей.",
  ],

  // Prep clauses (must run cleanly on both capitalized starts & semicolon-joined fragments)
  [
    /\bpat (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*) thoroughly dry with a paper towel and season with (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*)/gi,
    "тщательно обсушите $1 бумажным полотенцем и приправьте $2",
  ],
  [
    /\bpat (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*) thoroughly dry with a paper towel/gi,
    "тщательно обсушите $1 бумажным полотенцем",
  ],
  [
    /\bpat (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*) dry with a paper towel,\s*slice into even 1\.5 cm cutlets,\s*and season with (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*)/gi,
    "обсушите $1 бумажным полотенцем, нарежьте ровными ломтями 1,5 см и приправьте $2",
  ],
  [
    /\bpat (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*) dry with a paper towel,\s*slice into even 1\.5 cm cutlets/gi,
    "обсушите $1 бумажным полотенцем и нарежьте ровными ломтями 1,5 см",
  ],
  [
    /\bPat (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*) dry with a paper towel and season with (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*)/gi,
    "Обсушите $1 бумажным полотенцем и приправьте $2",
  ],
  [
    /\bSlice (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*) into 1\.5 cm cutlets and season with (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*)/gi,
    "Нарежьте $1 кусочками по 1,5 см и приправьте $2",
  ],
  [
    /\bcut ([^;.]*?\*\*[^*]+\*\*(?:[^;.]*?\*\*[^*]+\*\*)*) into even 2 cm cubes/gi,
    "нарежьте $1 ровными кубиками 2 см",
  ],
  [/\bthinly slice ([^;.]*?\*\*[^*]+\*\*(?:[^;.]*?\*\*[^*]+\*\*)*)/gi, "тонко нарежьте $1"],
  [/\bdice ([^;.]*?\*\*[^*]+\*\*(?:[^;.]*?\*\*[^*]+\*\*)*)/gi, "нарежьте мелкими кубиками $1"],
  [
    /\btrim ([^;.]*?\*\*[^*]+\*\*(?:[^;.]*?\*\*[^*]+\*\*)*) into bite-sized florets/gi,
    "разделите $1 на небольшие соцветия",
  ],
  [/\bfinely mince ([^;.]*?\*\*[^*]+\*\*(?:[^;.]*?\*\*[^*]+\*\*)*)/gi, "мелко измельчите $1"],
  [/\broughly tear ([^;.]*?\*\*[^*]+\*\*(?:[^;.]*?\*\*[^*]+\*\*)*)/gi, "крупно порвите руками $1"],
  [
    /\bwhisk ([^;.]*?\*\*[^*]+\*\*(?:[^;.]*?\*\*[^*]+\*\*)*) vigorously in a bowl until smooth/gi,
    "энергично взбейте $1 в миске до однородности",
  ],
  [/\brinse and drain ([^;.]*?\*\*[^*]+\*\*(?:[^;.]*?\*\*[^*]+\*\*)*)/gi, "промойте и обсушите $1"],
  [/\bmeasure out ([^;.]*?\*\*[^*]+\*\*(?:[^;.]*?\*\*[^*]+\*\*)*)/gi, "отмерьте $1"],

  // Boil starch templates
  [
    /Warm (.+?) in a dry (skillet|pot) over medium heat for 1 to 2 minutes until pliable and lightly toasted, then set aside\.?/gi,
    (_, items, v) =>
      `Прогрейте ${items} ${/pot/i.test(v) ? "в сухой кастрюле" : "на сухой сковороде"} на среднем огне 1–2 минуты до мягкости и лёгкой румяности, затем отложите.`,
  ],
  [
    /Pour boiling salted water over (.+?) \(1:1 ratio\), cover off the heat for 5 minutes until absorbed, then fluff with a fork\.?/gi,
    "Залейте $1 кипящей подсоленной водой (1:1), снимите с огня, накройте на 5 минут до впитывания и разрыхлите вилкой.",
  ],
  [
    /Warm (.+?) gently with a splash of water covered for 2 to 3 minutes until steaming hot and fluffy\.?/gi,
    "Аккуратно прогрейте $1 под крышкой с парой ложек воды 2–3 минуты до горячего и рассыпчатого состояния.",
  ],
  [
    /Simmer (.+?) covered in a separate pot of salted water over low heat for (\d+\s+(?:seconds?|minutes?)) until tender and water is absorbed, then rest 5 minutes and fluff with a fork\.?/gi,
    "Варите $1 под крышкой в отдельной кастрюле с подсоленной водой на слабом огне $2 до мягкости и полного впитывания воды, затем оставьте на 5 минут и разрыхлите вилкой.",
  ],
  [
    /Boil cubed (.+?) (.+?) for (\d+\s+(?:seconds?|minutes?)) until fork-tender, then drain well\.?/gi,
    "Варите кубики $1 $2 $3 до мягкости (легко прокалываются вилкой), затем слейте воду.",
  ],
  [
    /Simmer (.+?) covered with water or milk over medium-low heat for (\d+\s+(?:seconds?|minutes?)) until creamy and tender\.?/gi,
    "Томите $1 под крышкой с водой или молоком на средне-слабом огне $2 до кремовой нежной консистенции.",
  ],
  [
    /Cook (.+?) (.+?) for (\d+\s+(?:seconds?|minutes?)) until tender,\s*then drain well\.?/gi,
    "Отварите $1 $2 $3 до мягкости, затем хорошо слейте воду.",
  ],
  [
    /Cook (.+?) (.+?) for (\d+\s+(?:seconds?|minutes?)) until al dente, reserving a splash of starchy cooking water before draining\.?/gi,
    "Отварите $1 $2 $3 до аль денте, сохранив немного крахмалистого отвара перед сливом.",
  ],

  // Custard set templates
  [
    /Whisk (\*\*[^*]+\*\*) with a pinch of (\*\*[^*]+\*\*) until smooth, then pour into a greased air-fryer safe dish/gi,
    "Взбейте $1 со щепоткой $2 до однородности и перелейте в смазанную форму для аэрогриля",
  ],
  [
    /Whisk (\*\*[^*]+\*\*) until smooth, then pour into a greased air-fryer safe dish/gi,
    "Взбейте $1 до однородности и перелейте в смазанную форму для аэрогриля",
  ],
  [
    /Pour the whisked (\*\*[^*]+\*\*) into a greased air-fryer safe dish/gi,
    "Перелейте взбитые $1 в смазанную форму для аэрогриля",
  ],
  [
    /Whisk (\*\*[^*]+\*\*) with a pinch of (\*\*[^*]+\*\*) until smooth, then pour onto a greased lined sheet pan/gi,
    "Взбейте $1 со щепоткой $2 до однородности и вылейте на смазанный противень с пергаментом",
  ],
  [
    /Whisk (\*\*[^*]+\*\*) until smooth, then pour onto a greased lined sheet pan/gi,
    "Взбейте $1 до однородности и вылейте на смазанный противень с пергаментом",
  ],
  [
    /Pour the whisked (\*\*[^*]+\*\*) onto a greased lined sheet pan/gi,
    "Вылейте взбитые $1 на смазанный противень с пергаментом",
  ],
  [
    /Whisk (\*\*[^*]+\*\*) with a pinch of (\*\*[^*]+\*\*) until smooth, then pour into (?:the )?(?:large )?(skillet|pan|pot)/gi,
    (_, e, s, v) =>
      `Взбейте ${e} со щепоткой ${s} до однородности и влейте в ${/pot/i.test(v) ? "кастрюлю" : "сковороду"}`,
  ],
  [
    /Whisk (\*\*[^*]+\*\*) until smooth, then pour into (?:the )?(?:large )?(skillet|pan|pot)/gi,
    (_, e, v) =>
      `Взбейте ${e} до однородности и влейте в ${/pot/i.test(v) ? "кастрюлю" : "сковороду"}`,
  ],
  [
    /Pour the whisked (\*\*[^*]+\*\*) into (?:the )?(?:large )?(skillet|pan|pot)/gi,
    (_, e, v) => `Влейте взбитые ${e} в ${/pot/i.test(v) ? "кастрюлю" : "сковороду"}`,
  ],
  [
    /, folding in (.+?) so it wilts gently into the curds/gi,
    ", аккуратно вмешивая $1 в нежную яичную массу",
  ],
  [
    /and air-fry (.+?) for (\d+\s+(?:seconds?|minutes?)) until the edges puff and the center softly sets\.?/gi,
    "и готовьте в аэрогриле $1 $2, пока края не поднимутся, а середина мягко не схватится.",
  ],
  [
    /and bake (.+?) for (\d+\s+(?:seconds?|minutes?)) until the edges puff and the center softly sets\.?/gi,
    "и запекайте $1 $2, пока края не поднимутся, а середина мягко не схватится.",
  ],
  [
    /Swirl the (pan|pot) while stirring rapidly in small circles to form fine ribbons, let the underside set for (\d+\s+(?:seconds?|minutes?)) while keeping a glossy baveuse interior, then fold into a sleek half-moon or tri-fold\.?/gi,
    (_, v, d) =>
      `Покачивайте ${/pot/i.test(v) ? "кастрюлю" : "сковороду"}, быстро помешивая круговыми движениями для тонкой текстуры; дайте низу схватиться ${d}, сохраняя нежную глянцевую серединку, затем сверните полумесяцем или рулетом.`,
  ],
  [
    /Gently draw the edges inward with a spatula for 30 seconds, then cook undisturbed for (\d+\s+(?:seconds?|minutes?)) until softly set and custardy\.?/gi,
    "Осторожно сдвигайте края лопаткой к центру 30 секунд, затем готовьте не перемешивая $1 до нежной кремовой консистенции.",
  ],

  // Emulsify / mount
  [
    /Off the heat, rub (.+?) across the warm crest of the folded omelet for a mirror-like French bistro sheen\.?/gi,
    "Сняв с огня, проведите $1 по тёплой поверхности сложенного омлета для зеркального глянца.",
  ],
  [
    /Remove from direct heat and swirl in (.+?) \(monter au beurre\) until melted and emulsified into a velvety, restaurant-glossy pan glaze\.?/gi,
    "Снимите с огня и вбейте круговыми движениями $1 (monter au beurre) до шелковистой глянцевой эмульсии.",
  ],

  // Sear protein & vessel heating
  [
    /Warm (.+?) ((?:in|on) [^.;]+?) over medium-low heat with a splash of water for (\d+\s+(?:seconds?|minutes?)) until softened and fragrant\.?/gi,
    "Прогрейте $1 $2 на средне-слабом огне с парой ложек воды $3 до мягкости и аромата.",
  ],
  [
    /Warm (\*\*[^*]+\*\*) in (?:a|the) (?:large )?(pot|skillet|pan) (over (?:low|medium(?:-low|-high)?|high) heat)\./gi,
    (_, f, v, h) => `Разогрейте ${f} в ${/pot/i.test(v) ? "большой кастрюле" : "сковороде"} ${h}.`,
  ],
  [
    /Heat (\*\*[^*]+\*\*) in (?:a|the) (?:large )?(pot|skillet|pan) (.+?) until shimmering\./gi,
    (_, f, v, h) =>
      `Разогрейте ${f} в ${/pot/i.test(v) ? "большой кастрюле" : "сковороде"} ${h.trim()} до лёгкого мерцания.`,
  ],
  [
    /Heat (\*\*[^*]+\*\*) (on a lined sheet pan|in the air fryer basket) (.+?) until shimmering\./gi,
    "Разогрейте $1 ($2) $3.",
  ],
  [
    /Toss (.+?) with (\*\*[^*]+\*\*) and arrange in the air fryer basket\.?/gi,
    "Перемешайте $1 с $2 и разложите в корзине аэрогриля.",
  ],
  [/Arrange (.+?) in the air fryer basket\.?/gi, "Выложите $1 в корзину аэрогриля."],
  [
    /Coat (.+?) with (\*\*[^*]+\*\*) and arrange on a lined sheet pan/gi,
    "Сбрызните $1 маслом $2 и выложите на противень с пергаментом",
  ],
  [/Arrange (.+?) on a lined sheet pan/gi, "Выложите $1 на противень с пергаментом"],
  [
    /Air-fry (.+?) for (\d+\s+(?:seconds?|minutes?)) until crisp and cooked through(?:\s*\((\d+°C internal)\))?\.?(?:\s*Transfer cooked (.+?) to a plate to rest\.?)?/gi,
    (_, h, d, temp, rest) =>
      `Готовьте в аэрогриле ${h.trim()} ${d.trim()} до румяной корочки и готовности${temp ? ` (${temp.replace("internal", "внутри")})` : ""}.${rest ? ` Переложите готовый ${rest} на тарелку отдохнуть.` : ""}`,
  ],
  [
    /and roast (.+?) for (\d+\s+(?:seconds?|minutes?)) until deeply browned(?:\s*\((\d+°C internal)\))?\.?(?:\s*Transfer roasted (.+?) to a warm plate to rest\.?)?/gi,
    (_, h, d, temp, rest) =>
      `и запекайте ${h.trim()} ${d.trim()} до глубокой румяной корочки${temp ? ` (${temp.replace("internal", "внутри")})` : ""}.${rest ? ` Переложите запечённый ${rest} на тёплую тарелку отдохнуть.` : ""}`,
  ],
  [
    /Make wells (.*?) and crack in (.+?) \(or pour in beaten eggs\), cooking gently for (\d+\s+(?:seconds?|minutes?)) until the whites are set and curds are tender/gi,
    "Сделайте лунки $1 и разбейте туда $2 (или влейте взбитые яйца), готовьте $3 на слабом жаре до схватывания белка и нежного желтка",
  ],
  [
    /Sear (.+?) and render (.+?) undisturbed(?:\s+(in .+?))? for (\d+\s+(?:seconds?|minutes?)) until deeply browned on both sides/gi,
    (_, m, b, loc, d) =>
      `Обжаривайте ${m} вместе с ${b}${loc ? ` ${loc.trim()}` : ""} не переворачивая ${d.trim()} до румяной корочки с обеих сторон`,
  ],
  [
    /Render (.+?) for (\d+\s+(?:seconds?|minutes?)) until golden and crisp, then make wells and crack in (.+?), cooking gently until the whites are set/gi,
    "Вытопите $1 в течение $2 до золотистого хруста, сделайте лунки, разбейте $3 и готовьте на умеренном огне до схватывания белка",
  ],
  [
    /Lay (.+?) skin-side down(.*?) and press gently for 10 seconds;\s*sear undisturbed for (\d+\s+(?:seconds?|minutes?)) until crispy golden skin forms, flipping for the final minute/gi,
    "Выложите $1 кожей вниз$2, слегка прижмите на 10 секунд и жарьте не трогая $3 до хрустящей золотистой кожицы, перевернув на последнюю минуту",
  ],
  [
    /Sear cubed (.+?) undisturbed(.*?) for (\d+\s+(?:seconds?|minutes?)) until a crisp golden crust forms on all sides/gi,
    "Обжаривайте кубики $1 не переворачивая$2 $3 до хрустящей золотистой корочки со всех сторон",
  ],
  [
    /Saut[ée] rinsed (.+?)(?:\s+(in .+?))? for (\d+\s+(?:seconds?|minutes?)) until warmed through and lightly toasted/gi,
    (_, l, loc, d) =>
      `Обжаривайте обсушенные ${l}${loc ? ` ${loc.trim()}` : ""} ${d.trim()} до прогрева и лёгкой золотистости`,
  ],
  [
    /Warm (.+?) ((?:in|on) [^.;]+?) for (\d+\s+(?:seconds?|minutes?)) until heated through and fragrant/gi,
    "Прогрейте $1 $2 в течение $3 до тёплого состояния и появления аромата",
  ],
  [
    /Warm (.+?) for (\d+\s+(?:seconds?|minutes?)) until heated through and fragrant/gi,
    "Прогрейте $1 в течение $2 до тёплого состояния и появления аромата",
  ],
  [
    /Sear (.+?)(?:\s+(in .+?))? for (\d+\s+(?:seconds?|minutes?)), letting a deep crust form before breaking into savory crumbles/gi,
    (_, m, loc, d) =>
      `Обжаривайте ${m}${loc ? ` ${loc.trim()}` : ""} ${d.trim()}, давая схватиться румяной корочке перед тем как разбить на кусочки`,
  ],
  [
    /Render (.+?)(?:\s+(in .+?))? for (\d+\s+(?:seconds?|minutes?)) until golden and crisp/gi,
    (_, b, loc, d) =>
      `Вытапливайте ${b}${loc ? ` ${loc.trim()}` : ""} ${d.trim()} до золотистого хруста`,
  ],
  [
    /Sear (.+?) undisturbed(.*?) for (\d+\s+(?:seconds?|minutes?)) until deeply browned on both sides/gi,
    "Обжаривайте $1 не переворачивая$2 $3 до глубокой румяной корочки с обеих сторон",
  ],
  [
    /, then crack in (.+?) and cook gently until the whites are set/gi,
    ", затем добавьте $1 и готовьте аккуратно до схватывания белка",
  ],
  [
    /, then make wells and crack in (.+?) for the final (\d+\s+(?:seconds?|minutes?)) until the whites are set/gi,
    ", затем сделайте лунки и добавьте $1 на последние $2 до схватывания белка",
  ],
  [/\(reaching (\d+)°C internal\)/gi, "(до $1°C внутри)"],
  [
    /\. While it (?:sears undisturbed|cooks|sets), prep (.+?)(?=\.|$)/gi,
    ". Пока ингредиент готовится, подготовьте $1",
  ],
  [
    /Transfer seared (.+?) to a warm plate to rest, and pour off all but 1 tablespoon of the rendered bacon fat from the (?:skillet|pot)\.?/gi,
    "Переложите обжаренные $1 на тёплую тарелку отдохнуть, слив лишний жир бекона и оставив 1 ст. л.",
  ],
  [
    /Transfer seared (.+?) to a warm plate to rest, reserving the rendered pan fat and fond in the (skillet|pot)\.?/gi,
    (_, items, v) =>
      `Переложите обжаренные ${items} на тёплую тарелку отдохнуть, сохранив в ${/pot/i.test(v) ? "кастрюле" : "сковороде"} вытопленный жир и соки со дна.`,
  ],
  [
    /Transfer crisp (.+?) to a plate so its golden crust stays crunchy\.?/gi,
    "Переложите хрустящие $1 на тарелку, чтобы золотистая корочка оставалась хрустящей.",
  ],

  // Sauté & CSP burn-guard rules
  [
    /Saut[ée] (.+?) (in .+?) (over .+?) until lightly softened, then add /gi,
    "Обжарьте $1 $2 $3 до лёгкой мягкости, затем добавьте ",
  ],
  [
    /Add ([^.;]+?) (\b(?:in|on) [^.;]+?) and cook gently over medium heat for (\d+\s+(?:seconds?|minutes?)) until fragrant and golden at the edges \(do not let it brown or scorch\)/gi,
    "Добавьте $1 $2 и аккуратно прогревайте на среднем огне $3 до появления аромата и лёгкого золотистого оттенка по краям (не допускайте подгорания)",
  ],
  [
    /Add (.+?) and cook gently over medium heat for (\d+\s+(?:seconds?|minutes?)) until fragrant and golden at the edges \(do not let it brown or scorch\)/gi,
    "Добавьте $1 и аккуратно прогревайте на среднем огне $2 до появления аромата и лёгкого золотистого оттенка по краям (не допускайте подгорания)",
  ],
  [
    /(.+?) (to .+?) with enough water or broth to cover \(about 2 cups liquid per cup of grain\);\s*cover and simmer over low heat for (\d+\s+(?:seconds?|minutes?)) until the liquid is absorbed and the grains are fluffy and tender/gi,
    "$1 $2, залейте водой или бульоном (около 2 частей жидкости на 1 часть крупы), накройте и томите на слабом огне $3 до полного впитывания жидкости и рассыпчатости",
  ],
  [
    /(.+?) (to .+?) with enough water or broth to cover;\s*cover and simmer (.+?) for (\d+\s+(?:seconds?|minutes?)) until al dente/gi,
    "$1 $2, залейте водой или бульоном, накройте и варите $3 $4 до аль денте",
  ],
  [/, stirring in (.+?) near the end/gi, ", добавив $1 в самом конце"],
  [
    /Air-fry (.+?) (in .+?) (at .+?) for (\d+\s+(?:seconds?|minutes?)) until tender-crisp/gi,
    "Готовьте $1 в аэрогриле $3 $4 до нежной хрустящей корочки",
  ],
  [
    /Roast (.+?) (on .+?) (at .+?) for (\d+\s+(?:seconds?|minutes?)) until tender-crisp/gi,
    "Запекайте $1 $2 $3 $4 до румяности и мягкости",
  ],
  [
    /Add (.+?) into the reserved bacon fat in the (skillet|pot) and cook (.+?) for (\d+\s+(?:seconds?|minutes?))/gi,
    (_, items, v, h, d) =>
      `Добавьте ${items} ${/pot/i.test(v) ? "в кастрюлю" : "в сковороду"} с жиром бекона и готовьте ${h} ${d}`,
  ],
  [/Add ([^.;]+?) and cook for (\d+\s+(?:seconds?|minutes?))/gi, "Добавьте $1 и готовьте $2"],
  [
    /Add ([^.;]+?) (\b(?:in|on) [^.;]+?) and cook ([^.;]+?) for (\d+\s+(?:seconds?|minutes?))/gi,
    "Добавьте $1 $2 и готовьте $3 $4",
  ],
  [
    /Add ([^.;]+?) (\b(?:in|on|at) [^.;]+?) for (\d+\s+(?:seconds?|minutes?)),\s*([^.]+)/gi,
    "Добавьте $1 $2 на $3, $4",
  ],

  [/until golden and fork-tender/gi, "до золотистого цвета и мягкости"],
  [/until steaming hot and lightly crisped/gi, "до горячего состояния и лёгкого хруста"],
  [
    /until aromatic oils bloom and edges soften/gi,
    "пока не раскроются ароматы специй и края не станут мягче",
  ],
  [
    /with brisk wok-style tossing until vibrant and crisp-tender/gi,
    "быстро помешивая как в воке до яркого цвета и хруста",
  ],
  [/until lightly blistered with sweet smoky edges/gi, "до лёгких подпечённых румяных краёв"],
  [/into a fragrant, golden soffritto base/gi, "до ароматной золотистой базы софрито"],
  [/until tender-crisp/gi, "до мягко-хрустящего состояния"],

  [/stir in (.+?) for the remaining (\d+) minutes?/gi, "вмешайте $1 на оставшиеся $2 мин"],
  [
    /shake the basket to distribute (.+?) during the final (\d+\s+(?:seconds?|minutes?)) until fragrant without scorching/gi,
    "встряхните корзину, распределив $1 в последние $2, до появления аромата без подгорания",
  ],
  [
    /scatter (.+?) over the pan for the final (\d+\s+(?:seconds?|minutes?)) until fragrant without burning/gi,
    "распределите $1 по противню на последние $2 до аромата без подгорания",
  ],
  [
    /toss in (.+?) during the final (\d+\s+(?:seconds?|minutes?)),\s*blooming in the hot fat until fragrant so it never scorches/gi,
    "добавьте $1 за последние $2, раскрывая аромат в горячем масле без подгорания",
  ],
  [
    /toss in (.+?) during the final (\d+\s+(?:seconds?|minutes?)),\s*infusing the oil until fragrant so it never scorches/gi,
    "добавьте $1 за последние $2, ароматизируя масло без подгорания",
  ],
  [
    /toss in (.+?) during the final (\d+\s+(?:seconds?|minutes?)),\s*saut[ée]ing until fragrant so it never scorches/gi,
    "добавьте $1 за последние $2, быстро прогревая до аромата без подгорания",
  ],
  [
    /blooming in the hot fat until fragrant so it never scorches/gi,
    "раскрывая аромат в горячем масле без подгорания",
  ],
  [/infusing the oil until fragrant so it never scorches/gi, "ароматизируя масло без подгорания"],
  [/saut[ée]ing until fragrant so it never scorches/gi, "обжаривая до аромата без подгорания"],

  // Deglaze & simmer templates
  [
    /Use pre-cooked or microwave-steamed (.+?) and toss everything (.+?) for 3 minutes until warmed through/gi,
    "Используйте заранее отваренные (или разогретые) $1 и перемешайте всё $2 3 минуты до полного прогрева",
  ],
  [
    /Toss everything (.+?) with (.+?) for (\d+\s+(?:seconds?|minutes?)) until glossy and heated through/gi,
    "Перемешайте всё $1 с $2 в течение $3 до глянца и горячего состояния",
  ],
  [
    /Pour in (.+?) and 350ml of hot water ([^,]+), scraping up the savory fond, and steep at a gentle bare simmer (.+?) for (\d+\s+(?:seconds?|minutes?)) until (?:tender and )?a fragrant, clear bouillon forms/gi,
    "Влейте $1 и 350 мл горячей воды $2, соскребая ароматный осадок со дна, и томите на едва заметном кипении $3 $4 до образования ароматного прозрачного бульона",
  ],
  [
    /Pour in 400ml of aromatic broth or hot water ([^,]+), scraping up the savory fond, and steep at a gentle bare simmer (.+?) for (\d+\s+(?:seconds?|minutes?)) until (?:tender and )?a fragrant, clear bouillon forms/gi,
    "Влейте 400 мл ароматного бульона или горячей воды $1, соскребая соки со дна, и томите $2 $3 до образования ароматного прозрачного бульона",
  ],
  [
    /Stir (.+?) (in .+?) with an equal volume of hot water or broth, cover off the heat for 5 minutes until absorbed, then fluff with a fork/gi,
    "Смешайте $1 ($2) с равным объёмом кипятка или бульона, накройте без огня на 5 минут до впитывания и разрыхлите вилкой",
  ],
  [
    /Add (.+?) (to .+?) with enough water or broth to cover \(about 2 cups liquid per cup of grain\)\. Bring to a gentle simmer, cover, and cook over low heat for (\d+\s+(?:seconds?|minutes?)) until the liquid is absorbed and the grains are fluffy and tender; fluff with a fork/gi,
    "Всыпьте $1 $2 и залейте водой или бульоном (около 2 частей жидкости на 1 часть крупы). Доведите до слабого кипения, накройте и томите на слабом огне $3 до впитывания жидкости; разрыхлите вилкой",
  ],
  [
    /Add (.+?) (to .+?) with enough water or broth to cover\. Cover and simmer (.+?) for (\d+\s+(?:seconds?|minutes?)) until al dente and the released starch binds the liquid into a glossy sauce/gi,
    "Добавьте $1 $2 и залейте водой или бульоном так, чтобы едва покрывало. Накройте и варите $3 $4 до аль денте, пока крахмал не свяжет жидкость в глянцевый соус",
  ],
  [
    /Simmer (.+?) with (.+?) ((?:in|on) .+?) over medium-low heat for (\d+\s+(?:seconds?|minutes?)),\s*stirring occasionally until creamy and tender/gi,
    (_, grain, liq, loc, dur) => {
      const locLiq = /water or milk/i.test(liq) ? "водой или молоком" : liq;
      return `Томите ${grain} с ${locLiq} ${loc} на средне-слабом огне ${dur}, периодически помешивая, до кремовой нежной консистенции`;
    },
  ],
  [
    /Add (.+?) (to .+?) with a splash of water\.\s*Cover and simmer (.+?) for (3 to 4 minutes|\d+\s+(?:seconds?|minutes?)) until pillowy and tender and the sauce coats evenly/gi,
    (_, pasta, dest, heat, dur) =>
      `Добавьте ${pasta} ${dest} с парой ложек воды. Накройте и томите ${heat} ${/3 to 4 minutes/i.test(dur) ? "3–4 мин" : dur} до воздушной мягкости и ровного покрытия соусом`,
  ],
  [
    /Add (.+?) (to .+?) with a splash of hot water to loosen the strands\.\s*Simmer and toss (.+?) for (3 to 4 minutes|\d+\s+(?:seconds?|minutes?)) until tender and coated in a glossy glaze/gi,
    (_, pasta, dest, heat, dur) =>
      `Добавьте ${pasta} ${dest} с парой ложек горячей воды, чтобы разделить нити лапши. Томите, перемешивая, ${heat} ${/3 to 4 minutes/i.test(dur) ? "3–4 мин" : dur} до мягкости и глянцевой глазури`,
  ],
  [
    /Melt (.+?) ((?:in|on) .+?) over medium-low heat and toast (.+?) for 1 to 2 minutes per side until crisp and golden/gi,
    "Растопите $1 $2 на средне-слабом огне и поджарьте $3 по 1–2 минуты с каждой стороны до хрустящей золотистой корочки",
  ],
  [
    /Fold in (.+?) ((?:in|on) .+?) and toss (.+?) for 2 minutes until steaming hot;\s*push to one side of the (skillet|pot), pour in beaten (.+?),\s*and scramble gently for (\d+\s+(?:seconds?|minutes?)) into soft ribbons,\s*then drizzle in (.+?) and toss everything together/gi,
    "Добавьте $1 $2 и прогрейте $3 2 минуты; сдвиньте в сторону, влейте взбитые $5 и аккуратно помешивайте $6 до нежных хлопьев, затем влейте $7 и всё перемешайте",
  ],
  [
    /Fold in (.+?) ((?:in|on) .+?) and toss (.+?) for 2 minutes until steaming hot;\s*push to one side of the (skillet|pot), pour in beaten (.+?),\s*and scramble gently for (\d+\s+(?:seconds?|minutes?)) into soft ribbons and toss everything together/gi,
    "Добавьте $1 $2 и прогрейте $3 2 минуты; сдвиньте в сторону, влейте взбитые $5 и аккуратно помешивайте $6 до нежных хлопьев, затем всё перемешайте",
  ],
  [
    /Fold in (.+?) ((?:in|on) .+?) and toss (.+?) for (\d+\s+(?:seconds?|minutes?)) until steaming hot and lightly toasted/gi,
    "Вмешайте $1 $2 и прогрейте $3 $4 до лёгкой поджаристости",
  ],
  [
    /Warm (.+?) ((?:in|on) .+?) for 1 to 2 minutes until lightly toasted and pliable to serve alongside/gi,
    "Прогрейте $1 $2 1–2 минуты до мягкости и лёгкой румяной корочки к подаче",
  ],
  [
    /Push ingredients to one side of the (?:skillet|pot), pour in beaten (.+?), and scramble gently for (\d+\s+(?:seconds?|minutes?)) into soft ribbons, then drizzle in (.+?) and toss everything together/gi,
    "Сдвиньте ингредиенты на край, влейте взбитые $1 и аккуратно помешивайте $2 до мягких нежных хлопьев, затем влейте $3 и всё перемешайте",
  ],
  [
    /Push ingredients to one side of the (?:skillet|pot), pour in beaten (.+?), and scramble gently for (\d+\s+(?:seconds?|minutes?)) into soft ribbons and toss with the (?:pan|pot) juices/gi,
    "Сдвиньте ингредиенты на край, влейте взбитые $1, аккуратно помешивайте $2 до нежных хлопьев и соедините с соками",
  ],
  [
    /Whisk (.+?) with 3 tablespoons of warm water and pour into the (pan|pot|skillet),\s*simmering (.+?) for (\d+\s+(?:seconds?|minutes?)) until a smooth, glossy glaze forms/gi,
    (_, items, v, h, d) =>
      `Размешайте ${items} с 3 ст. л. тёплой воды и влейте в ${/pot/i.test(v) ? "кастрюлю" : "сковороду"}; томите ${h} ${d} до получения гладкой глянцевой глазури`,
  ],
  [
    /Pour in (.+?) mixed with 3 tablespoons of water to build a light pan sauce,\s*and simmer (.+?) for (\d+\s+(?:seconds?|minutes?))/gi,
    "Влейте $1 с 3 ст. л. воды, чтобы получить лёгкий соус на сковороде, и томите $2 $3",
  ],
  [
    /Pour in (.+?) to build a light pan sauce,\s*and simmer (.+?) for (\d+\s+(?:seconds?|minutes?))/gi,
    "Влейте $1 для лёгкого соуса на сковороде и томите $2 $3",
  ],
  [
    /Pour in (.+?) mixed with 3 tablespoons of water to deglaze the (pan|pot|skillet), scraping up the golden fond with a wooden spoon, and simmer (.+?) for (\d+\s+(?:seconds?|minutes?))/gi,
    (_, items, v, h, d) =>
      `Влейте ${items} с 3 ст. л. воды, чтобы деглазировать ${/pot/i.test(v) ? "кастрюлю" : "сковороду"} и поднять золотистый осадок деревянной лопаткой, и томите ${h} ${d}`,
  ],
  [
    /Pour in (.+?) (?:to deglaze \(déglacer\) the caramelized fond|to deglaze the (pan|pot|skillet), scraping up the golden fond with a wooden spoon), and simmer (.+?) for (\d+\s+(?:seconds?|minutes?))/gi,
    (_, items, v, h, d) =>
      `Влейте ${items}, чтобы деглазировать ${v && /pot/i.test(v) ? "кастрюлю" : "сковороду"} и растворить румяный налёт со дна, и томите ${h} ${d}`,
  ],
  [/to build a light pan sauce/gi, "для лёгкого соуса на сковороде"],
  [
    /Toss in the drained (.+?) to coat evenly in the sauce\.?/gi,
    "Добавьте отваренные $1 и перемешайте, чтобы равномерно покрыть соусом.",
  ],
  [
    /, tossing vigorously with a splash of reserved starchy cooking water so gelatinized starch binds the fat and liquid into a glossy emulsion/gi,
    ", энергично перемешивая с небольшим количеством крахмалистого отвара до глянцевой эмульсии",
  ],
  [
    /, whisking the mustard mucilage to emulsify the pan juices and fat into a cohesive velouté-style glaze/gi,
    ", взбивая горчицу с соками сковороды в бархатистую однородную глазурь",
  ],
  [/a splash of water/gi, "немного воды"],
  [/(?:pan|pot) juices/gi, "соки со дна посуды"],
  [/until a glossy, balanced glaze forms/gi, "до образования глянцевой сбалансированной глазури"],
  [/until slightly thickened/gi, "до лёгкого загустения"],
  [/, wilting in (.+?) during the final minutes/gi, ", добавив $1 в конце для припускания"],
  [
    /, then stir in (.+?) at the end to brighten and balance/gi,
    ", затем вмешайте $1 в конце для свежести и баланса",
  ],
  [
    /Return the rested (.+?) and any juices to steep gently in the aromatic broth/gi,
    "Верните отдохнувшие $1 с соками в ароматный бульон",
  ],
  [
    /Return the rested (.+?) and any juices to the (skillet|pot) to warm through/gi,
    (_, items, v) =>
      `Верните отдохнувшие ${items} с соком в ${/pot/i.test(v) ? "кастрюлю" : "сковороду"} для прогрева`,
  ],
  [
    /Return the rested (.+?) to the basket to toss and warm through/gi,
    "Верните $1 в корзину аэрогриля и прогрейте",
  ],
  [
    /Return the rested (.+?) to the sheet pan to coat in the glaze/gi,
    "Верните $1 на противень, чтобы покрыть глазурью",
  ],
  [
    /Return the rested (.+?) along with any accumulated juices to the (pan|pot|skillet) to coat in the glaze/gi,
    (_, items, v) =>
      `Верните отдохнувшие ${items} вместе с соками в ${/pot/i.test(v) ? "кастрюлю" : "сковороду"}, чтобы обвалять в глазури`,
  ],
  [
    /Fold the crisp (.+?) back into the (skillet|pot) to coat in the sauce\.?/gi,
    (_, items, v) =>
      `Верните хрустящие ${items} обратно в ${/pot/i.test(v) ? "кастрюлю" : "сковороду"}, чтобы покрыть соусом.`,
  ],
  [
    /fold the crisp (.+?) back into the (skillet|pot) to warm through/gi,
    (_, items, v) =>
      `верните хрустящие ${items} обратно в ${/pot/i.test(v) ? "кастрюлю" : "сковороду"} для прогрева`,
  ],

  // Finish & garnish clauses
  [
    /return the rested (.+?) to the basket for 1 minute to warm through/gi,
    "верните отдохнувшие $1 в корзину на 1 минуту для прогрева",
  ],
  [
    /return the rested (.+?) to the sheet pan for 1 minute to warm through/gi,
    "верните отдохнувшие $1 на противень на 1 минуту для прогрева",
  ],
  [
    /return the rested (.+?) and any juices to the (skillet|pot) to warm through/gi,
    (_, items, v) =>
      `верните отдохнувшие ${items} с выделившимся соком в ${/pot/i.test(v) ? "кастрюлю" : "сковороду"} для прогрева`,
  ],
  [
    /fold in (.+?) off the heat so the casein proteins melt smoothly without separating/gi,
    "вмешайте $1 вне огня, чтобы сыр мягко расплавился без расслоения",
  ],
  [
    /fold in (.+?) off the heat so residual warmth wakes up their aroma/gi,
    "вмешайте $1 вне огня, чтобы остаточное тепло раскрыло аромат",
  ],
  [/toss with the drained (.+?)(?=,|$)/gi, "перемешайте с отваренными $1"],
  [
    /dollop in (.+?) off the heat for a cool,\s*creamy contrast/gi,
    "выложите сверху ложкой $1 вне огня для свежего сливочного контраста",
  ],
  [
    /scatter (.+?) over the top so residual warmth melts and releases their aroma/gi,
    "посыпьте сверху $1, чтобы сыр подплавился от остаточного тепла",
  ],
  [/top with fresh (.+?)(?=,|$)/gi, "выложите сверху свежий $1"],
  [/serve alongside warmed (.+?)(?=,|$)/gi, "подавайте вместе с тёплым $1"],
  [
    /taste before adding salt due to concentrated savoriness from \*\*([^*]+)\*\*, adjusting with \*\*([^*]+)\*\*/gi,
    "сначала попробуйте на соль из-за насыщенности **$1**, при необходимости доправьте **$2**",
  ],
  [
    /taste before adding salt due to concentrated savoriness from \*\*([^*]+)\*\*/gi,
    "сначала попробуйте на соль из-за насыщенности **$1**",
  ],
  [/season to taste with (.+?)(?=,|$)/gi, "приправьте по вкусу $1"],
  [/Taste for seasoning balance/gi, "Проверьте баланс специй и соли"],
  [
    /and ladle the steaming broth into warmed bowls\.?/gi,
    "и разлейте горячий бульон по тёплым пиалам.",
  ],
  [/and roll seam-side down onto a warmed plate\.?/gi, "и выложите швом вниз на тёплую тарелку."],

  // Adjectives & universal connectors (run last)
  [/\bdiced \*\*/gi, "рубленный кубиками **"],
  [/\bcubed \*\*/gi, "нарезанный кубиками **"],
  [/\bsliced \*\*/gi, "ломтики **"],
  [/\bbite-sized \*\*/gi, "кусочки **"],
  [/\bminced \*\*/gi, "измельчённый **"],
  [/\btorn \*\*/gi, "рваный **"],
  [/in a separate pot of salted water/gi, "в отдельной кастрюле с подсоленной водой"],
  [/in the air fryer basket/gi, "в корзине аэрогриля"],
  [/on a lined sheet pan/gi, "на противне с пергаментом"],
  [/into a greased air-fryer safe dish/gi, "в смазанную форму для аэрогриля"],
  [/\bover high heat\b/gi, "на сильном огне"],
  [/\bover medium-high heat\b/gi, "на средне-сильном огне"],
  [/\bover medium heat\b/gi, "на среднем огне"],
  [/\bover medium-low heat\b/gi, "на средне-слабом огне"],
  [/\bover low heat\b/gi, "на слабом огне"],
  [/\boff the heat\b/gi, "вне огня"],
  [/\boff heat\b/gi, "без нагрева"],
  [/\bat (\d+°C \(\d+°F\))/gi, "при $1"],
  [/\bduring the final (\d+) seconds\b/gi, "на последние $1 сек"],
  [/\bfor the final (\d+) seconds\b/gi, "на последние $1 сек"],
  [/\bfor (\d+) seconds\b/gi, "$1 сек"],
  [/\bfor 1 minute\b/gi, "1 мин"],
  [/\bfor (\d+) minutes\b/gi, "$1 мин"],
  [/\b(\d+) seconds\b/gi, "$1 сек"],
  [/\b(\d+) minutes?\b/gi, "$1 мин"],
  [/\*\*,\s+and\s+\*\*/g, "** и **"],
  [/\*\*,\s+and\s+/gi, "** и "],
  [/\*\*\s+and\s+\*\*/g, "** и **"],
  [/\*\*\s+and\s+/gi, "** и "],
  [/,\s+then\s+/gi, ", затем "],
];

const AST_STEP_RULES_DE: Array<[RegExp, StepRuleReplacement]> = [
  [
    /Preheat the air fryer basket for 2 minutes so rapid convection heat crisps surfaces on contact\.?/gi,
    "Den Korb der Heißluftfritteuse 2 Minuten vorheizen, damit die Umluft sofort für knusprige Ränder sorgt.",
  ],
  [
    /Preheat the lined sheet pan for 2 minutes to establish even radiant heat across the surface\.?/gi,
    "Das mit Backpapier belegte Blech 2 Minuten vorheizen, um gleichmäßige Strahlungshitze aufzubauen.",
  ],
  [
    /Warm the (pot|wok|skillet|pan) over medium heat for 1 minute to establish even thermal contact across the cooking surface\.?/gi,
    (_, v) =>
      `${/pot/i.test(v) ? "Den Topf" : /wok/i.test(v) ? "Den Wok" : "Die Pfanne"} 1 Minute bei mittlerer Hitze vorwärmen für gleichmäßige Wärmeverteilung.`,
  ],
  [
    /Let rest in the basket for 1 minute off heat so internal juices and carryover warmth settle evenly\.?/gi,
    "1 Minute ohne Hitze im Korb ruhen lassen, damit sich Säfte und Restwärme gleichmäßig verteilen.",
  ],
  [
    /Rest on the warm sheet pan for 1 minute so juices redistribute evenly\.?/gi,
    "Auf dem warmen Backblech 1 Minute ruhen lassen, damit sich die Fleischsäfte setzen.",
  ],
  [
    /Remove the (pot|wok|skillet|pan) from direct heat and rest for 1 minute so carryover warmth and juices equalize before plating\.?/gi,
    (_, v) =>
      `${/pot/i.test(v) ? "Den Topf" : /wok/i.test(v) ? "Den Wok" : "Die Pfanne"} von der direkten Hitze nehmen und 1 Minute ruhen lassen, bevor serviert wird.`,
  ],
  [
    /Organize your ingredients next to the workspace for smooth, uninterrupted cooking\.?/gi,
    "Alle Zutaten neben dem Herd griffbereit anordnen für flüssiges Arbeiten.",
  ],
  [
    /Measure and organize all ingredients by the stove \(mise en place\) and warm serving bowls so assembly stays seamless\.?/gi,
    "Alle Zutaten am Herd bereitstellen und Servierschalen vorwärmen, damit das Anrichten reibungslos gelingt.",
  ],
  [
    /Let the (pot|wok|skillet|pan) sit off direct heat for 1 minute, tossing gently so the sauce thickens and clings evenly to every bite\.?/gi,
    (_, v) =>
      `${/pot/i.test(v) ? "Den Topf" : /wok/i.test(v) ? "Den Wok" : "Die Pfanne"} 1 Minute abseits der direkten Hitze ruhen lassen und sanft schwenken, bis die Sauce eindickt und alles gleichmäßig überzieht.`,
  ],
  [
    /Let stand in the basket off heat for 1 minute so crisp exteriors settle before serving\.?/gi,
    "1 Minute ohne Hitze im Korb ruhen lassen, damit die knusprige Kruste vor dem Servieren fest wird.",
  ],
  [
    /Let stand on the warm sheet pan for 1 minute so flavors settle evenly before plating\.?/gi,
    "Auf dem warmen Blech 1 Minute ruhen lassen, damit sich die Aromen vor dem Anrichten setzen.",
  ],

  [
    /\bpat (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*) thoroughly dry with a paper towel and season with (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*)/gi,
    "$1 mit Küchenpapier gründlich trocken tupfen und mit $2 würzen",
  ],
  [
    /\bpat (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*) thoroughly dry with a paper towel/gi,
    "$1 mit Küchenpapier gründlich trocken tupfen",
  ],
  [
    /\bpat (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*) dry with a paper towel,\s*slice into even 1\.5 cm cutlets,\s*and season with (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*)/gi,
    "$1 mit Küchenpapier trocken tupfen, in gleichmäßige 1,5-cm-Scheiben schneiden und mit $2 würzen",
  ],
  [
    /\bpat (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*) dry with a paper towel,\s*slice into even 1\.5 cm cutlets/gi,
    "$1 trocken tupfen und in gleichmäßige 1,5-cm-Scheiben schneiden",
  ],
  [
    /\bPat (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*) dry with a paper towel and season with (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*)/gi,
    "Tupfen Sie $1 mit Küchenpapier trocken und würzen Sie mit $2",
  ],
  [
    /\bSlice (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*) into 1\.5 cm cutlets and season with (\*\*[^*]+\*\*(?:(?:,\s+and\s+|,\s+|\s+(?:and|и|und)\s+)\*\*[^*]+\*\*)*)/gi,
    "Schneiden Sie $1 in 1,5-cm-Scheiben und würzen Sie mit $2",
  ],
  [
    /\bcut ([^;.]*?\*\*[^*]+\*\*(?:[^;.]*?\*\*[^*]+\*\*)*) into even 2 cm cubes/gi,
    "$1 in gleichmäßige 2-cm-Würfel schneiden",
  ],
  [
    /\bthinly slice ([^;.]*?\*\*[^*]+\*\*(?:[^;.]*?\*\*[^*]+\*\*)*)/gi,
    "$1 in dünne Scheiben schneiden",
  ],
  [/\bdice ([^;.]*?\*\*[^*]+\*\*(?:[^;.]*?\*\*[^*]+\*\*)*)/gi, "$1 fein würfeln"],
  [
    /\btrim ([^;.]*?\*\*[^*]+\*\*(?:[^;.]*?\*\*[^*]+\*\*)*) into bite-sized florets/gi,
    "$1 in mundgerechte Röschen teilen",
  ],
  [/\bfinely mince ([^;.]*?\*\*[^*]+\*\*(?:[^;.]*?\*\*[^*]+\*\*)*)/gi, "$1 fein hacken"],
  [/\broughly tear ([^;.]*?\*\*[^*]+\*\*(?:[^;.]*?\*\*[^*]+\*\*)*)/gi, "$1 grob zupfen"],
  [
    /\bwhisk ([^;.]*?\*\*[^*]+\*\*(?:[^;.]*?\*\*[^*]+\*\*)*) vigorously in a bowl until smooth/gi,
    "$1 in einer Schüssel kräftig glatt rühren",
  ],
  [
    /\brinse and drain ([^;.]*?\*\*[^*]+\*\*(?:[^;.]*?\*\*[^*]+\*\*)*)/gi,
    "$1 gründlich abspülen und abtropfen lassen",
  ],
  [/\bmeasure out ([^;.]*?\*\*[^*]+\*\*(?:[^;.]*?\*\*[^*]+\*\*)*)/gi, "$1 abmessen"],

  [
    /Warm (.+?) in a dry (skillet|pot) over medium heat for 1 to 2 minutes until pliable and lightly toasted, then set aside\.?/gi,
    (_, items, v) =>
      `Erwärmen Sie ${items} in ${/pot/i.test(v) ? "einem trockenen Topf" : "einer trockenen Pfanne"} bei mittlerer Hitze 1–2 Minuten, bis es geschmeidig und leicht getoastet ist, dann beiseitelegen.`,
  ],
  [
    /Pour boiling salted water over (.+?) \(1:1 ratio\), cover off the heat for 5 minutes until absorbed, then fluff with a fork\.?/gi,
    "Gießen Sie kochendes Salzwasser (1:1) über $1, decken Sie es abseits der Hitze 5 Minuten ab und lockern es mit einer Gabel auf.",
  ],
  [
    /Warm (.+?) gently with a splash of water covered for 2 to 3 minutes until steaming hot and fluffy\.?/gi,
    "Erwärmen Sie $1 zugedeckt mit einem Schuss Wasser 2–3 Minuten, bis alles dampfend heiß und locker ist.",
  ],
  [
    /Simmer (.+?) covered in a separate pot of salted water over low heat for (\d+\s+(?:seconds?|minutes?)) until tender and water is absorbed, then rest 5 minutes and fluff with a fork\.?/gi,
    "Köcheln Sie $1 zugedeckt in einem separaten Topf mit Salzwasser $2 bei schwacher Hitze, bis das Wasser aufgenommen ist; 5 Minuten ruhen lassen und auflockern.",
  ],
  [
    /Boil cubed (.+?) (.+?) for (\d+\s+(?:seconds?|minutes?)) until fork-tender, then drain well\.?/gi,
    "Kochen Sie gewürfelte $1 $2 $3 bissfest-zart, dann gut abgießen.",
  ],
  [
    /Simmer (.+?) covered with water or milk over medium-low heat for (\d+\s+(?:seconds?|minutes?)) until creamy and tender\.?/gi,
    "$1 abgedeckt mit Wasser oder Milch bei mittlerer bis schwacher Hitze $2 cremig und zart köcheln.",
  ],
  [
    /Cook (.+?) (.+?) for (\d+\s+(?:seconds?|minutes?)) until tender,\s*then drain well\.?/gi,
    "$1 $2 $3 bissfest garen, dann gut abgießen.",
  ],
  [
    /Cook (.+?) (.+?) for (\d+\s+(?:seconds?|minutes?)) until al dente, reserving a splash of starchy cooking water before draining\.?/gi,
    "Kochen Sie $1 $2 $3 bissfest (al dente); vor dem Abgießen etwas Kochwasser auffangen.",
  ],

  [
    /Whisk (\*\*[^*]+\*\*) with a pinch of (\*\*[^*]+\*\*) until smooth, then pour into a greased air-fryer safe dish/gi,
    "$1 mit einer Prise $2 glatt verquirlen und in eine gefettete, für die Heißluftfritteuse geeignete Form gießen",
  ],
  [
    /Whisk (\*\*[^*]+\*\*) until smooth, then pour into a greased air-fryer safe dish/gi,
    "$1 glatt verquirlen und in eine gefettete Heißluftfritteusen-Form gießen",
  ],
  [
    /Pour the whisked (\*\*[^*]+\*\*) into a greased air-fryer safe dish/gi,
    "Die verquirlten $1 in eine gefettete Form für die Heißluftfritteuse gießen",
  ],
  [
    /Whisk (\*\*[^*]+\*\*) with a pinch of (\*\*[^*]+\*\*) until smooth, then pour onto a greased lined sheet pan/gi,
    "$1 mit einer Prise $2 glatt verquirlen und auf ein gefettetes, ausgelegtes Backblech gießen",
  ],
  [
    /Whisk (\*\*[^*]+\*\*) until smooth, then pour onto a greased lined sheet pan/gi,
    "$1 glatt verquirlen und auf ein gefettetes, ausgelegtes Backblech gießen",
  ],
  [
    /Pour the whisked (\*\*[^*]+\*\*) onto a greased lined sheet pan/gi,
    "Die verquirlten $1 auf ein gefettetes, ausgelegtes Backblech gießen",
  ],
  [
    /Whisk (\*\*[^*]+\*\*) with a pinch of (\*\*[^*]+\*\*) until smooth, then pour into (?:the )?(?:large )?(skillet|pan|pot)/gi,
    (_, e, s, v) =>
      `${e} mit einer Prise ${s} verquirlen und in ${/pot/i.test(v) ? "den Topf" : "die Pfanne"} gießen`,
  ],
  [
    /Whisk (\*\*[^*]+\*\*) until smooth, then pour into (?:the )?(?:large )?(skillet|pan|pot)/gi,
    (_, e, v) =>
      `${e} glatt verquirlen und in ${/pot/i.test(v) ? "den Topf" : "die Pfanne"} gießen`,
  ],
  [
    /Pour the whisked (\*\*[^*]+\*\*) into (?:the )?(?:large )?(skillet|pan|pot)/gi,
    (_, e, v) => `Die verquirlten ${e} in ${/pot/i.test(v) ? "den Topf" : "die Pfanne"} gießen`,
  ],
  [
    /, folding in (.+?) so it wilts gently into the curds/gi,
    ", dabei $1 sanft in die Eimasse unterheben",
  ],
  [
    /and air-fry (.+?) for (\d+\s+(?:seconds?|minutes?)) until the edges puff and the center softly sets\.?/gi,
    "und $1 $2 in der Heißluftfritteuse garen, bis die Ränder aufgehen und die Mitte weich stockt.",
  ],
  [
    /and bake (.+?) for (\d+\s+(?:seconds?|minutes?)) until the edges puff and the center softly sets\.?/gi,
    "und $1 $2 backen, bis die Ränder aufgehen und die Mitte weich stockt.",
  ],
  [
    /Swirl the (pan|pot) while stirring rapidly in small circles to form fine ribbons, let the underside set for (\d+\s+(?:seconds?|minutes?)) while keeping a glossy baveuse interior, then fold into a sleek half-moon or tri-fold\.?/gi,
    (_, v, d) =>
      `${/pot/i.test(v) ? "Den Topf" : "Die Pfanne"} schwenken und rasch in kleinen Kreisen rühren, Unterseite ${d} stocken lassen (innen cremig bleiben) und zum glatten Halbmond falten.`,
  ],
  [
    /Gently draw the edges inward with a spatula for 30 seconds, then cook undisturbed for (\d+\s+(?:seconds?|minutes?)) until softly set and custardy\.?/gi,
    "Die Ränder 30 Sekunden behutsam mit dem Pfannenwender nach innen schieben, dann ungestört $1 garen, bis alles samtig gestockt ist.",
  ],

  [
    /Off the heat, rub (.+?) across the warm crest of the folded omelet for a mirror-like French bistro sheen\.?/gi,
    "Abseits der Hitze mit $1 über das warme Omelett streichen für einen französischen Bistro-Glanz.",
  ],
  [
    /Remove from direct heat and swirl in (.+?) \(monter au beurre\) until melted and emulsified into a velvety, restaurant-glossy pan glaze\.?/gi,
    "Vom Herd nehmen und $1 schwenkend einarbeiten (monter au beurre), bis eine samtig-glänzende Sauce entsteht.",
  ],

  [
    /Warm (.+?) ((?:in|on) [^.;]+?) over medium-low heat with a splash of water for (\d+\s+(?:seconds?|minutes?)) until softened and fragrant\.?/gi,
    "$1 $2 bei mittlerer bis schwacher Hitze mit einem Schuss Wasser $3 erwärmen, bis es weich ist und duftet.",
  ],
  [
    /Warm (\*\*[^*]+\*\*) in (?:a|the) (?:large )?(pot|skillet|pan) (over (?:low|medium(?:-low|-high)?|high) heat)\./gi,
    (_, f, v, h) =>
      `${f} in ${/pot/i.test(v) ? "einem großen Topf" : "einer Pfanne"} ${h} erwärmen.`,
  ],
  [
    /Heat (\*\*[^*]+\*\*) in (?:a|the) (?:large )?(pot|skillet|pan) (.+?) until shimmering\./gi,
    (_, f, v, h) =>
      `${f} in ${/pot/i.test(v) ? "einem großen Topf" : "einer Pfanne"} ${h.trim()} erhitzen, bis es schimmert.`,
  ],
  [
    /Heat (\*\*[^*]+\*\*) (on a lined sheet pan|in the air fryer basket) (.+?) until shimmering\./gi,
    "$1 ($2) $3 erhitzen.",
  ],
  [
    /Toss (.+?) with (\*\*[^*]+\*\*) and arrange in the air fryer basket\.?/gi,
    "$1 mit $2 mischen und im Korb der Heißluftfritteuse verteilen.",
  ],
  [/Arrange (.+?) in the air fryer basket\.?/gi, "$1 im Korb der Heißluftfritteuse anordnen."],
  [
    /Coat (.+?) with (\*\*[^*]+\*\*) and arrange on a lined sheet pan/gi,
    "$1 mit $2 benetzen und auf dem Backblech auslegen",
  ],
  [/Arrange (.+?) on a lined sheet pan/gi, "$1 auf dem ausgelegten Backblech verteilen"],
  [
    /Air-fry (.+?) for (\d+\s+(?:seconds?|minutes?)) until crisp and cooked through(?:\s*\((\d+°C internal)\))?\.?(?:\s*Transfer cooked (.+?) to a plate to rest\.?)?/gi,
    (_, h, d, temp, rest) =>
      `${h.trim()} ${d.trim()} in der Heißluftfritteuse knusprig und durchgaren${temp ? ` (${temp.replace("internal", "Kerntemperatur")})` : ""}.${rest ? ` ${rest} zum Ruhen auf einen Teller legen.` : ""}`,
  ],
  [
    /and roast (.+?) for (\d+\s+(?:seconds?|minutes?)) until deeply browned(?:\s*\((\d+°C internal)\))?\.?(?:\s*Transfer roasted (.+?) to a warm plate to rest\.?)?/gi,
    (_, h, d, temp, rest) =>
      `und ${h.trim()} ${d.trim()} rösten, bis alles kräftig gebräunt ist${temp ? ` (${temp.replace("internal", "Kerntemperatur")})` : ""}.${rest ? ` Geröstetes ${rest} zum Ruhen auf einen warmen Teller legen.` : ""}`,
  ],
  [
    /Make wells (.*?) and crack in (.+?) \(or pour in beaten eggs\), cooking gently for (\d+\s+(?:seconds?|minutes?)) until the whites are set and curds are tender/gi,
    "Mulden formen $1, $2 hineinschlagen und $3 sanft garen, bis das Eiweiß fest und der Kern zart ist",
  ],
  [
    /Sear (.+?) and render (.+?) undisturbed(?:\s+(in .+?))? for (\d+\s+(?:seconds?|minutes?)) until deeply browned on both sides/gi,
    (_, m, b, loc, d) =>
      `${m} anbraten und ${b}${loc ? ` ${loc.trim()}` : ""} ungestört ${d.trim()} auslassen, bis beides tief gebräunt ist`,
  ],
  [
    /Render (.+?) for (\d+\s+(?:seconds?|minutes?)) until golden and crisp, then make wells and crack in (.+?), cooking gently until the whites are set/gi,
    "$1 $2 goldbraun und knusprig auslassen, Mulden formen, $3 hineinschlagen und sanft stocken lassen",
  ],
  [
    /Lay (.+?) skin-side down(.*?) and press gently for 10 seconds;\s*sear undisturbed for (\d+\s+(?:seconds?|minutes?)) until crispy golden skin forms, flipping for the final minute/gi,
    "$1 mit der Hautseite nach unten$2 10 Sekunden leicht andrücken; ungestört $3 knusprig anbraten und in der letzten Minute wenden",
  ],
  [
    /Sear cubed (.+?) undisturbed(.*?) for (\d+\s+(?:seconds?|minutes?)) until a crisp golden crust forms on all sides/gi,
    "Gewürfelte $1 ungestört$2 $3 rundherum mit einer goldbraunen Kruste anbraten",
  ],
  [
    /Saut[ée] rinsed (.+?)(?:\s+(in .+?))? for (\d+\s+(?:seconds?|minutes?)) until warmed through and lightly toasted/gi,
    (_, l, loc, d) =>
      `Abgespülte ${l}${loc ? ` ${loc.trim()}` : ""} ${d.trim()} anbraten, bis sie durchgewärmt und leicht geröstet sind`,
  ],
  [
    /Warm (.+?) ((?:in|on) [^.;]+?) for (\d+\s+(?:seconds?|minutes?)) until heated through and fragrant/gi,
    "$1 $2 $3 erwärmen, bis alles heiß ist und duftet",
  ],
  [
    /Warm (.+?) for (\d+\s+(?:seconds?|minutes?)) until heated through and fragrant/gi,
    "$1 $2 erwärmen, bis alles heiß ist und duftet",
  ],
  [
    /Sear (.+?)(?:\s+(in .+?))? for (\d+\s+(?:seconds?|minutes?)), letting a deep crust form before breaking into savory crumbles/gi,
    (_, m, loc, d) =>
      `${m}${loc ? ` ${loc.trim()}` : ""} ${d.trim()} anbraten, eine dunkle Kruste bilden lassen und dann zerteilen`,
  ],
  [
    /Render (.+?)(?:\s+(in .+?))? for (\d+\s+(?:seconds?|minutes?)) until golden and crisp/gi,
    (_, b, loc, d) =>
      `${b}${loc ? ` ${loc.trim()}` : ""} ${d.trim()} goldbraun und knusprig auslassen`,
  ],
  [
    /Sear (.+?) undisturbed(.*?) for (\d+\s+(?:seconds?|minutes?)) until deeply browned on both sides/gi,
    "$1 ungestört$2 $3 von beiden Seiten kräftig anbraten",
  ],
  [
    /, then crack in (.+?) and cook gently until the whites are set/gi,
    ", dann $1 hineingeben und sanft garen, bis das Eiweiß fest ist",
  ],
  [
    /, then make wells and crack in (.+?) for the final (\d+\s+(?:seconds?|minutes?)) until the whites are set/gi,
    ", dann Mulden formen und $1 für die letzten $2 zugeben, bis das Eiweiß fest ist",
  ],
  [/\(reaching (\d+)°C internal\)/gi, "(bis $1°C Kerntemperatur)"],
  [
    /\. While it (?:sears undisturbed|cooks|sets), prep (.+?)(?=\.|$)/gi,
    ". Währenddessen $1 vorbereiten",
  ],
  [
    /Transfer seared (.+?) to a warm plate to rest, and pour off all but 1 tablespoon of the rendered bacon fat from the (?:skillet|pot)\.?/gi,
    "Angebratene $1 auf einen warmen Teller zum Ruhen legen und ausgelassenes Fett bis auf 1 EL abgießen.",
  ],
  [
    /Transfer seared (.+?) to a warm plate to rest, reserving the rendered pan fat and fond in the (skillet|pot)\.?/gi,
    (_, items, v) =>
      `Angebratene ${items} auf einen warmen Teller zum Ruhen legen; Bratensatz und Fett in ${/pot/i.test(v) ? "dem Topf" : "der Pfanne"} lassen.`,
  ],
  [
    /Transfer crisp (.+?) to a plate so its golden crust stays crunchy\.?/gi,
    "Knusprige $1 auf einen Teller legen, damit die goldbraune Kruste kross bleibt.",
  ],

  [
    /Saut[ée] (.+?) (in .+?) (over .+?) until lightly softened, then add /gi,
    "$1 $2 $3 leicht anschwitzen, dann dazugeben: ",
  ],
  [
    /Add ([^.;]+?) (\b(?:in|on) [^.;]+?) and cook gently over medium heat for (\d+\s+(?:seconds?|minutes?)) until fragrant and golden at the edges \(do not let it brown or scorch\)/gi,
    "$1 $2 geben und bei mittlerer Hitze $3 sanft garen, bis es duftet und an den Rändern leicht goldbraun wird (nicht verbrennen lassen)",
  ],
  [
    /Add (.+?) and cook gently over medium heat for (\d+\s+(?:seconds?|minutes?)) until fragrant and golden at the edges \(do not let it brown or scorch\)/gi,
    "$1 zugeben und bei mittlerer Hitze $2 sanft garen, bis es duftet und an den Rändern leicht goldbraun wird (nicht verbrennen lassen)",
  ],
  [
    /(.+?) (to .+?) with enough water or broth to cover \(about 2 cups liquid per cup of grain\);\s*cover and simmer over low heat for (\d+\s+(?:seconds?|minutes?)) until the liquid is absorbed and the grains are fluffy and tender/gi,
    "$1 $2 mit ausreichend Wasser oder Brühe (ca. 2 Tassen pro Tasse Getreide) geben, abdecken und bei schwacher Hitze $3 köcheln, bis die Körner locker sind",
  ],
  [
    /(.+?) (to .+?) with enough water or broth to cover;\s*cover and simmer (.+?) for (\d+\s+(?:seconds?|minutes?)) until al dente/gi,
    "$1 $2 knapp mit Wasser oder Brühe bedecken, abdecken und $3 $4 bissfest (al dente) köcheln",
  ],
  [/, stirring in (.+?) near the end/gi, ", am Ende $1 unterrühren"],
  [
    /Air-fry (.+?) (in .+?) (at .+?) for (\d+\s+(?:seconds?|minutes?)) until tender-crisp/gi,
    "$1 in der Heißluftfritteuse $3 $4 bissfest garen",
  ],
  [
    /Roast (.+?) (on .+?) (at .+?) for (\d+\s+(?:seconds?|minutes?)) until tender-crisp/gi,
    "$1 $2 $3 $4 bissfest rösten",
  ],
  [
    /Add (.+?) into the reserved bacon fat in the (skillet|pot) and cook (.+?) for (\d+\s+(?:seconds?|minutes?))/gi,
    (_, items, v, h, d) =>
      `${items} im ausgelassenen Speckfett ${/pot/i.test(v) ? "im Topf" : "in der Pfanne"} ${h} ${d} garen`,
  ],
  [/Add ([^.;]+?) and cook for (\d+\s+(?:seconds?|minutes?))/gi, "$1 dazugeben und $2 garen"],
  [
    /Add ([^.;]+?) (\b(?:in|on) [^.;]+?) and cook ([^.;]+?) for (\d+\s+(?:seconds?|minutes?))/gi,
    "$1 $2 geben und $3 $4 garen",
  ],
  [
    /Add ([^.;]+?) (\b(?:in|on|at) [^.;]+?) for (\d+\s+(?:seconds?|minutes?)),\s*([^.]+)/gi,
    "$1 $2 für $3 zugeben, $4",
  ],

  [/until golden and fork-tender/gi, "bis alles goldbraun und weich ist"],
  [/until steaming hot and lightly crisped/gi, "bis alles dampfend heiß und leicht kross ist"],
  [
    /until aromatic oils bloom and edges soften/gi,
    "bis Gewürze duften und die Ränder weich werden",
  ],
  [
    /with brisk wok-style tossing until vibrant and crisp-tender/gi,
    "unter schnellem Schwenken bissfest garen",
  ],
  [
    /until lightly blistered with sweet smoky edges/gi,
    "bis die Ränder leicht geröstet und rauchig sind",
  ],
  [/into a fragrant, golden soffritto base/gi, "zu einer duftenden, goldenen Soffritto-Basis"],
  [/until tender-crisp/gi, "bis es bissfest ist"],

  [/stir in (.+?) for the remaining (\d+) minutes?/gi, "$1 für die letzten $2 Min. einrühren"],
  [
    /shake the basket to distribute (.+?) during the final (\d+\s+(?:seconds?|minutes?)) until fragrant without scorching/gi,
    "Korb schütteln, um $1 in den letzten $2 zu verteilen, bis es duftet, ohne anzubrennen",
  ],
  [
    /scatter (.+?) over the pan for the final (\d+\s+(?:seconds?|minutes?)) until fragrant without burning/gi,
    "$1 für die letzten $2 über das Blech streuen, bis es duftet, ohne zu verbrennen",
  ],
  [
    /toss in (.+?) during the final (\d+\s+(?:seconds?|minutes?)),\s*blooming in the hot fat until fragrant so it never scorches/gi,
    "$1 in den letzten $2 zugeben und im heißen Fett duftend aufblühen lassen, ohne dass es verbrennt",
  ],
  [
    /toss in (.+?) during the final (\d+\s+(?:seconds?|minutes?)),\s*infusing the oil until fragrant so it never scorches/gi,
    "$1 in den letzten $2 einrühren, damit das Öl aromatisiert, ohne zu verbrennen",
  ],
  [
    /toss in (.+?) during the final (\d+\s+(?:seconds?|minutes?)),\s*saut[ée]ing until fragrant so it never scorches/gi,
    "$1 in den letzten $2 kurz mitgaren, bis es duftet, ohne anzubrennen",
  ],
  [
    /blooming in the hot fat until fragrant so it never scorches/gi,
    "im heißen Fett duftend anschwitzen ohne Anbrennen",
  ],
  [/infusing the oil until fragrant so it never scorches/gi, "das Öl ohne Anbrennen aromatisieren"],
  [/saut[ée]ing until fragrant so it never scorches/gi, "duftend anbraten ohne Anbrennen"],

  [
    /Use pre-cooked or microwave-steamed (.+?) and toss everything (.+?) for 3 minutes until warmed through/gi,
    "Vorgegarte $1 verwenden und alles $2 3 Minuten schwenken, bis es durchgewärmt ist",
  ],
  [
    /Toss everything (.+?) with (.+?) for (\d+\s+(?:seconds?|minutes?)) until glossy and heated through/gi,
    "Alles $1 mit $2 $3 schwenken, bis es glänzt und durchgewärmt ist",
  ],
  [
    /Pour in (.+?) and 350ml of hot water ([^,]+), scraping up the savory fond, and steep at a gentle bare simmer (.+?) for (\d+\s+(?:seconds?|minutes?)) until (?:tender and )?a fragrant, clear bouillon forms/gi,
    "$1 und 350 ml heißes Wasser $2 gießen, Bratensatz lösen und $3 $4 sanft ziehen lassen, bis eine duftende Brühe entsteht",
  ],
  [
    /Pour in 400ml of aromatic broth or hot water ([^,]+), scraping up the savory fond, and steep at a gentle bare simmer (.+?) for (\d+\s+(?:seconds?|minutes?)) until (?:tender and )?a fragrant, clear bouillon forms/gi,
    "400 ml aromatische Brühe oder heißes Wasser $1 gießen, Bratensatz lösen und $2 $3 sanft zu einer klaren Bouillon ziehen lassen",
  ],
  [
    /Stir (.+?) (in .+?) with an equal volume of hot water or broth, cover off the heat for 5 minutes until absorbed, then fluff with a fork/gi,
    "$1 ($2) mit gleicher Menge heißem Wasser oder Brühe mischen, abseits der Hitze 5 Minuten abdecken und mit einer Gabel auflockern",
  ],
  [
    /Add (.+?) (to .+?) with enough water or broth to cover \(about 2 cups liquid per cup of grain\)\. Bring to a gentle simmer, cover, and cook over low heat for (\d+\s+(?:seconds?|minutes?)) until the liquid is absorbed and the grains are fluffy and tender; fluff with a fork/gi,
    "$1 $2 mit Wasser oder Brühe (ca. 2:1) bedecken. Sanft aufkochen, abdecken und bei schwacher Hitze $3 quellen lassen; auflockern",
  ],
  [
    /Add (.+?) (to .+?) with enough water or broth to cover\. Cover and simmer (.+?) for (\d+\s+(?:seconds?|minutes?)) until al dente and the released starch binds the liquid into a glossy sauce/gi,
    "$1 $2 knapp mit Wasser oder Brühe bedecken, abdecken und $3 $4 al dente köcheln, bis die Stärke die Flüssigkeit zu einer glänzenden Sauce bindet",
  ],
  [
    /Simmer (.+?) with (.+?) ((?:in|on) .+?) over medium-low heat for (\d+\s+(?:seconds?|minutes?)),\s*stirring occasionally until creamy and tender/gi,
    (_, grain, liq, loc, dur) => {
      const locLiq = /water or milk/i.test(liq) ? "Wasser oder Milch" : liq;
      return `${grain} mit ${locLiq} ${loc} bei mittlerer bis schwacher Hitze ${dur} unter gelegentlichem Rühren köcheln lassen, bis alles cremig und zart ist`;
    },
  ],
  [
    /Add (.+?) (to .+?) with a splash of water\.\s*Cover and simmer (.+?) for (3 to 4 minutes|\d+\s+(?:seconds?|minutes?)) until pillowy and tender and the sauce coats evenly/gi,
    (_, pasta, dest, heat, dur) =>
      `${pasta} ${dest} mit einem Schuss Wasser geben. Abdecken und ${heat} ${/3 to 4 minutes/i.test(dur) ? "3–4 Min." : dur} köcheln lassen, bis sie locker und zart sind und die Sauce gleichmäßig haftet`,
  ],
  [
    /Add (.+?) (to .+?) with a splash of hot water to loosen the strands\.\s*Simmer and toss (.+?) for (3 to 4 minutes|\d+\s+(?:seconds?|minutes?)) until tender and coated in a glossy glaze/gi,
    (_, pasta, dest, heat, dur) =>
      `${pasta} ${dest} mit einem Schuss heißem Wasser geben, um die Nudeln zu lösen. ${heat} ${/3 to 4 minutes/i.test(dur) ? "3–4 Min." : dur} köcheln und schwenken, bis sie zart und glänzend überzogen sind`,
  ],
  [
    /Melt (.+?) ((?:in|on) .+?) over medium-low heat and toast (.+?) for 1 to 2 minutes per side until crisp and golden/gi,
    "$1 $2 bei mittlerer bis schwacher Hitze schmelzen und $3 1–2 Min. pro Seite goldbraun und knusprig rösten",
  ],
  [
    /Fold in (.+?) ((?:in|on) .+?) and toss (.+?) for 2 minutes until steaming hot;\s*push to one side of the (skillet|pot), pour in beaten (.+?),\s*and scramble gently for (\d+\s+(?:seconds?|minutes?)) into soft ribbons,\s*then drizzle in (.+?) and toss everything together/gi,
    "$1 $2 $3 2 Minuten heiß schwenken; an den Rand schieben, verquirlte $5 eingießen und $6 sanft zu weichen Stockungen rühren, dann mit $7 beträufeln und vermengen",
  ],
  [
    /Fold in (.+?) ((?:in|on) .+?) and toss (.+?) for 2 minutes until steaming hot;\s*push to one side of the (skillet|pot), pour in beaten (.+?),\s*and scramble gently for (\d+\s+(?:seconds?|minutes?)) into soft ribbons and toss everything together/gi,
    "$1 $2 $3 2 Minuten heiß schwenken; an den Rand schieben, verquirlte $5 eingießen und $6 sanft zu weichen Stockungen rühren und vermengen",
  ],
  [
    /Fold in (.+?) ((?:in|on) .+?) and toss (.+?) for (\d+\s+(?:seconds?|minutes?)) until steaming hot and lightly toasted/gi,
    "$1 $2 unterheben und $3 $4 schwenken, bis alles dampfend heiß und leicht geröstet ist",
  ],
  [
    /Warm (.+?) ((?:in|on) .+?) for 1 to 2 minutes until lightly toasted and pliable to serve alongside/gi,
    "$1 $2 1–2 Minuten erwärmen, bis es geschmeidig und leicht getoastet ist",
  ],
  [
    /Push ingredients to one side of the (?:skillet|pot), pour in beaten (.+?), and scramble gently for (\d+\s+(?:seconds?|minutes?)) into soft ribbons, then drizzle in (.+?) and toss everything together/gi,
    "Zutaten an den Rand schieben, verquirlte $1 eingießen und $2 sanft zu weichen Stockungen rühren, dann mit $3 beträufeln und vermengen",
  ],
  [
    /Push ingredients to one side of the (?:skillet|pot), pour in beaten (.+?), and scramble gently for (\d+\s+(?:seconds?|minutes?)) into soft ribbons and toss with the (?:pan|pot) juices/gi,
    "Zutaten an den Rand schieben, verquirlte $1 $2 sanft zu weichen Flocken rühren und mit dem Bratensatz mischen",
  ],
  [
    /Whisk (.+?) with 3 tablespoons of warm water and pour into the (pan|pot|skillet),\s*simmering (.+?) for (\d+\s+(?:seconds?|minutes?)) until a smooth, glossy glaze forms/gi,
    (_, items, v, h, d) =>
      `${items} mit 3 EL warmem Wasser glatt rühren, in ${/pot/i.test(v) ? "den Topf" : "die Pfanne"} gießen und ${h} ${d} zu einer geschmeidigen, glänzenden Glasur köcheln`,
  ],
  [
    /Pour in (.+?) mixed with 3 tablespoons of water to build a light pan sauce,\s*and simmer (.+?) for (\d+\s+(?:seconds?|minutes?))/gi,
    "$1 mit 3 EL Wasser für eine leichte Pfannensauce dazugeben und $2 $3 köcheln lassen",
  ],
  [
    /Pour in (.+?) to build a light pan sauce,\s*and simmer (.+?) for (\d+\s+(?:seconds?|minutes?))/gi,
    "$1 für eine leichte Pfannensauce angießen und $2 $3 köcheln lassen",
  ],
  [
    /Pour in (.+?) mixed with 3 tablespoons of water to deglaze the (pan|pot|skillet), scraping up the golden fond with a wooden spoon, and simmer (.+?) for (\d+\s+(?:seconds?|minutes?))/gi,
    (_, items, v, h, d) =>
      `Mit ${items} und 3 EL Wasser ablöschen, den goldenen Bratensatz in ${/pot/i.test(v) ? "dem Topf" : "der Pfanne"} mit einem Holzlöffel lösen und ${h} ${d} köcheln lassen`,
  ],
  [
    /Pour in (.+?) (?:to deglaze \(déglacer\) the caramelized fond|to deglaze the (pan|pot|skillet), scraping up the golden fond with a wooden spoon), and simmer (.+?) for (\d+\s+(?:seconds?|minutes?))/gi,
    (_, items, v, h, d) =>
      `Mit ${items} ablöschen, den Bratensatz ${v && /pot/i.test(v) ? "im Topf " : ""}lösen und ${h} ${d} köcheln lassen`,
  ],
  [/to build a light pan sauce/gi, "für eine leichte Pfannensauce"],
  [
    /Toss in the drained (.+?) to coat evenly in the sauce\.?/gi,
    "Die abgetropften $1 untermischen und gleichmäßig mit der Sauce überziehen.",
  ],
  [
    /, tossing vigorously with a splash of reserved starchy cooking water so gelatinized starch binds the fat and liquid into a glossy emulsion/gi,
    ", kräftig mit etwas stärkehaltigem Kochwasser durchschwenken, bis eine glänzende Emulsion bindet",
  ],
  [
    /, whisking the mustard mucilage to emulsify the pan juices and fat into a cohesive velouté-style glaze/gi,
    ", mit dem Senf zu einer sämigen, emulgierten Glasur verrühren",
  ],
  [/a splash of water/gi, "ein Schuss Wasser"],
  [/(?:pan|pot) juices/gi, "Bratensaft"],
  [/until a glossy, balanced glaze forms/gi, "bis eine glänzende, ausgewogene Glasur entsteht"],
  [/until slightly thickened/gi, "bis die Sauce leicht eindickt"],
  [
    /, wilting in (.+?) during the final minutes/gi,
    ", dabei $1 in den letzten Minuten zusammenfallen lassen",
  ],
  [
    /, then stir in (.+?) at the end to brighten and balance/gi,
    ", zum Schluss $1 für Frische unterrühren",
  ],
  [
    /Return the rested (.+?) and any juices to steep gently in the aromatic broth/gi,
    "Ruhende $1 samt Saft zurück in die aromatische Brühe geben",
  ],
  [
    /Return the rested (.+?) and any juices to the (skillet|pot) to warm through/gi,
    (_, items, v) =>
      `Ruhende ${items} samt Saft zurück in ${/pot/i.test(v) ? "den Topf" : "die Pfanne"} geben und durchwärmen`,
  ],
  [
    /Return the rested (.+?) to the basket to toss and warm through/gi,
    "$1 kurz zum Erwärmen zurück in den Korb geben",
  ],
  [
    /Return the rested (.+?) to the sheet pan to coat in the glaze/gi,
    "$1 zurück auf das Blech geben und mit der Glasur überziehen",
  ],
  [
    /Return the rested (.+?) along with any accumulated juices to the (pan|pot|skillet) to coat in the glaze/gi,
    (_, items, v) =>
      `Ruhende ${items} samt Fleischsaft zurück in ${/pot/i.test(v) ? "den Topf" : "die Pfanne"} geben und glasieren`,
  ],
  [
    /Fold the crisp (.+?) back into the (skillet|pot) to coat in the sauce\.?/gi,
    (_, items, v) =>
      `Knusprige ${items} zurück in ${/pot/i.test(v) ? "den Topf" : "die Pfanne"} geben und mit der Sauce überziehen.`,
  ],
  [
    /fold the crisp (.+?) back into the (skillet|pot) to warm through/gi,
    (_, items, v) =>
      `knusprige ${items} zurück in ${/pot/i.test(v) ? "den Topf" : "die Pfanne"} geben und durchwärmen`,
  ],

  [
    /return the rested (.+?) to the basket for 1 minute to warm through/gi,
    "ruhende $1 für 1 Minute zum Erwärmen zurück in den Korb geben",
  ],
  [
    /return the rested (.+?) to the sheet pan for 1 minute to warm through/gi,
    "ruhende $1 für 1 Minute auf dem Blech durchwärmen",
  ],
  [
    /return the rested (.+?) and any juices to the (skillet|pot) to warm through/gi,
    (_, items, v) =>
      `ruhende ${items} samt Saft zurück in ${/pot/i.test(v) ? "den Topf" : "die Pfanne"} geben und durchwärmen`,
  ],
  [
    /fold in (.+?) off the heat so the casein proteins melt smoothly without separating/gi,
    "$1 abseits der Hitze unterheben, damit der Käse geschmeidig schmilzt ohne auszuflocken",
  ],
  [
    /fold in (.+?) off the heat so residual warmth wakes up their aroma/gi,
    "$1 abseits der Hitze unterheben, sodass die Restwärme das Aroma entfaltet",
  ],
  [/toss with the drained (.+?)(?=,|$)/gi, "mit den abgetropften $1 schwenken"],
  [
    /dollop in (.+?) off the heat for a cool,\s*creamy contrast/gi,
    "abseits der Hitze Kleckse von $1 für einen frischen, cremigen Kontrast daraufgeben",
  ],
  [
    /scatter (.+?) over the top so residual warmth melts and releases their aroma/gi,
    "$1 darüberstreuen, damit die Restwärme das Aroma freisetzt",
  ],
  [/top with fresh (.+?)(?=,|$)/gi, "mit frischem $1 toppen"],
  [/serve alongside warmed (.+?)(?=,|$)/gi, "zusammen mit warmem $1 servieren"],
  [
    /taste before adding salt due to concentrated savoriness from \*\*([^*]+)\*\*, adjusting with \*\*([^*]+)\*\*/gi,
    "wegen der Würze von **$1** zuerst abschmecken, mit **$2** verfeinern",
  ],
  [
    /taste before adding salt due to concentrated savoriness from \*\*([^*]+)\*\*/gi,
    "wegen der Würze von **$1** erst probieren, bevor nachgesalzen wird",
  ],
  [/season to taste with (.+?)(?=,|$)/gi, "mit $1 abschmecken"],
  [/Taste for seasoning balance/gi, "Abschmecken"],
  [
    /and ladle the steaming broth into warmed bowls\.?/gi,
    "und die dampfende Brühe in vorgewärmte Schalen schöpfen.",
  ],
  [
    /and roll seam-side down onto a warmed plate\.?/gi,
    "und mit der Naht nach unten auf einen warmen Teller gleiten lassen.",
  ],

  [/\bdiced \*\*/gi, "gewürfelte **"],
  [/\bcubed \*\*/gi, "gewürfelte **"],
  [/\bsliced \*\*/gi, "geschnittene **"],
  [/\bbite-sized \*\*/gi, "mundgerechte **"],
  [/\bminced \*\*/gi, "fein gehackte **"],
  [/\btorn \*\*/gi, "gezupfte **"],
  [/in a separate pot of salted water/gi, "in einem separaten Topf mit Salzwasser"],
  [/in the air fryer basket/gi, "im Korb der Heißluftfritteuse"],
  [/on a lined sheet pan/gi, "auf einem ausgelegten Backblech"],
  [/into a greased air-fryer safe dish/gi, "in eine gefettete Form"],
  [/\bover high heat\b/gi, "bei starker Hitze"],
  [/\bover medium-high heat\b/gi, "bei mittlerer bis hoher Hitze"],
  [/\bover medium heat\b/gi, "bei mittlerer Hitze"],
  [/\bover medium-low heat\b/gi, "bei mittlerer bis schwacher Hitze"],
  [/\bover low heat\b/gi, "bei schwacher Hitze"],
  [/\boff the heat\b/gi, "abseits der Hitze"],
  [/\boff heat\b/gi, "ohne Hitze"],
  [/\bat (\d+°C \(\d+°F\))/gi, "bei $1"],
  [/\bduring the final (\d+) seconds\b/gi, "in den letzten $1 Sek."],
  [/\bfor the final (\d+) seconds\b/gi, "für die letzten $1 Sek."],
  [/\bfor (\d+) seconds\b/gi, "$1 Sek."],
  [/\bfor 1 minute\b/gi, "1 Min."],
  [/\bfor (\d+) minutes\b/gi, "$1 Min."],
  [/\b(\d+) seconds\b/gi, "$1 Sek."],
  [/\b(\d+) minutes?\b/gi, "$1 Min."],
  [/\*\*,\s+and\s+\*\*/g, "** und **"],
  [/\*\*,\s+and\s+/gi, "** und "],
  [/\*\*\s+and\s+\*\*/g, "** und **"],
  [/\*\*\s+and\s+/gi, "** und "],
  [/,\s+then\s+/gi, ", dann "],
];

export function translateStepInstruction(instruction: string, lang: AppLanguage): string {
  if (!instruction) return "";

  // 1. First convert non-English common phrases/verbs back to canonical English base
  let text = instruction
    .replace(/Добавьте \*\*/g, "Add **")
    .replace(/Geben Sie \*\*/g, "Add **")
    .replace(/Разогрейте \*\*/g, "Heat **")
    .replace(/Erhitzen Sie \*\*/g, "Heat **")
    .replace(/Обжарьте \*\*/g, "Sear **")
    .replace(/Braten Sie \*\*/g, "Sear **")
    .replace(/Соедините \*\*/g, "Combine **")
    .replace(/Vermengen Sie \*\*/g, "Combine **")
    .replace(/в большую кастрюлю/gi, "to a large pot")
    .replace(/in einen großen Topf/gi, "to a large pot")
    .replace(/в сковороду/gi, "to the skillet")
    .replace(/in die Pfanne/gi, "to the skillet")
    .replace(/in eine Pfanne/gi, "to a skillet")
    .replace(/в сковороде/gi, "in the skillet")
    .replace(/in der Pfanne/gi, "in the skillet")
    .replace(/в кастрюлю/gi, "to the pot")
    .replace(/in den Topf/gi, "to the pot")
    .replace(/в кастрюле/gi, "in the pot")
    .replace(/in dem Topf/gi, "in the pot");

  // 2. Localize bold ingredient expressions: **250g Spinach**, **1 tsp Salt**, etc.
  text = text.replace(/\*\*([^*]+)\*\*/g, (_, p1) => {
    return `**${translateIngredientPhrase(p1, lang)}**`;
  });

  if (lang === "en") {
    return text;
  }

  if (lang === "ru") {
    text = applyInstructionRules(text, AST_STEP_RULES_RU);
  } else if (lang === "de") {
    text = applyInstructionRules(text, AST_STEP_RULES_DE);
  }

  // 3. Fallback legacy connective phrases & verbs
  if (lang === "ru") {
    text = text
      .replace(
        /Pat \*\*([^*]+)\*\* (?:completely )?dry with a (?:clean )?paper towel(?:\s*\(surface moisture causes unwanted steaming and prevents browning\))?\.?/gi,
        "Тщательно обсушите **$1** бумажным полотенцем (влага мешает образованию аппетитной корочки).",
      )
      .replace(
        /Pat \*\*([^*]+)\*\* dry with a paper towel(?: and season with \*\*([^*]+)\*\*)?\.?/gi,
        "Обсушите **$1** бумажным полотенцем.",
      )
      .replace(
        /Slice \*\*([^*]+)\*\* into 1\.5 cm cutlets(?: and season with \*\*([^*]+)\*\*)?\.?/gi,
        "Нарежьте **$1** на кусочки толщиной 1.5 см.",
      )
      .replace(
        /Cover and simmer vigorously until (?:the )?water is mostly absorbed(?: and (?:the )?[^.]+ is tender)?\.?/gi,
        "Накройте крышкой и варите на среднем огне, пока вода почти не впитается и гарнир не станет мягким.",
      )
      .replace(
        /MISE EN PLACE\s*:?\s*finely dice aromatics and prepare/gi,
        "ПОДГОТОВКА (MISE EN PLACE): мелко нарежьте ароматические ингредиенты и подготовьте",
      )
      .replace(
        /finely dice aromatics and prepare/gi,
        "мелко нарежьте ароматические ингредиенты и подготовьте",
      )
      .replace(/Portion and prep/gi, "Разделите на порции и подготовьте")
      .replace(
        /Heat pan over medium-high heat with/gi,
        "Разогрейте сковороду на средне-сильном огне с",
      )
      .replace(
        /until deeply browned and cooked through\.?/gi,
        "до глубокого подрумянивания и полной готовности.",
      )
      .replace(/to the pan, tossing/gi, "в сковороду, перемешивая")
      .replace(
        /and well combined with pan fond\.?/gi,
        "и соединяя с ароматным соком со дна сковороды.",
      )
      .replace(
        /Season to taste with salt, plate hot, and serve immediately\.?/gi,
        "Приправьте солью по вкусу, выложите на тарелку и сразу подавайте.",
      )
      .replace(/\baromatics\b/gi, "ароматические ингредиенты")
      .replace(/\bcooking oil\b/gi, "растительное масло")
      .replace(/\bvegetable\b/gi, "овощи")
      .replace(/\bpaper towel\b/gi, "бумажное полотенце")
      .replace(/Heat \*\*/g, "Разогрейте **")
      .replace(/Add \*\*/g, "Добавьте **")
      .replace(/Combine \*\*/g, "Соедините **")
      .replace(/Sear \*\*/g, "Обжарьте **")
      .replace(/Sweat \*\*/g, "Пассеруйте **")
      .replace(/Cook \*\*/g, "Готовьте **")
      .replace(/Drizzle with \*\*/g, "Сбрызните **")
      .replace(/Season with \*\*/g, "Приправьте **")
      .replace(/Start cooking \*\*/g, "Начните варить **")
      .replace(/in a large pot/gi, "в большой кастрюле")
      .replace(/to a large pot/gi, "в большую кастрюлю")
      .replace(/in a skillet/gi, "в сковороде")
      .replace(/to a skillet/gi, "в сковороду")
      .replace(/\bto the skillet\b/gi, "в сковороду")
      .replace(/\bin the skillet\b/gi, "в сковороде")
      .replace(/\bto the pot\b/gi, "в кастрюлю")
      .replace(/\bin the pot\b/gi, "в кастрюле")
      .replace(/in a separate pot of water/gi, "в отдельной кастрюле с водой")
      .replace(/with a splash of water/gi, "с добавлением небольшого количества воды")
      .replace(
        /and enough water to just cover everything\.?/gi,
        "и достаточно воды, чтобы едва всё покрыть.",
      )
      .replace(
        /and cook until browned on the outside\.?/gi,
        "и готовьте до румяной корочки снаружи.",
      )
      .replace(/until browned on the outside\b/gi, "до румяной корочки снаружи")
      .replace(/until tender\b/gi, "до мягкости")
      .replace(/until golden\b/gi, "до золотистого цвета")
      .replace(/Remove to a plate\.?/gi, "Переложите на тарелку.")
      .replace(/saut[ée]ing until fragrant/gi, "обжаривая до появления аромата")
      .replace(
        /then add a splash of water to deglaze\.?/gi,
        "затем влейте немного воды, чтобы деглазировать сковороду.",
      )
      .replace(
        /Return the (?:\{\{PROTEIN\}\}|protein|meat|chicken) to the skillet/gi,
        "Верните мясо в сковороду",
      )
      .replace(
        /cover, and gently braise until cooked through\.?/gi,
        "накройте крышкой и тушите на слабом огне до полной готовности.",
      )
      .replace(
        /Serve the braise over the cooked/gi,
        "Подавайте тушёное блюдо поверх готового гарнира",
      )
      .replace(
        /Cover and simmer vigorously until water is mostly absorbed/gi,
        "Накройте крышкой и варите, пока вода почти не впитается",
      )
      .replace(/and the [a-z]+ is tender\.?/gi, "до мягкости гарнира.")
      .replace(
        /Toss everything together until hot and glistening\.?/gi,
        "Перемешайте всё до горячего и аппетитного состояния.",
      )
      .replace(/Stir in salt\.?/gi, "Посолите по вкусу.")
      .replace(/Stir in \*\*/g, "Добавьте **")
      .replace(/and serve hot\.?/gi, "и подавайте горячим.")
      .replace(/Serve hot\.?/gi, "Подавайте горячим.");
  } else if (lang === "de") {
    text = text
      .replace(
        /Pat \*\*([^*]+)\*\* (?:completely )?dry with a (?:clean )?paper towel(?:\s*\(surface moisture causes unwanted steaming and prevents browning\))?\.?/gi,
        "Tupfen Sie **$1** mit Küchenpapier gründlich trocken (Oberflächenfeuchte verhindert eine goldbraune Kruste).",
      )
      .replace(
        /Pat \*\*([^*]+)\*\* dry with a paper towel(?: and season with \*\*([^*]+)\*\*)?\.?/gi,
        "Tupfen Sie **$1** mit Küchenpapier trocken.",
      )
      .replace(
        /Slice \*\*([^*]+)\*\* into 1\.5 cm cutlets(?: and season with \*\*([^*]+)\*\*)?\.?/gi,
        "Schneiden Sie **$1** in 1,5 cm dicke Scheiben.",
      )
      .replace(
        /Cover and simmer vigorously until (?:the )?water is mostly absorbed(?: and (?:the )?[^.]+ is tender)?\.?/gi,
        "Abdecken und kräftig köcheln lassen, bis das Wasser weitgehend aufgenommen und die Beilage gar ist.",
      )
      .replace(
        /MISE EN PLACE\s*:?\s*finely dice aromatics and prepare/gi,
        "MISE EN PLACE: Aromaten fein würfeln und vorbereiten:",
      )
      .replace(/finely dice aromatics and prepare/gi, "Aromaten fein würfeln und vorbereiten:")
      .replace(/Portion and prep/gi, "Portionieren und vorbereiten:")
      .replace(
        /Heat pan over medium-high heat with/gi,
        "Pfanne bei mittlerer bis hoher Hitze erhitzen mit",
      )
      .replace(
        /until deeply browned and cooked through\.?/gi,
        "bis es rundherum tief gebräunt und durchgegart ist.",
      )
      .replace(/to the pan, tossing/gi, "in die Pfanne geben, schwenkend")
      .replace(
        /and well combined with pan fond\.?/gi,
        "und gründlich mit dem Bratensatz verbinden.",
      )
      .replace(
        /Season to taste with salt, plate hot, and serve immediately\.?/gi,
        "Mit Salz abschmecken, heiß anrichten und sofort servieren.",
      )
      .replace(/\baromatics\b/gi, "Aromaten")
      .replace(/\bcooking oil\b/gi, "Pflanzenöl")
      .replace(/\bvegetable\b/gi, "Gemüse")
      .replace(/\bpaper towel\b/gi, "Küchenpapier")
      .replace(/Heat \*\*/g, "Erhitzen Sie **")
      .replace(/Add \*\*/g, "Geben Sie **")
      .replace(/Combine \*\*/g, "Vermengen Sie **")
      .replace(/Sear \*\*/g, "Braten Sie **")
      .replace(/Sweat \*\*/g, "Dünsten Sie **")
      .replace(/Cook \*\*/g, "Garen Sie **")
      .replace(/Drizzle with \*\*/g, "Beträufeln Sie mit **")
      .replace(/Season with \*\*/g, "Würzen Sie mit **")
      .replace(/Start cooking \*\*/g, "Kochen Sie **")
      .replace(/in a large pot/gi, "in einem großen Topf")
      .replace(/to a large pot/gi, "in einen großen Topf")
      .replace(/in a skillet/gi, "in einer Pfanne")
      .replace(/to a skillet/gi, "in eine Pfanne")
      .replace(/\bto the skillet\b/gi, "in die Pfanne")
      .replace(/\bin the skillet\b/gi, "in der Pfanne")
      .replace(/\bto the pot\b/gi, "in den Topf")
      .replace(/\bin the pot\b/gi, "in dem Topf")
      .replace(/in a separate pot of water/gi, "in einem separaten Topf mit Wasser")
      .replace(/with a splash of water/gi, "mit einem Schluck Wasser")
      .replace(
        /and enough water to just cover everything\.?/gi,
        "und genug Wasser, um alles knapp zu bedecken.",
      )
      .replace(
        /and cook until browned on the outside\.?/gi,
        "und braten Sie es an, bis es außen gebräunt ist.",
      )
      .replace(/until browned on the outside\b/gi, "bis es außen gebräunt ist")
      .replace(/until tender\b/gi, "bis es gar und zart ist")
      .replace(/until golden\b/gi, "bis es goldbraun ist")
      .replace(/Remove to a plate\.?/gi, "Auf einen Teller geben.")
      .replace(/saut[ée]ing until fragrant/gi, "anbraten, bis es duftet")
      .replace(
        /then add a splash of water to deglaze\.?/gi,
        "dann mit einem Schluck Wasser ablöschen.",
      )
      .replace(
        /Return the (?:\{\{PROTEIN\}\}|protein|meat|chicken) to the skillet/gi,
        "Das Fleisch zurück in die Pfanne geben",
      )
      .replace(
        /cover, and gently braise until cooked through\.?/gi,
        "abdecken und sanft schmoren, bis es gar ist.",
      )
      .replace(
        /Serve the braise over the cooked/gi,
        "Das Geschmorte über der gegarten Beilage anrichten",
      )
      .replace(
        /Cover and simmer vigorously until water is mostly absorbed/gi,
        "Abdecken und kräftig köcheln lassen, bis das Wasser weitgehend aufgenommen ist",
      )
      .replace(/and the [a-z]+ is tender\.?/gi, "und alles gar ist.")
      .replace(
        /Toss everything together until hot and glistening\.?/gi,
        "Alles gründlich vermengen, bis es heiß und glänzend ist.",
      )
      .replace(/Stir in salt\.?/gi, "Salz einrühren.")
      .replace(/Stir in \*\*/g, "Geben Sie **")
      .replace(/and serve hot\.?/gi, "und heiß servieren.")
      .replace(/Serve hot\.?/gi, "Heiß servieren.");
  }

  return text.replace(
    /^(\*{0,2})([a-zа-яёäöüß])/u,
    (_, prefix: string, ch: string) => `${prefix}${ch.toUpperCase()}`,
  );
}

export function translateSensoryCue(cueText: string, lang: AppLanguage): string {
  if (!cueText || lang === "en") return cueText;
  const lower = cueText.toLowerCase().trim();
  const exact = SENSORY_CUE_TRANSLATIONS[lower];
  if (exact) {
    return exact[lang];
  }

  if (lang === "ru") {
    if (/edges should be opaque and lightly browned/i.test(lower)) {
      return "Края должны побелеть и слегка подрумяниться.";
    }
    if (/bubbling to subside into a gentle sizzle/i.test(lower)) {
      return "Прислушайтесь: бурление должно смениться тихим шипением по мере выкипания воды.";
    }
    if (/dry matte surface/i.test(lower)) {
      return "Сухая матовая поверхность перед обжаркой.";
    }
    if (/surface moisture blotted dry/i.test(lower)) {
      return "Влага удалена: температура сразу пойдёт на карамелизацию корочки.";
    }
    if (/fragrant aroma releasing without/i.test(lower)) {
      return "Появление яркого аромата без пригорания.";
    }
    if (/deep golden crust developed/i.test(lower)) {
      return "Насыщенная золотистая корочка в местах контакта со сковородой.";
    }
    if (/tender when pierced/i.test(lower)) {
      return "Легко прокалывается ножом или вилкой.";
    }
    if (/glossy emulsified sauce/i.test(lower)) {
      return "Глянцевый эмульгированный соус обволакивает обратную сторону ложки.";
    }
    if (/lively sizzle/i.test(lower)) {
      return "Бодрое шипение при контакте с горячим маслом.";
    }
    if (/opaque and flaky/i.test(lower)) {
      return "Мякоть матовая и легко расслаивается вилкой.";
    }
    if (/golden-brown crust forms/i.test(lower)) {
      return "Образуется аппетитная золотисто-румяная корочка.";
    }
    if (/vibrant aromatics and sizzling aromas/i.test(lower)) {
      return "Яркий аромат специй и приятное шипение на сковороде.";
    }
  } else if (lang === "de") {
    if (/edges should be opaque and lightly browned/i.test(lower)) {
      return "Die Ränder sollten matt und leicht gebräunt sein.";
    }
    if (/bubbling to subside into a gentle sizzle/i.test(lower)) {
      return "Achten Sie darauf, dass das Sprudeln in ein leises Zischen übergeht.";
    }
    if (/dry matte surface/i.test(lower)) {
      return "Trockene matte Oberfläche vor dem Anbraten.";
    }
    if (/surface moisture blotted dry/i.test(lower)) {
      return "Feuchtigkeit abgetupft für eine optimale Röstkruste.";
    }
    if (/fragrant aroma releasing without/i.test(lower)) {
      return "Aroma entfaltet sich, ohne anzubrennen.";
    }
    if (/deep golden crust developed/i.test(lower)) {
      return "Kräftige goldbraune Kruste an den Kontaktflächen entstanden.";
    }
    if (/tender when pierced/i.test(lower)) {
      return "Zart beim Einstechen mit Gabel oder Messer.";
    }
    if (/glossy emulsified sauce/i.test(lower)) {
      return "Glänzende Sauce überzieht den Löffelrücken.";
    }
    if (/golden-brown crust forms/i.test(lower)) {
      return "Eine goldbraune Kruste entsteht.";
    }
    if (/vibrant aromatics and sizzling aromas/i.test(lower)) {
      return "Lebendige Aromen und zischende Bratgeräusche.";
    }
  }
  return cueText;
}

export function translateVesselGuarantee(text: string, lang: AppLanguage): string {
  if (!text || lang === "en") return text;
  if (lang === "ru") {
    return text
      .replace(/1 Pan • 0 Boards \(Shears\)/gi, "1 сковорода • 0 досок (кухонные ножницы)")
      .replace(/1 Pan • 1 Board/gi, "1 сковорода • 1 доска")
      .replace(/1 Pan • 0 Boards/gi, "1 сковорода • 0 досок")
      .replace(/1 Pan Guarantee • Rapid Staging/gi, "Гарантия 1 сковороды • Быстрая сборка")
      .replace(/1 Pot Guarantee • Minimal Clean-Up/gi, "Гарантия 1 кастрюли • Минимум уборки")
      .replace(/One-Pot Boil/gi, "Варка в одной кастрюле")
      .replace(/One-Pan Skillet/gi, "Блюдо в одной сковороде")
      .replace(/Air Fryer Express/gi, "Экспресс в аэрогриле")
      .replace(
        /Fond extraction & layered reduction/gi,
        "Извлечение соков со дна и послойное упаривание",
      )
      .replace(
        /2x Base Tonight → 8m Morph Tomorrow/gi,
        "Двойная база сегодня → ужин за 8 мин завтра",
      )
      .replace(
        /Minimal prep and 1-vessel cooking with zero separate sauce pans\.?/gi,
        "Минимум подготовки и готовка в 1 посуде без лишних сотейников.",
      )
      .replace(
        /Classic weeknight balance using standard kitchen cookware\.?/gi,
        "Классический баланс для буднего вечера на стандартной посуде.",
      )
      .replace(
        /Deep flavor extraction, fond deglazing, and herb finishing\.?/gi,
        "Глубокое извлечение вкуса, деглазирование соков со дна и подача с зеленью.",
      )
      .replace(/(\d+)m hands-on/gi, "$1 мин у плиты")
      .replace(/hands-on/gi, "у плиты");
  } else if (lang === "de") {
    return text
      .replace(/1 Pan • 0 Boards \(Shears\)/gi, "1 Pfanne • 0 Bretter (Küchenschere)")
      .replace(/1 Pan • 1 Board/gi, "1 Pfanne • 1 Brett")
      .replace(/1 Pan • 0 Boards/gi, "1 Pfanne • 0 Bretter")
      .replace(/1 Pan Guarantee • Rapid Staging/gi, "1-Pfannen-Garantie • Schneller Aufbau")
      .replace(/1 Pot Guarantee • Minimal Clean-Up/gi, "1-Topf-Garantie • Minimale Reinigung")
      .replace(/One-Pot Boil/gi, "Eintopf-Kochen")
      .replace(/One-Pan Skillet/gi, "Ein-Pfannen-Gericht")
      .replace(/Air Fryer Express/gi, "Heißluftfritteuse Express")
      .replace(/Fond extraction & layered reduction/gi, "Fond-Extraktion & stufenweise Reduktion")
      .replace(
        /2x Base Tonight → 8m Morph Tomorrow/gi,
        "Doppelte Basis heute → 8-Min-Mahlzeit morgen",
      )
      .replace(
        /Minimal prep and 1-vessel cooking with zero separate sauce pans\.?/gi,
        "Minimale Vorbereitung und Kochen in 1 Gefäß ohne separate Saucentöpfe.",
      )
      .replace(
        /Classic weeknight balance using standard kitchen cookware\.?/gi,
        "Klassische Ausgewogenheit für den Feierabend mit Standard-Kochgeschirr.",
      )
      .replace(
        /Deep flavor extraction, fond deglazing, and herb finishing\.?/gi,
        "Tiefe Geschmacksentfaltung, Bratensatz-Ablöschen und Kräuter-Finish.",
      )
      .replace(/(\d+)m hands-on/gi, "$1 Min. aktiv")
      .replace(/hands-on/gi, "aktiv");
  }
  return text;
}

export function translateKeyTechnique(tech: string, lang: AppLanguage): string {
  if (!tech || lang === "en") return tech;
  const lower = tech.toLowerCase().trim();
  const exact = KEY_TECHNIQUE_TRANSLATIONS[lower];
  if (exact) return exact[lang];
  return tech;
}

function replaceMultilingualTitleIngredients(text: string, lang: AppLanguage): string {
  const regex = getMultilingualTitleIngredientRegex();
  if (!text || !regex) return text;
  return text.replace(regex, (_, prefix: string, match: string) => {
    const translated = translateIngredientName(match, lang);
    return `${prefix}${translated.toLowerCase() === match.toLowerCase() ? match : translated}`;
  });
}

function translateWhileWaitingInstruction(instruction: string, lang: AppLanguage): string {
  if (!instruction) return instruction;
  if (lang === "en") {
    const withBoldTranslated = instruction.replace(
      /\*\*([^*]+)\*\*/g,
      (_, n) => `**${translateIngredientPhrase(n, "en")}**`,
    );
    return replaceMultilingualTitleIngredients(withBoldTranslated, "en");
  }
  const restMatch = instruction.match(
    /^Allow seared\s+(.+?)\s+to rest 3 minutes for carryover juiciness$/i,
  );
  if (restMatch && restMatch[1]) {
    const withBoldTranslated = restMatch[1]
      .replace(/\*\*([^*]+)\*\*/g, (_, n) => translateIngredientPhrase(n, lang))
      .replace(/\s+and\s+/gi, lang === "ru" ? " и " : " und ");
    const direct = translateIngredientName(withBoldTranslated.trim(), lang);
    const items =
      direct !== withBoldTranslated.trim()
        ? direct
        : replaceMultilingualTitleIngredients(withBoldTranslated, lang);
    return lang === "ru"
      ? `Дайте обжаренным ${items} отдохнуть 3 минуты для сохранения сочности`
      : `Lassen Sie angebratene ${items} 3 Minuten ruhen, damit die Säfte sich setzen`;
  }
  const prepMatch = instruction.match(/^Prep\s+(.+)$/i);
  if (prepMatch && prepMatch[1]) {
    const localized = prepMatch[1]
      .replace(/\*\*([^*]+)\*\*/g, (_, n) => `**${translateIngredientPhrase(n, lang)}**`)
      .replace(/\s+and\s+/gi, lang === "ru" ? " и " : " und ");
    const translatedNames = replaceMultilingualTitleIngredients(localized, lang);
    return lang === "ru" ? `Подготовьте ${translatedNames}` : `Bereiten Sie ${translatedNames} vor`;
  }
  return instruction;
}

const TIER_TITLE_TRANSLATIONS: Record<string, { ru: string; de: string }> = {
  "1-vessel express": { ru: "Экспресс в 1 посуде", de: "1-Gefäß Express" },
  "balanced staged": { ru: "Поэтапный баланс", de: "Gestaffelte Balance" },
  "chef fond & finish": { ru: "Шеф-техника: соус и финиш", de: "Chef-Fond & Finish" },
};

export function translateDishTitle(title: string, lang: AppLanguage): string {
  if (!title) return title;
  if (lang === "en") {
    return replaceMultilingualTitleIngredients(title, "en").replace(/\s+/g, " ").trim();
  }
  const exactTierTitle = TIER_TITLE_TRANSLATIONS[title.trim().toLowerCase()];
  if (exactTierTitle) {
    return exactTierTitle[lang];
  }

  let translated = title;
  if (lang === "ru") {
    translated = translated
      .replace(/Creamy Stovetop\s+(.+?)\s+Porridge\b/gi, "Нежная каша на плите: $1")
      .replace(/Golden\s+(.+?)\s+Skillet Melt\b/gi, "Золотистый мелт на сковороде: $1")
      .replace(/Savory\s+(.+?)\s+Skillet\b/gi, "Пряное блюдо на сковороде: $1")
      .replace(/Pan-Seared\s+(.+?)\s+Skillet\b/gi, "Обжаренное на сковороде: $1")
      .replace(/Skillet\s+(.+?)\s+Frittata\b/gi, "Фриттата на сковороде: $1")
      .replace(/Pasta & Noodles/gi, "с пастой и лапшой")
      .replace(/One-Pan Braised/gi, "Томлёное в сковороде:")
      .replace(/Crisp Air-Fryer/gi, "Хрустящее в аэрогриле:")
      .replace(/Roasted Sheet-Pan/gi, "Запечённое на противне:")
      .replace(/Skillet Hash/gi, "хэш на сковороде")
      .replace(/Skillet Toss/gi, "на сковороде")
      .replace(/Skillet-Omelet|Skillet Omelet/gi, "Омлет на сковороде")
      .replace(/Broth Bowl/gi, "бульон-боул")
      .replace(/Stir-Fry/gi, "стир-фрай")
      .replace(/Pan-Seared/gi, "Обжаренный на сковороде:")
      .replace(/Golden Sear/gi, "Золотистая обжарка:")
      .replace(/Indian \/ South Asian/gi, "Индийский")
      .replace(/Mexican \/ Southwestern/gi, "Мексиканский")
      .replace(/Middle Eastern/gi, "Ближневосточный")
      .replace(/East Asian/gi, "Азиатский")
      .replace(/Mediterranean/gi, "Средиземноморский")
      .replace(/Latin \/ Warm/gi, "Латиноамериканский")
      .replace(/Nordic \/ Cozy/gi, "Скандинавский")
      .replace(/Italian/gi, "Итальянский")
      .replace(/French/gi, "Французский")
      .replace(/Asian/gi, "Азиатский")
      .replace(/American/gi, "Американский")
      .replace(/Pasture-Raised Eggs/gi, "фермерские яйца")
      .replace(/Cherry Tomatoes/gi, "томаты черри")
      .replace(/Rice Noodles/gi, "рисовая лапша")
      .replace(/Udon Noodles/gi, "лапша удон")
      .replace(/Firm Tofu/gi, "плотный тофу")
      .replace(/Chicken Thighs/gi, "куриные бёдра")
      .replace(/Beef Sirloin/gi, "говяжья вырезка")
      .replace(/Pork Chops/gi, "свиные отбивные")
      .replace(/Sweet Potato/gi, "батат")
      .replace(/Jasmine Rice/gi, "рис жасмин")
      .replace(/Cauliflower Rice/gi, "цветная капуста-рис")
      .replace(/Black Beans/gi, "чёрная фасоль")
      .replace(/Green Peas/gi, "зелёный горошек")
      .replace(/Bok Choy/gi, "бок-чой")
      .replace(/Spaghetti/gi, "спагетти")
      .replace(/Linguine/gi, "лингвини")
      .replace(/Asparagus/gi, "спаржа")
      .replace(/Pita/gi, "пита")
      .replace(/Lentils/gi, "чечевица")
      .replace(/\bPesto\b/gi, "песто")
      .replace(/Chef's/gi, "От шефа:")
      .replace(/Rustic/gi, "Деревенский")
      .replace(/Artisan/gi, "Авторский")
      .replace(/Homestyle/gi, "Домашний")
      .replace(/Golden/gi, "Золотистый")
      .replace(/Folded/gi, "Свёрнутый")
      .replace(/Aromatic/gi, "Ароматный")
      .replace(/Crispy/gi, "Хрустящий")
      .replace(/Classic/gi, "Классический")
      .replace(/Hearty/gi, "Сытное")
      .replace(/Comforting/gi, "Уютный")
      .replace(/Quick/gi, "Быстрый")
      .replace(/\(Elevated\)/gi, "(Шеф)")
      .replace(/Frittata/gi, "Фриттата")
      .replace(/Skillet/gi, "на сковороде")
      .replace(/Toss/gi, "на сковороде")
      .replace(/Braise/gi, "томлёное блюдо")
      .replace(/Broth/gi, "бульон");
  } else if (lang === "de") {
    translated = translated
      .replace(/Creamy Stovetop\s+(.+?)\s+Porridge\b/gi, "Cremiger Haferbrei vom Herd: $1")
      .replace(/Golden\s+(.+?)\s+Skillet Melt\b/gi, "Goldenes Pfannen-Melt: $1")
      .replace(/Savory\s+(.+?)\s+Skillet\b/gi, "Herzhaftes aus der Pfanne: $1")
      .replace(/Pan-Seared\s+(.+?)\s+Skillet\b/gi, "Aus der Pfanne: $1")
      .replace(/Skillet\s+(.+?)\s+Frittata\b/gi, "Pfannen-Frittata: $1")
      .replace(/Pasta & Noodles/gi, "mit Pasta & Nudeln")
      .replace(/One-Pan Braised/gi, "Geschmortes aus einer Pfanne:")
      .replace(/Crisp Air-Fryer/gi, "Knuspriges aus der Heißluftfritteuse:")
      .replace(/Roasted Sheet-Pan/gi, "Geröstetes vom Blech:")
      .replace(/Skillet Hash/gi, "Pfannen-Hash")
      .replace(/Skillet Toss/gi, "Pfannengericht")
      .replace(/Skillet-Omelet|Skillet Omelet/gi, "Pfannen-Omelett")
      .replace(/Broth Bowl/gi, "Brühe-Bowl")
      .replace(/Stir-Fry/gi, "Wokgericht")
      .replace(/Pan-Seared/gi, "In der Pfanne gebraten:")
      .replace(/Golden Sear/gi, "Goldbraun gebraten:")
      .replace(/Indian \/ South Asian/gi, "Indisch")
      .replace(/Mexican \/ Southwestern/gi, "Mexikanisch")
      .replace(/Middle Eastern/gi, "Orientalisch")
      .replace(/East Asian/gi, "Ostasiatisch")
      .replace(/Mediterranean/gi, "Mediterran")
      .replace(/Latin \/ Warm/gi, "Lateinamerikanisch")
      .replace(/Nordic \/ Cozy/gi, "Nordisch")
      .replace(/Italian/gi, "Italienisch")
      .replace(/French/gi, "Französisch")
      .replace(/Asian/gi, "Asiatisch")
      .replace(/American/gi, "Amerikanisch")
      .replace(/Pasture-Raised Eggs/gi, "Freiland-Eier")
      .replace(/Cherry Tomatoes/gi, "Kirschtomaten")
      .replace(/Rice Noodles/gi, "Reisnudeln")
      .replace(/Udon Noodles/gi, "Udon-Nudeln")
      .replace(/Firm Tofu/gi, "fester Tofu")
      .replace(/Chicken Thighs/gi, "Hähnchenschenkel")
      .replace(/Beef Sirloin/gi, "Rinderhüftsteak")
      .replace(/Pork Chops/gi, "Schweinekoteletts")
      .replace(/Sweet Potato/gi, "Süßkartoffel")
      .replace(/Jasmine Rice/gi, "Jasminreis")
      .replace(/Cauliflower Rice/gi, "Blumenkohlreis")
      .replace(/Black Beans/gi, "schwarze Bohnen")
      .replace(/Green Peas/gi, "grüne Erbsen")
      .replace(/Bok Choy/gi, "Pak Choi")
      .replace(/Spaghetti/gi, "Spaghetti")
      .replace(/Linguine/gi, "Linguine")
      .replace(/Asparagus/gi, "Spargel")
      .replace(/Pita/gi, "Fladenbrot")
      .replace(/Lentils/gi, "Linsen")
      .replace(/Chef's/gi, "Chef-Art:")
      .replace(/Rustic/gi, "Rustikales")
      .replace(/Artisan/gi, "Feines")
      .replace(/Homestyle/gi, "Hausgemachtes")
      .replace(/Golden/gi, "Goldbraunes")
      .replace(/Folded/gi, "Gefaltetes")
      .replace(/Aromatic/gi, "Aromatisches")
      .replace(/Crispy/gi, "Knuspriges")
      .replace(/Classic/gi, "Klassisches")
      .replace(/Hearty/gi, "Herzhaftes")
      .replace(/Comforting/gi, "Wärmendes")
      .replace(/Quick/gi, "Schnelles")
      .replace(/\(Elevated\)/gi, "(Verfeinert)")
      .replace(/Toss|Skillet/gi, "Pfannengericht");
  }

  translated = replaceMultilingualTitleIngredients(translated, lang);
  if (lang === "ru") {
    translated = translated.replace(/\s+&\s+/g, " и ");
  } else if (lang === "de") {
    translated = translated.replace(/\s+&\s+/g, " & ");
  }
  return translated.replace(/\s+/g, " ").trim();
}

const AXIS_DESC_TRANSLATIONS: Record<string, { ru: string; de: string }> = {
  "caramelized sweetness": { ru: "карамелизованная сладость", de: "karamellisierte Süße" },
  "savory salinity": { ru: "выраженная солоноватость", de: "herzhafte Würze" },
  "bright acidity": { ru: "яркая кислинка", de: "frische Säure" },
  "pleasant bitterness": { ru: "благородная горчинка", de: "feine Bitternote" },
  "deep umami": { ru: "глубокий умами", de: "tiefes Umami" },
  "silky richness": { ru: "шелковистая насыщенность", de: "samtige Fülle" },
  "warming heat": { ru: "согревающая остринка", de: "wärmende Schärfe" },
  "palate-cleansing structure": { ru: "свежий баланс вкуса", de: "klare Geschmackstiefe" },
  "juicy succulence": { ru: "сочность", de: "saftige Frische" },
  "textural crunch": { ru: "хрустящая текстура", de: "knackige Textur" },
  "aromatic allium depth": { ru: "пряная глубина лука и чеснока", de: "aromatische Lauchnote" },
  "fresh herbal lift": { ru: "свежесть зелени", de: "frische Kräuternote" },
};

function translateFlavorAxesClause(clause: string, lang: "ru" | "de"): string {
  let out = clause;
  for (const [enLabel, tr] of Object.entries(AXIS_DESC_TRANSLATIONS)) {
    out = out.replace(new RegExp(enLabel, "gi"), tr[lang]);
  }
  return out;
}

const VIBE_TEXT_TRANSLATIONS: Record<string, { ru: string; de: string }> = {
  "quick stir-fry": { ru: "быстрый стир-фрай", de: "schnelles Wokgericht" },
  quick: { ru: "быстрая готовка", de: "schnelle Küche" },
  "crispy hash": { ru: "хрустящий хэш", de: "knuspriges Pfannen-Hash" },
  "cozy soup broth": { ru: "уютный бульон-боул", de: "wärmende Suppen-Bowl" },
  "cozy curry": { ru: "уютное карри", de: "wärmendes Curry" },
  "light soup broth": { ru: "лёгкий бульон", de: "leichte klare Brühe" },
  "crisp dinner": { ru: "хрустящий ужин", de: "knuspriges Abendessen" },
};

export function translateDishDescription(desc: string, lang: AppLanguage): string {
  if (!desc || lang === "en") return desc;

  let workingDesc = desc;
  let vibeSuffix = "";
  const tailoredMatch = desc.match(/^(.*?)\s+—\s+Tailored for\s+(.+)$/i);
  if (tailoredMatch && tailoredMatch[1] && tailoredMatch[2]) {
    workingDesc = tailoredMatch[1].trim();
    const rawVibe = tailoredMatch[2].trim();
    const translatedVibe =
      VIBE_PRESET_TRANSLATIONS[rawVibe]?.[lang] ||
      VIBE_TEXT_TRANSLATIONS[rawVibe.toLowerCase()]?.[lang] ||
      rawVibe;
    vibeSuffix =
      lang === "ru" ? ` — акцент: ${translatedVibe}` : ` — abgestimmt auf: ${translatedVibe}`;
  }

  const anchorMatch = workingDesc.match(/^Anchored by\s+(.+?);\s*balanced via\s+(.+)$/i);
  if (anchorMatch && anchorMatch[1] && anchorMatch[2]) {
    const axes = translateFlavorAxesClause(anchorMatch[1], lang);
    const bridge = translateIngredientName(anchorMatch[2].trim(), lang);
    const base =
      lang === "ru"
        ? `Основа: ${axes}; баланс — ${bridge}`
        : `Basis: ${axes}; abgerundet mit ${bridge}`;
    return `${base}${vibeSuffix}`;
  }

  const balancedMatch = workingDesc.match(/^Balanced\s+(.+)$/i);
  if (balancedMatch && balancedMatch[1]) {
    const axes = translateFlavorAxesClause(balancedMatch[1], lang);
    const base = lang === "ru" ? `Баланс вкуса: ${axes}` : `Ausgewogenes Profil: ${axes}`;
    return `${base}${vibeSuffix}`;
  }

  if (lang === "ru") {
    if (/pruned single-vessel dag schedule/i.test(workingDesc)) {
      return `Оптимизированное расписание для 1 посуды с сохранением защиты от подгорания.${vibeSuffix}`;
    }
    if (/staged thermal entry ordered by ingredient density/i.test(workingDesc)) {
      return `Поэтапная закладка по плотности продуктов для хрустящей корочки и раскрытия ароматов.${vibeSuffix}`;
    }
    if (/full topological dag execution with dedicated mise en place/i.test(workingDesc)) {
      return `Полная топологическая схема: подготовка миз-ан-плас, карамелизация Майяра и деликатный финиш без нагрева.${vibeSuffix}`;
    }
    if (/comforting one-pan classic using what you have/i.test(workingDesc)) {
      return `Уютная классика в одной сковороде из доступных продуктов${vibeSuffix}`;
    }
    if (/rapid 1-pan skillet with zero board prep/i.test(workingDesc)) {
      return `Быстрое блюдо в 1 сковороде без разделочной доски${vibeSuffix}`;
    }
    if (/rich culinary execution with fond deglaze/i.test(workingDesc)) {
      return `Шеф-уровень: деглазирование сковороды и соусная эмульсия${vibeSuffix}`;
    }
  } else if (lang === "de") {
    if (/pruned single-vessel dag schedule/i.test(workingDesc)) {
      return `Optimierter Ein-Gefäß-Ablauf für minimalen Abwasch bei vollem Hitzeschutz.${vibeSuffix}`;
    }
    if (/staged thermal entry ordered by ingredient density/i.test(workingDesc)) {
      return `Gestaffelte Hitzefolge nach Zutatendichte für krosse Texturen und volle Aromen.${vibeSuffix}`;
    }
    if (/full topological dag execution with dedicated mise en place/i.test(workingDesc)) {
      return `Vollständige Stufenfolge mit Mise en Place, Maillard-Röststoffen und Finish abseits der Hitze.${vibeSuffix}`;
    }
    if (/comforting one-pan classic using what you have/i.test(workingDesc)) {
      return `Ein wärmender Ein-Pfannen-Klassiker aus Ihren Vorräten${vibeSuffix}`;
    }
    if (/rapid 1-pan skillet with zero board prep/i.test(workingDesc)) {
      return `Schnelles Pfannengericht ohne Schneidebrett${vibeSuffix}`;
    }
    if (/rich culinary execution with fond deglaze/i.test(workingDesc)) {
      return `Gehobene Zubereitung mit Bratensatz-Ablöschen und Emulsion${vibeSuffix}`;
    }
  }
  return `${workingDesc}${vibeSuffix}`;
}

const FLAVOR_PROFILE_LOCALE_TEXT: Record<string, Record<AppLanguage, string>> = {
  "herb-garlic": {
    en: "Aromatic garlic, herbs, and balanced savory depth",
    ru: "Ароматный чеснок, зелень и сбалансированная основа",
    de: "Würziger Knoblauch, frische Kräuter & feine Balance",
  },
  "soy-ginger": {
    en: "Savory soy umami and warming ginger aromatics",
    ru: "Насыщенный умами соевого соуса и тёплая пряность",
    de: "Tiefes Soja-Umami & wärmende Ingwernote",
  },
  "spiced-curry": {
    en: "Warming spices, velvety richness, and fragrant simmered base",
    ru: "Тёплые специи, сливочная глубина и ароматный соус",
    de: "Warme Gewürze, samtige Tiefe & duftender Sud",
  },
  "smoky-citrus": {
    en: "Bright citrus lift over warm, smoky savoriness",
    ru: "Пикантный дымный акцент и яркая цитрусовая свежесть",
    de: "Rauchige Würze & frische Zitrusnote",
  },
  "tomato-acidic": {
    en: "Bright tomato acidity over a deeply browned savory base",
    ru: "Спелая томатная кислинка и насыщенная поджаристая основа",
    de: "Fruchtige Tomatenfrische & kräftige Röstbasis",
  },
  "homestyle-savory": {
    en: "Comforting homestyle richness and balanced savoriness",
    ru: "Классический уютный вкус и сбалансированная сочность",
    de: "Herzhafte Hausmannskost & ausgewogene Sättigung",
  },
};

function translateVibePhraseForLocale(rawVibe: string, lang: AppLanguage): string {
  const clean = rawVibe.trim();
  const lower = clean.toLowerCase();
  for (const [enKey, tr] of Object.entries(VIBE_PRESET_TRANSLATIONS)) {
    if (
      enKey.toLowerCase() === lower ||
      tr.ru.toLowerCase() === lower ||
      tr.de.toLowerCase() === lower
    ) {
      return lang === "en" ? enKey : tr[lang];
    }
  }
  if (lang !== "en") {
    const textHit = VIBE_TEXT_TRANSLATIONS[lower]?.[lang];
    if (textHit) return textHit;
  } else {
    for (const [enKey, tr] of Object.entries(VIBE_TEXT_TRANSLATIONS)) {
      if (tr.ru.toLowerCase() === lower || tr.de.toLowerCase() === lower) {
        return enKey;
      }
    }
  }
  return clean;
}

export function localizeTierData(tier: TierData, lang: AppLanguage): TierData {
  if (!tier) return tier;

  if (tier.astSnapshot) {
    const realized = realizeTierFromAstSnapshot(tier, lang);
    const steps = (realized.steps || []).map((step, idx) => {
      const origStep = tier.steps?.[idx];
      const origTrack = origStep?.trackLabel;
      const origWhile = origStep?.whileWaitingTasks;
      return {
        ...step,
        ...(origTrack ? { trackLabel: translateTrackLabel(origTrack, lang) } : {}),
        ...(origWhile
          ? {
              whileWaitingTasks: origWhile.map((task) => ({
                ...task,
                instruction: translateWhileWaitingInstruction(task.instruction, lang),
              })),
            }
          : {}),
      };
    });

    const stepNodes = tier.stepNodes
      ? tier.stepNodes.map((node, idx) => {
          const rStep = steps[idx];
          return {
            ...node,
            ...(rStep ? { instruction: rStep.instruction, sensoryCue: rStep.sensoryCue } : {}),
            ...(node.trackLabel ? { trackLabel: translateTrackLabel(node.trackLabel, lang) } : {}),
            ...(node.whileWaitingTasks
              ? {
                  whileWaitingTasks: node.whileWaitingTasks.map((task) => ({
                    ...task,
                    instruction: translateWhileWaitingInstruction(task.instruction, lang),
                  })),
                }
              : {}),
          };
        })
      : undefined;

    return {
      ...realized,
      steps,
      ...(stepNodes ? { stepNodes } : {}),
    };
  }

  const canonicalBadge = resolveCanonicalBadge(tier.badge);
  const badge =
    lang === "en" ? canonicalBadge : BADGE_TRANSLATIONS[canonicalBadge]?.[lang] || tier.badge;

  let timeEstimate = tier.timeEstimate || `${tier.timeMinutes || 20} min`;
  const timeNumMatch = timeEstimate.match(/\d+/);
  const num = timeNumMatch ? timeNumMatch[0] : tier.timeMinutes ? String(tier.timeMinutes) : "20";
  if (lang === "ru") {
    timeEstimate = `${num} мин`;
  } else if (lang === "de") {
    timeEstimate = `${num} Min.`;
  } else {
    timeEstimate = `${num} min`;
  }

  const equipment = (tier.equipment || []).map((eq) => translateEquipmentName(eq, lang));
  const ingredients = (tier.ingredients || []).map((ing) => ({
    ...ing,
    name: translateIngredientName(ing.name, lang),
    amount:
      ing.amount && /to taste|по вкусу|nach geschmack/i.test(ing.amount)
        ? lang === "ru"
          ? "по вкусу"
          : lang === "de"
            ? "nach Geschmack"
            : "To taste"
        : ing.amount,
    substitutes: (ing.substitutes || []).map((s) => translateIngredientName(s, lang)),
  }));

  const steps = (tier.steps || []).map((step) => ({
    ...step,
    instruction: translateStepInstruction(step.instruction, lang),
    trackLabel: step.trackLabel ? translateTrackLabel(step.trackLabel, lang) : step.trackLabel,
    sensoryCue: step.sensoryCue
      ? {
          ...step.sensoryCue,
          cueText: translateSensoryCue(step.sensoryCue.cueText, lang),
        }
      : undefined,
    ...(step.whileWaitingTasks
      ? {
          whileWaitingTasks: step.whileWaitingTasks.map((task) => ({
            ...task,
            instruction: translateWhileWaitingInstruction(task.instruction, lang),
          })),
        }
      : {}),
  }));

  return {
    ...tier,
    title: tier.title ? translateDishTitle(tier.title, lang) : tier.title,
    badge,
    description: tier.description
      ? translateDishDescription(tier.description, lang)
      : tier.description,
    keyTechnique: tier.keyTechnique
      ? translateKeyTechnique(tier.keyTechnique, lang)
      : tier.keyTechnique,
    timeEstimate,
    equipment,
    ingredients,
    steps,
  };
}

/**
 * Localizes a DishConcept's ingredients, equipment, tier badges, and step instructions
 * into the target language bidirectionally. When AST snapshots are embedded (Engine 4.0),
 * re-realizes steps and metadata natively from the language-neutral AST graph.
 */
export function localizeDishConcept(dish: DishConcept, lang: AppLanguage): DishConcept {
  if (!dish) return dish;
  const anySnap =
    dish.tiers?.basic?.astSnapshot ??
    dish.tiers?.lazy?.astSnapshot ??
    dish.tiers?.chef?.astSnapshot;

  if (dish.localizedAtSource === lang && anySnap) {
    return dish;
  }

  const motif = dish.motifId ? getMotifById(dish.motifId) : null;
  const motifTitleMatches = Boolean(
    motif &&
    !dish.provenance?.includes("user_modified") &&
    Object.values(motif.titles).some((t) => t.toLowerCase() === (dish.title || "").toLowerCase()),
  );

  let localizedTitle: string;
  if (motifTitleMatches && motif) {
    localizedTitle = motif.titles[lang] || motif.titles.en;
  } else if (anySnap) {
    const ingList = dish.tiers?.basic?.ingredients ?? dish.tiers?.lazy?.ingredients ?? [];
    const substantiveCanonicals: string[] = [];
    for (const ing of ingList) {
      if (ing.status === "OPTIONAL_ACCENT") continue;
      const looked = lookupLocalizedTerm(ing.name);
      const enName = (looked?.term.en ?? resolveEnglishCanonicalIngredient(ing.name) ?? ing.name)
        .replace(/^(?:canned|jarred|packaged|boxed|frozen|fresh|raw|organic)\s+/i, "")
        .trim();
      const low = enName.toLowerCase();
      if (/^(salt|sea salt|kosher salt|black pepper|pepper)$/i.test(low)) continue;
      if (
        /^(olive oil|cooking oil|vegetable oil|butter|ghee|water|sugar)$/i.test(low) &&
        substantiveCanonicals.length > 0
      ) {
        continue;
      }
      if (!substantiveCanonicals.some((c) => c.toLowerCase() === low)) {
        substantiveCanonicals.push(enName);
      }
    }
    const primaryName = substantiveCanonicals[0] || "Pantry";
    const secondaryName = substantiveCanonicals[1];
    const hasOats = ingList.some((i) => /\boats?\b|овсян|hafer/i.test(i.name));
    const hasSweetFruit = ingList.some((i) =>
      /\bbanana|berry|berries|apple|honey|банан|ягод|яблок|мёд|honig/i.test(i.name),
    );
    const hasWrapStarch = ingList.some((i) =>
      /\btortilla|pita|flatbread|bread|лаваш|лепёшк|пита|хлеб|brot/i.test(i.name),
    );
    const hasCheese = ingList.some((i) =>
      /\bcheese|cheddar|mozzarella|feta|сыр|чеддер|фета|käse/i.test(i.name),
    );
    localizedTitle = localizeSynthesizedTitleForLocale({
      archetype: anySnap.archetype,
      primaryName,
      secondaryName,
      cuisineFilter: anySnap.cuisineFilter,
      applianceMode: anySnap.applianceMode,
      isSweetBreakfast: hasOats && hasSweetFruit,
      hasCheeseWrap: hasWrapStarch && hasCheese,
      lang,
    });
  } else {
    localizedTitle = translateDishTitle(dish.title, lang);
  }

  let localizedShortDesc = dish.shortDescription
    ? translateDishDescription(dish.shortDescription, lang)
    : dish.shortDescription;
  let localizedKeyAnchor = dish.keyFlavorAnchor
    ? translateDishDescription(dish.keyFlavorAnchor, lang)
    : dish.keyFlavorAnchor;
  let localizedSubtitle = dish.subtitle
    ? translateDishDescription(dish.subtitle, lang)
    : dish.subtitle;

  if (motif && !dish.provenance?.includes("user_modified")) {
    localizedKeyAnchor = motif.flavorAnchors[lang] || motif.flavorAnchors.en;
    localizedShortDesc = motif.subtitles[lang] || motif.subtitles.en;
  } else if (anySnap && dish.flavorProfile && FLAVOR_PROFILE_LOCALE_TEXT[dish.flavorProfile]) {
    const profileLoc = FLAVOR_PROFILE_LOCALE_TEXT[dish.flavorProfile]![lang];
    localizedKeyAnchor = profileLoc;
    localizedShortDesc = profileLoc;
  }

  if (motif || (anySnap && dish.flavorProfile && FLAVOR_PROFILE_LOCALE_TEXT[dish.flavorProfile])) {
    const baseSub =
      localizedShortDesc ||
      localizedKeyAnchor ||
      (dish.subtitle ? translateDishDescription(dish.subtitle, lang) : "");
    const rawSub = dish.subtitle || "";
    const vibeMatch = rawSub.match(/^.*?\s+—\s+(?:Tailored for|акцент:|abgestimmt auf:?)\s+(.+)$/i);
    if (vibeMatch && vibeMatch[1]) {
      const locVibe = translateVibePhraseForLocale(vibeMatch[1], lang);
      localizedSubtitle =
        lang === "ru"
          ? `${baseSub} — акцент: ${locVibe}`
          : lang === "de"
            ? `${baseSub} — abgestimmt auf ${locVibe}`
            : `${baseSub} — Tailored for ${locVibe}`;
    } else if (baseSub) {
      localizedSubtitle = baseSub;
    }
  }

  return {
    ...dish,
    title: localizedTitle,
    subtitle: localizedSubtitle,
    shortDescription: localizedShortDesc,
    keyFlavorAnchor: localizedKeyAnchor,
    cuisineTag: dish.cuisineTag ? translateCuisineName(dish.cuisineTag, lang) : dish.cuisineTag,
    missingAccents: dish.missingAccents?.map((acc) => ({
      ...acc,
      name: translateIngredientName(acc.name, lang),
    })),
    ...(anySnap || motif ? { localizedAtSource: lang } : {}),
    tiers: {
      lazy: dish.tiers?.lazy ? localizeTierData(dish.tiers.lazy, lang) : dish.tiers?.lazy,
      basic: dish.tiers?.basic ? localizeTierData(dish.tiers.basic, lang) : dish.tiers?.basic,
      chef: dish.tiers?.chef ? localizeTierData(dish.tiers.chef, lang) : dish.tiers?.chef,
    },
  };
}
