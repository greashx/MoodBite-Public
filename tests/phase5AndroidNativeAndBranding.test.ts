import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

console.log(
  "=== Running Phase 5: Android Native, Google Play Readiness & Branded Assets Tests ===",
);

// 1. PWA Manifest & Branded Web Icons in public/
{
  const manifestPath = path.resolve(process.cwd(), "public/manifest.json");
  assert.ok(fs.existsSync(manifestPath), "public/manifest.json must exist");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
  assert.strictEqual(manifest.short_name, "MoodBite", "manifest.json short_name must be MoodBite");
  assert.ok(
    Array.isArray(manifest.icons) && manifest.icons.length >= 2,
    "manifest.json must declare icons",
  );

  const webAssets = [
    "public/icon-192.png",
    "public/icon-512.png",
    "public/apple-touch-icon.png",
    "public/og-image.png",
  ];
  for (const rel of webAssets) {
    const full = path.resolve(process.cwd(), rel);
    assert.ok(fs.existsSync(full), `${rel} must exist`);
    const stat = fs.statSync(full);
    assert.ok(stat.size > 1000, `${rel} must be a non-empty PNG (${stat.size} bytes)`);
  }
  console.log(
    "  ✓ 1. PWA manifest.json and branded web icons (192, 512, apple-touch-icon, og-image) verified",
  );
}

// 2. Android build.gradle & proguard-rules.pro release hardening
{
  const gradleSrc = fs.readFileSync(
    path.resolve(process.cwd(), "android/app/build.gradle"),
    "utf-8",
  );
  assert.ok(
    gradleSrc.includes('applicationId "com.moodbite.app"'),
    "android/app/build.gradle must set applicationId to com.moodbite.app",
  );
  assert.ok(
    gradleSrc.includes("minifyEnabled true") && gradleSrc.includes("shrinkResources true"),
    "android/app/build.gradle release buildType must enable R8 minifyEnabled and shrinkResources",
  );
  assert.ok(
    gradleSrc.includes("MOODBITE_UPLOAD_STORE_FILE"),
    "android/app/build.gradle must support release keystore signing via environment/properties",
  );

  const proguardSrc = fs.readFileSync(
    path.resolve(process.cwd(), "android/app/proguard-rules.pro"),
    "utf-8",
  );
  assert.ok(
    proguardSrc.includes("com.getcapacitor.**") &&
      proguardSrc.includes("android.webkit.JavascriptInterface"),
    "proguard-rules.pro must keep Capacitor bridge and JavascriptInterface classes",
  );

  const androidGitignore = fs.readFileSync(
    path.resolve(process.cwd(), "android/.gitignore"),
    "utf-8",
  );
  assert.ok(
    androidGitignore.includes("*.jks") && androidGitignore.includes("*.keystore"),
    "android/.gitignore must exclude *.jks and *.keystore files",
  );
  console.log(
    "  ✓ 2. Android build.gradle, R8 ProGuard rules, and keystore .gitignore hygiene verified",
  );
}

// 3. AndroidManifest.xml & MainActivity.java permissions and orientation
{
  const manifestXml = fs.readFileSync(
    path.resolve(process.cwd(), "android/app/src/main/AndroidManifest.xml"),
    "utf-8",
  );
  assert.ok(
    manifestXml.includes("android.permission.RECORD_AUDIO"),
    "AndroidManifest.xml must declare RECORD_AUDIO permission for voice features",
  );
  assert.ok(
    manifestXml.includes('android:screenOrientation="portrait"'),
    "AndroidManifest.xml must lock MainActivity to portrait orientation",
  );
  assert.ok(
    manifestXml.includes('android:usesCleartextTraffic="false"') &&
      manifestXml.includes('android:allowBackup="false"'),
    "AndroidManifest.xml must disable cleartext traffic and auto-backup",
  );

  const mainActivityJava = fs.readFileSync(
    path.resolve(process.cwd(), "android/app/src/main/java/com/moodbite/app/MainActivity.java"),
    "utf-8",
  );
  assert.ok(
    mainActivityJava.includes("WindowCompat.setDecorFitsSystemWindows(window, false)") &&
      mainActivityJava.includes("WindowInsetsControllerCompat"),
    "MainActivity.java must configure edge-to-edge system bars and theme-aware status/nav bar icons",
  );

  const instrumentedTest = fs.readFileSync(
    path.resolve(
      process.cwd(),
      "android/app/src/androidTest/java/com/getcapacitor/myapp/ExampleInstrumentedTest.java",
    ),
    "utf-8",
  );
  assert.ok(
    instrumentedTest.includes('"com.moodbite.app"'),
    "ExampleInstrumentedTest.java must assert com.moodbite.app package name",
  );
  console.log(
    "  ✓ 3. AndroidManifest.xml, MainActivity WebView audio permission bridge, and instrumented test verified",
  );
}

