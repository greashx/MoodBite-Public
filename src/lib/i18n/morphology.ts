import { INGREDIENT_TRANSLATIONS, type LocalizedTerm } from "./dictionaryIngredients";
import type { AppLanguage } from "./types";

/**
 * MoodBite Engine 4.0 — Wave 5.1:
 * Lightweight Multilingual Culinary Morphology (EN / RU / DE)
 *
 * Provides case inflection for Russian ("обсушите **куриную грудку**", "с **солью**")
 * and gender-aware article/preposition agreement for German ("mit dem **Knoblauch**"),
 * backed by explicit high-frequency hints on `LocalizedTerm` and deterministic suffix rules.
 */

export type RuCase = "nom" | "acc" | "gen" | "ins";
export type DeGender = "m" | "f" | "n" | "pl";

const REVERSE_LOOKUP = new Map<string, { canonical: string; term: LocalizedTerm }>();
for (const [key, term] of Object.entries(INGREDIENT_TRANSLATIONS)) {
  REVERSE_LOOKUP.set(key.toLowerCase(), { canonical: key, term });
  REVERSE_LOOKUP.set(term.en.toLowerCase(), { canonical: key, term });
  REVERSE_LOOKUP.set(term.ru.toLowerCase(), { canonical: key, term });
  REVERSE_LOOKUP.set(term.de.toLowerCase(), { canonical: key, term });
  for (const a of term.aliasesRu ?? []) {
    REVERSE_LOOKUP.set(a.toLowerCase(), { canonical: key, term });
  }
  for (const a of term.aliasesDe ?? []) {
    REVERSE_LOOKUP.set(a.toLowerCase(), { canonical: key, term });
  }
}

