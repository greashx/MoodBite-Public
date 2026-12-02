import { resolveEnglishCanonicalIngredient } from "../../../i18n/culinaryDictionary";
import type {
  CookingStep,
  SerializedAstNode,
  SerializedAstTarget,
  WhileWaitingTask,
} from "../../types";
import {
  isBonelessCutletPoultry,
  isColdEmulsionOrDipSauce,
  isCouscousStarch,
  isDrySpiceOrSeasoning,
  isFreshSaladOrCoolItem,
  isMeltingOrSoftCheese,
  isOatPorridgeStarch,
  isRawAbsorptionGrain,
  isRawBoilPasta,
  isReadyOrFlatbreadStarch,
  isSugarOrThickPasteGlaze,
  isSweetFruitItem,
  type PrepCutType,
} from "../cookingDag";
import { localizeSensoryCueForLocale } from "./sensoryCueCatalog";

/**
 * MoodBite Engine 4.0 — Wave 5.3a:
 * Canonical English Surface Realizer for Serialized AST Nodes
 *
 * Single source of truth for English DAG AST realization so both initial
 * English synthesis and RU/DE -> EN round-trips are 100% bit-for-bit identical.
 */

function canon(name: string): string {
  const trimmed = (name || "").trim();
  if (!trimmed) return "";
  return (resolveEnglishCanonicalIngredient(trimmed) || trimmed).toLowerCase();
}

function formatBoldList(names: string[]): string {
  const unique = Array.from(new Set(names.filter(Boolean)));
  if (unique.length === 0) return "";
  if (unique.length === 1) return `**${unique[0]}**`;
  if (unique.length === 2) return `**${unique[0]}** and **${unique[1]}**`;
  const head = unique
    .slice(0, -1)
    .map((n) => `**${n}**`)
    .join(", ");
  return `${head}, and **${unique[unique.length - 1]}**`;
}

function formatPrepAction(cut: PrepCutType, names: string[], saltStaple?: string): string {
  const items = formatBoldList(names);
  switch (cut) {
    case "pat_dry":
      return `pat ${items} thoroughly dry with a paper towel${saltStaple ? ` and season with **${saltStaple}**` : ""}`;
    case "cube":
      return `cut ${items} into even 2 cm cubes`;
    case "dice":
      return `dice ${items}`;
    case "slice": {
      const poultryNames = names.filter((n) => isBonelessCutletPoultry(canon(n)));
      const otherNames = names.filter((n) => !isBonelessCutletPoultry(canon(n)));
      const subClauses: string[] = [];
      if (poultryNames.length > 0) {
        subClauses.push(
          `pat ${formatBoldList(poultryNames)} dry with a paper towel, slice into even 1.5 cm cutlets${saltStaple ? `, and season with **${saltStaple}**` : ""}`,
        );
      }
      if (otherNames.length > 0) {
        subClauses.push(`thinly slice ${formatBoldList(otherNames)}`);
      }
      return subClauses.join("; ");
    }
    case "florets":
      return `trim ${items} into bite-sized florets`;
    case "mince":
      return `finely mince ${items}`;
    case "tear":
      return `roughly tear ${items}`;
    case "whisk":
      return `whisk ${items} vigorously in a bowl until smooth`;
    case "rinse":
      return `rinse and drain ${items}`;
    case "whole":
    default:
      return `measure out ${items}`;
  }
}

function cutAdjectivePrefix(cut: PrepCutType): string {
  switch (cut) {
    case "dice":
      return "diced ";
    case "cube":
      return "cubed ";
    case "slice":
      return "sliced ";
    case "florets":
      return "bite-sized ";
    case "mince":
      return "minced ";
    case "tear":
      return "torn ";
    default:
      return "";
  }
}

function formatDurationPhrase(seconds: number): string {
  if (seconds < 90) return `${seconds} seconds`;
  const mins = Math.max(1, Math.round(seconds / 60));
  return mins === 1 ? "1 minute" : `${mins} minutes`;
}

