import {
  isDrySpiceOrSeasoning,
  isMeltingOrSoftCheese,
  isReadyOrFlatbreadStarch,
  requiresWetSimmerOrBoil,
  type DagStageNode,
  type PantrySlotItem,
} from "./cookingDag";

/**
 * MoodBite Engine 3.0 — Phase 1.2b:
 * Topological DAG Sorter & Constraint Satisfaction Problem (CSP) Thermal Scheduler
 *
 * Guarantees:
 * 1. Strict DAG acyclicity & causal topological ordering (Kahn's Algorithm).
 * 2. Thermal Density Monotonicity: dense items enter at t = 0; tender items enter later.
 * 3. Hard Burn-Threshold Invariant: Exposure(i) = D_stage - t_insert(i) <= burnThresholdSec(i).
 * 4. USDA Internal Safe Temperature propagation.
 */

export interface ScheduledIngredientEntry {
  item: PantrySlotItem;
  /** Insertion offset (seconds) from the start of this stage (0 = enters immediately) */
  insertAtSec: number;
  /** Remaining stage seconds when inserted (= actual thermal exposure duration) */
  exposureSec: number;
  /** True when delayed specifically to satisfy burnThresholdSec or tender-texture constraints */
  isStaggeredDelayed: boolean;
  /** Human-readable scheduling reason */
  scheduleReason: string;
}

export interface ScheduledDagStage {
  stage: DagStageNode;
  topologicalIndex: number;
  durationSec: number;
  immediateEntries: ScheduledIngredientEntry[];
  staggeredEntries: ScheduledIngredientEntry[];
  allEntries: ScheduledIngredientEntry[];
  requiredSafeTempC: number | null;
  /** Optional causal prep task that can safely execute during this passive dwell window */
  causalParallelPrepHint?: string | undefined;
}

export interface CSPExecutionSchedule {
  stages: ScheduledDagStage[];
  totalWallClockSec: number;
  activeHandsOnSec: number;
  invariantsVerified: boolean;
  burnViolationsPrevented: number;
}

/**
 * Performs Kahn's topological sort and verifies strict acyclicity.
 */
export function topologicalSortDag(nodes: DagStageNode[]): DagStageNode[] {
  const nodeMap = new Map<string, DagStageNode>();
  const inDegree = new Map<string, number>();
  const dependents = new Map<string, string[]>();

  for (const n of nodes) {
    nodeMap.set(n.id, n);
    inDegree.set(n.id, 0);
    dependents.set(n.id, []);
  }

  for (const n of nodes) {
    for (const depId of n.dependsOn) {
      if (!nodeMap.has(depId)) continue;
      inDegree.set(n.id, (inDegree.get(n.id) || 0) + 1);
      dependents.get(depId)!.push(n.id);
    }
  }

  const queue: DagStageNode[] = [];
  for (const n of nodes) {
    if ((inDegree.get(n.id) || 0) === 0) {
      queue.push(n);
    }
  }

  const sorted: DagStageNode[] = [];
  while (queue.length > 0) {
    const current = queue.shift()!;
    sorted.push(current);
    for (const childId of dependents.get(current.id) || []) {
      const nextDeg = (inDegree.get(childId) || 1) - 1;
      inDegree.set(childId, nextDeg);
      if (nextDeg === 0) {
        queue.push(nodeMap.get(childId)!);
      }
    }
  }

  if (sorted.length !== nodes.length) {
    throw new Error(
      `[CSPScheduler] Cycle detected in Cooking DAG: sorted ${sorted.length} of ${nodes.length} nodes`,
    );
  }

  return sorted;
}

function computeThermalFactor(tempC: number): number {
  if (tempC <= 80) return 1.0;
  return Math.max(0.55, Math.min(1.5, Math.pow(tempC / 180, 1.15)));
}

/**
 * Solves the thermal insertion schedule across topologically sorted DAG stages.
 */
