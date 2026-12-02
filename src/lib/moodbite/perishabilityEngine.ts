/**
 * MoodBite Biological Perishability & Decay Curve Engine
 *
 * Models household ingredient shelf-life half-lives so expiring proteins and
 * tender greens are rescued on Night 1 while hardy roots and grains anchor Night 3.
 */
import type { PantryItem, FreshnessModifier, ShelfLifeBucket } from "./types";
import { resolveEnglishCanonicalIngredient } from "@/lib/i18n/culinaryDictionary";
import { isDinnerTimeWindow } from "./retentionEngine";

export interface PerishabilityAssessment {
  bucket: ShelfLifeBucket;
  shelfLifeHours: number;
  ageHours: number;
  urgencyScore: number; // 0.0 (shelf-stable/frozen) -> 1.0 (use tonight!)
  badgeType: "use_tonight" | "peak_window" | "frozen" | "expired_rollover" | "normal";
  isExpiredRollover: boolean;
  hoursRemaining: number;
}

const CRITICAL_48H_PATTERNS = [
  /\b(salmon|shrimp|prawn|prawns|cod|tilapia|tuna|halibut|trout|fish|scallop|mussel|clam|crab|lobster|seafood)\b/i,
  /\b(ground beef|ground pork|ground chicken|ground turkey|mince|minced meat|raw sausage)\b/i,
  /\b(cilantro|coriander leaves|basil|parsley|mint|dill|chives|bean sprouts|sprouts)\b/i,
  /\b(avocado|berries|strawberries|raspberries|mushrooms? sliced)\b/i,
];

const CANNED_OR_SHELF_STABLE_EXCLUSIONS = [
  /\b(canned|tinned|dried|dry|powder|jarred|pickled|cured|jerky|bouillon|stock|broth|sauce|paste|oil|vinegar)\b/i,
];

const HIGH_4D_PATTERNS = [
  /\b(chicken|turkey|duck|poultry|pork|steak|beef|lamb|veal)\b/i,
  /\b(spinach|arugula|rocket|lettuce|mixed greens|bok choy|watercress|asparagus|broccoli|green beans|mushroom|mushrooms)\b/i,
  /\b(heavy cream|whipping cream|ricotta|cottage cheese|mozzarella|sour cream|tofu|tempeh|fresh pasta)\b/i,
];

const MEDIUM_7D_PATTERNS = [
  /\b(bell pepper|peppers|zucchini|courgette|cucumber|tomato|tomatoes|cherry tomato|eggplant|aubergine|cauliflower|leek|green onion|scallion|spring onion|corn| kale|celery)\b/i,
  /\b(milk|yogurt|greek yogurt|cream cheese|tortilla|tortillas|bread|sourdough|bun|bagel|wraps?|bacon|ham|pancetta|sausage|sausages)\b/i,
];

// Everything else (cabbage, carrots, potatoes, sweet potatoes, onions, garlic, eggs, hard cheese, rice, pasta, beans, oats) -> hardy_14d

const BUCKET_SHELF_LIFE_HOURS: Record<ShelfLifeBucket, number> = {
  critical_48h: 48,
  high_4d: 96,
  medium_7d: 168,
  hardy_14d: 336,
};

const BUCKET_BASE_URGENCY: Record<ShelfLifeBucket, number> = {
  critical_48h: 0.82,
  high_4d: 0.48,
  medium_7d: 0.25,
  hardy_14d: 0.08,
};

/**
 * Classifies any localized or English ingredient name into its biological shelf-life bucket.
 */
export function classifyShelfLifeBucket(
  rawName: string,
  itemState?: "raw" | "cooked_rollover",
): ShelfLifeBucket {
  if (itemState === "cooked_rollover") {
    return "critical_48h";
  }

  const canonical = (resolveEnglishCanonicalIngredient(rawName || "") || rawName || "")
    .toLowerCase()
    .trim();
  const combined = `${(rawName || "").toLowerCase().trim()} ${canonical}`;

  if (CANNED_OR_SHELF_STABLE_EXCLUSIONS.some((rx) => rx.test(combined))) {
    return "hardy_14d";
  }

  if (CRITICAL_48H_PATTERNS.some((rx) => rx.test(combined))) {
    return "critical_48h";
  }

  if (HIGH_4D_PATTERNS.some((rx) => rx.test(combined))) {
    return "high_4d";
  }

  if (MEDIUM_7D_PATTERNS.some((rx) => rx.test(combined))) {
    return "medium_7d";
  }

  return "hardy_14d";
}

