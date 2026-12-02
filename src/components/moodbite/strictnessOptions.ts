import type { StrictnessLevel } from "@/lib/moodbite/types";

export const STRICTNESS_OPTIONS: {
  id: StrictnessLevel;
  label: string;
  sublabel: string;
}[] = [
  { id: "strict", label: "Strict", sublabel: "Only my fridge (0 extra items)" },
  { id: "staples", label: "Staples", sublabel: "+ Oil, Salt & Basic Spices" },
  { id: "inspire", label: "Inspire", sublabel: "Allow 1–2 missing hero accents" },
];
