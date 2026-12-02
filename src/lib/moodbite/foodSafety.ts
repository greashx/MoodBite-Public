import {
  type PracticalSafetyCheck,
  type SafetyGate,
  type TierData,
  type CookingStep,
  type VerifiedIngredient,
} from "./types";
import { resolveEnglishCanonicalIngredient } from "../i18n/culinaryDictionary";

const POULTRY_KEYWORDS = ["chicken", "turkey", "duck", "hen", "poultry", "quail"];
const MINCE_KEYWORDS = ["ground", "mince", "minced", "sausage meat", "burger patty", "chorizo"];
const SEAFOOD_KEYWORDS = [
  "salmon",
  "tuna",
  "cod",
  "tilapia",
  "halibut",
  "trout",
  "shrimp",
  "prawn",
  "crab",
  "lobster",
  "scallop",
  "mussel",
  "clam",
  "oyster",
  "squid",
  "calamari",
  "fish",
];
const EGG_KEYWORDS = ["egg", "eggs", "yolk", "egg white"];
const PORK_KEYWORDS = [
  "pork",
  "bacon",
  "prosciutto",
  "pancetta",
  "ham",
  "pork chop",
  "pork loin",
  "tenderloin",
  "ribs",
];
const RED_MEAT_KEYWORDS = [
  "beef",
  "steak",
  "lamb",
  "veal",
  "sirloin",
  "ribeye",
  "brisket",
  "chuck",
  "flank",
];

const COOKED_LEFTOVER_PREFIX_REGEX =
  /^(cooked|roast|roasted|leftover|baked|boiled|rotisserie|grilled|canned|deli|smoked)\b/i;

export function isCookedIngredient(name: string): boolean {
  if (typeof name !== "string") return false;
  const trimmed = name.trim();
  if (COOKED_LEFTOVER_PREFIX_REGEX.test(trimmed) || /\b(cooked|leftover)\b/i.test(trimmed)) {
    return true;
  }
  const canonical = resolveEnglishCanonicalIngredient(trimmed);
  if (canonical) {
    return COOKED_LEFTOVER_PREFIX_REGEX.test(canonical) || /\b(cooked|leftover)\b/i.test(canonical);
  }
  return false;
}

export const STANDARD_SAFETY_RULES: Record<string, PracticalSafetyCheck> = {
  poultry: {
    appliesTo: "poultry",
    internalTempC: 74,
    timeThresholdSeconds: 720,
    rule: "USDA biological minimum for poultry: 74°C (165°F). Visual & time cues: Cook covered or simmer for at least 10–12 minutes until meat is completely opaque white/matte throughout with zero pink or gelatinous flesh, and juices run completely clear when pierced.",
  },
  mince: {
    appliesTo: "mince",
    internalTempC: 71,
    timeThresholdSeconds: 480,
    rule: "USDA biological minimum for ground meats: 71°C (160°F). Visual & time cues: Sauté and crumble vigorously for 6–8 minutes until thoroughly browned with no pink flecks remaining in the center, and bubbling juices are completely clear.",
  },
  seafood: {
    appliesTo: "seafood",
    internalTempC: 63,
    timeThresholdSeconds: 240,
    rule: "USDA biological minimum for fish and seafood: 63°C (145°F). Visual & time cues: Cook fish until opaque throughout and flakes easily when pressed with a fork (3–4 minutes per side); shrimp until firm, pearlescent pink and curved into a 'C' shape. Shellfish must fully open during cooking.",
  },
  egg: {
    appliesTo: "egg",
    internalTempC: 71,
    timeThresholdSeconds: 180,
    rule: "USDA biological minimum for egg dishes: 71°C (160°F). Visual & time cues: Cook until whites and yolks are fully set and firm. For delicate pan-sauce emulsions, hold over gentle low heat above 71°C for at least 3 minutes, or utilize pasteurized eggs.",
  },
  pork: {
    appliesTo: "pork",
    internalTempC: 63,
    timeThresholdSeconds: 480,
    rule: "USDA biological minimum for whole cuts of pork: 63°C (145°F) followed by a mandatory 3-minute rest off heat. Visual & time cues: Cook 8–10 minutes until flesh is gently firm and juices run faintly pink to clear, then rest covered 3 full minutes allowing carryover heat to complete pasteurization.",
  },
  red_meat: {
    appliesTo: "red_meat",
    internalTempC: 63,
    timeThresholdSeconds: 360,
    rule: "USDA biological minimum for whole cuts of beef, lamb, and veal: 63°C (145°F) with a mandatory 3-minute rest off heat. Visual & time cues: Sear 3–5 minutes per side until firm with warm steam rising, then rest covered for 3 full minutes off heat. Never serve undercooked ground or non-intact cuts without full heat penetration.",
  },
  cross_contamination: {
    appliesTo: "cross_contamination",
    rule: "Food Safety Best Practice: Sanitize cutting boards, knives, surfaces, and hands with hot soapy water immediately after handling raw proteins before prepping ready-to-eat garnishes.",
  },
};

