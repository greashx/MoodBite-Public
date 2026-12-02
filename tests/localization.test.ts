const isVitest = typeof process !== "undefined" && Boolean(process.env["VITEST"]);

let describe: (name: string, fn: () => void | Promise<void>) => void;
let it: (name: string, fn: () => void | Promise<void>) => void;
let beforeEach: (fn: () => void | Promise<void>) => void;
let expect: (actual: any) => {
  toBe: (expected: any) => void;
  toEqual: (expected: any) => void;
  toContain: (expected: any) => void;
};

if (isVitest) {
  const v = await import("vitest");
  describe = v.describe;
  it = v.it;
  beforeEach = v.beforeEach;
  expect = v.expect as any;
} else {
  const nt = await import("node:test");
  describe = nt.describe;
  it = nt.it;
  beforeEach = nt.beforeEach;
  expect = (actual: any) => ({
    toBe: (expected: any) => {
      if (actual !== expected) {
        throw new Error(`Expected ${JSON.stringify(actual)} to be ${JSON.stringify(expected)}`);
      }
    },
    toEqual: (expected: any) => {
      const a = JSON.stringify(actual);
      const b = JSON.stringify(expected);
      if (a !== b) {
        throw new Error(`Expected ${a} to equal ${b}`);
      }
    },
    toContain: (expected: any) => {
      if (typeof actual === "string") {
        if (!actual.includes(expected)) {
          throw new Error(`Expected "${actual}" to contain "${expected}"`);
        }
      } else if (Array.isArray(actual)) {
        if (!actual.includes(expected)) {
          throw new Error(`Expected array to contain ${JSON.stringify(expected)}`);
        }
      } else {
        throw new Error(`Cannot run toContain on ${typeof actual}`);
      }
    },
  });
}
import fs from "node:fs";
import path from "node:path";
import {
  SUPPORTED_LANGUAGES,
  LANGUAGE_LIST,
  TRANSLATIONS,
  ensureLocaleLoaded,
  detectBrowserLanguage,
  getActiveLanguage,
  setActiveLanguage,
  getSpeechLocale,
  getTranslations,
  resolveEnglishCanonicalIngredient,
  translateIngredientName,
  translateEquipmentName,
  translateCategoryName,
  translateCuisineName,
  translateVibePreset,
  translateAllergenName,
  localizeDishConcept,
  translateBadgeName,
  translateTrackLabel,
  translateIngredientPhrase,
  getLocalizedSafetyRuleTitle,
  getLocalizedSafetyPrompt,
  getLocalizedConservativeAlternative,
} from "../src/lib/i18n";
import {
  getEquipmentTrackLabel,
  getProbeGuidanceText,
} from "../src/components/moodbite/cookingModeHelpers";
import { classifyIngredient } from "../src/lib/moodbite/ingredientNormalizer";
import { isIngredientMatch } from "../src/lib/moodbite/multiDayPlanner";
import { parseVoiceTranscriptLocally } from "../src/services/pantryIntakeService";
import { parseKitchenVoiceCommand } from "../src/lib/moodbite/useKitchenVoiceCommands";
import {
  formatStepSsml,
  formatStepScript,
  getLocalizedVoiceConfig,
} from "../src/lib/moodbite/kitchenSpeech";
import { getLanguageDirective } from "../server/prompts/recipePrompts";
import { generateVectorDagDish } from "../src/lib/moodbite/engine";
import type { DishConcept } from "../src/lib/moodbite/types";