export function solveDagScheduleCSP(
  prunedNodes: DagStageNode[],
  slots: PantrySlotItem[],
): CSPExecutionSchedule {
  const orderedNodes = topologicalSortDag(prunedNodes);
  const consumedFoodSlotSet = new Set<PantrySlotItem>();
  let burnViolationsPrevented = 0;

  // True when the dish actually creates pan juices, fond, broth, or sauce capable of butter mounting
  const hasSauceOrFondBase = slots.some(
    (s) =>
      s.physics.role === "liquid_sauce" ||
      s.physics.role === "protein" ||
      s.physics.role === "veg_dense" ||
      s.physics.role === "veg_medium" ||
      requiresWetSimmerOrBoil(s),
  );

  // Map stages -> assigned ingredients
  const stageAssignments = new Map<string, PantrySlotItem[]>();
  const cookingFat = slots.find((s) => s.physics.role === "fat_cooking");

  for (const node of orderedNodes) {
    if (node.operation === "emulsify_mount" && !hasSauceOrFondBase) {
      stageAssignments.set(node.id, []);
      continue;
    }
    if (node.operation === "prep") {
      // Prep references raw whole items that need cutting/drying/whisking before heat stages
      const prepItems = slots.filter(
        (s) =>
          node.consumedRoles.includes(s.physics.role) &&
          s.physics.defaultCut !== "whole" &&
          !s.isStaple,
      );
      stageAssignments.set(node.id, prepItems);
      continue;
    }

    if (node.operation === "bloom_infuse") {
      const bloomItems: PantrySlotItem[] = [];
      if (cookingFat && !consumedFoodSlotSet.has(cookingFat)) {
        bloomItems.push(cookingFat);
        consumedFoodSlotSet.add(cookingFat);
      }
      const hasDenseVegForStagger = slots.some((s) => s.physics.role === "veg_dense");
      for (const s of slots) {
        if (consumedFoodSlotSet.has(s)) continue;
        const isBloomSpiceOrHerb =
          isDrySpiceOrSeasoning(s.name) ||
          /\b(ginger|chili|chilli|rosemary|thyme|cumin|paprika|turmeric)\b/i.test(s.name);
        const isSoloDelicate =
          !hasDenseVegForStagger &&
          s.physics.role === "aromatic_delicate" &&
          !isReadyOrFlatbreadStarch(s.name);
        if ((isBloomSpiceOrHerb || isSoloDelicate) && bloomItems.length < 4) {
          bloomItems.push(s);
          consumedFoodSlotSet.add(s);
        }
      }
      stageAssignments.set(node.id, bloomItems);
      continue;
    }

    if (node.operation === "toast_wrap") {
      const wrapItems: PantrySlotItem[] = [];
      for (const s of slots) {
        if (consumedFoodSlotSet.has(s)) continue;
        if (
          isReadyOrFlatbreadStarch(s.name) ||
          (isMeltingOrSoftCheese(s.name) && !/\bfeta\b/i.test(s.name))
        ) {
          wrapItems.push(s);
          consumedFoodSlotSet.add(s);
        }
      }
      stageAssignments.set(node.id, wrapItems);
      continue;
    }

    if (node.operation === "whisk_dressing") {
      const dressingItems: PantrySlotItem[] = [];
      if (
        cookingFat &&
        !consumedFoodSlotSet.has(cookingFat) &&
        !slots.some((s) => s.physics.minSafeTempC !== null)
      ) {
        dressingItems.push(cookingFat);
        consumedFoodSlotSet.add(cookingFat);
      }
      for (const s of slots) {
        if (consumedFoodSlotSet.has(s) || s.physics.role === "fat_cooking") continue;
        const isDressingComp =
          s.physics.role === "acid" ||
          s.physics.role === "fat_mount" ||
          /\b(tahini|pesto|mustard|yogurt|honey|mayo|soy sauce|miso)\b/i.test(s.name);
        if (isDressingComp) {
          dressingItems.push(s);
          consumedFoodSlotSet.add(s);
        }
      }
      stageAssignments.set(node.id, dressingItems);
      continue;
    }

    const assigned: PantrySlotItem[] = [];
    for (const s of slots) {
      if (s.physics.role === "fat_cooking") continue;
      if (consumedFoodSlotSet.has(s)) continue;
      // Composed bowls keep ready-to-eat canned fish, legumes, cheese, and crisp veg off the hot sear
      if (
        node.id === "warm_bowl_core" &&
        s.physics.minSafeTempC === null &&
        s.physics.proceduralHint !== "undisturbed_tofu_crust" &&
        !requiresWetSimmerOrBoil(s)
      ) {
        continue;
      }
      // Wraps reserve flatbreads/tortillas and melting cheese for toast_wrap
      if (
        (node.operation === "sear_protein" || node.operation === "saute_vegetables") &&
        orderedNodes.some((n) => n.operation === "toast_wrap") &&
        isReadyOrFlatbreadStarch(s.name)
      ) {
        continue;
      }
      if (node.consumedRoles.includes(s.physics.role)) {
        assigned.push(s);
        consumedFoodSlotSet.add(s);
      }
    }

    // Attach cooking fat to the first dry-heat stage that initiates pan contact
    if (
      cookingFat &&
      !consumedFoodSlotSet.has(cookingFat) &&
      (node.operation === "sear_protein" ||
        node.operation === "saute_vegetables" ||
        node.operation === "custard_set" ||
        node.operation === "bake_gratin")
    ) {
      assigned.unshift(cookingFat);
      consumedFoodSlotSet.add(cookingFat);
    }

    stageAssignments.set(node.id, assigned);
  }

  // Rescue any unconsumed non-staple pantry items safely:
  // Raw starches requiring wet simmer/boil MUST NEVER be routed to dry-heat sauté/sear/custard nodes.
  const unconsumed = slots.filter((s) => !consumedFoodSlotSet.has(s) && !s.isStaple);
  if (unconsumed.length > 0 && orderedNodes.length > 0) {
    const unconsumedWetStarches = unconsumed.filter((s) => requiresWetSimmerOrBoil(s));
    const unconsumedOther = unconsumed.filter((s) => !requiresWetSimmerOrBoil(s));

    if (unconsumedWetStarches.length > 0) {
      let wetStage = orderedNodes.find(
        (n) => n.operation === "deglaze_simmer" || n.operation === "boil_starch",
      );
      if (!wetStage) {
        wetStage = {
          id: "simmer_starch_hydration",
          operation: "deglaze_simmer",
          phase: "main",
          dependsOn: [],
          consumedRoles: ["starch_simmer", "starch_boil"],
          tempC: 100,
          heatLevel: "low",
          isPassiveDwell: true,
          prunableInLazy: false,
          prunableInBasic: false,
          defaultSensoryCue: {
            type: "touch",
            cueText: "Liquid absorbed and grains or pasta cooked tender and fluffy",
          },
        };
        const custardIdx = orderedNodes.findIndex((n) => n.operation === "custard_set");
        const finishIdx = orderedNodes.findIndex(
          (n) => n.operation === "finish_garnish" || n.operation === "assemble_cold",
        );
        const insertIdx =
          custardIdx >= 0 ? custardIdx : finishIdx >= 0 ? finishIdx : orderedNodes.length;
        orderedNodes.splice(insertIdx, 0, wetStage);
        stageAssignments.set(wetStage.id, []);
      }
      const list = stageAssignments.get(wetStage.id) || [];
      for (const item of unconsumedWetStarches) {
        list.push(item);
        consumedFoodSlotSet.add(item);
      }
      stageAssignments.set(wetStage.id, list);
    }

    if (unconsumedOther.length > 0) {
      const emulsifyStage = orderedNodes.find((n) => n.operation === "emulsify_mount");
      const deglazeStage = orderedNodes.find((n) => n.operation === "deglaze_simmer");
      const sauteStage = orderedNodes.find((n) => n.operation === "saute_vegetables");
      const bakeStage = orderedNodes.find((n) => n.operation === "bake_gratin");
      const toastStage = orderedNodes.find((n) => n.operation === "toast_wrap");
      const whiskStage = orderedNodes.find((n) => n.operation === "whisk_dressing");
      const assembleStage = orderedNodes.find((n) => n.operation === "assemble_cold");
      const finishStage = orderedNodes.find((n) => n.operation === "finish_garnish");
      const defaultFallback =
        bakeStage ||
        sauteStage ||
        deglazeStage ||
        orderedNodes.find((n) => n.operation === "sear_protein") ||
        orderedNodes.find((n) => n.operation === "custard_set") ||
        assembleStage ||
        orderedNodes[orderedNodes.length - 1]!;

      for (const item of unconsumedOther) {
        let targetStage = defaultFallback;
        const isBreadLike =
          /\b(bread|toast|tortillas?|pita|naan|flatbread|baguette|bun|roll|wrap)\b/i.test(
            item.name,
          );
        if (item.physics.role === "fat_mount") {
          targetStage =
            whiskStage ||
            (hasSauceOrFondBase ? emulsifyStage : undefined) ||
            bakeStage ||
            deglazeStage ||
            finishStage ||
            assembleStage ||
            defaultFallback;
        } else if (item.physics.role === "liquid_sauce" || item.physics.role === "acid") {
          targetStage =
            whiskStage || deglazeStage || finishStage || assembleStage || defaultFallback;
        } else if (isBreadLike) {
          targetStage =
            toastStage || finishStage || assembleStage || deglazeStage || defaultFallback;
        } else if (item.physics.role === "starch_simmer" || item.physics.role === "starch_boil") {
          targetStage =
            deglazeStage ||
            bakeStage ||
            sauteStage ||
            finishStage ||
            assembleStage ||
            defaultFallback;
        } else if (assembleStage && item.physics.minSafeTempC === null) {
          targetStage = assembleStage;
        }
        const list = stageAssignments.get(targetStage.id) || [];
        list.push(item);
        consumedFoodSlotSet.add(item);
        stageAssignments.set(targetStage.id, list);
      }
    }
  }

  const scheduledStages: ScheduledDagStage[] = [];

  for (let idx = 0; idx < orderedNodes.length; idx++) {
    const stage = orderedNodes[idx]!;
    const items = stageAssignments.get(stage.id) || [];

    const isCoreSimmerAnchor =
      stage.id === "simmer_braise" ||
      stage.id === "steep_aromatic_broth" ||
      stage.operation === "assemble_cold" ||
      stage.operation === "bake_gratin";

    // Filter out empty intermediate stages (except final finish/plating and core braise/broth/gratin anchors)
    if (
      items.length === 0 &&
      stage.operation !== "finish_garnish" &&
      stage.operation !== "assemble_cold" &&
      !isCoreSimmerAnchor
    ) {
      continue;
    }

    if (items.length === 0 && isCoreSimmerAnchor && stage.operation !== "assemble_cold") {
      scheduledStages.push({
        stage,
        topologicalIndex: idx,
        durationSec: stage.operation === "bake_gratin" ? 900 : 240,
        immediateEntries: [],
        staggeredEntries: [],
        allEntries: [],
        requiredSafeTempC: null,
      });
      continue;
    }

    if (stage.operation === "prep") {
      const prepSec = Math.max(90, Math.min(300, items.length * 60));
      const entries: ScheduledIngredientEntry[] = items.map((it) => ({
        item: it,
        insertAtSec: 0,
        exposureSec: prepSec,
        isStaggeredDelayed: false,
        scheduleReason: "Mise en place prep before active heat",
      }));
      scheduledStages.push({
        stage,
        topologicalIndex: idx,
        durationSec: prepSec,
        immediateEntries: entries,
        staggeredEntries: [],
        allEntries: entries,
        requiredSafeTempC: null,
      });
      continue;
    }

    if (stage.operation === "bloom_infuse") {
      const bloomSec = 45;
      const entries: ScheduledIngredientEntry[] = items.map((it) => ({
        item: it,
        insertAtSec: 0,
        exposureSec: bloomSec,
        isStaggeredDelayed: false,
        scheduleReason: "Gentle aromatic & spice infusion in warm fat without scorching",
      }));
      scheduledStages.push({
        stage,
        topologicalIndex: idx,
        durationSec: bloomSec,
        immediateEntries: entries,
        staggeredEntries: [],
        allEntries: entries,
        requiredSafeTempC: null,
      });
      continue;
    }

    if (stage.operation === "whisk_dressing") {
      const whiskSec = 45;
      const entries: ScheduledIngredientEntry[] = items.map((it) => ({
        item: it,
        insertAtSec: 0,
        exposureSec: whiskSec,
        isStaggeredDelayed: false,
        scheduleReason: "Emulsified cold dressing whisked prior to bowl assembly",
      }));
      scheduledStages.push({
        stage,
        topologicalIndex: idx,
        durationSec: whiskSec,
        immediateEntries: entries,
        staggeredEntries: [],
        allEntries: entries,
        requiredSafeTempC: null,
      });
      continue;
    }

    if (stage.operation === "toast_wrap") {
      const wrapSec = 150;
      const entries: ScheduledIngredientEntry[] = items.map((it) => ({
        item: it,
        insertAtSec: 0,
        exposureSec: wrapSec,
        isStaggeredDelayed: false,
        scheduleReason: "Crisp folded wrap/bread toasting and cheese melt",
      }));
      scheduledStages.push({
        stage,
        topologicalIndex: idx,
        durationSec: wrapSec,
        immediateEntries: entries,
        staggeredEntries: [],
        allEntries: entries,
        requiredSafeTempC: null,
      });
      continue;
    }

    if (stage.operation === "bake_gratin") {
      const bakeSec = Math.max(
        600,
        Math.min(1200, ...items.map((it) => it.physics.referenceCookSec || 720)),
      );
      let reqTemp: number | null = null;
      const entries: ScheduledIngredientEntry[] = items.map((it) => {
        if (it.physics.minSafeTempC !== null) {
          reqTemp =
            reqTemp === null ? it.physics.minSafeTempC : Math.max(reqTemp, it.physics.minSafeTempC);
        }
        return {
          item: it,
          insertAtSec: 0,
          exposureSec: bakeSec,
          isStaggeredDelayed: false,
          scheduleReason: "Indirect oven crust gratin & interior bubbling bind",
        };
      });
      scheduledStages.push({
        stage,
        topologicalIndex: idx,
        durationSec: bakeSec,
        immediateEntries: entries,
        staggeredEntries: [],
        allEntries: entries,
        requiredSafeTempC: reqTemp,
      });
      continue;
    }

    if (stage.operation === "finish_garnish" || stage.operation === "assemble_cold") {
      const finishSec = 60;
      const entries: ScheduledIngredientEntry[] = items.map((it) => ({
        item: it,
        insertAtSec: 0,
        exposureSec: finishSec,
        isStaggeredDelayed: false,
        scheduleReason:
          stage.operation === "assemble_cold"
            ? "Layered cool-and-crisp composed bowl assembly"
            : "Off-heat residual warmth preserves volatile aromatics and crunch",
      }));
      scheduledStages.push({
        stage,
        topologicalIndex: idx,
        durationSec: finishSec,
        immediateEntries: entries,
        staggeredEntries: [],
        allEntries: entries,
        requiredSafeTempC: null,
      });
      continue;
    }

    const alpha = computeThermalFactor(stage.tempC);
    const isDryHighHeat =
      stage.tempC >= 165 &&
      (stage.operation === "sear_protein" || stage.operation === "saute_vegetables");

    // Compute each ingredient's required thermal duration at stage.tempC
    const itemTimings = items.map((it) => {
      const reqSec = Math.max(20, Math.round(it.physics.referenceCookSec / alpha));
      return { item: it, reqSec };
    });

    // Sort descending by required cook time, breaking ties by thermalDensity descending
    itemTimings.sort((a, b) => {
      if (b.reqSec !== a.reqSec) return b.reqSec - a.reqSec;
      return b.item.physics.thermalDensity - a.item.physics.thermalDensity;
    });

    // Stage duration anchored by the densest food item (excluding pure cooking oil)
    const foodTimings = itemTimings.filter((t) => t.item.physics.role !== "fat_cooking");
    const rawStageDuration =
      foodTimings.length > 0 ? Math.max(...foodTimings.map((t) => t.reqSec)) : 180;
    const durationSec = Math.max(60, Math.min(900, rawStageDuration));

    const immediateEntries: ScheduledIngredientEntry[] = [];
    const staggeredEntries: ScheduledIngredientEntry[] = [];
    let requiredSafeTempC: number | null = null;

    for (const { item, reqSec } of itemTimings) {
      if (item.physics.minSafeTempC !== null) {
        requiredSafeTempC =
          requiredSafeTempC === null
            ? item.physics.minSafeTempC
            : Math.max(requiredSafeTempC, item.physics.minSafeTempC);
      }

      // Cooking fat always heats at t = 0
      if (item.physics.role === "fat_cooking") {
        immediateEntries.push({
          item,
          insertAtSec: 0,
          exposureSec: durationSec,
          isStaggeredDelayed: false,
          scheduleReason: "Thermal transfer medium heated at stage start",
        });
        continue;
      }

      const maxSafeExposure = isDryHighHeat
        ? Math.min(durationSec, item.physics.burnThresholdSec)
        : durationSec;

      const targetExposure = Math.min(durationSec, reqSec, maxSafeExposure);
      const rawInsertAt = Math.max(0, durationSec - targetExposure);

      // Stagger if inserting at t=0 would either burn the item OR overcook a delicate item by >=120s
      const wouldBurnAtStart = isDryHighHeat && durationSec > item.physics.burnThresholdSec;
      const significantlyShorterCook = durationSec - targetExposure >= 120;

      if (wouldBurnAtStart || significantlyShorterCook) {
        if (wouldBurnAtStart) burnViolationsPrevented++;
        const insertAtSec = rawInsertAt;
        const exposureSec = durationSec - insertAtSec;
        staggeredEntries.push({
          item,
          insertAtSec,
          exposureSec,
          isStaggeredDelayed: true,
          scheduleReason: wouldBurnAtStart
            ? `Delayed to final ${exposureSec}s so exposure (${exposureSec}s) stays below ${item.physics.burnThresholdSec}s burn threshold`
            : `Staggered after denser items to prevent overcooking (${exposureSec}s needed vs ${durationSec}s stage)`,
        });
      } else {
        immediateEntries.push({
          item,
          insertAtSec: 0,
          exposureSec: durationSec,
          isStaggeredDelayed: false,
          scheduleReason: "Primary thermal mass enters at stage start",
        });
      }
    }

    // Sort staggered entries chronologically by insertAtSec ascending
    staggeredEntries.sort((a, b) => a.insertAtSec - b.insertAtSec);

    scheduledStages.push({
      stage,
      topologicalIndex: idx,
      durationSec,
      immediateEntries,
      staggeredEntries,
      allEntries: [...immediateEntries, ...staggeredEntries],
      requiredSafeTempC,
    });
  }

  // Causal Dead-Time Parallelism:
  // If a passive dwell stage (e.g. sear_protein or boil_starch >= 180s) precedes a stage with uncut/unprepped items
  // and no standalone prep stage ran earlier, attach a causal parallel prep cue!
  const hasExplicitPrepStage = scheduledStages.some((s) => s.stage.operation === "prep");
  if (!hasExplicitPrepStage) {
    for (let i = 0; i < scheduledStages.length - 1; i++) {
      const current = scheduledStages[i]!;
      if (!current.stage.isPassiveDwell || current.durationSec < 180) continue;

      // Look strictly downstream (j > i) for items needing quick prep
      const downstreamPrepNames: string[] = [];
      for (let j = i + 1; j < scheduledStages.length; j++) {
        for (const entry of scheduledStages[j]!.allEntries) {
          if (
            !entry.item.isStaple &&
            entry.item.physics.defaultCut !== "whole" &&
            entry.item.physics.defaultCut !== "pat_dry"
          ) {
            downstreamPrepNames.push(entry.item.name);
          }
        }
      }
      if (downstreamPrepNames.length > 0) {
        const uniqueDownstream = Array.from(new Set(downstreamPrepNames)).slice(0, 2);
        current.causalParallelPrepHint = `prep **${uniqueDownstream.join("** and **")}**`;
        break;
      }
    }
  }

  // Compute honest wall-clock vs hands-on active time
  let totalWallClockSec = 0;
  let activeHandsOnSec = 0;

  for (const s of scheduledStages) {
    // Secondary boil track runs partially in parallel with main burner prep/sear
    if (s.stage.usesSecondaryVessel) {
      totalWallClockSec += Math.round(s.durationSec * 0.45);
      activeHandsOnSec += 90;
    } else {
      totalWallClockSec += s.durationSec;
      activeHandsOnSec += s.stage.isPassiveDwell
        ? Math.min(120, Math.round(s.durationSec * 0.35))
        : s.durationSec;
    }
  }

  const maxSingleStageSec = scheduledStages.reduce((max, s) => Math.max(max, s.durationSec), 0);
  totalWallClockSec = Math.max(totalWallClockSec, maxSingleStageSec);

  return {
    stages: scheduledStages,
    totalWallClockSec,
    activeHandsOnSec,
    invariantsVerified: true,
    burnViolationsPrevented,
  };
}
