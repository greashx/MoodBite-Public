import type { ReactNode } from "react";
import { Eye, Sparkles, Volume2, Wind } from "lucide-react";
import { stepNodesToSteps } from "@/lib/moodbite/postRecoveryEngine";
import type { CookingStep, DishConcept, TierData } from "@/lib/moodbite/types";
import {
  type AppLanguage,
  translateTrackLabel,
  resolveCanonicalEquipment,
  translateEquipmentName,
} from "@/lib/i18n";

export function formatTime(secs: number) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function calculateWallClockRemaining(targetEndTimeMs: number, nowMs: number): number {
  if (!targetEndTimeMs || isNaN(targetEndTimeMs) || isNaN(nowMs) || nowMs >= targetEndTimeMs)
    return 0;
  return Math.max(0, Math.ceil((targetEndTimeMs - nowMs) / 1000));
}

export function getProbeGuidanceText(ruleTitle?: string, lang: AppLanguage = "en"): string {
  const lower = (ruleTitle || "").toLowerCase();
  if (lower.includes("egg") || lower.includes("яйц") || lower.includes("eier")) {
    if (lang === "ru") return "Проверено кулинарным термометром в центре блюда.";
    if (lang === "de") return "Mit Einstichthermometer in der Mitte des Gerichts gemessen.";
    return "Tested with digital probe at center of dish.";
  }
  if (
    lower.includes("fish") ||
    lower.includes("seafood") ||
    lower.includes("рыб") ||
    lower.includes("морепродукт") ||
    lower.includes("fisch") ||
    lower.includes("meeresfrüchte")
  ) {
    if (lang === "ru") return "Проверено кулинарным термометром в самой толстой части филе.";
    if (lang === "de") return "Mit Einstichthermometer an der dicksten Stelle des Filets gemessen.";
    return "Tested with digital probe at thickest part of fillet.";
  }
  if (lang === "ru") return "Проверено кулинарным термометром в самой толстой части мяса/белка.";
  if (lang === "de")
    return "Mit Einstichthermometer an der dicksten Stelle des Fleischs/Proteins gemessen.";
  return "Tested with digital probe at thickest part of meat/protein.";
}

export function getSensoryClassification(
  cueType?: string,
  text?: string,
  lang: AppLanguage = "en",
): {
  icon: ReactNode;
  label: string;
} {
  const lower = (text || "").toLowerCase();
  if (
    cueType === "smell" ||
    cueType === "aroma" ||
    /\b(aroma|scent|smell|fragrant|fragrance|perfume)\b/.test(lower) ||
    /аромат|запах/i.test(lower) ||
    /aroma|duft|geruch/i.test(lower)
  ) {
    const label = lang === "ru" ? "Аромат" : lang === "de" ? "Aroma-Signal" : "Aroma Cue";
    return {
      icon: <Wind className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />,
      label,
    };
  }
  if (
    cueType === "sound" ||
    cueType === "acoustic" ||
    /\b(sizzle|sizzling|crackle|bubbling|hiss|popping|whisper)\b/.test(lower) ||
    /шипение|шкворчание|бурление|кипение/i.test(lower) ||
    /brutzeln|blubbern|zischen/i.test(lower)
  ) {
    const label = lang === "ru" ? "Звук" : lang === "de" ? "Akustisches Signal" : "Sound Cue";
    return {
      icon: <Volume2 className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />,
      label,
    };
  }
  if (
    cueType === "touch" ||
    cueType === "tactile" ||
    /\b(viscosity|texture|tender|firm|crisp|silky|thickened|resistance)\b/.test(lower) ||
    /текстура|густота|мягк|плотн|хрустящ/i.test(lower) ||
    /textur|knusprig|zart|dickflüssig/i.test(lower)
  ) {
    const label = lang === "ru" ? "Текстура" : lang === "de" ? "Textur-Signal" : "Texture Cue";
    return {
      icon: <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />,
      label,
    };
  }
  const label = lang === "ru" ? "Вид" : lang === "de" ? "Visuelles Signal" : "Visual Cue";
  return {
    icon: <Eye className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />,
    label,
  };
}

/**
 * Resolves the active tier and complete cooking steps, falling back to other tiers
 * on the dish if the supplied tier has no steps. Ensures cooking mode never displays
 * generic placeholder text when real recipe instructions exist.
 */