export const STANDARD_SAFETY_GATES: Record<string, SafetyGate> = {
  poultry: {
    hazard: "raw_poultry",
    targetCelsius: 74,
    targetFahrenheit: 165,
    requiredTool: "thermometer",
    blocking: true,
    ruleTitle: "USDA Biological Minimum: Poultry 74°C (165°F)",
    verificationPrompt:
      "Confirm internal temperature has reached at least 74°C (165°F) at the thickest part.",
    conservativeAlternative:
      "Pierce deepest portion: meat must be completely opaque matte white throughout (zero pink or gelatinous core) and juices must run 100% clear after simmering 10–12 minutes.",
  },
  mince: {
    hazard: "ground_meat",
    targetCelsius: 71,
    targetFahrenheit: 160,
    requiredTool: "thermometer",
    blocking: true,
    ruleTitle: "USDA Biological Minimum: Ground Meats 71°C (160°F)",
    verificationPrompt: "Confirm ground meat mixture has reached at least 71°C (160°F).",
    conservativeAlternative:
      "Crumble vigorously over medium-high heat: zero pink flecks in center and bubbling juices are completely clear after 6–8 minutes.",
  },
  seafood: {
    hazard: "fish",
    targetCelsius: 63,
    targetFahrenheit: 145,
    requiredTool: "thermometer",
    blocking: true,
    ruleTitle: "USDA Biological Minimum: Fish & Seafood 63°C (145°F)",
    verificationPrompt: "Confirm fish internal temperature has reached at least 63°C (145°F).",
    conservativeAlternative:
      "Fish flakes easily with a fork and is opaque throughout (3–4 min per side); shrimp are pearlescent pink and curved into a firm 'C' shape.",
  },
  egg: {
    hazard: "egg",
    targetCelsius: 71,
    targetFahrenheit: 160,
    requiredTool: "thermometer",
    blocking: true,
    ruleTitle: "USDA Biological Minimum: Egg Dishes 71°C (160°F)",
    verificationPrompt:
      "Confirm egg mixture reaches at least 71°C (160°F) or is fully set and firm.",
    conservativeAlternative:
      "Cook until yolks and whites are completely set and firm throughout, or hold emulsion gently over low heat for at least 3 minutes.",
  },
  pork: {
    hazard: "pork",
    targetCelsius: 63,
    targetFahrenheit: 145,
    restSeconds: 180,
    requiredTool: "thermometer",
    blocking: true,
    ruleTitle: "USDA Biological Minimum: Pork 63°C (145°F) + 3 min Rest",
    verificationPrompt:
      "Confirm internal temperature reaches 63°C (145°F) followed by mandatory 3-minute covered rest.",
    conservativeAlternative:
      "Cook until juices run faintly clear to pale pink, then remove from heat and rest covered for 3 full minutes allowing carryover pasteurization.",
  },
  red_meat: {
    hazard: "red_meat",
    targetCelsius: 63,
    targetFahrenheit: 145,
    restSeconds: 180,
    requiredTool: "thermometer",
    blocking: true,
    ruleTitle: "USDA Biological Minimum: Whole Cuts 63°C (145°F) + 3 min Rest",
    verificationPrompt:
      "Confirm internal temperature reaches 63°C (145°F) followed by mandatory 3-minute covered rest.",
    conservativeAlternative:
      "Sear firmly on both sides until warm steam rises, then rest covered 3 minutes off heat before slicing.",
  },
  cross_contamination: {
    hazard: "cross_contamination",
    requiredTool: "visual_secondary",
    blocking: true,
    ruleTitle: "Food Safety Gate: Sanitize Raw Protein Tools",
    verificationPrompt:
      "Wash hands, cutting board, knives, and tongs with hot soapy water before touching cooked food or ready-to-eat garnishes.",
    conservativeAlternative:
      "Swap to a fresh clean plate and clean utensil before removing cooked food from the pan.",
  },
};

