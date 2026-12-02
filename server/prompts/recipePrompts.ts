/**
 * Modularized system prompt builders for MoodBite's LLM recipe orchestration pipeline.
 */

export function getLanguageDirective(language?: string): string {
  if (language === "ru") {
    return `\nLANGUAGE REQUIREMENT (MANDATORY):
Write ALL user-facing text fields (title, subtitle, shortDescription, keyFlavorAnchor, vibeTags, cuisineTag, badge, description, keyTechnique, ingredients[].name, ingredients[].substitutes, steps[].instruction, steps[].sensoryCue.cueText, missingAccents[].name, missingAccents[].reason) in natural, appetizing RUSSIAN (Русский язык). Keep all JSON property keys and enum codes (id, archetype, status: "HAVE"|"ASSUMED_STAPLE"|"OPTIONAL_ACCENT"|"MISSING", role: "acid"|"crunch"|"herb"|"umami"|"sweet_heat", sensoryCue.type: "sight"|"smell"|"sound"|"touch") strictly in English.`;
  }
  if (language === "de") {
    return `\nLANGUAGE REQUIREMENT (MANDATORY):
Write ALL user-facing text fields (title, subtitle, shortDescription, keyFlavorAnchor, vibeTags, cuisineTag, badge, description, keyTechnique, ingredients[].name, ingredients[].substitutes, steps[].instruction, steps[].sensoryCue.cueText, missingAccents[].name, missingAccents[].reason) in natural, appetizing GERMAN (Deutsch). Keep all JSON property keys and enum codes (id, archetype, status: "HAVE"|"ASSUMED_STAPLE"|"OPTIONAL_ACCENT"|"MISSING", role: "acid"|"crunch"|"herb"|"umami"|"sweet_heat", sensoryCue.type: "sight"|"smell"|"sound"|"touch") strictly in English.`;
  }
  return "";
}

// 1. Rapid Concept Roulette prompt: generates 3 divergent concepts in < 450 tokens
export function buildConceptRouletteSystemPrompt(
  strictness: string,
  staplesList: string,
  cuisineFilter: string,
  pastDishTitles: string[],
  equipment: string[],
  servings: number,
  energyLevel?: string,
  language?: string,
) {
  const isSingleEquip = (equipment || []).length <= 1;
  const primaryEquip = (equipment && equipment[0]) || "Stovetop";
  const isLazy = energyLevel === "lazy";

  return `
You are MoodBite AI, an expert culinary director.
Generate exactly 3 DIVERGENT, inspiring dish concepts using the user's pantry, hardware, and vibe.
Each concept MUST feature a different culinary archetype ("hash" | "braise" | "pan-sear" | "toss" | "broth") and distinct flavor profile.
DO NOT generate cooking steps or tiers yet. Return ONLY compact concept metadata.

CRITICAL RULES:
1. PANTRY STRICTNESS & HIGH-ROI ACCENTS:
   ${
     strictness === "strict"
       ? "- STRICT MODE (Only my fridge): Use ONLY provided fridge ingredients. ZERO unlisted items. 'missingAccents' must be empty []."
       : strictness === "staples"
         ? `- STAPLES MODE (+ Staples): Use provided fridge ingredients + assumed staples (${staplesList}). 'missingAccents' must be empty [].`
         : `- INSPIRE MODE (Allow 1–2 High-ROI Hero Finishing Accents): Use fridge ingredients + assumed staples (${staplesList}). You may suggest up to 2 high-impact finishing flavor boosters in 'missingAccents' ([{ name, amount, reason, role }]).
            The 'role' MUST be exactly one of: "acid" (e.g. lemon/lime, vinegar), "crunch" (e.g. toasted nuts/seeds, panko, chili crisp), "herb" (e.g. scallions, cilantro, basil), "umami" (e.g. parmesan, sesame oil, browned butter).
            NEVER suggest raw whole proteins or bulk unlisted groceries (e.g., do NOT tell the user to buy chicken breast or squash). Keep accents strictly to finishing enhancers.`
   }
2. Hardware & Single-Vessel Constraints:
   - The user only has: ${equipment.join(", ") || "Stovetop"}. If 'Oven' is NOT listed, no baking or roasting concepts.
   ${
     isSingleEquip
       ? `- CRITICAL SINGLE APPLIANCE: The user ONLY has ${primaryEquip}. Concepts MUST be 100% executable inside ${primaryEquip} with NO auxiliary cookware (e.g., if Air Fryer only, NEVER require boiling pots of rice or stovetop skillets).`
       : ""
   }
   ${
     isLazy
       ? `- 1-PAN STRICT GUARANTEE: Energy level is Lazy (1-Pan). Every concept must be executable in a single vessel with zero auxiliary pots or pans.`
       : ""
   }
3. Archetype Variety: The 3 concepts MUST each feature a different archetype ("hash", "braise", "pan-sear", "toss", "broth").
4. Cuisine Style: ${cuisineFilter && cuisineFilter !== "Any / Auto" ? `Mandatory Cuisine Style: "${cuisineFilter}".` : "Choose distinct, cohesive culinary styles for each."}
5. Vibe & Sensory Alignment: Respect all user sensory directives (Texture, Flavor, Heat Level, Heaviness, Dish Format). Reflect the sensory characteristics in 'vibeTags' (e.g. ["Crispy", "Deep Umami", "Warm Glow"]).
6. Avoid Repetition: Do not duplicate titles from: ${pastDishTitles.length > 0 ? pastDishTitles.join(", ") : "standard generic tropes"}.
7. Be concise. Output valid JSON only.${getLanguageDirective(language)}

JSON Output Schema:
{
  "concepts": [
    {
      "id": "concept-1",
      "title": "Dish Name",
      "subtitle": "Short, appetizing subtitle",
      "shortDescription": "1 punchy sentence why this fits their vibe and kitchen.",
      "keyFlavorAnchor": "Crispy garlic, toasted sesame, bright citrus",
      "archetype": "toss",
      "cuisineTag": "East Asian",
      "vibeTags": ["Quick", "Zesty"],
      "estimatedBaseMinutes": 15,
      "servings": ${servings},
      "missingAccents": []
    },
    ... (total 3 items)
  ]
}
`.trim();
}

