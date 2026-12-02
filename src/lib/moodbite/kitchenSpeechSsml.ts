/**
 * SSML Culinary Scripting & Spoken Text Normalization
 */
import type { CookingStep } from "./types";
import { getActiveLanguage, type AppLanguage } from "@/lib/i18n";

function escapeXml(unsafe: string): string {
  return unsafe
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Sanitizes instruction text for natural, audible speech.
 * Strips markdown asterisks, expands shorthand culinary units, and normalizes fractions.
 */
export function cleanTextForSpeech(text: string, lang: AppLanguage = "en"): string {
  if (!text) return "";

  let cleaned = text
    // Strip markdown bold / italic markers
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/_(.*?)_/g, "$1");

  if (lang === "ru") {
    cleaned = cleaned
      .replace(/(?:^|[^\p{L}\p{N}])1\/2(?=$|[^\p{L}\p{N}])/gu, (m) => m.replace("1/2", "половина"))
      .replace(/(?:^|[^\p{L}\p{N}])1\/4(?=$|[^\p{L}\p{N}])/gu, (m) => m.replace("1/4", "четверть"))
      .replace(/(?:^|[^\p{L}\p{N}])3\/4(?=$|[^\p{L}\p{N}])/gu, (m) =>
        m.replace("3/4", "три четверти"),
      )
      .replace(/(?:^|[^\p{L}\p{N}])1\/3(?=$|[^\p{L}\p{N}])/gu, (m) =>
        m.replace("1/3", "одна треть"),
      )
      .replace(/(?:^|[^\p{L}\p{N}])2\/3(?=$|[^\p{L}\p{N}])/gu, (m) => m.replace("2/3", "две трети"))
      .replace(
        /(^|[^\p{L}\p{N}])(?:ст\.?\s*л\.?|tbsp|tbsps)(?=$|[^\p{L}\p{N}])/giu,
        "$1столовых ложек",
      )
      .replace(/(^|[^\p{L}\p{N}])(?:ч\.?\s*л\.?|tsp|tsps)(?=$|[^\p{L}\p{N}])/giu, "$1чайных ложек")
      .replace(/(\d+)\s*(?:кг|kg)\.?(?=$|[^\p{L}\p{N}])/giu, "$1 килограмм")
      .replace(/(\d+)\s*(?:г|гр|g)\.?(?=$|[^\p{L}\p{N}])/giu, "$1 грамм")
      .replace(/(\d+)\s*(?:мл|ml)\.?(?=$|[^\p{L}\p{N}])/giu, "$1 миллилитров")
      .replace(/(\d+)\s*(?:л|l)\.?(?=$|[^\p{L}\p{N}])/giu, "$1 литр")
      .replace(/(\d+)\s*(?:мин|min)\.?(?=$|[^\p{L}\p{N}])/giu, "$1 минут")
      .replace(/(\d+)\s*(?:сек|с|sec|s)\.?(?=$|[^\p{L}\p{N}])/giu, "$1 секунд")
      .replace(/(\d+)\s*(?:шт|pcs)\.?(?=$|[^\p{L}\p{N}])/giu, "$1 штук");
  } else if (lang === "de") {
    cleaned = cleaned
      .replace(/(?:^|[^\p{L}\p{N}])1\/2(?=$|[^\p{L}\p{N}])/gu, (m) => m.replace("1/2", "ein halb"))
      .replace(/(?:^|[^\p{L}\p{N}])1\/4(?=$|[^\p{L}\p{N}])/gu, (m) =>
        m.replace("1/4", "ein Viertel"),
      )
      .replace(/(?:^|[^\p{L}\p{N}])3\/4(?=$|[^\p{L}\p{N}])/gu, (m) =>
        m.replace("3/4", "drei Viertel"),
      )
      .replace(/(?:^|[^\p{L}\p{N}])1\/3(?=$|[^\p{L}\p{N}])/gu, (m) =>
        m.replace("1/3", "ein Drittel"),
      )
      .replace(/(?:^|[^\p{L}\p{N}])2\/3(?=$|[^\p{L}\p{N}])/gu, (m) =>
        m.replace("2/3", "zwei Drittel"),
      )
      .replace(/(^|[^\p{L}\p{N}])(?:EL|tbsp|tbsps)(?=$|[^\p{L}\p{N}])/gu, "$1Esslöffel")
      .replace(/(^|[^\p{L}\p{N}])(?:TL|tsp|tsps)(?=$|[^\p{L}\p{N}])/gu, "$1Teelöffel")
      .replace(/(\d+)\s*kg(?=$|[^\p{L}\p{N}])/giu, "$1 Kilogramm")
      .replace(/(\d+)\s*g(?=$|[^\p{L}\p{N}])/giu, "$1 Gramm")
      .replace(/(\d+)\s*ml(?=$|[^\p{L}\p{N}])/giu, "$1 Milliliter")
      .replace(/(\d+)\s*l(?=$|[^\p{L}\p{N}])/giu, "$1 Liter")
      .replace(/(\d+)\s*Min\.?(?=$|[^\p{L}\p{N}])/giu, "$1 Minuten")
      .replace(/(\d+)\s*(?:Sek\.?|sec|s)(?=$|[^\p{L}\p{N}])/giu, "$1 Sekunden")
      .replace(/(\d+)\s*Stk\.?(?=$|[^\p{L}\p{N}])/giu, "$1 Stück");
  } else {
    cleaned = cleaned
      // Expand fractions
      .replace(/\b1\/2\b/g, "half")
      .replace(/\b1\/4\b/g, "one quarter")
      .replace(/\b3\/4\b/g, "three quarters")
      .replace(/\b1\/3\b/g, "one third")
      .replace(/\b2\/3\b/g, "two thirds")
      // Expand shorthand cooking units
      .replace(/\b(tbsp|tbsps)\b/gi, "tablespoons")
      .replace(/\b(tsp|tsps)\b/gi, "teaspoons")
      .replace(/\b(oz)\b/gi, "ounces")
      .replace(/\b(ml)\b/gi, "milliliters")
      .replace(/(\d+)\s*g\b/gi, "$1 grams")
      .replace(/(\d+)\s*kg\b/gi, "$1 kilograms")
      .replace(/(\d+)\s*min\b/gi, "$1 minutes")
      .replace(/(\d+)\s*s\b/gi, "$1 seconds");
  }

  // Clean up multiple spaces
  return cleaned.replace(/\s+/g, " ").trim();
}

