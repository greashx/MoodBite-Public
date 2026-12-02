import { type TierData, type TierId, type PantryItem, type VerifiedIngredient } from "./types";

export interface FeasibilityAuditResult {
  valid: boolean;
  issues: string[];
  lazySingleVesselValid: boolean;
  hardwareValid: boolean;
  ingredientReferencesValid: boolean;
  quantityAccuracyValid: boolean;
  pantryQuantityValid: boolean;
}

const MULTI_VESSEL_KEYWORDS = [
  "another pan",
  "second pan",
  "second pot",
  "another pot",
  "separate skillet",
  "in a separate pan",
  "in a separate pot",
  "colander to drain",
  "drain in a colander",
  "transfer to a bowl and cook in the same pan",
  "transfer to a plate",
  "set aside on a plate",
  "set aside in a bowl",
  "drain pasta in a colander",
  "drain the pasta",
];

const OVEN_COOKING_KEYWORDS = [
  "preheat oven",
  "preheat the oven",
  "bake at",
  "roast in the oven",
  "baking sheet",
  "roasting pan",
  "broil on high",
  "casserole dish into the oven",
];

const COMMON_AUXILIARY_WORDS = [
  "water",
  "tap water",
  "boiling water",
  "salt",
  "black pepper",
  "pepper",
  "oil",
  "olive oil",
  "cooking oil",
  "cooking spray",
  "high heat",
  "medium heat",
  "low heat",
  "minutes",
  "seconds",
  "pan heat",
  "residual heat",
  "sauce",
  "pan sauce",
  "fond",
  "drippings",
  "broth",
  "pan juices",
  "garnish",
  "seasoning",
  "egg yolks",
  "egg whites",
  "yolks",
  "whites",
];

const CULINARY_PART_SYNONYMS: Record<string, string[]> = {
  egg: ["yolk", "yolks", "white", "whites", "egg yolk", "egg yolks", "egg white", "egg whites"],
  lemon: ["lemon juice", "lemon zest", "zest", "juice"],
  lime: ["lime juice", "lime zest", "zest", "juice"],
  garlic: ["garlic clove", "garlic cloves", "clove", "cloves", "minced garlic", "garlic paste"],
  onion: ["green onion", "scallion", "scallions", "diced onion", "chopped onion", "sliced onion"],
  chicken: [
    "breast",
    "thigh",
    "thighs",
    "cutlet",
    "cutlets",
    "tender",
    "tenders",
    "drumstick",
    "wing",
    "wings",
  ],
  pork: ["pork chop", "pork loin", "tenderloin", "ribs", "belly", "bacon"],
  beef: ["steak", "sirloin", "ribeye", "flank", "brisket", "chuck"],
  herb: ["leaves", "sprig", "sprigs", "stems"],
  parsley: ["parsley leaves", "chopped parsley"],
  cilantro: ["cilantro leaves", "chopped cilantro"],
  chive: ["chives", "chopped chives"],
};

