import { describe, test } from "node:test";
import assert from "node:assert";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  DEFAULT_PREFERENCES,
  STORAGE_SCHEMA_VERSION,
  getPreferences,
  savePreferences,
} from "../src/services/storageService";
import { getResolvedTheme } from "../src/lib/theme";
import { SettingsView } from "../src/components/SettingsView";

describe("Dark Mode & Display Settings Tests", () => {
  test("DEFAULT_PREFERENCES includes themePreference 'system' and hapticsEnabled true", () => {
    assert.strictEqual(STORAGE_SCHEMA_VERSION, 5);
    assert.strictEqual(DEFAULT_PREFERENCES.themePreference, "system");
    assert.strictEqual(DEFAULT_PREFERENCES.hapticsEnabled, true);
  });

  test("getResolvedTheme correctly resolves explicit themes", () => {
    assert.strictEqual(getResolvedTheme("light"), "light");
    assert.strictEqual(getResolvedTheme("dark"), "dark");
    // In Node (non-browser), getResolvedTheme("system") should safely fall back without throwing
    const systemResolved = getResolvedTheme("system");
    assert.ok(systemResolved === "light" || systemResolved === "dark");
  });

  test("SettingsView renders Display & Sound section with theme segmented control and haptics", () => {
    const html = renderToStaticMarkup(
      React.createElement(SettingsView, {
        onClose: () => {},
      }),
    );

    // Verify Display & Sound section title
    assert.ok(
      html.includes("Display &amp; Sound") || html.includes("Display & Sound"),
      "Must include Display & Sound section",
    );

    // Verify Appearance subsection
    assert.ok(html.includes("Appearance"), "Must include Appearance subsection");

    // Verify 3 segmented control options (System, Light, Dark)
    assert.ok(html.includes("System"), "Must render System theme button");
    assert.ok(html.includes("Light"), "Must render Light theme button");
    assert.ok(html.includes("Dark"), "Must render Dark theme button");

    // Verify Tactile Haptics switch
    assert.ok(html.includes("Tactile Haptics"), "Must include Tactile Haptics setting");

    // Verify Measurement System is present
    assert.ok(html.includes("Measurement System"), "Must include Measurement System");
    assert.ok(html.includes("Smart Hybrid"), "Must include Smart Hybrid option");
  });
});
