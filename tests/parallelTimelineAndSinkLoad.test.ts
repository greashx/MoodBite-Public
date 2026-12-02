import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import {
  compileParallelTierTimeline,
  computeSinkLoadContract,
  applyShearsOnlyMode,
  enrichDishWithParallelismAndSinkLoad,
} from "../src/lib/moodbite/parallelTimelineEngine";
import {
  createInitialCookSession,
  cookSessionReducer,
} from "../src/lib/moodbite/cookSessionEngine";
import {
  syncLiveCookNotification,
  clearLiveCookNotification,
  subscribeToLockScreenKitchenActions,
  stripNotificationMarkdown,
} from "../src/lib/native/liveCookNotification";
import type { DishConcept, TierData } from "../src/lib/moodbite/types";

console.log(
  "=== Running Phase 3: Dead-Time Parallelism, Sink-Load & Android Live Controls Tests ===",
);

function makeMockTier(overrides: Partial<TierData> = {}): TierData {
  return {
    id: "basic",
    title: "Garlic Chicken & Parsley Skillet",
    badge: "Balanced",
    description: "Seared chicken simmered in broth and finished with fresh parsley.",
    timeMinutes: 24,
    timeEstimate: "24 min",
    equipment: ["Large Skillet"],
    keyTechnique: "Pan Sear & Simmer",
    ingredients: [
      { name: "Chicken Breast", amount: "400g", status: "HAVE", substitutes: [] },
      { name: "Garlic", amount: "3 cloves", status: "HAVE", substitutes: [] },
      { name: "Onion", amount: "1 medium", status: "HAVE", substitutes: [] },
      { name: "Parsley", amount: "1 bunch", status: "HAVE", substitutes: [] },
      { name: "Lemon", amount: "1", status: "HAVE", substitutes: [] },
    ],
    steps: [
      {
        stepNumber: 1,
        instruction: "Dice onion and mince garlic on a cutting board.",
        timerSeconds: 90,
      },
      {
        stepNumber: 2,
        instruction: "Sear chicken breast with onion and garlic in skillet over medium-high heat.",
        timerSeconds: 180,
      },
      {
        stepNumber: 3,
        instruction: "Pour in water and simmer covered undisturbed until tender.",
        timerSeconds: 360,
      },
      {
        stepNumber: 4,
        instruction: "Finely chop parsley and zest lemon.",
        timerSeconds: 60,
      },
      {
        stepNumber: 5,
        instruction: "Stir parsley and lemon zest into the pan and serve hot.",
        timerSeconds: 30,
      },
    ],
    ...overrides,
  };
}

// 1. Dead-Time Parallelism Compiler & Strict DAG Ingredient Causality Guard
{
  const compiled = compileParallelTierTimeline(makeMockTier());
  const simmerStep = compiled.steps[2];
  assert.ok(simmerStep, "Step 3 simmer step must exist");
  assert.ok(
    Array.isArray(simmerStep.whileWaitingTasks) && simmerStep.whileWaitingTasks.length > 0,
    "Passive 360s simmer step must receive inline whileWaitingTasks",
  );

  // Parsley & Lemon are consumed strictly AFTER Step 3 (in Step 5), so Step 4 prep SHOULD fold into Step 3
  const combinedTasksText = simmerStep.whileWaitingTasks
    .map((t) => t.instruction.toLowerCase())
    .join(" | ");
  assert.ok(
    combinedTasksText.includes("parsley") || combinedTasksText.includes("lemon"),
    `Downstream finishing prep (parsley/lemon) should fold into passive simmer window, got: ${combinedTasksText}`,
  );

  // CRITICAL CAUSALITY CHECK: Onion & Garlic were ALREADY consumed in Step 2!
  // Their prep (Step 1) must NEVER be deferred into Step 3's whileWaitingTasks!
  assert.ok(
    !combinedTasksText.includes("dice onion") && !combinedTasksText.includes("mince garlic"),
    `Ingredient causality violated: prep for already-consumed onion/garlic must NEVER be scheduled during Step 3! Got: ${combinedTasksText}`,
  );

  assert.ok(
    typeof compiled.wallClockMinutes === "number" &&
      typeof compiled.activeHandsOnMinutes === "number" &&
      compiled.activeHandsOnMinutes < compiled.wallClockMinutes,
    `Expected activeHandsOnMinutes (${compiled.activeHandsOnMinutes}) < wallClockMinutes (${compiled.wallClockMinutes})`,
  );
  console.log(
    "  ✓ 1. Dead-Time Parallelism compiler folds downstream prep & strictly enforces DAG ingredient causality",
  );
}

