import {
  type DishConcept,
  type TierData,
  type TierId,
  type CookingStep,
  type CookState,
  type CanonicalTier,
  type CookProblem,
  type TransitionReason,
  type StepDelta,
  type TierTransitionPlan,
  type TimerState,
} from "./types";

/**
 * Normalizes any tier representation to CanonicalTier ("LAZY" | "BASIC" | "CHEF")
 */
export function toCanonicalTier(tier: TierId | CanonicalTier | string): CanonicalTier {
  const upper = String(tier).toUpperCase();
  if (upper === "LAZY" || upper === "CHEF") return upper;
  return "BASIC";
}

/**
 * Normalizes CanonicalTier to internal TierId ("lazy" | "basic" | "chef")
 */
export function fromCanonicalTier(tier: CanonicalTier | TierId | string): TierId {
  const lower = String(tier).toLowerCase();
  if (lower === "lazy" || lower === "chef") return lower;
  return "basic";
}

/**
 * Initializes a live CookState execution graph for a dish session.
 */
export function initCookState(
  dish: DishConcept,
  tierId: TierId | CanonicalTier,
  activeIngredients?: string[],
  detectedProblem?: CookProblem,
): CookState {
  const canonical = toCanonicalTier(tierId);
  const internalTierId = fromCanonicalTier(canonical);
  const tierData = dish.tiers?.[internalTierId];

  const ingredients =
    activeIngredients ||
    (tierData?.ingredients || []).map((i) => (typeof i === "string" ? i : i.name));

  const vessels =
    tierData?.equipment && tierData.equipment.length > 0
      ? [...tierData.equipment]
      : canonical === "LAZY"
        ? ["1 Pan (Primary Skillet)"]
        : canonical === "BASIC"
          ? ["1 Skillet", "1 Pot"]
          : ["1 Skillet", "1 Pot", "Prep Bowls"];

  const timers: TimerState[] = (tierData?.steps || [])
    .filter((s) => typeof s.timerSeconds === "number" && s.timerSeconds > 0)
    .map((s, idx) => ({
      id: `timer-${s.stepNumber || idx + 1}`,
      stepIndex: s.stepNumber ? s.stepNumber - 1 : idx,
      durationSeconds: s.timerSeconds!,
      remainingSeconds: s.timerSeconds!,
      isRunning: false,
      isOverrun: false,
    }));

  return {
    dishId: dish.id || dish.title,
    generationId: dish.generationId || `gen_${Date.now()}`,
    tier: canonical,
    completedSteps: [],
    activeIngredients: ingredients,
    vesselState: vessels,
    timers,
    detectedProblem,
  };
}

/**
 * Updates an active CookState with completed steps, active timers, or detected problems.
 */
export function updateCookState(state: CookState, updates: Partial<CookState>): CookState {
  return {
    ...state,
    ...updates,
    tier: updates.tier ? toCanonicalTier(updates.tier) : state.tier,
    completedSteps: updates.completedSteps ?? state.completedSteps,
    activeIngredients: updates.activeIngredients ?? state.activeIngredients,
    vesselState: updates.vesselState ?? state.vesselState,
    timers: updates.timers ?? state.timers,
  };
}

/**
 * Identifies core flavor anchors and primary protein/base that MUST be preserved during transitions.
 */
export function identifyPreservedElements(dish: DishConcept, state: CookState): string[] {
  const elements: string[] = [];

  // 1. Flavor Anchor
  if (dish.keyFlavorAnchor) {
    elements.push(dish.keyFlavorAnchor);
  } else if (dish.subtitle) {
    elements.push(dish.subtitle);
  } else {
    elements.push("Core savory aromatics & seasoning profile");
  }

  // 2. Primary Protein / Starch Base
  const candidates = (
    state.activeIngredients.length > 0
      ? state.activeIngredients
      : (dish.tiers?.basic?.ingredients || []).map((i) => {
          if (!i) return "";
          if (typeof i === "string") return i;
          const record = i as unknown as { name?: string; item?: string };
          return record.name || record.item || "";
        })
  ).filter((c): c is string => typeof c === "string" && Boolean(c.trim()));

  const keyBase =
    candidates.find((c) => {
      const lc = c.toLowerCase();
      return (
        lc.includes("chicken") ||
        lc.includes("beef") ||
        lc.includes("pork") ||
        lc.includes("tofu") ||
        lc.includes("salmon") ||
        lc.includes("shrimp") ||
        lc.includes("pasta") ||
        lc.includes("rice") ||
        lc.includes("egg") ||
        lc.includes("bean")
      );
    }) ||
    candidates[0] ||
    "Primary Dish Base";

  elements.push(keyBase);

  return elements;
}

