import type {
  DishConcept,
  PantryItem,
  StrictnessLevel,
  UserPreferences,
  VibeAttributes,
} from "../types";
import { generateVectorDagDish, generateVectorDagDishAsync } from "./vectorDagGenerator";

export * from "./culinaryCategories";
export * from "./culinaryRegistry";
export * from "./flavorVector12D";
export * from "./cookingDagArchetypes";
export * from "./cookingDag";
export * from "./tierTechniqueCompiler";
export * from "./culinaryMotifs";
export * from "./beamSearchSolver";
export * from "./realizers";
export * from "./cspScheduler";
export * from "./astTextRealizer";
export * from "./vectorDagGenerator";
export * from "./hydrationDispatcher";
export * from "./microDeltaSwapper";
export * from "./culinarySanityAuditor";
export * from "./threeNightOfflinePlanner";
export * from "./offlineHistoryRemixer";
export * from "./localNanoPolisher";

/**
 * Primary Engine 3.0 / 4.0 offline generator entry point (12D Flavor Vector + Cooking DAG + CSP + AST).
 */
export function generateOfflineFallbackWithFlag(
  pantry: PantryItem[],
  servings: number = 2,
  equipment: string[] = ["1 Pan"],
  strictness: StrictnessLevel = "staples",
  cuisineFilter: string = "Any / Auto",
  excludeTitles: string[] = [],
  recentFlavorProfiles: string[] = [],
  vibeText: string = "",
  allergens: string[] = [],
  customDietaryBlocks: string[] = [],
  excludeArchetypes: string[] = [],
  userPreferences?: Partial<UserPreferences>,
  vibeAttributes?: VibeAttributes,
  language: "en" | "ru" | "de" = "en",
): DishConcept {
  return generateVectorDagDish(
    pantry,
    servings,
    equipment,
    strictness,
    cuisineFilter,
    excludeTitles,
    recentFlavorProfiles,
    vibeText,
    allergens,
    customDietaryBlocks,
    excludeArchetypes,
    userPreferences,
    vibeAttributes,
    language,
  );
}

/**
 * Alias of `generateOfflineFallbackWithFlag` backed by Engine 3.0 / 4.0.
 */
export const generatePantryAwareFallback = generateOfflineFallbackWithFlag;

/**
 * Asynchronous Engine 3.0 / 4.0 offline generator entry point.
 */
export async function generateOfflineFallbackWithFlagAsync(
  pantry: PantryItem[],
  servings: number = 2,
  equipment: string[] = ["1 Pan"],
  strictness: StrictnessLevel = "staples",
  cuisineFilter: string = "Any / Auto",
  excludeTitles: string[] = [],
  recentFlavorProfiles: string[] = [],
  vibeText: string = "",
  allergens: string[] = [],
  customDietaryBlocks: string[] = [],
  excludeArchetypes: string[] = [],
  userPreferences?: Partial<UserPreferences>,
  vibeAttributes?: VibeAttributes,
  language: "en" | "ru" | "de" = "en",
): Promise<DishConcept> {
  return generateVectorDagDishAsync(
    pantry,
    servings,
    equipment,
    strictness,
    cuisineFilter,
    excludeTitles,
    recentFlavorProfiles,
    vibeText,
    allergens,
    customDietaryBlocks,
    excludeArchetypes,
    userPreferences,
    vibeAttributes,
    language,
  );
}
