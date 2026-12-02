import type { AppLanguage } from "./types";
import type { DishConcept, TierData } from "@/lib/moodbite/types";

type DishLocalizerImpl = typeof import("./dishLocalizerImpl");

let loadedLocalizer: DishLocalizerImpl | null = null;
let loadPromise: Promise<DishLocalizerImpl> | null = null;

/**
 * Dynamically loads the heavy RU/DE dish prose & instruction localizer on demand
 * so English-only client boots avoid parsing ~3,000 lines of regex rules.
 */
export async function ensureDishLocalizerLoaded(): Promise<DishLocalizerImpl> {
  if (loadedLocalizer) return loadedLocalizer;
  if (!loadPromise) {
    loadPromise = import("./dishLocalizerImpl").then((mod) => {
      loadedLocalizer = mod;
      return mod;
    });
  }
  return loadPromise;
}

export function isDishLocalizerLoaded(): boolean {
  return loadedLocalizer !== null;
}

export function translateIngredientPhrase(phrase: string, lang: AppLanguage): string {
  if (!phrase) return phrase;
  if (loadedLocalizer) return loadedLocalizer.translateIngredientPhrase(phrase, lang);
  if (lang === "en" && !/[\u0400-\u04FFäöüß]/i.test(phrase)) return phrase;
  return phrase;
}

export function translateStepInstruction(instruction: string, lang: AppLanguage): string {
  if (!instruction) return "";
  if (loadedLocalizer) return loadedLocalizer.translateStepInstruction(instruction, lang);
  if (lang === "en" && !/[\u0400-\u04FFäöüß]/i.test(instruction)) return instruction;
  return instruction;
}

export function translateSensoryCue(cueText: string, lang: AppLanguage): string {
  if (!cueText || lang === "en") return cueText;
  return loadedLocalizer ? loadedLocalizer.translateSensoryCue(cueText, lang) : cueText;
}

export function translateVesselGuarantee(text: string, lang: AppLanguage): string {
  if (!text || lang === "en") return text;
  return loadedLocalizer ? loadedLocalizer.translateVesselGuarantee(text, lang) : text;
}

export function translateKeyTechnique(tech: string, lang: AppLanguage): string {
  if (!tech || lang === "en") return tech;
  return loadedLocalizer ? loadedLocalizer.translateKeyTechnique(tech, lang) : tech;
}

export function translateDishTitle(title: string, lang: AppLanguage): string {
  if (!title) return title;
  if (loadedLocalizer) return loadedLocalizer.translateDishTitle(title, lang);
  if (lang === "en" && !/[\u0400-\u04FFäöüß]/i.test(title)) return title;
  return title;
}

export function translateDishDescription(desc: string, lang: AppLanguage): string {
  if (!desc || lang === "en") return desc;
  return loadedLocalizer ? loadedLocalizer.translateDishDescription(desc, lang) : desc;
}

export function localizeTierData(tier: TierData, lang: AppLanguage): TierData {
  if (!tier) return tier;
  if (loadedLocalizer) return loadedLocalizer.localizeTierData(tier, lang);
  return tier;
}

export function localizeDishConcept(dish: DishConcept, lang: AppLanguage): DishConcept {
  if (!dish) return dish;
  if (loadedLocalizer) return loadedLocalizer.localizeDishConcept(dish, lang);
  if (lang === "en" && dish.localizedAtSource !== "ru" && dish.localizedAtSource !== "de") {
    return dish;
  }
  return dish;
}