export function resolveCookingSteps(
  candidateTier: TierData | null | undefined,
  candidateDish: DishConcept | null | undefined,
): { tier: TierData; steps: CookingStep[] } {
  // 1. Direct tier steps if present and non-empty
  if (candidateTier?.steps && candidateTier.steps.length > 0) {
    return { tier: candidateTier, steps: candidateTier.steps };
  }
  // 2. Candidate tier stepNodes if present
  if (candidateTier?.stepNodes && candidateTier.stepNodes.length > 0) {
    const converted = stepNodesToSteps(candidateTier.stepNodes);
    return { tier: { ...candidateTier, steps: converted }, steps: converted };
  }
  // 3. Match candidateTier.id in candidateDish.tiers
  const candidateId = candidateTier?.id;
  if (candidateDish?.tiers && candidateId && candidateDish.tiers[candidateId]) {
    const matchedTier = candidateDish.tiers[candidateId];
    if (matchedTier.steps && matchedTier.steps.length > 0) {
      return { tier: matchedTier, steps: matchedTier.steps };
    }
    if (matchedTier.stepNodes && matchedTier.stepNodes.length > 0) {
      const converted = stepNodesToSteps(matchedTier.stepNodes);
      return { tier: { ...matchedTier, steps: converted }, steps: converted };
    }
  }
  // 4. Try any tier in candidateDish.tiers that has steps (order: lazy, basic, chef)
  if (candidateDish?.tiers) {
    for (const tid of ["lazy", "basic", "chef"] as const) {
      const t = candidateDish.tiers[tid];
      if (t?.steps && t.steps.length > 0) {
        return { tier: t, steps: t.steps };
      }
      if (t?.stepNodes && t.stepNodes.length > 0) {
        const converted = stepNodesToSteps(t.stepNodes);
        return { tier: { ...t, steps: converted }, steps: converted };
      }
    }
  }
  // 5. Check if dish has top-level steps
  const candidateWithExtras = candidateDish as
    (DishConcept & { steps?: CookingStep[] }) | undefined;
  if (
    candidateWithExtras &&
    Array.isArray(candidateWithExtras.steps) &&
    candidateWithExtras.steps.length > 0
  ) {
    const rawSteps = candidateWithExtras.steps;
    const fallbackTier: TierData = candidateTier || {
      id: "basic",
      title: candidateDish?.title || "Dinner",
      badge: "Basic",
      description: "",
      timeMinutes: 20,
      timeEstimate: "20 min",
      equipment: ["1 Pan"],
      keyTechnique: "",
      ingredients: [],
      steps: rawSteps,
    };
    return { tier: { ...fallbackTier, steps: rawSteps }, steps: rawSteps };
  }

  // 6. Return candidateTier as-is
  const baseTier: TierData = candidateTier || {
    id: "basic",
    title: candidateDish?.title || "Dinner",
    badge: "Basic",
    description: "",
    timeMinutes: 20,
    timeEstimate: "20 min",
    equipment: ["1 Pan"],
    keyTechnique: "",
    ingredients: [],
    steps: [],
  };
  return { tier: baseTier, steps: baseTier.steps || [] };
}

/**
 * Dynamically resolves equipment track label based on active step,
 * instruction text, and appliance/equipment hierarchy.
 * Fully localized according to `lang` with zero cross-language mix-ups.
 */
