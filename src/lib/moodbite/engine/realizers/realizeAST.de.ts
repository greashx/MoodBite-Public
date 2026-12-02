import {
  formatDeNoun,
  formatLocalizedBoldList,
  lookupLocalizedTerm,
} from "../../../i18n/morphology";
import type { CookingStep, SerializedAstNode, WhileWaitingTask } from "../../types";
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
import { localizeSensoryCueForLocale, localizeWhileWaitingTaskText } from "./sensoryCueCatalog";

/**
 * MoodBite Engine 4.0 — Wave 5.3c:
 * Native German Culinary Surface Realizer
 */

function canonEn(name: string): string {
  const hit = lookupLocalizedTerm(name);
  return (hit?.canonical || name || "").toLowerCase().trim();
}

function splitNoticeNames(notice?: string): string[] {
  if (!notice) return [];
  const matches = notice.match(/\*\*([^*]+)\*\*/g);
  if (matches && matches.length > 0) {
    return matches.map((m) => m.replace(/\*\*/g, "").trim()).filter(Boolean);
  }
  return notice
    .replace(/\*\*/g, "")
    .split(/\s*(?:,|\band\b|\bи\b|\bund\b)\s*/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

function durDe(seconds: number): string {
  if (seconds < 90) return `${seconds} Sekunden`;
  const m = Math.max(1, Math.round(seconds / 60));
  return m === 1 ? "1 Minute" : `${m} Minuten`;
}

function vesselDe(node: SerializedAstNode, isInto = false): string {
  if (node.applianceMode === "air_fryer") {
    return isInto ? "in den Korb der Heißluftfritteuse" : "im Korb der Heißluftfritteuse";
  }
  if (node.applianceMode === "sheet_pan") {
    return isInto ? "auf ein mit Backpapier belegtes Blech" : "auf dem Backblech";
  }
  if (node.applianceMode === "microwave") {
    return isInto ? "in eine mikrowellengeeignete Schüssel" : "in der Mikrowellenschüssel";
  }
  if (node.applianceMode === "instant_pot") {
    return isInto ? "in den Innentopf des Schnellkochtopfs" : "im Schnellkochtopf";
  }
  if (/separate pot/i.test(node.vesselPhrase)) {
    return "in einem separaten Topf mit Salzwasser";
  }
  if (/\bpot\b/i.test(node.vesselPhrase)) {
    return isInto ? "in einen großen Topf" : "im Topf";
  }
  return isInto ? "in die Pfanne" : "in der Pfanne";
}

function heatDe(node: SerializedAstNode): string {
  if (node.applianceMode === "air_fryer") {
    const t = node.tempC >= 190 ? 200 : node.tempC >= 165 ? 180 : 160;
    return `bei ${t}°C`;
  }
  if (node.applianceMode === "sheet_pan") {
    const t = node.tempC >= 195 ? 215 : 200;
    return `bei ${t}°C`;
  }
  if (node.applianceMode === "microwave") {
    return "bei höchster Stufe (900 W)";
  }
  if (node.applianceMode === "instant_pot") {
    if (node.heatLevel === "off") return "auf Warmhalten";
    return node.tempC >= 160 ? "im Anbratmodus" : "unter Hochdruck";
  }
  switch (node.heatLevel) {
    case "high":
      return "bei starker Hitze";
    case "medium_high":
      return "bei mittelhoher Hitze";
    case "medium":
      return "bei mittlerer Hitze";
    case "medium_low":
      return "bei mittlerer bis schwacher Hitze";
    case "low":
      return "bei schwacher Hitze";
    case "off":
    default:
      return "abseits der Hitze";
  }
}

function cutAdjDe(cut: string): string {
  switch (cut as PrepCutType) {
    case "dice":
      return "gewürfeltes ";
    case "cube":
      return "in Würfel geschnittenes ";
    case "slice":
      return "in Scheiben geschnittenes ";
    case "florets":
      return "zerteilte ";
    case "mince":
      return "fein gehacktes ";
    case "tear":
      return "gezupftes ";
    default:
      return "";
  }
}

function formatPrepDe(cut: string, names: string[], saltName?: string): string {
  const list = formatLocalizedBoldList(names, "de");
  const isPoultry = names.some((n) => isBonelessCutletPoultry(canonEn(n)));
  const saltPart = saltName ? ` und mit **${formatDeNoun(saltName)}** würzen` : "";
  switch (cut as PrepCutType) {
    case "pat_dry":
      return isPoultry
        ? `${list} in gleichmäßige 1,5 cm Stücke schneiden, trocken tupfen${saltPart}`
        : `${list} gründlich trocken tupfen${saltPart}`;
    case "cube":
      return `${list} in gleichmäßige mundgerechte Würfel schneiden`;
    case "dice":
      return `${list} fein würfeln`;
    case "slice":
      return names.some((n) => isReadyOrFlatbreadStarch(n))
        ? `${list} sauber in Scheiben schneiden`
        : `${list} gleichmäßig in Scheiben schneiden`;
    case "florets":
      return `${list} in gleichmäßige Röschen teilen`;
    case "mince":
      return `${list} fein hacken`;
    case "tear":
      return `${list} grob mit den Händen zupfen`;
    case "whisk":
      return `${list} in einer Schüssel${saltName ? ` mit einer Prise **${formatDeNoun(saltName)}**` : ""} glatt verquirlen`;
    case "rinse":
      return `${list} gründlich abspülen und abtropfen lassen`;
    default:
      return `${list} vorbereiten`;
  }
}

export function realizeAstNodeTextDe(
  node: SerializedAstNode,
  seasoningStaples: { salt?: string | undefined; pepper?: string | undefined },
): string {
  const durStr = durDe(node.durationSeconds);
  const targetNames = node.immediateTargets.map((t) => t.name);
  const boldTargets = formatLocalizedBoldList(targetNames, "de");
  const vessel = vesselDe(node);
  const intoVessel = vesselDe(node, true);
  const heat = heatDe(node);
  const cuisineLower = (node.cuisineFilter || "").toLowerCase();

  if (node.operation === "prep") {
    const grouped = new Map<string, string[]>();
    for (const t of node.immediateTargets) {
      const list = grouped.get(t.cut) || [];
      list.push(t.name);
      grouped.set(t.cut, list);
    }
    const clauses: string[] = [];
    for (const [cut, names] of grouped.entries()) {
      clauses.push(formatPrepDe(cut, names, seasoningStaples.salt));
    }
    if (clauses.length === 0) {
      return "Alle Zutaten geordnet an der Arbeitsfläche bereitlegen für reibungsloses Kochen.";
    }
    const joined = clauses.join("; ");
    return `${joined.charAt(0).toUpperCase() + joined.slice(1)}.`;
  }

  if (node.operation === "bloom_infuse") {
    const fatBold = node.cookingFat ? `**${formatDeNoun(node.cookingFat)}**` : "Öl";
    return `${fatBold} ${vessel} sanft bei mittlerer Hitze erwärmen. ${boldTargets || "Die Gewürze"} zugeben und 45 Sekunden schwenken, bis sich ätherische Aromen ohne Bräunen entfalten.`;
  }

  if (node.operation === "whisk_dressing") {
    const items = boldTargets || "Olivenöl und Säure";
    const fatLead = node.cookingFat ? `**${formatDeNoun(node.cookingFat)}**, ` : "";
    const seasonings = [seasoningStaples.salt, seasoningStaples.pepper].filter(Boolean) as string[];
    const seasonPart =
      seasonings.length > 0 ? ` mit ${formatLocalizedBoldList(seasonings, "de")}` : "";
    return `In einer kleinen Schüssel ${fatLead}${items}${seasonPart} zu einem glänzenden, sämigen Dressing verquirlen.`;
  }

  if (node.operation === "assemble_cold") {
    const baseParts: string[] = [];
    const boiledNames = splitNoticeNames(node.returnBoiledStarchNotice);
    const restedNames = splitNoticeNames(node.returnRestedProteinNotice);
    if (boiledNames.length > 0)
      baseParts.push(`gegarte Basis (${formatLocalizedBoldList(boiledNames, "de")})`);
    if (restedNames.length > 0)
      baseParts.push(`warme Komponente (${formatLocalizedBoldList(restedNames, "de")})`);
    const baseLead =
      baseParts.length > 0
        ? `${baseParts.join(" und ")} in Servierschalen schichten, dann `
        : "Die ";
    const seasonings = [seasoningStaples.salt, seasoningStaples.pepper].filter(Boolean) as string[];
    const seasonPart =
      seasonings.length > 0 ? `, mit ${formatLocalizedBoldList(seasonings, "de")} abschmecken` : "";
    return `${baseLead}${boldTargets || "frischen Zutaten"} sektionsweise anrichten. Großzügig mit dem Dressing beträufeln${seasonPart} und knackig servieren.`;
  }

  if (node.operation === "toast_wrap") {
    const wraps = boldTargets || "**Tortillas**";
    if (node.applianceMode === "microwave") {
      return `Füllung ordentlich in ${wraps} einschlagen, locker mit feuchtem Küchenpapier bedecken und bei höchster Stufe (900 W) 60 bis 90 Sekunden erhitzen, bis alles geschmeidig ist und der Käse schmilzt.`;
    }
    if (node.applianceMode === "air_fryer") {
      return `${wraps} gefaltet füllen und in der Heißluftfritteuse bei 190°C ${durStr} knusprig goldbraun backen.`;
    }
    if (node.applianceMode === "sheet_pan") {
      return `Die gefüllten ${wraps} auf ein Blech legen und bei 200°C ${durStr} backen, bis die Ränder knusprig sind.`;
    }
    return `Die gewürzte Füllung in ${wraps} einschlagen und ${vessel} bei mittlerer Hitze je Seite ${durStr} unter leichtem Andrücken goldbraun rösten, bis der Käse schmilzt.`;
  }

  if (node.operation === "bake_gratin") {
    const tops = boldTargets || "der Kruste";
    const safeSuffix = node.requiredSafeTempC
      ? ` (${node.requiredSafeTempC}°C Kerntemperatur)`
      : "";
    if (node.applianceMode === "air_fryer") {
      return `Alles in eine hitzefeste Form für die Heißluftfritteuse füllen, mit ${tops} bedecken und bei 180°C ${durStr} goldbraun überbacken${safeSuffix}. 5 Minuten ruhen lassen.`;
    }
    if (node.applianceMode === "microwave") {
      return `Alles in eine mikrowellengeeignete Auflaufform schichten, mit ${tops} toppen und abgedeckt bei 900 W in 2-Minuten-Intervallen insgesamt ${durStr} garen${safeSuffix}. 3 Minuten ruhen lassen.`;
    }
    return `Die Basis in eine leicht geölte Auflaufform oder ofenfeste Pfanne geben, gleichmäßig mit ${tops} bedecken und bei 195°C ${durStr} backen, bis die Ränder blubbern und goldbraun sind${safeSuffix}. Vor dem Anschneiden 5 Minuten ruhen lassen.`;
  }

  if (node.operation === "boil_starch") {
    if (node.applianceMode === "microwave") {
      return `${boldTargets} mit Wasser ${intoVessel} geben, locker abdecken und in 2-Minuten-Intervallen ${heat} ${durStr} garen, bis alles zart ist.`;
    }
    if (node.applianceMode === "instant_pot") {
      return `${boldTargets} mit Salzwasser oder Brühe ${intoVessel} geben, Deckel schließen, ${Math.max(4, Math.round(node.durationSeconds / 90))} Minuten unter Hochdruck garen und Dampf schnell ablassen.`;
    }
    if (
      node.immediateTargets.some(
        (t) => isReadyOrFlatbreadStarch(t.name) && !/\bcooked|leftover\b/i.test(t.name),
      )
    ) {
      return `${boldTargets} in einer trockenen Pfanne bei mittlerer Hitze 1 bis 2 Minuten geschmeidig und leicht kross rösten, dann beiseitelegen.`;
    }
    if (node.immediateTargets.some((t) => isCouscousStarch(t.name))) {
      return `Kochendes Salzwasser (1:1) über ${boldTargets} gießen, abgedeckt 5 Minuten ziehen lassen und mit einer Gabel auflockern.`;
    }
    if (
      node.immediateTargets.some((t) =>
        /\b(cooked|leftover|day[\s-]?old|pre[\s-]?cooked)\b/i.test(canonEn(t.name)),
      )
    ) {
      return `${boldTargets} mit einem Schuss Wasser abgedeckt 2 bis 3 Minuten dampfend heiß erwärmen.`;
    }
    if (node.immediateTargets.some((t) => isOatPorridgeStarch(t.name))) {
      return `${boldTargets} mit Wasser oder Milch bei mittlerer bis schwacher Hitze abgedeckt 5 Minuten cremig köcheln lassen.`;
    }
    if (node.immediateTargets.some((t) => isRawAbsorptionGrain(t.name))) {
      return `${boldTargets} ${vessel} abgedeckt bei schwacher Hitze ${durStr} sanft köcheln lassen, bis das Wasser aufgenommen ist, dann 5 Minuten ruhen lassen und auflockern.`;
    }
    if (
      node.immediateTargets.some((t) =>
        /\b(potato|potatoes|sweet potato|yam)\b/i.test(canonEn(t.name)),
      )
    ) {
      return `Gewürfelte ${boldTargets} ${vessel} ${heat} ${durStr} gabelweich kochen und gut abgießen.`;
    }
    const isNonStarchy = node.immediateTargets.every((t) =>
      /\b(rice\s*noodles?|vermicelli|glass\s*noodles?)\b/i.test(canonEn(t.name)),
    );
    if (isNonStarchy) {
      return `${boldTargets} ${vessel} ${heat} ${durStr} zart garen und gut abtropfen lassen.`;
    }
    return `${boldTargets} ${vessel} ${heat} ${durStr} bissfest kochen und vor dem Abgießen etwas Kochwasser auffangen.`;
  }

  if (node.operation === "custard_set") {
    const eggItems = node.immediateTargets.filter(
      (t) => t.cut === "whisk" || /egg/i.test(canonEn(t.name)),
    );
    const additions = Array.from(
      new Set([
        ...node.immediateTargets.filter((t) => !eggItems.includes(t)).map((t) => t.name),
        ...node.staggeredClauses.map((s) => s.name),
      ]),
    );
    const eggBold =
      formatLocalizedBoldList(
        eggItems.map((e) => e.name),
        "de",
      ) || "**Eier**";
    const addBold = formatLocalizedBoldList(additions, "de");
    const fatLead = node.cookingFat
      ? `**${formatDeNoun(node.cookingFat)}** ${vessel} ${heat} schmelzen. `
      : "";
    const foldPart = addBold ? ` und ${addBold} sanft unterheben` : "";

    if (node.applianceMode === "air_fryer") {
      return `Verquirlte ${eggBold} in eine gefettete Heißluftfritteusen-Form füllen${foldPart} und ${heat} ${durStr} garen, bis die Ränder aufgehen.`;
    }
    if (node.applianceMode === "sheet_pan") {
      return `Verquirlte ${eggBold} auf ein gefettetes Backblech gießen${foldPart} und ${heat} ${durStr} backen, bis die Masse gestockt ist.`;
    }
    if (node.archetype === "skillet-omelet" || node.id === "set_omelet_baveuse") {
      return `${fatLead}Verquirlte ${eggBold} ${intoVessel} gießen${foldPart}. Pfanne in kleinen Kreisen schwenken, ${durStr} anstocken lassen (innen cremig bleiben) und zur Mitte falten.`;
    }
    return `${fatLead}Verquirlte ${eggBold} ${intoVessel} gießen${foldPart}, Ränder 30 Sekunden sanft nach innen ziehen und ruhig ${durStr} saftig stocken lassen.`;
  }

  if (node.operation === "sear_protein") {
    const eggItems = node.immediateTargets.filter(
      (t) =>
        t.proceduralHint === "gentle_egg_curd" ||
        (/\b(eggs?)\b/i.test(canonEn(t.name)) && !/eggplant|egg\s*noodle/i.test(canonEn(t.name))),
    );
    const legumes = node.immediateTargets.filter(
      (t) =>
        /\b(beans?|chickpeas?|lentils?|edamame)\b/i.test(canonEn(t.name)) &&
        !/green\s*beans?/i.test(canonEn(t.name)),
    );
    const cookedProtein = node.immediateTargets.filter(
      (t) => t.proceduralHint === "warm_cooked_protein",
    );
    const bacon = node.immediateTargets.filter((t) => t.proceduralHint === "render_crisp_fat");
    const mince = node.immediateTargets.filter((t) => t.proceduralHint === "brown_mince");
    const skinSide = node.immediateTargets.filter((t) => t.proceduralHint === "skin_side_sear");
    const tofu = node.immediateTargets.filter((t) => t.proceduralHint === "undisturbed_tofu_crust");
    const wholeMeats = node.immediateTargets.filter(
      (t) =>
        !eggItems.includes(t) &&
        !legumes.includes(t) &&
        !cookedProtein.includes(t) &&
        !bacon.includes(t) &&
        !mince.includes(t) &&
        !skinSide.includes(t) &&
        !tofu.includes(t),
    );

    const saltClause = seasoningStaples.salt
      ? ` und mit **${formatDeNoun(seasoningStaples.salt)}** würzen`
      : "";
    const inlinePrep =
      node.tier === "lazy" && mince.length === 0 && eggItems.length === 0
        ? legumes.length > 0 && wholeMeats.length === 0
          ? `${boldTargets} abspülen und abtropfen lassen. `
          : node.immediateTargets.some((t) => isBonelessCutletPoultry(canonEn(t.name)))
            ? `${boldTargets} in 1,5 cm Stücke schneiden${saltClause}. `
            : wholeMeats.length > 0 || skinSide.length > 0
              ? `${boldTargets} trocken tupfen${saltClause}. `
              : ""
        : "";
    const safeSuffix = node.requiredSafeTempC
      ? ` (${node.requiredSafeTempC}°C Kerntemperatur)`
      : "";
    const restedList = splitNoticeNames(node.restWholeProteinNotice);
    const restNotice =
      restedList.length > 0
        ? ` Gegartes (${formatLocalizedBoldList(restedList, "de")}) auf einem Teller ruhen lassen.`
        : "";

    if (node.applianceMode === "air_fryer") {
      const coat = node.cookingFat
        ? `${boldTargets} mit **${formatDeNoun(node.cookingFat)}** mischen und `
        : `${boldTargets} `;
      return `${inlinePrep}${coat}${intoVessel} legen. Bei ${heat.replace(/^bei\s+/i, "")} ${durStr} knusprig garen${safeSuffix}.${restNotice}`.replace(
        /\s+/g,
        " ",
      );
    }
    if (node.applianceMode === "sheet_pan") {
      const coat = node.cookingFat
        ? `${boldTargets} mit **${formatDeNoun(node.cookingFat)}** benetzen und `
        : `${boldTargets} `;
      return `${inlinePrep}${coat}${vessel} verteilen; ${heat} ${durStr} goldbraun rösten${safeSuffix}.${restNotice}`.replace(
        /\s+/g,
        " ",
      );
    }
    if (node.applianceMode === "microwave") {
      const coat = node.cookingFat
        ? `${boldTargets} mit **${formatDeNoun(node.cookingFat)}** und 1 EL Wasser `
        : `${boldTargets} mit 1 EL Wasser `;
      return `${inlinePrep}${coat}${intoVessel} geben, locker abdecken und in 60-Sekunden-Intervallen ${heat} ${durStr} garen${safeSuffix}.`.replace(
        /\s+/g,
        " ",
      );
    }
    if (node.applianceMode === "instant_pot") {
      const fatLead = node.cookingFat
        ? `**${formatDeNoun(node.cookingFat)}** ${vessel} ${heat} erhitzen. `
        : "";
      return `${inlinePrep}${fatLead}${boldTargets} im Anbratmodus ${durStr} goldbraun anbraten${safeSuffix}.${restNotice}`.replace(
        /\s+/g,
        " ",
      );
    }

    const fatClause = node.cookingFat
      ? `**${formatDeNoun(node.cookingFat)}** ${vessel} ${heat} erhitzen. `
      : "";
    const loc = fatClause ? "" : ` ${vessel} ${heat}`;
    let detail = "";
    if (
      eggItems.length > 0 &&
      wholeMeats.length === 0 &&
      bacon.length === 0 &&
      mince.length === 0 &&
      legumes.length === 0 &&
      cookedProtein.length === 0
    ) {
      detail = `Mulden${loc || ` ${vessel}`} formen, ${formatLocalizedBoldList(
        eggItems.map((e) => e.name),
        "de",
      )} aufschlagen und ${durStr} sanft stocken lassen`;
    } else if (skinSide.length > 0) {
      detail = `${formatLocalizedBoldList(
        skinSide.map((s) => s.name),
        "de",
      )} mit der Haut nach unten${loc} einlegen, 10 Sekunden leicht andrücken und ruhig ${durStr} kross braten, zum Schluss wenden`;
    } else if (tofu.length > 0) {
      detail = `Tofuwürfel (${formatLocalizedBoldList(
        tofu.map((t) => t.name),
        "de",
      )})${loc} ruhig ${durStr} rundum knusprig anbraten`;
    } else if (legumes.length > 0 && wholeMeats.length === 0 && cookedProtein.length === 0) {
      detail = `${formatLocalizedBoldList(
        legumes.map((l) => l.name),
        "de",
      )}${loc} ${durStr} rösten, bis die Ränder leicht aufplatzen`;
    } else if (cookedProtein.length > 0 && wholeMeats.length === 0) {
      detail = `${formatLocalizedBoldList(
        cookedProtein.map((p) => p.name),
        "de",
      )}${loc} ${durStr} erhitzen und leicht bräunen`;
    } else if (bacon.length > 0) {
      detail = `${formatLocalizedBoldList(
        bacon.map((b) => b.name),
        "de",
      )}${loc} ${durStr} knusprig auslassen`;
    } else if (mince.length > 0) {
      detail = `${formatLocalizedBoldList(
        mince.map((m) => m.name),
        "de",
      )}${loc} ${durStr} krümelig braun anbraten`;
    } else {
      detail = `${boldTargets}${loc} ruhig ${durStr} scharf anbraten, bis sich kräftige goldbraune Röstaromen bilden`;
    }
    return `${inlinePrep}${fatClause}${detail}${safeSuffix}.${restNotice}`.replace(/\s+/g, " ");
  }

  if (node.operation === "saute_vegetables") {
    const fatLead =
      node.cookingFat && node.applianceMode === "stovetop"
        ? `**${formatDeNoun(node.cookingFat)}** ${vessel} ${heat} erhitzen. `
        : "";
    const hasTuber = node.immediateTargets.some((t) =>
      /\b(potato|potatoes|sweet potato|yam)\b/i.test(canonEn(t.name)),
    );
    let suffix = "zart dünsten";
    if (hasTuber) suffix = "goldbraun und gabelweich rösten";
    else if (cuisineLower.includes("asian")) suffix = "unter stetigem Schwenken bissfest anbraten";
    else if (cuisineLower.includes("italian") || cuisineLower.includes("mediterranean"))
      suffix = "zu einer duftenden goldenen Basis schmoren";

    const cutNames = node.immediateTargets.map((t) =>
      node.tier === "lazy" && t.cut !== "whole"
        ? `${cutAdjDe(t.cut)}**${formatDeNoun(t.name)}**`
        : `**${formatDeNoun(t.name)}**`,
    );
    const joined =
      cutNames.length === 1
        ? cutNames[0]!
        : cutNames.length === 2
          ? `${cutNames[0]} und ${cutNames[1]}`
          : `${cutNames.slice(0, -1).join(", ")} und ${cutNames[cutNames.length - 1]}`;
    const allDelicate =
      node.staggeredClauses.length === 0 &&
      node.immediateTargets.every(
        (t) =>
          /\b(garlic|ginger|chili|jalapeno)\b/i.test(canonEn(t.name)) ||
          isDrySpiceOrSeasoning(canonEn(t.name)),
      );
    const allFruits =
      !node.cookingFat &&
      node.staggeredClauses.length === 0 &&
      node.immediateTargets.every((t) => isSweetFruitItem(canonEn(t.name)));

    let mainClause = "";
    if (node.immediateTargets.length > 0) {
      if (node.applianceMode === "air_fryer")
        mainClause = `${joined} ${vessel} ${heat} ${durStr} bissfest-knusprig garen`;
      else if (node.applianceMode === "sheet_pan")
        mainClause = `${joined} ${vessel} ${heat} ${durStr} goldbraun rösten`;
      else if (node.applianceMode === "microwave")
        mainClause = `${joined} mit 2 EL Wasser ${intoVessel} geben, abdecken und ${heat} ${durStr} dampfgaren`;
      else if (node.applianceMode === "instant_pot")
        mainClause = `${joined} ${vessel} im Anbratmodus ${durStr} ${suffix}`;
      else if (allFruits)
        mainClause = `${joined} mit einem Schuss Wasser ${vessel} 2 Minuten sanft weich erwärmen`;
      else if (allDelicate)
        mainClause = `${joined}${fatLead ? "" : ` ${vessel}`} bei mittlerer Hitze 45 Sekunden duftend andünsten, ohne dass etwas anbrennt`;
      else
        mainClause = fatLead
          ? `${joined} zugeben und ${durStr} ${suffix}`
          : `${joined} ${vessel} ${heat} ${durStr} ${suffix}`;
    }

    let staggered = "";
    if (node.staggeredClauses.length > 0) {
      const burnGuards = node.staggeredClauses.filter((c) => c.isBurnGuard);
      const tenders = node.staggeredClauses.filter((c) => !c.isBurnGuard);
      const parts: string[] = [];
      if (tenders.length > 0) {
        const minRem = Math.max(1, Math.round(tenders[0]!.finalSeconds / 60));
        parts.push(
          `${formatLocalizedBoldList(
            tenders.map((t) => t.name),
            "de",
          )} in den letzten ${durDe(minRem * 60)} unterrühren`,
        );
      }
      if (burnGuards.length > 0) {
        const secRem = burnGuards[0]!.finalSeconds;
        parts.push(
          `${formatLocalizedBoldList(
            burnGuards.map((g) => g.name),
            "de",
          )} erst in den letzten ${durDe(secRem)} duftend anschwitzen, damit nichts verbrennt`,
        );
      }
      if (parts.length > 0) staggered = `; ${parts.join(", dann ")}`;
    }
    return `${fatLead}${mainClause}${staggered}.`.replace(/\s+/g, " ");
  }

  if (node.operation === "deglaze_simmer") {
    const restedList = splitNoticeNames(node.returnRestedProteinNotice);
    const boiledList = splitNoticeNames(node.returnBoiledStarchNotice);
    const returnProtein =
      restedList.length > 0
        ? ` ${formatLocalizedBoldList(restedList, "de")} samt Bratensaft wieder zugeben und kurz durchschwenken.`
        : "";
    const returnStarch =
      boiledList.length > 0
        ? ` Abgetropfte Beilage (${formatLocalizedBoldList(boiledList, "de")}) in der Sauce schwenken.`
        : "";

    const rawGrains = node.immediateTargets.filter((t) => isRawAbsorptionGrain(t.name));
    const rawPasta = node.immediateTargets.filter((t) => isRawBoilPasta(t.name));
    const couscous = node.immediateTargets.filter((t) => isCouscousStarch(t.name));

    if (node.applianceMode === "microwave") {
      return `${boldTargets || "2 EL Wasser"} ${intoVessel} geben, abdecken und ${heat} ${durStr} heiß durchgaren.${returnProtein}`.trim();
    }
    if (node.applianceMode === "instant_pot") {
      const pressureMins = Math.max(4, Math.min(18, Math.round(node.durationSeconds / 60)));
      return `${boldTargets || "120 ml Wasser oder Brühe"} ${intoVessel} gießen, Bratensatz lösen, Deckel schließen und ${durDe(pressureMins * 60)} unter Hochdruck garen, danach schnell abdampfen.${returnProtein}${returnStarch}`.trim();
    }
    if (node.archetype === "broth" || node.id === "steep_aromatic_broth") {
      return `${boldTargets || "Aromatische Brühe"} mit heißem Wasser ${intoVessel} gießen, Bratensatz lösen und ${heat} ${durStr} zu einer klaren, würzigen Brühe ziehen lassen.${returnProtein}`.trim();
    }
    if (couscous.length > 0) {
      return `${boldTargets} mit gleicher Menge kochendem Wasser ${vessel} verrühren, abgedeckt 5 Minuten quellen lassen und mit einer Gabel auflockern.${returnProtein}`.trim();
    }
    if (rawGrains.length > 0) {
      if (rawGrains.some((g) => isOatPorridgeStarch(g.name))) {
        return `${formatLocalizedBoldList(
          rawGrains.map((g) => g.name),
          "de",
        )} mit Wasser oder Milch ${vessel} bei mittlerer bis schwacher Hitze 5 Minuten cremig köcheln lassen.`.trim();
      }
      return `${boldTargets} mit Wasser oder Brühe (2:1) ${intoVessel} geben, abdecken und bei schwacher Hitze ${durStr} quellen lassen.${returnProtein}`.trim();
    }
    if (rawPasta.length > 0) {
      return `${boldTargets} mit ausreichend Wasser oder Brühe ${intoVessel} geben und ${heat} ${durStr} bissfest in einer seidigen Sauce garen.${returnProtein}`.trim();
    }
    if (
      node.immediateTargets.length > 0 &&
      node.immediateTargets.every((t) => isSugarOrThickPasteGlaze(canonEn(t.name)))
    ) {
      return `${boldTargets} mit 3 EL warmem Wasser verrühren, ${intoVessel} gießen und ${heat} ${durStr} zu einer glänzenden Glasur einkochen.${returnStarch}${returnProtein}`.trim();
    }
    if (
      node.immediateTargets.length > 0 &&
      node.immediateTargets.every((t) =>
        /soy\s*sauce|tamari|fish\s*sauce|miso|balsamic/i.test(canonEn(t.name)),
      )
    ) {
      return `${boldTargets} mit 3 EL Wasser ${intoVessel} gießen und ${heat} ${durStr} zu einer ausgewogenen Glanzsauce köcheln.${returnStarch}${returnProtein}`.trim();
    }
    const deglazeAction = node.hasPriorBrownedFond
      ? "den Bratensatz mit einem Holzlöffel lösen"
      : "eine leichte Pfannensauce ansetzen";
    return `${boldTargets || "Einen Schuss Wasser"} ${intoVessel} gießen, ${deglazeAction} und ${heat} ${durStr} leicht sämig einkochen.${returnStarch}${returnProtein}`.trim();
  }

  if (node.operation === "emulsify_mount") {
    if (node.archetype === "skillet-omelet" || node.id === "gloss_omelet_butter") {
      return `Abseits der Hitze ${boldTargets || "**Butter**"} für seidigen Glanz über das warme Omelett streichen.`;
    }
    if (node.emulsifyCue === "brown_butter") {
      return `${boldTargets || "**Butter**"} in der Resthitze schwenken, bis sie schäumt und nussig duftet (Nussbutter), dann über alles träufeln.`;
    }
    if (node.emulsifyCue === "starchy_emulsion") {
      return `Vom Herd nehmen und mit ${boldTargets || "stärkehaltigem Kochwasser"} zügig zu einer seidigen Emulsion schwenken.`;
    }
    return `Pfanne vom Herd nehmen und ${boldTargets} kräftig zu einer samtigen, glänzenden Sauce einrühren.`;
  }

  // finish_garnish
  const finishParts: string[] = [];
  const restedFinish = splitNoticeNames(node.returnRestedProteinNotice);
  const boiledFinish = splitNoticeNames(node.returnBoiledStarchNotice);
  if (restedFinish.length > 0)
    finishParts.push(
      `${formatLocalizedBoldList(restedFinish, "de")} zum Erwärmen zurück ${intoVessel} geben`,
    );
  if (boiledFinish.length > 0)
    finishParts.push(
      `mit der gegarten Beilage (${formatLocalizedBoldList(boiledFinish, "de")}) vermengen`,
    );

  const cheeses = node.immediateTargets.filter((t) => isMeltingOrSoftCheese(canonEn(t.name)));
  const coldDips = node.immediateTargets.filter(
    (t) => !cheeses.includes(t) && isColdEmulsionOrDipSauce(canonEn(t.name)),
  );
  const coolVeg = node.immediateTargets.filter(
    (t) => !cheeses.includes(t) && !coldDips.includes(t) && isFreshSaladOrCoolItem(canonEn(t.name)),
  );
  const rest = node.immediateTargets.filter(
    (t) => !cheeses.includes(t) && !coldDips.includes(t) && !coolVeg.includes(t),
  );

  if (cheeses.length > 0)
    finishParts.push(
      `${formatLocalizedBoldList(
        cheeses.map((c) => c.name),
        "de",
      )} abseits der Hitze glatt schmelzen`,
    );
  if (coldDips.length > 0)
    finishParts.push(
      `als frischen Klecks (${formatLocalizedBoldList(
        coldDips.map((c) => c.name),
        "de",
      )}) dazugeben`,
    );
  if (rest.length > 0)
    finishParts.push(
      `${formatLocalizedBoldList(
        rest.map((r) => r.name),
        "de",
      )} in der Restwärme unterheben`,
    );
  if (coolVeg.length > 0)
    finishParts.push(
      `mit frischem Belag (${formatLocalizedBoldList(
        coolVeg.map((c) => c.name),
        "de",
      )}) toppen`,
    );

  const seasonings = [seasoningStaples.salt, seasoningStaples.pepper].filter(Boolean) as string[];
  if (node.sodiumBaseSource) {
    finishParts.push(
      `vor dem Salzen abschmecken (wegen **${formatDeNoun(node.sodiumBaseSource)}**)${seasoningStaples.pepper ? ` und mit **${formatDeNoun(seasoningStaples.pepper)}** würzen` : ""}`,
    );
  } else if (seasonings.length > 0) {
    finishParts.push(`mit ${formatLocalizedBoldList(seasonings, "de")} abschmecken`);
  }

  const serveEnding =
    node.archetype === "broth"
      ? "und dampfend in vorgewärmte Schalen schöpfen."
      : "und heiß servieren.";
  if (finishParts.length === 0) return `Abschmecken ${serveEnding}`;
  const combined = finishParts.join(", ");
  return `${combined.charAt(0).toUpperCase() + combined.slice(1)} ${serveEnding}`.replace(
    /\s+/g,
    " ",
  );
}

export function realizeAstStepsDe(
  astNodes: SerializedAstNode[],
  seasoningStaples: { salt?: string | undefined; pepper?: string | undefined },
): CookingStep[] {
  return astNodes.map((node, idx) => {
    const instruction = realizeAstNodeTextDe(node, seasoningStaples);
    const whileWaitingTasks: WhileWaitingTask[] = [];
    if (node.parallelPrepClause) {
      whileWaitingTasks.push({
        id: `dag_wait_${node.id}`,
        instruction: localizeWhileWaitingTaskText(node.parallelPrepClause, "de"),
        estimatedSeconds: 90,
      });
    }
    const restTimerSeconds = node.restWholeProteinNotice ? 180 : null;
    if (node.restWholeProteinNotice && whileWaitingTasks.length === 0) {
      const restedNames = splitNoticeNames(node.restWholeProteinNotice)
        .map((n) => formatDeNoun(n))
        .join(", ");
      whileWaitingTasks.push({
        id: `dag_wait_rest_${node.id}`,
        instruction: localizeWhileWaitingTaskText(
          `Allow seared ${node.restWholeProteinNotice} to rest`,
          "de",
          restedNames,
        ),
        estimatedSeconds: 180,
      });
    }
    return {
      stepNumber: idx + 1,
      instruction,
      phase: node.phase,
      timerSeconds:
        node.operation === "prep" ||
        node.operation === "finish_garnish" ||
        node.operation === "assemble_cold"
          ? null
          : node.operation === "bloom_infuse"
            ? 45
            : node.durationSeconds,
      ...(restTimerSeconds ? { restTimerSeconds } : {}),
      sensoryCue: localizeSensoryCueForLocale(node.sensoryCue, "de"),
      ...(whileWaitingTasks.length > 0 ? { whileWaitingTasks } : {}),
    };
  });
}
