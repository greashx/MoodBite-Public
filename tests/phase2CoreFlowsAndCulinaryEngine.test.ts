import test, { describe } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { validateSingleVesselCompliance } from "@/services/recipeService";
import type { DishConcept } from "@/lib/moodbite/types";

const rootDir = process.cwd();

function readModuleBundle(relPaths: string[]): string {
  const contents: string[] = [];
  for (const rel of relPaths) {
    const full = path.join(rootDir, rel);
    if (!fs.existsSync(full)) continue;
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      for (const file of fs.readdirSync(full).sort()) {
        if (file.endsWith(".ts") || file.endsWith(".tsx")) {
          contents.push(fs.readFileSync(path.join(full, file), "utf8"));
        }
      }
    } else {
      contents.push(fs.readFileSync(full, "utf8"));
    }
  }
  return contents.join("\n");
}

function readCookingBundle(): string {
  return readModuleBundle([
    "src/components/moodbite/CookingMode.tsx",
    "src/components/moodbite/cookingModeHelpers.tsx",
    "src/components/moodbite/cooking",
    "src/hooks/cooking",
  ]);
}

function readRoutesBundle(): string {
  return readModuleBundle([
    "src/routes/index.tsx",
    "src/components/moodbite/screens",
    "src/hooks/route",
  ]);
}