describe("MoodBite Localization (EN, RU, DE)", () => {
  beforeEach(() => {
    setActiveLanguage("en");
  });

  describe("1. Core Language Config & Detection", () => {
    it("supports English, Russian, and German with complete metadata", () => {
      expect(LANGUAGE_LIST.map((l) => l.code)).toEqual(["en", "ru", "de"]);
      expect(SUPPORTED_LANGUAGES.en.speechLocale).toBe("en-US");
      expect(SUPPORTED_LANGUAGES.ru.speechLocale).toBe("ru-RU");
      expect(SUPPORTED_LANGUAGES.de.speechLocale).toBe("de-DE");
    });

    it("switches active language and returns matching speech locale", async () => {
      setActiveLanguage("ru");
      await ensureLocaleLoaded("ru");
      expect(getActiveLanguage()).toBe("ru");
      expect(getSpeechLocale()).toBe("ru-RU");
      expect(getTranslations().settings.title).toBe("Настройки");

      setActiveLanguage("de");
      await ensureLocaleLoaded("de");
      expect(getActiveLanguage()).toBe("de");
      expect(getSpeechLocale()).toBe("de-DE");
      expect(getTranslations().settings.title).toBe("Einstellungen");

      setActiveLanguage("en");
      expect(getActiveLanguage()).toBe("en");
      expect(getSpeechLocale()).toBe("en-US");
      expect(getTranslations().settings.title).toBe("Settings");
    });

    it("maintains identical translation key structure across en, ru, and de", async () => {
      const enDict = TRANSLATIONS.en;
      const ruDict = await ensureLocaleLoaded("ru");
      const deDict = await ensureLocaleLoaded("de");
      const enSections = Object.keys(enDict).sort();
      const ruSections = Object.keys(ruDict).sort();
      const deSections = Object.keys(deDict).sort();
      expect(ruSections).toEqual(enSections);
      expect(deSections).toEqual(enSections);

      for (const section of enSections) {
        const enKeys = Object.keys((enDict as any)[section]).sort();
        const ruKeys = Object.keys((ruDict as any)[section]).sort();
        const deKeys = Object.keys((deDict as any)[section]).sort();
        expect(ruKeys).toEqual(enKeys);
        expect(deKeys).toEqual(enKeys);
      }
    });
  });

  describe("2. Bidirectional Culinary Dictionary & Cross-Language Matching", () => {
    it("resolves Russian and German ingredient names back to canonical English", () => {
      expect(resolveEnglishCanonicalIngredient("Куриная грудка")).toBe("Chicken Breast");
      expect(resolveEnglishCanonicalIngredient("чеснок")).toBe("Garlic");
      expect(resolveEnglishCanonicalIngredient("Hähnchenbrust")).toBe("Chicken Breast");
      expect(resolveEnglishCanonicalIngredient("Knoblauch")).toBe("Garlic");
    });

    it("translates canonical English ingredients, equipment, categories, cuisines, and allergens into RU and DE", () => {
      expect(translateIngredientName("Chicken Breast", "ru")).toBe("Куриная грудка");
      expect(translateIngredientName("Chicken Breast", "de")).toBe("Hähnchenbrust");

      expect(translateEquipmentName("Air Fryer", "ru")).toBe("Аэрогриль");
      expect(translateEquipmentName("Air Fryer", "de")).toBe("Heißluftfritteuse");

      expect(translateCategoryName("protein", "ru")).toBe("Белки");
      expect(translateCategoryName("protein", "de")).toBe("Proteine");

      expect(translateCuisineName("Mediterranean", "ru")).toBe("Средиземноморская");
      expect(translateCuisineName("Mediterranean", "de")).toBe("Mediterran");

      expect(translateVibePreset("Cozy & Warm", "ru")).toBe("Уютно и тепло");
      expect(translateVibePreset("Cozy & Warm", "de")).toBe("Gemütlich & Warm");

      expect(translateAllergenName("gluten", "ru")).toBe("Без глютена");
      expect(translateAllergenName("gluten", "de")).toBe("Glutenfrei");
    });

    it("classifies Russian and German ingredients as valid edible food (never gibberish/bizarre)", () => {
      const ruChicken = classifyIngredient("Куриная грудка");
      expect(ruChicken.isInedible).toBe(false);
      expect(ruChicken.status).toBe("valid");
      expect(ruChicken.canonicalName).toBe("Chicken Breast");

      const deGarlic = classifyIngredient("Knoblauch");
      expect(deGarlic.isInedible).toBe(false);
      expect(deGarlic.status).toBe("valid");
      expect(deGarlic.canonicalName).toBe("Garlic");
    });

    it("matches ingredients across languages in multiDayPlanner", () => {
      expect(isIngredientMatch("Chicken Breast", "Куриная грудка")).toBe(true);
      expect(isIngredientMatch("Chicken Breast", "Hähnchenbrust")).toBe(true);
      expect(isIngredientMatch("Garlic", "Чеснок")).toBe(true);
      expect(isIngredientMatch("Garlic", "Knoblauch")).toBe(true);
      expect(isIngredientMatch("Spinach", "Шпинат")).toBe(true);
      expect(isIngredientMatch("Spinach", "Spinat")).toBe(true);
      expect(isIngredientMatch("Куриная грудка", "Chicken Breast")).toBe(true);
      expect(isIngredientMatch("Hähnchenbrust", "Chicken Breast")).toBe(true);
      expect(isIngredientMatch("Чеснок", "Garlic")).toBe(true);
      expect(isIngredientMatch("Knoblauch", "Garlic")).toBe(true);
      expect(isIngredientMatch("Шпинат", "Spinach")).toBe(true);
      expect(isIngredientMatch("Spinat", "Spinach")).toBe(true);
    });

    it("localizes offline DishConcept ingredients and equipment into RU and DE", () => {
      const sampleDish: DishConcept = {
        title: "Skillet Chicken & Rice",
        archetype: "pan-sear",
        servings: 2,
        cuisineTag: "Mediterranean",
        vibeTags: ["Cozy & Warm"],
        tiers: {
          lazy: {
            id: "lazy",
            title: "Lazy Night",
            badge: "LAZY",
            description: "Quick 1-pan skillet",
            timeEstimate: "15 mins",
            timeMinutes: 15,
            equipment: ["Stovetop"],
            keyTechnique: "Pan sear",
            ingredients: [
              { name: "Chicken Breast", amount: "300g", status: "HAVE", substitutes: [] },
              { name: "Garlic", amount: "2 cloves", status: "HAVE", substitutes: [] },
            ],
            steps: [{ stepNumber: 1, instruction: "Sear chicken.", timerSeconds: 300 }],
          },
          basic: {
            id: "basic",
            title: "Basic",
            badge: "BASIC",
            description: "Balanced",
            timeEstimate: "20 mins",
            timeMinutes: 20,
            equipment: ["Stovetop"],
            keyTechnique: "Pan sear",
            ingredients: [],
            steps: [],
          },
          chef: {
            id: "chef",
            title: "Chef",
            badge: "CHEF",
            description: "Elevated",
            timeEstimate: "30 mins",
            timeMinutes: 30,
            equipment: ["Stovetop"],
            keyTechnique: "Pan sear",
            ingredients: [],
            steps: [],
          },
        },
      };

      const localizedRu = localizeDishConcept(sampleDish, "ru");
      expect(localizedRu.cuisineTag).toBe("Средиземноморская");
      expect(localizedRu.tiers.lazy.ingredients[0]?.name).toBe("Куриная грудка");
      expect(localizedRu.tiers.lazy.ingredients[1]?.name).toBe("Чеснок");
      expect(localizedRu.tiers.lazy.equipment[0]).toBe("Плита");

      const localizedDe = localizeDishConcept(sampleDish, "de");
      expect(localizedDe.cuisineTag).toBe("Mediterran");
      expect(localizedDe.tiers.lazy.ingredients[0]?.name).toBe("Hähnchenbrust");
      expect(localizedDe.tiers.lazy.ingredients[1]?.name).toBe("Knoblauch");
      expect(localizedDe.tiers.lazy.equipment[0]).toBe("Herd");
    });
  });

  describe("3. Multilingual Voice Pantry Intake & Kitchen Voice Commands", () => {
    it("parses Russian spoken pantry transcripts with conversational prefixes and quantities", () => {
      const items = parseVoiceTranscriptLocally(
        "У меня есть 500 г куриная грудка, 2 шт яйца и шпинат",
      );
      expect(items.length).toBe(3);
      expect(items[0]?.amount).toBe("500g");
      expect(items[0]?.name.toLowerCase()).toContain("chicken breast");
      expect(items[1]?.amount).toBe("2 pcs");
      expect(items[2]?.name.toLowerCase()).toContain("spinach");
    });

    it("parses German spoken pantry transcripts with conversational prefixes and quantities", () => {
      const items = parseVoiceTranscriptLocally(
        "Ich habe 400 Gramm Hähnchenbrust, 3 Stück Eier und Spinat",
      );
      expect(items.length).toBe(3);
      expect(items[0]?.amount).toBe("400g");
      expect(items[0]?.name.toLowerCase()).toContain("chicken breast");
      expect(items[1]?.amount).toBe("3 pcs");
      expect(items[2]?.name.toLowerCase()).toContain("spinach");
    });

    it("recognizes Russian kitchen voice commands", () => {
      expect(parseKitchenVoiceCommand("дальше")).toBe("NEXT");
      expect(parseKitchenVoiceCommand("следующий шаг")).toBe("NEXT");
      expect(parseKitchenVoiceCommand("готово")).toBe("NEXT");
      expect(parseKitchenVoiceCommand("назад")).toBe("BACK");
      expect(parseKitchenVoiceCommand("повтори")).toBe("REPEAT");
      expect(parseKitchenVoiceCommand("прочитай")).toBe("REPEAT");
      expect(parseKitchenVoiceCommand("запусти таймер")).toBe("START_TIMER");
      expect(parseKitchenVoiceCommand("пауза")).toBe("PAUSE_TIMER");
      expect(parseKitchenVoiceCommand("стоп таймер")).toBe("PAUSE_TIMER");
      expect(parseKitchenVoiceCommand("сбрось таймер")).toBe("RESET_TIMER");
      expect(parseKitchenVoiceCommand("помощь пригорает")).toBe("SOS");
      expect(parseKitchenVoiceCommand("помоги")).toBe("SOS");
    });

    it("recognizes German kitchen voice commands", () => {
      expect(parseKitchenVoiceCommand("weiter")).toBe("NEXT");
      expect(parseKitchenVoiceCommand("nächster schritt")).toBe("NEXT");
      expect(parseKitchenVoiceCommand("fertig")).toBe("NEXT");
      expect(parseKitchenVoiceCommand("zurück")).toBe("BACK");
      expect(parseKitchenVoiceCommand("wiederholen")).toBe("REPEAT");
      expect(parseKitchenVoiceCommand("bitte wiederholen")).toBe("REPEAT");
      expect(parseKitchenVoiceCommand("timer starten")).toBe("START_TIMER");
      expect(parseKitchenVoiceCommand("pause")).toBe("PAUSE_TIMER");
      expect(parseKitchenVoiceCommand("timer stoppen")).toBe("PAUSE_TIMER");
      expect(parseKitchenVoiceCommand("timer zurücksetzen")).toBe("RESET_TIMER");
      expect(parseKitchenVoiceCommand("hilfe es brennt")).toBe("SOS");
      expect(parseKitchenVoiceCommand("notfall")).toBe("SOS");
    });
  });

  describe("4. Localized TTS & AI Generation Language Directives", () => {
    it("formats TTS step scripts and SSML in Russian and German when language is active", () => {
      const step = {
        stepNumber: 1,
        instruction: "Обжарьте чеснок до золотистого цвета.",
        sensoryCue: { type: "smell" as const, cueText: "Тёплый чесночный аромат." },
      };

      setActiveLanguage("ru");
      const ruScript = formatStepScript(step, 0, 3, { narrateSensoryCues: true });
      expect(ruScript).toContain("Шаг 1 из 3");
      expect(ruScript).toContain("Ориентир по аромату");
      const ruVoice = getLocalizedVoiceConfig("warm-sous-chef", "ru");
      expect(ruVoice.languageCode).toBe("ru-RU");

      setActiveLanguage("de");
      const deSsml = formatStepSsml(
        {
          stepNumber: 2,
          instruction: "Knoblauch goldbraun anbraten.",
          sensoryCue: { type: "sound" as const, cueText: "Sanftes Brutzeln." },
        },
        1,
        4,
        { narrateSensoryCues: true },
      );
      expect(deSsml).toContain("Schritt 2 von 4");
      expect(deSsml).toContain("Klang-Hinweis");
      const deVoice = getLocalizedVoiceConfig("warm-sous-chef", "de");
      expect(deVoice.languageCode).toBe("de-DE");
    });

    it("generates strict Russian and German AI prompt directives while keeping JSON keys in English", () => {
      const ruDirective = getLanguageDirective("ru");
      expect(ruDirective).toContain("RUSSIAN (Русский язык)");
      expect(ruDirective).toContain("Keep all JSON property keys");

      const deDirective = getLanguageDirective("de");
      expect(deDirective).toContain("GERMAN (Deutsch)");
      expect(deDirective).toContain("Keep all JSON property keys");

      const enDirective = getLanguageDirective("en");
      expect(enDirective).toBe("");
    });
  });

  describe("5. Deep Language Separation & Prevention of Language Mixing", () => {
    it("translates equipment names 100% bidirectionally between EN, RU, and DE", () => {
      expect(translateEquipmentName("1 Pot", "ru")).toBe("1 кастрюля");
      expect(translateEquipmentName("1 Pot", "de")).toBe("1 Topf");
      expect(translateEquipmentName("1 Pot", "en")).toBe("1 Pot");

      // Reverse resolution: Russian equipment converts cleanly back to English and to German
      expect(translateEquipmentName("1 кастрюля", "en")).toBe("1 Pot");
      expect(translateEquipmentName("1 кастрюля", "de")).toBe("1 Topf");
      expect(translateEquipmentName("1 кастрюля", "ru")).toBe("1 кастрюля");

      // Reverse resolution: German equipment converts cleanly back to English and to Russian
      expect(translateEquipmentName("1 Topf", "en")).toBe("1 Pot");
      expect(translateEquipmentName("1 Topf", "ru")).toBe("1 кастрюля");
      expect(translateEquipmentName("1 Topf", "de")).toBe("1 Topf");
    });

    it("translates tier badges 100% bidirectionally without language mixing", () => {
      expect(translateBadgeName("1-Pan", "ru")).toBe("1 сковорода");
      expect(translateBadgeName("1-Pan", "de")).toBe("1-Pfanne");
      expect(translateBadgeName("1-Pan", "en")).toBe("1-Pan");

      // Reverse from Russian
      expect(translateBadgeName("1 сковорода", "en")).toBe("1-Pan");
      expect(translateBadgeName("1 сковорода", "de")).toBe("1-Pfanne");
    });

    it("translates track labels and prevents mixed '1 КАСТРЮЛЯ (MAIN COOK)' strings", () => {
      // Legacy or mixed strings resolve cleanly
      expect(translateTrackLabel("1 КАСТРЮЛЯ (MAIN COOK)", "en")).toBe("1 Pot (Main Cook)");
      expect(translateTrackLabel("1 КАСТРЮЛЯ (MAIN COOK)", "ru")).toBe("1 кастрюля (основное)");
      expect(translateTrackLabel("1 КАСТРЮЛЯ (MAIN COOK)", "de")).toBe("1 Topf (Hauptgericht)");

      // Canonical track positions
      expect(translateTrackLabel("Prep & Mise en Place", "ru")).toBe("Подготовка и нарезка");
      expect(translateTrackLabel("Prep & Mise en Place", "de")).toBe(
        "Vorbereitung & Mise en Place",
      );
      expect(translateTrackLabel("Stovetop 1 (Main Cook)", "ru")).toBe("Конфорка 1 (основное)");
      expect(translateTrackLabel("Stovetop 1 (Main Cook)", "de")).toBe("Herd 1 (Hauptgericht)");
      expect(translateTrackLabel("Конфорка 1 (основное)", "en")).toBe("Stovetop 1 (Main Cook)");
    });

    it("derives equipment track labels with zero cross-language mixups", () => {
      const step = { stepNumber: 1, instruction: "Simmer in pot." };
      const tierWithRu = {
        id: "lazy" as const,
        title: "Lazy",
        badge: "1-Vessel",
        description: "",
        timeMinutes: 15,
        timeEstimate: "15 min",
        equipment: ["1 кастрюля"],
        keyTechnique: "Boil",
        ingredients: [],
        steps: [step],
      };

      // In English: NO Russian words
      const enLabel = getEquipmentTrackLabel(step, tierWithRu, null, "en");
      expect(enLabel).toBe("Stovetop 1 (Main Cook)");

      // In Russian: NO English words
      const ruLabel = getEquipmentTrackLabel(step, tierWithRu, null, "ru");
      expect(ruLabel).toBe("Конфорка 1 (основное)");

      // In German: NO English or Russian words
      const deLabel = getEquipmentTrackLabel(step, tierWithRu, null, "de");
      expect(deLabel).toBe("Herd 1 (Hauptgericht)");
    });

    it("localizes step ingredient phrases cleanly", () => {
      expect(translateIngredientPhrase("250g Spinach", "ru")).toBe("250г шпинат");
      expect(translateIngredientPhrase("250g Spinach", "de")).toBe("250g Spinat");
      expect(translateIngredientPhrase("1 tsp Salt", "ru")).toBe("1 ч. л. соль");
      expect(translateIngredientPhrase("1 tsp Salt", "de")).toBe("1 TL Salz");

      // Reverse from Russian to English
      expect(translateIngredientPhrase("250г шпинат", "en")).toBe("250g Spinach");
    });

    it("localizes food safety gates in all 3 languages without mixing", () => {
      const poultryGate = {
        hazard: "raw_poultry" as const,
        ruleTitle: "USDA Biological Minimum: Poultry 74°C (165°F)",
        verificationPrompt:
          "Confirm internal temperature has reached at least 74°C (165°F) at the thickest part.",
        conservativeAlternative:
          "Pierce deepest portion: meat must be completely opaque matte white throughout...",
        blocking: true,
        requiredTool: "thermometer" as const,
      };

      // Russian
      expect(getLocalizedSafetyRuleTitle(poultryGate, "ru")).toBe(
        "Биологический минимум USDA: птица 74°C (165°F)",
      );
      expect(getLocalizedSafetyPrompt(poultryGate, "ru")).toContain(
        "Убедитесь, что внутренняя температура достигла минимум 74°C",
      );
      expect(getLocalizedConservativeAlternative(poultryGate, "ru")).toContain(
        "Проколите самую толстую часть",
      );
      expect(getProbeGuidanceText(poultryGate.ruleTitle, "ru")).toContain("кулинарным термометром");

      // German
      expect(getLocalizedSafetyRuleTitle(poultryGate, "de")).toBe(
        "USDA-Biologisches Minimum: Geflügel 74°C (165°F)",
      );
      expect(getLocalizedSafetyPrompt(poultryGate, "de")).toContain(
        "Bestätigen Sie, dass die Kerntemperatur",
      );
      expect(getProbeGuidanceText(poultryGate.ruleTitle, "de")).toContain("Einstichthermometer");

      // English
      expect(getLocalizedSafetyRuleTitle(poultryGate, "en")).toBe(
        "USDA Biological Minimum: Poultry 74°C (165°F)",
      );
      expect(getLocalizedSafetyPrompt(poultryGate, "en")).toContain(
        "Confirm internal temperature has reached",
      );
    });

    it("localizes a dish bidirectionally between English, Russian, and German", () => {
      const dish: DishConcept = {
        id: "test-dish-1",
        title: "Chicken & Spinach Toss",
        subtitle: "Quick dinner",
        cuisineTag: "Mediterranean",
        archetype: "toss",
        servings: 2,
        vibeTags: ["quick"],
        tiers: {
          lazy: {
            id: "lazy",
            title: "Lazy Toss",
            badge: "1-Pan",
            description: "Quick",
            timeMinutes: 15,
            timeEstimate: "15 min",
            equipment: ["1 Skillet"],
            keyTechnique: "Pan-Sear",
            ingredients: [
              { name: "Chicken Breast", amount: "300g", status: "HAVE", substitutes: [] },
              { name: "Spinach", amount: "200g", status: "HAVE", substitutes: [] },
            ],
            steps: [{ stepNumber: 1, instruction: "Add **200g Spinach** to the skillet." }],
          },
          basic: {
            id: "basic",
            title: "Basic",
            badge: "Basic",
            description: "",
            timeMinutes: 20,
            timeEstimate: "20 min",
            equipment: ["1 Skillet"],
            keyTechnique: "",
            ingredients: [],
            steps: [],
          },
          chef: {
            id: "chef",
            title: "Chef",
            badge: "Chef",
            description: "",
            timeMinutes: 30,
            timeEstimate: "30 min",
            equipment: ["1 Skillet"],
            keyTechnique: "",
            ingredients: [],
            steps: [],
          },
        },
      };

      // English -> Russian
      const ruDish = localizeDishConcept(dish, "ru");
      expect(ruDish.cuisineTag).toBe("Средиземноморская");
      expect(ruDish.tiers.lazy.badge).toBe("1 сковорода");
      expect(ruDish.tiers.lazy.equipment[0]).toBe("1 сковорода");
      expect(ruDish.tiers.lazy.ingredients[0]!.name).toBe("Куриная грудка");
      expect(ruDish.tiers.lazy.ingredients[1]!.name).toBe("Шпинат");
      expect(ruDish.tiers.lazy.steps[0]!.instruction).toContain("200г шпинат");

      // Russian -> German (direct round-trip across languages)
      const deDish = localizeDishConcept(ruDish, "de");
      expect(deDish.cuisineTag).toBe("Mediterran");
      expect(deDish.tiers.lazy.badge).toBe("1-Pfanne");
      expect(deDish.tiers.lazy.equipment[0]).toBe("1 Pfanne");
      expect(deDish.tiers.lazy.ingredients[0]!.name).toBe("Hähnchenbrust");
      expect(deDish.tiers.lazy.ingredients[1]!.name).toBe("Spinat");
      expect(deDish.tiers.lazy.steps[0]!.instruction).toContain("200g Spinat");

      // German -> English (back to original English)
      const restoredEn = localizeDishConcept(deDish, "en");
      expect(restoredEn.cuisineTag).toBe("Mediterranean");
      expect(restoredEn.tiers.lazy.badge).toBe("1-Pan");
      expect(["1 Skillet", "1 Pan"]).toContain(restoredEn.tiers.lazy.equipment[0]);
      expect(restoredEn.tiers.lazy.ingredients[0]!.name).toBe("Chicken Breast");
      expect(restoredEn.tiers.lazy.ingredients[1]!.name).toBe("Spinach");
      expect(restoredEn.tiers.lazy.steps[0]!.instruction).toContain("200g Spinach");
    });

    it("localizes full Engine 3.0 DAG dishes (tier metadata, keyTechnique, AST prose, sensory cues) cleanly into RU and DE", () => {
      const enDish = generateVectorDagDish(
        [
          { name: "Chicken Breast", amount: "350g" },
          { name: "Broccoli", amount: "200g" },
          { name: "Garlic", amount: "3 cloves" },
          { name: "Pasta", amount: "200g" },
        ],
        2,
        ["1 Pan"],
        "staples",
        "Mediterranean",
      );

      const ruDish = localizeDishConcept(enDish, "ru");
      const deDish = localizeDishConcept(enDish, "de");

      const leakedMetaEn =
        /1-Vessel Express|Balanced Staged|Chef Fond & Finish|Thermal Density Staging|Staged Fond & Deglaze|Low-Heat Custard Control|Pruned single-vessel DAG|Staged thermal entry ordered|Full topological DAG execution/i;
      const leakedStepEn =
        /over high heat|over medium-high heat|over medium heat|over medium-low heat|over low heat|off the heat|with a paper towel|until deeply browned|until crisp and cooked through|so it never scorches|reserving the rendered pan fat|season to taste with|until al dente|warm the skillet/i;

      for (const tierKey of ["lazy", "basic", "chef"] as const) {
        const ruTier = ruDish.tiers[tierKey];
        const deTier = deDish.tiers[tierKey];
        const enTier = enDish.tiers[tierKey];

        expect(/[\u0400-\u04FF]/.test(ruTier.title)).toBe(true);
        expect(/[\u0400-\u04FF]/.test(ruTier.description)).toBe(true);
        expect(/[\u0400-\u04FF]/.test(ruTier.keyTechnique)).toBe(true);
        expect(leakedMetaEn.test(ruTier.title)).toBe(false);
        expect(leakedMetaEn.test(ruTier.description)).toBe(false);
        expect(leakedMetaEn.test(ruTier.keyTechnique)).toBe(false);

        expect(deTier.title === enTier.title).toBe(false);
        expect(deTier.description === enTier.description).toBe(false);
        expect(deTier.keyTechnique === enTier.keyTechnique).toBe(false);
        expect(leakedMetaEn.test(deTier.title)).toBe(false);
        expect(leakedMetaEn.test(deTier.description)).toBe(false);
        expect(leakedMetaEn.test(deTier.keyTechnique)).toBe(false);

        for (let i = 0; i < enTier.steps.length; i++) {
          const enStep = enTier.steps[i]!;
          const ruStep = ruTier.steps[i]!;
          const deStep = deTier.steps[i]!;

          expect(/[\u0400-\u04FF]/.test(ruStep.instruction)).toBe(true);
          expect(leakedStepEn.test(ruStep.instruction)).toBe(false);
          if (ruStep.sensoryCue?.cueText) {
            expect(/[\u0400-\u04FF]/.test(ruStep.sensoryCue.cueText)).toBe(true);
          }

          expect(deStep.instruction === enStep.instruction).toBe(false);
          expect(leakedStepEn.test(deStep.instruction)).toBe(false);
          if (enStep.sensoryCue?.cueText && deStep.sensoryCue?.cueText) {
            expect(deStep.sensoryCue.cueText === enStep.sensoryCue.cueText).toBe(false);
          }
        }
      }
    });

    it("localizes sweet oats porridge, garlic-pasta, and tofu-noodle dishes into RU and DE without leaked English template phrases", () => {
      const pantries = [
        [
          { name: "Oats", amount: "120g" },
          { name: "Milk", amount: "300ml" },
          { name: "Banana", amount: "1 whole" },
          { name: "Honey", amount: "1 tbsp" },
        ],
        [
          { name: "Pasta", amount: "250g" },
          { name: "Canned Tomatoes", amount: "400g" },
          { name: "Garlic", amount: "3 cloves" },
          { name: "Olive Oil", amount: "2 tbsp" },
          { name: "Cheese", amount: "80g" },
        ],
        [
          { name: "Tofu", amount: "250g" },
          { name: "Rice Noodles", amount: "200g" },
          { name: "Soy Sauce", amount: "2 tbsp" },
          { name: "Garlic", amount: "2 cloves" },
        ],
        [
          { name: "Cheese", amount: "150g" },
          { name: "Bread", amount: "4 slices" },
          { name: "Butter", amount: "2 tbsp" },
        ],
        [
          { name: "Gnocchi", amount: "300g" },
          { name: "Pesto", amount: "60g" },
          { name: "Cherry Tomatoes", amount: "150g" },
        ],
        [
          { name: "Canned Tuna", amount: "200g" },
          { name: "Greek Yogurt", amount: "80g" },
          { name: "Romaine Lettuce", amount: "100g" },
          { name: "Honey", amount: "1 tbsp" },
        ],
      ];

      const leakRegex =
        /\b(measure and organize|sit off direct heat|crisp exteriors settle|flavors settle evenly|softened and fragrant|golden at the edges|creamy and tender|pillowy and tender|loosen the strands|per side until crisp|transfer crisp|fold the crisp|with a splash|until al dente|warm serving bowls|over medium|off the heat|skillet melt|creamy stovetop|porridge|savory|until heated through|to build a light pan sauce|toss in the drained|toss with the drained|until tender, then drain well|smooth, glossy glaze|dollop in|cool, creamy contrast)\b/i;

      for (const pantry of pantries) {
        const enDish = generateVectorDagDish(pantry);
        for (const lang of ["ru", "de"] as const) {
          const localized = localizeDishConcept(enDish, lang);
          expect(localized.title !== enDish.title).toBe(true);
          expect(leakRegex.test(localized.title) ? localized.title : "").toBe("");
          for (const tierKey of ["lazy", "basic", "chef"] as const) {
            for (const step of localized.tiers[tierKey].steps) {
              expect(leakRegex.test(step.instruction) ? step.instruction : "").toBe("");
            }
          }
        }
      }

      // Also verify 2-vessel pasta re-entry & honey glaze localization
      const twoVesselEn = generateVectorDagDish(
        [
          { name: "Chicken Breast", amount: "350g" },
          { name: "Pasta", amount: "250g" },
          { name: "Honey", amount: "1 tbsp" },
        ],
        2,
        ["1 Pan", "1 Pot"],
      );
      for (const lang of ["ru", "de"] as const) {
        const localized = localizeDishConcept(twoVesselEn, lang);
        for (const tierKey of ["lazy", "basic", "chef"] as const) {
          for (const step of localized.tiers[tierKey].steps) {
            expect(leakRegex.test(step.instruction) ? step.instruction : "").toBe("");
          }
        }
      }
    });

    it("TierSwitchSheet interpolates {current}, {total}, and {completed} cleanly across EN, RU, and DE", async () => {
      const sheetSource = fs.readFileSync(
        path.resolve(process.cwd(), "src/components/moodbite/cooking/TierSwitchSheet.tsx"),
        "utf-8",
      );
      expect(sheetSource).toContain('.replace("{current}"');
      expect(
        sheetSource.includes('reconstructStepProgress\n                  .replace("{step}"'),
      ).toBe(false);

      for (const lang of ["en", "ru", "de"] as const) {
        await ensureLocaleLoaded(lang);
        const dict = getTranslations(lang);
        const interpolated = dict.cooking.reconstructStepProgress
          .replace("{current}", "2")
          .replace("{total}", "4")
          .replace("{completed}", "1");
        expect(interpolated).toContain("2");
        expect(interpolated).toContain("4");
        expect(interpolated).toContain("1");
        expect(/\{[a-zA-Z_]+\}/.test(interpolated)).toBe(false);
      }
    });
  });
});