export function getSpokenCueLabel(cueType?: string, text?: string, lang?: AppLanguage): string {
  const activeLang = lang || getActiveLanguage();
  const lower = (text || "").toLowerCase();
  if (
    cueType === "smell" ||
    cueType === "aroma" ||
    /\b(aroma|scent|smell|fragrant|fragrance|aromatic|perfume|аромат|запах|duft|geruch)\b/.test(
      lower,
    )
  ) {
    if (activeLang === "ru") return "Ориентир по аромату";
    if (activeLang === "de") return "Duft-Hinweis";
    return "Aroma cue";
  }
  if (
    cueType === "sound" ||
    cueType === "acoustic" ||
    /\b(sizzle|sizzling|crackle|bubbling|hiss|popping|whisper|шипение|шкворчание|кипение|brutzeln|köcheln)\b/.test(
      lower,
    )
  ) {
    if (activeLang === "ru") return "Ориентир по звуку";
    if (activeLang === "de") return "Klang-Hinweis";
    return "Sound cue";
  }
  if (
    cueType === "touch" ||
    cueType === "tactile" ||
    /\b(viscosity|texture|tender|firm|crisp|silky|thickened|resistance|текстура|мягк|упруг|хруст|konsistenz|zart|knusprig)\b/.test(
      lower,
    )
  ) {
    if (activeLang === "ru") return "Ориентир по текстуре";
    if (activeLang === "de") return "Textur-Hinweis";
    return "Texture cue";
  }
  if (activeLang === "ru") return "Визуальный ориентир";
  if (activeLang === "de") return "Optischer Hinweis";
  return "Visual cue";
}

function formatLocalizedTimerPhrase(
  timerSeconds: number,
  lang: AppLanguage,
): { phrase: string; sentence: (wrapped: string) => string } {
  const mins = Math.floor(timerSeconds / 60);
  const secs = timerSeconds % 60;
  if (lang === "ru") {
    let phrase = "";
    if (mins > 0 && secs > 0) {
      phrase = `${mins} мин и ${secs} сек`;
    } else if (mins > 0) {
      phrase = `${mins} мин`;
    } else {
      phrase = `${secs} сек`;
    }
    return {
      phrase,
      sentence: (w) => `Таймер установлен на ${w}.`,
    };
  }
  if (lang === "de") {
    let phrase = "";
    if (mins > 0 && secs > 0) {
      phrase = `${mins} Minute${mins === 1 ? "" : "n"} und ${secs} Sekunden`;
    } else if (mins > 0) {
      phrase = `${mins} Minute${mins === 1 ? "" : "n"}`;
    } else {
      phrase = `${secs} Sekunden`;
    }
    return {
      phrase,
      sentence: (w) => `Timer ist auf ${w} eingestellt.`,
    };
  }
  let phrase = "";
  if (mins > 0 && secs > 0) {
    phrase = `${mins} minute${mins === 1 ? "" : "s"} and ${secs} seconds`;
  } else if (mins > 0) {
    phrase = `${mins} minute${mins === 1 ? "" : "s"}`;
  } else {
    phrase = `${secs} seconds`;
  }
  return {
    phrase,
    sentence: (w) => `Timer is set for ${w}.`,
  };
}

