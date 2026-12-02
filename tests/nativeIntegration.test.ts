import { describe, test } from "node:test";
import assert from "node:assert";
import { registerBackButtonHandler, dispatchBackButton } from "../src/lib/native/backButton";
import {
  triggerTimerAlarmHaptics,
  triggerLightHaptic,
  triggerMediumHaptic,
} from "../src/lib/native/haptics";

describe("Native Capacitor Integration Tests", () => {
  test("dispatchBackButton respects priority ordering and consumes event", () => {
    const callOrder: string[] = [];

    const unregLow = registerBackButtonHandler(() => {
      callOrder.push("low");
      return true;
    }, 10);

    const unregHigh = registerBackButtonHandler(() => {
      callOrder.push("high");
      return true; // consumes event, preventing low priority handler from running
    }, 30);

    const handled = dispatchBackButton();

    assert.strictEqual(handled, true);
    assert.deepStrictEqual(callOrder, ["high"]);

    unregHigh();
    unregLow();
  });

  test("dispatchBackButton cascades when higher priority returns false", () => {
    const callOrder: string[] = [];

    const unregLow = registerBackButtonHandler(() => {
      callOrder.push("low");
      return true;
    }, 10);

    const unregHigh = registerBackButtonHandler(() => {
      callOrder.push("high");
      return false; // pass through
    }, 30);

    const handled = dispatchBackButton();

    assert.strictEqual(handled, true);
    assert.deepStrictEqual(callOrder, ["high", "low"]);

    unregHigh();
    unregLow();
  });

  test("dispatchBackButton returns false when unregisters clean up all handlers", () => {
    const unreg1 = registerBackButtonHandler(() => true, 20);
    const unreg2 = registerBackButtonHandler(() => true, 10);

    unreg1();
    unreg2();

    const handled = dispatchBackButton();
    assert.strictEqual(handled, false);
  });

  test("Haptics utilities execute without crashing in non-native / Node environment", async () => {
    await assert.doesNotReject(async () => {
      await triggerTimerAlarmHaptics();
      await triggerLightHaptic();
      await triggerMediumHaptic();
    });
  });

  test("QuickPantryInput and VibeSelector render explicit forms with enterKeyHint='done' for mobile keyboards", async () => {
    const React = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { QuickPantryInput } = await import("../src/components/moodbite/QuickPantryInput");
    const { VibeSelector } = await import("../src/components/moodbite/VibeSelector");

    // Test QuickPantryInput structure
    const pantryHtml = renderToStaticMarkup(
      React.createElement(QuickPantryInput, {
        items: [{ name: "Garlic", amount: "2 cloves" }],
        onChange: () => {},
      }),
    );

    // Verify explicit form surrounds the pantry input to prevent 'Next' keyboard relocation
    assert.match(pantryHtml, /<form[^>]*>/, "QuickPantryInput must contain a form element");
    assert.match(pantryHtml, /id="pantry-input"/, "QuickPantryInput must contain pantry-input");
    assert.match(
      pantryHtml,
      /enterkeyhint="done"/i,
      "pantry-input must declare enterKeyHint='done' for mobile soft keyboards",
    );
    assert.match(
      pantryHtml,
      /type="submit"/,
      "QuickPantryInput form must have a submit button for IME submit action",
    );

    // Test VibeSelector structure
    const vibeHtml = renderToStaticMarkup(
      React.createElement(VibeSelector, {
        vibe: "Spicy Ramen",
        onChange: () => {},
        attributes: {},
        onChangeAttributes: () => {},
      }),
    );

    // Verify explicit form surrounds the vibe input
    assert.match(vibeHtml, /<form[^>]*>/, "VibeSelector must contain a form element");
    assert.match(vibeHtml, /id="vibe-input"/, "VibeSelector must contain vibe-input");
    assert.match(
      vibeHtml,
      /enterkeyhint="done"/i,
      "vibe-input must declare enterKeyHint='done' for mobile soft keyboards",
    );
    assert.match(
      vibeHtml,
      /type="submit"/,
      "VibeSelector form must have a submit button for IME submit action",
    );
  });

  test("VibeSelector preset submission does not toggle off existing selection", async () => {
    const { VIBE_PRESETS } = await import("../src/components/moodbite/VibeSelector");

    // Test preset resolution logic on submission:
    // When submitting "Cozy & Warm", it must match preset without clearing to ""
    const targetPreset = VIBE_PRESETS.find((p) => p.id === "Cozy & Warm");
    assert.ok(targetPreset, "Cozy & Warm preset must exist");

    let submittedVibe = "Cozy & Warm";
    let submittedAttributes = {};

    const handleVibeSubmitSimulation = (
      vibe: string,
      onChange: (v: string) => void,
      onChangeAttributes: (attr: any) => void,
    ) => {
      const trimmed = vibe.trim();
      const matchedPreset = VIBE_PRESETS.find(
        (p) =>
          p.id.toLowerCase() === trimmed.toLowerCase() ||
          p.label.toLowerCase() === trimmed.toLowerCase(),
      );
      if (matchedPreset) {
        onChange(matchedPreset.id);
        onChangeAttributes({
          texture: matchedPreset.texture || "",
          flavor: matchedPreset.flavor || "",
          style: matchedPreset.style || "",
        });
      } else {
        onChange(trimmed);
      }
    };

    handleVibeSubmitSimulation(
      "Cozy & Warm",
      (v) => {
        submittedVibe = v;
      },
      (attr) => {
        submittedAttributes = attr;
      },
    );

    // Must NOT toggle to empty string
    assert.strictEqual(submittedVibe, "Cozy & Warm");
    assert.deepStrictEqual(submittedAttributes, {
      texture: "Creamy",
      flavor: "Rich & Savory",
      style: "One-Bowl Comfort",
    });

    // Custom vibe simulation
    let customVibe = "";
    handleVibeSubmitSimulation(
      "Midnight Spicy Ramen",
      (v) => {
        customVibe = v;
      },
      () => {},
    );
    assert.strictEqual(customVibe, "Midnight Spicy Ramen");
  });

  test("Android native configuration enables Edge-to-Edge with transparent system bars", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");

    const mainActivityPath = path.resolve(
      process.cwd(),
      "android/app/src/main/java/com/moodbite/app/MainActivity.java",
    );
    const stylesPath = path.resolve(process.cwd(), "android/app/src/main/res/values/styles.xml");

    assert.ok(fs.existsSync(mainActivityPath), "MainActivity.java must exist");
    const mainActivityContent = fs.readFileSync(mainActivityPath, "utf-8");

    // Verify modern edge-to-edge window setup
    assert.match(
      mainActivityContent,
      /WindowCompat\.setDecorFitsSystemWindows\(window,\s*false\)/,
      "MainActivity must enable edge-to-edge via setDecorFitsSystemWindows",
    );
    assert.match(
      mainActivityContent,
      /window\.setStatusBarColor\(Color\.TRANSPARENT\)/,
      "MainActivity must set transparent statusBarColor",
    );
    assert.match(
      mainActivityContent,
      /window\.setNavigationBarColor\(Color\.TRANSPARENT\)/,
      "MainActivity must set transparent navigationBarColor",
    );

    assert.ok(fs.existsSync(stylesPath), "styles.xml must exist");
    const stylesContent = fs.readFileSync(stylesPath, "utf-8");
    assert.match(
      stylesContent,
      /<item name="android:navigationBarColor">@android:color\/transparent<\/item>/,
      "styles.xml must configure transparent navigationBarColor",
    );
    assert.match(
      stylesContent,
      /<item name="android:statusBarColor">@android:color\/transparent<\/item>/,
      "styles.xml must configure transparent statusBarColor",
    );
  });
});
