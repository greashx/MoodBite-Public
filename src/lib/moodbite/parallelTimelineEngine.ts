/**
 * Dead-Time Parallelism & Honest Sink-Load Cleanup Contracts Engine (Phase 3 Execution Moat)
 *
 * 1. Compiles passive dwell windows (boil, simmer, bake, roast, rest, undisturbed sear >= 120s)
 *    into inline `whileWaitingTasks` checklists while strictly enforcing DAG ingredient causality:
 *    prep for an ingredient is NEVER scheduled after or during the step that already needed it.
 * 2. Computes honest `wallClockMinutes` vs `activeHandsOnMinutes` and `SinkLoadContract`
 *    (`vessels`, `colanderRequired`, `cuttingBoardRequired`, `shearsFriendly`, `summaryBadge`).
 * 3. Provides `applyShearsOnlyMode(dish)` ("0 Cutting Boards" Lazy rewrite using kitchen shears,
 *    hand-torn greens, and smashed garlic directly over the pan).
 */

import type {
  CookingStep,
  DishConcept,
  SinkLoadContract,
  TierData,
  TierId,
  VerifiedIngredient,
  WhileWaitingTask,
} from "./types";
import { stepsToStepNodes } from "./postRecoveryEngine";

const PASSIVE_DWELL_PATTERNS =
  /\b(boil|simmer|bake|roast|air[\s-]?fry|braise|steam|rest|marinate|preheat|bring .* to a boil|undisturbed)\b/i;

const CONTINUOUS_ATTENTION_EXCLUSION =
  /\b(whisk constantly|stir constantly|toss continuously|do not walk away)\b/i;

const PURE_PREP_STEP_PATTERNS =
  /^(?:meanwhile,?\s*)?(?:finely\s+|roughly\s+|thinly\s+)?(chop|dice|slice|mince|whisk|tear|rinse|drain|grate|zest|measure|mix together|combine)\b/i;

const ACTS_ON_COOKED_OUTPUT_PATTERNS =
  /\b(cooked|seared|roasted|baked|braised|rested|from the pan|from skillet|transfer)\b/i;

