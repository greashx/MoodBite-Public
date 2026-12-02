import test from "node:test";
import assert from "node:assert/strict";
import {
  COMMON_STAPLES,
  STAPLE_CATEGORIES,
  matchesStaple,
  isDistinctProduceCollision,
  type StapleCategoryType,
} from "../src/components/moodbite/quickPantryStaples";

test("QuickPantryInput staple catalog verification", async (t) => {
  await t.test("contains 44 curated common kitchen staples", () => {
    assert.equal(COMMON_STAPLES.length, 44);
  });

  await t.test("verifies all 4 staple categories exist and are non-empty", () => {
    assert.equal(STAPLE_CATEGORIES.length, 4);
    const categoryIds = STAPLE_CATEGORIES.map((c) => c.id);
    assert.deepEqual(categoryIds, ["protein", "veggies", "carbs", "staples"]);

    for (const catId of categoryIds) {
      const itemsInCat = COMMON_STAPLES.filter((s) => s.category === catId);
      assert.ok(itemsInCat.length >= 10, `Category ${catId} has at least 10 items`);
    }
  });

  await t.test("verifies exact category item counts match specification", () => {
    const proteins = COMMON_STAPLES.filter((s) => s.category === "protein");
    const veggies = COMMON_STAPLES.filter((s) => s.category === "veggies");
    const carbs = COMMON_STAPLES.filter((s) => s.category === "carbs");
    const staples = COMMON_STAPLES.filter((s) => s.category === "staples");

    assert.equal(proteins.length, 12, "12 popular protein staples");
    assert.equal(veggies.length, 12, "12 fresh veggies & greens");
    assert.equal(carbs.length, 10, "10 carbs and grains");
    assert.equal(staples.length, 10, "10 dairy and pantry staples");
  });

  await t.test("verifies all items have emojis and non-empty names", () => {
    for (const staple of COMMON_STAPLES) {
      assert.ok(staple.name.trim().length > 0);
      assert.ok(staple.emoji.trim().length > 0);
      assert.ok(["protein", "veggies", "carbs", "staples"].includes(staple.category));
    }
  });
});