// 2. Honest Sink-Load Cleanup Contracts
{
  const onePanNoDrain = computeSinkLoadContract({
    ...makeMockTier({ id: "lazy" }),
    equipment: ["Skillet"],
    steps: [
      {
        stepNumber: 1,
        instruction: "Simmer pasta directly in skillet without draining (one-pot method).",
        timerSeconds: 480,
      },
    ],
  });
  assert.strictEqual(onePanNoDrain.vessels, 1);
  assert.strictEqual(onePanNoDrain.colanderRequired, false);
  assert.strictEqual(onePanNoDrain.cuttingBoardRequired, false);
  assert.strictEqual(onePanNoDrain.summaryBadge, "1 Pan • 0 Boards (Shears)");

  const twoPotPasta = computeSinkLoadContract({
    ...makeMockTier({ id: "chef" }),
    equipment: ["Large Skillet", "Saucepan"],
    steps: [
      {
        stepNumber: 1,
        instruction:
          "Finely dice shallots on a cutting board. Boil pasta in a separate pot of salted water, then drain the pasta in a colander.",
        timerSeconds: 540,
      },
    ],
  });
  assert.ok(
    twoPotPasta.vessels >= 2,
    `Expected >=2 vessels for multi-pot chef tier, got ${twoPotPasta.vessels}`,
  );
  assert.strictEqual(twoPotPasta.colanderRequired, true);
  assert.strictEqual(twoPotPasta.cuttingBoardRequired, true);
  assert.ok(
    twoPotPasta.summaryBadge.includes("1 Board") && twoPotPasta.summaryBadge.includes("1 Colander"),
  );
  console.log(
    "  ✓ 2. Honest Sink-Load Cleanup Contract accurately counts vessels, cutting board, and colander",
  );
}

// 3. No Cutting Board ("Shears Mode") Lazy Tier Rewrite
{
  const baseDish: DishConcept = {
    id: "dish_shears_test",
    title: "Quick Garlic Spinach Skillet",
    subtitle: "Weeknight 1-pan skillet",
    shortDescription: "Quick weeknight dinner",
    keyFlavorAnchor: "Garlic & Lemon",
    archetype: "pan-sear",
    cuisineTag: "Mediterranean",
    vibeTags: ["Cozy"],
    estimatedBaseMinutes: 15,
    servings: 2,
    missingAccents: [],
    isHydrated: true,
    tiers: {
      lazy: makeMockTier({
        id: "lazy",
        steps: [
          {
            stepNumber: 1,
            instruction:
              "Mince garlic and roughly chop spinach on a cutting board, then cut chicken breast into cubes.",
            timerSeconds: 120,
          },
          {
            stepNumber: 2,
            instruction: "Saute everything in one pan over medium-high heat until cooked through.",
            timerSeconds: 360,
          },
        ],
      }),
      basic: makeMockTier({ id: "basic" }),
      chef: makeMockTier({ id: "chef" }),
    },
  };

  const shearsDish = enrichDishWithParallelismAndSinkLoad(baseDish, { shearsOnlyMode: true });
  const lazyTier = shearsDish.tiers.lazy;
  assert.strictEqual(
    lazyTier.sinkLoad?.cuttingBoardRequired,
    false,
    "Shears mode must eliminate cutting board in Lazy tier",
  );
  assert.strictEqual(lazyTier.sinkLoad?.shearsFriendly, true);
  assert.strictEqual(lazyTier.sinkLoad?.summaryBadge, "1 Pan • 0 Boards (Shears)");
  assert.ok(
    lazyTier.steps[0]!.instruction.toLowerCase().includes("kitchen shears") &&
      lazyTier.steps[0]!.instruction.toLowerCase().includes("smash"),
    `Expected garlic smash & kitchen shears rewrite, got: ${lazyTier.steps[0]!.instruction}`,
  );
  console.log(
    "  ✓ 3. Shears-Only Mode rewrites Lazy tier to 0 Cutting Boards ('1 Pan • 0 Boards (Shears)')",
  );
}

