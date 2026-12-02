import { VibeAttributes } from "./types";

export interface SensoryAxisOption {
  value: string;
  label: string;
  emoji?: string;
  hint?: string;
}

export interface SensoryAxisDefinition {
  id: keyof Omit<VibeAttributes, "style">;
  title: string;
  description: string;
  colorClass: {
    active: string;
    badge: string;
    border: string;
  };
  options: SensoryAxisOption[];
}

export const SENSORY_AXES: SensoryAxisDefinition[] = [
  {
    id: "texture",
    title: "Texture",
    description: "Physical mouthfeel & crunch",
    colorClass: {
      active:
        "bg-stone-200/80 text-stone-900 border-stone-300 dark:bg-stone-800 dark:text-stone-100 dark:border-stone-700",
      badge: "bg-secondary text-foreground border-border/80",
      border: "border-stone-300 dark:border-stone-700",
    },
    options: [
      { value: "", label: "Any Texture", emoji: "✨" },
      {
        value: "Crispy",
        label: "Crispy / Crunchy",
        emoji: "🥓",
        hint: "Pan-seared, roasted, or toasted finish",
      },
      {
        value: "Creamy",
        label: "Creamy / Velvety",
        emoji: "🧀",
        hint: "Silky emulsification or dairy reduction",
      },
      {
        value: "Tender",
        label: "Tender / Juicy",
        emoji: "🥩",
        hint: "Melt-in-mouth slow braise or quick sear",
      },
      {
        value: "Brothy",
        label: "Brothy / Saucy",
        emoji: "🍜",
        hint: "Rich reduction, glaze, or infused broth",
      },
      {
        value: "Chewy",
        label: "Chewy / Al Dente",
        emoji: "🍝",
        hint: "Firm bite from noodles, grains, or mushrooms",
      },
    ],
  },
  {
    id: "flavor",
    title: "Flavor Profile",
    description: "Dominant taste notes & seasoning style",
    colorClass: {
      active: "bg-primary/15 text-primary border-primary/35",
      badge: "bg-primary/10 text-primary border-primary/25",
      border: "border-primary/35",
    },
    options: [
      { value: "", label: "Balanced", emoji: "⚖️" },
      {
        value: "Deep Umami",
        label: "Deep Umami",
        emoji: "🍄",
        hint: "Mushroom, soy, aged cheese, garlic",
      },
      {
        value: "Bright & Acidic",
        label: "Bright & Acidic",
        emoji: "🍋",
        hint: "Citrus, vinegar, pickles, sumac",
      },
      {
        value: "Rich & Savory",
        label: "Rich & Savory",
        emoji: "🧈",
        hint: "Brown butter, pan drippings, herbs",
      },
      {
        value: "Sweet & Savory",
        label: "Sweet & Savory",
        emoji: "🍯",
        hint: "Teriyaki, caramelized onion, honey glaze",
      },
      {
        value: "Fresh & Herbaceous",
        label: "Fresh & Herbaceous",
        emoji: "🌿",
        hint: "Mint, cilantro, basil, dill freshness",
      },
      {
        value: "Smoky & Charred",
        label: "Smoky & Charred",
        emoji: "🔥",
        hint: "Smoked paprika, charred skins, grill aroma",
      },
    ],
  },
  {
    id: "heatLevel",
    title: "Heat / Spice",
    description: "Capsaicin level & warming aromatics",
    colorClass: {
      active: "bg-amber-500/15 text-amber-900 border-amber-500/35 dark:text-amber-200",
      badge: "bg-amber-500/10 text-amber-800 border-amber-500/25 dark:text-amber-300",
      border: "border-amber-500/35",
    },
    options: [
      { value: "", label: "Flexible Heat", emoji: "🌶️" },
      {
        value: "Zero Heat",
        label: "Zero Heat (Gentle)",
        emoji: "🌿",
        hint: "No peppers, comforting & gentle",
      },
      {
        value: "Warm Glow",
        label: "Warm Glow (Mild)",
        emoji: "✨",
        hint: "Black pepper, ginger, subtle aromatic heat",
      },
      {
        value: "Spicy Kick",
        label: "Spicy Kick (Medium)",
        emoji: "🌶️",
        hint: "Chili flakes, jalapeno, sriracha presence",
      },
      {
        value: "Fiery",
        label: "Fiery (Hot)",
        emoji: "🔥",
        hint: "Chili crisp, habanero, bold tingling heat",
      },
    ],
  },
  {
    id: "heaviness",
    title: "Heaviness & Fuel",
    description: "Caloric density & digestion feel",
    colorClass: {
      active: "bg-emerald-700/15 text-emerald-900 border-emerald-700/30 dark:text-emerald-200",
      badge: "bg-emerald-700/10 text-emerald-800 border-emerald-700/20 dark:text-emerald-300",
      border: "border-emerald-700/30",
    },
    options: [
      { value: "", label: "Balanced Fuel", emoji: "⚖️" },
      {
        value: "Light & Fresh",
        label: "Light & Fresh (Clean)",
        emoji: "🥗",
        hint: "High vegetable volume, zesty dressings, no food coma",
      },
      {
        value: "Balanced & Nourishing",
        label: "Balanced & Nourishing",
        emoji: "🥑",
        hint: "Wholesome grains, lean protein, balanced fats",
      },
      {
        value: "Rich & Decadent",
        label: "Rich & Decadent (Comfort)",
        emoji: "🧀",
        hint: "Unapologetic comfort, butter, molten cheese, rich gravy",
      },
    ],
  },
  {
    id: "dishFormat",
    title: "Dish Format",
    description: "Plating structure & utensil ergonomics",
    colorClass: {
      active:
        "bg-stone-200/80 text-stone-900 border-stone-300 dark:bg-stone-800 dark:text-stone-100 dark:border-stone-700",
      badge: "bg-secondary text-foreground border-border/80",
      border: "border-stone-300 dark:border-stone-700",
    },
    options: [
      { value: "", label: "Any Format", emoji: "🍽️" },
      {
        value: "One-Bowl Comfort",
        label: "One-Bowl Comfort",
        emoji: "🥣",
        hint: "Grain bowl, ramen, curry over rice",
      },
      {
        value: "Casual Bites",
        label: "Casual Bites / Handheld",
        emoji: "🥪",
        hint: "Tacos, melts, wraps, dippables",
      },
      {
        value: "Plated / Contrast",
        label: "Plated / Contrast",
        emoji: "🍽️",
        hint: "Contrasting textures, protein with sides",
      },
      {
        value: "Sizzling Skillet / Stir-Fry",
        label: "Sizzling Skillet / Stir-Fry",
        emoji: "🍳",
        hint: "Fast high-heat toss, minimal dish cleanup",
      },
      {
        value: "Hearty Soup / Stew",
        label: "Hearty Soup / Stew",
        emoji: "🍲",
        hint: "Simmered pot, crusty bread accompaniment",
      },
    ],
  },
];