export const ROLLOVER_EXPIRY_HOURS = 72;

export function isRolloverExpired(item: PantryItem, nowMs: number = Date.now()): boolean {
  if (item.itemState !== "cooked_rollover") return false;
  return assessItemPerishability(item, nowMs).isExpiredRollover;
}

/**
 * Evaluates full biological decay & urgency score U(t) in [0, 1] for a pantry item.
 */
export function assessItemPerishability(
  item: PantryItem,
  nowMs: number = Date.now(),
): PerishabilityAssessment {
  const bucket = classifyShelfLifeBucket(item.name, item.itemState);
  const shelfLifeHours =
    item.itemState === "cooked_rollover" ? 72 : BUCKET_SHELF_LIFE_HOURS[bucket];

  const refTimestamp = item.cookedAt || item.addedAt;
  const parsedStart = refTimestamp ? Date.parse(refTimestamp) : NaN;
  const ageHours =
    !Number.isNaN(parsedStart) && parsedStart <= nowMs
      ? (nowMs - parsedStart) / (1000 * 60 * 60)
      : 0;

  // Check hard USDA 72h rollover expiration
  let isExpiredRollover = false;
  if (item.itemState === "cooked_rollover") {
    if (item.expiresAt) {
      const expMs = Date.parse(item.expiresAt);
      if (!Number.isNaN(expMs) && nowMs > expMs) {
        isExpiredRollover = true;
      }
    } else if (ageHours > 72) {
      isExpiredRollover = true;
    }
  }

  if (isExpiredRollover) {
    return {
      bucket,
      shelfLifeHours,
      ageHours,
      urgencyScore: 0,
      badgeType: "expired_rollover",
      isExpiredRollover: true,
      hoursRemaining: 0,
    };
  }

  if (item.freshness === "frozen") {
    const frozenHours = shelfLifeHours * 10;
    const frozenUrgency = Math.min(0.15, (ageHours / frozenHours) * 0.15);
    return {
      bucket,
      shelfLifeHours: frozenHours,
      ageHours,
      urgencyScore: Number(frozenUrgency.toFixed(3)),
      badgeType: "frozen",
      isExpiredRollover: false,
      hoursRemaining: Math.max(24, Math.round(frozenHours - ageHours)),
    };
  }

  if (item.freshness === "use_tonight") {
    return {
      bucket,
      shelfLifeHours,
      ageHours,
      urgencyScore: 1.0,
      badgeType: "use_tonight",
      isExpiredRollover: false,
      hoursRemaining: Math.min(12, Math.max(1, Math.round(shelfLifeHours - ageHours))),
    };
  }

  const base = BUCKET_BASE_URGENCY[bucket];
  const progress = Math.min(1, ageHours / shelfLifeHours);
  // Smooth non-linear urgency curve accelerating past 50% shelf-life
  const rawUrgency = Math.min(1, base + (1 - base) * Math.pow(progress, 0.85));
  const urgencyScore = Number(rawUrgency.toFixed(3));
  const hoursRemaining = Math.max(0, Math.round(shelfLifeHours - ageHours));

  let badgeType: PerishabilityAssessment["badgeType"] = "normal";
  if (urgencyScore >= 0.88 || (bucket === "critical_48h" && ageHours >= 18)) {
    badgeType = "use_tonight";
  } else if (urgencyScore >= 0.72) {
    badgeType = "peak_window";
  }

  return {
    bucket,
    shelfLifeHours,
    ageHours: Number(ageHours.toFixed(1)),
    urgencyScore,
    badgeType,
    isExpiredRollover: false,
    hoursRemaining,
  };
}

/**
 * Cycles 1-tap freshness state on a pantry chip: fresh -> use_tonight -> frozen -> fresh.
 */
export function cycleFreshnessModifier(current?: FreshnessModifier): FreshnessModifier {
  if (!current || current === "fresh") return "use_tonight";
  if (current === "use_tonight") return "frozen";
  return "fresh";
}

function parseNumericAmount(amountStr?: string): { value: number; unit: string } | null {
  if (!amountStr) return null;
  const str = amountStr.trim().toLowerCase();
  const match = str.match(/^([0-9]+(?:\.[0-9]+)?)\s*([a-zA-Z]+)?$/);
  if (!match) return null;
  const rawNum = parseFloat(match[1] || "0");
  const unit = (match[2] || "").trim();
  if (Number.isNaN(rawNum) || rawNum <= 0) return null;
  if (unit === "kg") return { value: rawNum * 1000, unit: "g" };
  if (unit === "l") return { value: rawNum * 1000, unit: "ml" };
  return { value: rawNum, unit };
}

