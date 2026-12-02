import type { AppLanguage } from "../../../i18n/types";
import type { DishArchetype, SensoryCue, TierId } from "../../types";
import type { EmulsifyTechniqueCue } from "../tierTechniqueCompiler";

/**
 * MoodBite Engine 4.0 — Wave 5.2:
 * Multilingual Sensory Cue, Parallel Task & Tier Metadata Catalog (EN / RU / DE)
 */

interface LocalizedCueMap {
  en: string;
  ru: string;
  de: string;
}

const EXACT_SENSORY_CUE_MAP: Array<{ pattern: RegExp; ru: string; de: string }> = [
  {
    pattern: /even radiant warmth rises steadily above the cooking surface/i,
    ru: "Равномерное тепло уверенно поднимается над поверхностью посуды",
    de: "Gleichmäßige Strahlungswärme steigt spürbar über der Bratfläche auf",
  },
  {
    pattern: /ingredients pre-measured within arm's reach and plates gently warmed/i,
    ru: "Ингредиенты подготовлены под рукой, а тарелки слегка подогреты",
    de: "Zutaten griffbereit vorbereitet und Teller sanft vorgewärmt",
  },
  {
    pattern: /surface bubbling subsides into a glossy, settled finish/i,
    ru: "Кипение стихает, соус становится глянцевым и однородным",
    de: "Das Blubbern legt sich zu einem glänzenden, ruhigen Finish",
  },
  {
    pattern: /sauce turns glossy and coats every piece cleanly without pooling/i,
    ru: "Соус приобретает глянцевый блеск и обволакивает кусочки без лишней жидкости",
    de: "Die Sauce glänzt seidig und haftet sauber an jedem Stück",
  },
  {
    pattern: /deep golden-brown charred edges with tender-crisp centers/i,
    ru: "Румяная золотистая корочка по краям и упругая сочная серединка",
    de: "Goldbraun geröstete Ränder bei bissfest-saftigem Kern",
  },
  {
    pattern: /steady air rush with light sizzling as edges crisp in the basket/i,
    ru: "Ровный поток горячего воздуха и лёгкое шипение по мере образования корочки",
    de: "Gleichmäßiger Heißluftstrom und feines Brutzeln an den knusprigen Rändern",
  },
  {
    pattern: /deep roasted aroma with caramelized edges on parchment/i,
    ru: "Насыщенный аромат запечённой карамелизации на пергаменте",
    de: "Intensives Röstaroma mit karamellisierten Rändern auf dem Backpapier",
  },
  {
    pattern: /steaming hot throughout with vibrant moisture retained inside the covered bowl/i,
    ru: "Равномерный горячий пар и сочная текстура под крышкой",
    de: "Durchgehend dampfend heiß mit saftiger Frische unter der Abdeckung",
  },
  {
    pattern: /steady steam seal drops after natural or quick release for infused tenderness/i,
    ru: "Пар выходит после сброса давления, оставляя блюдо насыщенным и мягким",
    de: "Nach dem Druckablassen steigt duftender Dampf von zart geschmorten Aromen auf",
  },
  {
    pattern:
      /oil shimmers and releases fragrant volatile spice and aromatic oils without browning/i,
    ru: "Масло переливается и раскрывает аромат специй без подгорания",
    de: "Das Öl schimmert und nimmt die ätherischen Gewürzaromen auf, ohne zu bräunen",
  },
  {
    pattern:
      /all ingredients cut evenly, rinsed, or patted bone-dry so heat transfers without steaming/i,
    ru: "Ингредиенты нарезаны ровно и тщательно обсушены для румяной корочки",
    de: "Alles gleichmäßig geschnitten und trocken getupft für saubere Röstaromen",
  },
  {
    pattern: /crisp produce is evenly cut and ready-to-eat grains or beans are drained dry/i,
    ru: "Свежие овощи хрустят и ровно нарезаны, а нут и крупа хорошо обсушены",
    de: "Knackiges Gemüse gleichmäßig geschnitten, Körner und Hülsenfrüchte abgetropft",
  },
  {
    pattern: /warm centerpiece elements are cooked through cleanly without scorching/i,
    ru: "Тёплые основные ингредиенты доведены до готовности без подгорания",
    de: "Warme Hauptzutaten sauber durchgegart ohne Anbrennen",
  },
  {
    pattern: /dressing emulsifies into a bright, glossy coating/i,
    ru: "Заправка соединяется в яркую глянцевую эмульсию",
    de: "Das Dressing verbindet sich zu einer glänzenden, frischen Emulsion",
  },
  {
    pattern: /contrasting warm, crisp, creamy, and crunchy bowl layers stay distinct and vibrant/i,
    ru: "Тёплые, хрустящие и нежные слои боула сохраняют яркий контраст текстур",
    de: "Kontraste aus warm, knackig und cremig bleiben in der Bowl klar erhalten",
  },
  {
    pattern: /fillings are uniformly sliced so the flatbread or wrap folds cleanly/i,
    ru: "Начинка нарезана тонко и ровно, чтобы лепёшка аккуратно складывалась",
    de: "Füllung gleichmäßig geschnitten, damit sich der Wrap sauber falten lässt",
  },
  {
    pattern: /sizzling, well-seasoned filling develops light golden char at the edges/i,
    ru: "Пряная начинка шипит и покрывается лёгкой румяной корочкой",
    de: "Würzige Füllung brutzelt und bekommt feine goldene Röststellen",
  },
  {
    pattern: /blistered vegetables turn crisp-tender without releasing excess liquid/i,
    ru: "Подпечённые овощи становятся мягко-хрустящими без лишней влаги",
    de: "Geröstetes Gemüse wird bissfest-zart, ohne Flüssigkeit zu verlieren",
  },
  {
    pattern: /wrap or bread crisps golden-spot browned while fillings and cheese fuse/i,
    ru: "Лепёшка или хлеб хрустят с золотистыми подпалинами, а сыр тянется внутри",
    de: "Brot oder Tortilla röstet knusprig goldbraun, während der Käse schmilzt",
  },
  {
    pattern: /crisp exterior gives way to bright herbs and creamy cool contrast inside/i,
    ru: "Хрустящая корочка раскрывает сочную начинку со свежей зеленью",
    de: "Knusprige Hülle trifft auf frische Kräuter und cremige Füllung",
  },
  {
    pattern: /starch and filling components are uniformly portioned for even oven heat/i,
    ru: "Слои основы и начинки ровно выложены для равномерного пропекания",
    de: "Basis und Füllung gleichmäßig geschichtet für gleichmäßige Ofenhitze",
  },
  {
    pattern: /savory base thickens so the baked filling holds cleanly without weeping/i,
    ru: "Ароматная основа слегка загустевает, чтобы запеканка хорошо держала форму",
    de: "Herzhafte Basis bindet sämig ab, damit der Auflauf sauber Form hält",
  },
  {
    pattern: /top layer bubbles around the edges with a deep golden, blistered crust/i,
    ru: "Края весело пузырятся, а сверху образуется румяная золотистая корочка",
    de: "An den Rändern blubbert es lebhaft unter einer tiefgoldenen Kruste",
  },
  {
    pattern: /5-minute rest lets sauces set cleanly for cohesive serving slices/i,
    ru: "Пять минут отдыха помогают соусу схватиться для аккуратной подачи",
    de: "5 Minuten Ruhezeit lassen die Sauce sauber binden zum Anschneiden",
  },
  {
    pattern: /clear, seasoned water rises to a brisk rolling boil with steady steam/i,
    ru: "Подсоленная вода бурно кипит с ровным густым паром",
    de: "Gesalzenes Wasser sprudelt kräftig aufsteigend mit dichtem Dampf",
  },
  {
    pattern: /tender pasta/i,
    ru: "Паста упругая снаружи и нежная внутри, без сухой сердцевины",
    de: "Pasta außen geschmeidig und im Kern angenehm bissfest",
  },
  {
    pattern: /deep mahogany caramelization/i,
    ru: "Глубокая золотисто-карамельная корочка и насыщенный мясной или овощной аромат",
    de: "Tiefe goldbraune Röstaromen und voller Duft nach Bratensatz",
  },
  {
    pattern: /rested juices redistribute evenly with a bright, vibrant finish/i,
    ru: "Соки равномерно распределяются, а свежий финиш добавляет яркости",
    de: "Bratensäfte verteilen sich gleichmäßig mit einem frischen, lebendigen Finale",
  },
  {
    pattern: /glossy, emulsified pan glaze/i,
    ru: "Глянцевая однородная глазурь красиво обволакивает каждый кусочек",
    de: "Seidige, emulgierte Pfannenglasur überzieht alle Stücke gleichmäßig",
  },
  {
    pattern: /simmering liquid dissolves caramelized fond/i,
    ru: "Кипящий соус растворяет поджаренные пригарки со дна в густой бульон-глянец",
    de: "Kochende Flüssigkeit löst die Röststoffe vom Pfannenboden zu feinem Jus",
  },
  {
    pattern: /quiet, velvety, shimmering fat sheen/i,
    ru: "Нежные складки схватываются с шелковистым глянцевым блеском",
    de: "Zarte Eifalten stocken mit seidigem Butterglanz",
  },
  {
    pattern: /puffed edges with a tender/i,
    ru: "Края слегка поднимаются, а серединка остаётся нежной и воздушной",
    de: "Die Ränder gehen luftig auf bei samtig-zartem Kern",
  },
  {
    pattern: /golden crust/i,
    ru: "Золотистая аппетитная корочка и яркий аромат",
    de: "Goldbraune Kruste und intensives Aroma",
  },
  {
    pattern: /liquid absorbed and grains/i,
    ru: "Влага впиталась, крупа или паста стали мягкими и рассыпчатыми",
    de: "Flüssigkeit aufgenommen, Körner bzw. Nudeln locker und zart gegart",
  },
  {
    pattern: /fragrant, tender, and brightly finished/i,
    ru: "Ароматно, сочно и гармонично приправлено перед подачей",
    de: "Duftend, saftig und harmonisch abgeschmeckt zum Servieren",
  },
];