function cleanWordForMatch(w: string): string {
  return w
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

function singularizeForMatch(word: string): string {
  const w = cleanWordForMatch(word);
  if (w.endsWith("ies") && w.length > 4) return w.slice(0, -3) + "y";
  if (w.endsWith("es") && w.length > 3) {
    if (w.endsWith("ches") || w.endsWith("shes") || w.endsWith("sses") || w.endsWith("xes")) {
      return w.slice(0, -2);
    }
    return w.slice(0, -1);
  }
  if (w.endsWith("s") && !w.endsWith("ss") && w.length > 2) return w.slice(0, -1);
  return w;
}

export function areIngredientsMatched(stepIngName: string, declaredName: string): boolean {
  if (!stepIngName || !declaredName) return false;
  const sClean = stepIngName.replace(/[*_]/g, "").toLowerCase().trim();
  const dClean = declaredName.replace(/[*_]/g, "").toLowerCase().trim();

  // 1. Direct equality or substring containment
  if (sClean === dClean || sClean.includes(dClean) || dClean.includes(sClean)) {
    return true;
  }

  // 2. Singularized comparison
  const sWords = sClean.split(/\s+/).map(singularizeForMatch).filter(Boolean);
  const dWords = dClean.split(/\s+/).map(singularizeForMatch).filter(Boolean);

  const sSingular = sWords.join(" ");
  const dSingular = dWords.join(" ");

  if (sSingular === dSingular || sSingular.includes(dSingular) || dSingular.includes(sSingular)) {
    return true;
  }

  // 3. Significant word intersection (length >= 3)
  for (const dw of dWords) {
    if (dw.length >= 3 && sWords.includes(dw)) {
      return true;
    }
  }

  // 4. Culinary part / derivative synonyms
  for (const [root, synonyms] of Object.entries(CULINARY_PART_SYNONYMS)) {
    const rootSingular = singularizeForMatch(root);
    const dMatchesRoot = dWords.includes(rootSingular) || dSingular.includes(rootSingular);
    if (dMatchesRoot) {
      for (const syn of synonyms) {
        const synSingular = syn.split(/\s+/).map(singularizeForMatch).join(" ");
        if (
          sClean.includes(syn) ||
          sSingular.includes(synSingular) ||
          sWords.includes(synSingular)
        ) {
          return true;
        }
      }
    }
  }

  return false;
}

export const PURE_MEASUREMENT_REGEX =
  /^(?:[\d/.\s]+(?:\s*(?:g|kg|mg|ml|l|liter|liters|litre|litres|tbsp|tablespoon|tablespoons|tsp|teaspoon|teaspoons|cup|cups|oz|ounce|ounces|lb|lbs|pound|pounds|pinch|pinches|cloves?|slices?|pieces?|pcs|can|cans|handfuls?|bunches?|sprigs?|stalks?|dashes?|drops?|minutes?|mins?|seconds?|secs?|hours?|hrs?))?|a pinch|to taste|pinch|dash)$/i;

export function isPureMeasurement(str: string): boolean {
  if (!str) return false;
  const s = str.replace(/[*_]/g, "").trim().toLowerCase();
  return PURE_MEASUREMENT_REGEX.test(s);
}

export function parseQuantityNumber(numStr: string): number | null {
  if (!numStr) return null;
  const s = numStr.trim().replace(",", ".");

  // Mixed fraction: e.g. "1 1/2" or "2 1/4"
  if (s.includes(" ") && s.includes("/")) {
    const [wholePart, fracPart] = s.split(/\s+/);
    if (wholePart && fracPart && fracPart.includes("/")) {
      const whole = parseFloat(wholePart);
      const [numStr, denStr] = fracPart.split("/");
      const num = parseFloat(numStr || "0");
      const den = parseFloat(denStr || "1");
      if (!isNaN(whole) && !isNaN(num) && !isNaN(den) && den !== 0) {
        return whole + num / den;
      }
    }
  }

  // Simple fraction: e.g. "1/2" or "3/4"
  if (s.includes("/")) {
    const fracParts = s.split("/");
    const num = parseFloat(fracParts[0] || "0");
    const den = parseFloat(fracParts[1] || "1");
    if (!isNaN(num) && !isNaN(den) && den !== 0) {
      return num / den;
    }
    return null;
  }

  const val = parseFloat(s);
  return isNaN(val) ? null : val;
}

export function parseNumericQuantity(amountStr: string): { value: number; unit: string } | null {
  if (!amountStr) return null;
  const clean = amountStr.replace(/[*_]/g, "").trim();
  // Match mixed fractions, decimals, or integers followed by optional unit
  const match = clean.match(/^([\d\s.,/]+?)\s*([a-zA-Z]+.*)?$/);
  if (!match || !match[1]) return null;

  const numVal = parseQuantityNumber(match[1]);
  if (numVal === null || isNaN(numVal)) return null;

  const unit = (match[2] || "").toLowerCase().trim();
  return { value: numVal, unit };
}

const WEIGHT_CONVERSIONS_TO_GRAMS: Record<string, number> = {
  g: 1,
  gram: 1,
  grams: 1,
  kg: 1000,
  kilogram: 1000,
  kilograms: 1000,
  mg: 0.001,
  milligram: 0.001,
  milligrams: 0.001,
  oz: 28.3495,
  ounce: 28.3495,
  ounces: 28.3495,
  lb: 453.592,
  lbs: 453.592,
  pound: 453.592,
  pounds: 453.592,
};

const VOLUME_CONVERSIONS_TO_ML: Record<string, number> = {
  ml: 1,
  milliliter: 1,
  milliliters: 1,
  l: 1000,
  liter: 1000,
  liters: 1000,
  litre: 1000,
  litres: 1000,
  tbsp: 15,
  tablespoon: 15,
  tablespoons: 15,
  tsp: 5,
  teaspoon: 5,
  teaspoons: 5,
  cup: 240,
  cups: 240,
  "fl oz": 29.5735,
  "fl. oz": 29.5735,
  "fluid ounce": 29.5735,
  "fluid ounces": 29.5735,
  pt: 473,
  pint: 473,
  pints: 473,
  qt: 946,
  quart: 946,
  quarts: 946,
};

export function normalizeUnitAndValue(amountStr: string): {
  baseValue: number;
  unitClass: "weight" | "volume" | "count" | "other";
  rawUnit: string;
} | null {
  const parsed = parseNumericQuantity(amountStr);
  if (!parsed) return null;
  const unit = parsed.unit.toLowerCase().trim();

  if (WEIGHT_CONVERSIONS_TO_GRAMS[unit]) {
    return {
      baseValue: parsed.value * WEIGHT_CONVERSIONS_TO_GRAMS[unit]!,
      unitClass: "weight",
      rawUnit: unit,
    };
  }

  if (VOLUME_CONVERSIONS_TO_ML[unit]) {
    return {
      baseValue: parsed.value * VOLUME_CONVERSIONS_TO_ML[unit]!,
      unitClass: "volume",
      rawUnit: unit,
    };
  }

  const countUnits = [
    "pcs",
    "piece",
    "pieces",
    "clove",
    "cloves",
    "slice",
    "slices",
    "can",
    "cans",
    "egg",
    "eggs",
    "stalk",
    "stalks",
    "",
  ];
  if (countUnits.includes(unit)) {
    return {
      baseValue: parsed.value,
      unitClass: "count",
      rawUnit: unit,
    };
  }

  return {
    baseValue: parsed.value,
    unitClass: "other",
    rawUnit: unit,
  };
}

export function doesDemandExceedPantryHolding(
  demandedAmount: string,
  holdingAmount: string,
  marginMultiplier = 1.5,
): boolean {
  const demanded = normalizeUnitAndValue(demandedAmount);
  const holding = normalizeUnitAndValue(holdingAmount);
  if (!demanded || !holding) return false;

  // If either is "other", we cannot compare unless raw units match exactly
  if (demanded.unitClass === "other" || holding.unitClass === "other") {
    if (!demanded.rawUnit || demanded.rawUnit !== holding.rawUnit) return false;
    return demanded.baseValue > holding.baseValue * marginMultiplier;
  }

  // If both are count units, ensure units are compatible (same unit or generic piece/pcs/count)
  if (demanded.unitClass === "count" && holding.unitClass === "count") {
    const isGenericCount = (u: string) => ["pcs", "piece", "pieces", ""].includes(u);
    const unitsMatch =
      demanded.rawUnit === holding.rawUnit ||
      (isGenericCount(demanded.rawUnit) && isGenericCount(holding.rawUnit));
    if (!unitsMatch) return false;
    return demanded.baseValue > holding.baseValue * marginMultiplier;
  }

  // Compare if they share the same unit class (weight or volume)
  if (demanded.unitClass !== holding.unitClass) return false;

  return demanded.baseValue > holding.baseValue * marginMultiplier;
}

/**
 * Audits a tier for mechanical feasibility, physical single-vessel constraints,
 * declared ingredient references, quantity consistency, and pantry holdings sanity.
 */
export function auditTierFeasibility(
  tier: TierData | undefined,
  availableHardware: string[] = ["Stovetop", "Pan"],
  pantryHoldings: PantryItem[] = [],
): FeasibilityAuditResult {
  const issues: string[] = [];
  let lazySingleVesselValid = true;
  let hardwareValid = true;
  let ingredientReferencesValid = true;
  let quantityAccuracyValid = true;
  let pantryQuantityValid = true;

  if (!tier) {
    return {
      valid: true,
      issues: [],
      lazySingleVesselValid: true,
      hardwareValid: true,
      ingredientReferencesValid: true,
      quantityAccuracyValid: true,
      pantryQuantityValid: true,
    };
  }

  const hardwareNormalized = (availableHardware || []).map((h) =>
    typeof h === "string" ? h.toLowerCase() : "",
  );
  const hasOven = hardwareNormalized.some((h) => h.includes("oven"));
  const tierEquipment = tier.equipment || [];
  const tierSteps = tier.steps || [];
  const declaredIngredients = tier.ingredients || [];
  const declaredNames = declaredIngredients.map((i) =>
    typeof i?.name === "string" ? i.name.toLowerCase().trim() : "",
  );

  // 1. Lazy Tier Constraints
  if (tier.id === "lazy") {
    // Equipment length must be exactly 1
    if (tierEquipment.length > 1) {
      lazySingleVesselValid = false;
      issues.push(
        `Lazy tier must use exactly 1 vessel, but specified ${tierEquipment.length}: [${tierEquipment.join(", ")}].`,
      );
    }

    // Step text check for multi-vessel mechanics
    for (const step of tierSteps) {
      const lower = (step.instruction || "").toLowerCase();
      for (const phrase of MULTI_VESSEL_KEYWORDS) {
        if (lower.includes(phrase)) {
          lazySingleVesselValid = false;
          issues.push(
            `Lazy tier step ${step.stepNumber} violates single-vessel constraint: "${phrase}".`,
          );
        }
      }
    }
  }

  // 2. Hardware Compatibility Audit
  if (!hasOven) {
    for (const step of tierSteps) {
      const lower = (step.instruction || "").toLowerCase();
      for (const phrase of OVEN_COOKING_KEYWORDS) {
        if (lower.includes(phrase)) {
          hardwareValid = false;
          issues.push(
            `Step ${step.stepNumber} requires Oven cooking ("${phrase}"), but user kitchen lacks an Oven.`,
          );
        }
      }
    }
  }

  // 3. Step Ingredient References & Accurate Quantities Audit
  for (const step of tierSteps) {
    const boldMatches = (step.instruction || "").match(/\*\*([^*]+)\*\*/g) || [];
    let lastSearchIndex = 0;

    for (const rawMatch of boldMatches) {
      const text = rawMatch.replace(/\*\*/g, "").toLowerCase().trim();
      const matchPos = (step.instruction || "").indexOf(rawMatch, lastSearchIndex);
      if (matchPos !== -1) {
        lastSearchIndex = matchPos + rawMatch.length;
      }

      // Check if the bold token is purely a measurement / quantity / unit (e.g. "**400g**", "**10 minutes**", "**1 tbsp**")
      if (isPureMeasurement(text)) {
        const stepAmount = text;
        let matchingDeclared: VerifiedIngredient | undefined = undefined;

        // 1. Look ahead in step instruction right after the bold measurement (e.g. "Add **400g** chicken strips")
        const followingSlice =
          matchPos !== -1
            ? (step.instruction || "").slice(
                matchPos + rawMatch.length,
                matchPos + rawMatch.length + 60,
              )
            : "";
        const cleanFollowing = followingSlice
          .toLowerCase()
          .replace(/^[\s,;:()-]+/, "")
          .replace(/^(?:of|fresh|diced|sliced|chopped|minced|shredded)\s+/i, "")
          .replace(/^\*\*([^*]+)\*\*/, "$1")
          .trim();

        for (const d of declaredIngredients) {
          const dName =
            typeof d?.name === "string" ? d.name.replace(/[*_]/g, "").toLowerCase().trim() : "";
          if (dName && dName.length > 1) {
            if (
              cleanFollowing.startsWith(dName) ||
              (dName.length > 3 && cleanFollowing.slice(0, 35).includes(dName))
            ) {
              matchingDeclared = d;
              break;
            }
          }
        }

        // 2. If not matched ahead, check preceding text immediately before (e.g. "chicken strips (**400g**)")
        if (!matchingDeclared && matchPos !== -1) {
          const precedingSlice = (step.instruction || "").slice(
            Math.max(0, matchPos - 50),
            matchPos,
          );
          const cleanPreceding = precedingSlice
            .toLowerCase()
            .replace(/[\s()]+$/, "")
            .replace(/\*\*([^*]+)\*\*$/, "$1")
            .trim();

          for (const d of declaredIngredients) {
            const dName =
              typeof d?.name === "string" ? d.name.replace(/[*_]/g, "").toLowerCase().trim() : "";
            if (dName && dName.length > 1) {
              if (areIngredientsMatched(cleanPreceding, dName)) {
                matchingDeclared = d;
                break;
              }
            }
          }
        }

        // If a declared ingredient is matched, audit quantity accuracy
        if (matchingDeclared && stepAmount && matchingDeclared.amount) {
          const stepParsed = parseNumericQuantity(stepAmount);
          const declaredParsed = parseNumericQuantity(matchingDeclared.amount);

          if (
            stepParsed &&
            declaredParsed &&
            stepParsed.unit === declaredParsed.unit &&
            stepParsed.unit !== ""
          ) {
            if (stepParsed.value > declaredParsed.value * 1.5) {
              quantityAccuracyValid = false;
              issues.push(
                `Step ${step.stepNumber} specifies "${stepAmount}" for ${matchingDeclared.name}, which exceeds declared total "${matchingDeclared.amount}".`,
              );
            }
          }
        }

        // Pure measurement without an undeclared ingredient is NOT an undeclared ingredient: skip
        continue;
      }

      // Not a pure measurement: Extract leading measurement and ingredient name
      const splitMatch = text.match(
        /^([\d/.\s]+(?:g|kg|ml|l|tbsp|tsp|cup|cups|pinch|cloves?|slices?|oz|pcs)?)\s+(.*)/i,
      );
      let stepAmount = "";
      let stepIngName = text;

      if (splitMatch && splitMatch[1] && splitMatch[2]) {
        stepAmount = splitMatch[1].trim();
        stepIngName = splitMatch[2].trim();
      } else {
        stepIngName = text
          .replace(/^[\d/.\s]+(?:g|kg|ml|l|tbsp|tsp|cup|cups|pinch|cloves?|slices?|oz)?\s*/i, "")
          .trim();
      }

      // If what remains is a pure measurement or too short, skip
      if (isPureMeasurement(stepIngName) || stepIngName.length <= 2) {
        continue;
      }

      const matchingDeclared = declaredIngredients.find((d) => {
        const dName =
          typeof d?.name === "string" ? d.name.replace(/[*_]/g, "").toLowerCase().trim() : "";
        // Skip comparing against declared ingredients whose name itself is a pure measurement
        // (malformed entries where name/amount were swapped during normalisation)
        if (isPureMeasurement(dName)) return false;
        return dName && areIngredientsMatched(stepIngName, dName);
      });

      if (!matchingDeclared) {
        const isCommonAuxiliary = COMMON_AUXILIARY_WORDS.some((w) => stepIngName.includes(w));
        if (!isCommonAuxiliary) {
          ingredientReferencesValid = false;
          issues.push(
            `Step ${step.stepNumber} references undeclared ingredient: "${stepIngName}".`,
          );
        }
      } else if (stepAmount && matchingDeclared.amount) {
        // Validate quantity accuracy between step mention and declared amount
        const stepParsed = parseNumericQuantity(stepAmount);
        const declaredParsed = parseNumericQuantity(matchingDeclared.amount);

        if (
          stepParsed &&
          declaredParsed &&
          stepParsed.unit === declaredParsed.unit &&
          stepParsed.unit !== ""
        ) {
          // If the step amount is vastly greater than the declared total amount (e.g. 500g vs 150g)
          if (stepParsed.value > declaredParsed.value * 1.5) {
            quantityAccuracyValid = false;
            issues.push(
              `Step ${step.stepNumber} specifies "${stepAmount}" for ${matchingDeclared.name}, which exceeds declared total "${matchingDeclared.amount}".`,
            );
          }
        }
      }
    }
  }

  // 4. Pantry Holdings Quantity Sanity Check
  if (Array.isArray(pantryHoldings) && pantryHoldings.length > 0) {
    for (const d of declaredIngredients) {
      const dName =
        typeof d?.name === "string" ? d.name.replace(/[*_]/g, "").toLowerCase().trim() : "";
      if (!dName || isPureMeasurement(dName)) continue;

      const matchingHolding = pantryHoldings.find((p) => {
        const pName =
          typeof p?.name === "string" ? p.name.replace(/[*_]/g, "").toLowerCase().trim() : "";
        if (!pName) return false;
        return dName === pName || dName.includes(pName) || pName.includes(dName);
      });

      if (matchingHolding && matchingHolding.amount && d.amount) {
        if (doesDemandExceedPantryHolding(d.amount, matchingHolding.amount, 1.5)) {
          pantryQuantityValid = false;
          quantityAccuracyValid = false;
          issues.push(
            `Ingredient "${d.name}" demands "${d.amount}", which exceeds pantry holding of "${matchingHolding.amount}".`,
          );
        }
      }
    }
  }

  const valid =
    lazySingleVesselValid &&
    hardwareValid &&
    ingredientReferencesValid &&
    quantityAccuracyValid &&
    pantryQuantityValid &&
    issues.length === 0;

  return {
    valid,
    issues,
    lazySingleVesselValid,
    hardwareValid,
    ingredientReferencesValid,
    quantityAccuracyValid,
    pantryQuantityValid,
  };
}