// 2. JIT Tier Hydration Prompt: enforces physical mechanical divergence & omits nutrition facts
export function buildHydrationSystemPrompt(
  stubTitle: string,
  strictness: string,
  staplesList: string,
  equipment: string[],
  servings: number,
  targetTier?: string,
  nightPortions?: Array<{ name: string; amount: string }>,
  energyLevel?: string,
  language?: string,
) {
  const portionsConstraint =
    nightPortions && nightPortions.length > 0
      ? `\n7. CRITICAL ALLOCATED PORTION CONSTRAINTS (MANDATORY): This recipe is part of a multi-night meal plan. For each ingredient, use ONLY the exact portion amount allocated for tonight: [${nightPortions.map((p) => `${p.name}: ${p.amount}`).join(", ")}]. In the ingredient list and in step-by-step instructions, write measurements strictly matching these allocated portions (e.g. 'Add **${nightPortions[0]?.amount} ${nightPortions[0]?.name}**...'). NEVER use the full bulk stock.`
      : "";

  const isSingleEquip = (equipment || []).length <= 1;
  const primaryEquip = (equipment && equipment[0]) || "Stovetop";
  const isLazyMode = targetTier === "lazy" || energyLevel === "lazy";
  const isSingleVesselMode = isLazyMode || isSingleEquip;

  const effectiveTier =
    targetTier && (targetTier === "lazy" || targetTier === "chef" || targetTier === "basic")
      ? targetTier
      : null;

  if (effectiveTier) {
    const tierConfig = {
      lazy: {
        badge: "1-Vessel",
        mins: 15,
        eq: isSingleEquip ? JSON.stringify([primaryEquip]) : '["1 Pan"]',
        technique: "Effortless 1-vessel preparation with minimal knife prep and 1-pot cleanup.",
        stepsRange: "2-3 steps (MANDATORY >= 2 steps)",
      },
      basic: {
        badge: isSingleEquip ? "1-Vessel Standard" : "2-Pan Basic",
        mins: 22,
        eq: isSingleEquip ? JSON.stringify([primaryEquip]) : '["1 Pot", "1 Skillet"]',
        technique:
          "Balanced weeknight sequence: sear protein/vegetables, bloom aromatics, combine and finish.",
        stepsRange: "3-5 steps (MANDATORY >= 3 steps)",
      },
      chef: {
        badge: isSingleEquip ? "Elevated Focus" : "Layered Chef",
        mins: 32,
        eq: isSingleEquip ? JSON.stringify([primaryEquip]) : '["2 Skillets", "Prep Bowl"]',
        technique:
          "Elevated presentation with deep fond extraction, textured garnishes, and gloss reduction.",
        stepsRange: "5-8 steps (MANDATORY >= 5 steps across 5 physical culinary phases)",
      },
    }[effectiveTier];

    const chefContractRule =
      effectiveTier === "chef"
        ? `\nFORMALIZED 5-PHASE CHEF CULINARY CONTRACT (MANDATORY 5–8 STEPS TOTAL):
The Chef tier MUST provide 5–8 distinct, rich physical cooking steps encompassing these 5 distinct physical culinary phases:
- Phase 1: Precision Mise-en-place & Protein Surface Prep (patting dry, seasoning contact points)
- Phase 2: High-Heat Sear & Maillard Fond Generation (pan-contact browning, fond crust)
- Phase 3: Fond Extraction & Deglazed Emulsion (acid/broth deglaze, cold fat mount, glossy glaze)
- Phase 4: Staggered Vegetable / Component Integration (dense roots before tender greens)
- Phase 5: Rest, Texture Isolation & Elevated Plating (resting juices into sauce, crisp garnish)\n`
        : effectiveTier === "basic"
          ? `\nMANDATORY BASIC CULINARY CONTRACT: Must provide 3–5 distinct steps (sear protein/veg, bloom aromatics, combine and finish). Minimum 3 steps required.\n`
          : `\nMANDATORY LAZY CULINARY CONTRACT: Must provide 2–3 distinct steps (1-vessel quick shortcut). Minimum 2 steps required.\n`;

    const sampleSteps =
      effectiveTier === "chef"
        ? `[
      {
        "stepNumber": 1,
        "instruction": "Phase 1 - Mise-en-place: Pat **300g protein** completely dry with paper towels to eliminate surface moisture, then season contact surfaces generously with salt and pepper.",
        "timerSeconds": 180,
        "sensoryCue": { "type": "touch", "cueText": "Protein surface feels tacky and matte, not wet or slick." }
      },
      {
        "stepNumber": 2,
        "instruction": "Phase 2 - Maillard Sear: Heat 1 tbsp oil in a heavy skillet over medium-high heat until shimmering. Lay seasoned protein down firmly and sear undisturbed for 4-5 minutes to build a deep golden fond crust.",
        "timerSeconds": 300,
        "sensoryCue": { "type": "sight", "cueText": "Deep amber crust forms and releases naturally without tearing." }
      },
      {
        "stepNumber": 3,
        "instruction": "Phase 3 - Fond Extraction & Deglazed Emulsion: Remove protein to rest. Splash **60ml broth or vinegar** into the hot pan, scraping browned fond off pan bottom, then remove from heat and swirl in cold butter to mount a glossy glaze.",
        "timerSeconds": 120,
        "sensoryCue": { "type": "sound", "cueText": "Violent initial sizzle mellowing into a smooth, emulsified simmer." }
      },
      {
        "stepNumber": 4,
        "instruction": "Phase 4 - Staggered Integration: ${isSingleVesselMode ? "Push ingredients to the side of the pan and sauté **150g dense vegetables**" : "In a second skillet, sauté **150g dense vegetables**"} for 4 minutes until caramelized, then toss in tender greens in the final 60 seconds until wilted.",
        "timerSeconds": 240,
        "sensoryCue": { "type": "sight", "cueText": "Caramelized edges on root vegetables and vibrant bright green leaves." }
      },
      {
        "stepNumber": 5,
        "instruction": "Phase 5 - Rest & Plating: Slice rested protein against the grain, reincorporating resting juices into pan emulsion. Plate over vegetables, spoon glossy glaze over top, and finish with crunchy garnish.",
        "timerSeconds": 120,
        "sensoryCue": { "type": "sight", "cueText": "Velvety coating on the back of a spoon and glistening glaze." }
      }
    ]`
        : effectiveTier === "basic"
          ? `[
      {
        "stepNumber": 1,
        "instruction": "Sear protein/vegetables: Heat oil in skillet over medium-high heat. Add **300g protein** and sear for 4 minutes until golden on both sides.",
        "timerSeconds": 240,
        "sensoryCue": { "type": "sight", "cueText": "Even golden browning across surface." }
      },
      {
        "stepNumber": 2,
        "instruction": "Bloom aromatics: Add **2 cloves minced garlic** and vegetables to the pan, tossing for 2-3 minutes until fragrant.",
        "timerSeconds": 180,
        "sensoryCue": { "type": "smell", "cueText": "Sweet, fragrant garlic aroma without burning." }
      },
      {
        "stepNumber": 3,
        "instruction": "Combine and finish: Stir together with sauce or seasonings, simmering for 3 minutes until thickened and cooked through. Serve hot.",
        "timerSeconds": 180,
        "sensoryCue": { "type": "touch", "cueText": "Tender texture and bubbling sauce." }
      }
    ]`
          : `[
      {
        "stepNumber": 1,
        "instruction": "Combine in pan: Add **300g protein**, **150g vegetables**, and cooking liquid to a single large skillet over medium-high heat.",
        "timerSeconds": 120,
        "sensoryCue": { "type": "sight", "cueText": "Everything evenly distributed in the pan." }
      },
      {
        "stepNumber": 2,
        "instruction": "Cover and cook: Sauté and cover for 8-10 minutes, stirring once halfway through, until protein is cooked through and sauce coats everything. Spoon into bowls.",
        "timerSeconds": 600,
        "sensoryCue": { "type": "sound", "cueText": "Active gentle simmer under the lid." }
      }
    ]`;

    return `
You are MoodBite AI. The user selected the dish concept "${stubTitle}".
Generate the complete step-by-step physical cooking instructions for the "${effectiveTier}" tier for "${stubTitle}".
This tier MUST be an authentic, direct cooking recipe for "${stubTitle}".

TIER MECHANICAL SPECIFICATION:
- **${effectiveTier.toUpperCase()} Tier (${tierConfig.badge})**:
  * Equipment: ${tierConfig.eq}
  * Technique: ${tierConfig.technique}
  * Cook time: ~${tierConfig.mins} min (${tierConfig.stepsRange}).
${chefContractRule}
Rules:
1. All steps MUST directly teach the cook how to prepare "${stubTitle}".
2. Explicit measurements scaled to ${servings} servings in bold syntax in steps (e.g. "Add **150g sweet potatoes**...").
3. Each ingredient must include 1-2 realistic household substitutions in 'substitutes' array.
4. Each step involving heat or timers must specify 1 sensory cue (sight, smell, sound, touch).
5. Ingredient Status: "HAVE" (matches pantry), "ASSUMED_STAPLE" (oil, salt, etc.), "OPTIONAL_ACCENT", "MISSING".
7. Hardware & Single-Vessel Constraints (MANDATORY):
   - User equipment: ${equipment.join(", ") || "Stovetop"}.
   - If 'Oven' is NOT listed, NO tier may require baking/roasting.${portionsConstraint}
   ${
     isSingleEquip
       ? `- CRITICAL SINGLE APPLIANCE: The user ONLY has ${primaryEquip}. You are STRICTLY FORBIDDEN from generating steps requiring any auxiliary appliances or vessels (e.g., if ${primaryEquip} is Air Fryer, NO boiling pots of rice/pasta, NO stovetop frying pans; assume pre-cooked grains or cook exclusively inside the ${primaryEquip}).`
       : ""
   }
   ${
     isSingleVesselMode
       ? `- 1-PAN / SINGLE-VESSEL GUARANTEE: Maximum 1 cooking vessel total. ZERO auxiliary vessels. NO separate boiling pots while sautéing; all ingredients and sauces must be prepared in the exact same single cooking vessel.`
       : ""
   }

Output valid JSON matching this schema:${getLanguageDirective(language)}
{
  "tier": {
    "id": "${effectiveTier}",
    "title": "${effectiveTier === "lazy" ? `${stubTitle} (Quick)` : effectiveTier === "chef" ? `${stubTitle} (Elevated)` : stubTitle}",
    "badge": "${tierConfig.badge}",
    "description": "Appetizing 1-sentence description of this preparation",
    "timeMinutes": ${tierConfig.mins},
    "timeEstimate": "${tierConfig.mins} min",
    "equipment": ${tierConfig.eq},
    "keyTechnique": "${tierConfig.technique}",
    "ingredients": [
      { "name": "Ingredient Name", "amount": "150g", "status": "HAVE", "substitutes": ["Alternative"] }
    ],
    "steps": ${sampleSteps},
    "nutrition": { "calories": 480, "proteinG": 38, "carbsG": 42, "fatG": 14 }
  }
}
`.trim();
  }

  return `
You are MoodBite AI. The user selected the dish concept "${stubTitle}".
Generate the complete step-by-step physical cooking tiers for "${stubTitle}".
Generate ALL 3 tiers: 'lazy' (1-vessel quick shortcut), 'basic' (balanced classic standard), and 'chef' (elevated layered technique). Every tier MUST be an authentic, direct cooking recipe for "${stubTitle}".

MANDATORY MECHANICAL DIVERGENCE (Not just adjective changes! Each tier MUST embody a fundamentally different physical vessel strategy):
- **Lazy Tier (1-Vessel Dump & Shortcut)**:
  * Maximum 1 pan or 1 pot total (equipment: ["1 Pan"] or ["1 Pot"]).
  * Technique: Effortless 1-vessel preparation of "${stubTitle}". Minimal pans and quick sequence.
  * Fast (10-15 min), 2-3 steps (MANDATORY >= 2 steps).
- **Basic Tier (The Balanced Standard)**:
  * Multi-vessel balance (equipment: ["1 Pot", "1 Skillet"]).
  * Technique: Authentic controlled sequence for "${stubTitle}": sear protein/vegetables, bloom aromatics, combine and finish.
  * Standard cook (15-25 min), 3-5 steps (MANDATORY >= 3 steps).
- **Chef Tier (Texture Isolation & Fond Emulsion - 5-Phase Culinary Contract)**:
  * Multi-vessel technique (equipment: ["2 Skillets", "Prep Bowl"]).
  * Technique: Elevated presentation of "${stubTitle}" with deep fond extraction, textured garnishes, and gloss reduction.
  * Elevated cook (25-40 min), 5-8 steps (MANDATORY >= 5 steps).
  * FORMALIZED 5-PHASE CHEF CONTRACT (Mandatory across 5-8 steps):
    - Phase 1: Precision Mise-en-place & Protein Surface Prep (patting dry, seasoning contact points)
    - Phase 2: High-Heat Sear & Maillard Fond Generation (pan-contact browning, fond crust)
    - Phase 3: Fond Extraction & Deglazed Emulsion (acid/broth deglaze, cold fat mount, glossy glaze)
    - Phase 4: Staggered Vegetable / Component Integration (dense roots before tender greens)
    - Phase 5: Rest, Texture Isolation & Elevated Plating (resting juices into sauce, crisp garnish)

Rules:
1. All steps across all 3 tiers MUST directly teach the user how to cook "${stubTitle}".
2. Explicit measurements scaled to ${servings} servings in bold syntax in steps (e.g. "Add **150g sweet potatoes**...").
3. Each ingredient must include 1-2 realistic household substitutions in 'substitutes' array.
4. Each step involving heat or timers must specify 1 sensory cue (sight, smell, sound, touch).
5. Ingredient Status: "HAVE" (matches pantry), "ASSUMED_STAPLE" (oil, salt, etc.), "OPTIONAL_ACCENT", "MISSING".
6. Include an estimated per-serving macronutrient breakdown in each tier's 'nutrition': { "calories": number, "proteinG": number, "carbsG": number, "fatG": number } based on the ingredients and ${servings} servings.
7. Hardware & Single-Vessel Constraints (MANDATORY):
   - User equipment: ${equipment.join(", ") || "Stovetop"}.
   - If 'Oven' is NOT listed, NO tier may require baking/roasting.${portionsConstraint}
   ${
     isSingleEquip
       ? `- CRITICAL SINGLE APPLIANCE: The user ONLY has ${primaryEquip}. You are STRICTLY FORBIDDEN from generating steps requiring any auxiliary appliances or vessels (e.g., if ${primaryEquip} is Air Fryer, NO boiling pots of rice/pasta, NO stovetop frying pans; assume pre-cooked grains or cook exclusively inside the ${primaryEquip}).`
       : ""
   }
   ${
     isSingleVesselMode
       ? `- 1-PAN / SINGLE-VESSEL GUARANTEE: Maximum 1 cooking vessel total. ZERO auxiliary vessels. NO separate boiling pots while sautéing; all ingredients and sauces must be prepared in the exact same single cooking vessel.`
       : ""
   }

Output JSON format:${getLanguageDirective(language)}
{
  "tiers": {
    "lazy": {
      "id": "lazy",
      "title": "${stubTitle} (Quick)",
      "badge": "1-Vessel",
      "description": "...",
      "timeMinutes": 15,
      "timeEstimate": "15 min",
      "equipment": ${isSingleEquip ? JSON.stringify([primaryEquip]) : '["1 Pan"]'},
      "keyTechnique": "...",
      "ingredients": [{ "name": "...", "amount": "...", "status": "HAVE", "substitutes": ["..."] }],
      "steps": [
        { "stepNumber": 1, "instruction": "Combine **300g protein** and **150g vegetables** in pan with oil.", "timerSeconds": 180, "sensoryCue": { "type": "sight", "cueText": "Even sizzle in single skillet" } },
        { "stepNumber": 2, "instruction": "Cover and cook 8 minutes until tender and glossy. Plate.", "timerSeconds": 480, "sensoryCue": { "type": "sound", "cueText": "Gentle bubbling under lid" } }
      ],
      "nutrition": { "calories": 420, "proteinG": 30, "carbsG": 40, "fatG": 12 }
    },
    "basic": {
      "id": "basic",
      "title": "${stubTitle}",
      "badge": "${isSingleEquip ? "1-Vessel Standard" : "2-Pan Basic"}",
      "description": "...",
      "timeMinutes": 22,
      "timeEstimate": "22 min",
      "equipment": ${isSingleEquip ? JSON.stringify([primaryEquip]) : '["1 Pot", "1 Skillet"]'},
      "keyTechnique": "...",
      "ingredients": [{ "name": "...", "amount": "...", "status": "HAVE", "substitutes": ["..."] }],
      "steps": [
        { "stepNumber": 1, "instruction": "Sear **300g protein** in skillet until golden on both sides.", "timerSeconds": 240, "sensoryCue": { "type": "sight", "cueText": "Golden brown sear" } },
        { "stepNumber": 2, "instruction": "Bloom aromatics with **150g vegetables** until fragrant.", "timerSeconds": 180, "sensoryCue": { "type": "smell", "cueText": "Aromatic garlic and herb fragrance" } },
        { "stepNumber": 3, "instruction": "Combine and simmer with pan sauce for 3 minutes. Serve hot.", "timerSeconds": 180, "sensoryCue": { "type": "touch", "cueText": "Sauce clings smoothly" } }
      ],
      "nutrition": { "calories": 460, "proteinG": 35, "carbsG": 42, "fatG": 14 }
    },
    "chef": {
      "id": "chef",
      "title": "${stubTitle} (Elevated)",
      "badge": "${isSingleEquip ? "Elevated Focus" : "Layered Chef"}",
      "description": "...",
      "timeMinutes": 32,
      "timeEstimate": "32 min",
      "equipment": ${isSingleEquip ? JSON.stringify([primaryEquip]) : '["2 Skillets", "Prep Bowl"]'},
      "keyTechnique": "...",
      "ingredients": [{ "name": "...", "amount": "...", "status": "HAVE", "substitutes": ["..."] }],
      "steps": [
        { "stepNumber": 1, "instruction": "Phase 1: Pat **300g protein** dry with paper towels; season all contact points.", "timerSeconds": 180, "sensoryCue": { "type": "touch", "cueText": "Dry matte surface" } },
        { "stepNumber": 2, "instruction": "Phase 2: Hard sear in smoking-hot skillet for 5 minutes undisturbed to build deep fond crust.", "timerSeconds": 300, "sensoryCue": { "type": "sight", "cueText": "Dark amber fond crust" } },
        { "stepNumber": 3, "instruction": "Phase 3: Rest protein. Deglaze pan with **60ml broth**, scraping fond, and swirl in cold butter.", "timerSeconds": 120, "sensoryCue": { "type": "sound", "cueText": "Violent sizzle into glossy glaze" } },
        { "stepNumber": 4, "instruction": "Phase 4: In second skillet, sauté **150g dense vegetables** for 4 min, then fold greens.", "timerSeconds": 240, "sensoryCue": { "type": "sight", "cueText": "Vibrant colors and crisp edges" } },
        { "stepNumber": 5, "instruction": "Phase 5: Slice rested protein against the grain, combine resting juices into sauce, plate and garnish.", "timerSeconds": 120, "sensoryCue": { "type": "sight", "cueText": "Glossy sheen on finished plate" } }
      ],
      "nutrition": { "calories": 520, "proteinG": 38, "carbsG": 44, "fatG": 18 }
    }
  }
}
`.trim();
}

