import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getEquipmentTrackLabel } from "../src/components/moodbite/cookingModeHelpers";
import type { CookingStep, TierData, DishConcept } from "../src/lib/moodbite/types";

test("Mobile Audit Improvements & Fix Plan Validation", async (t) => {
  await t.test("1. Equipment Track Label Dynamic Derivation", async (st) => {
    await st.test("Derives Air Fryer (Main Cook) when step instruction mentions air fry", () => {
      const step: CookingStep = {
        stepNumber: 1,
        instruction: "Preheat air fryer to 200°C (400°F) and coat basket with oil.",
      };
      const label = getEquipmentTrackLabel(step, null, null);
      assert.strictEqual(label, "Air Fryer (Main Cook)");
    });

    await st.test(
      "Derives Air Fryer (Main Cook) from tier equipment when step is main cook",
      () => {
        const step: CookingStep = {
          stepNumber: 1,
          instruction: "Cook seasoned chicken pieces undisturbed for 12 minutes.",
        };
        const tier: Partial<TierData> = {
          equipment: ["Air Fryer"],
        };
        const label = getEquipmentTrackLabel(step, tier as TierData, null);
        assert.strictEqual(label, "Air Fryer (Main Cook)");
      },
    );

    await st.test("Derives Microwave when step instruction mentions microwave", () => {
      const step: CookingStep = {
        stepNumber: 2,
        instruction: "Microwave jasmine rice pouch on high for 90 seconds.",
      };
      const label = getEquipmentTrackLabel(step, null, null);
      assert.strictEqual(label, "Microwave");
    });

    await st.test("Derives Instant Pot (Main Cook) when equipment is pressure cooker", () => {
      const step: CookingStep = {
        stepNumber: 1,
        instruction: "Seal lid and cook under high pressure for 15 minutes.",
      };
      const tier: Partial<TierData> = {
        equipment: ["Instant Pot"],
      };
      const label = getEquipmentTrackLabel(step, tier as TierData, null);
      assert.strictEqual(label, "Instant Pot (Main Cook)");
    });

    await st.test("Derives Slow Cooker (Main Cook) when equipment is crockpot", () => {
      const step: CookingStep = {
        stepNumber: 1,
        instruction: "Cover and set on low heat for 4 hours.",
      };
      const tier: Partial<TierData> = {
        equipment: ["Crockpot"],
      };
      const label = getEquipmentTrackLabel(step, tier as TierData, null);
      assert.strictEqual(label, "Slow Cooker (Main Cook)");
    });

    await st.test("Preserves Prep track even when recipe equipment is Air Fryer", () => {
      const step: CookingStep = {
        stepNumber: 1,
        instruction: "Dice garlic and trim chicken breasts into bite-sized cubes.",
        track: "prep",
      };
      const tier: Partial<TierData> = {
        equipment: ["Air Fryer"],
      };
      const label = getEquipmentTrackLabel(step, tier as TierData, null);
      assert.strictEqual(label, "Prep & Mise en Place");
    });

    await st.test("Preserves Assembly track even when recipe equipment is Air Fryer", () => {
      const step: CookingStep = {
        stepNumber: 4,
        instruction: "Plate crispy chicken over warm grains and drizzle scallion oil.",
        track: "assembly",
      };
      const tier: Partial<TierData> = {
        equipment: ["Air Fryer"],
      };
      const label = getEquipmentTrackLabel(step, tier as TierData, null);
      assert.strictEqual(label, "Plating & Assembly");
    });

    await st.test(
      "Preserves Burner 2 (Sauce / Side) track even when primary equipment is Air Fryer",
      () => {
        const step: CookingStep = {
          stepNumber: 2,
          instruction: "Simmer garlic soy reduction in a small saucepan over medium heat.",
          track: "burner_2",
        };
        const tier: Partial<TierData> = {
          equipment: ["Air Fryer", "Saucepan"],
        };
        const label = getEquipmentTrackLabel(step, tier as TierData, null);
        assert.strictEqual(label, "Stovetop 2 (Sauce / Side)");
      },
    );

    await st.test("Preserves explicit custom trackLabel (e.g., Smoker)", () => {
      const step: CookingStep = {
        stepNumber: 2,
        instruction: "Smoke brisket at 225°F with hickory wood.",
        trackLabel: "Smoker",
      };
      const tier: Partial<TierData> = {
        equipment: ["Air Fryer"], // should NOT override explicit custom label
      };
      const label = getEquipmentTrackLabel(step, tier as TierData, null);
      assert.strictEqual(label, "Smoker");
    });

    await st.test(
      "Overrides legacy hardcoded 'Stovetop 1 (Main Cook)' label when recipe is Air Fryer",
      () => {
        const step: CookingStep = {
          stepNumber: 2,
          instruction: "Air fry wings at 400°F for 18 minutes, shaking halfway.",
          trackLabel: "Stovetop 1 (Main Cook)", // legacy hardcoded value
        };
        const tier: Partial<TierData> = {
          equipment: ["Air Fryer"],
        };
        const label = getEquipmentTrackLabel(step, tier as TierData, null);
        assert.strictEqual(label, "Air Fryer (Main Cook)");
      },
    );

    await st.test("Falls back to Stovetop 1 (Main Cook) for standard skillet dishes", () => {
      const step: CookingStep = {
        stepNumber: 2,
        instruction: "Sear steak in hot skillet with butter.",
      };
      const tier: Partial<TierData> = {
        equipment: ["1 Skillet"],
      };
      const label = getEquipmentTrackLabel(step, tier as TierData, null);
      assert.strictEqual(label, "Stovetop 1 (Main Cook)");
    });
  });

  await t.test("2. Food Safety Gate Feedback & Toast Visibility", () => {
    const rootPath = path.resolve(process.cwd(), "src/routes/__root.tsx");
    const rootCode = fs.readFileSync(rootPath, "utf-8");
    assert.match(rootCode, /zIndex:\s*99999/, "Toaster must have high zIndex (99999)");
    assert.match(rootCode, /safe-area-inset-top/, "Toaster must account for safe-area-inset-top");
    assert.match(
      rootCode,
      /swipeDirections=\{\["top",\s*"left",\s*"right"\]\}/,
      "Toaster must enable up, left, and right swipe-to-close directions",
    );
    assert.doesNotMatch(
      rootCode,
      /<Toaster[\s\S]*?closeButton[\s\S]*?\/>/,
      "Toaster should omit corner closeButton",
    );

    const sonnerPath = path.resolve(process.cwd(), "src/components/ui/sonner.tsx");
    const sonnerCode = fs.readFileSync(sonnerPath, "utf-8");
    assert.match(
      sonnerCode,
      /DEFAULT_TOAST_SWIPE_DIRECTIONS/,
      "Sonner wrapper must define default swipe directions",
    );
    assert.match(
      sonnerCode,
      /closeButton = false/,
      "Sonner wrapper must default closeButton to false",
    );

    const cmFiles = [
      path.resolve(process.cwd(), "src/components/moodbite/CookingMode.tsx"),
      path.resolve(process.cwd(), "src/components/moodbite/cooking/CookingStepCard.tsx"),
      path.resolve(process.cwd(), "src/hooks/cooking/useCookingSafetyAndRecovery.ts"),
    ];
    const cmCode = cmFiles.map((p) => fs.readFileSync(p, "utf-8")).join("\n");
    assert.match(
      cmCode,
      /id="safety-gate-card"/,
      "Food safety gate container must have DOM id for scrolling",
    );
    assert.match(cmCode, /safetyGateShaking/, "CookingMode must track safetyGateShaking state");
    assert.match(
      cmCode,
      /safetyGateErrorInline/,
      "CookingMode must track safetyGateErrorInline state",
    );
    assert.match(
      cmCode,
      /animate-shake/,
      "CookingMode must apply animate-shake on blocked progression",
    );
    assert.match(
      cmCode,
      /scrollIntoView/,
      "CookingMode must scroll safety gate card into view on block",
    );
  });

  await t.test("3. Active Cook Banner Top Spacing & Layout", () => {
    const indexPath = path.resolve(
      process.cwd(),
      "src/components/moodbite/screens/PantryWizardScreen.tsx",
    );
    const indexCode = fs.readFileSync(indexPath, "utf-8");
    assert.match(indexCode, /data-testid="active-cook-banner"/, "Active cook banner must exist");
    assert.match(
      indexCode,
      /relative\s+z-20\s+shrink-0/,
      "Active cook banner must be relative z-20 shrink-0 to prevent fixed overlap",
    );
  });

  await t.test("4. Android WebView Text Selection Suppression", () => {
    const cssPath = path.resolve(process.cwd(), "src/styles.css");
    const cssCode = fs.readFileSync(cssPath, "utf-8");
    assert.match(
      cssCode,
      /-webkit-touch-callout:\s*none/,
      "styles.css must suppress touch callout",
    );
    assert.match(
      cssCode,
      /user-select:\s*none/,
      "styles.css must suppress user selection on buttons and chips",
    );

    const indexCssPath = path.resolve(process.cwd(), "src/index.css");
    assert.ok(fs.existsSync(indexCssPath), "src/index.css must exist");
    const indexCssCode = fs.readFileSync(indexCssPath, "utf-8");
    assert.match(
      indexCssCode,
      /user-select:\s*none/,
      "src/index.css must include user-select: none",
    );
  });

  await t.test("5. Step 3 Bottom Padding (pb-28)", () => {
    const tiersPath = path.resolve(
      process.cwd(),
      "src/components/moodbite/screens/ConceptTiersScreen.tsx",
    );
    const indexCode = fs.readFileSync(tiersPath, "utf-8");
    assert.match(
      indexCode,
      /phi-primary-flex[^>]*pb-28/,
      "Step 3 container must have pb-28 bottom padding",
    );
  });

  await t.test("6. StreakBadge Dialog Implementation", () => {
    const badgePath = path.resolve(process.cwd(), "src/components/moodbite/StreakBadge.tsx");
    const badgeCode = fs.readFileSync(badgePath, "utf-8");
    assert.match(
      badgeCode,
      /DialogContent/,
      "StreakBadge must use DialogContent instead of PopoverContent",
    );
    assert.match(badgeCode, /DialogHeader/, "StreakBadge must have DialogHeader");
    assert.doesNotMatch(badgeCode, /PopoverContent/, "StreakBadge must not use PopoverContent");
  });

  await t.test("7. DinnerRescueModal Truncation Fix & Expiry Prompt", () => {
    const rescuePath = path.resolve(process.cwd(), "src/components/moodbite/DinnerRescueModal.tsx");
    const rescueCode = fs.readFileSync(rescuePath, "utf-8");
    assert.match(rescueCode, /"Fresh Pair"/, "Rescue tab label must be shortened to 'Fresh Pair'");
    assert.match(rescueCode, /"Leftovers"/, "Rescue tab label must be shortened to 'Leftovers'");
    assert.match(
      rescueCode,
      /"Pantry Odds"/,
      "Rescue tab label must be shortened to 'Pantry Odds'",
    );
    assert.match(
      rescueCode,
      /secondsElapsed\s*>=\s*60/,
      "DinnerRescueModal must check for 60s timer completion",
    );
  });

  await t.test("8. Quick Pantry Staples Portal & Preflight Trust Contract Visual Polish", () => {
    const quickPantryPath = path.resolve(
      process.cwd(),
      "src/components/moodbite/QuickPantryInput.tsx",
    );
    const quickPantryCode = fs.readFileSync(quickPantryPath, "utf-8");
    assert.match(
      quickPantryCode,
      /createPortal\(pickerModal,\s*document\.body\)/,
      "QuickPantryInput must portal the Quick Pantry Staples sheet to document.body to prevent ancestor CSS transform clipping",
    );

    const amountBannerPath = path.resolve(
      process.cwd(),
      "src/components/moodbite/AmountEditorBanner.tsx",
    );
    const amountBannerCode = fs.readFileSync(amountBannerPath, "utf-8");
    assert.match(
      amountBannerCode,
      /createPortal\(content,\s*document\.body\)/,
      "AmountEditorBanner must portal to document.body when available",
    );

    const preflightPath = path.resolve(
      process.cwd(),
      "src/components/moodbite/PantryPreflightModal.tsx",
    );
    const preflightCode = fs.readFileSync(preflightPath, "utf-8");
    assert.match(
      preflightCode,
      /whitespace-nowrap shrink-0">\s*\{(?:strictness === "strict" \? t\.preflight\.assumedStrictBadge : )?strictnessInfo\.badge\}/,
      "PantryPreflightModal Assumed Pantry Staples badge must use whitespace-nowrap shrink-0 so it never wraps into 3 lines",
    );
    assert.match(
      preflightCode,
      /min-w-\[7\.5rem\] flex-1[\s\S]*?Set portion/,
      "PantryPreflightModal Confirmed in Kitchen row must preserve minimum ingredient name width and use compact mobile portion label",
    );
  });
});