const KNIFE_AND_BOARD_PATTERNS =
  /\b(chop|chopped|dice|diced|mince|minced|slice|sliced|julienne|cube|cubed|cutting board|chef'?s knife|cut into)\b/i;

const COLANDER_PATTERNS =
  /\b(colander|strainer|drain (?:the )?(?:pasta|noodles|potatoes|water|liquid)|strain)\b/i;

const NO_DRAIN_EXCLUSION_PATTERNS =
  /\b(no[\s-]?drain|do not drain|without draining|one[\s-]?pot)\b/i;

function extractMentionedIngredients(text: string, ingredients: VerifiedIngredient[]): string[] {
  const lower = text.toLowerCase();
  const matched: string[] = [];
  for (const ing of ingredients) {
    const clean = ing.name.toLowerCase().trim();
    if (!clean) continue;
    // Match full name or significant head token (>= 4 chars)
    const tokens = clean.split(/\s+/).filter((t) => t.length >= 4);
    if (lower.includes(clean) || tokens.some((tok) => lower.includes(tok))) {
      matched.push(clean);
    }
  }
  return matched;
}

/**
 * Computes an honest Sink-Load Cleanup Contract (`SinkLoadContract`) from a tier's equipment & steps.
 */
export function computeSinkLoadContract(tier: TierData): SinkLoadContract {
  if (!tier) {
    return {
      vessels: 1,
      colanderRequired: false,
      cuttingBoardRequired: true,
      shearsFriendly: false,
      summaryBadge: "1 Pan • 1 Board",
    };
  }
  const allStepsText = (tier.steps || []).map((s) => s.instruction || "").join(" ");
  const equipList = tier.equipment || [];

  // Count distinct thermal vessels
  const vesselSet = new Set<string>();
  for (const eq of equipList) {
    const lower = eq.toLowerCase();
    if (/skillet|pan|wok|saute/i.test(lower) && !/sheet/i.test(lower)) vesselSet.add("pan");
    else if (/pot|saucepan|dutch oven/i.test(lower)) vesselSet.add("pot");
    else if (/sheet|baking|roasting|oven/i.test(lower)) vesselSet.add("sheet");
    else if (/air[\s-]?fryer/i.test(lower)) vesselSet.add("air_fryer");
    else if (/microwave|bowl/i.test(lower)) vesselSet.add("bowl");
  }

  if (
    /\b(separate pot|second pan|separate saucepan|small pot|large pot of salted water)\b/i.test(
      allStepsText,
    )
  ) {
    vesselSet.add("secondary_pot");
  }

  let vessels = Math.max(1, vesselSet.size);
  if (tier.id === "lazy" && !/\b(separate pot|second pan)\b/i.test(allStepsText)) {
    vessels = 1;
  }

  const colanderRequired =
    COLANDER_PATTERNS.test(allStepsText) && !NO_DRAIN_EXCLUSION_PATTERNS.test(allStepsText);

  const hasExplicitShearsMarker =
    /\b(kitchen shears|0 cutting boards|no cutting board|without a cutting board)\b/i.test(
      allStepsText,
    ) &&
    !KNIFE_AND_BOARD_PATTERNS.test(
      allStepsText
        .replace(/\bwithout a cutting board\b/gi, "")
        .replace(/\bno cutting board\b/gi, ""),
    );

  const cuttingBoardRequired = hasExplicitShearsMarker
    ? false
    : KNIFE_AND_BOARD_PATTERNS.test(allStepsText);

  const shearsFriendly = !cuttingBoardRequired;

  const vesselLabel =
    vessels === 1
      ? vesselSet.has("air_fryer")
        ? "1 Basket"
        : vesselSet.has("sheet")
          ? "1 Sheet"
          : "1 Pan"
      : `${vessels} Vessels`;

  const boardLabel = cuttingBoardRequired ? "1 Board" : "0 Boards (Shears)";
  const colanderPart = colanderRequired ? " • 1 Colander" : "";
  const summaryBadge = `${vesselLabel} • ${boardLabel}${colanderPart}`;

  return {
    vessels,
    colanderRequired,
    cuttingBoardRequired,
    shearsFriendly,
    summaryBadge,
  };
}

/**
 * Compiles passive dwell timers (>= 120s) into `whileWaitingTasks` while strictly enforcing
 * ingredient dependency ordering so prep is NEVER scheduled after an ingredient is used.
 */
export function compileParallelTierTimeline(tier: TierData): TierData {
  if (!tier) return tier;
  const rawSteps = (tier.steps || []).map((s) => ({ ...s }));
  const ingredients = tier.ingredients || [];

  if (rawSteps.length === 0) {
    const sinkLoad = computeSinkLoadContract(tier);
    return {
      ...tier,
      wallClockMinutes: tier.timeMinutes || 15,
      activeHandsOnMinutes: tier.timeMinutes || 15,
      sinkLoad,
    };
  }

  // Map earliest thermal/consumption step index for every ingredient
  const firstConsumptionIdx = new Map<string, number>();
  for (let idx = 0; idx < rawSteps.length; idx++) {
    const step = rawSteps[idx]!;
    const isPurePrep = PURE_PREP_STEP_PATTERNS.test(step.instruction.trim());
    if (isPurePrep) continue;
    const mentioned = extractMentionedIngredients(step.instruction, ingredients);
    for (const m of mentioned) {
      if (!firstConsumptionIdx.has(m)) {
        firstConsumptionIdx.set(m, idx);
      }
    }
  }

  const foldedStepIndices = new Set<number>();
  let totalSavedSeconds = 0;
  let totalPassiveDwellSeconds = 0;

  const updatedSteps: CookingStep[] = rawSteps.map((step, dIdx) => {
    const duration = step.timerSeconds ?? 0;
    const isPassiveDwell =
      duration >= 120 &&
      PASSIVE_DWELL_PATTERNS.test(step.instruction) &&
      !CONTINUOUS_ATTENTION_EXCLUSION.test(step.instruction);

    if (!isPassiveDwell) {
      return step;
    }

    totalPassiveDwellSeconds += Math.round(duration * 0.65);

    // Preserve any pre-authored whileWaitingTasks that are valid
    const tasks: WhileWaitingTask[] = Array.isArray(step.whileWaitingTasks)
      ? [...step.whileWaitingTasks]
      : [];

    // 1. Check downstream pure-prep steps (k > dIdx) whose prepped ingredients are ONLY consumed after dIdx
    for (let k = dIdx + 1; k < rawSteps.length; k++) {
      if (tasks.length >= 3) break;
      if (foldedStepIndices.has(k)) continue;
      const candidateStep = rawSteps[k]!;
      const trimmed = candidateStep.instruction.trim();

      if (!PURE_PREP_STEP_PATTERNS.test(trimmed)) continue;
      if (ACTS_ON_COOKED_OUTPUT_PATTERNS.test(trimmed)) continue;

      // Respect explicit dependsOn references on step k
      const stepDNodeId = `step_node_${step.stepNumber || dIdx + 1}`;
      const stepDNumStr = String(step.stepNumber || dIdx + 1);
      if (
        (candidateStep.dependsOn || []).some(
          (dep) => dep === stepDNodeId || dep === stepDNumStr || dep === `step_${stepDNumStr}`,
        )
      ) {
        continue;
      }

      const preppedIngs = extractMentionedIngredients(trimmed, ingredients);
      const anyAlreadyConsumed = preppedIngs.some((ingName) => {
        const firstUse = firstConsumptionIdx.get(ingName);
        return firstUse !== undefined && firstUse <= dIdx;
      });
      if (anyAlreadyConsumed) continue;

      const estSec = Math.min(90, candidateStep.timerSeconds || 60);
      tasks.push({
        id: `ww_step_${dIdx + 1}_from_${k + 1}`,
        instruction: trimmed,
        estimatedSeconds: estSec,
      });
      foldedStepIndices.add(k);
      totalSavedSeconds += estSec;
    }

    // 2. Check upstream pure-prep steps (p < dIdx) ONLY if 100% of their ingredients are consumed strictly AFTER dIdx
    for (let p = 0; p < dIdx; p++) {
      if (tasks.length >= 3) break;
      if (foldedStepIndices.has(p)) continue;
      const candidateStep = rawSteps[p]!;
      const trimmed = candidateStep.instruction.trim();

      if (!PURE_PREP_STEP_PATTERNS.test(trimmed)) continue;
      const preppedIngs = extractMentionedIngredients(trimmed, ingredients);
      if (preppedIngs.length === 0) continue;

      // Must NOT be referenced anywhere in steps p+1 .. dIdx!
      let usedBeforeOrDuringDwell = false;
      for (let checkIdx = p + 1; checkIdx <= dIdx; checkIdx++) {
        const mentionedInMid = extractMentionedIngredients(
          rawSteps[checkIdx]!.instruction,
          ingredients,
        );
        if (preppedIngs.some((ing) => mentionedInMid.includes(ing))) {
          usedBeforeOrDuringDwell = true;
          break;
        }
      }
      if (usedBeforeOrDuringDwell) continue;

      const estSec = Math.min(90, candidateStep.timerSeconds || 60);
      tasks.push({
        id: `ww_step_${dIdx + 1}_deferred_${p + 1}`,
        instruction: `While timer runs: ${trimmed.charAt(0).toLowerCase()}${trimmed.slice(1)}`,
        estimatedSeconds: estSec,
      });
      foldedStepIndices.add(p);
      totalSavedSeconds += estSec;
    }

    // 3. Look for downstream finishing ingredients (consumed at m > dIdx, never used in 0..dIdx)
    if (tasks.length < 2) {
      for (let m = dIdx + 1; m < rawSteps.length; m++) {
        if (tasks.length >= 2) break;
        const downstreamIngs = extractMentionedIngredients(rawSteps[m]!.instruction, ingredients);
        const strictlyFuture = downstreamIngs.filter((ing) => {
          const firstUse = firstConsumptionIdx.get(ing);
          return firstUse !== undefined && firstUse > dIdx;
        });
        const firstFuture = strictlyFuture[0];
        if (firstFuture && !tasks.some((t) => t.instruction.toLowerCase().includes(firstFuture))) {
          const displayIng =
            ingredients.find((i) => i.name.toLowerCase() === firstFuture)?.name || firstFuture;
          tasks.push({
            id: `ww_step_${dIdx + 1}_stage_${firstFuture.replace(/\s+/g, "_")}`,
            instruction: `Stage & measure ${displayIng} right by the stove for Step ${m + 1}.`,
            estimatedSeconds: 45,
          });
          totalSavedSeconds += 30;
          break;
        }
      }
    }

    // 4. Clean-as-you-go zero-sink-pileup micro-task on longer dwell windows (>= 180s)
    if (duration >= 180 && tasks.length < 3) {
      tasks.push({
        id: `ww_step_${dIdx + 1}_clean_sink`,
        instruction: "Rinse empty prep bowls & wipe counter now so zero dishes wait after dinner.",
        estimatedSeconds: 45,
      });
    }

    if (tasks.length === 0) {
      return step;
    }

    return {
      ...step,
      whileWaitingTasks: tasks,
    };
  });

  const baseMinutes = tier.timeMinutes || 20;
  const savedMinutes = Math.min(Math.floor(baseMinutes * 0.25), Math.round(totalSavedSeconds / 60));
  const wallClockMinutes = Math.max(5, baseMinutes - savedMinutes);
  const passiveMinutes = Math.round(totalPassiveDwellSeconds / 60);
  const activeHandsOnMinutes = Math.max(
    4,
    Math.min(wallClockMinutes, wallClockMinutes - passiveMinutes),
  );

  const enrichedTier: TierData = {
    ...tier,
    wallClockMinutes,
    activeHandsOnMinutes,
    steps: updatedSteps,
  };
  const sinkLoad = computeSinkLoadContract(enrichedTier);

  return {
    ...enrichedTier,
    sinkLoad,
    stepNodes: stepsToStepNodes(updatedSteps, ingredients, tier.equipment),
  };
}

/**
 * Rewrites a step instruction to eliminate knife + cutting board usage via kitchen shears,
 * hand-tearing, and flat-mug garlic smashing directly over the pan.
 */
function rewriteInstructionForShears(instruction: string): string {
  let out = instruction;

  // Garlic mincing/chopping -> smash & peel by hand or grate
  out = out.replace(
    /\b(?:finely\s+|roughly\s+)?(?:mince|chop|dice|slice)\s+([^.,;]*?\bgarlic\b[^.,;]*)/gi,
    "smash $1 with the flat of a mug and peel by hand (no cutting board)",
  );

  // Leafy greens / herbs -> tear by hand or snip with kitchen shears
  out = out.replace(
    /\b(?:finely\s+|roughly\s+|thinly\s+)?(?:chop|slice|chiffonade)\s+([^.,;]*?\b(?:spinach|kale|basil|parsley|cilantro|herbs|scallions?|green onions?|chives)\b[^.,;]*)/gi,
    "snip $1 directly over the pan with kitchen shears",
  );

  // Generic dice/chop/slice/cube -> snip with kitchen shears directly into skillet
  out = out
    .replace(/\bcutting board\b/gi, "kitchen shears")
    .replace(/\bchef'?s knife\b/gi, "kitchen shears")
    .replace(
      /\b(?:finely\s+|roughly\s+|thinly\s+)?(?:dice|chop|slice|julienne)\b/gi,
      "snip with kitchen shears",
    )
    .replace(/\b(?:diced|chopped|sliced|cubed|minced)\b/gi, "shears-snipped")
    .replace(
      /\bcut\s+([^.,;]{1,35}?)\s+into\s+(?:bite-sized\s+)?(?:cubes|pieces|strips|chunks)\b/gi,
      "snip $1 into bite-sized pieces with kitchen shears",
    );

  return out;
}

/**
 * Transforms the `Lazy` tier of a DishConcept into "No Cutting Board (Shears Mode)",
 * guaranteeing `cuttingBoardRequired: false` (`0 Boards (Shears)`).
 */
export function applyShearsOnlyMode(dish: DishConcept): DishConcept {
  if (!dish?.tiers?.lazy) return dish;

  const lazy = dish.tiers.lazy;
  const rewrittenSteps: CookingStep[] = (lazy.steps || []).map((step) => {
    const nextInstruction = rewriteInstructionForShears(step.instruction);
    const nextTasks = step.whileWaitingTasks?.map((t) => ({
      ...t,
      instruction: rewriteInstructionForShears(t.instruction),
    }));
    return {
      ...step,
      instruction: nextInstruction,
      ...(nextTasks ? { whileWaitingTasks: nextTasks } : {}),
    };
  });

  const rewrittenLazyBase: TierData = {
    ...lazy,
    keyTechnique: lazy.keyTechnique.includes("Shears")
      ? lazy.keyTechnique
      : `${lazy.keyTechnique} • 0-Board Kitchen Shears Prep`,
    steps: rewrittenSteps,
  };

  const sinkLoad: SinkLoadContract = {
    ...computeSinkLoadContract(rewrittenLazyBase),
    cuttingBoardRequired: false,
    shearsFriendly: true,
    summaryBadge: computeSinkLoadContract(rewrittenLazyBase).colanderRequired
      ? "1 Pan • 0 Boards (Shears) • 1 Colander"
      : "1 Pan • 0 Boards (Shears)",
  };

  const finalLazy: TierData = {
    ...rewrittenLazyBase,
    sinkLoad,
    stepNodes: stepsToStepNodes(rewrittenSteps, lazy.ingredients, lazy.equipment),
  };

  return {
    ...dish,
    tiers: {
      ...dish.tiers,
      lazy: finalLazy,
    },
  };
}

/**
 * Enriches all 3 tiers (`lazy`, `basic`, `chef`) of a dish with dead-time parallel checklists,
 * wall-clock vs hands-on time metrics, and honest Sink-Load Cleanup Contracts.
 */
export function enrichDishWithParallelismAndSinkLoad(
  dish: DishConcept,
  options?: { shearsOnlyMode?: boolean | undefined },
): DishConcept {
  if (!dish?.tiers) return dish;

  let enriched: DishConcept = {
    ...dish,
    tiers: {
      ...dish.tiers,
      ...(dish.tiers.lazy ? { lazy: compileParallelTierTimeline(dish.tiers.lazy) } : {}),
      ...(dish.tiers.basic ? { basic: compileParallelTierTimeline(dish.tiers.basic) } : {}),
      ...(dish.tiers.chef ? { chef: compileParallelTierTimeline(dish.tiers.chef) } : {}),
    },
  };

  if (options?.shearsOnlyMode) {
    enriched = applyShearsOnlyMode(enriched);
  }

  return enriched;
}