export function translateSensoryCueTextForLocale(enCueText: string, lang: AppLanguage): string {
  const trimmed = (enCueText || "").trim();
  if (!trimmed || lang === "en") return trimmed;

  for (const row of EXACT_SENSORY_CUE_MAP) {
    if (row.pattern.test(trimmed)) {
      return row[lang];
    }
  }

  return lang === "ru"
    ? "Готово до уверенного аромата, равномерного прогрева и аппетитной текстуры"
    : "Gegart bis zu kräftigem Duft, gleichmäßiger Hitze und stimmiger Textur";
}

export function localizeSensoryCueForLocale(cue: SensoryCue, lang: AppLanguage): SensoryCue {
  return {
    type: cue.type,
    cueText: translateSensoryCueTextForLocale(cue.cueText, lang),
  };
}

export function localizeWhileWaitingTaskText(
  enTaskText: string,
  lang: AppLanguage,
  translatedItemNames?: string,
): string {
  if (lang === "en") return enTaskText;
  const restMatch = enTaskText.match(/Allow seared (.+?) to rest/i);
  if (restMatch) {
    const label = translatedItemNames || restMatch[1]!;
    return lang === "ru"
      ? `Дайте обжаренному продукту (${label}) отдохнуть 3 минуты для сочности`
      : `Das angebratene Gargut (${label}) 3 Minuten ruhen lassen, damit sich die Säfte verteilen`;
  }
  if (/warm|plate|bowl/i.test(enTaskText)) {
    return lang === "ru"
      ? "Подогрейте тарелки и подготовьте финишные добавки"
      : "Servierteller leicht vorwärmen und Garnitur bereitlegen";
  }
  return lang === "ru"
    ? "Пока блюдо готовится, подготовьте и нарежьте оставшиеся добавки"
    : "Währenddessen die übrigen Zutaten für den nächsten Schritt vorbereiten";
}