export interface VibePreset {
  id: string;
  label: string;
  emoji: string;
  attributes: VibeAttributes;
}

export const ENHANCED_VIBE_PRESETS: VibePreset[] = [
  {
    id: "Cozy & Warm",
    label: "Cozy & Warm",
    emoji: "🍲",
    attributes: {
      texture: "Creamy",
      flavor: "Rich & Savory",
      heatLevel: "Warm Glow",
      heaviness: "Rich & Decadent",
      dishFormat: "One-Bowl Comfort",
      style: "One-Bowl Comfort",
    },
  },
  {
    id: "Quick & Lazy",
    label: "Quick & Lazy",
    emoji: "⚡",
    attributes: {
      texture: "Tender",
      flavor: "Rich & Savory",
      heatLevel: "Zero Heat",
      heaviness: "Balanced & Nourishing",
      dishFormat: "Casual Bites",
      style: "Casual Bites",
    },
  },
  {
    id: "Fresh & Light",
    label: "Fresh & Light",
    emoji: "🥗",
    attributes: {
      texture: "Crispy",
      flavor: "Bright & Acidic",
      heatLevel: "Zero Heat",
      heaviness: "Light & Fresh",
      dishFormat: "Plated / Contrast",
      style: "Plated / Contrast",
    },
  },
  {
    id: "High Protein",
    label: "High Protein",
    emoji: "💪",
    attributes: {
      texture: "Tender",
      flavor: "Deep Umami",
      heatLevel: "Warm Glow",
      heaviness: "Balanced & Nourishing",
      dishFormat: "Plated / Contrast",
      style: "Plated / Contrast",
    },
  },
  {
    id: "Hangover Cure",
    label: "Hangover Cure",
    emoji: "🍳",
    attributes: {
      texture: "Brothy",
      flavor: "Deep Umami",
      heatLevel: "Spicy Kick",
      heaviness: "Rich & Decadent",
      dishFormat: "One-Bowl Comfort",
      style: "One-Bowl Comfort",
    },
  },
  {
    id: "Late Night Snack",
    label: "Late Night Snack",
    emoji: "🌙",
    attributes: {
      texture: "Crispy",
      flavor: "Deep Umami",
      heatLevel: "Warm Glow",
      heaviness: "Rich & Decadent",
      dishFormat: "Casual Bites",
      style: "Casual Bites",
    },
  },
];

/**
 * Parses freeform natural language craving text and infers 5-axis sensory attributes.
 */
