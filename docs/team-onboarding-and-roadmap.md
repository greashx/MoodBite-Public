# MoodBite 🍳 Team Engineering Handbook & Launch Roadmap

> **Welcome to MoodBite!**  
> This guide is designed to onboard you rapidly to the codebase, explain the end-to-end architecture, highlight critical collaboration rules, and outline our workflow for web and Android Capacitor distribution.

---

## 🧭 1. Executive Summary & Product Vision

### The Problem

Cooking at home often fails at the intersection of **fridge fatigue** (a chaotic mix of random ingredients) and **emotional craving** ("I want something crunchy and comforting, but I only have 20 minutes and one pan"). Existing recipe platforms demand rigid shopping lists, are ad-bloated, and abandon cooks the moment the stove is on.

### The MoodBite Solution

MoodBite is an **offline-resilient, dynamic kitchen assistant and recipe engine** that:

1. **Audits Reality**: Ingests what you already have with smart pantry memory, inedible/typo normalization, and strictness controls.
2. **Translates Vibes into Food**: Turns qualitative cravings into structured 3-tier execution plans (`Lazy`, `Basic`, `Chef`), Dinner Rescue recommendations, and 3-Night zero-waste depletion arcs.
3. **Active Guided Cooking Mode**: Step-by-step guidance with multi-sensory doneness cues, Cloud/device narration (`kitchenSpeech.ts`), screen wake lock, countdown timers, and an in-cook **SOS Panic Rescuer** (`SosRecoveryDrawer.tsx`).
4. **Local-First & Zero-Login Privacy**: Pantry, history, and preferences stay local-first with full JSON export, permanent data erasure, and optional household invite-code sync (`householdSyncService.ts`).

---

## 🏗️ 2. High-Level Architecture

MoodBite runs as a **React 19 + TanStack Start/Router** web app and **Capacitor 8 Android shell**, backed by a headless `h3` / Nitro API layer (`src/server.ts`, `dev-api-proxy.ts`, `server/api/`) and optional runtime-configured Firebase (`GET /api/firebase-config`).

```mermaid
flowchart TD
    subgraph Client["Android Capacitor / Web Client"]
        Capacitor["Capacitor 8 Native Shell\n(Wake Lock, Haptics, Back Button)"]
        ReactApp["React 19 SPA (TanStack Router & Query)"]
        LocalStore["Local Repository & Storage\n(Pantry, History LRU 150, Preferences)"]
        OfflineEngine["Engine 3.0 Deterministic DAG Engine\n(Zero-latency offline fallback)"]
    end

    subgraph Backend["Headless API & External Services"]
        APIProxy["h3 / Nitro Server Routes\n(/api/session, /api/generate, /api/tts, /api/firebase-config)"]
        Guards["Request Guards\n(HMAC Guest Session, App Check, Prod CORS, Rate Limits)"]
        OpenRouter["OpenRouter API\n(Server-only OPENROUTER_API_KEY)"]
        CloudTTS["Google Cloud Text-to-Speech\n(/api/tts with Web Speech fallback)"]
        Firebase["Firebase Auth & Firestore\n(Lazy-loaded via /api/firebase-config)"]
    end

    Capacitor --> ReactApp
    ReactApp --> LocalStore
    ReactApp --> OfflineEngine
    ReactApp --> APIProxy
    ReactApp --> Firebase
    APIProxy --> Guards
    Guards --> OpenRouter
    Guards --> CloudTTS
    OpenRouter -.->|Timeout / Key Limit / Offline| OfflineEngine
```

### Core Repository Map

