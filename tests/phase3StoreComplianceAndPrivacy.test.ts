import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SettingsView } from "../src/components/SettingsView";
import { LegalDocumentModal } from "../src/components/settings/PrivacyAndAboutSection";
import { ensureLocaleLoaded, getActiveLanguage, setActiveLanguage } from "../src/lib/i18n";
import { en } from "../src/lib/i18n/locales/en";
import { getTelemetryStore, recordCookingStart } from "../src/lib/moodbite/telemetry";
import { LocalRepository } from "../src/services/localRepository";
import {
  eraseAllUserData,
  exportAllUserData,
  getCookingHistory,
  getPreferences,
  savePreferences,
  saveRecipeToHistory,
  DEFAULT_PREFERENCES,
} from "../src/services/storageService";

console.log("=== Running Phase 3: Store Compliance, Privacy & Data Deletion Tests ===");

// Set up mock window + localStorage environment for Node test execution
const storageMap = new Map<string, string>();
const dispatchedEvents: string[] = [];

const mockLocalStorage = {
  get length() {
    return storageMap.size;
  },
  key(index: number) {
    return Array.from(storageMap.keys())[index] ?? null;
  },
  getItem(key: string) {
    return storageMap.has(key) ? storageMap.get(key)! : null;
  },
  setItem(key: string, value: string) {
    storageMap.set(key, String(value));
  },
  removeItem(key: string) {
    storageMap.delete(key);
  },
  clear() {
    storageMap.clear();
  },
};

const sessionMap = new Map<string, string>();
const mockSessionStorage = {
  get length() {
    return sessionMap.size;
  },
  key(index: number) {
    return Array.from(sessionMap.keys())[index] ?? null;
  },
  getItem(key: string) {
    return sessionMap.has(key) ? sessionMap.get(key)! : null;
  },
  setItem(key: string, value: string) {
    sessionMap.set(key, String(value));
  },
  removeItem(key: string) {
    sessionMap.delete(key);
  },
  clear() {
    sessionMap.clear();
  },
};