function formatSplitValues(
  weights: [number, number, number],
  amountStr?: string,
): [string, string, string] {
  const parsed = parseNumericAmount(amountStr);
  if (!parsed) {
    return weights.map((w) => {
      if (w <= 0) return "0";
      if (w >= 0.99) return "full portion";
      if (Math.abs(w - 0.5) < 0.08) return "1/2 portion";
      return "1/3 portion";
    }) as [string, string, string];
  }

  const { value, unit } = parsed;
  const uSuffix = unit === "g" || unit === "ml" ? unit : unit ? ` ${unit}` : "";

  if (unit === "g" || unit === "ml") {
    const n1 = Math.round(value * weights[0]);
    const n2 = Math.round(value * weights[1]);
    const n3 = Math.max(0, Math.round(value - n1 - n2));
    // Ensure non-zero slots get at least 1 unit when value >= 3
    return [
      weights[0] > 0 ? `${Math.max(1, n1)}${uSuffix}` : `0${uSuffix}`,
      weights[1] > 0 ? `${Math.max(1, n2)}${uSuffix}` : `0${uSuffix}`,
      weights[2] > 0 ? `${Math.max(1, n3)}${uSuffix}` : `0${uSuffix}`,
    ];
  }

  // Discrete count items (eggs, cloves, pcs)
  const activeSlots = weights.filter((w) => w > 0).length;
  if (activeSlots === 1) {
    const idx = weights.findIndex((w) => w > 0);
    return [
      idx === 0 ? `${Math.round(value)}${uSuffix}` : `0`,
      idx === 1 ? `${Math.round(value)}${uSuffix}` : `0`,
      idx === 2 ? `${Math.round(value)}${uSuffix}` : `0`,
    ];
  }
  if (activeSlots === 2) {
    const firstIdx = weights.findIndex((w) => w > 0);
    const secondIdx = weights.findIndex((w, i) => i > firstIdx && w > 0);
    const v1 = Math.max(1, Math.round(value * weights[firstIdx]!));
    const v2 = Math.max(1, Math.round(value - v1));
    const out: [string, string, string] = ["0", "0", "0"];
    out[firstIdx] = `${v1}${uSuffix}`;
    if (secondIdx >= 0) out[secondIdx] = `${v2}${uSuffix}`;
    return out;
  }

  const p1 = Math.floor(value / 3);
  const p2 = Math.floor(value / 3);
  const p3 = Math.max(0, Math.round(value - p1 - p2));
  return [
    `${Math.max(1, p1)}${uSuffix}`,
    `${Math.max(1, p2)}${uSuffix}`,
    `${Math.max(1, p3)}${uSuffix}`,
  ];
}

export interface UrgencyRoutedPantryAllocation {
  hasUrgencyRouting: boolean;
  urgentNight1Items: string[];
  night1Portions: Array<{ name: string; amount: string }>;
  night2Portions: Array<{ name: string; amount: string }>;
  night3Portions: Array<{ name: string; amount: string }>;
  night1Items: PantryItem[];
  night2Items: PantryItem[];
  night3Items: PantryItem[];
}

const PROTEIN_CHECK_RX =
  /\b(chicken|poultry|beef|steak|pork|bacon|ham|sausage|lamb|turkey|duck|salmon|tuna|cod|fish|shrimp|prawn|seafood|tofu|tempeh|eggs?|beans?|chickpeas?|lentils?)\b/i;

/**
 * Allocates pantry items across 3 nights based on biological decay urgency:
 * - Critical items (seafood, herbs, ground meat, cooked_rollover, use_tonight, or U >= 0.75)
 *   route 100% to Night 1 so zero fragile items spoil by Night 3.
 * - Preserves protein anchoring across all 3 nights when only a single bulk protein is owned.
 * - Falls back to balanced 1/3 splits when no critical decay differential is present.
 */
