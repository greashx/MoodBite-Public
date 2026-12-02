import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  buildUrlForView,
  parseViewQueryParam,
  resolveViewNavigationTarget,
  stateToViewQuery,
} from "../src/lib/moodbite/urlNavigation";

test("URL navigation query sync and prerequisite fallback resolution", async (t) => {
  await t.test("stateToViewQuery and parseViewQueryParam round-trip valid views", () => {
    assert.equal(stateToViewQuery("input", 1), "pantry");
    assert.equal(stateToViewQuery("input", 2), "vibe");
    assert.equal(stateToViewQuery("tiers", 2), "tiers");
    assert.equal(stateToViewQuery("cooking", 2), "cooking");
    assert.equal(stateToViewQuery("done", 2), "done");

    assert.equal(parseViewQueryParam("?view=vibe"), "vibe");
    assert.equal(parseViewQueryParam("?vote=abc123&view=tiers"), "tiers");
    assert.equal(parseViewQueryParam("?view=invalid"), null);
    assert.equal(parseViewQueryParam(""), null);
  });

  await t.test(
    "resolveViewNavigationTarget restores allowed views and downgrades missing prerequisites",
    () => {
      assert.deepEqual(
        resolveViewNavigationTarget("vibe", {
          hasEdiblePantry: true,
          hasDish: false,
          canEnterCooking: false,
        }),
        { screen: "input", wizardStep: 2, view: "vibe", needsUrlReplace: false },
      );

      assert.deepEqual(
        resolveViewNavigationTarget("vibe", {
          hasEdiblePantry: false,
          hasDish: false,
          canEnterCooking: false,
        }),
        { screen: "input", wizardStep: 1, view: "pantry", needsUrlReplace: true },
      );

      assert.deepEqual(
        resolveViewNavigationTarget("tiers", {
          hasEdiblePantry: true,
          hasDish: false,
          canEnterCooking: false,
        }),
        { screen: "input", wizardStep: 2, view: "vibe", needsUrlReplace: true },
      );

      assert.deepEqual(
        resolveViewNavigationTarget("cooking", {
          hasEdiblePantry: true,
          hasDish: true,
          canEnterCooking: false,
        }),
        { screen: "tiers", wizardStep: 2, view: "tiers", needsUrlReplace: true },
      );

      assert.deepEqual(
        resolveViewNavigationTarget("cooking", {
          hasEdiblePantry: true,
          hasDish: true,
          canEnterCooking: true,
        }),
        { screen: "cooking", wizardStep: 2, view: "cooking", needsUrlReplace: false },
      );
    },
  );

  await t.test("buildUrlForView preserves unrelated query params like ?vote= and ?b=", () => {
    assert.equal(
      buildUrlForView("https://moodbite.app/?vote=vote-42&b=pair#top", "tiers"),
      "/?vote=vote-42&b=pair&view=tiers#top",
    );
    assert.equal(
      buildUrlForView("https://moodbite.app/?vote=vote-42&view=tiers", "pantry"),
      "/?vote=vote-42",
    );
  });

  await t.test(
    "routes/index.tsx and card containers wire history sync and responsive breakpoints",
    () => {
      const routesSrc = fs.readFileSync(path.join(process.cwd(), "src/routes/index.tsx"), "utf-8");
      const stepCardSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/cooking/CookingStepCard.tsx"),
        "utf-8",
      );
      const tiersSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/screens/ConceptTiersScreen.tsx"),
        "utf-8",
      );
      const heroCardSrc = fs.readFileSync(
        path.join(process.cwd(), "src/components/moodbite/HeroRecipeCard.tsx"),
        "utf-8",
      );

      assert.ok(routesSrc.includes("window.history.pushState"));
      assert.ok(routesSrc.includes('window.addEventListener("popstate"'));
      assert.ok(routesSrc.includes("sm:max-w-[430px] md:max-w-2xl lg:max-w-3xl"));
      assert.ok(stepCardSrc.includes("md:max-w-lg"));
      assert.ok(tiersSrc.includes("lg:max-w-2xl"));
      assert.ok(heroCardSrc.includes("lg:max-w-2xl"));
    },
  );
});
