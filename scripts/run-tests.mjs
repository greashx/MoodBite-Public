import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import fs from "node:fs";
import os from "node:os";

const DEFAULT_TEST_FILES = [
  "tests/operationalMatrix.test.ts",
  "tests/adaptiveEngine.test.ts",
  "tests/nativeIntegration.test.ts",
  "tests/tierCardsHeight.test.ts",
  "tests/testGenerateApi.ts",
  "tests/culinarySafetyMatrix.test.ts",
  "tests/phase1CompetitiveWedge.test.ts",
  "tests/kitchenVoice.test.ts",
  "tests/normalizationAndDietaryBlocks.test.ts",
  "tests/fridgePlan.test.ts",
  "tests/goldenFixtureReliability.test.ts",
  "tests/dinnerRescueWedge.test.ts",
  "tests/dynamicDepletionPlan.test.ts",
  "tests/tierReconstruction.test.ts",
  "tests/emptyPantryBlock.test.ts",
  "tests/vibeTaxonomy.test.ts",
  "tests/amountEditorBanner.test.ts",
  "tests/recipeEngineRevamp.test.ts",
  "tests/chefTierAndJITHydration.test.ts",
  "tests/mobileUiUxRevamp.test.ts",
  "tests/cookingModeStepResolution.test.ts",
  "tests/p0SafetyAndStability.test.ts",
  "tests/culinaryPhysicsAndNutrition.test.ts",
  "tests/offlineIntelligenceAndArchetypes.test.ts",
  "tests/visualTransitionsAndWizardPolish.test.ts",
  "tests/mobileErgonomicsAndKitchenPrecision.test.ts",
  "tests/offlineRevampQuality.test.ts",
  "tests/mobileAuditImprovements.test.ts",
  "tests/multiNightPlanQuality.test.ts",
  "tests/pantryInventoryQuality.test.ts",
  "tests/vibeTuningAndSingleVesselQuality.test.ts",
  "tests/phase1SecurityAndBuildHygiene.test.ts",
  "tests/phase2CoreFlowsAndCulinaryEngine.test.ts",
  "tests/phase3StoreComplianceAndPrivacy.test.ts",
  "tests/phase4MobileUxAndResilience.test.ts",
  "tests/phase5AndroidNativeAndBranding.test.ts",
  "tests/localization.test.ts",
  "tests/perishabilityAndWasteLedger.test.ts",
  "tests/rolloverMorphSafety.test.ts",
  "tests/parallelTimelineAndSinkLoad.test.ts",
  "tests/householdSyncAndVote.test.ts",
  "tests/vectorDagEngine.test.ts",
  "tests/offlineRecipe20Combos.test.ts",
  "tests/adversarialDinnerRescueSafety.test.ts",
  "tests/adversarialDinnerRescueStress.test.ts",
  "tests/adversarialHarness.test.ts",
  "tests/allergenSmartSubstitutes.test.ts",
  "tests/challengerM1It3EmpiricalStress.test.ts",
  "tests/challengerM1It4DeepStress.test.ts",
  "tests/challengerM1It4EmpiricalStress.test.ts",
  "tests/darkModeAndDisplaySettings.test.ts",
  "tests/dinnerRescueAdversarialTier5.test.ts",
  "tests/dinnerRescueEngineStress.test.ts",
  "tests/kitchenSosFirstAidQuality.test.ts",
  "tests/quickPantryInput.test.ts",
  "tests/stepInstructionFormatting.test.ts",
  "tests/urlNavigation.test.ts",
  "tests/wave2ReliabilityAndA11y.test.ts",
  "tests/wave5ResilienceAndLocalization.test.ts",
  "tests/wave6ResilienceAndVoice.test.ts",
  "tests/offlinePreferenceWiringAndRollover.test.ts",
  "tests/unifiedCulinaryRegistry.test.ts",
  "tests/beamSearchAndMotifs.test.ts",
  "tests/multilingualAstRealizer.test.ts",
  "tests/offlineHistoryRemix.test.ts",
  "tests/localNanoPolisher.test.ts",
  "tests/byokAiSettings.test.ts",
];