// 4. Branded Android Launcher & Splash Resources
{
  const androidIcons = [
    "android/app/src/main/res/mipmap-mdpi/ic_launcher.png",
    "android/app/src/main/res/mipmap-hdpi/ic_launcher.png",
    "android/app/src/main/res/mipmap-xhdpi/ic_launcher.png",
    "android/app/src/main/res/mipmap-xxhdpi/ic_launcher.png",
    "android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png",
    "android/app/src/main/res/drawable/splash.png",
  ];
  for (const rel of androidIcons) {
    const full = path.resolve(process.cwd(), rel);
    assert.ok(fs.existsSync(full), `${rel} must exist`);
    assert.ok(fs.statSync(full).size > 100, `${rel} must be a valid non-empty PNG`);
  }
  console.log("  ✓ 4. Branded Android mipmap launcher icons and splash screens verified");
}

// 5. Standalone Crawlable Privacy Policy & Terms HTML + Dynamic Native Theme Bridge
{
  const privacyHtmlPath = path.resolve(process.cwd(), "public/privacy.html");
  const termsHtmlPath = path.resolve(process.cwd(), "public/terms.html");
  assert.ok(
    fs.existsSync(privacyHtmlPath),
    "public/privacy.html must exist for Google Play Console URL requirement",
  );
  assert.ok(
    fs.existsSync(termsHtmlPath),
    "public/terms.html must exist for standalone Terms of Service",
  );

  const privacyHtml = fs.readFileSync(privacyHtmlPath, "utf-8");
  assert.ok(
    privacyHtml.includes("android.permission.RECORD_AUDIO") &&
      privacyHtml.includes("Data Deletion"),
    "public/privacy.html must explicitly disclose RECORD_AUDIO permission and Data Deletion instructions",
  );

  const mainActivityJava = fs.readFileSync(
    path.resolve(process.cwd(), "android/app/src/main/java/com/moodbite/app/MainActivity.java"),
    "utf-8",
  );
  assert.ok(
    mainActivityJava.includes("MoodBiteNativeTheme") && mainActivityJava.includes("setDarkTheme"),
    "MainActivity.java must expose MoodBiteNativeTheme.setDarkTheme JavascriptInterface",
  );

  const themeTs = fs.readFileSync(path.resolve(process.cwd(), "src/lib/theme.ts"), "utf-8");
  assert.ok(
    themeTs.includes("MoodBiteNativeTheme") && themeTs.includes("setDarkTheme"),
    "src/lib/theme.ts must invoke MoodBiteNativeTheme.setDarkTheme when theme changes",
  );
  console.log(
    "  ✓ 5. Standalone public/privacy.html, public/terms.html, and MoodBiteNativeTheme bridge verified",
  );
}

// 6. Modularized Server & Cooking Architecture
{
  const modularFiles = [
    "server/utils/jsonRepair.ts",
    "server/utils/dishNormalizer.ts",
    "server/prompts/recipePrompts.ts",
    "src/components/moodbite/cookingModeHelpers.tsx",
  ];
  for (const rel of modularFiles) {
    assert.ok(
      fs.existsSync(path.resolve(process.cwd(), rel)),
      `${rel} must exist as a modularized unit`,
    );
  }
  console.log(
    "  ✓ 6. Modularized server utilities, prompt builders, and cooking mode helpers verified",
  );
}

console.log(
  "=== All Phase 5 Android Native, Google Play Readiness & Branded Assets Tests Passed! ===",
);
process.exit(0);
