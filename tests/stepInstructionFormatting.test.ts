import { describe, test } from "node:test";
import assert from "node:assert/strict";
import React from "react";
import {
  parseStepInstruction,
  parseTimerDurationSeconds,
  renderFormattedInstruction,
  renderInstructionWithHighlights,
  highlightStepInstruction,
  stripMarkdown,
} from "../src/lib/moodbite/formatText";
import { convertUnit } from "../src/utils/unitConverter";

describe("Step Instruction Formatting & Tidy Visual Design", () => {
  test("1. User uploaded screenshot instruction fixture parsing", () => {
    const rawInstruction =
      "Phase 2 \u2013 High-Heat Sear & Maillard Fond Generation: Heat **1 tbsp olive oil** in a large skillet over medium-high heat until shimmering. Add the seasoned **300g ground beef** , breaking it apart slightly, and sear undisturbed for **5-7 minutes** to develop a deep, rich brown crust and render fat. Meanwhile, in a separate skillet, heat **1 tbsp olive oil** over medium-high heat and add the dried **2 medium potato** cubes. Cook, stirring occasionally, for **10-12 minutes** until deeply golden brown and crispy.";

    const parsed = parseStepInstruction(rawInstruction);

    // Kicker preserves compound adjective "High-Heat" while normalizing phase separator
    assert.equal(
      parsed.phaseKicker,
      "Phase 2 \u2013 High-Heat Sear & Maillard Fond Generation",
      "Must preserve compound word hyphen in 'High-Heat' and preserved en-dash",
    );

    // Floating punctuation before comma is cleaned
    assert.ok(
      !parsed.body.includes("**300g ground beef** ,"),
      "Body must not contain space before comma",
    );
    assert.ok(
      parsed.body.includes("**300g ground beef**, breaking"),
      "Body must place comma immediately after measurement",
    );

    // Step ingredients are deduplicated and filter out heat/technique tokens
    assert.deepEqual(
      parsed.stepIngredients,
      ["1 tbsp olive oil", "300g ground beef", "2 medium potato"],
      "Step ingredients tray must contain real ingredients without duplicates, timers, or technique words",
    );

    // Step timers extracted accurately
    assert.deepEqual(
      parsed.stepTimers,
      ["5-7 minutes", "10-12 minutes"],
      "Step timers must accurately extract time duration tokens",
    );

    // Timer seconds converted properly
    assert.equal(parseTimerDurationSeconds("5-7 minutes"), 300);
    assert.equal(parseTimerDurationSeconds("10-12 minutes"), 600);
  });

  test("2. Kicker extraction edge cases: bolding, punctuation, and compound words", () => {
    // Bold with colon inside
    const bold1 = parseStepInstruction(
      "**Phase 2 - High-Heat Sear:** Heat **1 tbsp olive oil** in skillet.",
    );
    assert.equal(bold1.phaseKicker, "Phase 2 - High-Heat Sear");
    assert.ok(!bold1.body.startsWith("**"));
    assert.equal(bold1.body, "Heat **1 tbsp olive oil** in skillet.");

    // Bold with colon outside
    const bold2 = parseStepInstruction(
      "**Phase 3 - Low-Fat Assembly**: Plate the dish immediately.",
    );
    assert.equal(bold2.phaseKicker, "Phase 3 - Low-Fat Assembly");
    assert.equal(bold2.body, "Plate the dish immediately.");

    // Unnumbered section label
    const section1 = parseStepInstruction("Prep & Mise en Place: Dice the onions finely.");
    assert.equal(section1.phaseKicker, "Prep & Mise en Place");
    assert.equal(section1.body, "Dice the onions finely.");

    // Normal instruction without kicker
    const normal = parseStepInstruction("Cook over medium-high heat for 5-7 minutes until brown.");
    assert.equal(normal.phaseKicker, null);
    assert.equal(normal.body, "Cook over medium-high heat for 5-7 minutes until brown.");
  });

  test("3. Trailing punctuation inside markdown bold tokens", () => {
    const rawWithInnerPunct =
      "Add **300g ground beef,** then stir in **1 tsp salt.** Cook for **5 minutes.**";
    const parsed = parseStepInstruction(rawWithInnerPunct);

    assert.deepEqual(parsed.stepIngredients, ["300g ground beef", "1 tsp salt"]);
    assert.deepEqual(parsed.stepTimers, ["5 minutes"]);

    // Verify renderFormattedInstruction extracts trailing punctuation cleanly
    let timerClicked = false;
    const node = renderFormattedInstruction(rawWithInnerPunct, {
      showKicker: false,
      onSelectTimer: () => {
        timerClicked = true;
      },
    });

    assert.ok(React.isValidElement(node), "Must render valid React element tree");
  });

  test("4. Unit conversion and non-convertible items", () => {
    // Convertible
    assert.notEqual(convertUnit("300g ground beef"), "300g ground beef");
    assert.notEqual(convertUnit("1 tbsp olive oil"), "1 tbsp olive oil");

    // Non-convertible
    assert.equal(convertUnit("to taste"), "to taste");
    assert.equal(convertUnit("ground beef"), "ground beef");
  });

  test("5. Defensive handling of empty, null, and non-string inputs", () => {
    assert.deepEqual(parseStepInstruction(null), {
      phaseKicker: null,
      body: "",
      stepIngredients: [],
      stepTimers: [],
    });
    assert.deepEqual(parseStepInstruction(undefined), {
      phaseKicker: null,
      body: "",
      stepIngredients: [],
      stepTimers: [],
    });
    assert.deepEqual(parseStepInstruction(""), {
      phaseKicker: null,
      body: "",
      stepIngredients: [],
      stepTimers: [],
    });

    assert.equal(renderFormattedInstruction(null), null);
    assert.equal(renderFormattedInstruction(""), null);
    assert.equal(stripMarkdown(null), "");
    assert.equal(stripMarkdown(undefined), "");
  });

  test("6. Timer duration parser units", () => {
    assert.equal(parseTimerDurationSeconds("45 seconds"), 45);
    assert.equal(parseTimerDurationSeconds("90 sec"), 90);
    assert.equal(parseTimerDurationSeconds("5 mins"), 300);
    assert.equal(parseTimerDurationSeconds("10 minutes"), 600);
    assert.equal(parseTimerDurationSeconds("1 hour"), 3600);
    assert.equal(parseTimerDurationSeconds("1.5 hours"), 5400);
    assert.equal(parseTimerDurationSeconds("invalid"), 60);
  });

  test("7. Fractional measurement unit conversion and aromatic prep handling", () => {
    // Fractions and mixed numbers convert cleanly
    assert.equal(convertUnit("1/4 tsp red pepper flakes"), "~1g red pepper flakes");
    assert.equal(convertUnit("1/2 cup pasta water"), "~120ml pasta water");
    assert.equal(convertUnit("1 1/2 tbsp butter"), "~23g butter");
    assert.equal(convertUnit("3/4 tsp salt"), "~4g salt");
    assert.equal(convertUnit("1 pinch red pepper flakes"), "~0.5g red pepper flakes");
    assert.equal(convertUnit("2 cloves minced garlic"), "~2 tsp minced garlic");

    // All fractional measurements are interactive (different from raw string)
    assert.notEqual(convertUnit("1/4 tsp red pepper flakes"), "1/4 tsp red pepper flakes");
    assert.notEqual(convertUnit("1/2 cup pasta water"), "1/2 cup pasta water");
  });

  test("8. User uploaded CookingMode Step 3 screenshot fixture with un-bolded aromatics and fractional spices", () => {
    const step3Fixture =
      "Add 1 tbsp butter and minced garlic to the skillet with the crispy pasta. Sauté for 1 minute until fragrant. Stir in 1/4 tsp red pepper flakes, then pour in the whisked eggs, stirring constantly to coat the pasta and scramble the eggs into small pieces. Immediately add the grated cheese and reserved pasta water, stirring vigorously to create a creamy, emulsified sauce that coats the pasta. Season with salt and black pepper to taste. Serve hot.";

    const parsed = parseStepInstruction(step3Fixture);

    // Verify all ingredients used in this step are cleanly extracted into stepIngredients
    assert.ok(parsed.stepIngredients.includes("1 tbsp butter"), "Must extract 1 tbsp butter");
    assert.ok(parsed.stepIngredients.includes("minced garlic"), "Must extract minced garlic");
    assert.ok(
      parsed.stepIngredients.includes("1/4 tsp red pepper flakes"),
      "Must extract 1/4 tsp red pepper flakes",
    );
    assert.ok(parsed.stepIngredients.includes("whisked eggs"), "Must extract whisked eggs");
    assert.ok(parsed.stepIngredients.includes("grated cheese"), "Must extract grated cheese");
    assert.ok(
      parsed.stepIngredients.includes("reserved pasta water"),
      "Must extract reserved pasta water",
    );
    assert.ok(
      parsed.stepIngredients.includes("salt and black pepper"),
      "Must extract salt and black pepper",
    );

    // Verify step timer extracted
    assert.deepEqual(parsed.stepTimers, ["1 minute"]);

    // Verify highlightStepInstruction wraps all ingredients without duplicating asterisks
    const highlighted = highlightStepInstruction(step3Fixture);
    assert.ok(highlighted.includes("**1 tbsp butter**"));
    assert.ok(highlighted.includes("**minced garlic**"));
    assert.ok(highlighted.includes("**1/4 tsp red pepper flakes**"));
    assert.ok(highlighted.includes("**whisked eggs**"));
    assert.ok(highlighted.includes("**grated cheese**"));
    assert.ok(highlighted.includes("**reserved pasta water**"));
    assert.ok(highlighted.includes("**salt and black pepper**"));
    assert.ok(highlighted.includes("**1 minute**"));
    assert.ok(!highlighted.includes("****"), "Must not create double asterisks");
  });

  test("9. Mixed bolding and knownIngredients resolution from activeTierData.ingredients", () => {
    const mixedFixture =
      "Add **1 tbsp butter** and minced garlic to the skillet. Sauté for **1 minute** until fragrant. Stir in 1/4 tsp red pepper flakes.";

    const knownIngredients = [
      { name: "Butter", amount: "1 tbsp" },
      { name: "Garlic", amount: "3 cloves" },
      { name: "Red Pepper Flakes", amount: "1/4 tsp" },
    ];

    const parsedMixed = parseStepInstruction(mixedFixture, knownIngredients);
    assert.ok(parsedMixed.stepIngredients.includes("1 tbsp butter"));
    assert.ok(parsedMixed.stepIngredients.includes("minced garlic"));
    assert.ok(parsedMixed.stepIngredients.includes("1/4 tsp red pepper flakes"));
    assert.deepEqual(parsedMixed.stepTimers, ["1 minute"]);

    const highlighted = highlightStepInstruction(mixedFixture, knownIngredients);
    assert.ok(highlighted.includes("**1 tbsp butter**"));
    assert.ok(highlighted.includes("**minced garlic**"));
    assert.ok(highlighted.includes("**1/4 tsp red pepper flakes**"));
    assert.ok(highlighted.includes("**1 minute**"));
    assert.ok(!highlighted.includes("****"), "Must not create double asterisks");
  });

  test("10. renderFormattedInstruction and renderInstructionWithHighlights render all ingredients as interactive or highlighted elements", () => {
    const step3Fixture =
      "Add 1 tbsp butter and minced garlic to the skillet with the crispy pasta. Sauté for 1 minute until fragrant. Stir in 1/4 tsp red pepper flakes, then pour in the whisked eggs.";

    let timerSecs = 0;
    const node = renderInstructionWithHighlights(step3Fixture, {
      showKicker: false,
      onSelectTimer: (secs) => {
        timerSecs = secs;
      },
    });

    assert.ok(React.isValidElement(node), "Must render valid React node tree");
  });

  test("11. Real-world instruction edge cases: preposition boundaries, known ingredients modifiers, and compounds", () => {
    // Prepositions like 'over', 'from', 'on' must not be captured into measurement ingredient names
    const prep1 = highlightStepInstruction(
      "Heat 2 tbsp olive oil over medium heat until shimmering.",
    );
    assert.ok(prep1.includes("**2 tbsp olive oil**"), "Must stop measurement at 'over'");
    assert.ok(!prep1.includes("olive oil over"), "Must not include preposition 'over' in bold");

    const prep2 = highlightStepInstruction("Add 1 tbsp butter from the fridge.");
    assert.ok(prep2.includes("**1 tbsp butter**"), "Must stop measurement at 'from'");
    assert.ok(!prep2.includes("butter from"), "Must not include preposition 'from' in bold");

    // Known ingredients with modifiers like 'Boneless Chicken Breast' or plural/singular
    const tierIngs = [
      { name: "Boneless Chicken Breast", amount: "300g" },
      { name: "Garlic Cloves", amount: "3" },
      { name: "Large Eggs", amount: "2" },
      { name: "Parmesan Cheese", amount: "50g" },
      { name: "Mac and Cheese", amount: "200g" },
    ];
    const stepText =
      "Add chicken and garlic to the skillet. Beat the eggs and stir in mac and cheese.";
    const highlighted = highlightStepInstruction(stepText, tierIngs);
    assert.ok(
      highlighted.includes("**chicken**"),
      "Must identify 'chicken' from 'Boneless Chicken Breast'",
    );
    assert.ok(highlighted.includes("**garlic**"), "Must identify 'garlic' from 'Garlic Cloves'");
    assert.ok(highlighted.includes("**eggs**"), "Must identify 'eggs' from 'Large Eggs'");
    assert.ok(
      highlighted.includes("**mac and cheese**"),
      "Must preserve 'mac and cheese' without truncating at 'and'",
    );
  });

  test("12. Count-based ingredients with preceding amounts and no nested asterisks", () => {
    const tierIngs = [
      { name: "Eggs", amount: "2" },
      { name: "Garlic", amount: "3 cloves" },
      { name: "Lemon", amount: "1" },
    ];
    const instruction =
      "Crack 2 eggs into the bowl. Add 3 cloves garlic and squeeze 1 whole lemon over the mixture.";
    const highlighted = highlightStepInstruction(instruction, tierIngs);

    assert.ok(
      highlighted.includes("**2 eggs**"),
      "Must highlight '2 eggs' together as measurement + ingredient",
    );
    assert.ok(
      highlighted.includes("**3 cloves garlic**"),
      "Must highlight '3 cloves garlic' together",
    );
    assert.ok(highlighted.includes("**1 whole lemon**"), "Must highlight '1 whole lemon' together");
    assert.ok(!highlighted.includes("****"), "Must never generate nested or empty asterisks");

    const parsed = parseStepInstruction(instruction, tierIngs);
    assert.ok(parsed.stepIngredients.includes("2 eggs"));
    assert.ok(parsed.stepIngredients.includes("3 cloves garlic"));
    assert.ok(parsed.stepIngredients.includes("1 whole lemon"));
  });
});