export interface LocalizedTierMeta {
  title: string;
  badge: string;
  description: string;
  keyTechnique: string;
  equipment: string[];
  timeEstimate: string;
}

const ARCHETYPE_TECHNIQUE_MAP: Record<DishArchetype, LocalizedCueMap> = {
  frittata: {
    en: "Low-Heat Custard Control",
    ru: "Щадящий контроль яичной основы",
    de: "Sanfte Eierstock-Temperaturführung",
  },
  "skillet-omelet": {
    en: "Low-Heat Custard Control",
    ru: "Щадящий контроль французского омлета",
    de: "Sanfte Französische Omelett-Technik",
  },
  "composed-bowl": {
    en: "Cold Emulsion & Textural Layering",
    ru: "Холодная эмульсия и контраст слоёв",
    de: "Kalte Emulsion & Textur-Schichtung",
  },
  "handheld-wrap": {
    en: "Crisp Flatbread Sear & Melt",
    ru: "Хрустящая корочка и расплавленная начинка",
    de: "Knuspriges Rösten & Käseschmelz",
  },
  "baked-gratin": {
    en: "Ragout Reduction & Golden Crust",
    ru: "Уваривание основы и золотистая корочка",
    de: "Eingekochtes Ragout & goldene Kruste",
  },
  "pan-sear": {
    en: "Thermal Density Staging",
    ru: "Поэтапная тепловая закладка",
    de: "Gestaffeltes Garen nach Dichte",
  },
  toss: {
    en: "Thermal Density Staging",
    ru: "Быстрое вок-обжаривание и эмульсия",
    de: "Schnelles Schwenken & Emulsion",
  },
  braise: {
    en: "Thermal Density Staging",
    ru: "Медленное томление с соусом",
    de: "Sanftes Schmoren in aromatischem Sud",
  },
  hash: {
    en: "Thermal Density Staging",
    ru: "Обжарка плотных корнеплодов до хруста",
    de: "Knuspriges Rösten dichter Zutaten",
  },
  broth: {
    en: "Thermal Density Staging",
    ru: "Бережное настаивание прозрачного бульона",
    de: "Sanftes Ziehen klarer Brühe",
  },
};