export function parseCravingToSensoryAxes(
  input: string,
  existing: VibeAttributes = {},
): VibeAttributes {
  const text = input.toLowerCase().trim();
  if (!text) return existing;

  const result: VibeAttributes = { ...existing };

  // 1. Texture Inference
  if (/\b(crisp|crispy|crunch|crunchy|toasted|fried|charred)\b/i.test(text)) {
    result.texture = "Crispy";
  } else if (/\b(cream|creamy|velvety|cheesy|silky|molten|fondue)\b/i.test(text)) {
    result.texture = "Creamy";
  } else if (/\b(tender|juicy|melt|braised|succulent|pulled)\b/i.test(text)) {
    result.texture = "Tender";
  } else if (/\b(broth|brothy|soupy|saucy|noodle soup|ramen)\b/i.test(text)) {
    result.texture = "Brothy";
  } else if (/\b(chewy|al dente|pasta|gnocchi|rice cake|boba)\b/i.test(text)) {
    result.texture = "Chewy";
  }

  // 2. Flavor Inference
  if (/\b(umami|mushroom|parmesan|soy sauce|garlic|miso|savory)\b/i.test(text)) {
    result.flavor = "Deep Umami";
  } else if (/\b(bright|tangy|zesty|acidic|lemon|lime|citrus|vinegar|pickled)\b/i.test(text)) {
    result.flavor = "Bright & Acidic";
  } else if (/\b(rich|buttery|brown butter|savory gravy)\b/i.test(text)) {
    result.flavor = "Rich & Savory";
  } else if (/\b(sweet and (savory|sour|salty)|teriyaki|honey|glaze|maple)\b/i.test(text)) {
    result.flavor = "Sweet & Savory";
  } else if (/\b(fresh|herb|herbaceous|mint|basil|cilantro|dill|greens)\b/i.test(text)) {
    result.flavor = "Fresh & Herbaceous";
  } else if (/\b(smoky|smoke|smoked|bbq|barbecue|wood fire)\b/i.test(text)) {
    result.flavor = "Smoky & Charred";
  }

  // 3. Heat Level Inference
  if (/\b(fiery|extra spicy|habanero|fire|flaming|super hot)\b/i.test(text)) {
    result.heatLevel = "Fiery";
  } else if (/\b(spicy|hot|kick|chili|jalapeno|sriracha|spiced)\b/i.test(text)) {
    result.heatLevel = "Spicy Kick";
  } else if (/\b(warm|mild heat|little kick|black pepper)\b/i.test(text)) {
    result.heatLevel = "Warm Glow";
  } else if (/\b(no spice|mild|gentle|zero heat|sweet|kid friendly)\b/i.test(text)) {
    result.heatLevel = "Zero Heat";
  }

  // 4. Heaviness / Fuel Inference
  if (/\b(light|clean|healthy|diet|low carb|lean|detox|fresh)\b/i.test(text)) {
    result.heaviness = "Light & Fresh";
  } else if (/\b(heavy|comfort|indulgent|feast|decadent|cheat meal|greasy|cheesy)\b/i.test(text)) {
    result.heaviness = "Rich & Decadent";
  } else if (/\b(balanced|nourishing|protein|fuel|macro|clean fuel)\b/i.test(text)) {
    result.heaviness = "Balanced & Nourishing";
  }

  // 5. Dish Format Inference
  if (/\b(bowls?|rice bowls?|grain bowls?|pok[eé]|burrito bowls?)\b/i.test(text)) {
    result.dishFormat = "One-Bowl Comfort";
    result.style = "One-Bowl Comfort";
  } else if (/\b(skillets?|stir[- ]frys?|woks?|saut[eé]|sizzle)\b/i.test(text)) {
    result.dishFormat = "Sizzling Skillet / Stir-Fry";
    result.style = "Casual Bites";
  } else if (
    /\b(tacos?|sandwich(es)?|wraps?|burgers?|finger foods?|snacks?|handhelds?|melts?)\b/i.test(text)
  ) {
    result.dishFormat = "Casual Bites";
    result.style = "Casual Bites";
  } else if (/\b(soups?|stews?|chowders?|chili|curry pots?)\b/i.test(text)) {
    result.dishFormat = "Hearty Soup / Stew";
    result.style = "One-Bowl Comfort";
  } else if (/\b(plated|fancy|dinner party|steaks?|gourmet)\b/i.test(text)) {
    result.dishFormat = "Plated / Contrast";
    result.style = "Plated / Contrast";
  }

  return result;
}

/**
 * Returns a display-friendly label for any active axis.
 */
export function getAxisDisplay(
  axisId: string,
  value?: string,
): { emoji: string; label: string } | null {
  if (!value) return null;
  const axis = SENSORY_AXES.find((a) => a.id === axisId);
  if (!axis) return { emoji: "✨", label: value };
  const opt = axis.options.find((o) => o.value === value || o.label === value);
  return {
    emoji: opt?.emoji || "✨",
    label: opt?.label || value,
  };
}