// 4. Concurrent Multi-Timer State Machine in cookSessionReducer
{
  let session = createInitialCookSession({ currentState: "COOKING", activeTier: "basic" });
  session = cookSessionReducer(session, {
    type: "TIMER_STARTED",
    timerId: "timer_step_1",
    label: "Step 1 Simmer",
    seconds: 300,
    at: new Date().toISOString(),
  });
  session = cookSessionReducer(session, {
    type: "TIMER_STARTED",
    timerId: "timer_step_2",
    label: "Step 2 Sear",
    seconds: 180,
    at: new Date().toISOString(),
  });

  assert.strictEqual(session.timers.length, 2, "Must track 2 concurrent timers simultaneously");
  assert.ok(
    session.timers.every((t) => t.isRunning),
    "Both concurrent timers must be running",
  );

  session = cookSessionReducer(session, {
    type: "TIMER_TICK",
    timerId: "timer_step_1",
    remainingSeconds: 245,
  });
  session = cookSessionReducer(session, {
    type: "TIMER_PAUSED",
    timerId: "timer_step_2",
  });

  const t1 = session.timers.find((t) => t.id === "timer_step_1");
  const t2 = session.timers.find((t) => t.id === "timer_step_2");
  assert.strictEqual(t1?.remainingSeconds, 245);
  assert.strictEqual(t1?.isRunning, true);
  assert.strictEqual(t2?.remainingSeconds, 180);
  assert.strictEqual(t2?.isRunning, false);
  console.log(
    "  ✓ 4. Concurrent multi-timer reducer tracks independent parallel countdowns without clobbering",
  );
}

// 5. Android Native Live Lock-Screen Plugin, Service, Manifest & Safe Non-Native Fallback
await (async () => {
  const servicePath = path.resolve(
    process.cwd(),
    "android/app/src/main/java/com/moodbite/app/KitchenLiveService.java",
  );
  const pluginPath = path.resolve(
    process.cwd(),
    "android/app/src/main/java/com/moodbite/app/KitchenLivePlugin.java",
  );
  const mainActPath = path.resolve(
    process.cwd(),
    "android/app/src/main/java/com/moodbite/app/MainActivity.java",
  );
  const manifestPath = path.resolve(process.cwd(), "android/app/src/main/AndroidManifest.xml");

  assert.ok(fs.existsSync(servicePath), "KitchenLiveService.java must exist");
  assert.ok(fs.existsSync(pluginPath), "KitchenLivePlugin.java must exist");

  const serviceSrc = fs.readFileSync(servicePath, "utf-8");
  assert.ok(
    serviceSrc.includes("setUsesChronometer(true)") &&
      serviceSrc.includes("setChronometerCountDown(true)"),
    "KitchenLiveService must configure native countdown chronometer",
  );
  assert.ok(
    serviceSrc.includes("ACTION_CMD_NEXT") && serviceSrc.includes("ACTION_CMD_TOGGLE_TIMER"),
    "KitchenLiveService must expose wet-hands lock-screen actions",
  );
  assert.ok(
    serviceSrc.includes("R.drawable.ic_stat_moodbite") &&
      fs.existsSync(
        path.resolve(process.cwd(), "android/app/src/main/res/drawable/ic_stat_moodbite.xml"),
      ),
    "KitchenLiveService must use monochrome vector R.drawable.ic_stat_moodbite small icon",
  );
  assert.ok(
    serviceSrc.includes("formatMarkdownBold") && serviceSrc.includes("StyleSpan(Typeface.BOLD)"),
    "KitchenLiveService must format **bold** tokens as native StyleSpan(Typeface.BOLD) without visible asterisks",
  );
  assert.strictEqual(
    stripNotificationMarkdown(
      "Pat **Chicken Breast** completely dry. Get a hard sear on **300g Chicken Breast** in **1 tbsp Cooking Oil**.",
    ),
    "Pat Chicken Breast completely dry. Get a hard sear on 300g Chicken Breast in 1 tbsp Cooking Oil.",
    "stripNotificationMarkdown must strip double asterisks cleanly",
  );

  const mainActSrc = fs.readFileSync(mainActPath, "utf-8");
  assert.ok(
    mainActSrc.includes("registerPlugin(KitchenLivePlugin.class)"),
    "MainActivity.java must register KitchenLivePlugin",
  );

  const manifestSrc = fs.readFileSync(manifestPath, "utf-8");
  assert.ok(
    manifestSrc.includes('android:name=".KitchenLiveService"') &&
      manifestSrc.includes("FOREGROUND_SERVICE_SPECIAL_USE"),
    "AndroidManifest.xml must declare KitchenLiveService and FOREGROUND_SERVICE_SPECIAL_USE",
  );

  // Verify non-native SSR/Node bridge calls safely no-op without throwing
  await syncLiveCookNotification({
    dishTitle: "Test Skillet",
    stepNumber: 1,
    totalSteps: 4,
    instruction: "Sear chicken until golden.",
    remainingSeconds: 180,
    isRunning: true,
  });
  const unsub = subscribeToLockScreenKitchenActions(() => {});
  unsub();
  await clearLiveCookNotification();

  console.log(
    "  ✓ 5. Native Android KitchenLiveService, Capacitor plugin registration, Manifest & Web fallback verified",
  );
})();

console.log(
  "=== All Phase 3 Dead-Time Parallelism, Sink-Load & Android Live Controls Tests Passed! ===",
);
process.exit(0);