export function computeUrgencyWeightedPortions(
  pantryItems: PantryItem[],
  nowMs: number = Date.now(),
): UrgencyRoutedPantryAllocation {
  const validItems = pantryItems.filter(
    (item) => item.name && !item.isInedible && !item.isDietaryBlocked,
  );
  const assessments = new Map<string, PerishabilityAssessment>();
  for (const item of validItems) {
    assessments.set(item.name, assessItemPerishability(item, nowMs));
  }

  const activeItems = validItems.filter((item) => !assessments.get(item.name)?.isExpiredRollover);

  const urgentItems = activeItems.filter((item) => {
    const a = assessments.get(item.name)!;
    return a.urgencyScore >= 0.75 || item.freshness === "use_tonight";
  });

  // If no critical/urgent items and no frozen modifiers exist, return standard balanced 3-way split
  const hasFrozen = activeItems.some((i) => i.freshness === "frozen");
  if (urgentItems.length === 0 && !hasFrozen) {
    const n1: Array<{ name: string; amount: string }> = [];
    const n2: Array<{ name: string; amount: string }> = [];
    const n3: Array<{ name: string; amount: string }> = [];

    for (const item of pantryItems) {
      if (!item.name) continue;
      const [a1, a2, a3] = formatSplitValues([1 / 3, 1 / 3, 1 / 3], item.amount);
      n1.push({ name: item.name, amount: a1 });
      n2.push({ name: item.name, amount: a2 });
      n3.push({ name: item.name, amount: a3 });
    }

    return {
      hasUrgencyRouting: false,
      urgentNight1Items: [],
      night1Portions: n1,
      night2Portions: n2,
      night3Portions: n3,
      night1Items: pantryItems.map((p) => ({
        ...p,
        amount: n1.find((x) => x.name === p.name)?.amount || p.amount,
      })),
      night2Items: pantryItems.map((p) => ({
        ...p,
        amount: n2.find((x) => x.name === p.name)?.amount || p.amount,
      })),
      night3Items: pantryItems.map((p) => ({
        ...p,
        amount: n3.find((x) => x.name === p.name)?.amount || p.amount,
      })),
    };
  }

  const proteinItems = activeItems.filter((i) => {
    const canonical = resolveEnglishCanonicalIngredient(i.name) || i.name;
    return PROTEIN_CHECK_RX.test(`${i.name} ${canonical}`);
  });
  const nonUrgentProteins = proteinItems.filter((i) => {
    const a = assessments.get(i.name)!;
    return a.urgencyScore < 0.75 && i.freshness !== "use_tonight";
  });

  const n1Portions: Array<{ name: string; amount: string }> = [];
  const n2Portions: Array<{ name: string; amount: string }> = [];
  const n3Portions: Array<{ name: string; amount: string }> = [];
  const n1Items: PantryItem[] = [];
  const n2Items: PantryItem[] = [];
  const n3Items: PantryItem[] = [];

  for (const item of activeItems) {
    const assessment = assessments.get(item.name)!;
    const canonical = resolveEnglishCanonicalIngredient(item.name) || item.name;
    const isProtein = PROTEIN_CHECK_RX.test(`${item.name} ${canonical}`);
    const isUrgent = assessment.urgencyScore >= 0.75 || item.freshness === "use_tonight";

    let weights: [number, number, number] = [1 / 3, 1 / 3, 1 / 3];

    if (isUrgent) {
      // 100% on Night 1!
      weights = [1, 0, 0];
    } else if (item.freshness === "frozen") {
      // Reserve frozen items for Night 3 when fresh produce is depleted
      weights = [0, 0, 1];
    } else if (
      isProtein &&
      urgentItems.some((u) =>
        PROTEIN_CHECK_RX.test(`${u.name} ${resolveEnglishCanonicalIngredient(u.name) || u.name}`),
      )
    ) {
      // Night 1 already has an urgent protein (e.g. Salmon/Shrimp), so save non-urgent proteins for Nights 2 & 3!
      if (nonUrgentProteins.length >= 2) {
        const idx = nonUrgentProteins.findIndex((p) => p.name === item.name);
        weights = idx === 0 ? [0, 1, 0] : [0, 0, 1];
      } else {
        weights = [0, 0.5, 0.5];
      }
    } else if (assessment.bucket === "high_4d") {
      weights = isProtein ? [1 / 3, 1 / 3, 1 / 3] : [0.5, 0.5, 0];
    } else if (assessment.bucket === "hardy_14d" && !isProtein) {
      // Aromatics like garlic/onion can season all 3 nights; bulky hardy veg/carbs anchor Nights 2 & 3
      const isAromatic = /\b(garlic|onion|shallot|ginger|lemon|lime)\b/i.test(
        `${item.name} ${canonical}`,
      );
      weights = isAromatic ? [1 / 3, 1 / 3, 1 / 3] : [0.2, 0.4, 0.4];
    }

    const [a1, a2, a3] = formatSplitValues(weights, item.amount);
    if (weights[0] > 0) {
      n1Portions.push({ name: item.name, amount: a1 });
      n1Items.push({ ...item, amount: a1 });
    }
    if (weights[1] > 0) {
      n2Portions.push({ name: item.name, amount: a2 });
      n2Items.push({ ...item, amount: a2 });
    }
    if (weights[2] > 0) {
      n3Portions.push({ name: item.name, amount: a3 });
      n3Items.push({ ...item, amount: a3 });
    }
  }

  // Safety guarantee: ensure every night has at least 1 item
  if (n2Items.length === 0 && activeItems.length > 0) {
    const fallback = activeItems[activeItems.length - 1]!;
    n2Portions.push({ name: fallback.name, amount: fallback.amount || "1 portion" });
    n2Items.push(fallback);
  }
  if (n3Items.length === 0 && activeItems.length > 0) {
    const fallback = activeItems[activeItems.length - 1]!;
    n3Portions.push({ name: fallback.name, amount: fallback.amount || "1 portion" });
    n3Items.push(fallback);
  }

  return {
    hasUrgencyRouting: true,
    urgentNight1Items: urgentItems.map((i) => i.name),
    night1Portions: n1Portions,
    night2Portions: n2Portions,
    night3Portions: n3Portions,
    night1Items: n1Items,
    night2Items: n2Items,
    night3Items: n3Items,
  };
}

