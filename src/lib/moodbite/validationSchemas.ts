import { z } from "zod";

export const PantryItemSchema = z.object({
  name: z.string().min(1, "Ingredient name cannot be empty").max(100).trim(),
  amount: z.string().max(50).trim().optional(),
  isInedible: z.boolean().optional(),
  isDietaryBlocked: z.boolean().optional(),
  suggestedCorrection: z.string().max(100).optional(),
  addedAt: z.string().max(64).optional(),
  freshness: z.enum(["fresh", "use_tonight", "frozen"]).optional(),
  itemState: z.enum(["raw", "cooked_rollover"]).optional(),
  cookedAt: z.string().max(64).optional(),
  expiresAt: z.string().max(64).optional(),
  sourceDishTitle: z.string().max(200).optional(),
});

export const StrictnessLevelSchema = z.enum(["strict", "staples", "inspire"]);

export const TierIdSchema = z.enum(["lazy", "basic", "chef"]);

export const RemixSwapSchema = z.object({
  original: z.string().max(100),
  replacedWith: z.string().max(100),
  originalAmount: z.string().max(50).optional(),
  replacementAmount: z.string().max(50).optional(),
});

export const GenerationRequestPayloadSchema = z.object({
  generationId: z.string().max(100).optional(),
  pantry: z.array(PantryItemSchema).max(100).default([]),
  vibeText: z.string().max(500).default("").catch(""),
  vibeAttributes: z.record(z.string(), z.string().max(100)).optional().default({}),
  cuisineFilter: z.string().max(50).default("Any / Auto"),
  equipment: z.array(z.string().max(50)).max(20).default([]),
  servings: z.coerce.number().int().min(1).max(20).default(2).catch(2),
  strictness: StrictnessLevelSchema.default("staples").catch("staples"),
  pastDishTitles: z.array(z.string().max(150)).max(50).default([]),
  allergens: z.array(z.string().max(50)).max(20).default([]),
  customDietaryBlocks: z.array(z.string().max(50)).max(50).default([]),
  alwaysAssumeStaples: z.array(z.string().max(60)).max(30).optional(),
  isConceptRoulette: z.boolean().default(false),
  isHydration: z.boolean().default(false),
  isAlternates: z.boolean().default(false),
  isRemix: z.boolean().default(false),
  remixBaseDish: z.any().optional(),
  remixSwaps: z.array(RemixSwapSchema).optional().default([]),
  targetTier: TierIdSchema.optional(),
  energyLevel: TierIdSchema.optional(),
  language: z.enum(["en", "ru", "de"]).default("en").catch("en"),
  stubTitle: z.string().max(200).default(""),
  primaryTitle: z.string().max(200).default(""),
  forceOfflineMode: z.boolean().default(false),
  preferDeterministic: z.boolean().default(false),
  isRecoveryDiagnosis: z.boolean().default(false),
  recoveryContext: z
    .object({
      symptomDescription: z.string().max(500).optional(),
      currentStepInstruction: z.string().max(1000).optional(),
      currentStepIndex: z.number().int().optional(),
      dishTitle: z.string().max(200).optional(),
      archetype: z.string().max(50).optional(),
    })
    .optional(),
  isStepAdaptation: z.boolean().default(false),
  adaptationContext: z
    .object({
      dish: z
        .object({
          title: z.string().max(200).optional(),
          tiers: z
            .record(
              z.string(),
              z
                .object({
                  steps: z
                    .array(
                      z.union([
                        z.string().max(2000),
                        z
                          .object({
                            stepNumber: z.number().optional(),
                            instruction: z.string().max(2000).optional(),
                          })
                          .passthrough(),
                      ]),
                    )
                    .max(50)
                    .optional(),
                })
                .passthrough(),
            )
            .optional(),
        })
        .passthrough()
        .optional(),
      tierId: z.string().max(20).optional(),
      currentStepIndex: z.number().int().optional(),
      recoveryStepInstruction: z.string().max(1000).optional(),
      symptomDescription: z.string().max(500).optional(),
    })
    .optional(),
  isThreeNightPlan: z.boolean().default(false),
  enableRolloverMorph: z.boolean().default(false),
  shearsOnlyMode: z.boolean().default(false),
  nightPortions: z
    .array(z.object({ name: z.string().max(100), amount: z.string().max(50) }))
    .optional(),
  nightNumber: z.number().int().min(1).max(3).optional(),
  isVoiceExtraction: z.boolean().default(false),
  voiceTranscript: z.string().max(3000).optional(),
  isStream: z.boolean().default(false),
  isMicroDelta: z.boolean().default(false),
  microDelta: z
    .object({
      recipeId: z.string().max(100).optional(),
      slot: z.string().max(50).optional(),
      from: z.string().max(100),
      to: z.string().max(100),
      targetTier: TierIdSchema.optional(),
      currentSteps: z
        .array(
          z
            .object({
              stepNumber: z.number().optional(),
              instruction: z.string().max(2000).optional(),
            })
            .passthrough(),
        )
        .max(50)
        .optional(),
      currentStepNodes: z.array(z.record(z.string(), z.unknown())).max(50).optional(),
    })
    .optional(),
  isTierReconstruction: z.boolean().default(false),
  tierReconstructionContext: z
    .object({
      dishTitle: z.string().max(200).optional(),
      archetype: z.string().max(100).optional(),
      keyFlavorAnchor: z.string().max(300).optional(),
      activeTier: z.string().max(50).optional(),
      targetTier: z.string().max(50).optional(),
      currentStepIndex: z.number().int().optional(),
      completedSteps: z
        .array(
          z
            .object({
              stepNumber: z.number().optional(),
              instruction: z.string().max(2000).optional(),
            })
            .passthrough(),
        )
        .max(50)
        .optional(),
      currentStep: z
        .object({
          stepNumber: z.number().optional(),
          instruction: z.string().max(2000).optional(),
        })
        .passthrough()
        .optional(),
      remainingSteps: z
        .array(
          z
            .object({
              stepNumber: z.number().optional(),
              instruction: z.string().max(2000).optional(),
            })
            .passthrough(),
        )
        .max(50)
        .optional(),
      safetyGates: z.array(z.record(z.string(), z.unknown())).max(30).optional(),
    })
    .optional(),
});

