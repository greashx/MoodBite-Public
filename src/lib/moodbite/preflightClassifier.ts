import type {
  AccentRole,
  IngredientStatus,
  MissingAccent,
  PantryItem,
  StrictnessLevel,
  VerifiedIngredient,
} from "./types";
import { isInedibleOrBizarre } from "./ingredientNormalizer";
import { cleanName, isIngredientMatch } from "./ingredientMatcher";

export { cleanName };

export const DEFAULT_STAPLES = [
  "cooking oil",
  "oil",
  "olive oil",
  "vegetable oil",
  "salt",
  "black pepper",
  "pepper",
  "water",
  "tap water",
];

export function normalizeIngredient(
  raw: unknown,
  defaultStatus: IngredientStatus = "HAVE",
): VerifiedIngredient {
  if (!raw) {
    return { name: "Ingredient", amount: "To taste", status: defaultStatus, substitutes: [] };
  }

  let name = "";
  let amount = "";
  let status = defaultStatus;
  let substitutes: string[] = [];
  let portionConfirmed: boolean | undefined = undefined;

  if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const rawName = obj["name"] || obj["item"] || obj["ingredient"] || obj["title"] || "";
    if (typeof rawName === "object" && rawName !== null) {
      const nameObj = rawName as Record<string, unknown>;
      name = String(nameObj["name"] || nameObj["text"] || nameObj["title"] || "");
    } else {
      name = String(rawName || "");
    }
    const rawAmount =
      obj["amount"] || obj["quantity"] || obj["measurement"] || obj["portion"] || "";
    if (typeof rawAmount === "object" && rawAmount !== null) {
      const amtObj = rawAmount as Record<string, unknown>;
      amount = String(amtObj["amount"] || amtObj["value"] || "");
    } else {
      amount = String(rawAmount || "");
    }
    if (typeof obj["status"] === "string") {
      status = obj["status"] as IngredientStatus;
    }
    substitutes = Array.isArray(obj["substitutes"]) ? obj["substitutes"].map((s) => String(s)) : [];
    if (typeof obj["portionConfirmed"] === "boolean") {
      portionConfirmed = obj["portionConfirmed"];
    }
  } else {
    name = String(raw).trim();
  }

  // 1. If name contains embedded amount via markdown bold:
  // e.g. "Chicken Strips\n**400g**", "Chicken Strips **400g**", "**400g** Chicken Strips", "**200g diced tofu** in cubes"
  if (name.includes("**")) {
    const leadingBoldMatch = name.match(/^\*\*([^*]+)\*\*\s*(.*)/s);
    if (leadingBoldMatch && leadingBoldMatch[1]) {
      const boldContent = leadingBoldMatch[1].trim();
      const remainder = (leadingBoldMatch[2] || "").trim();
      const splitMatch = boldContent.match(
        /^([\d/.\s]+(?:\s*(?:oz|g|kg|ml|l|tbsp|tsp|cup|cups|cloves?|slices?|pinch|can|cans|pieces?|pcs))?)\s+(.*)/i,
      );
      if (splitMatch && splitMatch[1] && splitMatch[2]) {
        // Bold starts with "200g diced tofu" — amount is leading, name follows
        if (!amount || amount === "To taste") amount = splitMatch[1].trim();
        name = (splitMatch[2] + (remainder ? " " + remainder : "")).trim();
      } else if (
        /^[\d/.\s]+(?:oz|g|kg|ml|l|tbsp|tsp|cup|cups|cloves?|slices?|pinch|can|cans|pieces?|pcs)?$/i.test(
          boldContent,
        )
      ) {
        // Bold is a pure measurement ("**400g**") — it is the amount
        if (!amount || amount === "To taste") amount = boldContent;
        name = remainder || boldContent;
      } else {
        // Bold is the ingredient NAME ("**Chicken Strips**") — remainder is the amount
        name = boldContent;
        // Only adopt remainder as amount if amount is not already set and remainder looks like a measurement
        const cleanRemainder = remainder
          .replace(/\*\*/g, "")
          .replace(/^\*+|\*+$/g, "")
          .trim();
        if (cleanRemainder && (!amount || amount === "To taste")) {
          // Check if the remainder (potentially bold-wrapped) is a measurement
          if (
            /^[\d/.\s]+(?:oz|g|kg|ml|l|tbsp|tsp|cup|cups|cloves?|slices?|pinch|can|cans|pieces?|pcs)?$/i.test(
              cleanRemainder,
            )
          ) {
            amount = cleanRemainder;
          } else {
            // Remainder is extra descriptor text — append to name
            name = (boldContent + " " + cleanRemainder).trim();
          }
        }
      }
      if (name.toLowerCase() === "to taste") {
        name = amount;
        amount = "To taste";
      }
    } else {
      const trailingBoldMatch = name.match(/^(.*?)(?:\s*[\n\r]+\s*|\s+)\*\*([^*]+)\*\*\s*$/s);
      if (trailingBoldMatch && trailingBoldMatch[1] && trailingBoldMatch[2]) {
        const leadingText = trailingBoldMatch[1].trim();
        const boldText = trailingBoldMatch[2].trim();
        if (!amount || amount === "To taste") {
          amount = boldText;
        }
        name = leadingText;
      } else {
        const genericMatch = name.match(/\*\*([^*]+)\*\*/);
        if (genericMatch && genericMatch[1] && (!amount || amount === "To taste")) {
          const matchedVal = genericMatch[1].trim();
          if (
            /^[\d/.\s]+(?:oz|g|kg|ml|l|tbsp|tsp|cup|cups|cloves?|slices?|pinch|can|cans|pieces?|pcs)?$/i.test(
              matchedVal,
            )
          ) {
            amount = matchedVal;
            name = name.replace(/\*\*([^*]+)\*\*/, "").trim();
          }
        }
      }
    }
  }

  // 2. Parentheses extraction if amount still missing: e.g. "Chicken Strips (400g)"
  if (!amount || amount === "To taste") {
    const parenMatch = name.match(/^(.*?)\s*\((.*?)\)$/);
    if (parenMatch && parenMatch[1] && parenMatch[2]) {
      name = parenMatch[1].trim();
      amount = parenMatch[2].trim();
    } else {
      const parsedMatch = name.match(
        /^([\d/.\s]+(?:\s*(?:oz|g|kg|ml|l|tbsp|tsp|cup|cups|cloves?|slices?|pinch|can|cans))?)\s+(.*)/i,
      );
      if (parsedMatch && parsedMatch[1] && parsedMatch[2]) {
        amount = parsedMatch[1].trim();
        name = parsedMatch[2].trim();
      }
    }
  }

  // 3. Strip all remaining markdown, stray asterisks and newlines from name and amount
  name = name
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*\*/g, "")
    .replace(/^\*+|\*+$/g, "")
    .replace(/[\n\r]+/g, " ")
    .replace(/^,\s*/, "")
    .replace(/^of\s+/i, "")
    .replace(/\s+/g, " ")
    .trim();

  amount = amount
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/\*\*/g, "")
    .replace(/^\*+|\*+$/g, "")
    .replace(/[\n\r]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!name) name = "Ingredient";
  if (!amount) amount = "To taste";

  return {
    name,
    amount,
    status,
    substitutes,
    ...(portionConfirmed !== undefined ? { portionConfirmed } : {}),
  };
}