(globalThis as Record<string, unknown>)["window"] = {
  localStorage: mockLocalStorage,
  sessionStorage: mockSessionStorage,
  dispatchEvent(event: { type?: string }) {
    if (event?.type) dispatchedEvents.push(event.type);
    return true;
  },
};
(globalThis as Record<string, unknown>)["localStorage"] = mockLocalStorage;
(globalThis as Record<string, unknown>)["sessionStorage"] = mockSessionStorage;
if (typeof CustomEvent === "undefined") {
  (globalThis as Record<string, unknown>)["CustomEvent"] = class CustomEvent {
    type: string;
    constructor(type: string) {
      this.type = type;
    }
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;");
}

function containsRenderedText(html: string, text: string): boolean {
  return html.includes(text) || html.includes(escapeHtml(text));
}

async function runTests() {
  // 1. Test exportAllUserData() includes all user data keys
  {
    storageMap.clear();
    await LocalRepository.saveActivePantry([
      { name: "chicken breast" },
      { name: "garlic" },
      { name: "lemon" },
    ]);
    mockLocalStorage.setItem(
      "moodbite_active_3night_plan",
      JSON.stringify({ id: "plan_1", status: "active", nights: [] }),
    );
    mockLocalStorage.setItem(
      "moodbite_3night_plan_history",
      JSON.stringify([{ id: "plan_old", status: "completed", nights: [] }]),
    );
    mockLocalStorage.setItem(
      "moodbite_streak",
      JSON.stringify({ currentStreak: 4, bestStreak: 7, lastCookedDate: "2026-10-16" }),
    );
    saveRecipeToHistory({
      id: "rec_1",
      dishTitle: "Lemon Garlic Chicken",
      selectedTier: "basic",
      tierData: {
        id: "basic",
        title: "Weeknight Essential",
        badge: "BASIC",
        description: "Quick lemon chicken",
        timeMinutes: 20,
        timeEstimate: "20m",
        equipment: ["Stovetop"],
        keyTechnique: "Pan-searing",
        ingredients: [],
        steps: [],
      },
      vibeTags: ["Cozy"],
      servings: 2,
      dateCooked: new Date().toISOString(),
      isFavorite: true,
      userCategories: [],
    });
    mockLocalStorage.setItem("moodbite_lang", "de");

    const exportedRaw = exportAllUserData();
    const exported = JSON.parse(exportedRaw);

    assert.strictEqual(
      Array.isArray(exported.activePantry),
      true,
      "Export must include activePantry",
    );
    assert.strictEqual(
      exported.activePantry.length,
      3,
      "Exported activePantry must contain 3 items",
    );
    assert.strictEqual(
      exported.activeThreeNightPlan?.id,
      "plan_1",
      "Export must include activeThreeNightPlan",
    );
    assert.strictEqual(
      exported.threeNightPlanHistory?.length,
      1,
      "Export must include threeNightPlanHistory",
    );
    assert.strictEqual(exported.streak?.currentStreak, 4, "Export must include cooking streak");
    assert.strictEqual(exported.cookingHistory?.length, 1, "Export must include cookingHistory");
    assert.strictEqual(
      exported.language,
      "de",
      "Export must capture active language stored under moodbite_lang",
    );
    console.log("  ✓ 1. exportAllUserData() exports complete user data JSON");
  }

  // 2. Test LocalRepository.clearAllData() + eraseAllUserData() wipes all keys & dispatches event
  {
    dispatchedEvents.length = 0;
    setActiveLanguage("de");
    recordCookingStart({
      id: "cook_wave5_erase_test",
      dishId: "Lemon Garlic Chicken",
      initialTier: "BASIC",
      finalTier: "BASIC",
    });
    LocalRepository.saveUserEquipment(["Air Fryer"]);
    mockSessionStorage.setItem(
      "moodbite_active_generated_dish",
      JSON.stringify({ title: "Stale" }),
    );
    mockSessionStorage.setItem("moodbite_pre_sos_snapshot", JSON.stringify({ stepIndex: 1 }));
    savePreferences({
      ...DEFAULT_PREFERENCES,
      excludedAllergens: ["peanuts"],
      customDietaryBlocks: ["truffle"],
    });
    mockLocalStorage.setItem("moodbite_pantry_snapshot_snap1", JSON.stringify({ id: "snap1" }));
    mockLocalStorage.setItem("moodbite_user_energy_level", "chef");

    await LocalRepository.clearAllData();
    eraseAllUserData();

    assert.strictEqual(
      LocalRepository.getActivePantrySync().length,
      0,
      "LocalRepository in-memory and persisted active pantry must be cleared",
    );
    assert.strictEqual(
      getTelemetryStore().sessions.length,
      0,
      "Telemetry memoryStore must not resurrect erased sessions after eraseAllUserData",
    );
    assert.strictEqual(
      mockLocalStorage.getItem("moodbite_p1_telemetry"),
      null,
      "moodbite_p1_telemetry must be removed",
    );
    assert.strictEqual(
      mockSessionStorage.getItem("moodbite_active_generated_dish"),
      null,
      "sessionStorage moodbite_active_generated_dish must be cleared on eraseAllUserData",
    );
    assert.strictEqual(
      mockSessionStorage.getItem("moodbite_pre_sos_snapshot"),
      null,
      "sessionStorage moodbite_pre_sos_snapshot must be cleared on eraseAllUserData",
    );
    assert.strictEqual(
      getActiveLanguage(),
      "en",
      "i18n memoryLanguage must reset on eraseAllUserData",
    );
    const winObj = (globalThis as Record<string, unknown>)["window"] as Record<string, unknown>;
    const prevLs = winObj["localStorage"];
    winObj["localStorage"] = undefined;
    try {
      assert.deepStrictEqual(
        LocalRepository.getUserEquipmentSync(),
        ["Stovetop"],
        "LocalRepository memoryStore must reset on eraseAllUserData even when localStorage is unavailable",
      );
    } finally {
      winObj["localStorage"] = prevLs;
    }
    assert.strictEqual(
      mockLocalStorage.getItem("moodbite_active_3night_plan"),
      null,
      "moodbite_active_3night_plan must be removed",
    );
    assert.strictEqual(
      mockLocalStorage.getItem("moodbite_3night_plan_history"),
      null,
      "moodbite_3night_plan_history must be removed",
    );
    assert.strictEqual(
      mockLocalStorage.getItem("moodbite_pantry_snapshot_snap1"),
      null,
      "moodbite_pantry_snapshot_* keys must be removed",
    );
    assert.strictEqual(
      getCookingHistory().length,
      0,
      "Cooking history must be empty after eraseAllUserData",
    );
    const resetPrefs = getPreferences();
    assert.strictEqual(
      (resetPrefs.excludedAllergens ?? []).length,
      0,
      "Preferences excludedAllergens must be reset to default",
    );
    assert.ok(
      dispatchedEvents.includes("moodbite-data-erased"),
      "eraseAllUserData must dispatch moodbite-data-erased event",
    );
    console.log(
      "  ✓ 2. LocalRepository.clearAllData() & eraseAllUserData() wipe all storage and dispatch moodbite-data-erased",
    );
  }

  // 3. Verify SettingsView and decomposed settings sections use in-app confirmation modals (no window.confirm) and render Legal & Safety disclosures
  {
    const settingsDir = path.resolve(process.cwd(), "src/components/settings");
    const settingsSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/SettingsView.tsx"),
      "utf-8",
    );
    const kitchenSectionSrc = fs.readFileSync(
      path.join(settingsDir, "KitchenAndDietarySection.tsx"),
      "utf-8",
    );
    const privacySectionSrc = fs.readFileSync(
      path.join(settingsDir, "PrivacyAndAboutSection.tsx"),
      "utf-8",
    );
    const allSettingsSources = [
      settingsSrc,
      ...fs
        .readdirSync(settingsDir)
        .filter((f) => f.endsWith(".ts") || f.endsWith(".tsx"))
        .sort()
        .map((f) => fs.readFileSync(path.join(settingsDir, f), "utf-8")),
    ].join("\n");

    assert.strictEqual(
      allSettingsSources.includes("window.confirm"),
      false,
      "SettingsView and settings section modules must not use native blocking window.confirm",
    );
    assert.ok(
      settingsSrc.includes("showResetConfirm") &&
        settingsSrc.includes("t.settings.resetConfirmTitle") &&
        en.settings.resetConfirmTitle.includes("Reset Kitchen Memory"),
      "SettingsView must render an in-app Reset Kitchen Memory confirmation modal",
    );
    assert.ok(
      settingsSrc.includes("showEraseConfirm") &&
        settingsSrc.includes("t.settings.eraseConfirmTitle") &&
        en.settings.eraseConfirmTitle.includes("Erase All App Data"),
      "SettingsView must render an in-app Erase All Data confirmation modal",
    );
    assert.ok(
      kitchenSectionSrc.includes("t.settings.allergyNoticeTitle") &&
        kitchenSectionSrc.includes("t.settings.allergyNoticeBody") &&
        kitchenSectionSrc.includes("t.settings.macroDisclaimerTitle") &&
        kitchenSectionSrc.includes("t.settings.macroDisclaimerBody"),
      "KitchenAndDietarySection must render both Recipe/Macro Estimates and Culinary/Allergy Safety notices",
    );
    assert.ok(
      settingsSrc.includes('setActiveLegalDoc("privacy")') &&
        settingsSrc.includes('setActiveLegalDoc("terms")') &&
        settingsSrc.includes("<LegalDocumentModal") &&
        privacySectionSrc.includes("onClick={onOpenPrivacy}") &&
        privacySectionSrc.includes("onClick={onOpenTerms}"),
      "SettingsView and PrivacyAndAboutSection must wire interactive Privacy Policy and Terms of Service modals",
    );

    const prevLang = getActiveLanguage();
    try {
      setActiveLanguage("en");
      const renderedSettings = renderToStaticMarkup(
        React.createElement(SettingsView, { onClose: () => {} }),
      );
      assert.ok(
        containsRenderedText(renderedSettings, en.settings.macroDisclaimerTitle) &&
          containsRenderedText(renderedSettings, en.settings.macroDisclaimerBody),
        "Rendered SettingsView must display macro disclaimer title and body",
      );
      assert.ok(
        containsRenderedText(renderedSettings, en.settings.allergyNoticeTitle) &&
          containsRenderedText(renderedSettings, en.settings.allergyNoticeBody),
        "Rendered SettingsView must display culinary/allergy safety notice",
      );
      assert.ok(
        containsRenderedText(renderedSettings, en.settings.themeSystemDesc),
        "Rendered SettingsView must display localized theme description",
      );
      assert.ok(
        containsRenderedText(renderedSettings, en.settings.exportData) &&
          containsRenderedText(renderedSettings, en.settings.eraseAllData) &&
          containsRenderedText(renderedSettings, en.settings.privacyPolicy) &&
          containsRenderedText(renderedSettings, en.settings.termsOfService),
        "Rendered SettingsView must display export, erase, Privacy Policy, and Terms of Service controls",
      );

      const renderedPrivacyModal = renderToStaticMarkup(
        React.createElement(LegalDocumentModal, { doc: "privacy", onClose: () => {} }),
      );
      assert.ok(
        containsRenderedText(renderedPrivacyModal, en.settings.privacyPolicy) &&
          renderedPrivacyModal.includes("Local-First Data Storage") &&
          renderedPrivacyModal.includes("Firebase Authentication") &&
          renderedPrivacyModal.includes("Cloud Firestore") &&
          !renderedPrivacyModal.includes("Groq") &&
          containsRenderedText(renderedPrivacyModal, en.settings.openStandalonePage) &&
          containsRenderedText(renderedPrivacyModal, en.common.done),
        "LegalDocumentModal('privacy') must render accurate Firebase/Firestore Privacy Policy disclosures and localized chrome",
      );

      const standalonePrivacyHtml = fs.readFileSync(
        path.resolve(process.cwd(), "public/privacy.html"),
        "utf-8",
      );
      assert.ok(
        standalonePrivacyHtml.includes("Firebase Authentication") &&
          standalonePrivacyHtml.includes("Cloud Firestore") &&
          !standalonePrivacyHtml.includes("Groq"),
        "public/privacy.html must disclose Firebase Anonymous Auth / Cloud Firestore and remove stale Groq reference",
      );
      const renderedTermsModal = renderToStaticMarkup(
        React.createElement(LegalDocumentModal, { doc: "terms", onClose: () => {} }),
      );
      assert.ok(
        containsRenderedText(renderedTermsModal, en.settings.termsOfService) &&
          containsRenderedText(renderedTermsModal, "Allergen & Dietary Disclaimer") &&
          containsRenderedText(renderedTermsModal, en.settings.openStandalonePage),
        "LegalDocumentModal('terms') must render Terms of Service and Allergen & Dietary Disclaimer",
      );

      for (const locale of ["de", "ru"] as const) {
        const dict = await ensureLocaleLoaded(locale);
        setActiveLanguage(locale);
        const localizedSettings = renderToStaticMarkup(
          React.createElement(SettingsView, { onClose: () => {} }),
        );
        assert.ok(
          containsRenderedText(localizedSettings, dict.settings.macroDisclaimerTitle) &&
            containsRenderedText(localizedSettings, dict.settings.macroDisclaimerBody),
          `Rendered SettingsView (${locale}) must display localized macro disclaimer`,
        );
        assert.ok(
          containsRenderedText(localizedSettings, dict.settings.allergyNoticeTitle) &&
            containsRenderedText(localizedSettings, dict.settings.themeSystemDesc),
          `Rendered SettingsView (${locale}) must display localized allergy notice and theme description`,
        );
        const localizedPrivacy = renderToStaticMarkup(
          React.createElement(LegalDocumentModal, { doc: "privacy", onClose: () => {} }),
        );
        assert.ok(
          containsRenderedText(localizedPrivacy, dict.settings.privacyPolicy) &&
            containsRenderedText(localizedPrivacy, dict.settings.openStandalonePage) &&
            containsRenderedText(localizedPrivacy, dict.common.done),
          `LegalDocumentModal (${locale}) must localize title, standalone link, and Done button`,
        );
      }
    } finally {
      setActiveLanguage(prevLang);
    }
    console.log(
      "  ✓ 3. SettingsView & decomposed section modules use in-app confirmation modals and render Privacy Policy, Terms of Service, and Allergy/AI notices",
    );
  }

  // 4. Verify index.tsx and useHouseholdSyncListener handle moodbite-data-erased without stale writebacks
  {
    const indexSrc = fs.readFileSync(path.resolve(process.cwd(), "src/routes/index.tsx"), "utf-8");
    assert.ok(
      indexSrc.includes('"moodbite-data-erased"') &&
        indexSrc.includes("setPantryItems([])") &&
        indexSrc.includes("setHistory([])") &&
        indexSrc.includes("setActiveFridgePlan(null)") &&
        indexSrc.includes('setScreen("input")') &&
        indexSrc.includes("setWizardStep(1)"),
      "index.tsx must listen to moodbite-data-erased and clear in-memory React state",
    );
    const householdListenerSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/hooks/useHouseholdSyncListener.ts"),
      "utf-8",
    );
    assert.ok(
      householdListenerSrc.includes('"moodbite-data-erased"') &&
        householdListenerSrc.includes("skipNextDataEraseWriteRef") &&
        householdListenerSrc.includes("if (pantryItems.length === 0) return;"),
      "useHouseholdSyncListener.ts must skip writing an empty pantry back to storage right after moodbite-data-erased",
    );
    console.log(
      "  ✓ 4. index.tsx and useHouseholdSyncListener reset state cleanly without post-erase empty pantry writebacks",
    );
  }

  console.log("=== All Phase 3 Store Compliance, Privacy & Data Deletion Tests Passed! ===");
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