test("matchesStaple semantic matching & synonym recognition", async (t) => {
  await t.test("matches identical names case-insensitively", () => {
    assert.equal(matchesStaple("chicken breast", "Chicken Breast"), true);
    assert.equal(matchesStaple("EGGS", "eggs"), true);
    assert.equal(matchesStaple("garlic", "Garlic"), true);
  });

  await t.test("handles singular / plural forms correctly", () => {
    assert.equal(matchesStaple("egg", "Eggs"), true);
    assert.equal(matchesStaple("onion", "Onion"), true);
    assert.equal(matchesStaple("onions", "Onion"), true);
    assert.equal(matchesStaple("carrot", "Carrots"), true);
    assert.equal(matchesStaple("carrots", "Carrots"), true);
  });

  await t.test("recognizes common kitchen synonyms", () => {
    // Chicken synonyms
    assert.equal(matchesStaple("chicken", "Chicken Breast"), true);
    assert.equal(matchesStaple("chicken breast", "Chicken Breast"), true);

    // Beef synonyms
    assert.equal(matchesStaple("mince", "Ground Beef"), true);
    assert.equal(matchesStaple("beef", "Ground Beef"), true);
    assert.equal(matchesStaple("ground beef", "Ground Beef"), true);

    // Green onions / scallions / spring onions
    assert.equal(matchesStaple("scallion", "Green Onions"), true);
    assert.equal(matchesStaple("scallions", "Green Onions"), true);
    assert.equal(matchesStaple("spring onion", "Green Onions"), true);
    assert.equal(matchesStaple("green onion", "Green Onions"), true);

    // Pasta & noodles synonyms
    assert.equal(matchesStaple("pasta", "Pasta & Noodles"), true);
    assert.equal(matchesStaple("spaghetti", "Pasta & Noodles"), true);
    assert.equal(matchesStaple("penne", "Pasta & Noodles"), true);
    assert.equal(matchesStaple("ramen", "Pasta & Noodles"), true);
    assert.equal(matchesStaple("noodle", "Pasta & Noodles"), true);
    assert.equal(matchesStaple("noodles", "Pasta & Noodles"), true);

    // Buckwheat synonyms
    assert.equal(matchesStaple("buckwheat", "Buckwheat"), true);
    assert.equal(matchesStaple("kasha", "Buckwheat"), true);
    assert.equal(matchesStaple("soba", "Buckwheat"), true);

    // Bread & wraps
    assert.equal(matchesStaple("sourdough", "Bread"), true);
    assert.equal(matchesStaple("toast", "Bread"), true);
    assert.equal(matchesStaple("wrap", "Tortillas"), true);

    // Dairy & Pantry synonyms
    assert.equal(matchesStaple("mayonnaise", "Mayo"), true);
    assert.equal(matchesStaple("stock", "Broth"), true);
    assert.equal(matchesStaple("bouillon", "Broth"), true);
    assert.equal(matchesStaple("canned tuna", "Canned Tuna"), true);
    assert.equal(matchesStaple("tuna", "Canned Tuna"), true);
    assert.equal(matchesStaple("garbanzo", "Chickpeas"), true);
    assert.equal(matchesStaple("prawns", "Shrimp"), true);
  });

  await t.test("strictly prevents false-positive synonym collisions", () => {
    // Sweet potatoes vs Potatoes
    assert.equal(
      matchesStaple("sweet potato", "Potatoes"),
      false,
      "Sweet potato must not match regular potatoes",
    );
    assert.equal(matchesStaple("sweet potatoes", "Potatoes"), false);
    assert.equal(
      matchesStaple("potato", "Sweet Potatoes"),
      false,
      "Regular potato must not match sweet potatoes",
    );
    assert.equal(matchesStaple("sweet potato", "Sweet Potatoes"), true);

    // Peanut butter vs Butter
    assert.equal(
      matchesStaple("peanut butter", "Butter"),
      false,
      "Peanut butter must not match butter",
    );
    assert.equal(matchesStaple("butter", "Butter"), true);

    // Tomato paste vs Fresh Tomatoes vs Canned Tomatoes
    assert.equal(
      matchesStaple("tomato paste", "Tomatoes"),
      false,
      "Tomato paste must not match fresh tomatoes",
    );
    assert.equal(
      matchesStaple("canned tomato", "Tomatoes"),
      false,
      "Canned tomatoes must not match fresh tomatoes",
    );
    assert.equal(matchesStaple("tomato paste", "Tomato Paste"), true);
    assert.equal(matchesStaple("diced tomatoes", "Canned Tomatoes"), true);

    // Unrelated items
    assert.equal(matchesStaple("apple", "Chicken Breast"), false);
    assert.equal(matchesStaple("chocolate", "Cheese"), false);

    // Explicit P0 distinct produce collisions
    assert.equal(matchesStaple("eggplant", "Eggs"), false, "eggplant must never match eggs");
    assert.equal(matchesStaple("eggplant", "egg"), false, "eggplant must never match egg");
    assert.equal(matchesStaple("aubergine", "Eggs"), false, "aubergine must never match eggs");
    assert.equal(matchesStaple("egg noodles", "Eggs"), false, "egg noodles must never match eggs");
    assert.equal(
      matchesStaple("butternut squash", "Butter"),
      false,
      "butternut squash must never match butter",
    );
    assert.equal(
      matchesStaple("butter lettuce", "Butter"),
      false,
      "butter lettuce must never match butter",
    );
    assert.equal(
      matchesStaple("butter beans", "Butter"),
      false,
      "butter beans must never match butter",
    );
    assert.equal(
      matchesStaple("cashew butter", "Butter"),
      false,
      "cashew butter must never match butter",
    );
    assert.equal(
      matchesStaple("cauliflower rice", "Rice"),
      false,
      "cauliflower rice must never match rice",
    );
    assert.equal(
      matchesStaple("broccoli rice", "Rice"),
      false,
      "broccoli rice must never match rice",
    );
    assert.equal(
      matchesStaple("rice vinegar", "Rice"),
      false,
      "rice vinegar must never match rice",
    );
    assert.equal(
      matchesStaple("rice noodles", "Rice"),
      false,
      "rice noodles must never match rice",
    );
  });

  await t.test("isDistinctProduceCollision detects colliding staples and produce", () => {
    assert.equal(isDistinctProduceCollision("eggplant", "Eggs"), true);
    assert.equal(isDistinctProduceCollision("eggplant", "egg"), true);
    assert.equal(isDistinctProduceCollision("aubergine", "Eggs"), true);
    assert.equal(isDistinctProduceCollision("egg noodles", "Eggs"), true);
    assert.equal(isDistinctProduceCollision("butternut squash", "Butter"), true);
    assert.equal(isDistinctProduceCollision("butter lettuce", "Butter"), true);
    assert.equal(isDistinctProduceCollision("butter beans", "Butter"), true);
    assert.equal(isDistinctProduceCollision("cashew butter", "Butter"), true);
    assert.equal(isDistinctProduceCollision("cauliflower rice", "Rice"), true);
    assert.equal(isDistinctProduceCollision("broccoli rice", "Rice"), true);
    assert.equal(isDistinctProduceCollision("rice vinegar", "Rice"), true);
    assert.equal(isDistinctProduceCollision("rice noodles", "Rice"), true);
    assert.equal(isDistinctProduceCollision("eggs", "Eggs"), false);
    assert.equal(isDistinctProduceCollision("butter", "Butter"), false);
    assert.equal(isDistinctProduceCollision("rice", "Rice"), false);
  });
});

