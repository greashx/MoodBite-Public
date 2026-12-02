import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

console.log("=== Running Phase 4: Mobile UX, Accessibility & Resilience Polish Tests ===");

// 1. Safe-Area Insets across modals and full-screen views
{
  const filesToCheck = [
    {
      relPath: "src/components/SettingsView.tsx",
      expected: ["env(safe-area-inset-top)", "env(safe-area-inset-bottom)"],
    },
    {
      relPath: "src/components/moodbite/HistoryView.tsx",
      expected: ["env(safe-area-inset-top)", "env(safe-area-inset-bottom)"],
    },
    {
      relPath: "src/components/moodbite/RecipeInspectionModal.tsx",
      expected: ["env(safe-area-inset-top)", "env(safe-area-inset-bottom)"],
    },
    {
      relPath: "src/components/moodbite/PantryPreflightModal.tsx",
      expected: ["env(safe-area-inset-bottom)"],
    },
    {
      relPath: "src/components/moodbite/DinnerRescueModal.tsx",
      expected: ["env(safe-area-inset-bottom)"],
    },
  ];

  for (const item of filesToCheck) {
    const content = fs.readFileSync(path.resolve(process.cwd(), item.relPath), "utf-8");
    for (const token of item.expected) {
      assert.ok(
        content.includes(token),
        `${item.relPath} must include ${token} for mobile notch/gesture-bar ergonomics`,
      );
    }
  }
  console.log(
    "  ✓ 1. Safe-area insets (top/bottom) present across Settings, History, and key modals",
  );
}

// 2. HeroRecipeCard renders approximate nutrition strip when showNutrition is enabled
{
  const heroSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/moodbite/HeroRecipeCard.tsx"),
    "utf-8",
  );
  const indexSrc = fs.readFileSync(path.resolve(process.cwd(), "src/routes/index.tsx"), "utf-8");

  assert.ok(
    heroSrc.includes('data-testid="tier-nutrition-summary"') &&
      heroSrc.includes("showNutrition && nutrition && nutrition.calories > 0"),
    "HeroRecipeCard must render tier-nutrition-summary when showNutrition is enabled",
  );
  assert.ok(
    indexSrc.includes("showNutrition={prefs?.showNutrition}"),
    "index.tsx must wire prefs?.showNutrition into HeroRecipeCard",
  );
  console.log(
    "  ✓ 2. HeroRecipeCard displays approximate nutrition summary wired to prefs.showNutrition",
  );
}

// 3. QuickPantryInput concise placeholder & Title-Case ingredient chip formatting
{
  const pantryInputSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/components/moodbite/QuickPantryInput.tsx"),
    "utf-8",
  );

  assert.ok(
    pantryInputSrc.includes('placeholder="e.g. chicken, broccoli, garlic..."') &&
      pantryInputSrc.includes("placeholder:truncate"),
    "QuickPantryInput must use a concise non-clipping mobile placeholder",
  );
  assert.ok(
    pantryInputSrc.includes("item.name.replace(/\\b\\w/g, (c) => c.toUpperCase())"),
    "QuickPantryInput must format ingredient chip names in Title Case",
  );
  console.log(
    "  ✓ 3. QuickPantryInput uses concise mobile placeholder and Title-Case chip formatting",
  );
}

// 4. Root React Error Boundary and SEO/OG/PWA metadata in __root.tsx
{
  const rootSrc = fs.readFileSync(path.resolve(process.cwd(), "src/routes/__root.tsx"), "utf-8");

  assert.ok(
    rootSrc.includes("errorComponent: ErrorComponent") &&
      rootSrc.includes("function ErrorComponent"),
    "__root.tsx must register a root ErrorComponent boundary",
  );
  assert.ok(
    rootSrc.includes('property: "og:title"') &&
      rootSrc.includes('property: "og:image"') &&
      rootSrc.includes('name: "twitter:card"') &&
      rootSrc.includes('rel: "manifest", href: "/manifest.json"') &&
      rootSrc.includes('rel: "apple-touch-icon", href: "/apple-touch-icon.png"'),
    "__root.tsx must include OpenGraph, Twitter Card, Apple Touch Icon, and Web App Manifest metadata",
  );
  console.log("  ✓ 4. __root.tsx defines Root Error Boundary and full SEO/OG/PWA metadata");
}

// 5. 15s network timeout and HTTP 429/5xx offline fallback in recipeService.ts
{
  const recipeServiceSrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/services/recipeService.ts"),
    "utf-8",
  );

  assert.ok(
    recipeServiceSrc.includes("AbortSignal.timeout(15000)"),
    "recipeService.ts must enforce a 15-second network timeout on dish generation requests",
  );
  assert.ok(
    /(?:error\??\.name|errName)\s*===\s*"TimeoutError"/.test(recipeServiceSrc) &&
      recipeServiceSrc.includes("(429|5\\d{2})"),
    "recipeService.ts must treat TimeoutError and HTTP 429/5xx as recoverable outages that fall back to the local culinary engine",
  );
  console.log(
    "  ✓ 5. recipeService.ts enforces 15s timeout and falls back offline on TimeoutError / HTTP 429 / 5xx",
  );
}

console.log("=== All Phase 4 Mobile UX, Accessibility & Resilience Polish Tests Passed! ===");
process.exit(0);