export function normalizeMissingAccent(raw: unknown): MissingAccent {
  if (!raw || typeof raw === "boolean") {
    return { name: "Garnish", amount: "to taste", reason: "Enhances flavor" };
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) {
      return { name: "Garnish", amount: "to taste", reason: "Enhances flavor" };
    }
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (parsed && typeof parsed === "object") return normalizeMissingAccent(parsed);
      } catch {
        // fall through to plain string
      }
    }
    return { name: trimmed, amount: "to taste", reason: "Enhances flavor" };
  }
  if (typeof raw === "object" && raw !== null) {
    const obj = raw as Record<string, unknown>;
    let name: unknown =
      obj["name"] || obj["item"] || obj["ingredient"] || obj["accent"] || obj["title"];
    if (typeof name === "object" && name !== null) {
      const nameObj = name as Record<string, unknown>;
      name =
        nameObj["name"] || nameObj["text"] || nameObj["title"] || nameObj["value"] || "Garnish";
    }
    const amount = obj["amount"] || obj["quantity"] || obj["portion"];
    const reason = obj["reason"] || obj["description"];
    const validRoles: AccentRole[] = ["acid", "crunch", "herb", "umami", "sweet_heat"];
    let role: AccentRole | undefined = undefined;
    if (typeof obj["role"] === "string") {
      const cleanRole = obj["role"].toLowerCase().trim().replace(/[-\s]/g, "_") as AccentRole;
      if (validRoles.includes(cleanRole)) {
        role = cleanRole;
      }
    }
    return {
      name:
        String(name || "Garnish")
          .trim()
          .slice(0, 100) || "Garnish",
      amount:
        String(amount || "to taste")
          .trim()
          .slice(0, 50) || "to taste",
      reason:
        String(reason || "Enhances flavor")
          .trim()
          .slice(0, 200) || "Enhances flavor",
      ...(role ? { role } : {}),
    };
  }
  return {
    name: String(raw).trim().slice(0, 100) || "Garnish",
    amount: "to taste",
    reason: "Enhances flavor",
  };
}

export function stemIngredient(name: string): string {
  const s = cleanName(name);
  if (s.endsWith("ies")) return s.slice(0, -3) + "y";
  if (
    s.endsWith("oes") ||
    s.endsWith("shes") ||
    s.endsWith("ches") ||
    s.endsWith("xes") ||
    s.endsWith("sses")
  ) {
    return s.slice(0, -2);
  }
  if (s.endsWith("s") && !s.endsWith("ss")) return s.slice(0, -1);
  return s;
}

