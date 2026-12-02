# MoodBite 🍳

> **The Stateful, Ultra-Reliable Weeknight Dinner Execution System.**  
> Tell MoodBite what you have in your fridge — get an achievable, delicious dinner in 15–25 minutes with zero food waste, hands-free voice guidance, deterministic culinary physics, and adaptive mid-cook first-aid.

---

## 🎯 Product Direction: The Weeknight Execution System

MoodBite is built for tired home cooks facing a fridge full of random items after a long workday. Rather than serving up aspirational 90-minute recipes or generic AI lists, MoodBite operates as an **auditable, deterministic, local-first kitchen co-pilot**:

1. **Intake Under 45 Seconds**: Fast voice dumps, starter pantry profiles, and rapid quantity tweaks ("Quantity uncertain — tap to set").
2. **Preflight Trust Contract**: Hard status gates (🟢 `READY`, 🟡 `CONDITIONAL`, 🔴 `BLOCKED`) with 1-tap in-pantry substitutions and allergen guards before heat touches a pan.
3. **Chef-Grade Culinary Grammar**: Deterministic archetypes structured on sound culinary physics (`base + protein + veg + sauce/fat + acid + finish`), Maillard fond prep, dense-before-leafy vegetable sequencing, and sodium-aware salt withholding.
4. **Multi-Day Fridge Depletion Arc**: Sequential 3-night dinner plans with automatic pantry inventory deduction upon meal completion and culinary false-positive protection.
5. **Hands-Free Kitchen Execution**: Push-to-talk voice commands, audible step-by-step TTS narration, touch parity, and native wake lock.
6. **Adaptive Mid-Cook First-Aid**: 1-tap SOS recovery (`SCORCH`, `BROKEN_EMULSION`, `OVER_SALTED`, `UNDERCOOKED`) and dynamic tier switching (`Chef` $\leftrightarrow$ `Basic` $\leftrightarrow$ `Lazy`) strictly retaining biological safety gates.
7. **Local-First Crash Recovery**: Full session state and timer recovery via event-sourced logs across browser reloads or device crashes.

---

## 🌟 Key Architecture & Capabilities

### 1. Preflight Trust Contract (Visible Validation Gate)
Before turning on a stove, MoodBite validates feasibility through a formal **Preflight Trust Contract**:
- **Hard Status Gates**:
  - 🟢 **READY**: All required structural ingredients and proteins are verified in your kitchen.
  - 🟡 **CONDITIONAL**: Missing required items have immediate 1-tap in-pantry substitutes available.
  - 🔴 **BLOCKED**: Core ingredients missing without substitutes or strict mode policy violation.
- **Three-Card Auditable Breakdown**:
  - **Confirmed in Kitchen**: Quantities and portions verified; voice/quick-dump items receive an interactive badge (*"Quantity uncertain — tap to set"*).
  - **Assumed Pantry Staples**: Cooking fats, seasonings, and water bounded strictly by active mode (`strict`, `staples`, or `inspire`).
  - **Missing Required**: Explicit culinary metadata (`function`, `culinaryEffect`, `feasibilityNote`, `safeSubstitute`). **Conditionally omitted when zero ingredients are missing.**
- **Soft Warning & Resolution Gate**: 1-tap swap buttons for in-pantry alternatives, paired with a secondary *"Proceed anyway"* override option.

### 2. Chef-Grade Culinary Grammar Engine
MoodBite features a deterministic culinary grammar engine producing valid executable `StepNode` state graphs:
- **Maillard Fond Prep (`isRawProtein`)**: Injects paper-towel surface drying steps before browning whole proteins (chicken breast, steak, pork, salmon) to prevent moisture flash-steaming.
- **Dense-Before-Leafy Vegetable Sequencing**: Classifies produce so dense root vegetables cook alongside proteins, while tender leafy greens (spinach, arugula, herbs) are folded in during the final 1–2 minutes to preserve texture.
- **Sodium-Aware Salt Withholding (`detectSodiumHeavySource`)**: Detects concentrated sodium sources (soy sauce, chicken broth, miso, parmesan, fish sauce) and instructs tasting before salting to prevent over-concentration.
- **Anti-Repetition Flavor Profile Rotation (`FlavorProfile`)**:
  - Six distinct culinary flavor profiles: `herb-garlic`, `tomato-acidic`, `soy-ginger`, `spiced-curry`, `smoky-citrus`, and `homestyle-savory`.
  - Suppresses consecutive meals from repeating the same profile.