function matchesAny(text: unknown, keywords: string[]): boolean {
  if (typeof text !== "string") return false;
  const lower = text.toLowerCase();
  if (keywords.some((k) => lower.includes(k))) return true;
  const canonical = resolveEnglishCanonicalIngredient(text);
  if (canonical) {
    const canonLower = canonical.toLowerCase();
    if (keywords.some((k) => canonLower.includes(k))) return true;
  }
  const boldSegments = text.match(/\*\*([^*]+)\*\*/g);
  if (boldSegments) {
    for (const seg of boldSegments) {
      const inner = seg.replace(/\*\*/g, "").trim();
      const innerCanon = resolveEnglishCanonicalIngredient(inner)?.toLowerCase();
      if (innerCanon && keywords.some((k) => innerCanon.includes(k))) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Deterministically analyzes an ingredients list to identify necessary safety checks.
 */
export function identifyRequiredSafetyChecks(
  ingredients: { name: string }[],
): PracticalSafetyCheck[] {
  if (!ingredients || !Array.isArray(ingredients)) return [];
  const checks: PracticalSafetyCheck[] = [];
  let hasRawProtein = false;

  for (const ing of ingredients) {
    if (!ing?.name) continue;
    if (isCookedIngredient(ing.name)) continue;
    if (matchesAny(ing.name, POULTRY_KEYWORDS)) {
      if (!checks.some((c) => c.appliesTo === "poultry")) {
        checks.push(STANDARD_SAFETY_RULES["poultry"]!);
        hasRawProtein = true;
      }
    } else if (matchesAny(ing.name, MINCE_KEYWORDS)) {
      if (!checks.some((c) => c.appliesTo === "mince")) {
        checks.push(STANDARD_SAFETY_RULES["mince"]!);
        hasRawProtein = true;
      }
    } else if (matchesAny(ing.name, SEAFOOD_KEYWORDS)) {
      if (!checks.some((c) => c.appliesTo === "seafood")) {
        checks.push(STANDARD_SAFETY_RULES["seafood"]!);
        hasRawProtein = true;
      }
    } else if (matchesAny(ing.name, PORK_KEYWORDS)) {
      if (!checks.some((c) => c.appliesTo === "pork")) {
        checks.push(STANDARD_SAFETY_RULES["pork"]!);
        hasRawProtein = true;
      }
    } else if (matchesAny(ing.name, RED_MEAT_KEYWORDS)) {
      if (!checks.some((c) => c.appliesTo === "red_meat")) {
        checks.push(STANDARD_SAFETY_RULES["red_meat"]!);
        hasRawProtein = true;
      }
    } else if (matchesAny(ing.name, EGG_KEYWORDS)) {
      if (!checks.some((c) => c.appliesTo === "egg")) {
        checks.push(STANDARD_SAFETY_RULES["egg"]!);
      }
    }
  }

  if (hasRawProtein) {
    checks.push(STANDARD_SAFETY_RULES["cross_contamination"]!);
  }

  return checks;
}

/**
 * Annotates tier steps and metadata with structured safety checks.
 */
export function annotateTierWithSafety(tier: TierData | undefined): TierData {
  if (!tier) {
    return {
      id: "lazy",
      title: "Tier",
      badge: "1-Vessel",
      description: "",
      timeMinutes: 15,
      timeEstimate: "15 min",
      equipment: ["1 Pan"],
      keyTechnique: "Cook",
      ingredients: [],
      steps: [],
    };
  }

  const hasResolvedIngredients =
    Array.isArray(tier.ingredients) &&
    tier.ingredients.length > 0 &&
    !tier.ingredients.some((i) => (i.name || "").includes("{{"));

  const requiredChecks = identifyRequiredSafetyChecks(tier.ingredients || []);
  if (requiredChecks.length === 0) {
    if (hasResolvedIngredients) {
      // Pure plant-based / non-animal dish: strip any stale template-level animal safety checks
      const cleanedSteps = (tier.steps || []).map((step) => {
        if (step.safetyCheck && step.safetyCheck.appliesTo !== "reheating") {
          const { safetyCheck: _sc, safetyGate: _sg, ...rest } = step;
          return rest;
        }
        return step;
      });
      return { ...tier, steps: cleanedSteps };
    }
    return tier;
  }

  const primaryBioCheck =
    requiredChecks.find((c) => c.appliesTo !== "cross_contamination") || requiredChecks[0]!;

  const steps = (tier.steps || []).map((step) => {
    if (step.safetyCheck) {
      // If template had a generic "poultry" check but the actual ingredient is seafood/beef/pork/mince/egg, align it!
      if (
        hasResolvedIngredients &&
        step.safetyCheck.appliesTo !== "reheating" &&
        !requiredChecks.some((c) => c.appliesTo === step.safetyCheck!.appliesTo)
      ) {
        return {
          ...step,
          safetyCheck: primaryBioCheck,
          safetyGate: STANDARD_SAFETY_GATES[primaryBioCheck.appliesTo],
        };
      }
      if (!step.safetyGate) {
        return {
          ...step,
          safetyGate: STANDARD_SAFETY_GATES[step.safetyCheck.appliesTo],
        };
      }
      return step;
    }

    const lower = (step.instruction || "").toLowerCase();
    for (const check of requiredChecks) {
      if (check.appliesTo === "poultry" && matchesAny(lower, POULTRY_KEYWORDS)) {
        return {
          ...step,
          safetyCheck: check,
          safetyGate: STANDARD_SAFETY_GATES["poultry"],
        };
      }
      if (check.appliesTo === "mince" && matchesAny(lower, MINCE_KEYWORDS)) {
        return {
          ...step,
          safetyCheck: check,
          safetyGate: STANDARD_SAFETY_GATES["mince"],
        };
      }
      if (check.appliesTo === "seafood" && matchesAny(lower, SEAFOOD_KEYWORDS)) {
        return {
          ...step,
          safetyCheck: check,
          safetyGate: STANDARD_SAFETY_GATES["seafood"],
        };
      }
      if (check.appliesTo === "pork" && matchesAny(lower, PORK_KEYWORDS)) {
        return {
          ...step,
          safetyCheck: check,
          safetyGate: STANDARD_SAFETY_GATES["pork"],
        };
      }
      if (check.appliesTo === "red_meat" && matchesAny(lower, RED_MEAT_KEYWORDS)) {
        return {
          ...step,
          safetyCheck: check,
          safetyGate: STANDARD_SAFETY_GATES["red_meat"],
        };
      }
      if (check.appliesTo === "egg" && matchesAny(lower, EGG_KEYWORDS)) {
        return {
          ...step,
          safetyCheck: check,
          safetyGate: STANDARD_SAFETY_GATES["egg"],
        };
      }
    }
    return step;
  });

  // Ensure at least the primary protein cooking step carries the safety check and gate
  const hasStepCheck = steps.some((s) => s.safetyCheck !== undefined);
  if (!hasStepCheck && requiredChecks.length > 0 && steps.length > 0) {
    // Attach to first cooking step (or step 1)
    const primaryCheck = requiredChecks[0]!;
    steps[0] = {
      ...steps[0]!,
      safetyCheck: primaryCheck,
      safetyGate: STANDARD_SAFETY_GATES[primaryCheck.appliesTo],
    };
  }

  // If cross-contamination check is required, attach to the first raw handling step
  const crossCheck = requiredChecks.find((c) => c.appliesTo === "cross_contamination");
  if (
    crossCheck &&
    steps.length > 0 &&
    !steps.some((s) => s.safetyGate?.hazard === "cross_contamination")
  ) {
    const rawIndices = steps
      .map((s, idx) =>
        s.safetyGate &&
        s.safetyGate.hazard !== "cross_contamination" &&
        s.safetyGate.hazard !== "reheating"
          ? idx
          : -1,
      )
      .filter((idx) => idx >= 0);

    if (rawIndices.length > 1) {
      // Step 0 is raw handling prep (e.g. patting dry, slicing), assign cross_contamination to step 0
      const prepIdx = rawIndices[0]!;
      steps[prepIdx] = {
        ...steps[prepIdx]!,
        safetyCheck: crossCheck,
        safetyGate: STANDARD_SAFETY_GATES["cross_contamination"],
      };
    } else {
      const emptyIdx = steps.findIndex((s) => !s.safetyGate);
      if (emptyIdx >= 0) {
        steps[emptyIdx] = {
          ...steps[emptyIdx]!,
          safetyCheck: crossCheck,
          safetyGate: STANDARD_SAFETY_GATES["cross_contamination"],
        };
      } else if (steps.length > 1 && steps[1]?.safetyGate?.hazard !== "reheating") {
        steps[1] = {
          ...steps[1]!,
          safetyCheck: crossCheck,
          safetyGate: STANDARD_SAFETY_GATES["cross_contamination"],
        };
      }
    }
  }

  return {
    ...tier,
    steps,
  };
}