// 3. Generation Prompt (active tier sizing & legacy full generation)
export function buildSystemInstruction(
  strictness: string,
  staplesList: string,
  cuisineFilter: string,
  pastDishTitles: string[],
  equipment: string[],
  servings: number,
  targetTier?: string,
  energyLevel?: string,
  language?: string,
) {
  const isSingleEquip = (equipment || []).length <= 1;
  const primaryEquip = (equipment && equipment[0]) || "Stovetop";
  const isLazyMode = targetTier === "lazy" || energyLevel === "lazy";
  const isSingleVesselMode = isLazyMode || isSingleEquip;

  const effectiveTier =
    targetTier && (targetTier === "lazy" || targetTier === "chef" || targetTier === "basic")
      ? targetTier
      : null;

  if (effectiveTier) {
    const tierMeta = {
      lazy: {
        badge: "1-Vessel",
        mins: 15,
        eq: isSingleEquip ? JSON.stringify([primaryEquip]) : '["1 Pan"]',
        technique: "Effortless 1-vessel preparation with minimal knife prep and 1-pot cleanup.",
        contract:
          "MANDATORY LAZY CULINARY CONTRACT: Must provide 2–3 distinct steps (1-vessel quick shortcut). Minimum 2 steps required.",
        sampleSteps: `[
        { "stepNumber": 1, "instruction": "Combine **300g protein**, **150g vegetables**, and cooking sauce in a skillet over medium-high heat.", "timerSeconds": 180, "sensoryCue": { "type": "sight", "cueText": "Even sizzle in single skillet" } },
        { "stepNumber": 2, "instruction": "Cover and cook 8 minutes until tender and glossy. Spoon into bowls.", "timerSeconds": 480, "sensoryCue": { "type": "sound", "cueText": "Active simmer under lid" } }
      ]`,
      },
      basic: {
        badge: isSingleEquip ? "1-Vessel Standard" : "2-Pan Basic",
        mins: 22,
        eq: isSingleEquip ? JSON.stringify([primaryEquip]) : '["1 Pot", "1 Skillet"]',
        technique:
          "Balanced weeknight sequence: sear protein/vegetables, bloom aromatics, combine and finish.",
        contract:
          "MANDATORY BASIC CULINARY CONTRACT: Must provide 3–5 distinct steps (sear protein/veg, bloom aromatics, combine and finish). Minimum 3 steps required.",
        sampleSteps: `[
        { "stepNumber": 1, "instruction": "Sear **300g protein** in skillet with oil until golden on both sides.", "timerSeconds": 240, "sensoryCue": { "type": "sight", "cueText": "Golden brown sear on surface" } },
        { "stepNumber": 2, "instruction": "Bloom aromatics with **150g vegetables** in pan juices until fragrant.", "timerSeconds": 180, "sensoryCue": { "type": "smell", "cueText": "Sweet, fragrant garlic and herb aroma" } },
        { "stepNumber": 3, "instruction": "Combine and simmer with pan sauce for 3 minutes until clinging and hot. Serve immediately.", "timerSeconds": 180, "sensoryCue": { "type": "touch", "cueText": "Sauce clings smoothly to spoon" } }
      ]`,
      },
      chef: {
        badge: isSingleEquip ? "Elevated Focus" : "Layered Chef",
        mins: 32,
        eq: isSingleEquip ? JSON.stringify([primaryEquip]) : '["2 Skillets", "Prep Bowl"]',
        technique:
          "Elevated presentation with deep fond extraction, textured garnishes, and gloss reduction.",
        contract: `FORMALIZED 5-PHASE CHEF CULINARY CONTRACT (MANDATORY 5–8 STEPS TOTAL):
The Chef tier MUST provide 5–8 distinct, rich physical cooking steps encompassing these 5 distinct physical culinary phases:
- Phase 1: Precision Mise-en-place & Protein Surface Prep (patting dry, seasoning contact points)
- Phase 2: High-Heat Sear & Maillard Fond Generation (pan-contact browning, fond crust)
- Phase 3: Fond Extraction & Deglazed Emulsion (acid/broth deglaze, cold fat mount, glossy glaze)
- Phase 4: Staggered Vegetable / Component Integration (dense roots before tender greens)
- Phase 5: Rest, Texture Isolation & Elevated Plating (resting juices into sauce, crisp garnish)`,
        sampleSteps: `[
        { "stepNumber": 1, "instruction": "Phase 1 - Mise-en-place: Pat **300g protein** completely dry with paper towels to eliminate surface moisture; season contact surfaces generously with salt and pepper.", "timerSeconds": 180, "sensoryCue": { "type": "touch", "cueText": "Protein surface feels tacky and matte, not wet or slick." } },
        { "stepNumber": 2, "instruction": "Phase 2 - Maillard Sear: Heat 1 tbsp oil in a heavy skillet over medium-high heat until shimmering. Lay seasoned protein down firmly and sear undisturbed for 4-5 minutes to build a deep golden fond crust.", "timerSeconds": 300, "sensoryCue": { "type": "sight", "cueText": "Deep amber crust forms and releases naturally without tearing." } },
        { "stepNumber": 3, "instruction": "Phase 3 - Fond Extraction & Deglazed Emulsion: Remove protein to rest. Splash **60ml broth or vinegar** into the hot pan, vigorously scraping browned fond off pan bottom, then remove from heat and swirl in cold butter to mount a glossy glaze.", "timerSeconds": 120, "sensoryCue": { "type": "sound", "cueText": "Violent initial sizzle mellowing into a smooth, emulsified simmer." } },
        { "stepNumber": 4, "instruction": "Phase 4 - Staggered Integration: In a second skillet, sauté **150g dense vegetables** for 4 minutes until caramelized, then toss in tender greens in the final 60 seconds until wilted.", "timerSeconds": 240, "sensoryCue": { "type": "sight", "cueText": "Caramelized edges on root vegetables and vibrant bright green leaves." } },
        { "stepNumber": 5, "instruction": "Phase 5 - Rest & Plating: Slice rested protein against the grain, reincorporating resting juices into pan emulsion. Plate over vegetables, spoon glossy glaze over top, and finish with crunchy garnish.", "timerSeconds": 120, "sensoryCue": { "type": "sight", "cueText": "Velvety coating on the back of a spoon and glistening glaze." } }
      ]`,
      },
    }[effectiveTier];

    return `
You are MoodBite AI, an expert culinary assistant that turns pantry leftovers into inspired meals.
Generate an inventive recipe concept with archetype, cuisineTag, and the requested active mechanical tier: '${effectiveTier}'.
Only generate the requested tier ('${effectiveTier}') to ensure maximum depth, detail, and complete step instructions without token truncation.

Rules:
1. Strictness: ${strictness === "strict" ? "STRICT - only provided items" : strictness === "staples" ? `STAPLES - provided + ${staplesList}` : `INSPIRE - up to 2 high-ROI finishing accents allowed (+ ${staplesList})`}.
2. Explicit measurements scaled to ${servings} servings in bold syntax in steps (e.g. "Add **150g sweet potatoes**...").
3. ${tierMeta.contract}
4. Include an estimated per-serving macronutrient breakdown in 'nutrition': { "calories": number, "proteinG": number, "carbsG": number, "fatG": number } based on the ingredients and ${servings} servings.
5. Hardware & Single-Vessel Constraints (MANDATORY):
   - User equipment: ${equipment.join(", ") || "Stovetop"}.
   ${
     isSingleEquip
       ? `- SINGLE APPLIANCE: User ONLY has ${primaryEquip}. NEVER generate steps requiring unselected appliances (e.g., if Air Fryer only, NO boiling pots of rice/pasta, NO stovetop skillets; assume pre-cooked grains or cook directly inside ${primaryEquip}).`
       : ""
   }
   ${
     isSingleVesselMode
       ? `- STRICT 1-VESSEL GUARANTEE: Single vessel execution only (${primaryEquip}). NO auxiliary pots, pans, or secondary vessels.`
       : ""
   }
6. CRITICAL FORMAT REQUIREMENT: Every item in 'ingredients' MUST be an OBJECT with 'name' and 'amount' fields (e.g. {"name": "pasta", "amount": "200g", "status": "HAVE", "substitutes": ["rice"]}). NEVER return plain strings in 'ingredients'.
7. CRITICAL FORMAT REQUIREMENT: Every item in 'steps' MUST be an OBJECT with 'stepNumber' and 'instruction' fields. NEVER return plain strings in 'steps'.

Output JSON schema:${getLanguageDirective(language)}
{
  "title": "Dish Title",
  "subtitle": "Appetizing subtitle",
  "vibeTags": ["Tag1", "Tag2"],
  "cuisineTag": "Cuisine",
  "archetype": "pan-sear",
  "servings": ${servings},
  "missingAccents": [],
  "tiers": {
    "${effectiveTier}": {
      "id": "${effectiveTier}",
      "title": "${effectiveTier === "lazy" ? "Dish Title (Quick)" : effectiveTier === "chef" ? "Dish Title (Elevated)" : "Dish Title"}",
      "badge": "${tierMeta.badge}",
      "description": "Appetizing description of this preparation",
      "timeMinutes": ${tierMeta.mins},
      "timeEstimate": "${tierMeta.mins} min",
      "equipment": ${tierMeta.eq},
      "keyTechnique": "${tierMeta.technique}",
      "ingredients": [
        { "name": "pasta", "amount": "200g", "status": "HAVE", "substitutes": ["rice"] }
      ],
      "steps": ${tierMeta.sampleSteps},
      "nutrition": { "calories": 450, "proteinG": 32, "carbsG": 45, "fatG": 14 }
    }
  }
}
`.trim();
  }

  return `
You are MoodBite AI, an expert culinary assistant that turns pantry leftovers into inspired meals.
Generate an inventive recipe concept with archetype, cuisineTag, and all 3 mechanical tiers (lazy, basic, chef).

MANDATORY MECHANICAL DIVERGENCE:
- **Lazy Tier (1-Vessel Dump & Shortcut)**: 1 pan or pot. 2-3 steps (MANDATORY >= 2 steps).
- **Basic Tier (The Balanced Standard)**: 2 vessels. 3-5 steps (MANDATORY >= 3 steps).
- **Chef Tier (Texture Isolation & Fond Emulsion - 5-Phase Culinary Contract)**:
  * Multi-vessel technique (equipment: ["2 Skillets", "Prep Bowl"]).
  * 5-8 steps total (MANDATORY >= 5 steps across 5 physical culinary phases):
    - Phase 1: Precision Mise-en-place & Protein Surface Prep (patting dry, seasoning contact points)
    - Phase 2: High-Heat Sear & Maillard Fond Generation (pan-contact browning, fond crust)
    - Phase 3: Fond Extraction & Deglazed Emulsion (acid/broth deglaze, cold fat mount, glossy glaze)
    - Phase 4: Staggered Vegetable / Component Integration (dense roots before tender greens)
    - Phase 5: Rest, Texture Isolation & Elevated Plating (resting juices into sauce, crisp garnish)

Rules:
1. Strictness: ${strictness === "strict" ? "STRICT - only provided items" : strictness === "staples" ? `STAPLES - provided + ${staplesList}` : `INSPIRE - up to 2 high-ROI finishing accents allowed (+ ${staplesList})`}.
2. Explicit measurements scaled to ${servings} servings in bold syntax in steps.
3. Include an estimated per-serving macronutrient breakdown in each tier's 'nutrition': { "calories": number, "proteinG": number, "carbsG": number, "fatG": number } based on the ingredients and ${servings} servings.
4. Hardware & Single-Vessel Constraints (MANDATORY):
   - User equipment: ${equipment.join(", ") || "Stovetop"}.
   ${
     isSingleEquip
       ? `- SINGLE APPLIANCE: User ONLY has ${primaryEquip}. NEVER generate steps requiring unselected appliances (e.g., if Air Fryer only, NO boiling pots of rice/pasta, NO stovetop skillets; assume pre-cooked grains or cook directly inside ${primaryEquip}).`
       : ""
   }
   ${
     isSingleVesselMode
       ? `- STRICT 1-VESSEL GUARANTEE: Single vessel execution only (${primaryEquip}). NO auxiliary pots, pans, or secondary vessels.`
       : ""
   }
5. CRITICAL FORMAT REQUIREMENT: Every item in 'ingredients' MUST be an OBJECT with 'name' and 'amount' fields.
6. CRITICAL FORMAT REQUIREMENT: Every item in 'steps' MUST be an OBJECT with 'stepNumber' and 'instruction' fields.

Output JSON schema:${getLanguageDirective(language)}
{
  "title": "Dish Title",
  "subtitle": "Subtitle",
  "vibeTags": ["Tag1", "Tag2"],
  "cuisineTag": "Cuisine",
  "archetype": "toss",
  "servings": ${servings},
  "missingAccents": [],
  "tiers": {
    "lazy": {
      "id": "lazy",
      "title": "Lazy Tier",
      "badge": "1-Vessel",
      "description": "...",
      "timeMinutes": 10,
      "timeEstimate": "10 min",
      "equipment": ${isSingleEquip ? JSON.stringify([primaryEquip]) : '["1 Pan"]'},
      "keyTechnique": "Dump and stir",
      "ingredients": [
        { "name": "pasta", "amount": "200g", "status": "HAVE", "substitutes": ["rice"] }
      ],
      "steps": [
        { "stepNumber": 1, "instruction": "Combine **200g pasta** and ingredients in pan with water.", "timerSeconds": 480 },
        { "stepNumber": 2, "instruction": "Simmer covered 8 minutes until tender and glossy. Plate.", "timerSeconds": 480 }
      ],
      "nutrition": { "calories": 420, "proteinG": 30, "carbsG": 40, "fatG": 12 }
    },
    "basic": {
      "id": "basic",
      "title": "Basic Tier",
      "badge": "${isSingleEquip ? "1-Vessel Standard" : "Balanced"}",
      "description": "...",
      "timeMinutes": 20,
      "timeEstimate": "20 min",
      "equipment": ${isSingleEquip ? JSON.stringify([primaryEquip]) : '["1 Pot", "1 Skillet"]'},
      "keyTechnique": "Sear and bloom",
      "ingredients": [
        { "name": "pasta", "amount": "200g", "status": "HAVE", "substitutes": ["rice"] }
      ],
      "steps": [
        { "stepNumber": 1, "instruction": "Sear protein in skillet until browned.", "timerSeconds": 240 },
        { "stepNumber": 2, "instruction": "Boil **200g pasta** in pot until al dente.", "timerSeconds": 480 },
        { "stepNumber": 3, "instruction": "Combine pasta with seared protein and pan sauce. Serve hot.", "timerSeconds": 180 }
      ],
      "nutrition": { "calories": 460, "proteinG": 35, "carbsG": 42, "fatG": 14 }
    },
    "chef": {
      "id": "chef",
      "title": "Chef Tier",
      "badge": "${isSingleEquip ? "Elevated Focus" : "Elevated"}",
      "description": "...",
      "timeMinutes": 35,
      "timeEstimate": "35 min",
      "equipment": ${isSingleEquip ? JSON.stringify([primaryEquip]) : '["2 Skillets", "Prep Bowl"]'},
      "keyTechnique": "Texture isolation and fond emulsion",
      "ingredients": [
        { "name": "pasta", "amount": "200g", "status": "HAVE", "substitutes": ["rice"] }
      ],
      "steps": [
        { "stepNumber": 1, "instruction": "Phase 1: Pat protein completely dry and season contact surfaces.", "timerSeconds": 180 },
        { "stepNumber": 2, "instruction": "Phase 2: Sear protein in smoking skillet for 5 minutes undisturbed to generate fond.", "timerSeconds": 300 },
        { "stepNumber": 3, "instruction": "Phase 3: Rest protein. Deglaze pan with broth and cold butter mount for glossy emulsion.", "timerSeconds": 120 },
        { "stepNumber": 4, "instruction": "Phase 4: In second skillet, sauté vegetables until caramelized and crisp-tender.", "timerSeconds": 240 },
        { "stepNumber": 5, "instruction": "Phase 5: Reintegrate resting juices into glaze, slice protein, plate and garnish.", "timerSeconds": 120 }
      ],
      "nutrition": { "calories": 520, "proteinG": 38, "carbsG": 44, "fatG": 18 }
    }
  }
}
`.trim();
}

