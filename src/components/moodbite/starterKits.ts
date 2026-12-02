import type { PantryItem } from "@/lib/moodbite/types";

export interface StarterKit {
  id: string;
  title: string;
  tagline: string;
  emoji: string;
  prepTime: string;
  items: PantryItem[];
  vibe: string;
}

export const STARTER_KITS: StarterKit[] = [
  {
    id: "college_dorm",
    title: "College Dorm / Quick Bite",
    tagline: "Ultra-fast comfort with zero fancy prep",
    emoji: "🎒",
    prepTime: "15 min",
    vibe: "Cozy & Savory",
    items: [
      { name: "Eggs", amount: "2" },
      { name: "Pasta", amount: "200g" },
      { name: "Cheese", amount: "50g" },
      { name: "Butter", amount: "1 tbsp" },
      { name: "Garlic", amount: "2 cloves" },
    ],
  },
  {
    id: "family_weeknight",
    title: "Busy Weeknight Classic",
    tagline: "Wholesome, filling protein & grain dinner",
    emoji: "🏡",
    prepTime: "25 min",
    vibe: "Hearty & Energizing",
    items: [
      { name: "Chicken", amount: "300g" },
      { name: "Rice", amount: "1 cup" },
      { name: "Broccoli", amount: "1 head" },
      { name: "Soy Sauce", amount: "2 tbsp" },
      { name: "Garlic", amount: "2 cloves" },
      { name: "Onion", amount: "1" },
    ],
  },
  {
    id: "minimalist_italian",
    title: "Minimalist Pantry Magic",
    tagline: "Classic Italian pantry staples that never fail",
    emoji: "✨",
    prepTime: "15 min",
    vibe: "Fresh & Aromatic",
    items: [
      { name: "Pasta", amount: "250g" },
      { name: "Canned Tomatoes", amount: "1 can" },
      { name: "Garlic", amount: "3 cloves" },
      { name: "Olive Oil", amount: "2 tbsp" },
      { name: "Cheese", amount: "30g" },
    ],
  },
  {
    id: "high_protein",
    title: "Fitness & High Protein",
    tagline: "Nutrient-dense clean fuel to rebuild",
    emoji: "💪",
    prepTime: "20 min",
    vibe: "Clean & High Protein",
    items: [
      { name: "Ground Beef", amount: "300g" },
      { name: "Eggs", amount: "3" },
      { name: "Spinach", amount: "2 cups" },
      { name: "Potatoes", amount: "2 medium" },
    ],
  },
];
