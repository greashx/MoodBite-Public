import type { AppLanguage } from "./types";
import type { SafetyGate } from "@/lib/moodbite/types";

interface LocalizedSafetyContent {
  ruleTitle: string;
  verificationPrompt: string;
  conservativeAlternative: string;
}

const SAFETY_GATE_TRANSLATIONS: Record<string, Record<AppLanguage, LocalizedSafetyContent>> = {
  poultry: {
    en: {
      ruleTitle: "USDA Biological Minimum: Poultry 74°C (165°F)",
      verificationPrompt:
        "Confirm internal temperature has reached at least 74°C (165°F) at the thickest part.",
      conservativeAlternative:
        "Pierce deepest portion: meat must be completely opaque matte white throughout (zero pink or gelatinous core) and juices must run 100% clear after simmering 10–12 minutes.",
    },
    ru: {
      ruleTitle: "Биологический минимум USDA: птица 74°C (165°F)",
      verificationPrompt:
        "Убедитесь, что внутренняя температура достигла минимум 74°C в самой толстой части.",
      conservativeAlternative:
        "Проколите самую толстую часть: мясо должно быть полностью матово-белым без розовых или студенистых участков, а сок должен быть прозрачным.",
    },
    de: {
      ruleTitle: "USDA-Biologisches Minimum: Geflügel 74°C (165°F)",
      verificationPrompt:
        "Bestätigen Sie, dass die Kerntemperatur an der dicksten Stelle mindestens 74°C erreicht hat.",
      conservativeAlternative:
        "Tiefste Stelle einstechen: Fleisch muss durchgehend mattweiß sein (keine rosa Stellen) und der austretende Fleischsaft muss vollkommen klar sein.",
    },
  },
  mince: {
    en: {
      ruleTitle: "USDA Biological Minimum: Ground Meats 71°C (160°F)",
      verificationPrompt: "Confirm ground meat mixture has reached at least 71°C (160°F).",
      conservativeAlternative:
        "Crumble vigorously over medium-high heat: zero pink flecks in center and bubbling juices are completely clear after 6–8 minutes.",
    },
    ru: {
      ruleTitle: "Биологический минимум USDA: фарш 71°C (160°F)",
      verificationPrompt: "Убедитесь, что мясной фарш прогрелся минимум до 71°C.",
      conservativeAlternative:
        "Тщательно перемешивайте на средне-сильном огне: в центре нет розовых комочков, а кипящий сок абсолютно прозрачный.",
    },
    de: {
      ruleTitle: "USDA-Biologisches Minimum: Hackfleisch 71°C (160°F)",
      verificationPrompt: "Bestätigen Sie, dass das Hackfleisch mindestens 71°C erreicht hat.",
      conservativeAlternative:
        "Bei mittlerer bis starker Hitze kräftig zerkleinern: keine rosa Stellen mehr und der kochende Saft ist vollkommen klar.",
    },
  },
  ground_meat: {
    en: {
      ruleTitle: "USDA Biological Minimum: Ground Meats 71°C (160°F)",
      verificationPrompt: "Confirm ground meat mixture has reached at least 71°C (160°F).",
      conservativeAlternative:
        "Crumble vigorously over medium-high heat: zero pink flecks in center and bubbling juices are completely clear after 6–8 minutes.",
    },
    ru: {
      ruleTitle: "Биологический минимум USDA: фарш 71°C (160°F)",
      verificationPrompt: "Убедитесь, что мясной фарш прогрелся минимум до 71°C.",
      conservativeAlternative:
        "Тщательно перемешивайте на средне-сильном огне: в центре нет розовых комочков, а кипящий сок абсолютно прозрачный.",
    },
    de: {
      ruleTitle: "USDA-Biologisches Minimum: Hackfleisch 71°C (160°F)",
      verificationPrompt: "Bestätigen Sie, dass das Hackfleisch mindestens 71°C erreicht hat.",
      conservativeAlternative:
        "Bei mittlerer bis starker Hitze kräftig zerkleinern: keine rosa Stellen mehr und der kochende Saft ist vollkommen klar.",
    },
  },
  seafood: {
    en: {
      ruleTitle: "USDA Biological Minimum: Fish & Seafood 63°C (145°F)",
      verificationPrompt: "Confirm fish internal temperature has reached at least 63°C (145°F).",
      conservativeAlternative:
        "Fish flakes easily with a fork and is opaque throughout (3–4 min per side); shrimp are pearlescent pink and curved into a firm 'C' shape.",
    },
    ru: {
      ruleTitle: "Биологический минимум USDA: рыба и морепродукты 63°C (145°F)",
      verificationPrompt: "Убедитесь, что внутренняя температура рыбы достигла минимум 63°C.",
      conservativeAlternative:
        "Рыба легко расслаивается вилкой и непрозрачна внутри; креветки розовые и свернулись в плотную форму «С».",
    },
    de: {
      ruleTitle: "USDA-Biologisches Minimum: Fisch & Meeresfrüchte 63°C (145°F)",
      verificationPrompt:
        "Bestätigen Sie, dass die Kerntemperatur des Fischs mindestens 63°C erreicht hat.",
      conservativeAlternative:
        "Fisch lässt sich leicht mit der Gabel zerteilen und ist undurchsichtig; Garnelen sind rosa und fest in C-Form gekrümmt.",
    },
  },
  fish: {
    en: {
      ruleTitle: "USDA Biological Minimum: Fish & Seafood 63°C (145°F)",
      verificationPrompt: "Confirm fish internal temperature has reached at least 63°C (145°F).",
      conservativeAlternative:
        "Fish flakes easily with a fork and is opaque throughout (3–4 min per side); shrimp are pearlescent pink and curved into a firm 'C' shape.",
    },
    ru: {
      ruleTitle: "Биологический минимум USDA: рыба и морепродукты 63°C (145°F)",
      verificationPrompt: "Убедитесь, что внутренняя температура рыбы достигла минимум 63°C.",
      conservativeAlternative:
        "Рыба легко расслаивается вилкой и непрозрачна внутри; креветки розовые и свернулись в плотную форму «С».",
    },
    de: {
      ruleTitle: "USDA-Biologisches Minimum: Fisch & Meeresfrüchte 63°C (145°F)",
      verificationPrompt:
        "Bestätigen Sie, dass die Kerntemperatur des Fischs mindestens 63°C erreicht hat.",
      conservativeAlternative:
        "Fisch lässt sich leicht mit der Gabel zerteilen und ist undurchsichtig; Garnelen sind rosa und fest in C-Form gekrümmt.",
    },
  },
  egg: {
    en: {
      ruleTitle: "USDA Biological Minimum: Egg Dishes 71°C (160°F)",
      verificationPrompt:
        "Confirm egg mixture reaches at least 71°C (160°F) or is fully set and firm.",
      conservativeAlternative:
        "Cook until yolks and whites are completely set and firm throughout, or hold emulsion gently over low heat for at least 3 minutes.",
    },
    ru: {
      ruleTitle: "Биологический минимум USDA: блюда из яиц 71°C (160°F)",
      verificationPrompt:
        "Убедитесь, что яичная смесь прогрелась до 71°C или полностью схватилась.",
      conservativeAlternative:
        "Готовьте, пока желтки и белки полностью не схватятся, или аккуратно прогревайте смесь на слабом огне не менее 3 минут.",
    },
    de: {
      ruleTitle: "USDA-Biologisches Minimum: Eierspeisen 71°C (160°F)",
      verificationPrompt:
        "Bestätigen Sie, dass die Eiermischung mindestens 71°C erreicht hat oder vollständig gestockt ist.",
      conservativeAlternative:
        "Kochen, bis Eigelb und Eiweiß vollkommen gestockt sind, oder die Masse mindestens 3 Minuten sanft bei schwacher Hitze rühren.",
    },
  },
  pork: {
    en: {
      ruleTitle: "USDA Biological Minimum: Pork 63°C (145°F) + 3 min Rest",
      verificationPrompt:
        "Confirm internal temperature reaches 63°C (145°F) followed by mandatory 3-minute covered rest.",
      conservativeAlternative:
        "Cook until juices run faintly clear to pale pink, then remove from heat and rest covered for 3 full minutes allowing carryover pasteurization.",
    },
    ru: {
      ruleTitle: "Биологический минимум USDA: свинина 63°C (145°F) + 3 мин отдыха",
      verificationPrompt:
        "Убедитесь, что внутренняя температура достигла 63°C, затем дайте мясу отдохнуть 3 минуты под крышкой.",
      conservativeAlternative:
        "Готовьте, пока сок не станет прозрачным или бледно-розовым, затем снимите с огня и оставьте под крышкой на 3 минуты.",
    },
    de: {
      ruleTitle: "USDA-Biologisches Minimum: Schweinefleisch 63°C (145°F) + 3 Min. Ruhezeit",
      verificationPrompt:
        "Bestätigen Sie 63°C Kerntemperatur, gefolgt von einer 3-minütigen abgedeckten Ruhephase.",
      conservativeAlternative:
        "Garen, bis der Saft klar bis blassrosa ist, dann von der Hitze nehmen und 3 Minuten abgedeckt ruhen lassen.",
    },
  },
  red_meat: {
    en: {
      ruleTitle: "USDA Biological Minimum: Whole Cuts 63°C (145°F) + 3 min Rest",
      verificationPrompt:
        "Confirm internal temperature reaches 63°C (145°F) followed by mandatory 3-minute covered rest.",
      conservativeAlternative:
        "Sear firmly on both sides until warm steam rises, then rest covered 3 minutes off heat before slicing.",
    },
    ru: {
      ruleTitle: "Биологический минимум USDA: цельные куски мяса 63°C (145°F) + 3 мин отдыха",
      verificationPrompt:
        "Убедитесь, что внутренняя температура достигла 63°C, затем дайте мясу отдохнуть 3 минуты под крышкой.",
      conservativeAlternative:
        "Хорошо обжарьте с обеих сторон до появления горячего пара, затем снимите с огня и оставьте под крышкой на 3 минуты перед нарезкой.",
    },
    de: {
      ruleTitle: "USDA-Biologisches Minimum: Ganze Fleischstücke 63°C (145°F) + 3 Min. Ruhezeit",
      verificationPrompt:
        "Bestätigen Sie 63°C Kerntemperatur, gefolgt von 3 Minuten abgedeckter Ruhephase.",
      conservativeAlternative:
        "Auf beiden Seiten scharf anbraten, dann vor dem Aufschneiden 3 Minuten abgedeckt ruhen lassen.",
    },
  },
  cross_contamination: {
    en: {
      ruleTitle: "Food Safety Gate: Sanitize Raw Protein Tools",
      verificationPrompt:
        "Wash hands, cutting board, knives, and tongs with hot soapy water before touching cooked food or ready-to-eat garnishes.",
      conservativeAlternative:
        "Swap to a fresh clean plate and clean utensil before removing cooked food from the pan.",
    },
    ru: {
      ruleTitle: "Контроль безопасности: дезинфекция приборов после сырого белка",
      verificationPrompt:
        "Вымойте руки, разделочную доску, ножи и щипцы горячей водой с мылом перед контактом с готовой едой.",
      conservativeAlternative:
        "Возьмите чистую тарелку и чистые приборы перед выкладыванием готового блюда из сковороды.",
    },
    de: {
      ruleTitle: "Sicherheitskontrolle: Utensilien nach rohem Protein reinigen",
      verificationPrompt:
        "Hände, Schneidebrett, Messer und Zangen gründlich mit heißem Seifenwasser waschen, bevor fertige Speisen berührt werden.",
      conservativeAlternative:
        "Vor dem Herausnehmen der Speise aus der Pfanne auf einen sauberen Teller und sauberes Besteck wechseln.",
    },
  },
};