/**
 * Formats a CookingStep into rich SSML for studio speech engines.
 * Injects 400ms culinary pacing breaks between sections and moderate emphasis
 * on sensory cues and timers.
 */
export function formatStepSsml(
  step: CookingStep,
  stepIndex: number,
  totalSteps: number,
  options?: { narrateSensoryCues?: boolean; lang?: AppLanguage },
): string {
  const activeLang = options?.lang || getActiveLanguage();
  const sections: string[] = [];

  // 1. Step intro
  if (activeLang === "ru") {
    sections.push(`Шаг ${stepIndex + 1} из ${totalSteps}.`);
  } else if (activeLang === "de") {
    sections.push(`Schritt ${stepIndex + 1} von ${totalSteps}.`);
  } else {
    sections.push(`Step ${stepIndex + 1} of ${totalSteps}.`);
  }

  // 2. Main instruction
  const cleanInstruction = cleanTextForSpeech(step.instruction, activeLang);
  if (cleanInstruction) {
    sections.push(escapeXml(cleanInstruction));
  }

  // 3. Sensory cue with moderate emphasis (defaults to true if options omitted)
  const shouldNarrateSensory = options?.narrateSensoryCues ?? true;
  if (shouldNarrateSensory && step.sensoryCue?.cueText) {
    const cueLabel = getSpokenCueLabel(step.sensoryCue.type, step.sensoryCue.cueText, activeLang);
    const cleanCue = escapeXml(cleanTextForSpeech(step.sensoryCue.cueText, activeLang));
    sections.push(`${cueLabel}: <emphasis level="moderate">${cleanCue}</emphasis>.`);
  }

  // 4. Timer mention with moderate emphasis
  if (typeof step.timerSeconds === "number" && step.timerSeconds > 0) {
    const tInfo = formatLocalizedTimerPhrase(step.timerSeconds, activeLang);
    sections.push(tInfo.sentence(`<emphasis level="moderate">${tInfo.phrase}</emphasis>`));
  }

  const inner = sections.join('<break time="400ms"/>\n');
  return `<speak>\n${inner}\n</speak>`;
}

/**
 * Strips SSML markup to plain readable text for native Web Speech API fallback.
 */
export function stripSsml(ssml: string): string {
  if (!ssml) return "";
  return ssml
    .replace(/<speak[^>]*>/gi, "")
    .replace(/<\/speak>/gi, "")
    .replace(/<break[^>]*\/>/gi, " ")
    .replace(/<break[^>]*>/gi, " ")
    .replace(/<\/break>/gi, "")
    .replace(/<emphasis[^>]*>([\s\S]*?)<\/emphasis>/gi, "$1")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Formats a CookingStep into a clean, spoken plain-text script.
 * Preserved for full backward compatibility with legacy tests and fallback mode.
 */
export function formatStepScript(
  step: CookingStep,
  stepIndex: number,
  totalSteps: number,
  options?: { narrateSensoryCues?: boolean; lang?: AppLanguage },
): string {
  const activeLang = options?.lang || getActiveLanguage();
  const parts: string[] = [];

  if (activeLang === "ru") {
    parts.push(`Шаг ${stepIndex + 1} из ${totalSteps}.`);
  } else if (activeLang === "de") {
    parts.push(`Schritt ${stepIndex + 1} von ${totalSteps}.`);
  } else {
    parts.push(`Step ${stepIndex + 1} of ${totalSteps}.`);
  }

  const cleanedInstruction = cleanTextForSpeech(step.instruction, activeLang);
  if (cleanedInstruction) {
    parts.push(cleanedInstruction);
  }

  const shouldNarrateSensory = options?.narrateSensoryCues ?? true;
  if (shouldNarrateSensory && step.sensoryCue?.cueText) {
    const cueLabel = getSpokenCueLabel(step.sensoryCue.type, step.sensoryCue.cueText, activeLang);
    const cleanedCue = cleanTextForSpeech(step.sensoryCue.cueText, activeLang);
    parts.push(`${cueLabel}: ${cleanedCue}.`);
  }

  if (typeof step.timerSeconds === "number" && step.timerSeconds > 0) {
    const tInfo = formatLocalizedTimerPhrase(step.timerSeconds, activeLang);
    parts.push(tInfo.sentence(tInfo.phrase));
  }

  return parts.join(" ");
}
