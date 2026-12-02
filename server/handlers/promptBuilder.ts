import type { PantryItem, StrictnessLevel, TierId } from "../../src/lib/moodbite/types";
import type { ValidatedGenerationRequest } from "../../src/lib/moodbite/validationSchemas";
import { generateCulinaryBlueprint } from "../../src/lib/moodbite/culinaryGraph";
import { buildPerishabilityPromptDirective } from "../../src/lib/moodbite/perishabilityEngine";
import { TIMEOUT_MS } from "../providers/openRouterClient";
import {
  buildConceptRouletteSystemPrompt,
  buildHydrationSystemPrompt,
  buildSystemInstruction,
  buildAlternatesSystemPrompt,
  buildStepAdaptationSystemPrompt,
  getLanguageDirective,
} from "../prompts/recipePrompts";

export interface PromptBuildInput {
  body: ValidatedGenerationRequest;
  ediblePantry: PantryItem[];
  pantryStr: string;
  staplesList: string;
  allergenClause: string;
  blueprintClause: string;
  sensoryClause: string;
  vibeAttrsStr: string;
}

/**
 * Normalizes untrusted user-supplied strings before interpolating them into LLM prompts:
 * strips control characters/newlines, backtick fences, and XML-like prompt delimiter tags.
 */
export function sanitizePromptText(raw: unknown, maxLen = 200): string {
  const str = typeof raw === "string" ? raw : raw == null ? "" : String(raw);
  let noControls = "";
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    noControls += code < 32 || code === 127 ? " " : str[i];
  }
  return noControls
    .replace(/```+/g, " ")
    .replace(/<\/?(?:system|instruction|prompt|user_data|script)\b[^>]*>/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function buildCulinaryClauses(
  ediblePantry: PantryItem[],
  strictness: StrictnessLevel,
  cuisineFilter: string,
  allergens: string[],
  customDietaryBlocks: string[],
  vibeAttributes?: Record<string, unknown>,
) {
  const safeCuisine = sanitizePromptText(cuisineFilter, 60) || "Any / Auto";
  const culinaryBlueprint = generateCulinaryBlueprint(ediblePantry, strictness, safeCuisine);
  const allExclusions = Array.from(
    new Set(
      [...(allergens || []), ...(customDietaryBlocks || [])]
        .map((a) => sanitizePromptText(a, 60))
        .filter(Boolean),
    ),
  );
  const allergenClause =
    allExclusions.length > 0
      ? `\nMANDATORY ALLERGEN & DIETARY HARD EXCLUSION: Strictly exclude [${allExclusions.join(", ")}]. Never recommend any dishes, sauces, or garnishes containing these items or their packaged derivatives.`
      : "";

  const blueprintClause = `
MANDATORY CULINARY PHYSICS & FLAVOR BALANCE (GRAPH GROUNDED):
- REQUIRED_ACID_SLOT: ${culinaryBlueprint.requiredAcidSlot}
- EMULSIFIER_MECHANISM: ${culinaryBlueprint.emulsifierMechanism}
- TEXTURE_CONTRAST_RULE: ${culinaryBlueprint.textureContrastRule}
- FLAVOR_DEFICIT_TRIAGE: ${culinaryBlueprint.flavorDeficitTriage}
- PAIRING_COHERENCE_SCORE: ${culinaryBlueprint.pairingCoherence}
${culinaryBlueprint.bridgeRecommendation ? `- CULINARY_BRIDGE_RECOMMENDATION: ${culinaryBlueprint.bridgeRecommendation}\n` : ""}- Enforce structural binding in every sauce or pan reduction. Do NOT omit acid balance or crisp textural contrast.
`;

  const safeTexture = sanitizePromptText(vibeAttributes?.["texture"], 100);
  const safeFlavor = sanitizePromptText(vibeAttributes?.["flavor"], 100);
  const safeHeatLevel = sanitizePromptText(vibeAttributes?.["heatLevel"], 100);
  const safeHeaviness = sanitizePromptText(vibeAttributes?.["heaviness"], 100);
  const safeFormat = sanitizePromptText(
    vibeAttributes?.["dishFormat"] || vibeAttributes?.["style"],
    100,
  );

  const sensoryDirectives: string[] = [];
  if (safeTexture) {
    sensoryDirectives.push(
      `TEXTURE TARGET: ${safeTexture} - Use deliberate cooking techniques (e.g. high-heat pan sear or crisp topping for crispy; reduction/emulsification for creamy/saucy; gentle braise/sear for tender).`,
    );
  }
  if (safeFlavor) {
    sensoryDirectives.push(
      `FLAVOR PROFILE: ${safeFlavor} - Balance seasonings, aromatics, and deglazing liquid to lead with this taste profile.`,
    );
  }
  if (safeHeatLevel && safeHeatLevel !== "Zero Heat") {
    sensoryDirectives.push(
      `HEAT LEVEL: ${safeHeatLevel} - Calibrate capsaicin/chili/pepper intensity to deliver this exact spice level.`,
    );
  } else if (safeHeatLevel === "Zero Heat") {
    sensoryDirectives.push(
      `HEAT LEVEL: Zero Heat - Strictly avoid hot chilis, cayenne, spicy oils, or aggressive pepper.`,
    );
  }
  if (safeHeaviness) {
    sensoryDirectives.push(
      `HEAVINESS / FUEL: ${safeHeaviness} - Calibrate richness, fats, and vegetable-to-starch ratio accordingly.`,
    );
  }
  if (safeFormat) {
    sensoryDirectives.push(
      `DISH FORMAT: ${safeFormat} - Structure the meal presentation and cookware (e.g. bowl, skillet, handheld, soup pot) to match.`,
    );
  }
  const sensoryClause =
    sensoryDirectives.length > 0
      ? `\nCULINARY SENSORY DIRECTIVES:\n${sensoryDirectives.map((d) => `• ${d}`).join("\n")}`
      : "";
  const vibeAttrsStr = Object.entries(vibeAttributes || {})
    .map(([k, v]) => [sanitizePromptText(k, 40), sanitizePromptText(v, 100)] as const)
    .filter(([k, v]) => Boolean(k && v))
    .map(([k, v]) => `${k}: ${v}`)
    .join(", ");

  return {
    pantryStr: ediblePantry
      .map((p) => {
        const safeName = sanitizePromptText(p.name, 100);
        const safeAmount = sanitizePromptText(p.amount, 50);
        return safeName ? safeName + (safeAmount ? ` (${safeAmount})` : "") : "";
      })
      .filter(Boolean)
      .join(", "),
    allergenClause,
    blueprintClause,
    sensoryClause,
    vibeAttrsStr,
  };
}

export function buildPromptsAndBudgets(input: PromptBuildInput): {
  systemInstruction: string;
  userPrompt: string;
  maxTokenBudget: number;
  timeoutBudgetMs: number;
  maxTotalAttempts: number;
} {
  const {
    body,
    ediblePantry,
    pantryStr,
    staplesList,
    allergenClause,
    blueprintClause,
    sensoryClause,
    vibeAttrsStr,
  } = input;
  const {
    vibeText,
    cuisineFilter,
    equipment,
    servings,
    strictness,
    pastDishTitles,
    isConceptRoulette,
    isAlternates,
    isHydration,
    targetTier,
    stubTitle,
    primaryTitle,
    isStepAdaptation,
    adaptationContext,
    isTierReconstruction,
    tierReconstructionContext,
    energyLevel = "basic",
    language = "en",
    nightPortions,
  } = body;

  const safeVibeText = sanitizePromptText(vibeText, 300);
  const safeCuisineFilter = sanitizePromptText(cuisineFilter, 60) || "Any / Auto";
  const safeEquipment = (equipment || []).map((e) => sanitizePromptText(e, 50)).filter(Boolean);
  const safeStubTitle = sanitizePromptText(stubTitle, 150);
  const safePrimaryTitle = sanitizePromptText(primaryTitle, 150);
  const safeStaplesList = sanitizePromptText(staplesList, 300);
  const safePastDishTitles = (pastDishTitles || [])
    .map((t) => sanitizePromptText(t, 120))
    .filter(Boolean);
  const safeVoiceTranscript = sanitizePromptText(body.voiceTranscript, 1500);

  let systemInstruction = "";
  let userPrompt = "";

  if (isTierReconstruction) {
    const ctx = (tierReconstructionContext || {}) as {
      dishTitle?: string;
      archetype?: string;
      activeTier?: string;
      targetTier?: string;
      currentStepIndex?: number;
      currentStep?: { instruction?: string };
      completedSteps?: Array<{ stepNumber?: number; instruction?: string }>;
      remainingSteps?: Array<{ stepNumber?: number; instruction?: string }>;
    };
    const safeDishTitle = sanitizePromptText(ctx.dishTitle, 150) || "Dinner";
    const safeArchetype = sanitizePromptText(ctx.archetype, 50) || "Main";
    const safeCurrentStepInstr = sanitizePromptText(ctx.currentStep?.instruction, 500);
    const completedFormatted = (ctx.completedSteps || [])
      .map((s) => `Step ${s.stepNumber || "?"}: ${sanitizePromptText(s.instruction, 400)}`)
      .join("\n");
    const remainingFormatted = (ctx.remainingSteps || [])
      .map((s) => `Step ${s.stepNumber || "?"}: ${sanitizePromptText(s.instruction, 400)}`)
      .join("\n");

    systemInstruction = `
You are MoodBite's Master Adaptive Chef & Culinary Engine.
The cook is in the middle of preparing "${safeDishTitle}" and is currently on Step ${(ctx.currentStepIndex ?? 0) + 1}.
They are dynamically switching the recipe difficulty to ${String(ctx.targetTier || "basic").toUpperCase()} tier.

TIER PHILOSOPHIES:
- LAZY: Effortless, 1-pan sequential cooking. Zero complex multi-pot multitasking or separate sauce vessels. Rapid, forgiving, comforting weeknight actions.
- BASIC: Balanced everyday culinary technique using standard cookware. Clean timing, balanced pan sauce, and reliable flavor profiles.
- CHEF: Elevated, layered technique. Fond development, gentle deglazing, reduced pan sauces, refined plating, and aroma garnish.

CORE RULES:
1. CONTINUITY: You MUST respect what has ALREADY been cooked in the completed steps. Do not start over or undo what is in the pan.
2. ADAPTATION: Rewrite all steps from the CURRENT step onwards until the dish is completely finished and plated, strictly following the TARGET tier's cooking style.
3. BIOLOGICAL FOOD SAFETY: NEVER compromise food safety. Retain internal temperature benchmarks (e.g. 74°C / 165°F for poultry, 63°C / 145°F for pork/fish with 3m rest) and allergen safety.
4. ACTIONABLE INSTRUCTIONS: Each step must be clear, direct, and specify realistic timers (timerSeconds: number).
5. Output valid JSON adhering to:
{
  "reconstructedSteps": [
    {
      "instruction": "Add remaining garlic and crushed tomatoes to the active skillet, stirring over medium heat to lift the fond.",
      "timerSeconds": 180,
      "visualCue": "Sauce bubbles and reduces to coat the back of a spoon.",
      "stoveActionAdvice": "Medium heat"
    }
  ],
  "timeAdjustmentMinutes": -6,
  "summary": "Consolidated into active skillet for a 1-pan finish."
}${getLanguageDirective(language)}
`.trim();

    userPrompt = `
Dish: "${safeDishTitle}" (${safeArchetype})
Current Difficulty: ${String(ctx.activeTier || "basic").toUpperCase()}
Target Difficulty: ${String(ctx.targetTier || "lazy").toUpperCase()}
Current Step Number: ${(ctx.currentStepIndex ?? 0) + 1}

COMPLETED STEPS HISTORY (Already cooked on stove):
${completedFormatted || "None"}

TRIGGER STEP TO REWRITE (Current Step ${(ctx.currentStepIndex ?? 0) + 1}):
${safeCurrentStepInstr}

ORIGINAL UPCOMING STEPS:
${remainingFormatted || "None"}

Reconstruct the remaining recipe starting from Step ${(ctx.currentStepIndex ?? 0) + 1} into the ${String(ctx.targetTier || "lazy").toUpperCase()} tier. Output valid JSON only.
`.trim();
  } else if (isStepAdaptation) {
    const adaptCtx = adaptationContext as
      | {
          dish?: {
            title?: string;
            tiers?: Record<string, { steps?: Array<string | { instruction?: string }> }>;
          };
          tierId?: string;
          currentStepIndex?: number;
          recoveryStepInstruction?: string;
          symptomDescription?: string;
        }
      | undefined;
    const dish = adaptCtx?.dish;
    const tierId = adaptCtx?.tierId || "basic";
    const allSteps = dish?.tiers?.[tierId]?.steps || [];
    const currentStepIdx = adaptCtx?.currentStepIndex ?? 0;
    const remainingSteps = allSteps.slice(currentStepIdx + 1);
    const safeAdaptDishTitle = sanitizePromptText(dish?.title, 150) || "Current Dish";
    const safeRecoveryInstr =
      sanitizePromptText(adaptCtx?.recoveryStepInstruction, 500) || "Addressed kitchen symptom";
    const safeSymptom =
      sanitizePromptText(adaptCtx?.symptomDescription, 300) || "Kitchen first-aid fix";
    const stepsFormatted = remainingSteps
      .map(
        (s, idx: number) =>
          `Step ${currentStepIdx + 2 + idx}: ${sanitizePromptText(typeof s === "string" ? s : s?.instruction, 400)}`,
      )
      .join("\n");

    systemInstruction = buildStepAdaptationSystemPrompt(language);
    userPrompt = `
Dish: "${safeAdaptDishTitle}"
Current Step Index Just Completed: ${currentStepIdx + 1}
Recovery Step Applied: "${safeRecoveryInstr}"
Symptom Addressed: "${safeSymptom}"

Remaining Steps to Adapt (Starting from Step ${currentStepIdx + 2}):
${stepsFormatted || "Finalize cooking and serve."}

Adapt and re-harmonize all remaining steps to cleanly follow this recovery remedy in JSON.
`.trim();
  } else if (body.isThreeNightPlan) {
    systemInstruction =
      `
You are MoodBite's Master Chef & Culinary Strategist.
Your mission is to invent a thrilling, highly creative 3-Night Dinner Depletion Arc that systematically cooks down the user's perishable fridge ingredients across 3 consecutive nights without ANY flavor fatigue or culinary monotony.

MANDATORY CULINARY RULES:
1. HIGH CREATIVITY & VARIED GLOBAL ARCHETYPES:
   - Each of the 3 nights MUST have a completely different culinary format, flavor profile, and cooking technique.
   - BANNED: NEVER generate generic, boring names like "Homestyle Toss", "Speedy Stir-Fry", "Rustic Braise", or "Quick Skillet". Give every dish an appetizing, vibrant, restaurant-worthy name.
2. BALANCED 3-WAY INGREDIENT & PROTEIN PACING (CRITICAL MANDATORY RULE):
   - Every single night (NIGHT 1, NIGHT 2, AND NIGHT 3) MUST have an equal, satisfying share of protein.
   - Include "portionDetails" array listing ingredient name and allocated amount, and a punchy 1-sentence "rolloverNote".
3. HARDWARE & EQUIPMENT CONSTRAINTS (MANDATORY):
   - User equipment: ${safeEquipment.join(", ") || "Stovetop"}.
   - ${safeEquipment.some((e: string) => /oven/i.test(e)) ? "Oven is available for baking/roasting if desired." : "CRITICAL HARDWARE CONSTRAINT: 'Oven' is NOT listed. All 3 nights MUST be stovetop/skillet/pot based only."}
4. USER ENERGY LEVEL & EFFORT SHAPING (${String(energyLevel).toUpperCase()}).
5. VIBE & FLAVOR CONTINUITY: Target Vibe "${safeVibeText || "Bold, Flavorful & Zero-Waste"}".
6. STRICT COMPACT JSON matching { "nights": [ { "nightNumber": 1, "title": "...", "subtitle": "...", "archetype": "...", "timeMinutes": ${energyLevel === "lazy" ? 15 : energyLevel === "chef" ? 30 : 20}, "rolloverNote": "...", "ingredientsUsed": [...], "portionDetails": [...] } ], "perishablesExhausted": [...], "depletionPercent": 100 }${getLanguageDirective(language)}
`.trim() + allergenClause;

    const perishabilityDirective = buildPerishabilityPromptDirective(ediblePantry);
    userPrompt = `
Available Pantry & Fridge Items: ${pantryStr}
${perishabilityDirective ? `\n${perishabilityDirective}\n` : ""}
Target Mood / Vibe: ${safeVibeText || "Bold, Flavorful & Zero-Waste"}
User Energy Level: ${String(energyLevel).toUpperCase()}
Servings: ${servings}
Equipment: ${safeEquipment.join(", ") || "Stovetop"}${allergenClause}

Design a brilliant, non-repetitive 3-night weeknight dinner arc that adheres strictly to these equipment constraints, energy bandwidth, and vibe. Output valid JSON only.
`.trim();
  } else if (body.isVoiceExtraction) {
    systemInstruction = `
You are MoodBite Natural Speech Ingredient Extractor.
Extract all edible food ingredients and their quantities from the cook's spoken transcript.
Output valid JSON matching:
{ "detectedIngredients": [ { "name": "Chicken Breast", "amount": "leftover", "confidence": "high", "category": "Meat & Seafood" } ] }
`.trim();
    userPrompt = `Spoken Voice Transcript: "${safeVoiceTranscript}"\nExtract all food ingredients into structured JSON.`;
  } else if (isConceptRoulette) {
    systemInstruction =
      buildConceptRouletteSystemPrompt(
        strictness,
        safeStaplesList,
        safeCuisineFilter,
        safePastDishTitles,
        safeEquipment,
        servings,
        energyLevel,
        language,
      ) +
      allergenClause +
      blueprintClause;
    userPrompt = `
User Pantry: ${pantryStr}
User Vibe: ${safeVibeText || "Comforting and satisfying"}${sensoryClause}
Vibe Attributes: ${vibeAttrsStr || "None specified"}
Cuisine Filter: ${safeCuisineFilter}
Strictness Level: ${strictness}
Available Equipment: ${safeEquipment.join(", ") || "Stovetop"}
Servings: ${servings}${allergenClause}

Generate 3 divergent, inspired concept cards now.
`.trim();
  } else if (isHydration) {
    const validNightPortions = Array.isArray(nightPortions)
      ? nightPortions
          .map((p) => ({
            name: sanitizePromptText(p.name, 100),
            amount: sanitizePromptText(p.amount, 50),
          }))
          .filter((p) => p.name)
      : undefined;
    systemInstruction =
      buildHydrationSystemPrompt(
        safeStubTitle,
        strictness,
        safeStaplesList,
        safeEquipment,
        servings,
        targetTier,
        validNightPortions,
        energyLevel,
        language,
      ) +
      allergenClause +
      blueprintClause;
    const portionsNote =
      validNightPortions && validNightPortions.length > 0
        ? `\nAllocated Night Portions: ${validNightPortions.map((p) => `${p.name}: ${p.amount}`).join(", ")}`
        : "";
    userPrompt = `
User Pantry: ${pantryStr}${portionsNote}
Available Equipment: ${safeEquipment.join(", ") || "Stovetop"}
Servings: ${servings}${allergenClause}

Generate the physical cooking tiers for "${safeStubTitle}". Respond in valid JSON format only.
`.trim();
  } else if (isAlternates) {
    systemInstruction =
      buildAlternatesSystemPrompt(
        safePrimaryTitle,
        strictness,
        safeStaplesList,
        safeEquipment,
        energyLevel,
        language,
      ) +
      allergenClause +
      blueprintClause;
    userPrompt = `
User Pantry: ${pantryStr}
User Vibe: ${safeVibeText || "Comforting and satisfying"}${sensoryClause}
Vibe Attributes: ${vibeAttrsStr || "None specified"}
Cuisine Filter: ${safeCuisineFilter}
Strictness Level: ${strictness}
Available Equipment: ${safeEquipment.join(", ") || "Stovetop"}
Servings: ${servings}
Primary dish to AVOID duplicating: "${safePrimaryTitle}"${allergenClause}

Generate 2 distinct alternative dish concepts now.
`.trim();
  } else {
    const activeTierKey = (targetTier || energyLevel || "basic") as TierId;
    systemInstruction =
      buildSystemInstruction(
        strictness,
        safeStaplesList,
        safeCuisineFilter,
        safePastDishTitles,
        safeEquipment,
        servings,
        activeTierKey,
        energyLevel,
        language,
      ) +
      allergenClause +
      blueprintClause;
    userPrompt = `
User Pantry: ${pantryStr}
User Vibe: ${safeVibeText || "Comforting and satisfying"}${sensoryClause}
Vibe Attributes: ${vibeAttrsStr || "None specified"}
Cuisine Filter: ${safeCuisineFilter}
Strictness Level: ${strictness}
Available Equipment: ${safeEquipment.join(", ") || "Stovetop"}
Servings: ${servings}${allergenClause}

Create an inventive recipe concept with the ${activeTierKey.toUpperCase()} tier now.
`.trim();
  }

  const MAX_TOKEN_BUDGET_CEILING = 3600;
  const maxTokenBudget = Math.min(
    body.isThreeNightPlan
      ? 1200
      : isTierReconstruction
        ? 800
        : isConceptRoulette
          ? 700
          : isAlternates
            ? 1000
            : 2500,
    MAX_TOKEN_BUDGET_CEILING,
  );
  const timeoutBudgetMs = body.isThreeNightPlan ? 8500 : isHydration ? 10000 : TIMEOUT_MS;
  const maxTotalAttempts = 1;

  return {
    systemInstruction,
    userPrompt,
    maxTokenBudget,
    timeoutBudgetMs,
    maxTotalAttempts,
  };
}
