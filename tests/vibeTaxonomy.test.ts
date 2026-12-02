import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  SENSORY_AXES,
  ENHANCED_VIBE_PRESETS,
  parseCravingToSensoryAxes,
  getAxisDisplay,
} from "../src/lib/moodbite/vibeTaxonomy";

describe("5-Axis Vibe & Sensory Taxonomy", () => {
  it("defines all 5 sensory dimensions with non-empty options and color classes", () => {
    assert.equal(SENSORY_AXES.length, 5);
    const ids = SENSORY_AXES.map((a) => a.id);
    assert.deepEqual(ids, ["texture", "flavor", "heatLevel", "heaviness", "dishFormat"]);

    for (const axis of SENSORY_AXES) {
      assert.ok(axis.options.length >= 3, `Axis ${axis.id} should have multiple options`);
      assert.ok(axis.colorClass.badge, `Axis ${axis.id} should have badge class`);
      assert.ok(
        axis.options.some((o) => o.value === ""),
        `Axis ${axis.id} should have an auto/empty option`,
      );
    }
  });

  it("provides 5-axis attributes for all enhanced presets", () => {
    assert.ok(ENHANCED_VIBE_PRESETS.length >= 6);
    for (const preset of ENHANCED_VIBE_PRESETS) {
      assert.ok(preset.id, "Preset must have id");
      assert.ok(preset.label, "Preset must have label");
      assert.ok(preset.emoji, "Preset must have emoji");
      assert.ok(preset.attributes.texture, `Preset ${preset.id} must define texture`);
      assert.ok(preset.attributes.flavor, `Preset ${preset.id} must define flavor`);
      assert.ok(preset.attributes.heatLevel, `Preset ${preset.id} must define heatLevel`);
      assert.ok(preset.attributes.heaviness, `Preset ${preset.id} must define heaviness`);
      assert.ok(preset.attributes.dishFormat, `Preset ${preset.id} must define dishFormat`);
    }
  });

  it("parses natural language craving for texture", () => {
    const res1 = parseCravingToSensoryAxes("super crispy chicken wings");
    assert.equal(res1.texture, "Crispy");

    const res2 = parseCravingToSensoryAxes("velvety creamy mac and cheese");
    assert.equal(res2.texture, "Creamy");

    const res3 = parseCravingToSensoryAxes("tender braised beef pot");
    assert.equal(res3.texture, "Tender");
  });

  it("parses natural language craving for heat, heaviness, and plural formats", () => {
    const res1 = parseCravingToSensoryAxes("spicy habanero fiery tacos");
    assert.equal(res1.heatLevel, "Fiery");
    assert.equal(res1.dishFormat, "Casual Bites");

    const res2 = parseCravingToSensoryAxes("light clean detox salad");
    assert.equal(res2.heaviness, "Light & Fresh");

    const res3 = parseCravingToSensoryAxes("rich decadent cheat meal burger");
    assert.equal(res3.heaviness, "Rich & Decadent");
    assert.equal(res3.dishFormat, "Casual Bites");
  });

  it("parses natural language craving for flavor and format", () => {
    const res1 = parseCravingToSensoryAxes("umami garlic mushroom rice bowl");
    assert.equal(res1.flavor, "Deep Umami");
    assert.equal(res1.dishFormat, "One-Bowl Comfort");

    const res2 = parseCravingToSensoryAxes("bright acidic lemon herb salmon");
    assert.equal(res2.flavor, "Bright & Acidic");
  });

  it("formats display labels and emojis correctly", () => {
    const disp1 = getAxisDisplay("texture", "Crispy");
    assert.ok(disp1);
    assert.equal(disp1?.emoji, "🥓");
    assert.equal(disp1?.label, "Crispy / Crunchy");

    const disp2 = getAxisDisplay("heatLevel", "Fiery");
    assert.ok(disp2);
    assert.equal(disp2?.emoji, "🔥");

    const dispEmpty = getAxisDisplay("texture", "");
    assert.equal(dispEmpty, null);
  });
});
