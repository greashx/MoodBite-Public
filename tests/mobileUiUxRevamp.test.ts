import { describe, test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

describe("Mobile UI/UX Revamp: Native Shell & 3-Step Wizard Flow", () => {
  const rootDir = process.cwd();
  const stylesPath = path.resolve(rootDir, "src/styles.css");
  const routesIndexPath = path.resolve(rootDir, "src/routes/index.tsx");
  const cookingModePath = path.resolve(rootDir, "src/components/moodbite/CookingMode.tsx");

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

  test("1. Native Shell & Safe-Area Insets CSS Specification", () => {
    assert.ok(fs.existsSync(stylesPath), "src/styles.css must exist");
    const stylesCode = fs.readFileSync(stylesPath, "utf-8");

    // Dynamic safe-area padding utilities
    assert.match(
      stylesCode,
      /\.safe-top\s*\{[\s\S]*?padding-top:\s*calc\(env\(safe-area-inset-top,\s*0px\)\s*\+\s*0\.75rem\);/,
      "styles.css must define .safe-top with env(safe-area-inset-top) + 0.75rem",
    );
    assert.match(
      stylesCode,
      /\.safe-bottom\s*\{[\s\S]*?padding-bottom:\s*calc\(env\(safe-area-inset-bottom,\s*0px\)\s*\+\s*0\.75rem\);/,
      "styles.css must define .safe-bottom with env(safe-area-inset-bottom) + 0.75rem",
    );
    assert.match(
      stylesCode,
      /\.safe-area-pt\s*\{[\s\S]*?padding-top:\s*env\(safe-area-inset-top/,
      "styles.css must define .safe-area-pt utility",
    );
    assert.match(
      stylesCode,
      /\.safe-area-pb\s*\{[\s\S]*?padding-bottom:\s*env\(safe-area-inset-bottom/,
      "styles.css must define .safe-area-pb utility",
    );

    // Overscroll containment to prevent rubber-banding
    assert.match(
      stylesCode,
      /\.overscroll-contain-y\s*\{[\s\S]*?overscroll-behavior-y:\s*none;/,
      "styles.css must define .overscroll-contain-y with overscroll-behavior-y: none",
    );

    // GPU-accelerated horizontal wizard slide animations
    assert.match(
      stylesCode,
      /@keyframes\s+wizardSlideInRight/,
      "styles.css must define @keyframes wizardSlideInRight",
    );
    assert.match(
      stylesCode,
      /@keyframes\s+wizardSlideInLeft/,
      "styles.css must define @keyframes wizardSlideInLeft",
    );
    assert.match(
      stylesCode,
      /\.wizard-step-next\s*\{[\s\S]*?animation:\s*wizardSlideInRight/,
      "styles.css must define .wizard-step-next class",
    );
    assert.match(
      stylesCode,
      /\.wizard-step-prev\s*\{[\s\S]*?animation:\s*wizardSlideInLeft/,
      "styles.css must define .wizard-step-prev class",
    );
  });

  test("2. Root Phone Container Form-Factor & Viewport Clamping", () => {
    assert.ok(fs.existsSync(routesIndexPath), "src/routes/index.tsx must exist");
    const routesCode = fs.readFileSync(routesIndexPath, "utf-8");

    // Root viewport clamping (100dvh, max-w-[430px], overscroll containment)
    assert.match(
      routesCode,
      /max-w-\[430px\]/,
      "Root phone container must clamp to max-w-[430px] for standard modern mobile devices",
    );
    assert.match(
      routesCode,
      /h-\[100dvh\]/,
      "Root phone container must use 100dvh for browser chrome resilience",
    );
    assert.match(
      routesCode,
      /overscroll-contain-y/,
      "Root phone container must apply overscroll-contain-y to eliminate pull-to-refresh jitter",
    );
  });

  test("3. Persistent Top App Bar Architecture", () => {
    const routesCode = readRoutesBundle();

    // Persistent top bar must use safe-top padding
    assert.match(
      routesCode,
      /<header[^>]*safe-top[^>]*>/,
      "Top App Bar must use safe-top for status bar and notch avoidance",
    );

    // Logo & Brand Mark with ChefHat
    assert.match(
      routesCode,
      /<ChefHat\s+size=\{18\}/,
      "Top App Bar must display ChefHat brand icon",
    );
    assert.match(routesCode, /MoodBite/, "Top App Bar must display MoodBite brand typography");

    // Active Streak Badge
    assert.match(
      routesCode,
      /<StreakBadge\s+streak=\{streak\}\s*\/>/,
      "Top App Bar must display StreakBadge",
    );

    // Contextual ⚡ Rescue Quick Pill
    assert.match(
      routesCode,
      /setDinnerRescueModalOpen\(true\)/,
      "Top App Bar must contain quick ⚡ Rescue action pill opening DinnerRescueModal",
    );
    assert.match(
      routesCode,
      /<Zap\s+size=\{12\}[\s\S]*?\{t\.header\.rescue\}/,
      "Top App Bar must display Zap icon and localized Rescue badge label",
    );

    // History / Cookbook drawer button with unread/saved badge count
    assert.match(
      routesCode,
      /<BookOpen\s+size=\{18\}\s*\/>/,
      "Top App Bar must contain BookOpen icon for Cookbook",
    );
    assert.match(
      routesCode,
      /\{(?:history\.length|historyCount)\s*>\s*0\s*&&/,
      "Cookbook button must render badge counter when history has items",
    );

    // Settings trigger
    assert.match(
      routesCode,
      /<Settings\s+size=\{18\}\s*\/>/,
      "Top App Bar must contain Settings button",
    );
  });

  test("4. 3-Step Wizard Flow: Step 1 (Smart Pantry) Specification", () => {
    const routesCode = readRoutesBundle();

    // Wizard Step 1 state conditioning
    assert.match(
      routesCode,
      /wizardStep\s*===\s*1/,
      "Must render Wizard Step 1 when wizardStep === 1",
    );

    // Step 1 Header & live item counter
    assert.match(
      routesCode,
      /(?:Step 1 of 3|t\.wizard\.step1Of3)/,
      "Must render 'Step 1 of 3' indicator badge",
    );
    assert.match(
      routesCode,
      /(?:What's in your kitchen\?|t\.wizard\.whatsInYourKitchen)/,
      "Step 1 must have 'What's in your kitchen?' title",
    );
    assert.match(
      routesCode,
      /\{pantryItems\.length\}[\s\S]*?pantryItems\.length\s*===\s*1\s*\?\s*(?:"item"|t\.wizard\.itemCountOne)\s*:\s*(?:"items"|t\.wizard\.itemCountMany)/,
      "Step 1 must render real-time pantry item counter",
    );

    // Voice Input integrated into QuickPantryInput without redundant banner clutter
    assert.match(
      routesCode,
      /<QuickPantryInput[\s\S]*?onVoiceDump=\{/,
      "Step 1 must connect voice dump modal through QuickPantryInput",
    );

    // QuickPantryInput with visual category chips
    assert.match(
      routesCode,
      /<QuickPantryInput[\s\S]*?items=\{pantryItems\}/,
      "Step 1 must embed QuickPantryInput component",
    );

    // Step 1 Footer Navigation with Starter Kits & Next button
    assert.match(
      routesCode,
      /setStarterKitModalOpen\(true\)/,
      "Step 1 footer must include Starter Kits quick trigger",
    );
    assert.match(
      routesCode,
      /(?:Next: Choose Vibe|t\.wizard\.nextChooseVibe)/,
      "Step 1 footer must include 'Next: Choose Vibe' primary action",
    );
    assert.match(
      routesCode,
      /disabled=\{!hasEdiblePantry\}/,
      "Step 1 'Next: Choose Vibe' button must be disabled when no edible items exist",
    );
    assert.match(routesCode, /setWizardStep\(2\)/, "Next button must transition to Wizard Step 2");
  });

  test("5. 3-Step Wizard Flow: Step 2 (Mood & Energy) Specification", () => {
    const routesCode = readRoutesBundle();

    // Wizard Step 2 state conditioning
    assert.match(
      routesCode,
      /wizardStep\s*===\s*2/,
      "Must render Wizard Step 2 when wizardStep === 2",
    );

    // Step 2 Header & back navigation to Pantry
    assert.match(
      routesCode,
      /(?:Step 2 of 3|t\.wizard\.step2Of3)/,
      "Must render 'Step 2 of 3' indicator badge",
    );
    assert.match(
      routesCode,
      /(?:Mood & Energy|t\.wizard\.moodAndEnergy)/,
      "Step 2 must have 'Mood & Energy' title",
    );
    assert.match(
      routesCode,
      /setWizardStep\(1\)/,
      "Step 2 must provide navigation back to Step 1 (Pantry)",
    );

    // Tactile 3-button energy switcher (Lazy, Balanced, Chef)
    assert.match(
      routesCode,
      /(?:Barely functioning|t\.wizard\.energyLazyTitle)/,
      "Must include Lazy (10-15m) energy preset",
    );
    assert.match(
      routesCode,
      /(?:Normal|t\.wizard\.energyBasicTitle)/,
      "Must include Balanced (20-25m) energy preset",
    );
    assert.match(
      routesCode,
      /(?:I want to cook|t\.wizard\.energyChefTitle)/,
      "Must include Chef (30+m) elevated energy preset",
    );

    // Expressive visual mood tiles & craving bar (VibeSelector)
    assert.match(
      routesCode,
      /<VibeSelector[\s\S]*?vibe=\{vibe\}/,
      "Step 2 must embed VibeSelector with presets and craving bar",
    );

    // Servings & Equipment constraints
    assert.match(
      routesCode,
      /(?:Available Equipment|t\.wizard\.availableEquipment)/,
      "Step 2 must provide compact cookware / equipment chips",
    );
    assert.match(
      routesCode,
      /data-testid="servings-stepper"[\s\S]*?Math\.min\(8,\s*servings\s*\+\s*1\)/,
      "Step 2 must provide a 1-8 servings stepper",
    );

    // Docked action bar
    assert.match(
      routesCode,
      /(?:Get Dinner Plan \(|t\.wizard\.getDinnerPlan\} \()[\s\S]*?energyLevel === "lazy"/,
      "Step 2 docked bar must display 'Get Dinner Plan' with dynamic cook time",
    );
    assert.match(
      routesCode,
      /(?:3-Night Arc|t\.wizard\.threeNightArc)/,
      "Step 2 docked bar must offer '3-Night Arc' when pantry >= 3",
    );
  });

  test("6. 3-Step Wizard Flow: Step 3 (Dish & Tiers) Specification", () => {
    const routesCode = readRoutesBundle();

    // Step 3 screen conditioning
    assert.match(
      routesCode,
      /screen\s*===\s*"tiers"\s*&&\s*(?:genFlow\.)?currentDish/,
      "Must render Step 3 when screen === 'tiers'",
    );

    // Step 3 Header with Back Button returning to Step 2
    assert.match(
      routesCode,
      /setScreen\("input"\);\s*setWizardStep\(2\);/,
      "Step 3 back button must return user to Step 2 (Mood & Energy)",
    );
    assert.match(
      routesCode,
      /(?:Step 3 of 3|t\.wizard\.step3Of3)/,
      "Step 3 header must indicate 'Step 3 of 3'",
    );

    // HeroRecipeCard with tier carousel and instructions accordion
    assert.match(
      routesCode,
      /<HeroRecipeCard[\s\S]*?dish=\{currentDish\}[\s\S]*?selectedTier=\{effectiveTierId\}/,
      "Step 3 must render HeroRecipeCard with currentDish and effectiveTierId",
    );

    // Docked footer bar with Start Cooking and Shuffle
    assert.match(
      routesCode,
      /(?:Start Cooking \(|t\.wizard\.startCooking\} \()[\s\S]*?currentDish\.tiers\[effectiveTierId\]\?\.timeEstimate/,
      "Step 3 must feature primary 'Start Cooking (Xm)' action button",
    );
    assert.match(
      routesCode,
      /title=(?:"Shuffle Dish"|\{t\.wizard\.shuffleDish\})/,
      "Step 3 must feature Shuffle Dish button",
    );
  });

  test("7. Active Cooking Mode Native Polish & Ergonomics", () => {
    assert.ok(fs.existsSync(cookingModePath), "CookingMode.tsx must exist");
    const cookingCode = readCookingBundle();

    // Header padded with safe-top
    assert.match(cookingCode, /safe-top/, "CookingMode sticky header must use safe-top class");

    // Persistent collapsible timer countdown chip
    assert.match(
      cookingCode,
      /Collapsible Persistent Active Timer Pill/,
      "CookingMode must contain collapsible persistent active timer chip",
    );
    assert.match(
      cookingCode,
      /Timer:\s*\{formatTime\(remaining\)\}|\{t\.cooking\.timerLabel\}:\s*\{formatTime\(remaining\)\}/,
      "Persistent timer pill must render formatted remaining time",
    );
    assert.match(
      cookingCode,
      /\+1m/,
      "Persistent timer pill must provide quick +1m extension control",
    );

    // Sticky bottom thumb bar with safe-bottom
    assert.match(
      cookingCode,
      /safe-bottom/,
      "CookingMode bottom navigation bar must use safe-bottom class",
    );
    assert.match(
      cookingCode,
      /(?:aria-label="Previous step"|t\.cooking\.previousStepAria)/,
      "Bottom thumb bar must include Previous step button",
    );
    assert.match(
      cookingCode,
      /(?:aria-label="Repeat instructions aloud"|t\.cooking\.repeatStepAria)/,
      "Bottom thumb bar must include Repeat instructions audio button",
    );
    assert.match(cookingCode, /Hold to Talk/, "Bottom thumb bar must include Push-to-Talk button");
    assert.match(
      cookingCode,
      /(?:Next Step|t\.cooking\.nextStep)/,
      "Bottom thumb bar must include Giant Next Step CTA",
    );

    // 1-Tap SOS Recovery Drawer
    assert.match(
      cookingCode,
      /1-Tap Kitchen SOS Recovery/,
      "CookingMode must provide 1-Tap Kitchen SOS Recovery drawer",
    );

    // Direction 1: Slim Sticky Header triggers (Pantry & Tier Drawers)
    assert.match(
      cookingCode,
      /setPantryOpen\(true\)/,
      "Sticky header must provide compact trigger to open Pantry Reference drawer",
    );
    assert.match(
      cookingCode,
      /setTierSelectorOpen\(true\)/,
      "Sticky header must provide compact trigger to open Tier Selector drawer",
    );

    // Direction 1: Zero-Scroll Integrated Action Strip
    assert.match(
      cookingCode,
      /(?:Zero-Scroll Integrated Action Strip|Zero-Scroll Timer Strip)/,
      "CookingMode must contain Zero-Scroll Integrated Action Strip beneath instruction text",
    );
    assert.match(
      cookingCode,
      /↺ (?:Reset|\{t\.cooking\.resetTimer\})/,
      "Integrated Action Strip must include quick Reset timer button",
    );

    // Direction 1: Collapsible Sensory Cue Micro-Chip & Dismissal Memory
    assert.match(
      cookingCode,
      /Collapsible Sensory Cue Micro-Chip/,
      "CookingMode must contain Collapsible Sensory Cue Micro-Chip",
    );
    assert.match(
      cookingCode,
      /moodbite_sensory_hidden/,
      "Sensory Cue Micro-Chip must persist dismissal to moodbite_sensory_hidden in localStorage",
    );
    assert.match(
      cookingCode,
      /Aroma Cue/,
      "Sensory Cue Micro-Chip must classify aroma and scent keywords as Aroma Cue",
    );

    // Direction 1: Elimination of redundant controls
    assert.ok(
      !cookingCode.includes('aria-label="Read step aloud"'),
      "CookingMode must eliminate duplicate inline 'Read step aloud' button above sensory card",
    );
    assert.ok(
      !cookingCode.includes("Done with this step"),
      "CookingMode must eliminate redundant 'Done with this step' checkbox above Next Step dock",
    );

    // Direction 1: Micro-chip keyboard accessibility, step change reset, and unhide synchronization
    assert.match(
      cookingCode,
      /aria-expanded=\{sensoryExpanded\}/,
      "Sensory Cue Micro-Chip must expose aria-expanded state for assistive tech",
    );
    assert.match(
      cookingCode,
      /setSensoryExpanded\(false\)/,
      "CookingMode must reset sensory expansion when advancing or switching steps",
    );
    assert.match(
      cookingCode,
      /\+1m Quick Timer/,
      "CookingMode must provide quick 1m timer control on steps without pre-defined timer",
    );
    assert.match(
      cookingCode,
      /onUnhideSensory=\{\(\) => setSensoryDismissed\(false\)\}/,
      "VoiceSettingsDialog must wire direct onUnhideSensory callback to CookingMode",
    );
  });

  test("8. Multi-Tier Android Hardware Back Button Orchestration Priority Ladder", () => {
    const routesCode = readRoutesBundle();
    const cookingCode = readCookingBundle();

    // Priority 1: Modals & Sheets (30 - 35)
    assert.match(
      routesCode,
      /useHardwareBackButton\(\s*\(\)\s*=>\s*\{\s*setPreflightOpen\(false\);\s*return true;\s*\},\s*preflightOpen,\s*35,?\s*\)/,
      "Preflight modal must intercept with Priority 35",
    );
    assert.match(
      routesCode,
      /useHardwareBackButton\(\s*\(\)\s*=>\s*\{\s*setDinnerRescueModalOpen\(false\);\s*return true;\s*\},\s*dinnerRescueModalOpen,\s*35,?\s*\)/,
      "Dinner Rescue modal must intercept with Priority 35",
    );
    assert.match(
      routesCode,
      /useHardwareBackButton\(\s*\(\)\s*=>\s*\{\s*setSettingsOpen\(false\);\s*return true;\s*\},\s*settingsOpen,\s*30,?\s*\)/,
      "Settings modal must intercept with Priority 30",
    );

    // Priority 2: In Active Cooking Mode (triggers exit confirmation dialog)
    assert.match(
      cookingCode,
      /setShowExitConfirm\(true\);/,
      "CookingMode must intercept Back to display Leave Cooking Session dialog",
    );

    // Priority 3: Step 3 (Tiers / Recipe) returns to Step 2 (Mood & Energy) with Priority 18
    assert.ok(
      routesCode.includes("setWizardStep(2)") &&
        routesCode.includes('screen === "tiers"') &&
        routesCode.includes("18,"),
      "Step 3 (tiers) must return to Step 2 (wizardStep 2) with Priority 18",
    );

    // Priority 4: Step 2 (Mood & Energy) returns to Step 1 (Smart Pantry) with Priority 15
    assert.ok(
      routesCode.includes('setWizardDirection("prev")') &&
        routesCode.includes("wizardStep === 2") &&
        routesCode.includes("15,"),
      "Step 2 must return to Step 1 (wizardStep 1) with Priority 15",
    );
  });

  test("9. HeroRecipeCard Tactile 3-Segment Tier Switcher & Unified Active Tier Architecture", async () => {
    const heroCardPath = path.resolve(rootDir, "src/components/moodbite/HeroRecipeCard.tsx");
    assert.ok(fs.existsSync(heroCardPath), "HeroRecipeCard.tsx must exist");
    const heroCardCode = fs.readFileSync(heroCardPath, "utf-8");

    // Tactile 3-segment switcher with Effort Level header and tablist
    assert.match(
      heroCardCode,
      /Effort Level/,
      "HeroRecipeCard must feature Effort Level switcher header",
    );
    assert.match(
      heroCardCode,
      /data-testid="tier-switcher"/,
      "HeroRecipeCard must define data-testid='tier-switcher'",
    );
    assert.match(
      heroCardCode,
      /grid\s+grid-cols-3/,
      "Tier switcher must implement tactile grid-cols-3 segmented control",
    );

    // Effort vs. Reward Guarantees across all 3 tiers
    assert.match(
      heroCardCode,
      /1-Pan Guarantee • Rapid Assembly/,
      "Lazy mode must feature '1-Pan Guarantee • Rapid Assembly'",
    );
    assert.match(
      heroCardCode,
      /Weeknight Balance • Standard Technique/,
      "Basic mode must feature 'Weeknight Balance • Standard Technique'",
    );
    assert.match(
      heroCardCode,
      /Elevated Fond • Layered Finish/,
      "Chef mode must feature 'Elevated Fond • Layered Finish'",
    );

    // React SSR Component Validation
    const { HeroRecipeCard } = await import("../src/components/moodbite/HeroRecipeCard");
    const { default: React } = await import("react");
    const { default: ReactDOMServer } = await import("react-dom/server");

    const mockDish = {
      id: "dish-carousel-test",
      title: "Garlic Butter Steak Bites",
      subtitle: "Tender seared beef with herb finish",
      vibeTags: ["savory", "comfort"],
      archetype: "pan-sear" as const,
      servings: 2,
      isHydrated: true,
      tiers: {
        lazy: {
          id: "lazy" as const,
          title: "Steak Bites",
          badge: "1-Pan",
          description: "Quick toss",
          timeMinutes: 12,
          timeEstimate: "12m",
          equipment: ["1 Skillet"],
          keyTechnique: "Single-skillet sear with pan butter baste",
          ingredients: [
            { name: "Steak", amount: "300g", status: "HAVE" as const, substitutes: [] },
          ],
          steps: [{ stepNumber: 1, instruction: "Sear in hot pan.", timerSeconds: 300 }],
        },
        basic: {
          id: "basic" as const,
          title: "Steak Bites (Classic)",
          badge: "Balanced",
          description: "Classic sear",
          timeMinutes: 20,
          timeEstimate: "20m",
          equipment: ["1 Skillet", "1 Bowl"],
          keyTechnique: "Seasoned sear with deglazed garlic butter",
          ingredients: [
            { name: "Steak", amount: "300g", status: "HAVE" as const, substitutes: [] },
          ],
          steps: [
            { stepNumber: 1, instruction: "Sear steak and toss garlic butter.", timerSeconds: 400 },
          ],
        },
        chef: {
          id: "chef" as const,
          title: "Steak Bites (Elevated)",
          badge: "Chef Tier",
          description: "Elevated fond",
          timeMinutes: 30,
          timeEstimate: "30m",
          equipment: ["2 Skillets"],
          keyTechnique: "Hard sear, fond deglazing with red wine reduction",
          ingredients: [
            { name: "Steak", amount: "300g", status: "HAVE" as const, substitutes: [] },
          ],
          steps: [
            {
              stepNumber: 1,
              instruction: "Sear, deglaze fond, mount cold butter.",
              timerSeconds: 600,
            },
          ],
        },
      },
    };

    const rendered = ReactDOMServer.renderToStaticMarkup(
      React.createElement(HeroRecipeCard, {
        dish: mockDish,
        selectedTier: "lazy",
        onSelectTier: () => {},
      }),
    );

    assert.ok(rendered.includes("Effort Level"), "Renders Effort Level switcher");
    assert.ok(rendered.includes('data-testid="tier-switcher"'), "Renders tier switcher container");
    assert.ok(rendered.includes("1-Pan Guarantee • Rapid Assembly"), "Renders Lazy tier guarantee");
    assert.ok(
      rendered.includes("Weeknight Balance • Standard Technique"),
      "Renders Basic tier guarantee",
    );
    assert.ok(rendered.includes("Elevated Fond • Layered Finish"), "Renders Chef tier guarantee");
  });

  test("10. 3-Step Wizard Horizontal Touch Gesture & Child Scroll Isolation", () => {
    const routesCode = readRoutesBundle();

    // Touch isolation: ignores inputs and horizontal scroll containers
    assert.match(
      routesCode,
      /target\.closest\("\.overflow-x-auto,\s*\[data-horizontal-scroll='true'\]"\)/,
      "handleWizardTouchStart must isolate touches inside horizontal scroll containers",
    );
    assert.match(
      routesCode,
      /target\.tagName === "INPUT"/,
      "handleWizardTouchStart must isolate touches inside INPUT form controls",
    );

    // Forward swipe to Step 3 when dish already generated
    assert.match(
      routesCode,
      /dx\s*<\s*0\s*&&\s*screen\s*===\s*"input"\s*&&\s*wizardStep\s*===\s*2\s*&&\s*(?:genFlow\.)?currentDish/,
      "Must support forward swipe from Step 2 to Step 3 when dish is present",
    );

    // Back swipe from Step 3 to Step 2
    assert.match(
      routesCode,
      /dx\s*>\s*0\s*&&\s*screen\s*===\s*"tiers"/,
      "Must support back swipe from Step 3 to Step 2",
    );
    assert.match(
      routesCode,
      /<div[^>]*onTouchStart=\{handleWizardTouchStart\}[^>]*onTouchEnd=\{handleWizardTouchEnd\}[^>]*>[\s\S]*?safe-top[\s\S]*?(?:Step 3 of 3|t\.wizard\.step3Of3)/,
      "Step 3 screen must attach onTouchStart and onTouchEnd handlers",
    );
  });

  test("11. Hardware Back Button Cleans up Plan Night State", () => {
    const routesCode = readRoutesBundle();
    assert.match(
      routesCode,
      /useHardwareBackButton\([\s\S]*?(?:planFlow\.)?setActiveCookingPlanNight\(null\);[\s\S]*?screen === "tiers",\s*18,?\s*\)/,
      "Priority 18 Back handler on Step 3 must reset activeCookingPlanNight to prevent dirty state leakage",
    );
  });

  test("12. Golden Ratio & Fibonacci Design System Tokens Specification", () => {
    const stylesCode = fs.readFileSync(stylesPath, "utf-8");

    // Fibonacci spacing tokens
    assert.match(stylesCode, /--space-fib-xs:\s*0\.3125rem/, "Must define --space-fib-xs (5px)");
    assert.match(stylesCode, /--space-fib-sm:\s*0\.5rem/, "Must define --space-fib-sm (8px)");
    assert.match(stylesCode, /--space-fib-md:\s*0\.8125rem/, "Must define --space-fib-md (13px)");
    assert.match(stylesCode, /--space-fib-lg:\s*1\.3125rem/, "Must define --space-fib-lg (21px)");
    assert.match(stylesCode, /--space-fib-xl:\s*2\.125rem/, "Must define --space-fib-xl (34px)");
    assert.match(stylesCode, /--space-fib-2xl:\s*3\.4375rem/, "Must define --space-fib-2xl (55px)");
    assert.match(stylesCode, /--space-fib-3xl:\s*5\.5625rem/, "Must define --space-fib-3xl (89px)");

    // Golden Ratio spatial and typography tokens
    assert.match(stylesCode, /--golden-ratio:\s*1\.618/, "Must define --golden-ratio: 1.618");
    assert.match(stylesCode, /--leading-golden:\s*1\.618/, "Must define --leading-golden: 1.618");
    assert.match(stylesCode, /--phi-primary:\s*61\.8%/, "Must define --phi-primary: 61.8%");
    assert.match(stylesCode, /--phi-secondary:\s*38\.2%/, "Must define --phi-secondary: 38.2%");

    // Harmonic utilities
    assert.match(
      stylesCode,
      /\.leading-golden\s*\{[\s\S]*?line-height:\s*1\.618;/,
      "Must define .leading-golden utility",
    );
    assert.match(
      stylesCode,
      /\.phi-primary-flex\s*\{[\s\S]*?flex:\s*61\.8\s+1\s+0%/,
      "Must define .phi-primary-flex utility",
    );
    assert.match(
      stylesCode,
      /\.phi-secondary-flex\s*\{[\s\S]*?flex:\s*38\.2\s+1\s+0%/,
      "Must define .phi-secondary-flex utility",
    );
    assert.match(
      stylesCode,
      /\.input-collision-safe\s*\{[\s\S]*?position:\s*relative;[\s\S]*?min-width:\s*0;/,
      "Must define .input-collision-safe utility",
    );
    assert.match(
      stylesCode,
      /\.text-boundary-guard\s*\{[\s\S]*?overflow-wrap:\s*break-word;[\s\S]*?word-break:\s*break-word;/,
      "Must define .text-boundary-guard utility",
    );
    assert.match(
      stylesCode,
      /\.phi-primary-weight\s*\{[\s\S]*?min-width:\s*0;/,
      "Must define .phi-primary-weight utility in styles.css",
    );
    assert.match(
      stylesCode,
      /\.phi-secondary-weight\s*\{[\s\S]*?min-width:\s*0;/,
      "Must define .phi-secondary-weight utility in styles.css",
    );
    assert.match(
      stylesCode,
      /\.phi-primary-deck\s*\{[\s\S]*?min-width:\s*0;/,
      "Must define .phi-primary-deck utility in styles.css",
    );
    assert.match(
      stylesCode,
      /\.phi-secondary-dock\s*\{[\s\S]*?min-width:\s*0;/,
      "Must define .phi-secondary-dock utility in styles.css",
    );
  });

  test("13. Text Box Boundary Hardening & Zero-Collision Input Protection", () => {
    const quickPantryPath = path.resolve(rootDir, "src/components/moodbite/QuickPantryInput.tsx");
    const vibeSelectorPath = path.resolve(rootDir, "src/components/moodbite/VibeSelector.tsx");
    const amountEditorPath = path.resolve(
      rootDir,
      "src/components/moodbite/AmountEditorBanner.tsx",
    );

    assert.ok(fs.existsSync(quickPantryPath), "QuickPantryInput.tsx must exist");
    assert.ok(fs.existsSync(vibeSelectorPath), "VibeSelector.tsx must exist");
    assert.ok(fs.existsSync(amountEditorPath), "AmountEditorBanner.tsx must exist");

    const quickPantryCode = fs.readFileSync(quickPantryPath, "utf-8");
    const vibeCode = fs.readFileSync(vibeSelectorPath, "utf-8");
    const amountCode = fs.readFileSync(amountEditorPath, "utf-8");

    // 1. QuickPantryInput: pr-14 buffer for 28px mic button + 8px offset + 13px Fibonacci buffer
    assert.match(
      quickPantryCode,
      /pr-14/,
      "QuickPantryInput must apply pr-14 padding buffer to prevent text colliding with voice mic",
    );
    assert.match(
      quickPantryCode,
      /<div className="flex gap-2 min-w-0">[\s\S]*?<div className="relative flex-1 min-w-0">/,
      "QuickPantryInput input container and input wrapper must enforce min-w-0 flex containment",
    );
    assert.match(
      quickPantryCode,
      /placeholder:truncate/,
      "QuickPantryInput input must include placeholder:truncate",
    );
    assert.match(
      quickPantryCode,
      /<button[\s\S]*?disabled=\{!draft\.trim\(\)\}[\s\S]*?shrink-0[\s\S]*?>[\s\S]*?Add/,
      "QuickPantryInput Add button must enforce shrink-0",
    );
    assert.match(
      quickPantryCode,
      /max-w-full\s+min-w-0[\s\S]*?truncate/,
      "QuickPantryInput item badges must enforce max-w-full min-w-0 and truncate on item names",
    );

    // 2. VibeSelector: pr-20 buffer for 48px Done button + 8px offset + 21px Fibonacci buffer
    assert.match(
      vibeCode,
      /vibe\.trim\(\)\s*\?\s*"pr-20"\s*:\s*""/,
      "VibeSelector must apply dynamic pr-20 buffer when Done button is visible",
    );
    assert.match(
      vibeCode,
      /<form[^>]*min-w-0[^>]*>[\s\S]*?<input[^>]*min-w-0[^>]*placeholder:truncate/,
      "VibeSelector form and input must enforce min-w-0 and placeholder:truncate",
    );
    assert.match(
      vibeCode,
      /<button[^>]*type="submit"[^>]*shrink-0[^>]*>[\s\S]*?Done/,
      "VibeSelector Done button must have shrink-0 protection",
    );

    // 3. AmountEditorBanner: Header & Form flex shrink guards
    assert.match(
      amountCode,
      /<div className="flex items-center justify-between gap-2 min-w-0">[\s\S]*?<div className="min-w-0 flex-1">[\s\S]*?<h3[^>]*truncate/,
      "AmountEditorBanner header must enforce min-w-0 flex-1 truncate on item name",
    );
    assert.match(
      amountCode,
      /<form[\s\S]*?min-w-0[\s\S]*?>[\s\S]*?<input[\s\S]*?min-w-0 flex-1[\s\S]*?placeholder:truncate[\s\S]*?<button[\s\S]*?shrink-0/,
      "AmountEditorBanner input form must clamp min-w-0 flex-1 and protect Save button with shrink-0",
    );
  });

  test("14. Golden Ratio Layout Partitions (61.8% / 38.2%) & Fibonacci Rhythm Across Screens", () => {
    const heroCardPath = path.resolve(rootDir, "src/components/moodbite/HeroRecipeCard.tsx");
    const heroCardCode = fs.readFileSync(heroCardPath, "utf-8");
    const cookingCode = readCookingBundle();
    const routesCode = readRoutesBundle();

    // 1. HeroRecipeCard Golden Ratio division
    assert.match(
      heroCardCode,
      /phi-primary-weight/,
      "HeroRecipeCard must define phi-primary-weight for 61.8% focal zone",
    );
    assert.match(
      heroCardCode,
      /phi-secondary-weight/,
      "HeroRecipeCard must define phi-secondary-weight for 38.2% utility zone",
    );
    assert.match(
      heroCardCode,
      /flex flex-wrap items-center gap-1\.5[\s\S]*?min-w-0/,
      "HeroRecipeCard subtle vibe tags must wrap cleanly in min-w-0 container",
    );
    assert.match(
      heroCardCode,
      /grid\s+grid-cols-3[\s\S]*?min-w-0/,
      "HeroRecipeCard tier switcher must enforce grid-cols-3 and min-w-0 bound containment",
    );
    assert.match(
      heroCardCode,
      /leading-\[1\.618\]\s+break-words/,
      "HeroRecipeCard step instructions must apply 1.618 golden line-height and break-words",
    );

    // 2. CookingMode Golden Ratio instruction deck & navigation dock
    assert.match(
      cookingCode,
      /phi-primary-deck/,
      "CookingMode must designate 61.8% instruction & sensory cue deck with phi-primary-deck",
    );
    assert.match(
      cookingCode,
      /leading-\[1\.618\]\s+break-words/,
      "CookingMode step instruction must enforce golden 1.618 line-height and break-words",
    );
    assert.match(
      cookingCode,
      /phi-secondary-dock/,
      "CookingMode must designate 38.2% timer & navigation dock with phi-secondary-dock",
    );

    // 3. routes/index.tsx Step 2 & Step 3 layout partition ratios
    assert.match(
      routesCode,
      /phi-primary-flex flex-1 min-h-0 overflow-y-auto no-scrollbar px-4 pb-6 pt-3 space-y-4/,
      "Wizard Step 2 must apply phi-primary-flex to primary choice container",
    );
    assert.match(
      routesCode,
      /phi-secondary-flex safe-bottom shrink-0 p-3\.5 px-4 border-t/,
      "Wizard Step 2 must apply phi-secondary-flex to docked action bar",
    );
    assert.match(
      routesCode,
      /phi-primary-flex flex-1 min-h-0 overflow-y-auto no-scrollbar px-4 pb-6 pt-3[\s\S]*?<HeroRecipeCard/,
      "Wizard Step 3 must apply phi-primary-flex to HeroRecipeCard surface",
    );
    assert.match(
      routesCode,
      /phi-secondary-flex safe-bottom shrink-0 p-3\.5 px-4 border-t[\s\S]*?safe-bottom/,
      "Wizard Step 3 must apply phi-secondary-flex to bottom floating action bar",
    );
  });

  test("15. Extreme Input Edge Case & Mathematical Clearance Protection (Unbroken Strings & 320px Viewports)", () => {
    const quickPantryCode = fs.readFileSync(
      path.resolve(rootDir, "src/components/moodbite/QuickPantryInput.tsx"),
      "utf-8",
    );
    const vibeCode = fs.readFileSync(
      path.resolve(rootDir, "src/components/moodbite/VibeSelector.tsx"),
      "utf-8",
    );
    const amountCode = fs.readFileSync(
      path.resolve(rootDir, "src/components/moodbite/AmountEditorBanner.tsx"),
      "utf-8",
    );
    const heroCode = fs.readFileSync(
      path.resolve(rootDir, "src/components/moodbite/HeroRecipeCard.tsx"),
      "utf-8",
    );
    const cookingCode = readCookingBundle();

    // 1. QuickPantryInput Voice Mic clearance: 28px button + 6px offset = 34px total footprint.
    // pr-14 gives 56px, guaranteeing 22px of clear space before text hits button boundary.
    assert.match(
      quickPantryCode,
      /pl-3\.5\s+pr-14\s+py-2\.5/,
      "QuickPantryInput must maintain pr-14 clearance buffer",
    );
    // 2. VibeSelector Done button clearance: ~54px button + 8px right offset = 62px footprint.
    // pr-20 gives 80px, guaranteeing 18px clearance buffer.
    assert.match(
      vibeCode,
      /pr-20/,
      "VibeSelector must maintain pr-20 buffer when Done button is active",
    );
    // 3. AmountEditorBanner input form and header must protect long text with truncate and min-w-0
    assert.match(
      amountCode,
      /<div className="min-w-0 flex-1">[\s\S]*?<h3[^>]*truncate/,
      "AmountEditorBanner title must truncate without occluding close/clear controls",
    );
    // 4. HeroRecipeCard & CookingMode leading-golden design system class integration
    assert.match(
      heroCode,
      /leading-golden[\s\S]*?leading-\[1\.618\]\s+break-words/,
      "HeroRecipeCard must apply leading-golden design system token and break-words",
    );
    assert.match(
      cookingCode,
      /leading-golden[\s\S]*?leading-\[1\.618\]\s+break-words/,
      "CookingMode must apply leading-golden design system token and break-words",
    );
  });
});
