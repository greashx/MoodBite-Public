import React from "react";
import { Clock } from "lucide-react";
import { InteractiveMeasurement } from "@/components/moodbite/InteractiveMeasurement";

import type { VerifiedIngredient } from "@/lib/moodbite/types";

export interface ParsedStepInstruction {
  phaseKicker: string | null;
  body: string;
  stepIngredients: string[];
  stepTimers: string[];
}

export type KnownIngredient =
  string | VerifiedIngredient | { name?: string; amount?: string; [key: string]: unknown };

export interface FormattedInstructionOptions {
  showKicker?: boolean;
  onSelectTimer?: (seconds: number) => void;
  ingredients?: KnownIngredient[];
}

/**
 * Parses timer duration string (e.g., "5-7 minutes", "10-12 minutes", "90 seconds") into seconds.
 * For ranges like "5-7 minutes", defaults to the initial checkpoint (5 minutes).
 */
export function parseTimerDurationSeconds(raw: string): number {
  if (!raw) return 60;
  const match = raw.match(
    /(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?\s*(min|minute|sec|second|hour)s?/i,
  );
  if (!match || !match[1]) return 60;
  const start = parseFloat(match[1]);
  const unit = (match[3] || "min").toLowerCase();
  if (unit.startsWith("hour")) return Math.round(start * 3600);
  if (unit.startsWith("sec")) return Math.round(start);
  return Math.round(start * 60);
}

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function cleanExtractedIngredient(raw: string, isKnownIngredient: boolean = false): string {
  let cleaned = raw
    .trim()
    .replace(/^[,.:;?!\s]+|[,.:;?!\s]+$/g, "")
    .trim();
  if (isKnownIngredient) {
    return cleaned;
  }
  // Strip trailing "to taste", "as needed", etc.
  cleaned = cleaned
    .replace(/\s+(?:to\s+taste|as\s+needed|if\s+desired|for\s+serving|for\s+garnish)\b.*$/i, "")
    .trim();
  // Cut off at stop phrases like "until ...", "then ...", "to the ...", "into the ...", "in the ...", "over the ..."
  cleaned = cleaned
    .replace(
      /\s+(?:then|until|while|before|after|to\s+the|into\s+the|in\s+the|over\s+the|with\s+the|from\s+the|on\s+the)\b.*$/i,
      "",
    )
    .trim();
  return cleaned;
}

const PURE_TECHNIQUE_REGEX =
  /^(?:heat|flame|medium-high heat|medium heat|low heat|high heat|medium-low heat|gentle simmer|rolling boil|simmer|boil|sear|sear undisturbed|stir|stirring|stirring constantly|golden|golden brown|crisp|crispy|tender|translucent|fragrant|warm|cold|hot|temperature|degrees|fond|to taste)$/i;
const TIMER_REGEX = /\b\d+(?:-\d+)?\s*(?:min|minute|sec|second|hour)s?\b/i;
const HAS_UNIT_REGEX = /\d+\s*(?:g|kg|oz|lb|tbsp|tsp|cup|ml|cl|can|pinch|clove|slice|piece)/i;

function isRelativeTimeOffset(fullText: string, matchStart: number, matchEnd: number): boolean {
  const suffix = fullText.slice(matchEnd);
  if (/^\s*(?:before|shy\s+of|prior\s+to|short\s+of|early)\b/i.test(suffix)) {
    return true;
  }
  const prefix = fullText.slice(0, matchStart);
  if (/\b(?:until|about)\s*$/i.test(prefix) && /^\s*(?:before|shy\s+of)\b/i.test(suffix)) {
    return true;
  }
  return false;
}

const CULINARY_BOUNDARY_PATTERN =
  "(?!and\\b|or\\b|then\\b|but\\b|plus\\b|to\\b|into\\b|onto\\b|in\\b|on\\b|at\\b|by\\b|from\\b|with\\b|without\\b|for\\b|until\\b|while\\b|before\\b|after\\b|over\\b|under\\b|off\\b|about\\b|across\\b|through\\b|between\\b|medium\\b|high\\b|low\\b|heat\\b|flame\\b|fire\\b|pan\\b|skillet\\b|pot\\b|saucepan\\b|wok\\b|bowl\\b|plate\\b|dish\\b|tray\\b|oven\\b|stovetop\\b|stove\\b|fridge\\b|refrigerator\\b|counter\\b|cook\\b|saut[eé]\\b|sear\\b|simmer\\b|boil\\b|bake\\b|roast\\b|fry\\b|stir\\b|stirring\\b|whisk\\b|whisking\\b|fold\\b|folding\\b|toss\\b|tossing\\b|pour\\b|pouring\\b|add\\b|adding\\b|drop\\b|transfer\\b|remove\\b|set\\b|let\\b|allow\\b|slowly\\b|carefully\\b|gently\\b|vigorously\\b|well\\b|evenly\\b|constantly\\b|occasionally\\b|frequently\\b|shimmering\\b|fragrant\\b|golden\\b|tender\\b|brown\\b|crisp\\b|crispy\\b|soft\\b|smooth\\b|hot\\b|warm\\b|cold\\b|cool\\b|taste\\b|aside\\b|ready\\b|serve\\b|serving\\b|garnish\\b)";
const FOOD_WORD_PATTERN = "(?:" + CULINARY_BOUNDARY_PATTERN + "[a-zA-Z-]+)";

// Regex for measurements with food names (including fractions like "1/4 tsp", "1 1/2 tbsp", etc.)
const MEASUREMENT_REGEX = new RegExp(
  "\\b((?:\\d+[-\\s]+\\d+\\/\\d+|\\d+\\/\\d+|[\\d]+[.,]?\\d*|[½¼¾⅓⅔⅛⅜⅝⅞]|\\d+\\s*[½¼¾⅓⅔⅛⅜⅝⅞])\\s*(?:-\\s*(?:\\d+(?:[.,]\\d+)?|\\d+\\/\\d+)\\s*)?(?:tbsp|tablespoons?|tsp|teaspoons?|cups?|g|grams?|kg|kilograms?|ml|milliliters?|l|liters?|oz|ounces?|fl\\s*oz|lbs?|pounds?|cloves?|pinches?|pinch|slices?|pieces?|pcs?|cans?|stalks?|sprigs?|bunches?|heads?)\\b(?:\\s+(?:of\\s+)?" +
    FOOD_WORD_PATTERN +
    "(?:\\s+" +
    FOOD_WORD_PATTERN +
    "){0,3})?)",
  "gi",
);

// Regex for prep-prefixed ingredients (e.g., "minced garlic", "grated cheese", "reserved pasta water", "whisked eggs")
const PREP_PREFIX_REGEX = new RegExp(
  "\\b((?:minced|finely minced|chopped|finely chopped|diced|sliced|thinly sliced|crushed|grated|freshly grated|shredded|melted|whisked|toasted|reserved|beaten|crumbled|cubed|julienned|torn|drained|rinsed|shaved|softened|browned|saut[eé]ed|caramelized|seasoned|marinated|cooked)\\s+" +
    FOOD_WORD_PATTERN +
    "(?:\\s+" +
    FOOD_WORD_PATTERN +
    "){0,2})\\b",
  "gi",
);

// Common culinary aromatics & seasonings
const COMMON_AROMATICS_REGEX = new RegExp(
  "\\b(?:" +
    "salt and (?:black )?pepper|black pepper|kosher salt|sea salt|flake salt|" +
    "red pepper flakes|chili flakes|chili powder|cayenne pepper|smoked paprika|garlic powder|onion powder|" +
    "extra[- ]virgin olive oil|olive oil|sesame oil|vegetable oil|canola oil|" +
    "pasta water|chicken (?:broth|stock)|vegetable (?:broth|stock)|beef (?:broth|stock)|bone broth|" +
    "soy sauce|fish sauce|tamari|worcestershire sauce|balsamic vinegar|apple cider vinegar|rice vinegar|white wine vinegar|" +
    "heavy cream|sour cream|cream cheese|parmesan cheese|parmesan|pecorino romano|pecorino|fresh mozzarella|mozzarella|cheddar cheese|cheddar|" +
    "green onions?|spring onions?|" +
    "(?:minced |fresh )?garlic cloves?|(?:minced |fresh )?garlic|(?:diced |sliced |yellow |red |white )?onions?|(?:minced |sliced )?shallots?|" +
    "(?:fresh |minced )?ginger|lemongrass|" +
    "(?:fresh |dried )?basil|(?:fresh |dried )?parsley|(?:fresh |dried )?cilantro|(?:fresh |dried )?oregano|(?:fresh |dried )?thyme|(?:fresh |dried )?rosemary|" +
    "paprika|cumin|cinnamon|nutmeg|turmeric|coriander" +
    ")\\b",
  "gi",
);

function extractIngredientAliases(name: string): string[] {
  const clean = name
    .replace(/\*\*/g, "")
    .replace(/\b(?:HAVE|OPTIONAL_ACCENT|MISSING|ASSUMED_STAPLE)\b/g, "")
    .trim();
  if (clean.length < 2) return [];

  const aliases = new Set<string>();
  aliases.add(clean);

  // Strip prep/cut descriptors from beginning
  const strippedPrefix = clean
    .replace(
      /^(?:boneless\s+|skinless\s+|bone-in\s+|fresh\s+|dried\s+|dry\s+|frozen\s+|raw\s+|cooked\s+|canned\s+|large\s+|medium\s+|small\s+|extra-large\s+|whole\s+|sliced\s+|diced\s+|minced\s+|chopped\s+|grated\s+|shredded\s+|crushed\s+|ground\s+|unsalted\s+|salted\s+|organic\s+|extra-virgin\s+|virgin\s+|yellow\s+|white\s+|red\s+|green\s+|brown\s+|sweet\s+|kosher\s+|sea\s+)+/i,
      "",
    )
    .trim();

  if (strippedPrefix.length >= 3) {
    aliases.add(strippedPrefix);
  }

  // Strip container/form descriptors from end (e.g. "Garlic Cloves" -> "Garlic", "Chicken Breasts" -> "Chicken")
  const strippedSuffix = strippedPrefix
    .replace(
      /\s+(?:cloves?|breasts?|thighs?|fillets?|leaves?|pieces?|cubes?|strips?|heads?|bunches?|sprigs?|stalks?)$/i,
      "",
    )
    .trim();

  if (strippedSuffix.length >= 3) {
    aliases.add(strippedSuffix);
  }

  // For multi-word items, also include primary noun if long enough (e.g., "Parmesan Cheese" -> "Parmesan", "Mac and Cheese" -> "Mac and Cheese")
  const words = strippedSuffix.split(/\s+/);
  if (words.length > 1 && !/\band\b/i.test(strippedSuffix)) {
    const firstWord = words[0];
    if (
      firstWord &&
      firstWord.length >= 4 &&
      !/^(?:fresh|dried|green|black|white|extra)$/i.test(firstWord)
    ) {
      aliases.add(firstWord);
    }
  }

  return Array.from(aliases).sort((a, b) => b.length - a.length);
}

interface Span {
  start: number;
  end: number;
  text: string;
}

/**
 * Highlights un-bolded ingredients, measurements, and timers in instruction text
 * by wrapping them in double asterisks, without modifying already bolded segments.
 */
export function highlightStepInstruction(
  text: string,
  knownIngredients?: KnownIngredient[],
): string {
  if (!text) return text;

  // 1. Collect all protected spans that are already bolded (**...**)
  const protectedSpans: Span[] = [];
  const existingBoldMatches = text.matchAll(/\*\*([^*]+)\*\*/g);
  for (const m of existingBoldMatches) {
    if (m.index !== undefined) {
      protectedSpans.push({
        start: m.index,
        end: m.index + m[0].length,
        text: m[1] || "",
      });
    }
  }

  const isOverlapping = (start: number, end: number) => {
    return protectedSpans.some((s) => !(end <= s.start || start >= s.end));
  };

  const candidates: Span[] = [];

  const addCandidate = (
    start: number,
    end: number,
    rawCandidate: string,
    isKnownIngredient: boolean = false,
  ) => {
    if (start < 0 || end <= start) return;
    if (isOverlapping(start, end)) return;

    const trimmed = cleanExtractedIngredient(rawCandidate, isKnownIngredient);
    const adjustedEnd = start + trimmed.length;
    if (trimmed.length <= 1) return;
    if (PURE_TECHNIQUE_REGEX.test(trimmed)) return;

    // Find all existing candidates that overlap [start, adjustedEnd]
    const overlapping = candidates.filter((c) => !(adjustedEnd <= c.start || start >= c.end));
    if (overlapping.length > 0) {
      const maxExistingLen = Math.max(...overlapping.map((c) => c.end - c.start));
      if (adjustedEnd - start > maxExistingLen) {
        for (const o of overlapping) {
          const idx = candidates.indexOf(o);
          if (idx >= 0) candidates.splice(idx, 1);
        }
        candidates.push({ start, end: adjustedEnd, text: trimmed });
      }
    } else {
      candidates.push({ start, end: adjustedEnd, text: trimmed });
    }
  };

  // 2. Identify measurement candidates (e.g., "1/4 tsp red pepper flakes", "1 tbsp butter")
  let m: RegExpExecArray | null;
  const measRegex = new RegExp(MEASUREMENT_REGEX.source, "gi");
  while ((m = measRegex.exec(text)) !== null) {
    if (m.index !== undefined && m[0]) {
      const matchText = cleanExtractedIngredient(m[0]);
      addCandidate(m.index, m.index + matchText.length, matchText);
    }
  }

  // 3. Identify prep-prefixed ingredients (e.g., "minced garlic", "whisked eggs", "grated cheese")
  const prepRegex = new RegExp(PREP_PREFIX_REGEX.source, "gi");
  while ((m = prepRegex.exec(text)) !== null) {
    if (m.index !== undefined && m[0]) {
      const matchText = cleanExtractedIngredient(m[0]);
      addCandidate(m.index, m.index + matchText.length, matchText);
    }
  }

  // 4. Identify common aromatics & spices
  const aromaticsRegex = new RegExp(COMMON_AROMATICS_REGEX.source, "gi");
  while ((m = aromaticsRegex.exec(text)) !== null) {
    if (m.index !== undefined && m[0]) {
      const matchText = cleanExtractedIngredient(m[0]);
      addCandidate(m.index, m.index + matchText.length, matchText);
    }
  }

  // 5. Identify un-bolded timers (e.g. "1 minute", "5-7 minutes"), ignoring relative offsets like "1 minute before al dente"
  const timerScanRegex = new RegExp(TIMER_REGEX.source, "gi");
  while ((m = timerScanRegex.exec(text)) !== null) {
    if (m.index !== undefined && m[0]) {
      const matchText = m[0].trim();
      if (!isRelativeTimeOffset(text, m.index, m.index + matchText.length)) {
        addCandidate(m.index, m.index + matchText.length, matchText);
      }
    }
  }

  // 6. Match known ingredients if supplied (including aliases and preceding quantities)
  if (Array.isArray(knownIngredients)) {
    for (const item of knownIngredients) {
      const rawName = typeof item === "string" ? item : item?.name || "";
      const aliases = extractIngredientAliases(rawName);

      for (const alias of aliases) {
        if (alias.length < 2) continue;
        if (PURE_TECHNIQUE_REGEX.test(alias)) continue;

        const isCompound = /\band\b/i.test(alias);
        const pluralPattern = alias.endsWith("s")
          ? `\\b${escapeRegex(alias)}\\b`
          : `\\b${escapeRegex(alias)}s?\\b`;
        const ingRegex = new RegExp(pluralPattern, "gi");

        while ((m = ingRegex.exec(text)) !== null) {
          if (m.index !== undefined && m[0]) {
            let startIdx = m.index;
            const endIdx = m.index + m[0].length;
            let matchedText = m[0];

            // Check if there is an amount preceding the ingredient (e.g. "2 eggs", "3 cloves garlic")
            const prefix = text.slice(0, startIdx);
            const amountMatch = prefix.match(
              /(?:^|\s)((?:\d+[-\s]+\d+\/\d+|\d+\/\d+|[\d]+[.,]?\d*|[½¼¾⅓⅔⅛⅜⅝⅞]|\d+\s*[½¼¾⅓⅔⅛⅜⅝⅞])\s*(?:(?:large|medium|small|whole|cloves?|slices?|pieces?|pinches?|pinch|cans?)\s+)?(?:of\s+)?)$/i,
            );
            if (amountMatch && amountMatch[1]) {
              const amountLen = amountMatch[1].length;
              startIdx = startIdx - amountLen;
              matchedText = text.slice(startIdx, endIdx);
            }

            addCandidate(startIdx, endIdx, matchedText, isCompound);
          }
        }
      }
    }
  }

  // 7. Sort candidates descending by start index and insert double asterisks
  candidates.sort((a, b) => b.start - a.start);

  let result = text;
  for (const c of candidates) {
    result = result.slice(0, c.start) + `**${c.text}**` + result.slice(c.end);
  }

  return result;
}

/**
 * Extracts phase kickers (e.g., "Phase 2 — High-Heat Sear & Maillard Fond Generation:"),
 * cleans punctuation spacing, extracts actionable timers, and filters step ingredients.
 */
export function parseStepInstruction(
  raw: unknown,
  knownIngredients?: KnownIngredient[],
): ParsedStepInstruction {
  if (!raw) {
    return { phaseKicker: null, body: "", stepIngredients: [], stepTimers: [] };
  }
  const strText = (typeof raw === "string" ? raw : String(raw)).trim();
  const sanitized = strText.replace(/\s+([,.:;?!])/g, (_, p) => p);

  // Robust phase / section kicker extraction:
  const kickerMatch = sanitized.match(
    /^(\*{0,2}(?:(?:Phase|Step)\s+\d+[^:\n*]*|[A-Z][A-Za-z0-9\s&/\u2013\u2014-]{2,45})\*{0,2}):\*{0,2}\s*([\s\S]+)$/i,
  );

  let phaseKicker: string | null = null;
  let body = sanitized;

  if (kickerMatch && kickerMatch[1] && kickerMatch[2]) {
    const rawKicker = kickerMatch[1].replace(/\*\*/g, "").trim();
    phaseKicker = rawKicker;

    let rawBody = kickerMatch[2].trim();
    if (rawBody.startsWith("**") && !rawBody.slice(2).includes("**")) {
      rawBody = rawBody.slice(2).trim();
    }
    body = rawBody;
  }

  const stepIngredients: string[] = [];
  const stepTimers: string[] = [];

  // Helper to add ingredient cleanly with deduplication and specificity resolution
  const addStepIngredient = (item: string) => {
    const cleaned = cleanExtractedIngredient(item);
    if (!cleaned || cleaned.length < 2) return;
    if (PURE_TECHNIQUE_REGEX.test(cleaned)) return;
    if (TIMER_REGEX.test(cleaned)) {
      if (!stepTimers.includes(cleaned)) stepTimers.push(cleaned);
      return;
    }

    const lower = cleaned.toLowerCase();
    // Check if an existing entry is a substring or superset
    const existingIdx = stepIngredients.findIndex((s) => s.toLowerCase() === lower);
    if (existingIdx >= 0) return;

    // If existing item is shorter substring (e.g. "red pepper flakes" vs "1/4 tsp red pepper flakes"), upgrade it
    const subIdx = stepIngredients.findIndex(
      (s) => lower.includes(s.toLowerCase()) && lower.length > s.length,
    );
    if (subIdx >= 0) {
      stepIngredients[subIdx] = cleaned;
      return;
    }

    // If existing item is longer superset, don't re-add shorter fragment
    const superIdx = stepIngredients.findIndex((s) => s.toLowerCase().includes(lower));
    if (superIdx >= 0) return;

    stepIngredients.push(cleaned);
  };

  // 1. Process explicit bold markdown tokens (**text**)
  const tokenMatches = body.matchAll(/\*\*([^*]+)\*\*/g);
  for (const m of tokenMatches) {
    const rawVal = m[1];
    if (!rawVal) continue;
    const cleanedVal = rawVal
      .trim()
      .replace(/[,.:;?!]+$/, "")
      .trim();
    if (!cleanedVal) continue;

    if (TIMER_REGEX.test(cleanedVal)) {
      if (!stepTimers.includes(cleanedVal)) {
        stepTimers.push(cleanedVal);
      }
    } else {
      if (PURE_TECHNIQUE_REGEX.test(cleanedVal) && !HAS_UNIT_REGEX.test(cleanedVal)) {
        continue;
      }
      addStepIngredient(cleanedVal);
    }
  }

  // 2. Identify un-bolded measurements (including fractions like "1/4 tsp", "1 1/2 tbsp")
  let match: RegExpExecArray | null;
  const measRegex = new RegExp(MEASUREMENT_REGEX.source, "gi");
  while ((match = measRegex.exec(body)) !== null) {
    if (match[0]) {
      const cleaned = cleanExtractedIngredient(match[0]);
      if (TIMER_REGEX.test(cleaned)) {
        if (!stepTimers.includes(cleaned)) stepTimers.push(cleaned);
      } else {
        addStepIngredient(cleaned);
      }
    }
  }

  // 3. Identify prep-prefixed ingredients (e.g. "minced garlic", "whisked eggs", "reserved pasta water")
  const prepRegex = new RegExp(PREP_PREFIX_REGEX.source, "gi");
  while ((match = prepRegex.exec(body)) !== null) {
    if (match[0]) {
      addStepIngredient(match[0]);
    }
  }

  // 4. Identify common aromatics & seasonings
  const aromaticsRegex = new RegExp(COMMON_AROMATICS_REGEX.source, "gi");
  while ((match = aromaticsRegex.exec(body)) !== null) {
    if (match[0]) {
      addStepIngredient(match[0]);
    }
  }

  // 5. Match known ingredients if supplied (including aliases and preceding quantities)
  if (Array.isArray(knownIngredients)) {
    for (const item of knownIngredients) {
      const rawName = typeof item === "string" ? item : item?.name || "";
      const aliases = extractIngredientAliases(rawName);

      for (const alias of aliases) {
        if (alias.length < 2) continue;
        if (PURE_TECHNIQUE_REGEX.test(alias)) continue;

        const isCompound = /\band\b/i.test(alias);
        const pluralPattern = alias.endsWith("s")
          ? `\\b${escapeRegex(alias)}\\b`
          : `\\b${escapeRegex(alias)}s?\\b`;
        const ingRegex = new RegExp(pluralPattern, "gi");

        while ((match = ingRegex.exec(body)) !== null) {
          if (match[0]) {
            let startIdx = match.index;
            const endIdx = match.index + match[0].length;
            let matchedText = match[0];

            // Check if there is an amount preceding the ingredient
            const prefix = body.slice(0, startIdx);
            const amountMatch = prefix.match(
              /(?:^|\s)((?:\d+[-\s]+\d+\/\d+|\d+\/\d+|[\d]+[.,]?\d*|[½¼¾⅓⅔⅛⅜⅝⅞]|\d+\s*[½¼¾⅓⅔⅛⅜⅝⅞])\s*(?:(?:large|medium|small|whole|cloves?|slices?|pieces?|pinches?|pinch|cans?)\s+)?(?:of\s+)?)$/i,
            );
            if (amountMatch && amountMatch[1]) {
              const amountLen = amountMatch[1].length;
              startIdx = startIdx - amountLen;
              matchedText = body.slice(startIdx, endIdx);
            }

            addStepIngredient(cleanExtractedIngredient(matchedText, isCompound));
          }
        }
      }
    }
  }

  // 6. Identify un-bolded timers (e.g. "1 minute", "5-7 minutes"), ignoring relative offsets like "1 minute before al dente"
  let tMatch: RegExpExecArray | null;
  const timerScanRegex = new RegExp(TIMER_REGEX.source, "gi");
  while ((tMatch = timerScanRegex.exec(body)) !== null) {
    if (tMatch[0] && tMatch.index !== undefined) {
      const cleanTimer = tMatch[0].trim();
      if (!isRelativeTimeOffset(body, tMatch.index, tMatch.index + cleanTimer.length)) {
        if (!stepTimers.includes(cleanTimer)) {
          stepTimers.push(cleanTimer);
        }
      }
    }
  }

  return { phaseKicker, body, stepIngredients, stepTimers };
}

/**
 * Parses inline bold markdown tokens (**text**) and identified step ingredients
 * into styled interactive measurements, timer pills, and ingredient badges.
 */
export function renderFormattedInstruction(
  text: unknown,
  options?: FormattedInstructionOptions,
): React.ReactNode {
  if (!text) return null;
  const { phaseKicker, body } = parseStepInstruction(text, options?.ingredients);
  const showKicker = options?.showKicker !== false;

  // Enhance body by wrapping any un-bolded step ingredients and timers
  const formattedBody = highlightStepInstruction(body, options?.ingredients);

  // Split by double asterisks
  const parts = formattedBody.split(/(\*\*[^*]+\*\*)/g);

  return (
    <>
      {showKicker && phaseKicker && (
        <span className="block text-[11px] font-bold uppercase tracking-wider text-primary mb-1">
          {phaseKicker}
        </span>
      )}
      {parts.map((part, index) => {
        if (part.startsWith("**") && part.endsWith("**")) {
          const rawContent = part.slice(2, -2).trim();
          // Extract trailing punctuation inside the bold token (e.g. "**300g ground beef,**")
          const punctMatch = rawContent.match(/^(.*?)([,.:;?!]+)$/);
          const content = punctMatch && punctMatch[1] ? punctMatch[1].trim() : rawContent;
          const trailingPunct = punctMatch && punctMatch[2] ? punctMatch[2] : "";

          const isTimer = /\b\d+(?:-\d+)?\s*(?:min|minute|sec|second|hour)s?\b/i.test(content);
          if (isTimer) {
            const timerSecs = parseTimerDurationSeconds(content);
            const onSelectTimer = options?.onSelectTimer;
            const clickable = typeof onSelectTimer === "function";
            return (
              <React.Fragment key={index}>
                <span
                  role={clickable ? "button" : undefined}
                  tabIndex={clickable ? 0 : undefined}
                  onClick={clickable ? () => onSelectTimer(timerSecs) : undefined}
                  onKeyDown={
                    clickable
                      ? (e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onSelectTimer(timerSecs);
                          }
                        }
                      : undefined
                  }
                  className={`inline-flex items-center gap-1 font-mono font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/10 px-1.5 py-0.5 rounded-md border border-amber-500/20 text-[0.9em] align-baseline ${
                    clickable
                      ? "cursor-pointer hover:bg-amber-500/20 active:scale-95 transition-all select-none"
                      : ""
                  }`}
                  title={clickable ? `Tap to start ${content} timer` : undefined}
                >
                  <Clock size={11} className="inline shrink-0 text-amber-600 dark:text-amber-400" />
                  <span>{content}</span>
                </span>
                {trailingPunct && <span>{trailingPunct}</span>}
              </React.Fragment>
            );
          }

          return (
            <React.Fragment key={index}>
              <InteractiveMeasurement text={content} />
              {trailingPunct && <span>{trailingPunct}</span>}
            </React.Fragment>
          );
        }
        return <React.Fragment key={index}>{part}</React.Fragment>;
      })}
    </>
  );
}

/**
 * Convenience alias for renderFormattedInstruction that explicitly highlights ingredients.
 */
export const renderInstructionWithHighlights = renderFormattedInstruction;

/**
 * Strips markdown asterisks from strings so they can be styled entirely by their container.
 */
export function stripMarkdown(text: unknown): string {
  if (text === null || text === undefined) return "";
  if (typeof text !== "string") {
    if (Array.isArray(text)) {
      return text.map((item) => stripMarkdown(item)).join(", ");
    }
    if (typeof text === "object") {
      const obj = text as Record<string, unknown>;
      return stripMarkdown(
        obj["name"] ||
          obj["item"] ||
          obj["ingredient"] ||
          obj["instruction"] ||
          obj["title"] ||
          JSON.stringify(obj),
      );
    }
    return String(text);
  }

  return text
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/^\[\vert{}\]$/g, "")
    .replace(/\*\*/g, "")
    .replace(/^\*+|\*+$/g, "")
    .trim();
}