test("QuickPantryInput localization and staples modal accessibility contract", async (t) => {
  await t.test("renders localized freshness badges and ARIA labels in de and ru", async () => {
    const React = await import("react");
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { QuickPantryInput } = await import("../src/components/moodbite/QuickPantryInput");
    const { ensureLocaleLoaded, getActiveLanguage, setActiveLanguage } =
      await import("../src/lib/i18n");

    const prevLang = getActiveLanguage();
    const decodeHtmlEntities = (value: string) =>
      value
        .replace(/&gt;/g, ">")
        .replace(/&lt;/g, "<")
        .replace(/&amp;/g, "&")
        .replace(/&quot;/g, '"')
        .replace(/&#x27;/g, "'")
        .replace(/&#39;/g, "'");
    try {
      for (const locale of ["de", "ru"] as const) {
        const dict = await ensureLocaleLoaded(locale);
        setActiveLanguage(locale);
        const rawHtml = renderToStaticMarkup(
          React.createElement(QuickPantryInput, {
            items: [
              { name: "Spinach", amount: "100g", freshness: "use_tonight" },
              { name: "Peas", amount: "200g", freshness: "frozen" },
            ],
            onChange: () => {},
          }),
        );
        const html = decodeHtmlEntities(rawHtml);
        assert.ok(html.includes(dict.pantry.badgeTonight), `Missing ${locale} badgeTonight`);
        assert.ok(html.includes(dict.pantry.badgeFrozen), `Missing ${locale} badgeFrozen`);
        assert.ok(
          html.includes(dict.pantry.cycleFreshnessTitle),
          `Missing ${locale} cycleFreshnessTitle`,
        );
        assert.ok(
          html.includes(dict.pantry.removeItemAria.replace("{item}", "Spinach")),
          `Missing ${locale} removeItemAria`,
        );
      }
    } finally {
      setActiveLanguage(prevLang);
    }
  });

  await t.test(
    "implements body scroll-lock, focus trap, and Escape handling for staples modal",
    async () => {
      const fs = await import("node:fs");
      const path = await import("node:path");
      const src = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/QuickPantryInput.tsx"),
        "utf-8",
      );
      assert.ok(src.includes('document.body.style.overflow = "hidden"'));
      assert.ok(src.includes('e.key === "Tab" && pickerDialogRef.current'));
      assert.ok(src.includes('e.key === "Escape"'));
      assert.ok(src.includes("pickerTriggerRef.current.focus()"));
      assert.ok(src.includes('role="dialog"'));
      assert.ok(src.includes('aria-modal="true"'));
      assert.ok(src.includes("ref={pickerDialogRef}"));
      assert.ok(src.includes("ref={pickerSearchRef}"));
    },
  );
});