describe("Phase 2: Core Product Flow & Culinary Engine Fixes", () => {
  test("1. Post-cook pantry depletion & session retention between CookingMode.tsx and PostCookModal.tsx", () => {
    const cookingModeSrc = readCookingBundle();
    const postCookSrc = fs.readFileSync(
      path.join(rootDir, "src/components/moodbite/PostCookModal.tsx"),
      "utf8",
    );

    // CookingMode must NOT wipe LocalRepository.clearActiveCookSession() right before onComplete(metrics)
    const normalizedSrc = cookingModeSrc.replace(/\r\n/g, "\n");
    assert.ok(
      normalizedSrc.includes("recordCookingComplete(") &&
        normalizedSrc.includes("onComplete(metrics);"),
      "CookingMode.tsx must record telemetry and pass metrics to onComplete",
    );
    assert.strictEqual(
      /clearActiveCookSession\(\)[\s\S]{0,120}onComplete\(metrics\)/.test(normalizedSrc),
      false,
      "CookingMode.tsx must preserve LocalRepository activeCookSession until PostCookModal completes",
    );

    // PostCookModal must support both session-based completion and direct pantry deduction fallback
    assert.ok(
      postCookSrc.includes("LocalRepository.recordSessionComplete") &&
        postCookSrc.includes("LocalRepository.deductFromActivePantry"),
      "PostCookModal.tsx must invoke recordSessionComplete and fall back to deductFromActivePantry",
    );
  });

  test("2. Cooking streak & cookbook history state updates on cook completion in src/routes/index.tsx", () => {
    const indexSrc = readRoutesBundle();
    assert.ok(
      indexSrc.includes("recordCookStreakOutcome") &&
        indexSrc.includes("setStreak(outcome.state)") &&
        indexSrc.includes("setHistory(getCookingHistory())"),
      "src/routes/index.tsx must update cooking streak and cookbook history when PostCookModal finishes",
    );
  });

  test("3. Step 3 Start Cooking preflight gate & single-callback invocation in DinnerRescueModal", () => {
    const indexSrc = readRoutesBundle();
    const rescueModalSrc = fs.readFileSync(
      path.join(rootDir, "src/components/moodbite/DinnerRescueModal.tsx"),
      "utf8",
    );

    // Step 3 handleStartCooking checks preflight checklist and hardGateStatus before entering cooking
    assert.ok(
      indexSrc.includes(
        "const checklist = getPreflightChecklist(currentDish, tierId, pantryItems)",
      ) &&
        indexSrc.includes("checklist.missingRequired.length > 0") &&
        indexSrc.includes("setPreflightOpen(true)"),
      "handleStartCooking in src/routes/index.tsx must open PantryPreflightModal when missing required ingredients or allergen hazards exist",
    );

    // DinnerRescueModal uses else-if so onStartCooking and onSelectRescueDish are never both invoked
    assert.ok(
      rescueModalSrc.includes("if (onStartCooking) {") &&
        rescueModalSrc.includes("} else if (onSelectRescueDish) {"),
      "DinnerRescueModal.tsx must not invoke both onStartCooking and onSelectRescueDish sequentially",
    );
  });

  test("4. Equipment constraint rewriting in Air Fryer mode prevents doubled phrases and leftover skillet references", () => {
    const mockTier: import("@/lib/moodbite/types").TierData = {
      id: "lazy",
      title: "Lazy Air Fryer",
      badge: "Lazy",
      description: "Crisp chicken with garlic spinach",
      keyTechnique: "Air Fry",
      timeEstimate: "15m",
      timeMinutes: 15,
      equipment: ["Air Fryer"],
      ingredients: [
        { name: "Chicken Breast", amount: "250g", status: "HAVE", substitutes: [] },
        { name: "Spinach", amount: "150g", status: "HAVE", substitutes: [] },
      ],
      steps: [
        {
          stepNumber: 1,
          instruction:
            "Heat 1/2 tbsp olive oil in a large skillet over medium-high heat in air fryer. Add the 150g Spinach to the skillet. Remove spinach from skillet and Return the skillet to medium-low heat.",
          timerSeconds: 300,
        },
      ],
    };

    const result = validateSingleVesselCompliance(mockTier, ["Air Fryer"], "lazy");
    const stepText = result.adaptedTier.steps[0]?.instruction || "";

    assert.ok(
      !stepText.toLowerCase().includes("in the air fryer basket at 180°c (360°f) in air fryer") &&
        !stepText.toLowerCase().includes("in air fryer in air fryer"),
      `Must not produce doubled 'in the air fryer basket ... in air fryer' phrase. Got: ${stepText}`,
    );
    assert.ok(
      !stepText.toLowerCase().includes("skillet"),
      `Must rewrite all remaining skillet references when only Air Fryer is selected. Got: ${stepText}`,
    );
  });

  test("5. CookingMode safety gate card strips duplicate prefix and hides meat-thermometer prompt on sanitation gates", () => {
    const cookingModeSrc = readCookingBundle();

    assert.ok(
      /\.replace\(\s*\/\^Food Safety Gate:\\s\*\/i,\s*""\s*,?\s*\)/.test(cookingModeSrc),
      "CookingMode.tsx must strip duplicate 'Food Safety Gate:' prefix from step.safetyGate.ruleTitle",
    );
    assert.ok(
      cookingModeSrc.includes("step.safetyGate.targetCelsius") &&
        cookingModeSrc.includes("Sanitation Confirmed: Clean Utensils & Surfaces"),
      "CookingMode.tsx must render sanitation-specific confirmation instead of meat thermometer probe prompts on tool sanitation gates",
    );
  });

  test("6. LocalRepository serializes concurrent CookSession events and attaches pantrySnapshotId without clobbering progress", async () => {
    const { LocalRepository } = await import("@/services/localRepository");
    const { createInitialCookSession } = await import("@/lib/moodbite/cookSessionEngine");

    await LocalRepository.clearActiveCookSession();
    const initial = createInitialCookSession({
      id: "session_race_test",
      currentState: "COOKING",
      currentStepId: "step_1",
      completedStepIds: [],
    });
    await LocalRepository.saveCookSession(initial);

    // Fire two concurrent appendCookEvent calls plus attachPantrySnapshotToSession without awaiting in between
    const p1 = LocalRepository.appendCookEvent(initial.id, {
      type: "STEP_COMPLETED",
      stepId: "step_1",
      at: new Date().toISOString(),
    });
    const p2 = LocalRepository.appendCookEvent(initial.id, {
      type: "STEP_ADVANCED",
      fromStepId: "step_1",
      toStepId: "step_2",
      at: new Date().toISOString(),
    });
    const p3 = LocalRepository.attachPantrySnapshotToSession(initial.id, "snap_verified_123");

    await Promise.all([p1, p2, p3]);

    const finalSession = await LocalRepository.getActiveCookSession();
    assert.ok(finalSession, "Active cook session must exist after concurrent updates");
    assert.strictEqual(finalSession.id, "session_race_test");
    assert.strictEqual(finalSession.pantrySnapshotId, "snap_verified_123");
    assert.strictEqual(finalSession.currentStepId, "step_2");
    assert.ok(
      finalSession.completedStepIds.includes("step_1"),
      "completedStepIds must preserve step_1 after concurrent STEP_ADVANCED and attachPantrySnapshotToSession",
    );
    assert.strictEqual(
      finalSession.eventLog.length,
      2,
      "Both STEP_COMPLETED and STEP_ADVANCED events must be preserved in eventLog",
    );

    await LocalRepository.clearActiveCookSession();
    assert.strictEqual(LocalRepository.getActiveCookSessionSync(), null);
  });
});
