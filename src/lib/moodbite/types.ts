import type { StructuralBindingReport } from "./culinaryGraph";

export type TierId = "lazy" | "basic" | "chef";

export type FreshnessModifier = "fresh" | "use_tonight" | "frozen";
export type ShelfLifeBucket = "critical_48h" | "high_4d" | "medium_7d" | "hardy_14d";
export type PantryItemState = "raw" | "cooked_rollover";
export type CurrencyPreference = "auto" | "USD" | "EUR" | "RUB" | "GBP";

export interface PantryItem {
  name: string;
  amount?: string | undefined;
  isInedible?: boolean | undefined;
  isDietaryBlocked?: boolean | undefined;
  suggestedCorrection?: string | undefined;
  addedAt?: string | undefined;
  freshness?: FreshnessModifier | undefined;
  itemState?: PantryItemState | undefined;
  cookedAt?: string | undefined;
  expiresAt?: string | undefined;
  sourceDishTitle?: string | undefined;
}

export type IngredientStatus = "HAVE" | "ASSUMED_STAPLE" | "OPTIONAL_ACCENT" | "MISSING";

export const INGREDIENT_STATUS_LABELS: Record<IngredientStatus, string> = {
  HAVE: "Required Have",
  ASSUMED_STAPLE: "Permitted Assumed Staple",
  OPTIONAL_ACCENT: "Optional Accent",
  MISSING: "Missing",
};

export interface VerifiedIngredient {
  name: string;
  amount: string;
  status: IngredientStatus;
  substitutes: string[];
  portionConfirmed?: boolean;
}
export type Ingredient = VerifiedIngredient;

export interface SensoryCue {
  type: "sight" | "smell" | "sound" | "touch";
  cueText: string;
}

export type SafetyHazard =
  | "raw_poultry"
  | "ground_meat"
  | "egg"
  | "fish"
  | "pork"
  | "red_meat"
  | "cross_contamination"
  | "reheating";

export interface SafetyGate {
  hazard: SafetyHazard;
  targetCelsius?: number;
  targetFahrenheit?: number;
  restSeconds?: number;
  requiredTool: "thermometer" | "timer" | "visual_secondary";
  blocking: boolean;
  ruleTitle: string;
  verificationPrompt: string;
  conservativeAlternative?: string;
}

export interface PracticalSafetyCheck {
  appliesTo:
    | "poultry"
    | "mince"
    | "seafood"
    | "cross_contamination"
    | "reheating"
    | "egg"
    | "pork"
    | "red_meat";
  rule: string;
  timeThresholdSeconds?: number | undefined;
  internalTempC?: number | undefined;
}

export type PreflightStatus = "PASS" | "REPAIRABLE" | "BLOCKED";

export interface PreflightReport {
  status: PreflightStatus;
  reasons: string[];
  ingredientTaxonomy: Record<string, IngredientStatus>;
  unverifiedMissing: string[];
  allergenAlerts: string[];
  safetyChecks: PracticalSafetyCheck[];
  tierFeasibility: {
    lazy: { valid: boolean; issues: string[] };
    basic: { valid: boolean; issues: string[] };
    chef: { valid: boolean; issues: string[] };
  };
  flavorVector?:
    { fat: number; acid: number; salt: number; heat: number; crunch: number } | undefined;
  pairingCoherence?: number | undefined;
  bindingReport?:
    | {
        passes: boolean;
        hasEmulsifier: boolean;
        hasBinder: boolean;
        requiredMechanism?: string | undefined;
      }
    | undefined;
}

export type CookingPhase = "prep" | "base" | "main" | "finish";

export type CookingTrackId = "prep" | "burner_1" | "burner_2" | "oven" | "assembly";

export interface StepSensoryAnchor {
  type: "acoustic" | "visual" | "tactile" | "aroma";
  anchorText: string;
  targetBenchmark?: string | undefined;
}

export interface StepRescueHook {
  trigger: string;
  action: string;
}

export interface WhileWaitingTask {
  id: string;
  instruction: string;
  estimatedSeconds?: number | undefined;
}

export interface SinkLoadContract {
  vessels: number;
  colanderRequired: boolean;
  cuttingBoardRequired: boolean;
  shearsFriendly?: boolean | undefined;
  summaryBadge: string;
}