function resolveHazardKey(safetyGate?: SafetyGate | null): string {
  if (!safetyGate) return "poultry";
  if (safetyGate.hazard === "raw_poultry") return "poultry";
  if (safetyGate.hazard && SAFETY_GATE_TRANSLATIONS[safetyGate.hazard]) {
    return safetyGate.hazard;
  }
  const title = (safetyGate.ruleTitle || "").toLowerCase();
  if (
    title.includes("poultry") ||
    title.includes("птиц") ||
    title.includes("geflügel") ||
    title.includes("chicken")
  )
    return "poultry";
  if (
    title.includes("ground") ||
    title.includes("mince") ||
    title.includes("фарш") ||
    title.includes("hackfleisch")
  )
    return "mince";
  if (
    title.includes("fish") ||
    title.includes("seafood") ||
    title.includes("рыб") ||
    title.includes("морепродукт") ||
    title.includes("fisch")
  )
    return "seafood";
  if (title.includes("egg") || title.includes("яйц") || title.includes("eier")) return "egg";
  if (title.includes("pork") || title.includes("свинин") || title.includes("schwein"))
    return "pork";
  if (
    title.includes("whole cut") ||
    title.includes("цельн") ||
    title.includes("red meat") ||
    title.includes("beef") ||
    title.includes("говядин") ||
    title.includes("fleisch")
  )
    return "red_meat";
  if (
    title.includes("sanitize") ||
    title.includes("cross") ||
    title.includes("дезинфекц") ||
    title.includes("чист")
  )
    return "cross_contamination";
  return "poultry";
}

