# MoodBite

**Local-first weeknight dinner execution system with deterministic culinary grammar, hands-free voice guidance, and multi-night fridge depletion.**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![React 19](https://img.shields.io/badge/React-19-149eca.svg)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178c6.svg)](https://www.typescriptlang.org/)
[![Capacitor 8](https://img.shields.io/badge/Capacitor-8-119eff.svg)](https://capacitorjs.com/)
[![Offline-First](https://img.shields.io/badge/Engine-Offline--First-2ea44f.svg)](#architecture)

---

## Overview

MoodBite turns whatever is currently in your fridge into an executable 15–25 minute weeknight meal plan without requiring an account or cloud connectivity. Every generated recipe passes through an auditable preflight gate, enforces biological food-safety temperatures, and runs on a deterministic culinary execution graph (`Engine 3.0`) with optional AI enhancement when an API key is configured.

---

## Core Capabilities

| Capability | Description |
| :--- | :--- |
| **Pantry Intake & Preflight Gate** | Fast text/voice pantry dumps with typo normalization, hard allergen blocking, and a three-state feasibility gate (`READY`, `CONDITIONAL`, `BLOCKED`) offering 1-tap in-pantry substitutions before cooking starts. |
| **Deterministic Culinary Engine (Engine 3.0)** | Synthesizes structured execution DAGs (`StepNode` graphs) with Maillard surface-prep steps, dense-before-leafy produce sequencing, sodium-aware salting, and zero-latency offline generation. |
| **3-Night Fridge Depletion** | Coordinates multi-night dinner arcs to finish perishables first, automatically deducting consumed ingredients on completion while preventing false-positive depletion (e.g., *Fish Sauce* vs. *Fish*, *Garlic Powder* vs. *Garlic*). |
| **Hands-Free Cooking Mode** | Push-to-talk voice commands (*"Next step"*, *"Start timer"*, *"Repeat instructions"*, *"SOS it is burning"*), step-by-step TTS narration, native wake lock, and crash-resilient session recovery. |
| **Live Tier Switching & SOS First-Aid** | Mid-cook switching across `Chef`, `Basic`, and `Lazy` execution tiers while preserving USDA food-safety gates, plus 1-tap recovery playbooks (`SCORCH`, `BROKEN_EMULSION`, `OVER_SALTED`, `UNDERCOOKED`). |
| **Localization & Optional Household Sync** | Full UI and culinary dictionary support in English (`en`), Russian (`ru`), and German (`de`), plus opt-in anonymous Firebase household pantry sync and 12-hour dinner vote ballots. |

---

## Architecture

```mermaid
flowchart LR
    Client["Web / Capacitor Client<br/>(React 19 + TanStack Start)"]
    Engine["Engine 3.0<br/>(Deterministic Offline DAG)"]
    API["Nitro / H3 Server<br/>(/api/session, /api/generate, /api/tts, /api/firebase-config)"]
    Cloud["Optional Cloud Services<br/>(OpenRouter, Cloud TTS, Firestore)"]

    Client -->|"Offline / Prefer Deterministic"| Engine
    Client -->|"HMAC Session + Optional App Check"| API
    API -->|"Live AI / TTS / Runtime Config"| Cloud
    API -.->|"Timeout / Circuit Breaker Fallback"| Engine
```

- **Zero-Cost Offline Default**: Runs 100% locally in the browser or Android WebView when offline, when no API key is configured, or when deterministic mode is selected.
- **Fail-Closed Server Guards**: Production endpoints validate `ALLOWED_ORIGINS` CORS policies, enforce body size limits and sliding-window rate limits, and verify origin-bound `X-MoodBite-Session` HMAC tokens minted via `POST /api/session`.

---

## Tech Stack

- **Frontend**: React 19, TanStack Start, TanStack Router, TanStack Query, Tailwind CSS v4, Radix UI, Lucide Icons, Sonner, Embla Carousel, Vaul
- **Mobile**: Capacitor 8 (`@capacitor/core`, `@capacitor/android`, `@capacitor/app`, `@capacitor/haptics`, Speech Recognition & TTS plugins)
- **Server & Build**: Nitro, Vite 8, H3, Zod runtime schemas
- **Testing**: Node.js test runner with `vite-node` across 66 automated test suites

---

## Getting Started

### Prerequisites

- **Node.js** v20+ and **npm**
- *(Optional for Android builds)* **Android Studio** with Android SDK and **JDK 21**

### Quick Start

```sh
git clone https://github.com/greashx/MoodBite-Public.git
cd MoodBite-Public
npm install
npm run dev
```

MoodBite runs **100% offline with zero API keys** using its deterministic culinary engine.

### Environment Variables

Copy `.env.example` to `.env` if you want to enable optional cloud features:

| Variable | Required | Description |
| :--- | :---: | :--- |
| `OPENROUTER_API_KEY` | No | Server-side OpenRouter key for AI recipe generation (`server/api/generate.post.ts`). Never exposed to client bundles. |
| `VITE_API_BASE_URL` | No | Hosted backend base URL for native Capacitor builds pointing to an external server. |
| `MOODBITE_API_SESSION_SECRET` | Prod | 32+ byte shared HMAC secret for guest session tokens across server replicas. |
| `REQUIRE_EXPLICIT_SESSION_SECRET` | No | Set to `"true"` in production to fail fast if `MOODBITE_API_SESSION_SECRET` is unset. |
| `REQUIRE_APP_CHECK` | No | Set to `"true"` alongside `FIREBASE_PROJECT_NUMBER` to require Firebase App Check tokens. |
| `FIREBASE_PROJECT_NUMBER` | No | Firebase project number used to verify App Check JWTs. |
| `ALLOWED_ORIGINS` | No | Comma-separated additional allowed CORS origins. |

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the local Vite dev server with API proxy |
| `npm run build` | Build client and SSR production bundles and static `dist/index.html` |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run ESLint with zero-warning tolerance |
| `npm run typecheck` | Run TypeScript typechecking (`tsc --noEmit`) |
| `npm run test` | Run all 66 automated test suites |
| `npm run test:bench` | Run heavy stress and benchmark test suites |
| `npm run verify` | Run `lint && typecheck && test && build` |
| `npm run format` | Format codebase with Prettier |
| `npm run cap:build` | Build web assets and sync into `android/` |
| `npm run cap:sync` | Sync web assets and Capacitor plugins to `android/` |
| `npm run cap:android` | Open the Android project in Android Studio |
| `npm run cap:apk:release` | Build web assets, sync, and assemble a release APK |

---

## Android Build

1. Build and sync web assets:
   ```sh
   npm run cap:build
   ```
2. Assemble a debug APK with Gradle:
   ```sh
   cd android
   ./gradlew assembleDebug
   ```
   Output: `android/app/build/outputs/apk/debug/app-debug.apk`

*(For Firebase Android integration or release signing, add your own `android/app/google-services.json` and `android/keystore.properties`, both gitignored by default.)*

---

## Project Structure

```text
├── src/
│   ├── components/         # UI views, cooking mode, preflight/SOS modals, settings
│   ├── lib/moodbite/       # Culinary grammar engine (Engine 3.0), food safety, speech, i18n
│   ├── lib/native/         # Capacitor native bridges (wake lock, haptics, back button)
│   ├── routes/             # TanStack Router entry and main shell
│   └── services/           # Local repository, pantry intake, recipe & 3-night plan services
├── server/
│   ├── api/                # /api/generate, /api/tts, /api/session, /api/firebase-config
│   ├── handlers/           # Prompt building, response processing, offline fallback
│   └── utils/              # CORS guards, HMAC session tokens, App Check, rate limiting
├── android/                # Capacitor Android native project
├── tests/                  # Automated unit, safety, localization, and security suites
├── docs/                   # Architecture audit, deployment guide, and developer onboarding
└── public/                 # PWA manifest, service worker, icons, privacy & terms pages
```

---

## Security & Privacy

- **Local-First Storage**: Pantry items, cooking history, and preferences stay in device storage (`localStorage` / `IndexedDB`) with 1-tap JSON export and full data erasure.
- **Zero Static Secrets**: LLM keys remain strictly server-side; optional Firebase client config is served dynamically via `GET /api/firebase-config`.
- **Hardened Cloud Boundaries**: Production API routes default to fail-closed caller authentication and strict origin checks, and [firestore.rules](./firestore.rules) locks down optional anonymous household sync and vote documents.
- **No Ad Trackers**: Zero third-party advertising SDKs or behavioral analytics.

---

## Documentation & License

- [Repository Audit Report](./docs/audit-report.md)
- [Google Cloud Run Deployment Guide](./docs/google-cloud-deploy.md)
- [Onboarding & Architecture Notes](./docs/team-onboarding-and-roadmap.md)

Licensed under the [MIT License](./LICENSE).