/**
 * Live Execution Engine: Generates an adaptive TierTransitionPlan based on
 * hardware constraints, time drift, or physical culinary failures.
 */
export function calculateTierTransition(
  cookState: CookState,
  targetTier: CanonicalTier,
  reason: TransitionReason,
  dish: DishConcept,
): TierTransitionPlan {
  const currentTierId = fromCanonicalTier(cookState.tier);
  const targetTierId = fromCanonicalTier(targetTier);
  const currentTierData = dish.tiers?.[currentTierId] || dish.tiers?.basic;
  const targetTierData = dish.tiers?.[targetTierId] || dish.tiers?.lazy;

  const currentSteps = currentTierData?.steps || [];
  const completedCount = cookState.completedSteps.length;
  const remainingSteps = currentSteps.slice(completedCount);
  const preservedElements = identifyPreservedElements(dish, cookState);

  const modifiedSteps: StepDelta[] = [];
  let estimatedTimeSavedMinutes = 0;
  let vesselsSavedCount = 0;
  let stoveActionAdvice = "";
  let previewTitle = "";
  let previewDescription = "";

  // -------------------------------------------------------------------------
  // 0. BIDIRECTIONAL PREFERENCE SWITCH (User switches tiers mid-cook)
  // -------------------------------------------------------------------------
  if (reason === "PREFERENCE") {
    const currentCanonical = cookState.tier;
    if (currentCanonical === "CHEF" && targetTier === "BASIC") {
      estimatedTimeSavedMinutes = 12;
      vesselsSavedCount = 1;
      previewTitle = "Downgrade to Basic (Everyday Balanced)";
      previewDescription =
        "Saves ~12 minutes and eliminates 1 reduction saucepan. Intricate fond reductions become rapid pan deglazing.";
      stoveActionAdvice = "Deglaze pan directly without separate multi-pan reductions.";
      const targetRemaining = targetTierData?.steps?.slice(completedCount) || [];
      targetRemaining.forEach((step, idx) => {
        modifiedSteps.push({
          stepIndex: completedCount + idx,
          action: "REPLACE",
          originalInstruction: remainingSteps[idx]?.instruction,
          modifiedStep: { ...step, stepNumber: completedCount + idx + 1 },
          rationale: "Transfers remaining steps to balanced Basic workflow.",
          timeSavedSeconds: 180,
        });
      });
    } else if (targetTier === "LAZY") {
      estimatedTimeSavedMinutes = currentCanonical === "CHEF" ? 18 : 8;
      vesselsSavedCount = currentCanonical === "CHEF" ? 2 : 1;
      previewTitle = "Switch to Lazy (1-Pan Sequential)";
      previewDescription = `Saves ~${estimatedTimeSavedMinutes} minutes and eliminates ${vesselsSavedCount} pan(s) by unifying steps into your primary skillet.`;
      stoveActionAdvice = "Cook remaining items in single skillet using residual heat.";
      const mainProtein = preservedElements[1] || "protein / starch";
      const remainingGateStep = remainingSteps.find((s) => Boolean(s.safetyGate || s.safetyCheck));
      const hasUncookedProteinOrStarch =
        Boolean(remainingGateStep) ||
        remainingSteps.some((s) =>
          /\b(sear|boil|simmer|raw|chicken|pork|beef|fish|potato|rice|pasta)\b/i.test(
            s.instruction || "",
          ),
        );
      const safeSimmerSeconds = hasUncookedProteinOrStarch ? 480 : 180;
      const safeSimmerLabel = hasUncookedProteinOrStarch
        ? "add a splash of water, cover, and simmer over medium-low heat for 8 minutes until cooked through and tender"
        : "cover and let steam for 3 minutes to finish";
      modifiedSteps.push({
        stepIndex: completedCount,
        action: "REPLACE",
        originalInstruction: remainingSteps[0]?.instruction,
        modifiedStep: {
          stepNumber: completedCount + 1,
          instruction: `**Sequential Single-Pan Finish:** Combine remaining ingredients directly in the active skillet with **${mainProtein}**; ${safeSimmerLabel}.`,
          phase: "finish",
          timerSeconds: safeSimmerSeconds,
          ...(remainingGateStep?.safetyCheck ? { safetyCheck: remainingGateStep.safetyCheck } : {}),
          ...(remainingGateStep?.safetyGate ? { safetyGate: remainingGateStep.safetyGate } : {}),
        },
        rationale:
          "Folds remaining tasks into single-vessel sequential completion while preserving food safety.",
        timeSavedSeconds: estimatedTimeSavedMinutes * 60,
      });
    } else if (currentCanonical === "LAZY" && targetTier === "BASIC") {
      estimatedTimeSavedMinutes = -8;
      vesselsSavedCount = -1;
      previewTitle = "Upgrade to Basic (+8 min, Elevate Texture)";
      previewDescription =
        "Adds ~8 minutes to separate protein searing from sauce development, building richer fond depth.";
      stoveActionAdvice = "Brown protein well before adding liquid.";
      modifiedSteps.push({
        stepIndex: completedCount,
        action: "REPLACE",
        originalInstruction: remainingSteps[0]?.instruction,
        modifiedStep: {
          stepNumber: completedCount + 1,
          instruction: `**Elevated Sear & Fond Development:** Give ingredients space in the pan to develop deep golden browning, then deglaze with liquid to form a glossy pan sauce.`,
          phase: "main",
          timerSeconds: 300,
        },
        rationale: "Elevates texture and browning depth with active fond development.",
        timeSavedSeconds: -480,
      });
    } else {
      estimatedTimeSavedMinutes = targetTier === "CHEF" ? -10 : 5;
      vesselsSavedCount = targetTier === "CHEF" ? -1 : 1;
      previewTitle = `Switch to ${targetTier} Tier`;
      previewDescription = `Adapts remaining steps to ${targetTier} parameters without resetting progress.`;
      const targetRemaining = targetTierData?.steps?.slice(completedCount) || [];
      targetRemaining.forEach((step, idx) => {
        modifiedSteps.push({
          stepIndex: completedCount + idx,
          action: "REPLACE",
          originalInstruction: remainingSteps[idx]?.instruction,
          modifiedStep: { ...step, stepNumber: completedCount + idx + 1 },
          rationale: `Adapts step to ${targetTier} execution.`,
          timeSavedSeconds: 120,
        });
      });
    }
  }

  // -------------------------------------------------------------------------
  // 1. HARDWARE CONSTRAINTS (e.g. User lacks burners -> parallel to sequential single-vessel)
  // -------------------------------------------------------------------------
  else if (reason === "EQUIPMENT") {
    vesselsSavedCount = targetTier === "LAZY" ? 2 : 1;
    stoveActionAdvice =
      "Keep single active pan on medium-low. Cook protein and starch sequentially in one vessel, using residual pan fond for the sauce.";

    // Convert multi-vessel steps to sequential single-vessel steps
    const mainProtein = preservedElements[1] || "protein / starch";

    modifiedSteps.push({
      stepIndex: completedCount,
      action: "REPLACE",
      originalInstruction: remainingSteps[0]?.instruction,
      modifiedStep: {
        stepNumber: completedCount + 1,
        instruction: `**Sequential Single-Pan Sear:** Sear **${mainProtein}** in your primary pan until 85% done, then transfer to a resting plate. Do not wash the pan—keep the browned fond!`,
        phase: "main",
        timerSeconds: 240,
        sensoryCue: {
          type: "sight",
          cueText: "Fond turns rich golden amber on bottom of single skillet without burning.",
        },
      },
      rationale: "Eliminates parallel burner requirement by batch-searing and reserving on plate.",
      vesselDelta: "Collapses separate pot/pan into single active skillet",
      timeSavedSeconds: 120,
    });

    modifiedSteps.push({
      stepIndex: completedCount + 1,
      action: "INSERT_AFTER",
      modifiedStep: {
        stepNumber: completedCount + 2,
        instruction: `**Single-Vessel Fond Emulsion:** In the same hot pan, splash 3 tbsp water or broth to deglaze the tasty browned fond. Stir in seasonings and aromatics directly over low flame for 90 seconds.`,
        phase: "finish",
        timerSeconds: 90,
        sensoryCue: {
          type: "sound",
          cueText: "Sizzle softens into a smooth simmer as liquid dissolves fond.",
        },
      },
      rationale:
        "Captures fond flavor directly in primary vessel without needing a separate saucepot.",
      vesselDelta: "Zero additional pans needed",
      timeSavedSeconds: 180,
    });

    modifiedSteps.push({
      stepIndex: completedCount + 2,
      action: "INSERT_AFTER",
      modifiedStep: {
        stepNumber: completedCount + 3,
        instruction: `**Recombine & Finish on Residual Heat:** Return **${mainProtein}** to the single pan. Kill the burner and toss vigorously for 60 seconds so residual pan heat coats everything in glossy sauce.`,
        phase: "finish",
        timerSeconds: 60,
      },
      rationale: "Unifies dish in single vessel and avoids overcooking on residual burner heat.",
      vesselDelta: "Saved 2 Pans",
      timeSavedSeconds: 60,
    });

    estimatedTimeSavedMinutes = 6;
  }

  // -------------------------------------------------------------------------
  // 2. TIME DRIFT (User falls behind -> downgrade complex reductions to rapid pan sauce)
  // -------------------------------------------------------------------------
  else if (reason === "TIME") {
    estimatedTimeSavedMinutes = 10;
    vesselsSavedCount = 1;
    stoveActionAdvice =
      "Skip multi-stage reduction glaze. Splash liquid into pan drippings off-heat and mount with cold butter or oil for an instant glossy pan sauce.";

    // Detect if remaining steps have complex reductions or glazes
    const reductionIndex = remainingSteps.findIndex((s) => {
      const inst = typeof s?.instruction === "string" ? s.instruction.toLowerCase() : "";
      return (
        inst.includes("reduc") ||
        inst.includes("glaze") ||
        inst.includes("temper") ||
        (s?.timerSeconds && s.timerSeconds >= 360)
      );
    });

    const targetIndex = reductionIndex >= 0 ? completedCount + reductionIndex : completedCount;
    const originalStep = currentSteps[targetIndex];

    modifiedSteps.push({
      stepIndex: targetIndex,
      action: "REPLACE",
      originalInstruction: originalStep?.instruction,
      modifiedStep: {
        stepNumber: targetIndex + 1,
        instruction: `⚡ **Rapid Pan Sauce Shortcut (Time Recovery):** Skip slow 15-minute reduction. Splash 3 tbsp water, broth, or wine into the hot skillet, pull pan OFF flame, and vigorously swirl in 1 tbsp cold butter or olive oil for 60 seconds to create an instant emulsified pan sauce.`,
        phase: "finish",
        timerSeconds: 90,
        sensoryCue: {
          type: "sight",
          cueText:
            "Sauce tightens instantly into a glossy coating sheen without waiting for slow reduction.",
        },
      },
      rationale: `Downgrades complex chef glaze to rapid emulsion sauce while preserving core flavor anchor: ${dish.keyFlavorAnchor || "savory fond"}`,
      vesselDelta: "Saved 1 Reduction Saucepan",
      timeSavedSeconds: 600,
    });

    // If there are subsequent steps, streamline them to rapid toss
    if (remainingSteps.length > 1) {
      modifiedSteps.push({
        stepIndex: targetIndex + 1,
        action: "MODIFY",
        modifiedStep: {
          stepNumber: targetIndex + 2,
          instruction: `**Direct Pan Toss:** Dump remaining starches and proteins directly into this quick pan sauce. Stir 1 minute over residual heat and serve immediately.`,
          phase: "finish",
          timerSeconds: 60,
        },
        rationale: "Streamlines remaining plating steps to prevent time overrun.",
        timeSavedSeconds: 180,
      });
    }
  }

  // -------------------------------------------------------------------------
  // 3. PHYSICAL FAILURE (Burning, Broken Sauce, Salty, Undercooked, etc.)
  // -------------------------------------------------------------------------
  else {
    const problem = cookState.detectedProblem || "BURNING";
    vesselsSavedCount = 0;

    if (problem === "BURNING") {
      stoveActionAdvice =
        "KILL HEAT IMMEDIATELY! Do NOT scrape pan bottom. Transfer unburnt portions to a clean vessel or plate and finish gently.";

      modifiedSteps.push({
        stepIndex: completedCount,
        action: "REPLACE",
        originalInstruction: remainingSteps[0]?.instruction,
        modifiedStep: {
          stepNumber: completedCount + 1,
          instruction: `🚨 **Scorched Pan Rescue Delta:** Kill heat immediately! Tilt pan and gently lift unburnt food onto a clean plate. DO NOT scrape charred black carbon off pan bottom. Wipe pan clean with damp paper towel (or switch pans) before adding remaining ingredients.`,
          phase: "main",
          timerSeconds: 90,
          sensoryCue: {
            type: "smell",
            cueText: "Burnt acrid aroma stops; unburnt food smells clean and savory.",
          },
        },
        rationale: "Physical failure recovery: Isolates food from carbonized bitter fond.",
        timeSavedSeconds: 60,
      });

      modifiedSteps.push({
        stepIndex: completedCount,
        action: "INSERT_AFTER",
        modifiedStep: {
          stepNumber: completedCount + 2,
          instruction: `**Gentle Low-Heat Finish:** Return clean food to low heat. Add 2 tbsp liquid and a knob of butter or oil to rebuild moisture and finish gently.`,
          phase: "finish",
          timerSeconds: 120,
        },
        rationale: "Reconstitutes dish moisture after burning episode.",
        timeSavedSeconds: 0,
      });
      estimatedTimeSavedMinutes = 2;
    } else if (problem === "BROKEN_SAUCE") {
      stoveActionAdvice =
        "Remove entirely from flame. Whisk in 1 tbsp ice-cold liquid off-heat to bind fat globules back into suspension.";

      modifiedSteps.push({
        stepIndex: completedCount,
        action: "REPLACE",
        originalInstruction: remainingSteps[0]?.instruction,
        modifiedStep: {
          stepNumber: completedCount + 1,
          instruction: `🚨 **Broken Sauce Emulsion Delta:** Pull skillet completely off the hot burner. Splash in 1 tbsp ice-cold water or cream. Whisk vigorously off-heat for 45 seconds until oil and liquid snap back into a glossy, unified sauce.`,
          phase: "finish",
          timerSeconds: 60,
          sensoryCue: {
            type: "sight",
            cueText: "Separated oil slick disappears, replaced by a smooth, velvety sauce coating.",
          },
        },
        rationale:
          "Physical failure recovery: Temperature drop re-establishes broken fat emulsion.",
        timeSavedSeconds: 120,
      });
      estimatedTimeSavedMinutes = 3;
    } else if (problem === "TOO_SALTY") {
      stoveActionAdvice =
        "Add an acid splash (lemon/vinegar) or dairy to balance sharp sodium perception.";

      modifiedSteps.push({
        stepIndex: completedCount,
        action: "INSERT_AFTER",
        modifiedStep: {
          stepNumber: completedCount + 1,
          instruction: `🧂 **Salinity Rebalance Delta:** Stir in a squeeze of fresh lemon juice, splash of vinegar, or 2 tbsp cream/water. If still too salty, drop in potato chunks to absorb excess salt.`,
          phase: "finish",
          timerSeconds: 60,
        },
        rationale: "Physical failure recovery: Acid and dairy mask and absorb sodium ions.",
        timeSavedSeconds: 60,
      });
      estimatedTimeSavedMinutes = 1;
    } else if (problem === "UNDERCOOKED") {
      stoveActionAdvice =
        "Create a steam dome: add 2 tbsp liquid, drop heat to low, and cover with lid or foil.";

      modifiedSteps.push({
        stepIndex: completedCount,
        action: "REPLACE",
        originalInstruction: remainingSteps[0]?.instruction,
        modifiedStep: {
          stepNumber: completedCount + 1,
          instruction: `⏱️ **Gentle Steam Trap Delta:** Drop flame to lowest setting. Add 2 tbsp water or broth, cover pan tightly with lid or aluminum foil, and steam for 3-4 minutes to cook the center through without scorching exterior.`,
          phase: "main",
          timerSeconds: 240,
        },
        rationale:
          "Physical failure recovery: Conductive steam cooks core safely without burning crust.",
        timeSavedSeconds: 0,
      });
      estimatedTimeSavedMinutes = 0;
    } else {
      // NO_EQUIPMENT or OTHER
      stoveActionAdvice =
        "Combine remaining ingredients in active pan and simmer covered until cooked through.";
      const remainingGateStep = remainingSteps.find((s) => Boolean(s.safetyGate || s.safetyCheck));
      const hasUncooked =
        Boolean(remainingGateStep) ||
        remainingSteps.some((s) =>
          /\b(sear|boil|simmer|raw|chicken|pork|beef|fish|potato|rice|pasta)\b/i.test(
            s.instruction || "",
          ),
        );
      modifiedSteps.push({
        stepIndex: completedCount,
        action: "REPLACE",
        originalInstruction: remainingSteps[0]?.instruction,
        modifiedStep: {
          stepNumber: completedCount + 1,
          instruction: hasUncooked
            ? `💤 **One-Pan Dump & Simmer:** Add all remaining ingredients with a splash of water directly into your active pan. Cover and simmer over medium-low heat for 8 minutes until cooked through and safe.`
            : `💤 **One-Pan Dump & Simmer:** Combine remaining ingredients directly in your active hot pan. Cover and let steam for 3 minutes to finish.`,
          phase: "finish",
          timerSeconds: hasUncooked ? 480 : 180,
          ...(remainingGateStep?.safetyCheck ? { safetyCheck: remainingGateStep.safetyCheck } : {}),
          ...(remainingGateStep?.safetyGate ? { safetyGate: remainingGateStep.safetyGate } : {}),
        },
        rationale: "Simplifies remaining execution into single-pan covered simmer.",
        timeSavedSeconds: 300,
      });
      estimatedTimeSavedMinutes = 5;
    }
  }

  return {
    newTier: targetTier,
    reason,
    modifiedSteps,
    preservedElements,
    estimatedTimeSavedMinutes,
    vesselsSavedCount,
    stoveActionAdvice,
    previewTitle:
      previewTitle ||
      (reason === "EQUIPMENT"
        ? "1-Pan Sequential Conversion"
        : reason === "TIME"
          ? "Rapid Pan Sauce Shortcut"
          : reason === "SAFETY"
            ? "Gentle Steam Safety Catch"
            : `Adapted to ${targetTier}`),
    previewDescription:
      previewDescription ||
      `Remaining steps will be adapted to ${targetTier} without losing completed progress.`,
  };
}