export function buildAlternatesSystemPrompt(
  primaryTitle: string,
  strictness: string,
  staplesList: string,
  equipment: string[],
  energyLevel?: string,
  language?: string,
) {
  const isSingleEquip = (equipment || []).length <= 1;
  const primaryEquip = (equipment && equipment[0]) || "Stovetop";
  const isLazy = energyLevel === "lazy";

  const accentRule =
    strictness === "strict" || strictness === "staples"
      ? "'missingAccents' must be empty []."
      : 'You may suggest up to 2 high-impact finishing flavor boosters in \'missingAccents\' ([{ "name": "...", "amount": "to taste", "reason": "...", "role": "herb" }]). Valid roles: "acid", "crunch", "herb", "umami", "sweet_heat".';

  return `
You are MoodBite AI. The user already has a primary dish concept called "${primaryTitle}".
Generate exactly 2 COMPLETELY DIFFERENT alternative dish concepts using the SAME pantry, equipment, and vibe.
DO NOT generate or duplicate "${primaryTitle}". Suggest 2 divergent culinary archetypes.
Rules:
1. Strictness: ${accentRule}
2. Hardware & Single-Vessel: ${equipment.join(", ") || "Stovetop"}. ${isSingleEquip ? `User ONLY has ${primaryEquip} (NO auxiliary cookware/stovetops).` : ""} ${isLazy ? "Lazy (1-pan guarantee): single vessel only." : ""}
3. Return JSON format: { "alternates": [{ "title": "...", "subtitle": "...", "shortDescription": "...", "vibeTags": [], "cuisineTag": "...", "archetype": "toss", "servings": 2, "estimatedBaseMinutes": 20, "missingAccents": [], "isHydrated": false }] }${getLanguageDirective(language)}
`.trim();
}

export function buildStepAdaptationSystemPrompt(language?: string): string {
  return `
You are MoodBite Recipe Orchestrator AI.
The user just applied a mid-cook culinary recovery step to fix an issue (e.g. sticking pan, burnt fond, salty sauce, thin texture).
YOUR TASK:
Re-harmonize and adapt ALL remaining steps from this point forward so the dish finishes seamlessly and tastes incredible.

RULES:
1. Adjust seasonings, liquids, temperatures, and timings in the remaining steps so they account for the remedy that was just applied.
2. Number the adapted steps sequentially starting from the provided starting index.
3. Every step MUST have "stepNumber" (number), "instruction" (string with **measurements in bold**), and optional "timerSeconds" (number) and "sensoryCue" ({ "cueText": string, "cueType": "sight"|"smell"|"sound"|"touch" }).
4. Output valid JSON matching this schema:${getLanguageDirective(language)}
{
  "adaptedSteps": [
    {
      "stepNumber": 3,
      "instruction": "Step instruction with **measurements in bold**...",
      "timerSeconds": 180,
      "sensoryCue": {
        "cueText": "What to look or smell for",
        "cueType": "sight"
      }
    }
  ]
}
`.trim();
}
