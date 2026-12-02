# MoodBite Repository Audit & Implementation Report

---

### 1. Executive Summary & Core Tech Stack

- **Project Identity:** MoodBite is an offline-resilient, dynamic kitchen assistant that transforms raw pantry items and culinary mood descriptors into a structured, 3-tier execution plan (`Lazy`, `Basic`, `Chef`), alongside Dinner Rescue single-pan recommendations and 3-Night Fridge Depletion arcs.
- **Frontend Stack:**
  - **Framework & Routing:** React 19 driven by TanStack Start and TanStack Router (`src/routes/index.tsx` as primary container with decomposed domain views, modals, and `src/components/settings/*` sections).
  - **Styling & UI:** Tailwind CSS v4, Radix UI primitives, Lucide React, Sonner toast notifications, Embla Carousel, and Vaul drawers.
  - **Localization & Lazy Loading:** Supports English (`en`), Russian (`ru`), and German (`de`) with dynamic/lazy locale bundle loading and modular culinary dictionaries (`src/lib/i18n/culinaryDictionary.ts`, `dictionaryIngredients.ts`, `dictionaryEquipmentAndVibes.ts`, `dictionaryHelpers.ts`).
- **Persistence & Sync:**
  - Client-side storage uses versioned `localStorage` + IndexedDB (`src/services/localRepository.ts`, `src/services/storageService.ts`), storing preferences (`moodbite_prefs`), active pantry, active 3-night plans, and an LRU cooking history (capped at 150 recipes while preserving favorites).
  - **Runtime-Configured Firebase (`GET /api/firebase-config`):** `src/lib/firebase/client.ts` lazily loads the Firebase SDK and resolves client config from `/api/firebase-config` at runtime so no `AIzaSy...` client keys are statically bundled into `dist/`.

### 2. LLM Pipeline, Engine 3.0 Fallback & API Hardening

- **Provider Cascade (`server/api/generate.post.ts`):**
  - **Primary Live Provider:** OpenRouter (`OPENROUTER_API_KEY` server-only).
  - **Deterministic Offline Fallback (Engine 3.0):** If OpenRouter is unavailable, rate-limited, timed out, or `forceOfflineMode` is active, generation falls back seamlessly to the deterministic culinary DAG & vector pairing engine (`src/lib/moodbite/engine/index.ts`, `vectorDagGenerator.ts`, `cookingDag.ts`, `cookingDagArchetypes.ts`).
- **Caller Verification, CORS & Cost Protection (`server/utils/requestGuards.ts`, `server/api/session.post.ts`):**
  - **Zero-Login Auth:** Clients obtain short-lived, origin-bound HMAC-SHA256 guest session tokens via `POST /api/session` (`getProtectedApiHeaders()` in `src/lib/apiConfig.ts`) and send `X-MoodBite-Session` (plus `X-Firebase-AppCheck` when configured).
  - **Fail-Closed Production Guards:** `REQUIRE_API_AUTH` defaults to fail-closed (`401`) in production (`NODE_ENV=production` or Cloud Run `K_SERVICE`), `ALLOWED_ORIGINS` strictly gates production CORS (`403` without wildcard `*` reflection), body limits (`64KB` on `/api/generate`, `16KB` on `/api/tts`, `2KB` on `/api/session`) and sliding-window per-IP + verified-session rate limits guard spend.

### 3. Feature & Module Architecture Matrix

| Module                                                                                                                                                                                   |  Status  | Description & Highlights                                                                                                                                                                                                                              |
| :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Pantry & Preflight**<br/>`InputPantry.tsx`, `pantryPreflightEngine.ts`, `preflightClassifier.ts`, `preflightSubstitutions.ts`, `PantryPreflightModal.tsx`                              | Complete | Voice & quick pantry intake (`pantryIntakeService.ts`), typo/inedible classification (`ingredientNormalizer.ts`, `ingredientLexicon.ts`), hard allergen blocks, 1-tap pantry substitutions, and strictness controls (`strict`, `staples`, `inspire`). |
| **Concept, Rescue & Multi-Night**<br/>`ConceptTiersScreen.tsx`, `TierCards.tsx`, `DinnerRescueModal.tsx`, `ThreeNightPlanModal.tsx`, `dinnerRescueEngine.ts`, `dinnerRescuePlaybooks.ts` | Complete | 3-tier execution (`Lazy`, `Basic`, `Chef`), Embla alternate carousel, Dinner Rescue rapid wedge, and 3-Night zero-waste depletion planner (`fridgePlanService.ts`).                                                                                   |
| **Active Cooking & Speech**<br/>`CookingMode.tsx`, `SosRecoveryDrawer.tsx`, `PostCookModal.tsx`, `kitchenSpeech.ts`, `server/api/tts.post.ts`                                            | Complete | Step-by-step DAG timeline, USDA safety gates, sensory doneness cues, Studio Cloud TTS (`/api/tts` with device fallback), hands-free voice commands, SOS Rescue, and zero-scroll Post-Cook logging.                                                    |
| **Cookbook & Settings**<br/>`HistoryView.tsx`, `SettingsView.tsx`, `src/components/settings/*`                                                                                           | Complete | History, favorites, display/theme (`system`/`light`/`dark`), haptics, measurement flip (`smart_hybrid`, `metric`, `imperial_spoons`), household invite sync, JSON data export, full data erasure, and in-app Privacy/Terms viewer.                    |

### 4. Verification, Build & CI Pipeline

- **Verification Gate (`npm run verify`):** Runs `npm run lint` (ESLint `0` errors), `npm run typecheck` (`tsc --noEmit`), `npm run test` (55 unit/integration suites via `scripts/run-tests.mjs`), and `npm run build` (Vite/Nitro build + `scripts/postbuild.mjs` clean static asset copy to `dist/`).
- **Benchmark Runner (`npm run test:bench`):** Separately executes the 4 heavy stress/benchmark suites (`RUN_BENCH_TESTS=true`).
- **CI Integration (`.github/workflows/ci.yml`):** Automated ESLint, TypeScript check, test suite execution, and production build verification on pull requests and branch pushes.