/**
 * Applies a TierTransitionPlan onto an active TierData, replacing or injecting
 * modified steps live into the execution graph without resetting completed steps.
 */
export function applyTransitionPlan(
  currentTierData: TierData,
  plan: TierTransitionPlan,
  currentStepIndex: number,
): { updatedTier: TierData; nextStepIndex: number } {
  const originalSteps = [...(currentTierData.steps || [])];
  const safeCurrentIndex = Math.max(0, Math.min(currentStepIndex, originalSteps.length));
  const completedPrefix = originalSteps.slice(0, safeCurrentIndex);
  const remainingOriginalSteps = originalSteps.slice(safeCurrentIndex);

  let newRemainingSteps: CookingStep[];

  if (plan.reason === "EQUIPMENT") {
    // Hardware constraints convert all remaining tasks into sequential single-vessel execution
    newRemainingSteps = plan.modifiedSteps.map((d) => d.modifiedStep);
  } else if (plan.reason === "TIME") {
    // Time drift: apply deltas (e.g. rapid pan sauce shortcut replacing reduction)
    newRemainingSteps = [...remainingOriginalSteps];
    for (const delta of plan.modifiedSteps) {
      const relIdx = delta.stepIndex - safeCurrentIndex;
      if (delta.action === "REPLACE") {
        if (relIdx >= 0 && relIdx < newRemainingSteps.length) {
          newRemainingSteps[relIdx] = delta.modifiedStep;
        } else {
          newRemainingSteps.push(delta.modifiedStep);
        }
      } else if (delta.action === "MODIFY") {
        if (relIdx >= 0 && relIdx < newRemainingSteps.length) {
          newRemainingSteps[relIdx] = { ...newRemainingSteps[relIdx], ...delta.modifiedStep };
        } else {
          newRemainingSteps.push(delta.modifiedStep);
        }
      } else if (delta.action === "INSERT_AFTER") {
        const insertPos =
          relIdx >= 0 ? Math.min(relIdx + 1, newRemainingSteps.length) : newRemainingSteps.length;
        newRemainingSteps.splice(insertPos, 0, delta.modifiedStep);
      } else if (delta.action === "REMOVE") {
        if (relIdx >= 0 && relIdx < newRemainingSteps.length) {
          newRemainingSteps.splice(relIdx, 1);
        }
      }
    }
  } else {
    // RECOVERY or SAFETY: Localized step delta applied to active problem
    newRemainingSteps = [...remainingOriginalSteps];
    for (const delta of plan.modifiedSteps) {
      const relIdx = delta.stepIndex - safeCurrentIndex;
      if (delta.action === "REPLACE") {
        if (relIdx >= 0 && relIdx < newRemainingSteps.length) {
          newRemainingSteps[relIdx] = delta.modifiedStep;
        } else {
          newRemainingSteps.push(delta.modifiedStep);
        }
      } else if (delta.action === "INSERT_AFTER") {
        const insertPos =
          relIdx >= 0 ? Math.min(relIdx + 1, newRemainingSteps.length) : newRemainingSteps.length;
        newRemainingSteps.splice(insertPos, 0, delta.modifiedStep);
      } else if (delta.action === "MODIFY") {
        if (relIdx >= 0 && relIdx < newRemainingSteps.length) {
          newRemainingSteps[relIdx] = { ...newRemainingSteps[relIdx], ...delta.modifiedStep };
        } else {
          newRemainingSteps.push(delta.modifiedStep);
        }
      } else if (delta.action === "REMOVE") {
        if (relIdx >= 0 && relIdx < newRemainingSteps.length) {
          newRemainingSteps.splice(relIdx, 1);
        }
      }
    }
  }

  // Ensure at least one remaining step if plan had deltas but remaining was empty
  if (newRemainingSteps.length === 0 && plan.modifiedSteps.length > 0) {
    newRemainingSteps = plan.modifiedSteps.map((d) => d.modifiedStep);
  }

  const combined: CookingStep[] = [...completedPrefix, ...newRemainingSteps];

  // Renumber steps sequentially
  const renumbered = combined.map((step, idx) => ({
    ...step,
    stepNumber: idx + 1,
  }));

  const updatedTier: TierData = {
    ...currentTierData,
    id: fromCanonicalTier(plan.newTier),
    title: `${currentTierData.title} (Adapted to ${plan.newTier})`,
    badge: plan.newTier === "LAZY" ? "1-Vessel Adapted" : "Adapted Live",
    timeMinutes: Math.max(5, currentTierData.timeMinutes - (plan.estimatedTimeSavedMinutes || 0)),
    steps: renumbered,
  };

  return {
    updatedTier,
    nextStepIndex: safeCurrentIndex,
  };
}