const edibleNameCache = new Map<string, boolean>();

function isEdibleCached(name: string): boolean {
  const key = name.toLowerCase().trim();
  if (!key) return false;
  const hit = edibleNameCache.get(key);
  if (hit !== undefined) return hit;
  const edible = !isInedibleOrBizarre(name);
  if (edibleNameCache.size > 1000) {
    edibleNameCache.clear();
  }
  edibleNameCache.set(key, edible);
  return edible;
}

export function matchesPantry(ingredientName: string, pantry: PantryItem[]): boolean {
  if (!ingredientName || !pantry || pantry.length === 0) return false;
  const cleaned = cleanName(ingredientName);
  if (!cleaned) return false;
  const stem = stemIngredient(cleaned);

  const edibleItems: PantryItem[] = [];

  // Pass 1: O(N) fast exact and stem check before expensive fuzzy matching
  for (let i = 0; i < pantry.length; i++) {
    const p = pantry[i];
    if (!p || p.isInedible || !p.name || !isEdibleCached(p.name)) continue;
    edibleItems.push(p);
    const pClean = cleanName(p.name);
    if (!pClean) continue;
    if (cleaned === pClean) return true;
    if (stem === stemIngredient(pClean)) return true;
  }

  // Pass 2: Deep culinary fuzzy and cross-language matching
  for (let i = 0; i < edibleItems.length; i++) {
    const p = edibleItems[i]!;
    if (isIngredientMatch(p.name, ingredientName)) return true;
  }

  return false;
}

export function matchesStaples(ingredientName: string, staples: string[]): boolean {
  if (!ingredientName || !staples || staples.length === 0) return false;
  const cleaned = cleanName(ingredientName);
  if (!cleaned) return false;
  const stem = stemIngredient(cleaned);

  for (let i = 0; i < staples.length; i++) {
    const s = staples[i];
    if (!s) continue;
    const sClean = cleanName(s);
    if (!sClean) continue;
    if (cleaned === sClean) return true;
    if (stem === stemIngredient(sClean)) return true;
  }

  for (let i = 0; i < staples.length; i++) {
    const s = staples[i];
    if (!s) continue;
    if (isIngredientMatch(s, ingredientName)) return true;
  }

  return false;
}

export function isQuantityUncertain(
  ingredient: VerifiedIngredient,
  pantry: PantryItem[] = [],
): boolean {
  if (ingredient.portionConfirmed) {
    return false;
  }

  const matchedPantry = pantry.find((p) => {
    const pClean = cleanName(p?.name);
    const iClean = cleanName(ingredient.name);
    return (
      pClean && iClean && (pClean === iClean || pClean.includes(iClean) || iClean.includes(pClean))
    );
  });

  if (
    matchedPantry &&
    (!matchedPantry.amount ||
      matchedPantry.amount.trim() === "" ||
      matchedPantry.amount.toLowerCase() === "some")
  ) {
    return true;
  }

  const amt = (ingredient.amount || "").toLowerCase().trim();
  if (
    !amt ||
    amt === "to taste" ||
    amt === "as needed" ||
    amt === "some" ||
    amt === "uncertain" ||
    amt === "required"
  ) {
    const clean = cleanName(ingredient.name);
    if (
      /(chicken|beef|steak|pork|fish|salmon|tofu|shrimp|pasta|rice|noodles|potatoes|quinoa|lentils|beans)/i.test(
        clean,
      )
    ) {
      return true;
    }
  }

  return false;
}

export const STRICT_STAPLES_WHITELIST = [
  "cooking oil",
  "oil",
  "salt",
  "black pepper",
  "pepper",
  "water",
  "tap water",
];

export function getAssumedStaplesStrictnessInfo(strictness: StrictnessLevel) {
  switch (strictness) {
    case "strict":
      return {
        label: "Strict Mode",
        badge: "Strict Staples Only",
        description:
          "Strict mode enforces cooking only with confirmed pantry items plus essential baseline staples (cooking oil, salt, black pepper, water).",
        allowedSummary: "Cooking Oil, Salt, Black Pepper, Water",
      };
    case "staples":
      return {
        label: "Staples Mode",
        badge: "Standard Kitchen Staples",
        description:
          "Assumes standard household kitchen pantry essentials (cooking fats, vinegars, alliums, standard seasonings).",
        allowedSummary: "Oils, Butter, Salt, Pepper, Vinegars, Soy Sauce, Basic Spices",
      };
    case "inspire":
      return {
        label: "Inspire Mode",
        badge: "Extended Pantry & Accents",
        description:
          "Assumes extended seasonings, culinary fats, aromatics, and up to 2 creative culinary hero accents.",
        allowedSummary: "All Fats, Vinegars, Aromatics, Specialty Condiments & Accents",
      };
  }
}