- **Zero-Latency Offline Fallbacks**: Synthesizes complete recipes locally with valid `StepNode` graphs and heat levels with zero internet connection.

### 3. "Cook Down the Fridge" Multi-Day Depletion Arc
- **Multi-Night Sequencing**: When 3+ ingredients are present, MoodBite plans a coordinated 3-night trajectory designed to deplete 100% of perishables without flavor fatigue.
- **Automatic Pantry Inventory Deduction (`LocalRepository.recordSessionComplete`)**: Completing a cook session automatically deducts consumed ingredients from `moodbite_pantry_v1` while preserving items flagged as *"Still have"*.
- **Culinary False-Positive Depletion Prevention**: Transformer category gating (`INGREDIENT_FORM_TRANSFORMERS`) and botanical distinct pairs (`BOTANICAL_DISTINCT_PAIRS`):
  - `Fish Sauce` does **not** deplete fresh `Fish`.
  - `Rice Vinegar` / `Rice Noodles` do **not** deplete dry `Rice`.
  - `Garlic Powder` does **not** deplete fresh `Garlic`.
  - `Green Onion` does **not** deplete yellow/red `Onion`.
  - `Sweet Potato` does **not** deplete regular `Potato`.
  - `Butter Lettuce` does **not** deplete dairy `Butter`.
- **Dynamic Next-Night Options**: Filters remaining plan dishes against surviving inventory, automatically regenerating candidate dishes if earlier nights exhausted key proteins or bases.

### 4. Live Cooking Mode & Hands-Free Kitchen Ergonomics
- **Push-to-Talk Kitchen Voice Commands**:
  - Synchronous `isPttPressedRef` tracking eliminates mic permission race conditions.
  - Native touch isolation (`touchAction: "none"`, `onContextMenu` suppression) prevents mobile callout menus during button hold.
  - Supported phrases:
    - `"Next step"` / `"Done"` → Advance to next step
    - `"Previous step"` / `"Back"` → Return to previous step
    - `"Repeat instructions"` → Re-read current step aloud
    - `"Start timer"` / `"Pause timer"` / `"Reset timer"` → Active timer control
    - `"SOS it is burning"` → Open emergency first-aid drawer
- **100% Touch & Voice Parity**: Every action operable hands-free via voice is equally accessible via single-tap touch controls.
- **Audible Step Narration ("Read Step")**: Crystal-clear TTS narration that expands culinary shorthand (`tbsp` → *tablespoons*, `1/2` → *half*) and reads sensory cues aloud.

### 5. Adaptive Mid-Cook Tier Switching & 1-Tap SOS First-Aid
- **Dynamic Tier Switching (`Chef` $\leftrightarrow$ `Basic` $\leftrightarrow$ `Lazy`)**:
  - Dynamically simplifies or expands cooking steps via `transformTierGraph`.
  - **Biological Food Safety Invariant**: Strictly retains all USDA biological safety gates (poultry 74°C, seafood 63°C, mince 71°C) even when collapsing down to the Lazy tier.
- **1-Tap Emergency SOS Recovery Drawer**:
  - 🚨 **SCORCH**: Kill heat, remove burnt fond, downstream heat reduction, withhold salt.
  - 🚨 **BROKEN_EMULSION**: Remove from heat, whisk cold ice cube or warm water, prohibit high heat.
  - 🚨 **OVER_SALTED**: Strip subsequent salt steps, inject acid/dairy buffering.
  - 🚨 **UNDERCOOKED**: Lower heat, cover with lid, enforce biological doneness temperature gate.

### 6. Local-First Session Crash Recovery & Reducers
- **Event-Sourced `CookSession`**:
  - Stateful session reducer (`cookSessionReducer`) tracking `PREFLIGHT` $\rightarrow$ `COOKING` $\rightarrow$ `PAUSED` $\rightarrow$ `COMPLETE` $\rightarrow$ `ABANDONED`.
  - Replays events sequentially across simulated crashes or unexpected browser terminations.
- **Immediate Crash Restoration**: `LocalRepository.getActiveCookSession()` automatically restores step position, active tier, timers, and verified safety gates on mount.