- [src/main.tsx](../src/main.tsx): App entry point, TanStack Router provider, and query client initialization.
- [src/routes/index.tsx](../src/routes/index.tsx): Primary mobile shell coordinating state and views (`InputPantry.tsx`, `ConceptTiersScreen.tsx`, `CookingMode.tsx`, `HistoryView.tsx`, `SettingsView.tsx` + `src/components/settings/*`, `PantryPreflightModal.tsx`, `DinnerRescueModal.tsx`, `ThreeNightPlanModal.tsx`, `SosRecoveryDrawer.tsx`, `PostCookModal.tsx`).
- [src/services/recipeService.ts](../src/services/recipeService.ts), [src/services/fridgePlanService.ts](../src/services/fridgePlanService.ts), [src/services/pantryIntakeService.ts](../src/services/pantryIntakeService.ts): Client orchestration attaching zero-login `getProtectedApiHeaders()` from [src/lib/apiConfig.ts](../src/lib/apiConfig.ts) and triggering automatic Engine 3.0 offline fallbacks on network errors.
- [server/api/generate.post.ts](../server/api/generate.post.ts), [server/api/tts.post.ts](../server/api/tts.post.ts), [server/api/session.post.ts](../server/api/session.post.ts), [server/api/firebase-config.get.ts](../server/api/firebase-config.get.ts), [server/utils/requestGuards.ts](../server/utils/requestGuards.ts): Headless API endpoints, OpenRouter -> Engine 3.0 cascade, Cloud TTS synthesis, short-lived HMAC guest session minting, optional Firebase App Check verification, production CORS allowlisting, and rate limiting.
- [src/lib/moodbite/](../src/lib/moodbite/): Culinary domain core including `engine/cookingDag.ts` (+ `cookingDagArchetypes.ts`), `pantryPreflightEngine.ts` (+ `preflightClassifier.ts`, `preflightSubstitutions.ts`), `dinnerRescueEngine.ts` (+ `dinnerRescuePlaybooks.ts`), `ingredientNormalizer.ts` (+ `ingredientLexicon.ts`), and `kitchenSpeech.ts`.
- [src/lib/i18n/](../src/lib/i18n/): Lazy-loaded localization bundles (`en`, `ru`, `de`) and decomposed `culinaryDictionary.ts` (`dictionaryIngredients.ts`, `dictionaryEquipmentAndVibes.ts`, `dictionaryHelpers.ts`).
- [src/lib/native/](../src/lib/native/) & [src/lib/firebase/client.ts](../src/lib/firebase/client.ts): Capacitor bridges (`wakeLock.ts`, `backButton.ts`, `haptics.ts`) and lazy runtime-configured Firebase SDK loader.

---

## ⚡ 3. Key Design Patterns & Engineering Highlights

### 1. OpenRouter -> Engine 3.0 Deterministic Fallback Pipeline

```mermaid
flowchart LR
    Client["Client + getProtectedApiHeaders()"] -->|/api/session| Session["POST /api/session (HMAC Token)"]
    Client -->|/api/generate| Guards["requestGuards (Auth + CORS + Rate Limit)"]
    Guards -->|Primary| OpenRouter["OpenRouter API"]
    OpenRouter -->|Timeout / 4xx / Offline| Engine3["Engine 3.0 Deterministic Archetype Engine"]
    Engine3 --> Response["Structured 3-Tier Recipe / 3-Night Plan"]
```

- **Strict Provider Scope**: Server generation uses OpenRouter as the sole external LLM provider, falling back directly to the local deterministic Engine 3.0 DAG/archetype engine on outage, key limit, or offline mode.
- **Zero Static API Secrets**: Neither LLM keys nor Firebase Web SDK config strings are embedded in static client bundles; client API helpers fetch runtime tokens/config via `/api/session` and `/api/firebase-config`.

### 2. Strictness Matrix & Preflight Trust Contract

- **`Strict`**: Employs only explicitly declared pantry items plus baseline essentials (`oil`, `salt`, `black pepper`, `water`).
- **`Staples`**: Assumes standard household seasonings and cooking fats.
- **`Inspire`**: Allows up to two external culinary accents, explicitly flagged for pickup/substitution.

### 3. Kitchen Ergonomics & Mobile Native Polish