export interface CookingStep {
  stepNumber: number;
  instruction: string;
  phase?: CookingPhase | undefined;
  timerSeconds?: number | null;
  restTimerSeconds?: number | null | undefined;
  sensoryCue?: SensoryCue | undefined;
  safetyCheck?: PracticalSafetyCheck | undefined;
  safetyGate?: SafetyGate | undefined;
  track?: CookingTrackId | undefined;
  trackLabel?: string | undefined;
  parallelWith?: string[] | undefined;
  dependsOn?: string[] | undefined;
  whileWaitingTasks?: WhileWaitingTask[] | undefined;
  isRolloverReserve?: boolean | undefined;
  sensoryAnchors?: StepSensoryAnchor[] | undefined;
  rescueHooks?: StepRescueHook[] | undefined;
  isSosRemedy?: boolean | undefined;
  sosProtocol?: string | undefined;
  sosExplanation?: string | undefined;
}

export interface NutritionFacts {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export type CleanupRating = "low" | "medium" | "high" | string;

export interface StepNodeInput {
  name: string;
  amount?: string;
  critical: boolean;
}

export interface StepNodeStateChange {
  target: string;
  delta: string;
}

export type StepNodeAction =
  "prep" | "sear" | "saute" | "reduce" | "boil" | "simmer" | "bake" | "rest" | "finish";

export type StepNodeHeat = "off" | "low" | "medium_low" | "medium" | "medium_high" | "high";

export interface StepNode {
  id: string;
  action: StepNodeAction;
  instruction: string;
  inputs: StepNodeInput[];
  stateChanges: StepNodeStateChange[];
  timeSeconds?: number | undefined;
  heatLevel: StepNodeHeat;
  sensoryCue?: { type: "sight" | "smell" | "sound" | "touch"; cueText: string } | undefined;
  safetyGate?: SafetyGate | undefined;
  track?: CookingTrackId | undefined;
  trackLabel?: string | undefined;
  parallelWith?: string[] | undefined;
  dependsOn?: string[] | undefined;
  whileWaitingTasks?: WhileWaitingTask[] | undefined;
  isRolloverReserve?: boolean | undefined;
  sensoryAnchors?: StepSensoryAnchor[] | undefined;
  rescueHooks?: StepRescueHook[] | undefined;
  isSosRemedy?: boolean | undefined;
  sosProtocol?: string | undefined;
  sosExplanation?: string | undefined;
}

export interface SerializedAstTarget {
  name: string;
  amount?: string | undefined;
  cut: string;
  proceduralHint?: string | undefined;
}

export interface SerializedAstStaggeredClause {
  name: string;
  cut: string;
  finalSeconds: number;
  isBurnGuard: boolean;
}

export interface SerializedAstNode {
  id: string;
  stepNumber: number;
  phase: CookingPhase;
  operation: string;
  applianceMode: "stovetop" | "air_fryer" | "sheet_pan" | "microwave" | "instant_pot";
  vesselPhrase: string;
  heatPhrase: string;
  tempC: number;
  heatLevel: StepNodeHeat;
  cookingFat?: string | undefined;
  immediateTargets: SerializedAstTarget[];
  staggeredClauses: SerializedAstStaggeredClause[];
  durationSeconds: number;
  sensoryCue: SensoryCue;
  parallelPrepClause?: string | undefined;
  requiredSafeTempC: number | null;
  tier: TierId;
  restWholeProteinNotice?: string | undefined;
  returnRestedProteinNotice?: string | undefined;
  returnBoiledStarchNotice?: string | undefined;
  hasPriorBrownedFond?: boolean | undefined;
  usesReservedBaconFat?: boolean | undefined;
  cuisineFilter?: string | undefined;
  archetype?: DishArchetype | undefined;
  sodiumBaseSource?: string | null | undefined;
  emulsifyCue?: "brown_butter" | "starchy_emulsion" | "standard" | undefined;
  useMicrowaveParSteam?: boolean | undefined;
  shearsFriendlyPrep?: boolean | undefined;
  hasMustardBinding?: boolean | undefined;
  hasStarchGelBinding?: boolean | undefined;
}

export interface SerializedTierAstSnapshot {
  nodes: SerializedAstNode[];
  seasoningStaples: { salt?: string | undefined; pepper?: string | undefined };
  archetype: DishArchetype;
  applianceMode: "stovetop" | "air_fryer" | "sheet_pan" | "microwave" | "instant_pot";
  cuisineFilter: string;
  tierId: TierId;
  emulsifyCue?: "brown_butter" | "starchy_emulsion" | "standard" | undefined;
  shearsFriendlyPrep?: boolean | undefined;
  primaryVesselLabel?: "pot" | "skillet" | undefined;
  hasMeatProtein?: boolean | undefined;
  usedSecondaryVessel?: boolean | undefined;
  hasButterMount?: boolean | undefined;
  hasStarchGel?: boolean | undefined;
}

export interface TierData {
  id: TierId;
  title: string;
  badge: string;
  description: string;
  timeMinutes: number;
  timeEstimate: string;
  wallClockMinutes?: number | undefined;
  activeHandsOnMinutes?: number | undefined;
  equipment: string[];
  keyTechnique: string;
  cleanupRating?: CleanupRating | undefined;
  sinkLoad?: SinkLoadContract | undefined;
  ingredients: VerifiedIngredient[];
  steps: CookingStep[];
  stepNodes?: StepNode[];
  nutrition?: NutritionFacts | undefined;
  astSnapshot?: SerializedTierAstSnapshot | undefined;
}

export type StrictnessLevel = "strict" | "staples" | "inspire";

export type AccentRole =
  | "acid"
  | "crunch"
  | "herb"
  | "umami"
  | "sweet_heat"
  | "ACID"
  | "CRUNCH"
  | "HERB"
  | "UMAMI"
  | "SWEET_HEAT";

export interface MissingAccent {
  name: string;
  amount: string;
  reason?: string;
  role?: AccentRole | undefined;
}

export type DishArchetype =
  | "hash"
  | "braise"
  | "pan-sear"
  | "toss"
  | "broth"
  | "frittata"
  | "skillet-omelet"
  | "composed-bowl"
  | "handheld-wrap"
  | "baked-gratin";

export interface AlternateConceptStub {
  id?: string;
  title: string;
  subtitle?: string;
  shortDescription?: string;
  archetype: DishArchetype;
  vibeTags: string[];
  cuisineTag?: string;
  estimatedBaseMinutes?: number;
  missingAccents?: MissingAccent[];
  tiers?:
    { lazy?: TierData; basic?: TierData; pro?: TierData } | Record<string, unknown> | undefined;
  isHydrated?: boolean;
}

export type FlavorProfile =
  | "soy-ginger"
  | "tomato-acidic"
  | "herb-garlic"
  | "spiced-curry"
  | "smoky-citrus"
  | "homestyle-savory";

export interface RolloverStagingMeta {
  rawIngredientName: string;
  originalAmount: string;
  doubledAmount: string;
  reservedCookedName: string;
  reservedAmount: string;
  baseCategory: "protein" | "grain_starch";
  panCrowdingBatched: boolean;
}

export interface DishConcept {
  id?: string | undefined;
  title: string;
  subtitle?: string | undefined;
  shortDescription?: string | undefined;
  keyFlavorAnchor?: string | undefined;
  flavorProfile?: FlavorProfile | undefined;
  rolloverStaging?: RolloverStagingMeta | undefined;
  vibeTags: string[];
  cuisineTag?: string | undefined;
  archetype: DishArchetype;
  servings: number;
  estimatedBaseMinutes?: number | undefined;
  missingAccents?: MissingAccent[] | undefined;
  source?: "gemini" | "openrouter" | "offline_template" | "groq" | undefined;
  provenance?: "ai" | "offline_archetype" | "offline_history_remix" | "user_modified" | undefined;
  localizedAtSource?: "en" | "ru" | "de" | undefined;
  motifId?: string | undefined;
  alternateConcepts?: DishConcept[] | undefined;
  isHydrated?: boolean;
  hydratedTiers?: TierId[] | undefined;
  generationId?: string | undefined;
  preflight?: PreflightReport | undefined;
  flavorVector?:
    { fat: number; acid: number; salt: number; heat: number; crunch: number } | undefined;
  pairingCoherence?: number | undefined;
  bindingReport?: StructuralBindingReport | undefined;
  recommendedTierId?: TierId | undefined;
  scenario?: string | undefined;
  equipment?: string[] | undefined;
  portionDetails?: Array<{ name: string; amount: string }> | undefined;
  tiers: {
    lazy: TierData;
    basic: TierData;
    chef: TierData;
  };
}

export interface VibeAttributes {
  texture?: string | undefined;
  flavor?: string | undefined;
  heatLevel?: string | undefined;
  heaviness?: string | undefined;
  dishFormat?: string | undefined;
  /** Legacy alias for dishFormat */
  style?: string | undefined;
}

export interface GenerationRequestParams {
  generationId?: string | undefined;
  pantry: PantryItem[];
  vibeText: string;
  vibeAttributes: VibeAttributes;
  cuisineFilter?: string;
  equipment: string[];
  servings: number;
  strictness: StrictnessLevel;
  allergens?: string[] | undefined;
  customDietaryBlocks?: string[] | undefined;
  alwaysAssumeStaples?: string[] | undefined;
  targetTier?: TierId | undefined;
  energyLevel?: TierId | undefined;
  language?: "en" | "ru" | "de" | undefined;
}

export interface GenerationRequest {
  pantryItems: PantryItem[];
  vibe: string;
  servings: number;
  strictPantryMode: boolean;
}

export interface ExecutionMetrics {
  sosTriggers: string[];
  timerOverruns: number;
  tierDowngraded: boolean;
  rescueScore: number;
  savedLesson?: string | undefined;
  customKitchenNotes?: string | undefined;
  sessionDurationSeconds?: number | undefined;
  completedStepsCount?: number | undefined;
  totalStepsCount?: number | undefined;
}

export interface FeedbackRating {
  hadAllIngredients: boolean;
  effortMatch: "easy" | "spot_on" | "hard" | null;
  makeAgain: boolean | null;
  rating?: number | undefined;
  execution?: ExecutionMetrics | undefined;
}

export interface RecipeCanonicalFingerprint {
  archetype: DishArchetype;
  proteinKeys: string[];
  starchKeys: string[];
  vegKeys: string[];
  flavorProfile?: FlavorProfile | undefined;
}

export interface SavedRecipeRecord {
  id: string;
  dishTitle: string;
  selectedTier: TierId;
  tierData: TierData;
  vibeTags: string[];
  cuisineTag?: string | undefined;
  archetype?: string | undefined;
  servings: number;
  dateCooked: string;
  isFavorite: boolean;
  userCategories: string[];
  feedbackRating?: FeedbackRating | undefined;
  canonicalFingerprint?: RecipeCanonicalFingerprint | undefined;
  execution?: ExecutionMetrics | undefined;
  rescuedValueUsd?: number | undefined;
  rescuedGrams?: number | undefined;
}

export type UnitSystemPreference = "metric" | "imperial_spoons" | "smart_hybrid";
export type ThemePreference = "system" | "light" | "dark";

export interface UserPreferences {
  pantryMemoryEnabled: boolean;
  forceOfflineMode: boolean;
  alwaysAssumeStaples: string[];
  excludedAllergens?: string[] | undefined;
  customDietaryBlocks?: string[] | undefined;
  dislikedIngredients?: string[] | undefined;
  ingredientFrequency: Record<string, number>;
  vibeAffinity: Record<string, number>;
  categoryAffinity: Record<string, number>;
  cuisineAffinity?: Record<string, number> | undefined;
  archetypeAffinity?: Record<string, number> | undefined;
  unitSystem: UnitSystemPreference;
  showNutrition: boolean;
  themePreference: ThemePreference;
  hapticsEnabled: boolean;
  currencyPreference?: CurrencyPreference | undefined;
  shearsOnlyMode?: boolean | undefined;
  decayNudgesEnabled?: boolean | undefined;
  enableLocalAiPolish?: boolean | undefined;
  language?: "en" | "ru" | "de" | undefined;
  updatedAt: string;
}

export interface ActiveRunningTimer {
  stepIndex: number;
  startedAt: number;
  durationSeconds: number;
}

export interface ActiveCookState {
  dishIdentity: string;
  activeTier: TierId;
  currentStepIndex: number;
  totalStepCount: number;
  activeRunningTimers: ActiveRunningTimer[];
  invokedSosTriggers: string[];
  transitionAvailability: boolean;
}

// ----------------------------------------------------
// P1 Core Types: Adaptive Transitions & Recovery Engine
// ----------------------------------------------------

export type CanonicalTier = "LAZY" | "BASIC" | "CHEF";

export interface TimerState {
  id: string;
  stepIndex: number;
  durationSeconds: number;
  remainingSeconds: number;
  isRunning: boolean;
  isOverrun?: boolean | undefined;
}

export type CookProblem =
  | "BURNING"
  | "TOO_SALTY"
  | "BROKEN_SAUCE"
  | "UNDERCOOKED"
  | "TOO_WATERY"
  | "BEHIND_SCHEDULE"
  | "NO_EQUIPMENT";

export interface CookState {
  dishId: string;
  generationId: string;
  tier: CanonicalTier;
  completedSteps: string[];
  activeIngredients: string[];
  vesselState: string[];
  timers: TimerState[];
  detectedProblem?: CookProblem | undefined;
}

export type TransitionReason = "EQUIPMENT" | "TIME" | "SAFETY" | "RECOVERY" | "PREFERENCE";

export type StepDeltaAction = "REPLACE" | "INSERT_AFTER" | "REMOVE" | "MODIFY";

export interface StepDelta {
  stepIndex: number;
  action: StepDeltaAction;
  originalInstruction?: string | undefined;
  modifiedStep: CookingStep;
  rationale: string;
  vesselDelta?: string | undefined;
  timeSavedSeconds?: number | undefined;
}

export interface TierTransitionPlan {
  newTier: CanonicalTier;
  reason: TransitionReason;
  modifiedSteps: StepDelta[];
  preservedElements: string[]; // core flavors, primary protein/base
  estimatedTimeSavedMinutes?: number | undefined;
  vesselsSavedCount?: number | undefined;
  stoveActionAdvice?: string | undefined;
  previewTitle?: string | undefined;
  previewDescription?: string | undefined;
}

export type SymptomType =
  | "TOO_SALTY"
  | "BROKEN_SAUCE"
  | "BURNING"
  | "UNDERCOOKED"
  | "TOO_WATERY"
  | "BEHIND_SCHEDULE"
  | "OTHER";

export type RecoveryOutcome = "SAVED" | "PARTIALLY_SAVED" | "ABANDONED";

export interface SymptomEvent {
  dishId: string;
  tier: CanonicalTier;
  symptom: SymptomType;
  context: {
    protein?: string | undefined;
    sauceType?: string | undefined;
    vessel?: string | undefined;
    heatLevel?: string | undefined;
  };
  actionTaken: string;
  outcome: RecoveryOutcome;
  userRating?: number | undefined;
  timestamp?: string | undefined;
  escalatedToTransition?: boolean | undefined;
}

export type PreflightActionType = "SUBSTITUTE" | "DROP_NON_CRITICAL" | "REGENERATE";

export interface PreflightResolution {
  ingredientName: string;
  action: PreflightActionType;
  substituteWith?: string | undefined;
  rationale: string;
}

// ----------------------------------------------------
// Engine 2.0: Spec-First SSE Streaming & Micro-Delta Swapper
// ----------------------------------------------------

export interface RecipeSpecEvent {
  generationId: string;
  title: string;
  subtitle: string;
  archetype: "hash" | "braise" | "pan-sear" | "toss" | "broth";
  cuisineTag?: string | undefined;
  vibeTags: string[];
  keyFlavorAnchor?: string | undefined;
  estimatedBaseMinutes: number;
  servings: number;
  cleanupTier: string;
  vesselsNeeded: string[];
  requiredIngredients: string[];
  missingAccents?: MissingAccent[] | undefined;
}

export type RecipeStreamEvent =
  | { type: "spec"; data: RecipeSpecEvent }
  | { type: "step"; data: CookingStep | StepNode; track?: CookingTrackId }
  | { type: "tier"; data: TierData }
  | { type: "done"; data: DishConcept }
  | { type: "error"; message: string };

export interface MicroDeltaRequest {
  recipeId?: string | undefined;
  slot?: "protein" | "starch" | "vegetable" | "fat" | "seasoning" | string | undefined;
  from: string;
  to: string;
  targetTier?: TierId | undefined;
  baseDish?: DishConcept | undefined;
  currentSteps?: CookingStep[] | undefined;
  currentStepNodes?: StepNode[] | undefined;
}

export interface MicroDeltaResponse {
  patchedStepNodes: StepNode[];
  patchedIngredients: VerifiedIngredient[];
  deltaSummary: string;
  tokenCount?: number | undefined;
}