if (!isMainThread) {
  const { ViteNodeRunner } = await import("vite-node/client");
  const { file, root, base } = workerData;

  let reqId = 0;
  const pending = new Map();

  parentPort.unref();

  parentPort.on("message", (msg) => {
    const handler = pending.get(msg.id);
    if (handler) {
      pending.delete(msg.id);
      if (pending.size === 0) parentPort.unref();
      if (msg.error) handler.reject(new Error(msg.error));
      else handler.resolve(msg.result);
    }
  });

  function callServer(method, args) {
    const id = ++reqId;
    if (pending.size === 0) parentPort.ref();
    return new Promise((res, rej) => {
      pending.set(id, { resolve: res, reject: rej });
      parentPort.postMessage({ id, method, args });
    });
  }

  const runner = new ViteNodeRunner({
    root,
    base,
    fetchModule(id) {
      return callServer("fetchModule", [id]);
    },
    resolveId(id, importer) {
      return callServer("resolveId", [id, importer]);
    },
  });

  await runner.executeId("/@vite/env");
  await runner.executeFile(resolve(root, file));
} else {
  const startTime = Date.now();
  const { createServer, loadEnv, version } = await import("vite");
  const { ViteNodeServer } = await import("vite-node/server");

  const isBench = process.argv.includes("--bench");
  if (process.argv.includes("--live")) {
    process.env.RUN_LIVE_LLM_TESTS = "true";
  }
  if (isBench) {
    process.env.RUN_BENCH_TESTS = "true";
  }
  const cliFiles = process.argv.slice(2).filter((arg) => !arg.startsWith("-"));
  const discoveredTestFiles = fs
    .readdirSync(resolve(process.cwd(), "tests"))
    .filter(
      (f) =>
        f.endsWith(".test.ts") &&
        (isBench || f !== "latencyBenchmark.test.ts") &&
        !DEFAULT_TEST_FILES.includes(`tests/${f}`),
    )
    .sort()
    .map((f) => `tests/${f}`);
  const filesToRun =
    cliFiles.length > 0 ? cliFiles : [...DEFAULT_TEST_FILES, ...discoveredTestFiles];

  const server = await createServer({
    logLevel: "error",
    server: { hmr: false, watch: null },
  });

  if (Number(version.split(".")[0]) < 6) {
    await server.pluginContainer.buildStart({});
  } else {
    await server.environments.client.pluginContainer.buildStart({});
  }

  const env = loadEnv(server.config.mode, server.config.envDir, "");
  for (const key in env) {
    process.env[key] ??= env[key];
  }

  const node = new ViteNodeServer(server);
  const root = server.config.root;
  const base = server.config.base;

  // Warm the shared transform cache for core heavy modules once before launching workers
  await Promise.all([
    node.fetchModule("/@vite/env"),
    node.fetchModule(resolve(root, "src/lib/moodbite/engine/index.ts")),
    node.fetchModule(resolve(root, "src/lib/moodbite/pantryPreflightEngine.ts")),
    node.fetchModule(resolve(root, "src/services/recipeService.ts")),
  ]).catch(() => {});

  const concurrency = isBench
    ? 1
    : Math.min(6, Math.max(2, os.cpus().length - 1), filesToRun.length);
  console.log(
    `[TestRunner] Running ${filesToRun.length} test suites across ${concurrency} isolated workers (shared Vite transform cache)...`,
  );

  let nextIdx = 0;
  let failed = 0;
  let passed = 0;
  const thisFile = fileURLToPath(import.meta.url);

  async function runOne(file) {
    const suiteStart = Date.now();
    return new Promise((res) => {
      const worker = new Worker(thisFile, {
        workerData: { file, root, base },
      });

      worker.on("message", async (msg) => {
        try {
          const result = await node[msg.method](...msg.args);
          worker.postMessage({ id: msg.id, result });
        } catch (err) {
          worker.postMessage({ id: msg.id, error: err?.message || String(err) });
        }
      });

      worker.on("error", (err) => {
        console.error(`  ✗ ${file} (worker error):`, err);
      });

      worker.on("exit", (code) => {
        const ms = Date.now() - suiteStart;
        if (code === 0) {
          passed++;
          console.log(`  ✓ ${file} (${ms}ms)`);
        } else {
          failed++;
          console.error(`  ✗ ${file} FAILED with exit code ${code} (${ms}ms)`);
        }
        res(code);
      });
    });
  }

  async function workerLoop() {
    while (nextIdx < filesToRun.length) {
      const file = filesToRun[nextIdx++];
      await runOne(file);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => workerLoop()));
  await server.close();

  const totalSec = ((Date.now() - startTime) / 1000).toFixed(2);
  console.log(
    `\n[TestRunner] Completed ${passed + failed} suites in ${totalSec}s (${passed} passed, ${failed} failed).`,
  );

  if (failed > 0) {
    process.exit(1);
  }
}
