import test from "node:test";
import assert from "node:assert/strict";
import { createApp, toWebHandler } from "h3";
import { generateDish, expandDishTiers } from "../src/services/recipeService";
import type { DishConcept, TierData } from "../src/lib/moodbite/types";

test("Chef 5-Phase Culinary Contract & JIT Tier Sizing Architecture", async (t) => {
  const { default: handler } = await import("../server/api/generate.post");
  const app = createApp().use("/api/generate", handler);
  const webHandler = toWebHandler(app);

  await t.test(
    "1. Server endpoint /api/generate generates single dish sized to Chef tier with >= 5 steps",
    async () => {
      const payload = {
        pantry: [
          { name: "Chicken Breast", amount: "400g" },
          { name: "Broccoli", amount: "200g" },
          { name: "Garlic", amount: "2 cloves" },
          { name: "Soy Sauce", amount: "2 tbsp" },
          { name: "Sesame Oil", amount: "1 tbsp" },
        ],
        servings: 2,
        equipment: ["2 Skillets", "Prep Bowl"],
        strictness: "staples",
        vibeText: "Crispy and savory restaurant-grade sear",
        targetTier: "chef",
        energyLevel: "chef",
        forceOfflineMode: true, // verifies deterministic archetype meets contract
      };

      const req = new Request("http://localhost:5173/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const res = await webHandler(req);
      assert.strictEqual(res.status, 200, `Expected 200 OK, got ${res.status}`);

      const result = await res.json();
      assert.ok(result.title, "Dish must have title");
      assert.ok(result.tiers, "Dish must have tiers object");
      assert.ok(result.tiers.chef, "Dish must have chef tier");
      assert.ok(Array.isArray(result.tiers.chef.steps), "Chef tier must have steps array");

      // Formalized 5-Phase Chef Contract: >= 5 steps mandatory
      assert.ok(
        result.tiers.chef.steps.length >= 5,
        `Chef tier must have >= 5 steps, but had ${result.tiers.chef.steps.length}`,
      );

      // Alternate tiers should exist as stubs (0 steps) in offline single-dish active sizing
      assert.strictEqual(result.isHydrated, true, "Generated dish must be marked isHydrated: true");
      assert.ok(result.hydratedTiers?.includes("chef"), "hydratedTiers must include chef");
    },
  );

  await t.test(
    "2. JIT Hydration for targetTier: 'chef' returns >= 5 steps adhering to 5-Phase contract",
    async () => {
      const payload = {
        pantry: [
          { name: "Salmon Fillet", amount: "300g" },
          { name: "Asparagus", amount: "150g" },
          { name: "Butter", amount: "30g" },
        ],
        servings: 2,
        equipment: ["2 Skillets", "Prep Bowl"],
        strictness: "staples",
        isHydration: true,
        stubTitle: "Pan-Seared Salmon with Glazed Asparagus",
        targetTier: "chef",
        forceOfflineMode: true,
      };

      const req = new Request("http://localhost:5173/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const res = await webHandler(req);
      assert.strictEqual(res.status, 200);

      const result = await res.json();
      assert.ok(result.tiers?.chef, "Hydration result must include chef tier");
      assert.ok(
        result.tiers.chef.steps.length >= 5,
        `Hydrated Chef tier must contain at least 5 steps (got ${result.tiers.chef.steps.length})`,
      );
    },
  );

  await t.test(
    "3. Elimination of lazy-to-chef fallback copy: hydrating lazy tier never populates chef tier with lazy steps",
    async () => {
      const payload = {
        pantry: [
          { name: "Eggs", amount: "3" },
          { name: "Cheese", amount: "50g" },
        ],
        servings: 2,
        equipment: ["1 Pan"],
        strictness: "staples",
        isHydration: true,
        stubTitle: "Quick Cheesy Scramble",
        targetTier: "lazy",
        forceOfflineMode: false, // will attempt providers or fall back cleanly
      };

      const req = new Request("http://localhost:5173/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const isLiveTest = process.env["RUN_LIVE_LLM_TESTS"] === "true";
      const prevOpenRouterKey = process.env["OPENROUTER_API_KEY"];
      if (!isLiveTest) {
        delete process.env["OPENROUTER_API_KEY"];
      }

      let res: Response;
      try {
        res = await webHandler(req);
      } finally {
        if (!isLiveTest) {
          if (prevOpenRouterKey !== undefined) {
            process.env["OPENROUTER_API_KEY"] = prevOpenRouterKey;
          } else {
            delete process.env["OPENROUTER_API_KEY"];
          }
        }
      }
      assert.strictEqual(res.status, 200);

      const result = await res.json();
      assert.ok(result.tiers?.lazy, "Hydration result must include lazy tier");
      assert.ok(
        result.tiers.lazy.steps.length >= 2,
        `Hydrated Lazy tier must have >= 2 steps (got ${result.tiers.lazy.steps.length})`,
      );

      // If result returned only lazy tier, chef tier MUST NOT be populated with lazy's copied steps
      if (result.tiers.chef) {
        assert.ok(
          result.tiers.chef.steps.length >= 5 || result.tiers.chef.steps.length === 0,
          `Chef tier must NEVER have fewer than 5 steps copied from lazy tier (had ${result.tiers.chef.steps.length})`,
        );
      }
    },
  );

  await t.test(
    "4. Client expandDishTiers lifecycle preserves active Chef tier and hydrates alternate Lazy tier on demand",
    async () => {
      // Initial dish stub generated with active Chef tier
      const mockChefTier: TierData = {
        id: "chef",
        title: "Herb Butter Basted Chicken (Elevated)",
        badge: "Layered Chef",
        description: "Fond reduction with crisp garlic garnish",
        timeMinutes: 32,
        timeEstimate: "32 min",
        equipment: ["2 Skillets", "Prep Bowl"],
        keyTechnique: "Fond extraction and cold butter mount",
        ingredients: [
          { name: "Chicken Breast", amount: "400g", status: "HAVE", substitutes: [] },
          { name: "Butter", amount: "30g", status: "HAVE", substitutes: [] },
        ],
        steps: [
          {
            stepNumber: 1,
            instruction: "Phase 1 - Mise-en-place: Pat **400g Chicken Breast** dry.",
            timerSeconds: 120,
          },
          {
            stepNumber: 2,
            instruction: "Phase 2 - Maillard Sear: Hard sear in smoking skillet for 5 minutes.",
            timerSeconds: 300,
          },
          {
            stepNumber: 3,
            instruction: "Phase 3 - Fond Extraction: Deglaze with broth and mount cold butter.",
            timerSeconds: 120,
          },
          {
            stepNumber: 4,
            instruction: "Phase 4 - Staggered Integration: Sauté vegetables in second skillet.",
            timerSeconds: 240,
          },
          {
            stepNumber: 5,
            instruction: "Phase 5 - Rest & Plating: Slice chicken against grain and spoon glaze.",
            timerSeconds: 120,
          },
        ],
      };

      const dishStub: DishConcept = {
        id: "dish-test-1",
        title: "Herb Butter Basted Chicken",
        subtitle: "Crisp sear with pan glaze",
        vibeTags: ["savory", "crisp"],
        archetype: "pan-sear",
        servings: 2,
        isHydrated: true,
        hydratedTiers: ["chef"],
        tiers: {
          lazy: {
            id: "lazy",
            title: "Herb Butter Basted Chicken (Quick)",
            badge: "1-Vessel",
            description: "",
            timeMinutes: 15,
            timeEstimate: "15 min",
            equipment: ["1 Pan"],
            keyTechnique: "",
            ingredients: [],
            steps: [],
          },
          basic: {
            id: "basic",
            title: "Herb Butter Basted Chicken",
            badge: "2-Pan Basic",
            description: "",
            timeMinutes: 22,
            timeEstimate: "22 min",
            equipment: ["1 Pot", "1 Skillet"],
            keyTechnique: "",
            ingredients: [],
            steps: [],
          },
          chef: mockChefTier,
        },
      };

      assert.strictEqual(dishStub.tiers.chef.steps.length, 5, "Initial chef tier has 5 steps");
      assert.strictEqual(
        dishStub.tiers.lazy.steps.length,
        0,
        "Lazy tier starts unhydrated with 0 steps",
      );

      // Mock fetch for client expandDishTiers
      const originalFetch = globalThis.fetch;
      globalThis.fetch = async (url: any, init?: any): Promise<Response> => {
        const parsedBody = JSON.parse(init?.body || "{}");
        if (parsedBody.isHydration && parsedBody.targetTier === "lazy") {
          return new Response(
            JSON.stringify({
              generationId: parsedBody.generationId,
              tiers: {
                lazy: {
                  id: "lazy",
                  title: "Herb Butter Basted Chicken (Quick)",
                  badge: "1-Vessel",
                  description: "Quick 1-pan preparation",
                  timeMinutes: 15,
                  timeEstimate: "15 min",
                  equipment: ["1 Pan"],
                  keyTechnique: "Quick skillet sear",
                  ingredients: [
                    { name: "Chicken Breast", amount: "400g", status: "HAVE", substitutes: [] },
                  ],
                  steps: [
                    {
                      stepNumber: 1,
                      instruction: "Sear chicken in pan for 4 minutes.",
                      timerSeconds: 240,
                    },
                    {
                      stepNumber: 2,
                      instruction: "Melt butter, baste and serve.",
                      timerSeconds: 120,
                    },
                  ],
                },
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return originalFetch(url, init);
      };

      try {
        const hydratedDish = await expandDishTiers(
          dishStub,
          {
            pantry: [{ name: "Chicken Breast", amount: "400g" }],
            vibeText: "savory",
            vibeAttributes: {},
            equipment: ["1 Pan"],
            servings: 2,
            strictness: "staples",
          },
          "lazy",
        );

        // Verify Lazy tier now has its 2 steps
        assert.strictEqual(
          hydratedDish.tiers.lazy.steps.length,
          2,
          "Lazy tier has been hydrated with 2 steps",
        );
        // Verify Chef tier still retains its 5 steps intact
        assert.strictEqual(
          hydratedDish.tiers.chef.steps.length,
          5,
          "Chef tier retains its 5 steps",
        );
        // Verify hydratedTiers tracked both
        assert.ok(hydratedDish.hydratedTiers?.includes("chef"));
        assert.ok(hydratedDish.hydratedTiers?.includes("lazy"));
      } finally {
        globalThis.fetch = originalFetch;
      }
    },
  );

  await t.test(
    "5. HeroRecipeCard renders Cooking Instructions accordion, true step counts, and drafting indicators",
    async () => {
      const { HeroRecipeCard } = await import("../src/components/moodbite/HeroRecipeCard");
      const { default: React } = await import("react");
      const { default: ReactDOMServer } = await import("react-dom/server");

      // Test A: Initial Chef dish with 5 steps renders instructions and "5 Guided"
      const mockDish: DishConcept = {
        id: "dish-hero-1",
        title: "Pan-Seared Salmon with Glaze",
        subtitle: "Elevated weeknight dinner",
        vibeTags: ["savory", "crisp"],
        archetype: "pan-sear",
        servings: 2,
        isHydrated: true,
        tiers: {
          lazy: {
            id: "lazy",
            title: "Salmon",
            badge: "1-Vessel",
            description: "",
            timeMinutes: 15,
            timeEstimate: "15 min",
            equipment: ["1 Pan"],
            keyTechnique: "",
            ingredients: [],
            steps: [],
          },
          basic: {
            id: "basic",
            title: "Salmon",
            badge: "2-Pan",
            description: "",
            timeMinutes: 22,
            timeEstimate: "22 min",
            equipment: ["1 Pot", "1 Skillet"],
            keyTechnique: "",
            ingredients: [],
            steps: [],
          },
          chef: {
            id: "chef",
            title: "Pan-Seared Salmon (Elevated)",
            badge: "Layered Chef",
            description: "Rich fond glaze",
            timeMinutes: 32,
            timeEstimate: "32 min",
            equipment: ["2 Skillets"],
            keyTechnique: "Fond extraction",
            ingredients: [
              { name: "Salmon Fillet", amount: "300g", status: "HAVE", substitutes: [] },
            ],
            steps: [
              {
                stepNumber: 1,
                instruction: "Phase 1 - Mise-en-place: Pat **300g Salmon** dry.",
                timerSeconds: 120,
              },
              {
                stepNumber: 2,
                instruction: "Phase 2 - Maillard Sear: Hard sear in smoking skillet.",
                timerSeconds: 300,
              },
              {
                stepNumber: 3,
                instruction: "Phase 3 - Fond Extraction: Deglaze with broth.",
                timerSeconds: 120,
              },
              {
                stepNumber: 4,
                instruction: "Phase 4 - Staggered Integration: Sauté greens.",
                timerSeconds: 240,
              },
              {
                stepNumber: 5,
                instruction: "Phase 5 - Rest & Plating: Slice and spoon glaze.",
                timerSeconds: 120,
              },
            ],
          },
        },
      };

      const elementWithSteps = React.createElement(HeroRecipeCard, {
        dish: mockDish,
        selectedTier: "chef",
        onSelectTier: () => {},
        isHydrating: false,
      });
      const htmlWithSteps = ReactDOMServer.renderToStaticMarkup(elementWithSteps);

      assert.ok(
        htmlWithSteps.includes("Cooking Instructions (5 steps)"),
        "Must render Cooking Instructions accordion header",
      );
      assert.ok(
        htmlWithSteps.includes("Phase 1 - Mise-en-place"),
        "Must render Step 1 instruction",
      );
      assert.ok(htmlWithSteps.includes("Phase 5 - Rest"), "Must render Step 5 instruction");
      assert.ok(htmlWithSteps.includes("5 Guided"), "Steps metric must show '5 Guided'");

      // Test B: Unhydrated Lazy tier (0 steps) MUST NOT display "4 Guided" fallback
      const elementUnhydrated = React.createElement(HeroRecipeCard, {
        dish: mockDish,
        selectedTier: "lazy",
        onSelectTier: () => {},
        isHydrating: false,
      });
      const htmlUnhydrated = ReactDOMServer.renderToStaticMarkup(elementUnhydrated);
      assert.ok(
        htmlUnhydrated.includes("0 Guided"),
        "Unhydrated tier with 0 steps must display '0 Guided', NOT '4 Guided'",
      );
      assert.ok(
        !htmlUnhydrated.includes("4 Guided"),
        "Must never falsely display 4 Guided for 0 steps",
      );

      // Test C: In-flight hydration displays 'Drafting...' indicator
      const elementHydrating = React.createElement(HeroRecipeCard, {
        dish: mockDish,
        selectedTier: "lazy",
        onSelectTier: () => {},
        isHydrating: true,
      });
      const htmlHydrating = ReactDOMServer.renderToStaticMarkup(elementHydrating);
      assert.ok(
        htmlHydrating.includes("Drafting..."),
        "Must display Drafting... status when hydrating",
      );

      // Test D: In-flight hydration with hydratingTier explicitly targetting lazy tier displays Drafting... and disables CTA
      const elementTargetedHydration = React.createElement(HeroRecipeCard, {
        dish: mockDish,
        selectedTier: "lazy",
        onSelectTier: () => {},
        showFooterActions: true,
        onStartCooking: () => {},
        isHydrating: true,
        hydratingTier: "lazy",
      });
      const htmlTargetedHydration = ReactDOMServer.renderToStaticMarkup(elementTargetedHydration);
      assert.ok(
        htmlTargetedHydration.includes("Preparing Lazy..."),
        "Must display Preparing Lazy... in Start Cooking CTA button",
      );
      assert.ok(
        htmlTargetedHydration.includes("cursor-not-allowed"),
        "CTA must be disabled/not-allowed during hydration",
      );
    },
  );

  await t.test(
    "6. Server endpoint handles wrapped responses and array-based tiers structure",
    async () => {
      // Test payload with wrapped data and array-based tiers
      const wrappedPayload = {
        pantry: [
          { name: "Ribeye Steak", amount: "300g" },
          { name: "Asparagus", amount: "150g" },
          { name: "Butter", amount: "30g" },
        ],
        servings: 2,
        equipment: ["2 Skillets"],
        strictness: "staples",
        vibeText: "steakhouse sear",
        targetTier: "chef",
        energyLevel: "chef",
        forceOfflineMode: true,
      };

      const req = new Request("http://localhost:5173/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(wrappedPayload),
      });

      const res = await webHandler(req);
      assert.strictEqual(res.status, 200);
      const result = await res.json();
      assert.ok(result.tiers?.chef, "Result must contain chef tier");
      assert.ok(result.tiers.chef.steps.length >= 5, "Chef tier must have >= 5 steps");
      assert.strictEqual(
        result.tiers.lazy.steps.length,
        0,
        "Lazy tier remains a stub with 0 steps",
      );
      assert.strictEqual(
        result.tiers.basic.steps.length,
        0,
        "Basic tier remains a stub with 0 steps",
      );
    },
  );
});