export function lookupLocalizedTerm(
  rawName: string,
): { canonical: string; term: LocalizedTerm } | null {
  const cleaned = (rawName || "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .trim()
    .toLowerCase();
  if (!cleaned) return null;
  const direct = REVERSE_LOOKUP.get(cleaned);
  if (direct) return direct;

  // Strip common qualifiers ("fresh ", "canned ") for lookup fallback
  const stripped = cleaned.replace(/^(?:fresh|raw|organic|cooked|canned|dried)\s+/i, "").trim();
  return REVERSE_LOOKUP.get(stripped) ?? null;
}

export function translateCanonicalTerm(rawName: string, lang: AppLanguage): string {
  const match = lookupLocalizedTerm(rawName);
  if (match) {
    return match.term[lang] || match.term.en || rawName;
  }
  return rawName;
}

function inflectSingleRuWord(word: string, targetCase: RuCase): string {
  if (targetCase === "nom" || !word) return word;
  const lower = word.toLowerCase();

  // Adjectives ending in -ая / -яя / -ое / -ый / -ой / -ий (simple common culinary agreement)
  if (lower.endsWith("ая")) {
    const stem = word.slice(0, -2);
    if (targetCase === "acc") return `${stem}ую`;
    if (targetCase === "gen" || targetCase === "ins") return `${stem}ой`;
  }
  if (lower.endsWith("яя")) {
    const stem = word.slice(0, -2);
    if (targetCase === "acc") return `${stem}юю`;
    if (targetCase === "gen" || targetCase === "ins") return `${stem}ей`;
  }
  if (lower.endsWith("ое")) {
    const stem = word.slice(0, -2);
    if (targetCase === "gen") return `${stem}ого`;
    if (targetCase === "ins") return `${stem}ым`;
    return word;
  }
  if (lower.endsWith("ый") || lower.endsWith("ой")) {
    const stem = word.slice(0, -2);
    if (targetCase === "gen") return `${stem}ого`;
    if (targetCase === "ins") return `${stem}ым`;
    return word;
  }
  if (lower.endsWith("ий")) {
    const stem = word.slice(0, -2);
    if (targetCase === "gen") return `${stem}его`;
    if (targetCase === "ins") return `${stem}им`;
    return word;
  }

  // Plural -ы / -и nouns (tomatы, грибы) usually remain identical in inanimate acc
  if (lower.endsWith("ы") || lower.endsWith("и")) {
    if (targetCase === "ins")
      return lower.endsWith("ы") ? `${word.slice(0, -1)}ами` : `${word.slice(0, -1)}ями`;
    if (targetCase === "gen") return word.slice(0, -1);
    return word;
  }

  // Feminine -а / -я nouns
  if (lower.endsWith("а")) {
    const stem = word.slice(0, -1);
    if (targetCase === "acc") return `${stem}у`;
    if (targetCase === "gen") return `${stem}${/[гкхжчшщ]$/.test(stem.toLowerCase()) ? "и" : "ы"}`;
    if (targetCase === "ins") return `${stem}ой`;
  }
  if (lower.endsWith("я")) {
    const stem = word.slice(0, -1);
    if (targetCase === "acc") return `${stem}ю`;
    if (targetCase === "gen") return `${stem}и`;
    if (targetCase === "ins") return `${stem}ей`;
  }

  // Feminine ь nouns like соль -> соли / солью
  if (lower === "соль" || lower === "фасоль" || lower === "говядина") {
    if (lower === "соль") {
      if (targetCase === "gen") return `${word.slice(0, -1)}и`;
      if (targetCase === "ins") return `${word}ю`;
    }
  }

  // Neuter -о / -е nouns (масло, филе -> invariant)
  if (lower.endsWith("о")) {
    const stem = word.slice(0, -1);
    if (targetCase === "gen") return `${stem}а`;
    if (targetCase === "ins") return `${stem}ом`;
    return word;
  }

  // Consonant-ending masculine inanimate nouns (чеснок, лук, рис, перец, лимон)
  if (/[бвгджзйклмнпрстфхцчшщ]$/.test(lower)) {
    if (targetCase === "gen") return `${word}а`;
    if (targetCase === "ins") return `${word}ом`;
    return word;
  }

  return word;
}

/**
 * Inflects a Russian culinary ingredient phrase cleanly into the requested grammatical case.
 */
export function inflectRu(rawName: string, targetCase: RuCase = "nom"): string {
  const match = lookupLocalizedTerm(rawName);
  const base = match ? match.term.ru : rawName;
  if (targetCase === "nom") return base;

  if (match) {
    if (targetCase === "acc" && match.term.ruAcc) return match.term.ruAcc;
    if (targetCase === "gen" && match.term.ruGen) return match.term.ruGen;
    if (targetCase === "ins" && match.term.ruIns) return match.term.ruIns;
  }

  // Multi-word fallback: keep prepositional tails ("без кости", "с зеленью") uninflected
  const words = base.split(/\s+/);
  if (words.length <= 2) {
    const prepIdx = words.findIndex((w) => /^(?:в|с|со|и|на|для|из|от|по)$/i.test(w));
    if (prepIdx === -1) {
      return words.map((w) => inflectSingleRuWord(w, targetCase)).join(" ");
    }
  }
  return base;
}

/**
 * Formats a German ingredient with optional definite article when natural,
 * defaulting to bare bolded culinary noun style matching recipe instructions.
 */
export function formatDeNoun(rawName: string): string {
  return translateCanonicalTerm(rawName, "de");
}

export function inferDeGender(rawName: string): DeGender {
  const match = lookupLocalizedTerm(rawName);
  if (match?.term.deGender) return match.term.deGender;
  const de = (match ? match.term.de : rawName).toLowerCase();
  if (
    de.endsWith("en") ||
    de.endsWith("n") ||
    (de.endsWith("er") && /tomaten|zwiebeln|bohnen|nudeln|kartoffeln/i.test(de))
  ) {
    return "pl";
  }
  if (
    de.endsWith("ung") ||
    de.endsWith("keit") ||
    de.endsWith("brust") ||
    de.endsWith("sauce") ||
    de.endsWith("milch")
  ) {
    return "f";
  }
  if (
    de.endsWith("öl") ||
    de.endsWith("fleisch") ||
    de.endsWith("ei") ||
    de.endsWith("wasser") ||
    de.endsWith("brot")
  ) {
    return "n";
  }
  return "m";
}

/**
 * Joins an array of ingredients wrapped in Markdown bold (`**...**`)
 * using locale-natural conjunctions ("and", "и", "und") and morphological cases.
 */
export function formatLocalizedBoldList(
  rawNames: string[],
  lang: AppLanguage,
  ruCase: RuCase = "nom",
): string {
  const unique: string[] = [];
  const seen = new Set<string>();
  for (const name of rawNames) {
    if (!name) continue;
    const translated =
      lang === "ru"
        ? inflectRu(name, ruCase)
        : lang === "de"
          ? formatDeNoun(name)
          : translateCanonicalTerm(name, "en");
    const norm = translated.toLowerCase();
    if (!seen.has(norm)) {
      seen.add(norm);
      unique.push(translated);
    }
  }

  if (unique.length === 0) return "";
  if (unique.length === 1) return `**${unique[0]}**`;

  const conj = lang === "ru" ? "и" : lang === "de" ? "und" : "and";
  if (unique.length === 2) {
    return `**${unique[0]}** ${conj} **${unique[1]}**`;
  }
  const head = unique
    .slice(0, -1)
    .map((u) => `**${u}**`)
    .join(", ");
  return lang === "en"
    ? `${head}, ${conj} **${unique[unique.length - 1]}**`
    : `${head} ${conj} **${unique[unique.length - 1]}**`;
}