export function realizeAstNodeTextEn(
  node: SerializedAstNode,
  seasoningStaples: { salt?: string | undefined; pepper?: string | undefined },
): string {
  const durStr = formatDurationPhrase(node.durationSeconds);
  const targetNames = node.immediateTargets.map((t) => t.name);
  const boldTargets = formatBoldList(targetNames);
  const cuisineLower = (node.cuisineFilter || "").toLowerCase();

  // 1. PREP NODE
  if (node.operation === "prep") {
    const groupedByCut = new Map<PrepCutType, string[]>();
    for (const t of node.immediateTargets) {
      const cut = (t.cut || "whole") as PrepCutType;
      const list = groupedByCut.get(cut) || [];
      list.push(t.name);
      groupedByCut.set(cut, list);
    }
    const clauses: string[] = [];
    for (const [cut, names] of groupedByCut.entries()) {
      clauses.push(formatPrepAction(cut, names, seasoningStaples.salt));
    }
    if (clauses.length === 0) {
      return "Organize your ingredients next to the workspace for smooth, uninterrupted cooking.";
    }
    const joined = clauses.join("; ");
    return `${joined.charAt(0).toUpperCase() + joined.slice(1)}.`;
  }

  // 1b. CHEF AROMATIC FAT BLOOM / TADKA INFUSION NODE
  if (node.operation === "bloom_infuse") {
    const vesselAction =
      node.applianceMode === "instant_pot"
        ? `Warm ${node.cookingFat ? `**${node.cookingFat}**` : "oil"} in the Instant Pot inner pot on Sauté mode`
        : `Warm ${node.cookingFat ? `**${node.cookingFat}**` : "oil"} ${node.vesselPhrase} over gentle medium heat`;
    const bloomTargets = boldTargets || "crushed spices";
    return `${vesselAction}. Add ${bloomTargets} and bloom for 45 seconds, swirling continuously until fragrant so essential oils infuse the fat without browning or scorching.`.replace(
      /\s+/g,
      " ",
    );
  }

  // 1c. WHISK DRESSING / COLD EMULSION NODE
  if (node.operation === "whisk_dressing") {
    const whiskItems = boldTargets || "olive oil and acid";
    const fatLead = node.cookingFat ? `**${node.cookingFat}**, ` : "";
    return `In a small bowl, whisk together ${fatLead}${whiskItems}${seasoningStaples.salt ? `, **${seasoningStaples.salt}**` : ""}${seasoningStaples.pepper ? `, and **${seasoningStaples.pepper}**` : ""} until emulsified into a smooth, glossy dressing.`.replace(
      /\s+/g,
      " ",
    );
  }

  // 1d. COMPOSED BOWL ASSEMBLY NODE
  if (node.operation === "assemble_cold") {
    const baseParts: string[] = [];
    if (node.returnBoiledStarchNotice) {
      baseParts.push(`cooked ${node.returnBoiledStarchNotice}`);
    }
    if (node.returnRestedProteinNotice) {
      baseParts.push(`warmed ${node.returnRestedProteinNotice}`);
    }
    const baseLead =
      baseParts.length > 0
        ? `Layer ${baseParts.join(" and ")} into serving bowls, then arrange `
        : "Layer ";
    const bowlItems = boldTargets || "the chilled bowl ingredients";
    const seasonSuffix =
      seasoningStaples.salt || seasoningStaples.pepper
        ? `, seasoning to taste with ${formatBoldList(
            [seasoningStaples.salt, seasoningStaples.pepper].filter(Boolean) as string[],
          )}`
        : "";
    return `${baseLead}${bowlItems} side by side in distinct sections. Drizzle generously with the dressing${seasonSuffix} and serve fresh while crisp components stay vibrant.`.replace(
      /\s+/g,
      " ",
    );
  }

  // 1e. HANDHELD WRAP / MELT TOASTING NODE
  if (node.operation === "toast_wrap") {
    const wrapTargets = boldTargets || "**Tortillas**";
    if (node.applianceMode === "microwave") {
      return `Wrap the fillings neatly inside ${wrapTargets}, cover loosely with a damp paper towel, and warm on HIGH power (900W) for 60 to 90 seconds until steamed pliable and any cheese melts.`;
    }
    if (node.applianceMode === "air_fryer") {
      return `Fold the seasoned filling inside ${wrapTargets} and air-fry at 190°C (375°F) for ${durStr} until golden and crisp around the edges.`;
    }
    if (node.applianceMode === "sheet_pan") {
      return `Arrange the filled ${wrapTargets} on a lined sheet pan and bake at 200°C (400°F) for ${durStr} until crisp-edged and bubbling inside.`;
    }
    return `Fold the seasoned fillings into ${wrapTargets}. Toast ${node.vesselPhrase} over medium heat for ${durStr} per side, pressing lightly with a spatula until blistered golden brown and melted inside before slicing.`;
  }

  // 1f. BAKED GRATIN / CASSEROLE CRUST NODE
  if (node.operation === "bake_gratin") {
    const gratinToppings = boldTargets || "the topping";
    const safetySuffix = node.requiredSafeTempC
      ? ` until cooked through (${node.requiredSafeTempC}°C internal)`
      : "";
    if (node.applianceMode === "air_fryer") {
      return `Transfer everything into an air-fryer-safe baking dish, top with ${gratinToppings}, and air-fry at 180°C (360°F) for ${durStr} until bubbling and golden crusted${safetySuffix}. Rest 5 minutes before serving.`;
    }
    if (node.applianceMode === "microwave") {
      return `Layer everything in a microwave-safe baking dish topped with ${gratinToppings}, cover, and cook on HIGH (900W) in 2-minute intervals for ${durStr} until steaming and set throughout${safetySuffix}. Rest 3 minutes before serving.`;
    }
    return `Layer the savory base into a lightly oiled baking dish or oven-safe skillet, crown evenly with ${gratinToppings}, and bake at 195°C (385°F) for ${durStr} until bubbling at the edges with a deep golden crust${safetySuffix}. Rest 5 minutes before portioning.`;
  }

  // 2. SECONDARY BOIL / SIMMER STARCH NODE
  if (node.operation === "boil_starch") {
    if (node.applianceMode === "microwave") {
      const isDryGrainOrPasta = node.immediateTargets.some(
        (t) => isRawAbsorptionGrain(t.name) || isRawBoilPasta(t.name),
      );
      if (isDryGrainOrPasta) {
        return `Place ${boldTargets} in a large microwave-safe bowl with 2 to 3 cups of water and a pinch of salt; microwave covered (vented) on HIGH (900W) in 2-minute intervals for ${durStr} until tender, then drain excess water if needed.`;
      }
      return `Cover ${boldTargets} with a damp towel or vented lid ${node.vesselPhrase} and microwave ${node.heatPhrase} for ${durStr} until steaming and fork-tender.`;
    }
    if (node.applianceMode === "instant_pot") {
      const isGrainOrPasta = node.immediateTargets.some(
        (t) => isRawAbsorptionGrain(t.name) || isRawBoilPasta(t.name),
      );
      if (isGrainOrPasta) {
        return `Combine ${boldTargets} with salted water or broth ${node.vesselPhrase}; lock lid and pressure-cook at High Pressure for ${Math.max(4, Math.round(node.durationSeconds / 90))} minutes followed by a quick release, then drain or fluff cleanly.`;
      }
    }
    const isBreadOrWrap = node.immediateTargets.some(
      (t) =>
        isReadyOrFlatbreadStarch(t.name) &&
        !/\b(cooked|leftover|day[\s-]?old|pre[\s-]?cooked|instant|microwave)\b/i.test(t.name),
    );
    if (isBreadOrWrap) {
      const dryVesselNoun =
        /\bpot\b/i.test(node.vesselPhrase) && !/separate pot/i.test(node.vesselPhrase)
          ? "pot"
          : "skillet";
      return `Warm ${boldTargets} in a dry ${dryVesselNoun} over medium heat for 1 to 2 minutes until pliable and lightly toasted, then set aside.`;
    }
    if (node.immediateTargets.some((t) => isCouscousStarch(t.name))) {
      return `Pour boiling salted water over ${boldTargets} (1:1 ratio), cover off the heat for 5 minutes until absorbed, then fluff with a fork.`;
    }
    if (
      node.immediateTargets.some((t) =>
        /\b(cooked|leftover|day[\s-]?old|pre[\s-]?cooked)\b/i.test(canon(t.name)),
      )
    ) {
      return `Warm ${boldTargets} gently with a splash of water covered for 2 to 3 minutes until steaming hot and fluffy.`;
    }
    if (node.immediateTargets.some((t) => isOatPorridgeStarch(t.name))) {
      return `Simmer ${boldTargets} covered with water or milk over medium-low heat for 5 minutes until creamy and tender.`;
    }
    if (node.immediateTargets.some((t) => isRawAbsorptionGrain(t.name))) {
      return `Simmer ${boldTargets} covered in a separate pot of salted water over low heat for ${durStr} until tender and water is absorbed, then rest 5 minutes and fluff with a fork.`;
    }
    if (
      node.immediateTargets.some((t) =>
        /\b(potato|potatoes|sweet potato|yam|taro)\b/i.test(canon(t.name)),
      )
    ) {
      return `Boil cubed ${boldTargets} ${node.vesselPhrase} ${node.heatPhrase} for ${durStr} until fork-tender, then drain well.`;
    }
    const isNonStarchyNoodles = node.immediateTargets.every((t) =>
      /\b(rice\s*noodles?|vermicelli|glass\s*noodles?|cellophane\s*noodles?)\b/i.test(
        canon(t.name),
      ),
    );
    if (isNonStarchyNoodles) {
      return `Cook ${boldTargets} ${node.vesselPhrase} ${node.heatPhrase} for ${durStr} until tender, then drain well.`;
    }
    return `Cook ${boldTargets} ${node.vesselPhrase} ${node.heatPhrase} for ${durStr} until al dente, reserving a splash of starchy cooking water before draining.`;
  }

  // 3. EGG CUSTARD SET NODE
  if (node.operation === "custard_set") {
    const eggTargets = node.immediateTargets.filter(
      (t) => t.cut === "whisk" || /egg/i.test(canon(t.name)),
    );
    const immediateGreens = node.immediateTargets
      .filter((t) => !eggTargets.includes(t))
      .map((g) => g.name);
    const staggeredGreens = node.staggeredClauses.map((s) => s.name);
    const allAdditions = Array.from(new Set([...immediateGreens, ...staggeredGreens]));

    const eggBold = formatBoldList(eggTargets.map((e) => e.name)) || "**Eggs**";
    const additionsBold = formatBoldList(allAdditions);
    const fatLead = node.cookingFat
      ? `Warm **${node.cookingFat}** ${node.vesselPhrase} ${node.heatPhrase}. `
      : "";
    const foldClause = additionsBold
      ? `, folding in ${additionsBold} so it wilts gently into the curds`
      : "";

    if (node.applianceMode === "air_fryer") {
      const whiskLead =
        node.tier === "lazy"
          ? `Whisk ${eggBold}${seasoningStaples.salt ? ` with a pinch of **${seasoningStaples.salt}**` : ""} until smooth, then pour into a greased air-fryer safe dish`
          : `Pour the whisked ${eggBold} into a greased air-fryer safe dish`;
      return `${whiskLead}${foldClause} and air-fry ${node.heatPhrase} for ${durStr} until the edges puff and the center softly sets.`;
    }

    if (node.applianceMode === "sheet_pan") {
      const whiskLead =
        node.tier === "lazy"
          ? `Whisk ${eggBold}${seasoningStaples.salt ? ` with a pinch of **${seasoningStaples.salt}**` : ""} until smooth, then pour onto a greased lined sheet pan`
          : `Pour the whisked ${eggBold} onto a greased lined sheet pan`;
      return `${whiskLead}${foldClause} and bake ${node.heatPhrase} for ${durStr} until the edges puff and the center softly sets.`;
    }

    const pourDest = fatLead
      ? node.vesselPhrase.replace(/^in\s+(?:a|the)\s+/i, "into the ")
      : node.vesselPhrase.replace(/^in\s+/i, "into ");
    const inlineWhisk =
      node.tier === "lazy"
        ? `Whisk ${eggBold}${seasoningStaples.salt ? ` with a pinch of **${seasoningStaples.salt}**` : ""} until smooth, then pour ${pourDest}`
        : `Pour the whisked ${eggBold} ${pourDest}${fatLead ? "" : ` ${node.heatPhrase}`}`;

    if (node.archetype === "skillet-omelet" || node.id === "set_omelet_baveuse") {
      const omeletVesselNoun = /\bpot\b/i.test(node.vesselPhrase) ? "pot" : "pan";
      return `${fatLead}${inlineWhisk}${foldClause}. Swirl the ${omeletVesselNoun} while stirring rapidly in small circles to form fine ribbons, let the underside set for ${durStr} while keeping a glossy baveuse interior, then fold into a sleek half-moon or tri-fold.`.replace(
        /\s+/g,
        " ",
      );
    }

    return `${fatLead}${inlineWhisk}${foldClause}. Gently draw the edges inward with a spatula for 30 seconds, then cook undisturbed for ${durStr} until softly set and custardy.`.replace(
      /\s+/g,
      " ",
    );
  }

  // 4. PROTEIN SEAR NODE
  if (node.operation === "sear_protein") {
    const eggItems = node.immediateTargets.filter(
      (t) =>
        t.proceduralHint === "gentle_egg_curd" ||
        (/\b(eggs?)\b/i.test(canon(t.name)) && !/eggplant|egg\s*noodle/i.test(canon(t.name))),
    );
    const legumeItems = node.immediateTargets.filter(
      (t) =>
        /\b(beans?|chickpeas?|lentils?|edamame)\b/i.test(canon(t.name)) &&
        !/green\s*beans?/i.test(canon(t.name)),
    );
    const cookedProteinItems = node.immediateTargets.filter(
      (t) => t.proceduralHint === "warm_cooked_protein",
    );
    const wholeMeats = node.immediateTargets.filter(
      (t) =>
        !eggItems.includes(t) &&
        !legumeItems.includes(t) &&
        !cookedProteinItems.includes(t) &&
        t.proceduralHint !== "brown_mince" &&
        t.proceduralHint !== "render_crisp_fat" &&
        t.proceduralHint !== "undisturbed_tofu_crust" &&
        t.proceduralHint !== "skin_side_sear",
    );
    const baconItems = node.immediateTargets.filter((t) => t.proceduralHint === "render_crisp_fat");
    const minceItems = node.immediateTargets.filter((t) => t.proceduralHint === "brown_mince");
    const skinSideItems = node.immediateTargets.filter(
      (t) => t.proceduralHint === "skin_side_sear",
    );
    const tofuItems = node.immediateTargets.filter(
      (t) => t.proceduralHint === "undisturbed_tofu_crust",
    );

    const isPoultry = node.immediateTargets.some((t) => isBonelessCutletPoultry(canon(t.name)));
    const inlinePrepPrefix =
      node.tier === "lazy" && minceItems.length === 0 && eggItems.length === 0
        ? (legumeItems.length > 0 || cookedProteinItems.length > 0) &&
          wholeMeats.length === 0 &&
          baconItems.length === 0
          ? legumeItems.length > 0
            ? `Rinse and drain ${boldTargets}. `
            : ""
          : baconItems.length > 0 && wholeMeats.length === 0
            ? ""
            : isPoultry
              ? `Slice ${boldTargets} into 1.5 cm cutlets${seasoningStaples.salt ? ` and season with **${seasoningStaples.salt}**` : ""}. `
              : wholeMeats.length > 0 || skinSideItems.length > 0
                ? `Pat ${boldTargets} dry with a paper towel${seasoningStaples.salt ? ` and season with **${seasoningStaples.salt}**` : ""}. `
                : ""
        : "";

    if (node.applianceMode === "air_fryer") {
      const fatCoat = node.cookingFat
        ? `Toss ${boldTargets} with **${node.cookingFat}** and arrange `
        : `Arrange ${boldTargets} `;
      const restClause = node.restWholeProteinNotice
        ? ` Transfer cooked ${node.restWholeProteinNotice} to a plate to rest.`
        : "";
      return `${inlinePrepPrefix}${fatCoat}${node.vesselPhrase}. Air-fry ${node.heatPhrase} for ${durStr} until crisp and cooked through${node.requiredSafeTempC ? ` (${node.requiredSafeTempC}°C internal)` : ""}.${restClause}`;
    }

    if (node.applianceMode === "sheet_pan") {
      const fatCoat = node.cookingFat
        ? `Coat ${boldTargets} with **${node.cookingFat}** and arrange `
        : `Arrange ${boldTargets} `;
      const restClause = node.restWholeProteinNotice
        ? ` Transfer roasted ${node.restWholeProteinNotice} to a warm plate to rest.`
        : "";
      return `${inlinePrepPrefix}${fatCoat}${node.vesselPhrase} and roast ${node.heatPhrase} for ${durStr} until deeply browned${node.requiredSafeTempC ? ` (${node.requiredSafeTempC}°C internal)` : ""}.${restClause}`;
    }

    if (node.applianceMode === "microwave") {
      const coat = node.cookingFat
        ? `Toss ${boldTargets} with **${node.cookingFat}** `
        : `Place ${boldTargets} `;
      return `${inlinePrepPrefix}${coat}and 1 tablespoon of water ${node.vesselPhrase}. Cover tightly with a vented microwave lid and cook ${node.heatPhrase} in 60-second intervals for ${durStr} until tender and heated through${node.requiredSafeTempC ? ` (${node.requiredSafeTempC}°C internal)` : ""}.`;
    }

    if (node.applianceMode === "instant_pot") {
      const searFat = node.cookingFat
        ? `Warm **${node.cookingFat}** ${node.vesselPhrase} on Sauté mode. `
        : "";
      const restClause = node.restWholeProteinNotice
        ? ` Transfer seared ${node.restWholeProteinNotice} to a plate while preparing accompaniments.`
        : "";
      return `${inlinePrepPrefix}${searFat}Brown ${boldTargets} ${node.vesselPhrase} on Sauté mode for ${durStr} until golden${node.requiredSafeTempC ? ` (${node.requiredSafeTempC}°C internal)` : ""}.${restClause}`;
    }

    const fatClause = node.cookingFat
      ? `Heat **${node.cookingFat}** ${node.vesselPhrase} ${node.heatPhrase} until shimmering. `
      : "";
    const locationPhrase = fatClause ? "" : ` ${node.vesselPhrase} ${node.heatPhrase}`;

    let searDetail = "";
    if (
      eggItems.length > 0 &&
      wholeMeats.length === 0 &&
      baconItems.length === 0 &&
      minceItems.length === 0 &&
      legumeItems.length === 0 &&
      cookedProteinItems.length === 0
    ) {
      searDetail = `Make wells ${locationPhrase || node.vesselPhrase} and crack in ${formatBoldList(eggItems.map((e) => e.name))} (or pour in beaten eggs), cooking gently for ${durStr} until the whites are set and curds are tender`;
    } else if (wholeMeats.length > 0 && baconItems.length > 0) {
      searDetail = `Sear ${formatBoldList(wholeMeats.map((m) => m.name))} and render ${formatBoldList(baconItems.map((b) => b.name))}${locationPhrase} undisturbed for ${durStr} until deeply browned on both sides`;
    } else if (baconItems.length > 0 && eggItems.length > 0) {
      searDetail = `Render ${formatBoldList(baconItems.map((b) => b.name))}${locationPhrase} for ${durStr} until golden and crisp, then make wells and crack in ${formatBoldList(eggItems.map((e) => e.name))}, cooking gently until the whites are set`;
    } else if (skinSideItems.length > 0) {
      searDetail = `Lay ${formatBoldList(skinSideItems.map((s) => s.name))} skin-side down${locationPhrase} and press gently for 10 seconds; sear undisturbed for ${durStr} until crispy golden skin forms, flipping for the final minute`;
    } else if (tofuItems.length > 0) {
      searDetail = `Sear cubed ${formatBoldList(tofuItems.map((t) => t.name))} undisturbed${locationPhrase} for ${durStr} until a crisp golden crust forms on all sides`;
    } else if (
      legumeItems.length > 0 &&
      wholeMeats.length === 0 &&
      cookedProteinItems.length === 0
    ) {
      searDetail = `Sauté rinsed ${formatBoldList(legumeItems.map((l) => l.name))}${locationPhrase} for ${durStr} until warmed through and lightly toasted`;
    } else if (cookedProteinItems.length > 0 && wholeMeats.length === 0) {
      searDetail = `Warm ${formatBoldList(cookedProteinItems.map((p) => p.name))}${locationPhrase} for ${durStr} until heated through and fragrant`;
    } else if (minceItems.length > 0) {
      searDetail = `Sear ${formatBoldList(minceItems.map((m) => m.name))}${locationPhrase} for ${durStr}, letting a deep crust form before breaking into savory crumbles`;
    } else if (baconItems.length > 0) {
      searDetail = `Render ${formatBoldList(baconItems.map((b) => b.name))}${locationPhrase} for ${durStr} until golden and crisp`;
    } else {
      searDetail = `Sear ${boldTargets} undisturbed${locationPhrase} for ${durStr} until deeply browned on both sides`;
    }

    if (
      eggItems.length > 0 &&
      (wholeMeats.length > 0 ||
        minceItems.length > 0 ||
        legumeItems.length > 0 ||
        cookedProteinItems.length > 0 ||
        tofuItems.length > 0) &&
      baconItems.length === 0
    ) {
      searDetail += `, then crack in ${formatBoldList(eggItems.map((e) => e.name))} and cook gently until the whites are set`;
    }

    const staggeredEggClauses = node.staggeredClauses.filter(
      (c) => /\b(eggs?)\b/i.test(canon(c.name)) && !/eggplant|egg\s*noodle/i.test(canon(c.name)),
    );
    if (staggeredEggClauses.length > 0) {
      const eggSec = staggeredEggClauses[0]!.finalSeconds;
      const eggDur = formatDurationPhrase(eggSec);
      searDetail += `, then make wells and crack in ${formatBoldList(staggeredEggClauses.map((e) => e.name))} for the final ${eggDur} until the whites are set`;
    }

    const safetySuffix = node.requiredSafeTempC
      ? ` (reaching ${node.requiredSafeTempC}°C internal)`
      : "";

    const parallelSuffix = node.parallelPrepClause
      ? legumeItems.length > 0 && wholeMeats.length === 0
        ? `. While it cooks, ${node.parallelPrepClause}`
        : eggItems.length > 0 && wholeMeats.length === 0 && baconItems.length === 0
          ? `. While it sets, ${node.parallelPrepClause}`
          : `. While it sears undisturbed, ${node.parallelPrepClause}`
      : "";

    let restNotice = "";
    const restVesselNoun = /\bpot\b/i.test(node.vesselPhrase) ? "pot" : "skillet";
    if (node.restWholeProteinNotice) {
      if (baconItems.length > 0) {
        restNotice = ` Transfer seared ${node.restWholeProteinNotice} to a warm plate to rest, and pour off all but 1 tablespoon of the rendered bacon fat from the ${restVesselNoun}.`;
      } else if (tofuItems.length > 0 && wholeMeats.length === 0) {
        restNotice = ` Transfer crisp ${node.restWholeProteinNotice} to a plate so its golden crust stays crunchy.`;
      } else {
        restNotice = ` Transfer seared ${node.restWholeProteinNotice} to a warm plate to rest, reserving the rendered pan fat and fond in the ${restVesselNoun}.`;
      }
    }

    return `${inlinePrepPrefix}${fatClause}${searDetail}${safetySuffix}${parallelSuffix}.${restNotice}`.replace(
      /\s+/g,
      " ",
    );
  }

  // 5. SAUTE VEGETABLES & STAGGERED AROMATICS NODE
  if (node.operation === "saute_vegetables") {
    let fatLead = "";
    if (node.cookingFat && node.applianceMode === "stovetop") {
      fatLead = `Heat **${node.cookingFat}** ${node.vesselPhrase} ${node.heatPhrase} until shimmering. `;
    }

    const hasRawGrainInSaute = node.immediateTargets.some((t) => isRawAbsorptionGrain(t.name));
    const hasRawPastaInSaute = node.immediateTargets.some((t) => isRawBoilPasta(t.name));
    if (hasRawGrainInSaute || hasRawPastaInSaute) {
      const dryTargets = node.immediateTargets.filter(
        (t) => isRawAbsorptionGrain(t.name) || isRawBoilPasta(t.name),
      );
      const nonDryTargets = node.immediateTargets.filter(
        (t) => !isRawAbsorptionGrain(t.name) && !isRawBoilPasta(t.name),
      );
      const vegLead =
        nonDryTargets.length > 0
          ? `${fatLead}Sauté ${formatBoldList(nonDryTargets.map((v) => v.name))} ${node.vesselPhrase} ${node.heatPhrase} until lightly softened, then add `
          : `Add `;
      const simTarget = formatBoldList(dryTargets.map((d) => d.name));
      const destPhrase = node.vesselPhrase.replace(/^in\s+/i, "to ");
      const simBody = hasRawGrainInSaute
        ? `${simTarget} ${destPhrase} with enough water or broth to cover (about 2 cups liquid per cup of grain); cover and simmer over low heat for ${durStr} until the liquid is absorbed and the grains are fluffy and tender`
        : `${simTarget} ${destPhrase} with enough water or broth to cover; cover and simmer ${node.heatPhrase} for ${durStr} until al dente`;
      const extraFinish =
        node.staggeredClauses.length > 0
          ? `, stirring in ${formatBoldList(node.staggeredClauses.map((s) => s.name))} near the end`
          : "";
      return `${vegLead}${simBody}${extraFinish}.`.replace(/\s+/g, " ");
    }

    const hasTuberTarget = node.immediateTargets.some((t) =>
      /\b(potato|potatoes|sweet potato|yam|taro|sweet potatoes|russet|yukon)\b/i.test(
        canon(t.name),
      ),
    );
    const hasCookedGrainTarget = node.immediateTargets.some(
      (t) =>
        !isRawAbsorptionGrain(t.name) &&
        /\b(cooked|leftover|day[\s-]?old|pre[\s-]?cooked)\b/i.test(canon(t.name)) &&
        /\b(rice|quinoa|couscous|farro|barley|oats|grain)\b/i.test(canon(t.name)),
    );
    let cuisineTechniqueSuffix = "until tender";
    if (hasTuberTarget) {
      cuisineTechniqueSuffix = "until golden and fork-tender";
    } else if (hasCookedGrainTarget) {
      cuisineTechniqueSuffix = "until steaming hot and lightly crisped";
    } else if (node.applianceMode === "stovetop") {
      if (cuisineLower.includes("indian") || cuisineLower.includes("south asian")) {
        cuisineTechniqueSuffix = "until aromatic oils bloom and edges soften";
      } else if (cuisineLower.includes("asian")) {
        cuisineTechniqueSuffix = "with brisk wok-style tossing until vibrant and crisp-tender";
      } else if (cuisineLower.includes("mexican")) {
        cuisineTechniqueSuffix = "until lightly blistered with sweet smoky edges";
      } else if (cuisineLower.includes("italian") || cuisineLower.includes("mediterranean")) {
        cuisineTechniqueSuffix = "into a fragrant, golden soffritto base";
      }
    }

    let mainClause = "";
    if (node.immediateTargets.length > 0) {
      const cutPrefixedNames = node.immediateTargets.map((t) =>
        node.tier === "lazy" && t.cut !== "whole"
          ? `${cutAdjectivePrefix(t.cut as PrepCutType)}**${t.name}**`
          : `**${t.name}**`,
      );
      const joinedImmediate =
        cutPrefixedNames.length === 1
          ? cutPrefixedNames[0]!
          : cutPrefixedNames.length === 2
            ? `${cutPrefixedNames[0]} and ${cutPrefixedNames[1]}`
            : `${cutPrefixedNames.slice(0, -1).join(", ")}, and ${cutPrefixedNames[cutPrefixedNames.length - 1]}`;

      const allDelicateAromatics =
        node.staggeredClauses.length === 0 &&
        node.immediateTargets.every(
          (t) =>
            /\b(garlic|ginger|chili|chilli|jalapeno|serrano|lemongrass)\b/i.test(canon(t.name)) ||
            isDrySpiceOrSeasoning(canon(t.name)),
        );
      const allSweetFruits =
        !node.cookingFat &&
        node.staggeredClauses.length === 0 &&
        node.immediateTargets.every((t) => isSweetFruitItem(canon(t.name)));

      if (node.applianceMode === "air_fryer") {
        mainClause = `Air-fry ${joinedImmediate} ${node.vesselPhrase} ${node.heatPhrase} for ${durStr} until tender-crisp`;
      } else if (node.applianceMode === "sheet_pan") {
        mainClause = `Roast ${joinedImmediate} ${node.vesselPhrase} ${node.heatPhrase} for ${durStr} until tender-crisp`;
      } else if (node.applianceMode === "microwave") {
        mainClause = `Place ${joinedImmediate} with 2 tablespoons of water ${node.vesselPhrase}, cover with a vented microwave lid, and steam ${node.heatPhrase} for ${durStr} until tender`;
      } else if (node.applianceMode === "instant_pot") {
        mainClause =
          `${fatLead}Sauté ${joinedImmediate} ${node.vesselPhrase} on Sauté mode for ${durStr} ${cuisineTechniqueSuffix}`.replace(
            /\s+/g,
            " ",
          );
      } else if (allSweetFruits) {
        mainClause = `Warm ${joinedImmediate} ${node.vesselPhrase} over medium-low heat with a splash of water for 2 minutes until softened and fragrant`;
      } else if (allDelicateAromatics) {
        mainClause = fatLead
          ? `Add ${joinedImmediate} and cook gently over medium heat for 45 seconds until fragrant and golden at the edges (do not let it brown or scorch)`
          : `Add ${joinedImmediate} ${node.vesselPhrase} and cook gently over medium heat for 45 seconds until fragrant and golden at the edges (do not let it brown or scorch)`;
      } else {
        if (node.usesReservedBaconFat) {
          const baconVesselNoun = /\bpot\b/i.test(node.vesselPhrase) ? "pot" : "skillet";
          mainClause = `Add ${joinedImmediate} into the reserved bacon fat in the ${baconVesselNoun} and cook ${node.heatPhrase} for ${durStr} ${cuisineTechniqueSuffix}`;
        } else if (fatLead) {
          mainClause = `Add ${joinedImmediate} and cook for ${durStr} ${cuisineTechniqueSuffix}`;
        } else {
          mainClause = `Add ${joinedImmediate} ${node.vesselPhrase} and cook ${node.heatPhrase} for ${durStr} ${cuisineTechniqueSuffix}`;
        }
      }
    }

    let staggeredSentence = "";
    if (node.staggeredClauses.length > 0) {
      const burnGuards = node.staggeredClauses.filter((c) => c.isBurnGuard);
      const tenderStaggers = node.staggeredClauses.filter((c) => !c.isBurnGuard);

      const parts: string[] = [];
      if (tenderStaggers.length > 0) {
        const minRem = Math.max(1, Math.round(tenderStaggers[0]!.finalSeconds / 60));
        parts.push(
          `stir in ${formatBoldList(tenderStaggers.map((t) => t.name))} for the remaining ${minRem} ${minRem === 1 ? "minute" : "minutes"}`,
        );
      }
      if (burnGuards.length > 0) {
        const secRem = burnGuards[0]!.finalSeconds;
        const secLabel = secRem <= 90 ? `${secRem} seconds` : formatDurationPhrase(secRem);
        const guardList = burnGuards
          .map((g) => `${cutAdjectivePrefix(g.cut as PrepCutType)}**${g.name}**`)
          .join(" and ");

        if (node.applianceMode === "air_fryer") {
          parts.push(
            `shake the basket to distribute ${guardList} during the final ${secLabel} until fragrant without scorching`,
          );
        } else if (node.applianceMode === "sheet_pan") {
          parts.push(
            `scatter ${guardList} over the pan for the final ${secLabel} until fragrant without burning`,
          );
        } else {
          const bloomVerb = cuisineLower.includes("indian")
            ? "blooming in the hot fat until fragrant so it never scorches"
            : cuisineLower.includes("asian")
              ? "infusing the oil until fragrant so it never scorches"
              : "sautéing until fragrant so it never scorches";
          if (mainClause) {
            parts.push(`toss in ${guardList} during the final ${secLabel}, ${bloomVerb}`);
          } else {
            mainClause = `${fatLead}Add ${guardList} ${node.vesselPhrase} ${node.heatPhrase} for ${secLabel}, ${bloomVerb}`;
            return `${mainClause}.`;
          }
        }
      }
      if (parts.length > 0) {
        staggeredSentence = `; ${parts.join(", then ")}`;
      }
    }

    return `${fatLead}${mainClause}${staggeredSentence}.`.replace(/\s+/g, " ");
  }

  // 6. DEGLAZE & SIMMER NODE
  if (node.operation === "deglaze_simmer") {
    const deglazeDestNoun = /\bpot\b/i.test(node.vesselPhrase) ? "pot" : "pan";
    const deglazeSkilletNoun = /\bpot\b/i.test(node.vesselPhrase) ? "pot" : "skillet";
    const isCrispPlantProtein = node.returnRestedProteinNotice
      ? /\b(tofu|tempeh|seitan|halloumi|paneer)\b/i.test(canon(node.returnRestedProteinNotice))
      : false;
    const returnProteinClause = node.returnRestedProteinNotice
      ? node.archetype === "broth" || node.id === "steep_aromatic_broth"
        ? ` Return the rested ${node.returnRestedProteinNotice} and any juices to steep gently in the aromatic broth.`
        : node.applianceMode === "air_fryer"
          ? ` Return the rested ${node.returnRestedProteinNotice} to the basket to toss and warm through.`
          : node.applianceMode === "sheet_pan"
            ? ` Return the rested ${node.returnRestedProteinNotice} to the sheet pan to coat in the glaze.`
            : isCrispPlantProtein
              ? ` Fold the crisp ${node.returnRestedProteinNotice} back into the ${deglazeSkilletNoun} to coat in the sauce.`
              : ` Return the rested ${node.returnRestedProteinNotice} along with any accumulated juices to the ${deglazeDestNoun} to coat in the glaze.`
      : "";

    const rawGrainTargets = node.immediateTargets.filter((t) => isRawAbsorptionGrain(t.name));
    const couscousTargets = node.immediateTargets.filter((t) => isCouscousStarch(t.name));
    const rawPastaTargets = node.immediateTargets.filter((t) => isRawBoilPasta(t.name));
    const cookedStarchTargets = node.immediateTargets.filter(
      (t) =>
        !isRawAbsorptionGrain(t.name) &&
        !isCouscousStarch(t.name) &&
        !isRawBoilPasta(t.name) &&
        /\b(cooked|leftover|day[\s-]?old|pre[\s-]?cooked)\b/i.test(canon(t.name)) &&
        /\b(rice|quinoa|couscous|farro|barley|oats|grain|pasta|spaghetti|noodles?|macaroni)\b/i.test(
          canon(t.name),
        ),
    );

    const dryStarchItems = [...rawGrainTargets, ...couscousTargets, ...rawPastaTargets];
    const nonGrainImmediate = node.immediateTargets.filter(
      (t) => !rawGrainTargets.includes(t) && !rawPastaTargets.includes(t),
    );
    const acidImmediate = nonGrainImmediate.filter((t) =>
      /\b(lemon|lime|vinegar|citrus)\b/i.test(canon(t.name)),
    );
    const baseLiquidImmediate = nonGrainImmediate.filter((t) => !acidImmediate.includes(t));

    const staggeredAcids = node.staggeredClauses.filter((s) =>
      /\b(lemon|lime|vinegar|citrus)\b/i.test(canon(s.name)),
    );
    const staggeredNonAcids = node.staggeredClauses.filter((s) => !staggeredAcids.includes(s));
    const staggeredGreens = staggeredNonAcids.filter((s) =>
      /\b(bok choy|spinach|kale|chard|arugula|cabbage)\b/i.test(canon(s.name)),
    );
    const staggeredLiquids = staggeredNonAcids.filter((s) => !staggeredGreens.includes(s));

    const liquidImmediate: SerializedAstTarget[] = [
      ...baseLiquidImmediate,
      ...staggeredLiquids.map((s) => ({
        name: s.name,
        amount: "",
        cut: s.cut,
      })),
    ];

    const isDualGrainOrPasta = rawGrainTargets.length > 0 || rawPastaTargets.length > 0;
    const brightenNames = Array.from(
      new Set([
        ...(isDualGrainOrPasta ? acidImmediate.map((a) => a.name) : []),
        ...staggeredAcids.map((s) => s.name),
      ]),
    );
    const greensClause =
      staggeredGreens.length > 0
        ? `, wilting in ${formatBoldList(staggeredGreens.map((g) => g.name))} during the final minutes`
        : "";
    const staggeredFinishClause =
      brightenNames.length > 0
        ? `, then stir in ${formatBoldList(brightenNames)} at the end to brighten and balance`
        : "";

    if (node.applianceMode === "air_fryer" || node.applianceMode === "sheet_pan") {
      if (dryStarchItems.length > 0) {
        const dryNames = dryStarchItems.map((d) => d.name);
        return `Use pre-cooked or microwave-steamed ${formatBoldList(dryNames)} and toss everything ${node.vesselPhrase} ${node.heatPhrase} for 3 minutes until warmed through${greensClause}${staggeredFinishClause}.${returnProteinClause}`.trim();
      }
      return `Toss everything ${node.vesselPhrase} with ${boldTargets || "pan juices"} ${node.heatPhrase} for ${durStr} until glossy and heated through${greensClause}${staggeredFinishClause}.${returnProteinClause}`.trim();
    }

    if (node.applianceMode === "microwave") {
      return `Add ${boldTargets || "2 tablespoons of water"} ${node.vesselPhrase}, cover with a vented lid, and microwave on HIGH (900W) for ${durStr} until heated through and tender${greensClause}${staggeredFinishClause}.${returnProteinClause}`.trim();
    }

    if (node.applianceMode === "instant_pot") {
      const pressureMins = Math.max(4, Math.min(18, Math.round(node.durationSeconds / 60)));
      const restNote = node.returnRestedProteinNotice
        ? ` Stir in ${node.returnRestedProteinNotice}.`
        : "";
      const starchNote = node.returnBoiledStarchNotice
        ? ` Toss with the drained ${node.returnBoiledStarchNotice}.`
        : "";
      return `Pour in ${boldTargets || "120ml of water or broth"} ${node.vesselPhrase} and scrape the browned bits clean. Lock lid, seal valve, and cook at High Pressure for ${pressureMins} minutes, then quick-release pressure carefully${greensClause}${staggeredFinishClause}.${restNote}${starchNote}`.trim();
    }

    const returnBoiledStarchClause = node.returnBoiledStarchNotice
      ? ` Toss in the drained ${node.returnBoiledStarchNotice} to coat evenly in the sauce.`
      : "";

    const bindingClause = node.hasMustardBinding
      ? ", whisking the mustard mucilage to emulsify the pan juices and fat into a cohesive velouté-style glaze"
      : node.hasStarchGelBinding && node.tier !== "lazy"
        ? ", tossing vigorously with a splash of reserved starchy cooking water so gelatinized starch binds the fat and liquid into a glossy emulsion"
        : "";

    if (node.archetype === "broth" || node.id === "steep_aromatic_broth") {
      const allBrothTargets = Array.from(
        new Set([
          ...node.immediateTargets.filter((t) => !acidImmediate.includes(t)).map((t) => t.name),
          ...staggeredLiquids.map((s) => s.name),
        ]),
      );
      const brothTarget =
        allBrothTargets.length > 0
          ? `${formatBoldList(allBrothTargets)} and 350ml of hot water`
          : "400ml of aromatic broth or hot water";
      const grainDone =
        rawGrainTargets.length > 0 || rawPastaTargets.length > 0
          ? "until tender and a fragrant, clear bouillon forms"
          : "until a fragrant, clear bouillon forms";
      return `Pour in ${brothTarget} ${node.vesselPhrase}, scraping up the savory fond, and steep at a gentle bare simmer ${node.heatPhrase} for ${durStr} ${grainDone}${greensClause}${staggeredFinishClause}.${returnProteinClause}`.trim();
    }

    const destPhrase = node.vesselPhrase.replace(/^in\s+/i, "to ");

    if (couscousTargets.length > 0) {
      return `Stir ${boldTargets} ${node.vesselPhrase} with an equal volume of hot water or broth, cover off the heat for 5 minutes until absorbed, then fluff with a fork${greensClause}${staggeredFinishClause}.${returnProteinClause}`.trim();
    }

    if (rawGrainTargets.length > 0) {
      const grainBold = formatBoldList(rawGrainTargets.map((g) => g.name));
      const otherLiquid = formatBoldList(liquidImmediate.map((l) => l.name));
      const hasOats = rawGrainTargets.some((g) => isOatPorridgeStarch(g.name));
      if (hasOats) {
        return `Simmer ${grainBold}${otherLiquid ? ` with ${otherLiquid}` : " with water or milk"} ${node.vesselPhrase} over medium-low heat for 5 minutes, stirring occasionally until creamy and tender${greensClause}${staggeredFinishClause}.`.trim();
      }
      return `Add ${grainBold}${otherLiquid ? ` and ${otherLiquid}` : ""} ${destPhrase} with enough water or broth to cover (about 2 cups liquid per cup of grain). Bring to a gentle simmer, cover, and cook over low heat for ${durStr} until the liquid is absorbed and the grains are fluffy and tender; fluff with a fork${greensClause}${staggeredFinishClause}.${returnProteinClause}`.trim();
    }

    if (rawPastaTargets.length > 0) {
      const pastaBold = formatBoldList(rawPastaTargets.map((p) => p.name));
      const otherLiquid = formatBoldList(liquidImmediate.map((l) => l.name));
      const isGnocchiOnly = rawPastaTargets.every((p) => /\bgnocchi\b/i.test(canon(p.name)));
      const isQuickNoodles = rawPastaTargets.every((p) =>
        /\b(rice\s*noodles?|vermicelli|glass\s*noodles?|cellophane\s*noodles?|ramen|soba|udon)\b/i.test(
          canon(p.name),
        ),
      );
      if (isGnocchiOnly) {
        return `Add ${pastaBold}${otherLiquid ? ` and ${otherLiquid}` : ""} ${destPhrase} with a splash of water. Cover and simmer ${node.heatPhrase} for 3 to 4 minutes until pillowy and tender and the sauce coats evenly${greensClause}${staggeredFinishClause}.${returnProteinClause}`.trim();
      }
      if (isQuickNoodles) {
        return `Add ${pastaBold}${otherLiquid ? ` and ${otherLiquid}` : ""} ${destPhrase} with a splash of hot water to loosen the strands. Simmer and toss ${node.heatPhrase} for 3 to 4 minutes until tender and coated in a glossy glaze${greensClause}${staggeredFinishClause}.${returnProteinClause}`.trim();
      }
      return `Add ${pastaBold}${otherLiquid ? ` and ${otherLiquid}` : ""} ${destPhrase} with enough water or broth to cover. Cover and simmer ${node.heatPhrase} for ${durStr} until al dente and the released starch binds the liquid into a glossy sauce${greensClause}${staggeredFinishClause}.${returnProteinClause}`.trim();
    }

    const eggTargets = node.immediateTargets.filter(
      (t) => /\b(eggs?)\b/i.test(canon(t.name)) && !/eggplant|egg\s*noodle/i.test(canon(t.name)),
    );
    if (cookedStarchTargets.length > 0 && eggTargets.length > 0) {
      const cookedBold = formatBoldList(cookedStarchTargets.map((c) => c.name));
      const eggBold = formatBoldList(eggTargets.map((e) => e.name));
      const excludedNames = new Set(
        [...cookedStarchTargets, ...eggTargets].map((t) => t.name.toLowerCase()),
      );
      const sauceTargets = liquidImmediate.filter((l) => !excludedNames.has(l.name.toLowerCase()));
      const sauceClause =
        sauceTargets.length > 0
          ? `, then drizzle in ${formatBoldList(sauceTargets.map((s) => s.name))} and toss everything together`
          : " and toss everything together";
      return `Fold in ${cookedBold} ${node.vesselPhrase} and toss ${node.heatPhrase} for 2 minutes until steaming hot; push to one side of the ${deglazeSkilletNoun}, pour in beaten ${eggBold}, and scramble gently for ${durStr} into soft ribbons${sauceClause}${greensClause}${staggeredFinishClause}.${returnProteinClause}`.trim();
    }

    if (cookedStarchTargets.length > 0) {
      return `Fold in ${boldTargets} ${node.vesselPhrase} and toss ${node.heatPhrase} for ${durStr} until steaming hot and lightly toasted${greensClause}${staggeredFinishClause}.${returnProteinClause}`.trim();
    }

    const breadTargets = node.immediateTargets.filter((t) =>
      /\b(bread|toast|tortillas?|pita|naan|flatbread|baguette|bun|roll|wrap)\b/i.test(
        canon(t.name),
      ),
    );
    const nonBreadImmediate = node.immediateTargets.filter((t) => !breadTargets.includes(t));
    const isBreadOnly =
      breadTargets.length > 0 &&
      nonBreadImmediate.every((t) => /\b(butter|ghee)\b/i.test(canon(t.name)));
    if (isBreadOnly) {
      const breadReturnClause = node.returnRestedProteinNotice
        ? ` Return the rested ${node.returnRestedProteinNotice} and any juices to the ${deglazeSkilletNoun} to warm through.`
        : "";
      if (nonBreadImmediate.length > 0) {
        return `Melt ${formatBoldList(nonBreadImmediate.map((b) => b.name))} ${node.vesselPhrase} over medium-low heat and toast ${formatBoldList(breadTargets.map((b) => b.name))} for 1 to 2 minutes per side until crisp and golden${staggeredFinishClause}.${breadReturnClause}`.trim();
      }
      return `Warm ${formatBoldList(breadTargets.map((b) => b.name))} ${node.vesselPhrase} for 1 to 2 minutes until lightly toasted and pliable to serve alongside${staggeredFinishClause}.${breadReturnClause}`.trim();
    }

    const nonEggTargets = node.immediateTargets.filter((t) => !eggTargets.includes(t));
    if (eggTargets.length > 0) {
      const eggBold = formatBoldList(eggTargets.map((e) => e.name));
      const liquidBold = formatBoldList(nonEggTargets.map((l) => l.name));
      const liquidClause = liquidBold
        ? `, then drizzle in ${liquidBold} and toss everything together`
        : ` and toss with the ${deglazeDestNoun} juices`;
      return `Push ingredients to one side of the ${deglazeSkilletNoun}, pour in beaten ${eggBold}, and scramble gently for ${durStr} into soft ribbons${liquidClause}${staggeredFinishClause}.${returnBoiledStarchClause}${returnProteinClause}`.trim();
    }

    const isGlazePasteOnly =
      node.immediateTargets.length > 0 &&
      node.immediateTargets.every((t) => isSugarOrThickPasteGlaze(canon(t.name)));

    if (isGlazePasteOnly) {
      return `Whisk ${boldTargets} with 3 tablespoons of warm water and pour into the ${deglazeDestNoun}, simmering ${node.heatPhrase} for ${durStr} until a smooth, glossy glaze forms${staggeredFinishClause}.${returnBoiledStarchClause}${returnProteinClause}`.trim();
    }

    const isHighSodium =
      node.immediateTargets.length > 0 &&
      node.immediateTargets.every((t) =>
        /soy\s*sauce|tamari|fish\s*sauce|worcestershire|miso|balsamic/i.test(canon(t.name)),
      );

    if (isHighSodium) {
      const highSodiumAction = node.hasPriorBrownedFond
        ? `to deglaze the ${deglazeDestNoun}, scraping up the golden fond with a wooden spoon`
        : "to build a light pan sauce";
      return `Pour in ${boldTargets} mixed with 3 tablespoons of water ${highSodiumAction}, and simmer ${node.heatPhrase} for ${durStr}${bindingClause} until a glossy, balanced glaze forms${staggeredFinishClause}.${returnBoiledStarchClause}${returnProteinClause}`.trim();
    }

    const deglazeStyle = !node.hasPriorBrownedFond
      ? "to build a light pan sauce"
      : cuisineLower.includes("french")
        ? "to deglaze (déglacer) the caramelized fond"
        : `to deglaze the ${deglazeDestNoun}, scraping up the golden fond with a wooden spoon`;

    return `Pour in ${boldTargets || "a splash of water"} ${deglazeStyle}, and simmer ${node.heatPhrase} for ${durStr}${bindingClause || " until slightly thickened"}${staggeredFinishClause}.${returnBoiledStarchClause}${returnProteinClause}`.trim();
  }

  // 7. CHEF EMULSIFY / BUTTER MOUNT NODE
  if (node.operation === "emulsify_mount") {
    if (node.archetype === "skillet-omelet" || node.id === "gloss_omelet_butter") {
      return `Off the heat, rub ${boldTargets || "**Butter**"} across the warm crest of the folded omelet for a mirror-like French bistro sheen.`;
    }
    if (node.emulsifyCue === "brown_butter") {
      return `Swirl ${boldTargets || "**Butter**"} over gentle residual heat until it foams and smells nutty brown (beurre noisette), then baste to glaze every piece.`;
    }
    if (node.emulsifyCue === "starchy_emulsion") {
      return `Remove from direct heat and toss vigorously with ${boldTargets || "a splash of starchy cooking water"} until gelatinized starch emulsifies the pan juices into a silky, clinging glaze.`;
    }
    return `Remove from direct heat and swirl in ${boldTargets} (monter au beurre) until melted and emulsified into a velvety, restaurant-glossy pan glaze.`;
  }

  // 8. FINISH & GARNISH NODE
  const finishParts: string[] = [];

  if (node.returnRestedProteinNotice) {
    if (node.applianceMode === "air_fryer") {
      finishParts.push(
        `return the rested ${node.returnRestedProteinNotice} to the basket for 1 minute to warm through`,
      );
    } else if (node.applianceMode === "sheet_pan") {
      finishParts.push(
        `return the rested ${node.returnRestedProteinNotice} to the sheet pan for 1 minute to warm through`,
      );
    } else if (node.applianceMode === "microwave") {
      finishParts.push(
        `fold in the ${node.returnRestedProteinNotice} in the microwave bowl to warm evenly`,
      );
    } else if (node.applianceMode === "instant_pot") {
      finishParts.push(
        `return the rested ${node.returnRestedProteinNotice} and any juices to the Instant Pot inner pot on Keep Warm`,
      );
    } else {
      const finishVesselNoun = /\bpot\b/i.test(node.vesselPhrase) ? "pot" : "skillet";
      finishParts.push(
        `return the rested ${node.returnRestedProteinNotice} and any juices to the ${finishVesselNoun} to warm through`,
      );
    }
  }

  if (node.returnBoiledStarchNotice) {
    finishParts.push(`toss with the drained ${node.returnBoiledStarchNotice}`);
  }

  const breadFinishTargets = node.immediateTargets.filter((t) =>
    /\b(bread|toast|tortillas?|pita|naan|flatbread|baguette|bun|roll|wrap)\b/i.test(canon(t.name)),
  );
  const dairyCaseinTargets = node.immediateTargets.filter(
    (t) => !breadFinishTargets.includes(t) && isMeltingOrSoftCheese(canon(t.name)),
  );
  const coldSauceTargets = node.immediateTargets.filter(
    (t) =>
      !breadFinishTargets.includes(t) &&
      !dairyCaseinTargets.includes(t) &&
      isColdEmulsionOrDipSauce(canon(t.name)),
  );
  const coolGarnishTargets = node.immediateTargets.filter(
    (t) =>
      !breadFinishTargets.includes(t) &&
      !dairyCaseinTargets.includes(t) &&
      !coldSauceTargets.includes(t) &&
      isFreshSaladOrCoolItem(canon(t.name)),
  );
  const nonDairyTargets = node.immediateTargets.filter(
    (t) =>
      !dairyCaseinTargets.includes(t) &&
      !breadFinishTargets.includes(t) &&
      !coldSauceTargets.includes(t) &&
      !coolGarnishTargets.includes(t),
  );

  if (dairyCaseinTargets.length > 0 && node.applianceMode === "stovetop") {
    finishParts.push(
      `fold in ${formatBoldList(dairyCaseinTargets.map((d) => d.name))} off the heat so the casein proteins melt smoothly without separating`,
    );
  }
  if (coldSauceTargets.length > 0) {
    finishParts.push(
      `dollop in ${formatBoldList(coldSauceTargets.map((c) => c.name))} off the heat for a cool, creamy contrast`,
    );
  }
  if (nonDairyTargets.length > 0) {
    finishParts.push(
      `fold in ${formatBoldList(nonDairyTargets.map((d) => d.name))} off the heat so residual warmth wakes up their aroma`,
    );
  } else if (dairyCaseinTargets.length > 0 && node.applianceMode !== "stovetop") {
    finishParts.push(
      `scatter ${formatBoldList(dairyCaseinTargets.map((d) => d.name))} over the top so residual warmth melts and releases their aroma`,
    );
  }
  if (coolGarnishTargets.length > 0) {
    finishParts.push(`top with fresh ${formatBoldList(coolGarnishTargets.map((c) => c.name))}`);
  }
  if (breadFinishTargets.length > 0) {
    finishParts.push(
      `serve alongside warmed ${formatBoldList(breadFinishTargets.map((b) => b.name))}`,
    );
  }

  if (node.sodiumBaseSource) {
    finishParts.push(
      `taste before adding salt due to concentrated savoriness from **${node.sodiumBaseSource}**${seasoningStaples.pepper ? `, adjusting with **${seasoningStaples.pepper}**` : ""}`,
    );
  } else {
    const seasoningNames = [seasoningStaples.salt, seasoningStaples.pepper].filter(
      Boolean,
    ) as string[];
    if (seasoningNames.length > 0) {
      finishParts.push(`season to taste with ${formatBoldList(seasoningNames)}`);
    }
  }

  const serveEnding =
    node.archetype === "broth" && node.applianceMode === "stovetop"
      ? "and ladle the steaming broth into warmed bowls."
      : node.archetype === "skillet-omelet" && node.applianceMode === "stovetop"
        ? "and roll seam-side down onto a warmed plate."
        : "and serve hot.";

  if (finishParts.length === 0) {
    return `Taste for seasoning balance ${serveEnding}`;
  }
  const combined = finishParts.join(", ");
  return `${combined.charAt(0).toUpperCase() + combined.slice(1)}, ${serveEnding}`.replace(
    /\s+/g,
    " ",
  );
}