export function realizeEquipmentForLocale(equipment: string[], lang: AppLanguage): string[] {
  const mapItem = (eq: string): string => {
    const low = eq.toLowerCase().trim();
    if (lang === "en") return eq;
    if (/air\s*fryer|аэрогриль|heißluftfritteuse/i.test(low)) {
      return lang === "ru" ? "Аэрогриль" : "Heißluftfritteuse";
    }
    if (/sheet\s*pan|baking|противень|backblech/i.test(low)) {
      return lang === "ru" ? "Противень" : "Backblech";
    }
    if (/microwave|микроволн|mikrowelle/i.test(low)) {
      return lang === "ru" ? "Микроволновка" : "Mikrowelle";
    }
    if (/instant\s*pot|pressure|мультиварк|скороварк|schnellkochtopf/i.test(low)) {
      return lang === "ru" ? "Скороварка" : "Schnellkochtopf";
    }
    if (/1\s*pot|1\s*кастрюл|1\s*topf/i.test(low)) {
      return lang === "ru" ? "1 кастрюля" : "1 Topf";
    }
    if (/1\s*pan|skillet|сковород|pfanne/i.test(low)) {
      return lang === "ru" ? "1 сковорода" : "1 Pfanne";
    }
    return eq;
  };
  return equipment.map(mapItem);
}

