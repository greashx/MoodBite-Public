# Google Cloud Run Backend Deployment Guide

This guide walks you through deploying the MoodBite API & SSR backend to **Google Cloud Run**. Once deployed, your web and Android Capacitor clients securely call `/api/session`, `/api/generate`, `/api/tts`, and `/api/firebase-config`.

---

## 1. Prerequisites

1. A Google Cloud Project with billing enabled.
2. [Google Cloud SDK (`gcloud`)](https://cloud.google.com/sdk/docs/install) installed locally **or** open in [Google Cloud Shell](https://shell.cloud.google.com/).

Authenticate and configure your project once:

```bash
gcloud auth login
gcloud config set project YOUR_PROJECT_ID
```

Enable required Google Cloud APIs:

```bash
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
```

---

## 2. Initial Manual Deployment

From the root of the `MoodBite` repository, deploy to Cloud Run:

```bash
gcloud run deploy moodbite-api \
  --source . \
  --platform managed \
  --region europe-west3 \
  --allow-unauthenticated \
  --memory 512Mi \
  --timeout 30s \
  --set-env-vars OPENROUTER_API_KEY="YOUR_OPENROUTER_KEY",MOODBITE_API_SESSION_SECRET="YOUR_64_HEX_SECRET",REQUIRE_API_AUTH="true",ALLOWED_ORIGINS="https://moodbite.app,https://www.moodbite.app,https://localhost,capacitor://localhost,ionic://localhost"
```

> [!NOTE]
>
> - **LLM Provider Cascade:** MoodBite uses **OpenRouter -> Engine 3.0 Deterministic Offline Fallback** on `/api/generate`. Do **not** configure `VITE_*_API_KEY` variables so keys never leak into browser bundles.
> - **Caller Auth & Cost Protection:** Although Cloud Run allows unauthenticated HTTPS ingress (`--allow-unauthenticated`) for public mobile/web clients, `server/utils/requestGuards.ts` enforces fail-closed caller authentication (`REQUIRE_API_AUTH="true"` defaults active when `NODE_ENV=production` or `K_SERVICE` is set), validating origin-bound `X-MoodBite-Session` HMAC tokens minted via `POST /api/session` (and optional `X-Firebase-AppCheck` JWTs when `FIREBASE_PROJECT_NUMBER` is set) alongside strict `ALLOWED_ORIGINS` CORS validation.
> - **Optional Firebase Runtime Config & Cloud TTS:** Add `FIREBASE_API_KEY`, `FIREBASE_PROJECT_ID`, `FIREBASE_APP_ID`, `FIREBASE_AUTH_DOMAIN`, and `FIREBASE_PROJECT_NUMBER` (served via `GET /api/firebase-config`) and `GOOGLE_CREDENTIALS_JSON` (for Google Cloud TTS via `POST /api/tts`) as needed.

---

## 3. Automated Continuous Deployment via GitHub Actions

A GitHub Actions workflow can deploy automatically from the default branch using a dedicated Service Account.

### One-Time Setup: Create Service Account for GitHub Actions

```bash
export PROJECT_ID="YOUR_PROJECT_ID"
export SA_NAME="github-actions-deployer"

gcloud iam service-accounts create $SA_NAME \
  --display-name="GitHub Actions Cloud Run Deployer" \
  --project=$PROJECT_ID

export SA_EMAIL="$SA_NAME@$PROJECT_ID.iam.gserviceaccount.com"

gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$SA_EMAIL" \
  --role="roles/run.admin"

gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$SA_EMAIL" \
  --role="roles/cloudbuild.builds.editor"

gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$SA_EMAIL" \
  --role="roles/storage.admin"

gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$SA_EMAIL" \
  --role="roles/iam.serviceAccountUser"

gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member="serviceAccount:$SA_EMAIL" \
  --role="roles/artifactregistry.admin"

gcloud iam service-accounts keys create key.json \
  --iam-account=$SA_EMAIL \
  --project=$PROJECT_ID
```

### Add Secrets to GitHub Repository

1. Open your repository on GitHub > **Settings** > **Secrets and variables** > **Actions** > **New repository secret**.
2. Add:
   - `GCP_PROJECT_ID`
   - `GCP_SA_KEY` (contents of `key.json`)
   - `OPENROUTER_API_KEY`
   - `MOODBITE_API_SESSION_SECRET`
3. Remove the temporary local key file:
   ```bash
   rm key.json
   ```

---

## 4. Connect the Android Capacitor App to Cloud Run

1. Set the deployed service URL in your build environment (`.env`):
   ```env
   VITE_API_BASE_URL="https://your-cloud-run-service.run.app"
   ```
   _(Ensure the deployed origin or Capacitor origin `https://localhost` / `capacitor://localhost` / `ionic://localhost` is included in `ALLOWED_ORIGINS`.)_
2. Rebuild static web assets (`dist/`) and sync Android:
   ```bash
   npm run cap:build
   ```
3. Open Android Studio or run on device:
   ```bash
   npm run cap:android
   ```

---

## 5. Monitoring & Logs

Inspect live Cloud Run logs:

```bash
gcloud run services logs tail moodbite-api --region europe-west3
```