export const DetectedIngredientSchema = z.object({
  name: z.string().min(1).max(100),
  amount: z.string().max(50).optional(),
  confidence: z.enum(["high", "medium"]).default("high"),
  category: z.string().max(50).optional(),
});

export type DetectedIngredient = z.infer<typeof DetectedIngredientSchema>;

export type ValidatedGenerationRequest = z.infer<typeof GenerationRequestPayloadSchema>;

export const MissingAccentSchema = z.preprocess(
  (rawVal: unknown) => {
    let val: unknown = rawVal;
    if (!val || typeof val === "boolean") {
      return { name: "Garnish", amount: "to taste", reason: "Enhances flavor" };
    }
    if (typeof val === "string") {
      const trimmed = val.trim();
      if (!trimmed) {
        return { name: "Garnish", amount: "to taste", reason: "Enhances flavor" };
      }
      if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
        try {
          const parsed: unknown = JSON.parse(trimmed);
          if (parsed && typeof parsed === "object") {
            val = parsed;
          }
        } catch {
          // treat as plain string
        }
      }
      if (typeof val === "string") {
        return { name: trimmed || "Garnish", amount: "to taste", reason: "Enhances flavor" };
      }
    }
    if (typeof val === "object" && val !== null) {
      const obj = val as Record<string, unknown>;
      let name: unknown =
        obj["name"] || obj["item"] || obj["ingredient"] || obj["accent"] || obj["title"];
      if (typeof name === "object" && name !== null) {
        const nameObj = name as Record<string, unknown>;
        name =
          nameObj["name"] || nameObj["text"] || nameObj["title"] || nameObj["value"] || "Garnish";
      }
      const amount = obj["amount"] || obj["quantity"] || obj["portion"];
      const reason = obj["reason"] || obj["description"];
      const validRoles = ["acid", "crunch", "herb", "umami", "sweet_heat"];
      let role = obj["role"];
      if (typeof role === "string") {
        const cleanRole = role.toLowerCase().trim().replace(/[-\s]/g, "_");
        role = validRoles.includes(cleanRole) ? cleanRole : undefined;
      } else {
        role = undefined;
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
      name:
        String(val || "Garnish")
          .trim()
          .slice(0, 100) || "Garnish",
      amount: "to taste",
      reason: "Enhances flavor",
    };
  },
  z.object({
    name: z.string().max(100).default("Garnish"),
    amount: z.string().max(50).default("to taste"),
    reason: z.string().max(200).default("Enhances flavor"),
    role: z.enum(["acid", "crunch", "herb", "umami", "sweet_heat"]).optional(),
  }),
);

export const ConceptItemSchema = z.object({
  id: z.string().default(() => `concept-${Math.random().toString(36).slice(2, 7)}`),
  title: z.string().min(1).max(150),
  subtitle: z.string().max(300).default(""),
  shortDescription: z.string().max(400).default(""),
  keyFlavorAnchor: z.string().max(200).default("Balanced flavors"),
  archetype: z
    .enum([
      "hash",
      "braise",
      "pan-sear",
      "toss",
      "broth",
      "frittata",
      "skillet-omelet",
      "composed-bowl",
      "handheld-wrap",
      "baked-gratin",
    ])
    .default("toss")
    .catch("toss"),
  cuisineTag: z.string().max(50).default("Homestyle"),
  vibeTags: z.array(z.string().max(40)).default([]),
  estimatedBaseMinutes: z.coerce.number().int().min(5).max(120).default(20),
  servings: z.coerce.number().int().min(1).max(20).default(2),
  missingAccents: z
    .preprocess(
      (val: unknown) => (Array.isArray(val) ? val.filter(Boolean) : val ? [val] : []),
      z.array(MissingAccentSchema).max(2, "Maximum of 2 external hero accents permitted"),
    )
    .default([]),
  tiers: z.record(z.string(), z.unknown()).optional().default({}),
  isHydrated: z.boolean().default(false),
  motifId: z.string().optional(),
  localizedAtSource: z.enum(["en", "ru", "de"]).optional(),
});