export function realizeAstStepsEn(
  astNodes: SerializedAstNode[],
  seasoningStaples: { salt?: string | undefined; pepper?: string | undefined },
): CookingStep[] {
  return astNodes.map((node, index) => {
    const instruction = realizeAstNodeTextEn(node, seasoningStaples);
    const whileWaitingTasks: WhileWaitingTask[] = [];

    if (node.parallelPrepClause) {
      whileWaitingTasks.push({
        id: `dag_wait_${node.id}`,
        instruction:
          node.parallelPrepClause.replace(/\*\*/g, "").charAt(0).toUpperCase() +
          node.parallelPrepClause.replace(/\*\*/g, "").slice(1),
        estimatedSeconds: 90,
      });
    }

    const restTimerSeconds = node.restWholeProteinNotice ? 180 : null;
    if (node.restWholeProteinNotice && whileWaitingTasks.length === 0) {
      whileWaitingTasks.push({
        id: `dag_wait_rest_${node.id}`,
        instruction: `Allow seared ${node.restWholeProteinNotice.replace(/\*\*/g, "")} to rest 3 minutes for carryover juiciness`,
        estimatedSeconds: 180,
      });
    }

    const isBreadOnlyDeglaze =
      node.operation === "deglaze_simmer" &&
      node.immediateTargets.some((t) =>
        /\b(bread|toast|tortillas?|pita|naan|flatbread|baguette|bun|roll|wrap)\b/i.test(
          canon(t.name),
        ),
      ) &&
      node.immediateTargets.every((t) =>
        /\b(bread|toast|tortillas?|pita|naan|flatbread|baguette|bun|roll|wrap|butter|ghee)\b/i.test(
          canon(t.name),
        ),
      );
    const isAppliancePreCookedStarch =
      (node.applianceMode === "air_fryer" || node.applianceMode === "sheet_pan") &&
      node.operation === "deglaze_simmer" &&
      node.immediateTargets.some(
        (t) => isRawAbsorptionGrain(t.name) || isCouscousStarch(t.name) || isRawBoilPasta(t.name),
      );
    const isDelicateAromaticBloom = /45 seconds until fragrant/i.test(instruction);
    const isOatsSimmer =
      (node.operation === "deglaze_simmer" || node.operation === "boil_starch") &&
      node.immediateTargets.some((t) => isOatPorridgeStarch(t.name));
    const isQuickNoodleOrGnocchi =
      node.operation === "deglaze_simmer" &&
      /for 3 to 4 minutes until (?:pillowy and tender|tender and coated in a glossy glaze)/i.test(
        instruction,
      );

    return {
      stepNumber: index + 1,
      instruction,
      phase: node.phase,
      timerSeconds:
        node.operation === "prep" ||
        node.operation === "finish_garnish" ||
        node.operation === "assemble_cold"
          ? null
          : isBreadOnlyDeglaze
            ? 90
            : isDelicateAromaticBloom
              ? 45
              : isQuickNoodleOrGnocchi
                ? 240
                : isOatsSimmer
                  ? 300
                  : isAppliancePreCookedStarch
                    ? 180
                    : node.durationSeconds,
      ...(restTimerSeconds ? { restTimerSeconds } : {}),
      sensoryCue: localizeSensoryCueForLocale(node.sensoryCue, "en"),
      ...(whileWaitingTasks.length > 0 ? { whileWaitingTasks } : {}),
    };
  });
}