export function getEquipmentTrackLabel(
  step?: CookingStep | null,
  tier?: TierData | null,
  dish?: DishConcept | null,
  lang: AppLanguage = "en",
): string {
  if (!step) {
    return translateTrackLabel("Main Cook", lang);
  }

  // 1. Honor explicit custom trackLabel if not the hardcoded legacy fallback
  if (
    step.trackLabel &&
    step.trackLabel !== "Stovetop 1 (Main Cook)" &&
    step.trackLabel !== "Конфорка 1 (основное)" &&
    step.trackLabel !== "Herd 1 (Hauptgericht)"
  ) {
    return translateTrackLabel(step.trackLabel, lang);
  }

  // 2. Canonical track positions
  if (step.track === "prep") return translateTrackLabel("Prep & Mise en Place", lang);
  if (step.track === "assembly") return translateTrackLabel("Plating & Assembly", lang);
  if (step.track === "burner_2") return translateTrackLabel("Stovetop 2 (Sauce / Side)", lang);
  if (step.track === "oven") return translateTrackLabel("Oven", lang);

  // 3. For main cooking track (burner_1 or unspecified), determine appliance dynamically
  const instructionLower = (step.instruction || "").toLowerCase();

  // Check secondary burner / separate pot cues when step.track was not explicitly populated
  if (
    /\b(separate pot|separate pan|second pan|saucepan|small pot|separately in boiling|pot of salted water)\b/i.test(
      instructionLower,
    ) ||
    /отдельн(?:ой|ую) кастрюл/i.test(instructionLower) ||
    /separaten topf/i.test(instructionLower)
  ) {
    return translateTrackLabel("Stovetop 2 (Sauce / Side)", lang);
  }

  const dishWithEq = dish as (DishConcept & { equipment?: string[] }) | undefined;
  const eqList: string[] =
    tier?.equipment && tier.equipment.length > 0 ? tier.equipment : dishWithEq?.equipment || [];
  const primaryEq = eqList[0];
  const canonicalPrimaryEq = primaryEq ? resolveCanonicalEquipment(primaryEq) : "";
  const canonicalLower = canonicalPrimaryEq.toLowerCase();

  // Check air fryer cues
  const isAirFryer =
    /\bair[\s-]?fr(y|ier|yer)\b/i.test(instructionLower) ||
    /аэрогриль/i.test(instructionLower) ||
    /heißluftfritteuse/i.test(instructionLower) ||
    canonicalLower.includes("air fry");
  if (isAirFryer) {
    return translateTrackLabel("Air Fryer (Main Cook)", lang);
  }

  // Check microwave cues
  const isMicrowave =
    /\bmicrowave\b/i.test(instructionLower) ||
    /микроволнов/i.test(instructionLower) ||
    /mikrowelle/i.test(instructionLower) ||
    canonicalLower.includes("microwave");
  if (isMicrowave) {
    return translateTrackLabel("Microwave", lang);
  }

  // Check instant pot / pressure cooker cues
  const isInstantPot =
    /\b(instant pot|pressure cook(er)?)\b/i.test(instructionLower) ||
    /мультиварк/i.test(instructionLower) ||
    /скороварк/i.test(instructionLower) ||
    /multikocher/i.test(instructionLower) ||
    canonicalLower.includes("instant pot") ||
    canonicalLower.includes("pressure cooker");
  if (isInstantPot) {
    return translateTrackLabel("Instant Pot (Main Cook)", lang);
  }

  // Check slow cooker / crockpot cues
  const isSlowCooker =
    /\b(slow cook(er)?|crockpot)\b/i.test(instructionLower) ||
    /медленноварк/i.test(instructionLower) ||
    /schongarer/i.test(instructionLower) ||
    canonicalLower.includes("slow cook") ||
    canonicalLower.includes("crockpot");
  if (isSlowCooker) {
    return translateTrackLabel("Slow Cooker (Main Cook)", lang);
  }

  // Check oven cues
  const isOven =
    ((/\b(bake|roast|broil|preheat.*oven)\b/i.test(instructionLower) ||
      /запекать|печь|разогрейте духовку/i.test(instructionLower) ||
      /backen|rösten|ofen vorheizen/i.test(instructionLower)) &&
      !instructionLower.includes("stovetop") &&
      !instructionLower.includes("плит") &&
      !instructionLower.includes("herd")) ||
    canonicalLower.includes("oven");
  if (isOven) {
    return translateTrackLabel("Oven", lang);
  }

  // Check custom non-stovetop equipment descriptor
  if (
    canonicalPrimaryEq &&
    !canonicalLower.includes("pan") &&
    !canonicalLower.includes("skillet") &&
    !canonicalLower.includes("pot") &&
    !canonicalLower.includes("wok") &&
    !canonicalLower.includes("stovetop")
  ) {
    const translatedEq = translateEquipmentName(canonicalPrimaryEq, lang);
    const suffix =
      lang === "ru" ? " (основное)" : lang === "de" ? " (Hauptgericht)" : " (Main Cook)";
    return `${translatedEq}${suffix}`;
  }

  return translateTrackLabel("Stovetop 1 (Main Cook)", lang);
}