export function getLocalizedSafetyRuleTitle(
  safetyGate?: SafetyGate | null,
  lang: AppLanguage = "en",
): string {
  if (!safetyGate) return "";
  const key = resolveHazardKey(safetyGate);
  const entry = SAFETY_GATE_TRANSLATIONS[key]?.[lang] || SAFETY_GATE_TRANSLATIONS[key]?.en;
  if (entry) {
    return entry.ruleTitle.replace(/^Food Safety Gate:\s*/i, "");
  }
  return safetyGate.ruleTitle.replace(/^Food Safety Gate:\s*/i, "");
}

export function getLocalizedSafetyPrompt(
  safetyGate?: SafetyGate | null,
  lang: AppLanguage = "en",
): string {
  if (!safetyGate) return "";
  const key = resolveHazardKey(safetyGate);
  const entry = SAFETY_GATE_TRANSLATIONS[key]?.[lang] || SAFETY_GATE_TRANSLATIONS[key]?.en;
  return entry ? entry.verificationPrompt : safetyGate.verificationPrompt;
}

export function getLocalizedConservativeAlternative(
  safetyGate?: SafetyGate | null,
  lang: AppLanguage = "en",
): string {
  if (!safetyGate) return "";
  const key = resolveHazardKey(safetyGate);
  const entry = SAFETY_GATE_TRANSLATIONS[key]?.[lang] || SAFETY_GATE_TRANSLATIONS[key]?.en;
  return entry ? entry.conservativeAlternative : safetyGate.conservativeAlternative || "";
}

export function getLocalizedSafetyCheckRule(ruleText?: string, lang: AppLanguage = "en"): string {
  if (!ruleText) return "";
  if (lang === "en") return ruleText;
  const lower = ruleText.toLowerCase();
  if (
    lower.includes("juices run clear") ||
    lower.includes("сок полностью прозрачен") ||
    lower.includes("fleischsaft")
  ) {
    return lang === "ru"
      ? "Убедитесь, что мясной сок полностью прозрачен."
      : "Sicherstellen, dass der austretende Fleischsaft vollkommen klar ist.";
  }
  if (
    lower.includes("fully opaque") ||
    lower.includes("матовым внутри") ||
    lower.includes("undurchsichtig")
  ) {
    return lang === "ru"
      ? "Мясо должно быть полностью матовым внутри."
      : "Das Fleisch muss innen vollkommen undurchsichtig sein.";
  }
  return ruleText;
}