- **Wake Lock & Back Button Stack**: Active cooking holds screen wake lock; Android hardware back button cleanly dismisses modals/drawers before navigation.
- **Tap-to-Flip Measurements**: Instant switching between `smart_hybrid`, `metric`, and `imperial_spoons`.

---

## ⚠️ 4. Critical Collaboration Rules (Read Before Coding!)

> [!CAUTION]
>
> ### 🚨 Git & Lovable Integration Guardrail
>
> This repository is synchronized with **[Lovable](https://lovable.dev)**.
>
> - **DO NOT REWRITE GIT HISTORY**: Never run `git push --force`, `git rebase`, `git commit --amend`, or squash commits on pushed branches.
> - Doing so desynchronizes Lovable and can lose cloud project history.
> - Always make forward commits and keep the branch in a passing state.

### Code Quality Gates

Before opening a pull request or pushing code, always run:

```sh
npm run verify
```

This runs in sequence:

1. `npm run lint` (`eslint .` — zero errors)
2. `npm run typecheck` (`tsc --noEmit` — zero errors)
3. `npm run test` (55 unit & integration suites via `scripts/run-tests.mjs`)
4. `npm run build` (Vite/Nitro build + clean `dist/` generation via `scripts/postbuild.mjs`)

For heavy stress/timing benchmarks separately:

```sh
npm run test:bench
```

---

## 🚀 5. Developer Quickstart

### Prerequisites

- **Node.js**: v20+
- **npm**
- **Android Studio** (for Capacitor Android native builds)

### Initial Setup

```sh
git clone https://github.com/greashx/MoodBite.git
cd MoodBite
npm install
cp .env.example .env
```

Configure `.env` variables as needed on the server side:

```ini
OPENROUTER_API_KEY=your_openrouter_key
MOODBITE_API_SESSION_SECRET=your_random_32byte_hex_secret
# Optional production CORS / auth overrides:
# ALLOWED_ORIGINS=https://moodbite.app,https://www.moodbite.app
# REQUIRE_API_AUTH=true
# Optional runtime Firebase client config (served via GET /api/firebase-config):
# FIREBASE_API_KEY=...
# FIREBASE_AUTH_DOMAIN=...
# FIREBASE_PROJECT_ID=...
# FIREBASE_APP_ID=...
# FIREBASE_PROJECT_NUMBER=...
```

_(Note: You can run and test the entire app without live API keys; MoodBite automatically executes deterministic Engine 3.0 offline mode.)_

### Running the App

```sh
# Start web dev server (includes dev-api-proxy for /api/session, /api/generate, /api/tts, /api/firebase-config)
npm run dev

# Run full verification gate
npm run verify

# Build web assets & sync Android Capacitor project
npm run cap:build
npm run cap:android
```

---

## 🎯 6. Launch & Ongoing Engineering Tracks

- **Track 1 (Implemented)**: Zero-login caller verification (`/api/session` HMAC guest tokens + optional Firebase App Check), strict production `ALLOWED_ORIGINS` CORS, and fail-closed `REQUIRE_API_AUTH` on `/api/generate` & `/api/tts`.
- **Track 2 (Implemented)**: Zero-error ESLint verification in `npm run verify` & `.github/workflows/ci.yml`, Prettier baseline, and full 55-suite test coverage (`scripts/run-tests.mjs`) plus separated `npm run test:bench`.
- **Track 3 (Implemented)**: Modular decomposition across `SettingsView.tsx` (`src/components/settings/*`), `culinaryDictionary.ts`, `pantryPreflightEngine.ts`, `dinnerRescueEngine.ts`, `ingredientNormalizer.ts`, and `engine/cookingDag.ts` while preserving all public exports.
- **Android / Store Milestones**: App icon & splash assets, release keystore signing (`android/app/build.gradle`), store listing & in-app privacy/data-erasure compliance, and iOS Capacitor preparation.
