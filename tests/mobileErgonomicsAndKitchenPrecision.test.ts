import { describe, test, beforeEach } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SettingsView } from "../src/components/SettingsView";
import {
  calculateWallClockRemaining,
  getProbeGuidanceText,
} from "../src/components/moodbite/cookingModeHelpers";
import { LocalRepository } from "../src/services/localRepository";
import { createInitialCookSession } from "../src/lib/moodbite/cookSessionEngine";
import type { PantryItem, DishConcept } from "../src/lib/moodbite/types";

describe("Mobile Ergonomics & Kitchen Precision Verification", () => {
  const rootDir = process.cwd();
  const cookingModePath = path.resolve(rootDir, "src/components/moodbite/CookingMode.tsx");
  const settingsViewPath = path.resolve(rootDir, "src/components/SettingsView.tsx");
  const routesIndexPath = path.resolve(rootDir, "src/routes/index.tsx");
  const localRepoPath = path.resolve(rootDir, "src/services/localRepository.ts");

  const readCookingBundle = () => {
    const parts = [
      fs.readFileSync(cookingModePath, "utf-8"),
      fs.readFileSync(
        path.resolve(rootDir, "src/components/moodbite/cookingModeHelpers.tsx"),
        "utf-8",
      ),
    ];
    for (const dir of ["src/components/moodbite/cooking", "src/hooks/cooking"]) {
      const full = path.resolve(rootDir, dir);
      for (const file of fs.readdirSync(full).sort()) {
        if (file.endsWith(".ts") || file.endsWith(".tsx")) {
          parts.push(fs.readFileSync(path.join(full, file), "utf-8"));
        }
      }
    }
    return parts.join("\n");
  };

  const readRoutesBundle = () => {
    const parts = [fs.readFileSync(routesIndexPath, "utf-8")];
    for (const dir of ["src/components/moodbite/screens", "src/hooks/route"]) {
      const full = path.resolve(rootDir, dir);
      for (const file of fs.readdirSync(full).sort()) {
        if (file.endsWith(".ts") || file.endsWith(".tsx")) {
          parts.push(fs.readFileSync(path.join(full, file), "utf-8"));
        }
      }
    }
    return parts.join("\n");
  };

  const readSettingsBundle = () => {
    const parts = [fs.readFileSync(settingsViewPath, "utf-8")];
    const settingsDir = path.resolve(rootDir, "src/components/settings");
    for (const file of fs.readdirSync(settingsDir).sort()) {
      if (file.endsWith(".ts") || file.endsWith(".tsx")) {
        parts.push(fs.readFileSync(path.join(settingsDir, file), "utf-8"));
      }
    }
    return parts.join("\n");
  };

  beforeEach(async () => {
    // Isolate pantry snapshots and cook session state across tests
    await LocalRepository.prunePantrySnapshots(0);
    await LocalRepository.clearActiveCookSession();
  });

  test("1. Wall-Clock Timer Drift & App State Reconciliation Logic", () => {
    assert.ok(fs.existsSync(cookingModePath), "CookingMode.tsx must exist");
    const cookingModeCode = readCookingBundle();

    // Static code verification for wall-clock tracking refs and listeners
    assert.match(
      cookingModeCode,
      /const\s+targetEndTimeRef\s*=\s*useRef<number\s*\|\s*null>\(null\);/,
      "CookingMode must declare targetEndTimeRef for wall-clock timestamp tracking",
    );

    assert.match(
      cookingModeCode,
      /document\.addEventListener\("visibilitychange",\s*onVisibilityChange\);/,
      "CookingMode must add visibilitychange event listener to reconcile on screen wake",
    );

    assert.match(
      cookingModeCode,
      /window\.addEventListener\("focus",\s*onFocus\);/,
      "CookingMode must add focus event listener to reconcile on app foreground",
    );

    assert.match(
      cookingModeCode,
      /Math\.max\(0,\s*Math\.ceil\(\(targetEndTimeRef\.current\s*-\s*now\)\s*\/\s*1000\)\)/,
      "CookingMode must calculate remaining seconds using wall-clock targetEndTimeRef difference",
    );

    // Functional unit testing of calculateWallClockRemaining
    const now = 1700000000000;
    const targetIn60s = now + 60000;

    assert.strictEqual(
      calculateWallClockRemaining(targetIn60s, now),
      60,
      "At start, exactly 60 seconds should remain",
    );

    assert.strictEqual(
      calculateWallClockRemaining(targetIn60s, now + 15200),
      45,
      "After 14.8 seconds elapsed, Math.ceil should yield 45 seconds remaining",
    );

    assert.strictEqual(
      calculateWallClockRemaining(targetIn60s, now + 59100),
      1,
      "With 900ms remaining, Math.ceil should yield 1 second remaining",
    );

    assert.strictEqual(
      calculateWallClockRemaining(targetIn60s, targetIn60s),
      0,
      "When now equals targetEndTime, remaining should be 0",
    );

    assert.strictEqual(
      calculateWallClockRemaining(targetIn60s, targetIn60s + 5000),
      0,
      "When now is past targetEndTime (overrun), remaining should be 0",
    );

    // Boundary edge cases: NaN, 0, or non-finite inputs must safely return 0
    assert.strictEqual(
      calculateWallClockRemaining(NaN, now),
      0,
      "NaN targetEndTime must safely return 0",
    );
    assert.strictEqual(
      calculateWallClockRemaining(0, now),
      0,
      "0 targetEndTime must safely return 0",
    );
    assert.strictEqual(
      calculateWallClockRemaining(targetIn60s, NaN),
      0,
      "NaN nowMs must safely return 0",
    );

    // Simulating background sleep: timer was running with 120s, phone slept for 110s
    const targetIn120s = now + 120000;
    const wakeTime = now + 110000; // 110 seconds slept
    const reconciledRemaining = calculateWallClockRemaining(targetIn120s, wakeTime);
    assert.strictEqual(
      reconciledRemaining,
      10,
      "Background sleep reconciliation must correctly advance to 10s remaining",
    );

    // Simulating background sleep past completion
    const wakeTimePast = now + 135000; // 135 seconds slept
    assert.strictEqual(
      calculateWallClockRemaining(targetIn120s, wakeTimePast),
      0,
      "Background sleep past completion must reconcile to 0 and halt",
    );
  });

  test("2. Biological Safety Gate Copy Precision (Egg, Seafood, Meat)", () => {
    assert.ok(fs.existsSync(cookingModePath), "CookingMode.tsx must exist");
    const cookingModeCode = readCookingBundle();

    // Static check for getProbeGuidanceText usage
    assert.match(
      cookingModeCode,
      /getProbeGuidanceText\(step\.safetyGate\.ruleTitle/,
      "CookingMode must call dynamic getProbeGuidanceText helper with ruleTitle",
    );

    // Egg dishes
    assert.strictEqual(
      getProbeGuidanceText("USDA BIOLOGICAL MINIMUM: EGG DISHES"),
      "Tested with digital probe at center of dish.",
      "Egg rules must guide probing at center of dish",
    );
    assert.strictEqual(
      getProbeGuidanceText("Whole Egg Frittata Safety Minimum"),
      "Tested with digital probe at center of dish.",
      "Egg frittata must guide probing at center of dish",
    );

    // Fish and seafood
    assert.strictEqual(
      getProbeGuidanceText("Pan-seared Salmon Fillet - Fish Safety Minimum"),
      "Tested with digital probe at thickest part of fillet.",
      "Fish fillet must guide probing at thickest part of fillet",
    );
    assert.strictEqual(
      getProbeGuidanceText("Seafood Biological Minimum: Halibut"),
      "Tested with digital probe at thickest part of fillet.",
      "Seafood must guide probing at thickest part of fillet",
    );

    // Poultry and other meats / fallback
    assert.strictEqual(
      getProbeGuidanceText("USDA POULTRY MINIMUM: CHICKEN BREAST"),
      "Tested with digital probe at thickest part of meat/protein.",
      "Poultry must guide probing at thickest part of meat/protein",
    );
    assert.strictEqual(
      getProbeGuidanceText("Ground Beef Pasteurization Minimum"),
      "Tested with digital probe at thickest part of meat/protein.",
      "Ground beef must guide probing at thickest part of meat/protein",
    );
    assert.strictEqual(
      getProbeGuidanceText(undefined),
      "Tested with digital probe at thickest part of meat/protein.",
      "Undefined ruleTitle must safely fallback to meat/protein",
    );
    assert.strictEqual(
      getProbeGuidanceText(""),
      "Tested with digital probe at thickest part of meat/protein.",
      "Empty ruleTitle must safely fallback to meat/protein",
    );
  });

  test("3. Sensory Cue Dismissal Ergonomics & Discoverability", () => {
    assert.ok(fs.existsSync(cookingModePath), "CookingMode.tsx must exist");
    const cookingModeCode = readCookingBundle();

    // Touch target must be >= 44px
    assert.match(
      cookingModeCode,
      /min-w-\[44px\]\s+min-h-\[44px\]/,
      "Sensory cue dismiss button must have at least 44px minimum touch target",
    );

    // Toast copy updated
    assert.match(
      cookingModeCode,
      /You can turn them back on anytime in App Settings or Kitchen Voice Settings\./,
      "Sensory dismissal toast must mention App Settings or Kitchen Voice Settings",
    );

    // Custom event dispatched for immediate cross-component update
    assert.match(
      cookingModeCode,
      /window\.dispatchEvent\(new CustomEvent\("moodbite_sensory_change"\)\)/,
      "CookingMode must dispatch moodbite_sensory_change custom event on dismiss",
    );

    // SettingsView + VoiceAndAudioSection verification
    assert.ok(fs.existsSync(settingsViewPath), "SettingsView.tsx must exist");
    const voiceSectionPath = path.resolve(
      rootDir,
      "src/components/settings/VoiceAndAudioSection.tsx",
    );
    assert.ok(fs.existsSync(voiceSectionPath), "VoiceAndAudioSection.tsx must exist");
    const settingsCode = fs.readFileSync(settingsViewPath, "utf-8");
    const voiceSectionCode = fs.readFileSync(voiceSectionPath, "utf-8");
    const settingsBundleCode = readSettingsBundle();

    // Switch title, description, and accessibility role in decomposed VoiceAndAudioSection
    assert.match(
      voiceSectionCode,
      /\{t\.settings\.sensoryCues\}/,
      "VoiceAndAudioSection must render t.settings.sensoryCues switch title",
    );
    assert.match(
      voiceSectionCode,
      /\{t\.settings\.sensoryCuesDesc\}/,
      "VoiceAndAudioSection must render t.settings.sensoryCuesDesc description",
    );
    assert.match(
      voiceSectionCode,
      /role="switch"[\s\S]*aria-checked=\{sensoryCuesEnabled\}[\s\S]*onClick=\{onToggleSensoryCues\}/,
      "VoiceAndAudioSection must wire sensoryCuesEnabled & onToggleSensoryCues to an accessible switch",
    );

    // LocalStorage sync & cross-component event wiring in SettingsView
    assert.match(
      settingsCode,
      /moodbite_sensory_hidden/,
      "SettingsView must sync with moodbite_sensory_hidden localStorage key",
    );
    assert.match(
      settingsBundleCode,
      /moodbite_sensory_change/,
      "Settings bundle must listen/dispatch moodbite_sensory_change event",
    );

    // Rendered DOM verification via SettingsView with real window.localStorage state
    const g = globalThis as Record<string, unknown>;
    const prevWindow = g["window"];
    const prevLocalStorage = g["localStorage"];
    const storageMap = new Map<string, string>();
    const mockStorage = {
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
    g["window"] = {
      localStorage: mockStorage,
      addEventListener() {},
      removeEventListener() {},
      dispatchEvent() {
        return true;
      },
    };
    g["localStorage"] = mockStorage;

    try {
      // Default state: moodbite_sensory_hidden unset -> switch aria-checked="true"
      const renderedDefaultHtml = renderToStaticMarkup(
        React.createElement(SettingsView, { onClose: () => {} }),
      );
      assert.ok(
        renderedDefaultHtml.includes("Sensory Doneness Cues"),
        "Rendered SettingsView must display 'Sensory Doneness Cues' switch title",
      );
      assert.ok(
        renderedDefaultHtml.includes("Show sight, sound, aroma, and touch benchmarks in steps"),
        "Rendered SettingsView must display sensory cue description",
      );
      assert.match(
        renderedDefaultHtml,
        /Sensory Doneness Cues[\s\S]{0,400}role="switch"[^>]*aria-checked="true"/,
        "Sensory cues switch must render aria-checked='true' when moodbite_sensory_hidden is unset",
      );

      // Hidden state: moodbite_sensory_hidden === "true" -> switch aria-checked="false"
      mockStorage.setItem("moodbite_sensory_hidden", "true");
      const renderedHiddenHtml = renderToStaticMarkup(
        React.createElement(SettingsView, { onClose: () => {} }),
      );
      assert.match(
        renderedHiddenHtml,
        /Sensory Doneness Cues[\s\S]{0,400}role="switch"[^>]*aria-checked="false"/,
        "Sensory cues switch must render aria-checked='false' when moodbite_sensory_hidden is 'true'",
      );
    } finally {
      if (prevWindow === undefined) delete g["window"];
      else g["window"] = prevWindow;
      if (prevLocalStorage === undefined) delete g["localStorage"];
      else g["localStorage"] = prevLocalStorage;
    }
  });

  test("4. Persistent Active Cook Banner in Pantry Screen", async () => {
    assert.ok(fs.existsSync(routesIndexPath), "routes/index.tsx must exist");
    const routesCode = readRoutesBundle();

    // Active cook banner test ID
    assert.match(
      routesCode,
      /data-testid="active-cook-banner"/,
      "routes/index.tsx must render active-cook-banner in pantry screen",
    );

    // Resume Cooking button
    assert.match(
      routesCode,
      /Resume Cooking|\{t\.header\.resumeCooking\}/,
      "Active cook banner must feature 'Resume Cooking' action",
    );

    // Cooking In Progress badge and step tracking
    assert.match(
      routesCode,
      /Cooking In Progress|\{t\.header\.cookingInProgress\}/,
      "Active cook banner must display 'Cooking In Progress' badge",
    );

    assert.match(
      routesCode,
      /(?:Step|\{t\.common\.step\})\s*\{activeCookData\.stepNumber\}/,
      "Active cook banner must display the current step index",
    );

    // Dismiss button on banner
    assert.match(
      routesCode,
      /setActiveCookBannerDismissed\(true\)/,
      "Active cook banner must support user dismissal",
    );

    // Seamless transition to cooking screen
    assert.match(
      routesCode,
      /setScreen\("cooking"\)/,
      "Resuming active cook must transition screen to cooking",
    );

    // Functional verification of LocalRepository CookSession synchronization contract
    const dummyDish: DishConcept = {
      title: "Pan-Seared Salmon with Herb Butter",
      archetype: "pan-sear",
      servings: 2,
      vibeTags: ["Quick"],
      tiers: {
        lazy: {
          id: "lazy",
          title: "Pan-Seared Salmon (Lazy)",
          badge: "Lazy",
          description: "1-pan quick sear",
          timeMinutes: 12,
          timeEstimate: "12 min",
          equipment: ["Skillet"],
          keyTechnique: "Pan-searing",
          ingredients: [],
          steps: [],
        },
        basic: {
          id: "basic",
          title: "Pan-Seared Salmon",
          badge: "Basic",
          description: "Simple pan sear",
          timeMinutes: 15,
          timeEstimate: "15 min",
          equipment: ["Skillet"],
          keyTechnique: "Pan-searing",
          ingredients: [],
          steps: [],
        },
        chef: {
          id: "chef",
          title: "Pan-Seared Salmon with Herb Emulsion",
          badge: "Chef",
          description: "Pan-seared salmon with infused butter basting",
          timeMinutes: 20,
          timeEstimate: "20 min",
          equipment: ["Cast Iron Skillet", "Saucepan"],
          keyTechnique: "Arrosé",
          ingredients: [],
          steps: [],
        },
      },
    };

    const session = createInitialCookSession({
      recipeVersion: "v0.8",
      currentState: "COOKING",
      currentStepId: "step_2",
      completedStepIds: ["step_1"],
      activeTier: "basic",
      dishSnapshot: dummyDish,
    });

    await LocalRepository.saveCookSession(session);

    // Synchronous retrieval must return the active session
    const syncRetrieved = LocalRepository.getActiveCookSessionSync();
    assert.ok(syncRetrieved !== null, "Active session must be synchronously retrievable");
    assert.strictEqual(syncRetrieved.currentState, "COOKING");
    assert.strictEqual(syncRetrieved.dishSnapshot?.title, "Pan-Seared Salmon with Herb Butter");

    const derivedStepNumber =
      parseInt(syncRetrieved.currentStepId?.replace(/\D/g, "") || "", 10) ||
      syncRetrieved.completedStepIds.length + 1;
    assert.strictEqual(derivedStepNumber, 2, "Current step number must resolve to 2");

    // Clearing the session resets active cook state
    await LocalRepository.clearActiveCookSession();
    assert.strictEqual(
      LocalRepository.getActiveCookSessionSync(),
      null,
      "After clear, active session must be null",
    );
  });

  test("5. Storage Optimization: Pantry Snapshot LRU Eviction (<= 10 snapshots)", async () => {
    assert.ok(fs.existsSync(localRepoPath), "localRepository.ts must exist");
    const repoCode = fs.readFileSync(localRepoPath, "utf-8");

    // Static code assertions
    assert.match(
      repoCode,
      /public\s+static\s+async\s+prunePantrySnapshots\s*\(/,
      "LocalRepository must implement prunePantrySnapshots method",
    );

    assert.match(
      repoCode,
      /const\s+evictedIds\s*=\s*await\s+this\.prunePantrySnapshots\(10\);/,
      "savePantrySnapshot must automatically prune pantry snapshots to at most 10",
    );

    // Functional LRU eviction test
    const dummyItems: PantryItem[] = [
      { name: "Olive Oil", amount: "2 tbsp" },
      { name: "Garlic", amount: "3 cloves" },
    ];

    // Save 14 sequential snapshots with small distinct timestamps
    const savedIds: string[] = [];
    for (let i = 0; i < 14; i++) {
      const snapId = await LocalRepository.savePantrySnapshot(dummyItems);
      savedIds.push(snapId);
      // Wait at least 5ms to ensure distinct timestamps
      await new Promise((r) => setTimeout(r, 5));
    }

    // Since savePantrySnapshot prunes on every write, the oldest snapshots (index 0, 1, 2, 3)
    // should have been automatically evicted, keeping only the 10 newest.
    const oldestId = savedIds[0]!;
    const retrievedOldest = await LocalRepository.getPantrySnapshot(oldestId);
    assert.strictEqual(
      retrievedOldest,
      null,
      `Oldest snapshot ${oldestId} should have been pruned during savePantrySnapshot and return null`,
    );

    // Verify newest snapshot is still retrievable
    const newestId = savedIds[savedIds.length - 1]!;
    const retrievedNewest = await LocalRepository.getPantrySnapshot(newestId);
    assert.ok(
      retrievedNewest !== null && retrievedNewest.length > 0,
      `Newest snapshot ${newestId} should remain intact`,
    );

    // Explicitly pruning to maxRetained = 5 should evict exactly 5 more
    const furtherEvicted = await LocalRepository.prunePantrySnapshots(5);
    assert.strictEqual(
      furtherEvicted.length,
      5,
      `Explicitly pruning from 10 to 5 retained snapshots must evict exactly 5, got ${furtherEvicted.length}`,
    );
  });
});