/**
 * Builds prompt instructions summarizing urgent perishables for cloud 3-night & single-dish generation.
 */
export function buildPerishabilityPromptDirective(
  pantryItems: PantryItem[],
  nowMs: number = Date.now(),
): string {
  const urgent: string[] = [];
  const hardy: string[] = [];

  for (const item of pantryItems) {
    if (!item.name || item.isInedible || item.isDietaryBlocked) continue;
    const assessment = assessItemPerishability(item, nowMs);
    if (assessment.isExpiredRollover) continue;
    if (assessment.urgencyScore >= 0.75 || item.freshness === "use_tonight") {
      urgent.push(`${item.name}${item.amount ? ` (${item.amount})` : ""}`);
    } else if (assessment.bucket === "hardy_14d" || item.freshness === "frozen") {
      hardy.push(item.name);
    }
  }

  if (urgent.length === 0) return "";

  return [
    `BIOLOGICAL SPOILAGE PRIORITY (MANDATORY):`,
    `- Critical Peak-Window Items (MUST rescue 100% on Night 1 / Tonight): ${urgent.join(", ")}.`,
    hardy.length > 0
      ? `- Hardy / Frozen Reserve Items (hold to anchor later nights): ${hardy.join(", ")}.`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

const PEAK_NUDGE_LAST_SHOWN_KEY = "moodbite_peak_nudge_date";

export interface PeakRescueNudge {
  shouldTrigger: boolean;
  urgentItemNames: string[];
  headline: string;
  subtext: string;
}

/**
 * Evaluates whether to surface a single non-spammy 5:30 PM Peak-Window Rescue nudge.
 */
export function evaluatePeakRescueNudge(
  pantryItems: PantryItem[],
  now: Date = new Date(),
  nudgesEnabled = true,
): PeakRescueNudge {
  if (!nudgesEnabled) {
    return { shouldTrigger: false, urgentItemNames: [], headline: "", subtext: "" };
  }

  const nowMs = now.getTime();
  const urgentItems = pantryItems.filter((item) => {
    if (!item.name || item.isInedible || item.isDietaryBlocked) return false;
    const a = assessItemPerishability(item, nowMs);
    return !a.isExpiredRollover && a.urgencyScore >= 0.8;
  });

  if (urgentItems.length === 0 || !isDinnerTimeWindow(now)) {
    return { shouldTrigger: false, urgentItemNames: [], headline: "", subtext: "" };
  }

  const todayKey = now.toISOString().slice(0, 10);
  if (typeof window !== "undefined" && window.localStorage) {
    try {
      if (window.localStorage.getItem(PEAK_NUDGE_LAST_SHOWN_KEY) === todayKey) {
        return { shouldTrigger: false, urgentItemNames: [], headline: "", subtext: "" };
      }
    } catch {
      // ignore
    }
  }

  const names = urgentItems.slice(0, 2).map((i) => i.name);
  return {
    shouldTrigger: true,
    urgentItemNames: names,
    headline: `Peak window tonight: ${names.join(" + ")}`,
    subtext: "15–20m rescue skillet is READY before freshness drops.",
  };
}

export function dismissPeakRescueNudgeForToday(now: Date = new Date()): void {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    window.localStorage.setItem(PEAK_NUDGE_LAST_SHOWN_KEY, now.toISOString().slice(0, 10));
  } catch {
    // ignore
  }
}
