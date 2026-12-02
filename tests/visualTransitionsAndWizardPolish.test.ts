import { describe, test } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import {
  triggerLightHaptic,
  triggerMediumHaptic,
  triggerSuccessHaptic,
} from "../src/lib/native/haptics";

describe("Visual Transitions & Wizard Polish Verification", () => {
  const rootDir = process.cwd();
  const stylesPath = path.resolve(rootDir, "src/styles.css");
  const routesIndexPath = path.resolve(rootDir, "src/routes/index.tsx");
  const kitchenLoaderPath = path.resolve(rootDir, "src/components/moodbite/KitchenPrepLoader.tsx");
  const threeNightLoaderPath = path.resolve(
    rootDir,
    "src/components/moodbite/ThreeNightPlanLoader.tsx",
  );
  const hapticsPath = path.resolve(rootDir, "src/lib/native/haptics.ts");
  const conceptTiersScreenPath = path.resolve(
    rootDir,
    "src/components/moodbite/screens/ConceptTiersScreen.tsx",
  );
  const heroRecipeCardPath = path.resolve(rootDir, "src/components/moodbite/HeroRecipeCard.tsx");
  const preflightModalPath = path.resolve(
    rootDir,
    "src/components/moodbite/PantryPreflightModal.tsx",
  );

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

  test("1. Hardware-Accelerated CSS Screen Transitions & Keyframes", () => {
    assert.ok(fs.existsSync(stylesPath), "src/styles.css must exist");
    const stylesCode = fs.readFileSync(stylesPath, "utf-8");

    // Keyframes: screenSlideForward (translate3d 40px -> 0, opacity 0 -> 1)
    assert.match(
      stylesCode,
      /@keyframes\s+screenSlideForward\s*\{[\s\S]*?0%\s*\{[\s\S]*?opacity:\s*0;[\s\S]*?transform:\s*translate3d\(40px,\s*0,\s*0\);[\s\S]*?100%\s*\{[\s\S]*?opacity:\s*1;[\s\S]*?transform:\s*translate3d\(0,\s*0,\s*0\);/,
      "styles.css must define @keyframes screenSlideForward with translate3d(40px, 0, 0) -> (0, 0, 0) and opacity 0 -> 1",
    );

    // Keyframes: screenSlideBackward (translate3d -40px -> 0, opacity 0 -> 1)
    assert.match(
      stylesCode,
      /@keyframes\s+screenSlideBackward\s*\{[\s\S]*?0%\s*\{[\s\S]*?opacity:\s*0;[\s\S]*?transform:\s*translate3d\(-40px,\s*0,\s*0\);[\s\S]*?100%\s*\{[\s\S]*?opacity:\s*1;[\s\S]*?transform:\s*translate3d\(0,\s*0,\s*0\);/,
      "styles.css must define @keyframes screenSlideBackward with translate3d(-40px, 0, 0) -> (0, 0, 0) and opacity 0 -> 1",
    );

    // Keyframes: screen-slide-forward & screen-slide-backward kebab-case aliases
    assert.match(
      stylesCode,
      /@keyframes\s+screen-slide-forward\s*\{[\s\S]*?0%\s*\{[\s\S]*?opacity:\s*0;[\s\S]*?transform:\s*translate3d\(40px,\s*0,\s*0\);[\s\S]*?100%\s*\{[\s\S]*?opacity:\s*1;[\s\S]*?transform:\s*translate3d\(0,\s*0,\s*0\);/,
      "styles.css must define @keyframes screen-slide-forward kebab-case alias",
    );
    assert.match(
      stylesCode,
      /@keyframes\s+screen-slide-backward\s*\{[\s\S]*?0%\s*\{[\s\S]*?opacity:\s*0;[\s\S]*?transform:\s*translate3d\(-40px,\s*0,\s*0\);[\s\S]*?100%\s*\{[\s\S]*?opacity:\s*1;[\s\S]*?transform:\s*translate3d\(0,\s*0,\s*0\);/,
      "styles.css must define @keyframes screen-slide-backward kebab-case alias",
    );

    // .screen-slide-forward class with 280ms cubic-bezier and will-change
    assert.match(
      stylesCode,
      /\.screen-slide-forward\s*\{[\s\S]*?animation:\s*screenSlideForward\s+280ms\s+cubic-bezier\(0\.16,\s*1,\s*0\.3,\s*1\)\s+both;[\s\S]*?will-change:\s*transform,\s*opacity;/,
      "styles.css must define .screen-slide-forward class with 280ms cubic-bezier timing and will-change",
    );

    // .screen-slide-backward class with 280ms cubic-bezier and will-change
    assert.match(
      stylesCode,
      /\.screen-slide-backward\s*\{[\s\S]*?animation:\s*screenSlideBackward\s+280ms\s+cubic-bezier\(0\.16,\s*1,\s*0\.3,\s*1\)\s+both;[\s\S]*?will-change:\s*transform,\s*opacity;/,
      "styles.css must define .screen-slide-backward class with 280ms cubic-bezier timing and will-change",
    );

    // prefers-reduced-motion media query clean disabling
    assert.match(
      stylesCode,
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[\s\S]*?\.screen-slide-forward,[\s\S]*?\.screen-slide-backward\s*\{[\s\S]*?animation:\s*none\s*!important;[\s\S]*?opacity:\s*1\s*!important;[\s\S]*?transform:\s*none\s*!important;[\s\S]*?will-change:\s*auto\s*!important;/,
      "styles.css must cleanly disable screen transitions under @media (prefers-reduced-motion: reduce)",
    );
  });

  test("2. Directional Screen Transition Tracking & Screen Container Classes", () => {
    assert.ok(fs.existsSync(routesIndexPath), "src/routes/index.tsx must exist");
    const routesCode = readRoutesBundle();

    // In-flight generation hardware back button guard
    assert.match(
      routesCode,
      /useHardwareBackButton\(\(\)\s*=>\s*true,\s*loading\s*\|\|\s*fridgePlanLoading,\s*40\);/,
      "routes/index.tsx must protect in-flight generation against accidental back dismissal",
    );

    // screenTransitionDirection state exists
    assert.match(
      routesCode,
      /const\s*\[screenTransitionDirection,\s*setScreenTransitionDirection\]\s*=\s*useState<\s*"forward"\s*\|\s*"backward",?\s*>\("forward"\);/,
      "routes/index.tsx must declare screenTransitionDirection state initialized to 'forward'",
    );

    // Screen containers receive conditional screen-slide-forward / screen-slide-backward class
    assert.match(
      routesCode,
      /data-screen="input"[\s\S]*?screenTransitionDirection\s*===\s*"forward"\s*\?\s*"screen-slide-forward"\s*:\s*"screen-slide-backward"/,
      "Screen 'input' container must apply screen-slide-forward/backward class dynamically",
    );

    assert.match(
      routesCode,
      /data-screen="tiers"[\s\S]*?screenTransitionDirection\s*===\s*"forward"\s*\?\s*"screen-slide-forward"\s*:\s*"screen-slide-backward"/,
      "Screen 'tiers' container must apply screen-slide-forward/backward class dynamically",
    );

    assert.match(
      routesCode,
      /screen\s*===\s*"cooking"[\s\S]*?screenTransitionDirection\s*===\s*"forward"\s*\?\s*"screen-slide-forward"\s*:\s*"screen-slide-backward"/,
      "Screen 'cooking' container must apply screen-slide-forward/backward class dynamically",
    );

    // Transitions: input -> tiers is forward
    assert.match(
      routesCode,
      /handleGenerateDish[\s\S]*?setScreenTransitionDirection\("forward"\);\s*setScreen\("tiers"\);/,
      "handleGenerateDish must set transition direction to forward when transitioning to tiers",
    );

    // Transitions: tiers -> input (back button & back gesture) is backward
    assert.match(
      routesCode,
      /setScreenTransitionDirection\("backward"\);\s*setScreen\("input"\);\s*setWizardDirection\("prev"\);\s*setWizardStep\(2\);/,
      "Tiers back button must set transition direction to backward and wizardDirection to prev",
    );

    // Hardware back button on tiers screen fires triggerLightHaptic
    assert.match(
      routesCode,
      /triggerLightHaptic\(\);[\s\S]*?screen === "tiers",\s*18,/,
      "Hardware back button on tiers screen must fire triggerLightHaptic()",
    );

    // Transitions: tiers -> cooking is forward
    assert.match(
      routesCode,
      /handleStartCooking[\s\S]*?setScreenTransitionDirection\("forward"\);\s*setScreen\("cooking"\);/,
      "handleStartCooking must set transition direction to forward when navigating to cooking",
    );

    // Transitions: cooking -> input is backward
    assert.match(
      routesCode,
      /onExit=\{[\s\S]*?setScreenTransitionDirection\("backward"\);[\s\S]*?setScreen\("input"\);/,
      "CookingMode onExit must set transition direction to backward when returning to input",
    );
  });

  test("3. Wizard Step 1 <-> Step 2 Directional Transitions", () => {
    const routesCode = readRoutesBundle();

    // Wizard direction tracking state
    assert.match(
      routesCode,
      /const\s*\[wizardDirection,\s*setWizardDirection\]\s*=\s*useState<"next"\s*\|\s*"prev">\("next"\);/,
      "routes/index.tsx must track wizardDirection ('next' | 'prev')",
    );

    // Step 1 container applies directional class
    assert.match(
      routesCode,
      /wizardStep\s*===\s*1[\s\S]*?wizardDirection\s*===\s*"next"\s*\?\s*"wizard-step-next"\s*:\s*"wizard-step-prev"/,
      "Wizard Step 1 container must apply wizard-step-next/prev dynamically",
    );

    // Step 2 container applies directional class
    assert.match(
      routesCode,
      /wizardStep\s*===\s*2[\s\S]*?wizardDirection\s*===\s*"next"\s*\?\s*"wizard-step-next"\s*:\s*"wizard-step-prev"/,
      "Wizard Step 2 container must apply wizard-step-next/prev dynamically",
    );

    // Forward progression from Step 1 to Step 2
    assert.match(
      routesCode,
      /setWizardDirection\("next"\);\s*setWizardStep\(2\);/,
      "Next: Choose Vibe button must set wizardDirection to 'next' and step to 2",
    );

    // Backward progression from Step 2 to Step 1
    assert.match(
      routesCode,
      /setWizardDirection\("prev"\);\s*setWizardStep\(1\);/,
      "Back to Pantry button must set wizardDirection to 'prev' and step to 1",
    );
  });

  test("4. Loader Cross-Fade Handoff Specification", () => {
    assert.ok(fs.existsSync(kitchenLoaderPath), "KitchenPrepLoader.tsx must exist");
    assert.ok(fs.existsSync(threeNightLoaderPath), "ThreeNightPlanLoader.tsx must exist");

    const kitchenLoaderCode = fs.readFileSync(kitchenLoaderPath, "utf-8");
    const threeNightLoaderCode = fs.readFileSync(threeNightLoaderPath, "utf-8");
    const routesCode = readRoutesBundle();

    // KitchenPrepLoader supports isExiting prop with smooth fade-out classes
    assert.match(
      kitchenLoaderCode,
      /isExiting\?:?\s*boolean;?/,
      "KitchenPrepLoaderProps must include isExiting prop",
    );
    assert.match(
      kitchenLoaderCode,
      /isExiting\s*\?\s*"opacity-0\s+pointer-events-none"\s*:\s*"opacity-100/,
      "KitchenPrepLoader must apply opacity-0 pointer-events-none when isExiting is true",
    );
    assert.match(
      kitchenLoaderCode,
      /transition-opacity duration-300 ease-out motion-reduce:transition-none/,
      "KitchenPrepLoader must define 300ms transition-opacity with motion-reduce guard",
    );

    // ThreeNightPlanLoader supports isExiting prop with smooth fade-out classes
    assert.match(
      threeNightLoaderCode,
      /isExiting\?:?\s*boolean;?/,
      "ThreeNightPlanLoaderProps must include isExiting prop",
    );
    assert.match(
      threeNightLoaderCode,
      /isExiting\s*\?\s*"opacity-0\s+pointer-events-none"\s*:\s*"opacity-100/,
      "ThreeNightPlanLoader must apply opacity-0 pointer-events-none when isExiting is true",
    );

    // routes/index.tsx passes isExiting to loaders
    assert.match(
      routesCode,
      /<KitchenPrepLoader[\s\S]*?isExiting=\{(?:genFlow\.)?loaderExiting\}/,
      "routes/index.tsx must pass isExiting={loaderExiting} to KitchenPrepLoader",
    );
    assert.match(
      routesCode,
      /<ThreeNightPlanLoader[\s\S]*?isExiting=\{(?:planFlow\.)?fridgePlanLoaderExiting\}/,
      "routes/index.tsx must pass isExiting={fridgePlanLoaderExiting} to ThreeNightPlanLoader",
    );

    // Cross-fade timeout handoff in handleGenerateDish
    assert.match(
      routesCode,
      /setLoaderExiting\(true\);[\s\S]*?setTimeout\(\(\)\s*=>\s*\{[\s\S]*?setLoading\(false\);\s*setLoaderExiting\(false\);[\s\S]*?\},\s*300\);/,
      "handleGenerateDish must execute 300ms cross-fade timeout handoff",
    );
  });

  test("5. Tactile Feedback Polish & Haptic Triggers", async () => {
    assert.ok(fs.existsSync(hapticsPath), "haptics.ts must exist");
    const hapticsCode = fs.readFileSync(hapticsPath, "utf-8");
    const routesCode = readRoutesBundle();
    const preflightCode = fs.readFileSync(preflightModalPath, "utf-8");

    // triggerSuccessHaptic exported and callable
    assert.match(
      hapticsCode,
      /export\s+async\s+function\s+triggerSuccessHaptic\(\)/,
      "haptics.ts must export triggerSuccessHaptic function",
    );
    assert.strictEqual(
      typeof triggerSuccessHaptic,
      "function",
      "triggerSuccessHaptic must be a function",
    );
    assert.strictEqual(
      typeof triggerLightHaptic,
      "function",
      "triggerLightHaptic must be a function",
    );
    assert.strictEqual(
      typeof triggerMediumHaptic,
      "function",
      "triggerMediumHaptic must be a function",
    );

    // triggerSuccessHaptic called on start cooking and cook again
    assert.match(
      routesCode,
      /handleStartCooking[\s\S]*?triggerSuccessHaptic\(\)/,
      "handleStartCooking must fire triggerSuccessHaptic()",
    );
    assert.match(
      routesCode,
      /handleStartRescueCooking[\s\S]*?triggerSuccessHaptic\(\)/,
      "handleStartRescueCooking must fire triggerSuccessHaptic()",
    );
    assert.match(
      routesCode,
      /handleCookAgain[\s\S]*?triggerSuccessHaptic\(\)/,
      "handleCookAgain must fire triggerSuccessHaptic()",
    );
    assert.match(
      routesCode,
      /onConfirmStartCooking[\s\S]*?triggerSuccessHaptic\(\)/,
      "PantryPreflightModal onConfirmStartCooking must fire triggerSuccessHaptic()",
    );

    // triggerLightHaptic called on tier switch
    assert.match(
      routesCode,
      /handleSelectTier[\s\S]*?triggerLightHaptic\(\)/,
      "handleSelectTier must fire triggerLightHaptic()",
    );
    assert.match(
      routesCode,
      /onSwitchTier=\{[\s\S]*?triggerLightHaptic\(\)/,
      "CookingMode onSwitchTier prop must fire triggerLightHaptic()",
    );

    // Active scale [0.98] tactile scaling across primary and navigation buttons
    assert.match(
      routesCode,
      /(?:Next:\s*Choose\s*Vibe|t\.wizard\.nextChooseVibe)[\s\S]*?active:scale-\[0\.98\]|active:scale-\[0\.98\][\s\S]*?(?:Next:\s*Choose\s*Vibe|t\.wizard\.nextChooseVibe)/,
      "Wizard Step 1 Next button must have active:scale-[0.98] tactile press scaling",
    );
    assert.match(
      routesCode,
      /(?:Get\s*Dinner\s*Plan|t\.wizard\.getDinnerPlan)[\s\S]*?active:scale-\[0\.98\]|active:scale-\[0\.98\][\s\S]*?(?:Get\s*Dinner\s*Plan|t\.wizard\.getDinnerPlan)/,
      "Wizard Step 2 Get Dinner Plan button must have active:scale-[0.98] tactile press scaling",
    );
    assert.match(
      routesCode,
      /(?:Start\s*Cooking|t\.wizard\.startCooking)[\s\S]*?active:scale-\[0\.98\]|active:scale-\[0\.98\][\s\S]*?(?:Start\s*Cooking|t\.wizard\.startCooking)/,
      "Step 3 Start Cooking button must have active:scale-[0.98] tactile press scaling",
    );
    assert.match(
      preflightCode,
      /(?:Confirm & Start Cooking|\{t\.preflight\.confirmAndStart\})[\s\S]*?active:scale-\[0\.98\]|active:scale-\[0\.98\][\s\S]*?(?:Confirm & Start Cooking|\{t\.preflight\.confirmAndStart\})/,
      "PantryPreflightModal Confirm & Start Cooking CTA must have active:scale-[0.98] tactile press scaling",
    );

    // HeroRecipeCard tier selector buttons have active:scale-[0.98]
    assert.ok(fs.existsSync(heroRecipeCardPath), "HeroRecipeCard.tsx must exist");
    const heroCardCode = fs.readFileSync(heroRecipeCardPath, "utf-8");
    assert.match(
      heroCardCode,
      /onSelectTier\(tierKey\)[\s\S]*?active:scale-\[0\.98\]/,
      "HeroRecipeCard tier buttons must have active:scale-[0.98] tactile press scaling",
    );

    // ConceptTiersScreen primary Start Cooking & shuffle buttons have active:scale-[0.98]
    assert.ok(fs.existsSync(conceptTiersScreenPath), "ConceptTiersScreen.tsx must exist");
    const conceptTiersCode = fs.readFileSync(conceptTiersScreenPath, "utf-8");
    assert.match(
      conceptTiersCode,
      /onStartCooking\(effectiveTierId\)[\s\S]*?active:scale-\[0\.98\]/,
      "ConceptTiersScreen Start Cooking button must have active:scale-[0.98] tactile press scaling",
    );
  });

  test("6. Runtime Haptic Execution & Fallback Resilience", async () => {
    // Verify haptic functions execute cleanly in headless / non-native environment without throwing
    await assert.doesNotReject(async () => {
      await triggerLightHaptic();
      await triggerMediumHaptic();
      await triggerSuccessHaptic();
    }, "Haptics triggers must never reject or throw even without native hardware vibration motors");

    // Simulate browser navigator.vibrate fallback
    const vibrateCalls: Array<number | number[]> = [];
    const hadWindow = "window" in globalThis;
    const origVibrate = (globalThis.navigator as any)?.vibrate;

    try {
      (globalThis as any).window = globalThis;
      Object.defineProperty(globalThis.navigator, "vibrate", {
        value: (pattern: number | number[]) => {
          vibrateCalls.push(pattern);
          return true;
        },
        configurable: true,
        writable: true,
      });

      await triggerLightHaptic();
      await triggerMediumHaptic();
      await triggerSuccessHaptic();

      // Ensure vibration calls are recorded for all haptic triggers
      assert.ok(
        vibrateCalls.length >= 3,
        "navigator.vibrate fallback must receive calls for all haptic triggers",
      );
      assert.ok(vibrateCalls[0] !== undefined, "Light haptic must trigger vibration");
      assert.ok(vibrateCalls[1] !== undefined, "Medium haptic must trigger vibration");
      assert.ok(vibrateCalls[2] !== undefined, "Success haptic must trigger vibration");
    } finally {
      if (!hadWindow) {
        delete (globalThis as any).window;
      }
      if (origVibrate) {
        Object.defineProperty(globalThis.navigator, "vibrate", {
          value: origVibrate,
          configurable: true,
          writable: true,
        });
      } else {
        delete (globalThis.navigator as any).vibrate;
      }
    }
  });
});