export function realizeTierMetadataLocale(params: {
  tierId: TierId;
  archetype: DishArchetype;
  equipment: string[];
  timeMinutes: number;
  shearsFriendlyPrep?: boolean | undefined;
  emulsifyCue?: EmulsifyTechniqueCue | undefined;
  lang: AppLanguage;
}): LocalizedTierMeta {
  const { tierId, archetype, equipment, timeMinutes, shearsFriendlyPrep, emulsifyCue, lang } =
    params;

  const titles: Record<TierId, LocalizedCueMap> = {
    lazy: {
      en: "1-Vessel Express",
      ru: "1 посуда Экспресс",
      de: "1-Topf Express",
    },
    basic: {
      en: "Balanced Staged",
      ru: "Сбалансированный этапный",
      de: "Ausgewogen Gestaffelt",
    },
    chef: {
      en: "Chef Fond & Finish",
      ru: "Шеф-уровень: соус и подача",
      de: "Chef-Technik: Fond & Finish",
    },
  };

  const badges: Record<TierId, LocalizedCueMap> = {
    lazy: { en: "1-Vessel", ru: "1 посуда", de: "1 Topf" },
    basic: { en: "Balanced", ru: "Баланс", de: "Ausgewogen" },
    chef: { en: "Elevated", ru: "Шеф", de: "Raffiniert" },
  };

  const descriptions: Record<TierId, LocalizedCueMap> = {
    lazy: {
      en: "Pruned single-vessel DAG schedule minimizing dishes while preserving burn-threshold safety.",
      ru: "Упрощённый маршрут в одной посуде: минимум мытья без риска подгорания и потери вкуса.",
      de: "Reduzierter Ein-Topf-Ablauf für minimalen Abwasch bei voller Röstsicherheit.",
    },
    basic: {
      en: "Staged thermal entry ordered by ingredient density for crisp textures and aromatic bloom.",
      ru: "Последовательная закладка по плотности продуктов для хрустящей текстуры и раскрытия аромата.",
      de: "Gestaffelte Zugabe nach Dichte für krosse Texturen und reines Aroma.",
    },
    chef: {
      en: "Full topological DAG execution with dedicated mise en place, Maillard fond development, and off-heat finish.",
      ru: "Полная кулинарная последовательность с мизанпласом, карамелизацией основы и шелковистым соусом.",
      de: "Vollständige Kochfolge mit Mise en Place, kräftigem Bratensatz und seidigem Finish.",
    },
  };

  let keyTech =
    ARCHETYPE_TECHNIQUE_MAP[archetype]?.[lang] ?? ARCHETYPE_TECHNIQUE_MAP["pan-sear"][lang];
  if (tierId === "lazy" && shearsFriendlyPrep) {
    keyTech =
      lang === "ru"
        ? "Экспресс в 1 посуде (ножницами)"
        : lang === "de"
          ? "1-Pfannen-Scheren-Trick"
          : "1-Vessel Shears Shortcut";
  } else if (tierId === "chef") {
    if (emulsifyCue === "brown_butter") {
      keyTech =
        lang === "ru"
          ? "Ароматное масло и бёр нуазет"
          : lang === "de"
            ? "Aromen-Infusion & Nussbutter"
            : "Aromatic Bloom & Beurre Noisette";
    } else if (archetype === "pan-sear" || archetype === "toss" || archetype === "braise") {
      keyTech =
        lang === "ru"
          ? "Томление основы, деглазирование и эмульсия"
          : lang === "de"
            ? "Aromaten-Infusion, Fond & Emulsion"
            : "Staged Fond, Bloom & Emulsion";
    }
  }

  return {
    title: titles[tierId][lang],
    badge: badges[tierId][lang],
    description: descriptions[tierId][lang],
    keyTechnique: keyTech,
    equipment: realizeEquipmentForLocale(equipment, lang),
    timeEstimate:
      lang === "ru"
        ? `${timeMinutes} мин`
        : lang === "de"
          ? `${timeMinutes} Min.`
          : `${timeMinutes} min`,
  };
}
