import { en } from "../src/lib/i18n/locales/en";
import { ru } from "../src/lib/i18n/locales/ru";
import { de } from "../src/lib/i18n/locales/de";

const TRANSLATIONS = { en, ru, de };

const enSections = Object.keys(TRANSLATIONS.en).sort();
console.log("Sections count:", enSections.length);

let totalMismatches = 0;
let placeholderMismatches = 0;
let emptyValues = 0;

for (const section of enSections) {
  const enSectionMap = (TRANSLATIONS.en as Record<string, Record<string, string>>)[section] || {};
  const ruSectionMap = (TRANSLATIONS.ru as Record<string, Record<string, string>>)[section] || {};
  const deSectionMap = (TRANSLATIONS.de as Record<string, Record<string, string>>)[section] || {};
  const enKeys = Object.keys(enSectionMap).sort();
  const ruKeys = Object.keys(ruSectionMap).sort();
  const deKeys = Object.keys(deSectionMap).sort();

  const missingRu = enKeys.filter((k) => !ruKeys.includes(k));
  const extraRu = ruKeys.filter((k) => !enKeys.includes(k));
  const missingDe = enKeys.filter((k) => !deKeys.includes(k));
  const extraDe = deKeys.filter((k) => !enKeys.includes(k));

  if (missingRu.length || extraRu.length || missingDe.length || extraDe.length) {
    totalMismatches++;
    console.log(`\n--- Section Mismatch: [${section}] ---`);
    if (missingRu.length) console.log("  Missing in RU:", missingRu);
    if (extraRu.length) console.log("  Extra in RU:", extraRu);
    if (missingDe.length) console.log("  Missing in DE:", missingDe);
    if (extraDe.length) console.log("  Extra in DE:", extraDe);
  }

  // Check placeholder parity and empty values
  for (const k of enKeys) {
    const enVal = enSectionMap[k] ?? "";
    const ruVal = ruSectionMap[k] ?? "";
    const deVal = deSectionMap[k] ?? "";

    if (!enVal) {
      console.log(`Empty EN [${section}.${k}]`);
      emptyValues++;
    }
    if (!ruVal) {
      console.log(`Empty RU [${section}.${k}]`);
      emptyValues++;
    }
    if (!deVal) {
      console.log(`Empty DE [${section}.${k}]`);
      emptyValues++;
    }

    const enPlaceholders = (enVal.match(/\{[a-zA-Z_]+\}/g) || []).sort().join(",");
    const ruPlaceholders = (ruVal.match(/\{[a-zA-Z_]+\}/g) || []).sort().join(",");
    const dePlaceholders = (deVal.match(/\{[a-zA-Z_]+\}/g) || []).sort().join(",");

    if (enPlaceholders !== ruPlaceholders || enPlaceholders !== dePlaceholders) {
      placeholderMismatches++;
      console.log(`Placeholder Mismatch in [${section}.${k}]:`);
      console.log(`   EN: "${enVal}" (${enPlaceholders})`);
      console.log(`   RU: "${ruVal}" (${ruPlaceholders})`);
      console.log(`   DE: "${deVal}" (${dePlaceholders})`);
    }
  }
}

if (totalMismatches === 0 && placeholderMismatches === 0 && emptyValues === 0) {
  console.log("\nALL KEYS AND PLACEHOLDERS MATCH PERFECTLY ACROSS EN, RU, AND DE (0 errors)!");
} else {
  console.log(`\nTOTAL SECTION KEY MISMATCHES: ${totalMismatches}`);
  console.log(`TOTAL PLACEHOLDER MISMATCHES: ${placeholderMismatches}`);
  console.log(`TOTAL EMPTY VALUES: ${emptyValues}`);
}