export const ConceptRouletteResponseSchema = z.object({
  concepts: z.array(ConceptItemSchema).min(1),
});

export const AlternatesResponseSchema = z.preprocess(
  (val: unknown) => {
    if (Array.isArray(val)) {
      return { alternates: val };
    }
    if (typeof val === "object" && val !== null) {
      const obj = val as Record<string, unknown>;
      const alts =
        obj["alternates"] ||
        obj["dishes"] ||
        obj["concepts"] ||
        obj["alternatives"] ||
        obj["recipes"];
      if (Array.isArray(alts)) {
        return { alternates: alts };
      }
    }
    return val;
  },
  z.object({
    alternates: z.array(ConceptItemSchema).min(1),
  }),
);

export const IngredientSchema = z.object({
  name: z.string().min(1).default("Ingredient"),
  amount: z.string().default("to taste"),
  status: z.enum(["HAVE", "ASSUMED_STAPLE", "OPTIONAL_ACCENT", "MISSING"]).default("HAVE"),
  substitutes: z.array(z.string()).default([]),
});

export const StepSchema = z.object({
  stepNumber: z.coerce.number().int().default(1),
  instruction: z.string().min(1).default("Cook according to directions."),
  phase: z.enum(["prep", "base", "main", "finish"]).optional(),
  timerSeconds: z.coerce.number().nullable().optional().default(0),
  restTimerSeconds: z.coerce.number().nullable().optional(),
  sensoryCue: z
    .object({
      type: z.enum(["sight", "smell", "sound", "touch"]),
      cueText: z.string(),
    })
    .optional(),
  safetyCheck: z
    .object({
      appliesTo: z.enum([
        "poultry",
        "mince",
        "seafood",
        "cross_contamination",
        "reheating",
        "egg",
        "pork",
        "red_meat",
      ]),
      rule: z.string(),
      timeThresholdSeconds: z.number().optional(),
      internalTempC: z.number().optional(),
    })
    .optional(),
  track: z.enum(["prep", "burner_1", "burner_2", "oven", "assembly"]).optional(),
  trackLabel: z.string().optional(),
  parallelWith: z.array(z.string()).optional(),
  dependsOn: z.array(z.string()).optional(),
  sensoryAnchors: z
    .array(
      z.object({
        type: z.enum(["acoustic", "visual", "tactile", "aroma"]),
        anchorText: z.string(),
        targetBenchmark: z.string().optional(),
      }),
    )
    .optional(),
  rescueHooks: z
    .array(
      z.object({
        trigger: z.string(),
        action: z.string(),
      }),
    )
    .optional(),
});

export const TierDataSchema = z.object({
  id: TierIdSchema,
  title: z.string().default("Tier"),
  badge: z.string().default("Vessel"),
  description: z.string().default(""),
  timeMinutes: z.coerce.number().int().min(1).max(180).default(20),
  timeEstimate: z.string().default("20 min"),
  equipment: z.array(z.string()).default(["1 Pan"]),
  keyTechnique: z.string().default("Cook"),
  cleanupRating: z.string().optional(),
  ingredients: z.array(IngredientSchema).default([]),
  steps: z.array(StepSchema).default([]),
  astSnapshot: z.unknown().optional(),
});

export const HydrationResponseSchema = z.object({
  tiers: z.record(z.string(), z.any()),
});

/**
 * Validates and sanitizes the incoming request body at the server boundary.
 */
export function validateRequestBody(
  raw: unknown,
): { success: true; data: ValidatedGenerationRequest } | { success: false; error: string } {
  const result = GenerationRequestPayloadSchema.safeParse(raw);
  if (!result.success) {
    const errorMsg = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    return { success: false, error: errorMsg };
  }
  return { success: true, data: result.data };
}

/**
 * Validates model output and recovers if possible.
 */
export function validateModelOutput<T>(
  schema: z.ZodType<T>,
  raw: unknown,
): { success: true; data: T } | { success: false; error: string } {
  const result = schema.safeParse(raw);
  if (!result.success) {
    const errorMsg = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    return { success: false, error: errorMsg };
  }
  return { success: true, data: result.data };
}