### 7. Cloud Cost & Latency Boundary Controls
- **Deterministic Zero-Cost Routing**: Strict single-ingredient requests without vibe overrides (or requests with `preferDeterministic: true` / offline mode) bypass LLM network requests, returning instant deterministic recipes ($<1$s response, $\$0.00$ cloud cost).
- **Capped Token Budgets**:
  - Hydration: 2,200 tokens
  - Alternate generation: 1,000 tokens
  - Roulette: 700 tokens
- **Timeout & Circuit Breaker Cascade**: Fails fast to offline archetypes if OpenRouter models time out or trip the circuit breaker.
- **Telemetry Ingestion**: Every API response embeds telemetry headers (`X-MoodBite-Provider`, `X-MoodBite-Latency-Ms`, `X-MoodBite-Estimated-Cost-USD`, `X-MoodBite-Tokens-Total`).

---

## 🛠️ Tech Stack

- **Client Framework**: React 19, [TanStack Start](https://tanstack.com/start), [TanStack Router](https://tanstack.com/router), [TanStack Query](https://tanstack.com/query)
- **Styling & Components**: Tailwind CSS v4, Radix UI Primitives, Lucide Icons, Sonner Toasts
- **Voice & Narration**: Web Speech API (`SpeechRecognition`, `SpeechSynthesis`), Web Audio API chimes
- **Mobile Engine**: [Capacitor 8](https://capacitorjs.com/) (`@capacitor/core`, `@capacitor/android`, `@capacitor/app`, `@capacitor/haptics`)
- **Backend & Server**: Nitro, Vite 8, Cloudflare Pages/Workers compatibility
- **Safety & Validation**: Zod runtime schemas, USDA biological safety invariants, allergen blocker taxonomy
- **Testing**: Node test runner with `vite-node` across 78 golden fixture tests and 17 regression suites

---

## 🚀 Getting Started

### Prerequisites
- **Node.js** (v20+ recommended)
- **npm** (or bun)
- *(Optional for Android)*: **Android Studio** with Android SDK and JDK 17/21

### Installation

```sh
# Clone repository
git clone https://github.com/greashx/MoodBite-Public.git
cd MoodBite-Public

# Install dependencies
npm install
```

### Environment Variables
Copy `.env.example` to `.env` and configure your API keys and production security settings:
```sh
OPENROUTER_API_KEY=your_openrouter_key
MOODBITE_API_SESSION_SECRET=your_32_byte_shared_secret
REQUIRE_EXPLICIT_SESSION_SECRET=true
REQUIRE_APP_CHECK=false
FIREBASE_PROJECT_NUMBER=
```
*(MoodBite functions 100% offline using its deterministic culinary grammar engine if no API keys are provided).*

---

## 📜 Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start local Vite development server with API proxy |
| `npm run build` | Compile client and SSR production bundles + pre-render static HTML |
| `npm run preview` | Preview production build locally |
| `npm run typecheck` | Run strict TypeScript compiler verification (`tsc --noEmit`) |
| `npm run test` | Run full test suite across all automated test files |
| `npx vite-node --script tests/goldenFixtureReliability.test.ts` | Run core launch-gate golden fixture tests |
| `npm run verify` | Complete pre-commit verification (`lint && typecheck && test && build`) |
| `npm run format` | Format codebase with Prettier |
| `npm run lint` | Run ESLint checks |

### Android Scripts

| Command | Description |
| :--- | :--- |
| `npm run cap:build` | Build production bundle, generate static index, and sync to Android |
| `npm run cap:sync` | Sync web assets and plugins to `android/` |
| `npm run cap:android` | Launch app on an Android emulator or connected device |
| `npm run cap:open` | Open the `android/` project in Android Studio |

---

## 📱 Building the Android APK

1. **Build and sync production assets**:
   ```sh
   npm run cap:build
   ```
2. **Build Debug APK via Gradle**:
   ```sh
   cd android
   ./gradlew assembleDebug
   ```
   The APK is generated at:  
   `android/app/build/outputs/apk/debug/app-debug.apk`

---

## 🎨 Connected with Lovable

This repository is integrated with [Lovable](https://lovable.dev).
- **History Preservation**: Avoid rewriting published Git history (`git push --force`, rebase/amend) to preserve project history across Lovable synchronizations.
- **Working Branches**: Ensure branches remain buildable and pass `typecheck` before pushing.
