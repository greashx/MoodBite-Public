import type { TierData, TierId } from "@/lib/moodbite/types";

export interface SingleVesselValidationResult {
  compliant: boolean;
  isSingleVesselEnforced: boolean;
  violations: string[];
  warnings: string[];
  adaptedTier: TierData;
}

/**
 * Deterministically validates and adapts tier steps and hardware for strict single-vessel
 * boundaries and equipment constraints.
 *
 * Enforced when:
 * 1. Tier is "lazy" (1-pan guarantee)
 * 2. Energy level is "lazy" / "Barely functioning • 1 Pan"
 * 3. Only a single equipment item is selected (e.g. Air Fryer only, or Stovetop only)
 */
export function validateSingleVesselCompliance(
  tier: TierData,
  selectedEquipment: string[] = ["Stovetop"],
  energyLevel?: string | TierId,
): SingleVesselValidationResult {
  if (!tier) {
    return {
      compliant: true,
      isSingleVesselEnforced: false,
      violations: [],
      warnings: [],
      adaptedTier: tier,
    };
  }

  const violations: string[] = [];
  const warnings: string[] = [];

  const tierId = String(tier.id || "").toLowerCase();
  const rawEnergy = String(energyLevel || "").toLowerCase();

  const isLazyTier = tierId === "lazy";
  const isLazyEnergy =
    rawEnergy === "lazy" ||
    rawEnergy.includes("barely functioning") ||
    rawEnergy.includes("1 pan") ||
    rawEnergy.includes("1-pan");

  const normalizedSelectedEq =
    Array.isArray(selectedEquipment) && selectedEquipment.length > 0
      ? selectedEquipment
      : ["Stovetop"];

  const isSingleEquipment = normalizedSelectedEq.length === 1;
  const isSingleVesselEnforced = isLazyTier || isLazyEnergy || isSingleEquipment;

  const adaptedTier: TierData = {
    ...tier,
    equipment: Array.isArray(tier.equipment) ? [...tier.equipment] : [],
    steps: Array.isArray(tier.steps) ? tier.steps.map((s) => ({ ...s })) : [],
    ingredients: Array.isArray(tier.ingredients) ? [...tier.ingredients] : [],
  };

  const primarySelected = normalizedSelectedEq[0] || "Stovetop";
  const isAirFryerOnly = normalizedSelectedEq.length === 1 && /air\s*fryer/i.test(primarySelected);
  const isMicrowaveOnly =
    normalizedSelectedEq.length === 1 && /\bmicrowave\b/i.test(primarySelected);
  const isInstantPotOnly =
    normalizedSelectedEq.length === 1 &&
    /\b(instant\s*pot|pressure\s*cooker|multi[\s-]?cooker|slow\s*cooker)\b/i.test(primarySelected);
  const isOvenOnly =
    normalizedSelectedEq.length === 1 &&
    /oven|sheet\s*pan|baking\s*sheet|baking\s*dish/i.test(primarySelected);
  const isStovetopOnly =
    normalizedSelectedEq.length === 1 &&
    !isOvenOnly &&
    !isAirFryerOnly &&
    !isMicrowaveOnly &&
    !isInstantPotOnly &&
    /stovetop|pan|skillet|pot|wok/i.test(primarySelected);

  // 1. Hardware array compliance
  if (isSingleVesselEnforced) {
    if (adaptedTier.equipment.length > 1) {
      violations.push(
        `Multi-vessel hardware specified (${adaptedTier.equipment.join(", ")}) in single-vessel mode`,
      );
      adaptedTier.equipment = isAirFryerOnly
        ? ["Air Fryer"]
        : isOvenOnly
          ? ["Sheet Pan"]
          : isMicrowaveOnly
            ? ["Microwave"]
            : isInstantPotOnly
              ? ["Instant Pot"]
              : ["1 Pan"];
    } else if (adaptedTier.equipment.length === 0) {
      adaptedTier.equipment = isAirFryerOnly
        ? ["Air Fryer"]
        : isOvenOnly
          ? ["Sheet Pan"]
          : isMicrowaveOnly
            ? ["Microwave"]
            : isInstantPotOnly
              ? ["Instant Pot"]
              : ["1 Pan"];
    }

    if (isLazyTier && adaptedTier.badge && /2-pan|multi|chef/i.test(adaptedTier.badge)) {
      adaptedTier.badge = "1-Vessel";
    }
  }

  // Enforce appliance boundary on equipment array
  if (isAirFryerOnly) {
    if (!adaptedTier.equipment.some((e) => /air\s*fryer/i.test(e))) {
      violations.push(
        `Equipment list (${adaptedTier.equipment.join(", ")}) does not include Air Fryer`,
      );
      adaptedTier.equipment = ["Air Fryer"];
    }
  } else if (isMicrowaveOnly) {
    if (!adaptedTier.equipment.some((e) => /\bmicrowave\b/i.test(e))) {
      adaptedTier.equipment = ["Microwave"];
    }
  } else if (isInstantPotOnly) {
    if (
      !adaptedTier.equipment.some((e) =>
        /\b(instant\s*pot|pressure\s*cooker|multi[\s-]?cooker|slow\s*cooker)\b/i.test(e),
      )
    ) {
      adaptedTier.equipment = ["Instant Pot"];
    }
  } else if (isStovetopOnly) {
    if (
      adaptedTier.equipment.some((e) =>
        /air\s*fryer|oven|sheet\s*pan|baking\s*dish|toaster|microwave/i.test(e),
      )
    ) {
      violations.push(
        `Equipment list (${adaptedTier.equipment.join(", ")}) requires unselected equipment when user has Stovetop only`,
      );
      adaptedTier.equipment = ["1 Pan"];
    }
  } else if (isOvenOnly) {
    if (
      adaptedTier.equipment.some(
        (e) =>
          !/sheet\s*pan|baking\s*pan|roasting\s*pan/i.test(e) &&
          /\b(skillet|wok|stovetop|pot|pan)\b/i.test(e),
      )
    ) {
      violations.push(
        `Equipment list (${adaptedTier.equipment.join(", ")}) requires unselected equipment when user has Oven only`,
      );
      adaptedTier.equipment = ["Sheet Pan"];
    }
  }

  // 2. Step-by-step auxiliary vessel and appliance compliance
  adaptedTier.steps = adaptedTier.steps.map((step, idx) => {
    let instruction = step.instruction || "";
    const stepNum = step.stepNumber || idx + 1;

    if (isSingleVesselEnforced) {
      const auxVesselRegex =
        /\b(?:in|using|with|grab|get|take)\s+(?:another|a\s+second|a\s+separate|an\s+extra|a\s+different)\s+(?:pan|skillet|pot|saucepan|dish|baking\s+dish|sheet|vessel|wok)\b/i;
      const auxMeanwhileRegex =
        /\b(?:meanwhile|simultaneously)[^.!?\n]*?\b(?:in\s+a\s+(?:second|separate|another|small|different)\s+(?:pan|skillet|pot|saucepan)|boil\s+water\s+in\s+a\s+pot|heat\s+another\s+pan|cook\s+(?:the\s+)?(?:rice|pasta|grains|noodles)\s+in\s+a\s+pot)\b/i;
      const auxBoilSeparateRegex =
        /\b(?:boil|cook|simmer)\s+(?:pasta|noodles|rice|potatoes|grains|quinoa)\s+in\s+a\s+(?:separate\s+|second\s+|another\s+)?pot\b/i;
      const auxSaucepanRegex = /\bin\s+a\s+(?:saucepan|small\s+pot)\b/i;
      const auxTransferRegex =
        /\btransfer\s+(?:ingredients\s+)?to\s+a\s+(?:second|separate|another|clean)\s+(?:pan|skillet|pot|dish)\b/i;
      const secondPanRefRegex = /\b(?:second|another)\s+(?:skillet|pan|pot|saucepan)\b/i;

      if (
        auxVesselRegex.test(instruction) ||
        auxMeanwhileRegex.test(instruction) ||
        auxBoilSeparateRegex.test(instruction) ||
        auxSaucepanRegex.test(instruction) ||
        auxTransferRegex.test(instruction) ||
        secondPanRefRegex.test(instruction)
      ) {
        violations.push(
          `Step ${stepNum} violates single-vessel constraint: uses auxiliary pan, pot, or simultaneous vessel`,
        );

        instruction = instruction
          .replace(
            /\b(?:in\s+a\s+(?:separate|second|another|extra)\s+pot,?\s*)?(?:boil|cook)\s+pasta(?:\s+in\s+a\s+(?:separate|second|another|extra)\s+pot)?\b/gi,
            isAirFryerOnly ? "use pre-cooked pasta" : "simmer pasta directly in the pan sauce",
          )
          .replace(
            /\b(?:in\s+a\s+(?:separate|second|another|extra)\s+pot,?\s*)?(?:boil|cook)\s+(?:rice|grains|quinoa)(?:\s+in\s+a\s+(?:separate|second|another|extra)\s+pot)?\b/gi,
            isAirFryerOnly
              ? "use pre-cooked rice"
              : "use pre-cooked rice or fold in to steam in the same pan",
          )
          .replace(
            /\b(?:in\s+a\s+(?:separate|second|another|extra)\s+pot,?\s*)?(?:boil|cook)\s+noodles(?:\s+in\s+a\s+(?:separate|second|another|extra)\s+pot)?\b/gi,
            isAirFryerOnly ? "use pre-cooked pasta" : "simmer noodles directly in the pan sauce",
          )
          .replace(
            /\b(?:in\s+a\s+(?:separate|second|another|extra)\s+pot,?\s*)?(?:boil|cook)\s+potatoes(?:\s+in\s+a\s+(?:separate|second|another|extra)\s+pot)?\b/gi,
            isAirFryerOnly
              ? "toss diced potatoes in oil and air-fry until tender"
              : "dice potatoes small and simmer directly in the pan with liquid",
          )
          .replace(
            /\bboil\s+water\s+in\s+a\s+pot\b/gi,
            isAirFryerOnly ? "use pre-cooked grains or beans" : "add water directly to the pan",
          )
          .replace(
            /\bmeanwhile,\s*(?:in\s+a\s+(?:second|another|separate|extra)\s+(?:skillet|pan)|cook\s+(?:the\s+)?(?:rice|pasta|grains|noodles)\s+in\s+a\s+pot)\b/gi,
            "push cooked ingredients to the side of the pan; in the cleared space",
          )
          .replace(
            /\bmeanwhile,\s*in\s+(?:another|a\s+second|a\s+separate|an\s+extra)\s+(?:skillet|pan)\b/gi,
            "push cooked ingredients to the side; in the same pan",
          )
          .replace(
            /\b(?:in|using|with|grab|get|take)\s+(?:another|a\s+second|a\s+separate|an\s+extra)\s+pan\b/gi,
            "in the same pan",
          )
          .replace(
            /\b(?:in|using|with|grab|get|take)\s+(?:another|a\s+second|a\s+separate|an\s+extra)\s+skillet\b/gi,
            "in the same skillet",
          )
          .replace(
            /\b(?:in|using|with|grab|get|take)\s+(?:another|a\s+second|a\s+separate|an\s+extra)\s+pot\b/gi,
            "in the same pot",
          )
          .replace(
            /\b(?:in|using|with|grab|get|take)\s+(?:another|a\s+second|a\s+separate|an\s+extra)\s+saucepan\b/gi,
            "in the same pan",
          )
          .replace(/\bin\s+a\s+saucepan\b/gi, "in the same pan")
          .replace(/\bin\s+a\s+small\s+pot\b/gi, "in the same pan")
          .replace(/\bin\s+another\s+pan\b/gi, "in the same pan")
          .replace(/\bin\s+a\s+separate\s+pan\b/gi, "in the same pan")
          .replace(/\bin\s+a\s+second\s+pan\b/gi, "in the same pan")
          .replace(/\bin\s+a\s+second\s+skillet\b/gi, "in the same skillet")
          .replace(/\bin\s+another\s+skillet\b/gi, "in the same skillet")
          .replace(/\bin\s+a\s+separate\s+skillet\b/gi, "in the same skillet")
          .replace(/\bin\s+another\s+pot\b/gi, "in the same pot")
          .replace(/\bin\s+a\s+separate\s+pot\b/gi, "in the same pot")
          .replace(/\bin\s+a\s+second\s+pot\b/gi, "in the same pot")
          .replace(
            /\btransfer\s+(?:ingredients\s+)?to\s+a\s+(?:second|separate|another|clean)\s+(?:pan|skillet|pot|dish)\b/gi,
            "keep in the same pan",
          )
          .replace(/\b(?:the\s+)?second\s+skillet\b/gi, "the pan")
          .replace(/\b(?:the\s+)?second\s+pan\b/gi, "the pan")
          .replace(/\b(?:the\s+)?second\s+pot\b/gi, "the pan")
          .replace(/\b(?:the\s+)?second\s+saucepan\b/gi, "the pan");
      }
    }

    if (isAirFryerOnly) {
      const stovetopInAirFryerRegex =
        /\b(?:on\s+the\s+(?:stovetop|stove|burner)|(?:in|using)\s+a\s+(?:skillet|frying\s+pan|pan|pot|saucepan)|(?:to|from|in|into)\s+the\s+(?:skillet|frying\s+pan|pan|pot|saucepan)|heat\s+(?:a\s+)?(?:skillet|frying\s+pan|pan|pot)|sear\s+(?:in\s+a\s+(?:skillet|pan)|over\s+(?:medium|high|medium-high))|boil\s+(?:water|pasta|rice|noodles|potatoes|grains|beans|eggs)|in\s+a\s+boiling\s+pot|bring\s+(?:water\s+)?to\s+a\s+boil|over\s+(?:medium-high|medium|high|low)\s+heat|on\s+medium-high\s+heat|fry\s+(?:eggs|in\s+a\s+(?:skillet|pan))|sauté\s+(?:in\s+a\s+(?:skillet|pan)|on\s+the\s+stovetop))\b/i;
      if (stovetopInAirFryerRegex.test(instruction)) {
        violations.push(
          `Step ${stepNum} requires stovetop/skillet action but selected equipment is Air Fryer only`,
        );

        instruction = instruction
          .replace(/\bon\s+the\s+(?:stovetop|stove|burner)\b/gi, "in the air fryer")
          .replace(
            /\bheat\s+(?:a\s+)?(?:skillet|frying\s+pan|pan)\s+(?:over|on)\s+medium-high\s+heat\b/gi,
            "preheat the air fryer to 200°C (400°F)",
          )
          .replace(
            /\bheat\s+(?:a\s+)?(?:skillet|frying\s+pan|pan)\s+(?:over|on)\s+medium\s+heat\b/gi,
            "preheat the air fryer to 180°C (360°F)",
          )
          .replace(
            /\bheat\s+(?:a\s+)?(?:skillet|frying\s+pan|pan|pot)\b/gi,
            "preheat the air fryer to 180°C (360°F)",
          )
          .replace(
            /\bsear\s+in\s+a\s+(?:skillet|frying\s+pan|pan)\b/gi,
            "air-fry in basket until browned and crisp",
          )
          .replace(
            /\bsear\s+over\s+medium-high(?:\s+heat)?\b/gi,
            "air-fry at 200°C (400°F) until crisp",
          )
          .replace(/\bsear\b/gi, "air-fry")
          .replace(
            /\bfry\s+eggs\s+(?:in\s+a\s+(?:skillet|pan)\s+)?/gi,
            "crack eggs into a small air-fryer safe dish and air-fry at 180°C (360°F) ",
          )
          .replace(/\bboil\s+water\s+in\s+a\s+pot\b/gi, "use pre-cooked grains or beans")
          .replace(/\bboil\s+(?:pasta|noodles)\b/gi, "use pre-cooked pasta")
          .replace(/\bboil\s+rice\b/gi, "use pre-cooked rice")
          .replace(/\bboil\s+(?:grains|potatoes|beans)\b/gi, "use pre-cooked grains")
          .replace(/\bbring\s+(?:water\s+)?to\s+a\s+boil\b/gi, "warm in the air fryer")
          .replace(
            /\breturn\s+(?:the\s+)?(?:skillet|frying\s+pan|pan|pot|saucepan)\s+to\s+(?:medium-low|medium-high|medium|low|high)\s+heat\b/gi,
            "adjust the air fryer to 160°C (320°F)",
          )
          .replace(
            /\b(?:in|using)\s+(?:a|the)?\s*(?:large\s+|medium\s+|small\s+|hot\s+|heavy\s+|non-stick\s+|nonstick\s+|clean\s+|cast-iron\s+)?(?:skillet|frying\s+pan|pan|pot|saucepan)\b/gi,
            "in the air fryer basket",
          )
          .replace(
            /\b(?:to|into)\s+(?:a|the)?\s*(?:large\s+|medium\s+|small\s+|hot\s+|heavy\s+|non-stick\s+|nonstick\s+|clean\s+|cast-iron\s+)?(?:skillet|frying\s+pan|pan|pot|saucepan)\b/gi,
            "to the air fryer basket",
          )
          .replace(
            /\bfrom\s+(?:a|the)?\s*(?:large\s+|medium\s+|small\s+|hot\s+|heavy\s+|non-stick\s+|nonstick\s+|clean\s+|cast-iron\s+)?(?:skillet|frying\s+pan|pan|pot|saucepan)\b/gi,
            "from the air fryer basket",
          )
          .replace(/\b(?:the\s+)?(?:skillet|frying\s+pan)\b/gi, "the air fryer basket")
          .replace(/\bover\s+medium-high\s+heat\b/gi, "at 200°C (400°F) in air fryer")
          .replace(/\bover\s+medium-low\s+heat\b/gi, "at 160°C (320°F) in air fryer")
          .replace(/\bover\s+medium\s+heat\b/gi, "at 180°C (360°F) in air fryer")
          .replace(/\bover\s+low\s+heat\b/gi, "at 160°C (320°F) in air fryer")
          .replace(/\bon\s+medium-high\s+heat\b/gi, "at 200°C (400°F) in air fryer")
          .replace(
            /\b(in\s+(?:the\s+)?air\s+fryer(?:\s+basket)?\b[^.]*?)\s+in\s+(?:the\s+)?air\s+fryer\b/gi,
            "$1",
          )
          .replace(
            /\bin\s+(?:the\s+)?air\s+fryer\s+in\s+(?:the\s+)?air\s+fryer\b/gi,
            "in the air fryer",
          );
      }
    }

    if (isStovetopOnly) {
      const ovenOrAirFryerRegex =
        /\b(?:preheat\s+oven\s+to|bake\s+(?:at|in\s+the\s+oven|for\s+\d+|until)|roast\s+(?:in\s+the\s+oven|at\s+\d+|for\s+\d+|until)|broil\s+(?:at|for|until)|in\s+the\s+oven|on\s+a\s+baking\s+sheet|transfer\s+to\s+a\s+baking\s+sheet|baking\s+sheet|in\s+the\s+air\s+fryer|air-fry\s+at|air\s+fryer\s+basket)\b/i;
      if (ovenOrAirFryerRegex.test(instruction)) {
        violations.push(
          `Step ${stepNum} requires unselected equipment (Oven/Air Fryer) when user has Stovetop only`,
        );

        instruction = instruction
          .replace(/\bpreheat\s+oven\s+to\s+\d+°[FC]\b/gi, "heat a heavy skillet over medium heat")
          .replace(
            /\bbake\s+at\s+\d+°[FC]\s+for\s+(\d+(?:\s+to\s+\d+)?\s+(?:minutes|mins))\b/gi,
            "cover skillet tightly with a lid and cook on low heat for $1",
          )
          .replace(
            /\bbake\s+for\s+(\d+(?:\s+to\s+\d+)?\s+(?:minutes|mins))\b/gi,
            "cover skillet tightly with a lid and cook on low heat for $1",
          )
          .replace(
            /\bbake\s+at\s+\d+°[FC]\b/gi,
            "cover skillet with lid and cook on medium-low heat",
          )
          .replace(/\broast\s+in\s+the\s+oven\b/gi, "sear and cover in skillet until tender")
          .replace(/\broast\s+at\s+\d+°[FC]\b/gi, "sear in skillet over medium heat")
          .replace(/\broast\s+for\b/gi, "sear in skillet and cook for")
          .replace(/\btransfer\s+to\s+a\s+baking\s+sheet\b/gi, "keep in the skillet")
          .replace(/\bon\s+a\s+baking\s+sheet\b/gi, "in the skillet")
          .replace(/\bin\s+the\s+oven\b/gi, "in the skillet")
          .replace(/\bin\s+the\s+air\s+fryer\s+basket\b/gi, "in the skillet")
          .replace(/\bin\s+the\s+air\s+fryer\b/gi, "in the skillet")
          .replace(/\bair-fry\s+at\s+\d+°[FC]\b/gi, "sear in skillet over medium heat");
      }
    }

    instruction = instruction
      .replace(
        /\b(?:in\s+the\s+air\s+fryer\s+basket)\s+in\s+the\s+air\s+fryer\b/gi,
        "in the air fryer basket",
      )
      .replace(
        /\b(?:in\s+the\s+air\s+fryer)\s+in\s+the\s+air\s+fryer(?:\s+basket)?\b/gi,
        "in the air fryer basket",
      )
      .replace(/\bair\s+fryer\s+basket\s+basket\b/gi, "air fryer basket")
      .replace(/\bair\s+fryer\s+air\s+fryer\b/gi, "air fryer")
      .replace(/\bthe\s+air\s+fryer\s+the\s+air\s+fryer\b/gi, "the air fryer")
      .replace(
        /\bin\s+the\s+air\s+fryer\s+basket\s+in\s+the\s+air\s+fryer\s+basket\b/gi,
        "in the air fryer basket",
      )
      .replace(/\bin\s+the\s+same\s+pan\s+in\s+the\s+same\s+pan\b/gi, "in the same pan")
      .replace(/\bin\s+the\s+same\s+skillet\s+in\s+the\s+same\s+skillet\b/gi, "in the same skillet")
      .replace(/\bin\s+the\s+in\s+the\b/gi, "in the")
      .replace(/\bto\s+the\s+to\s+the\b/gi, "to the")
      .replace(/\s{2,}/g, " ")
      .trim();

    return {
      ...step,
      instruction,
    };
  });

  return {
    compliant: violations.length === 0,
    isSingleVesselEnforced,
    violations,
    warnings,
    adaptedTier,
  };
}
