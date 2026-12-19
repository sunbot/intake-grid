# Deploy NutriPlan so you can use it anywhere

You end up with **one HTTPS address** that serves both the app and its API, for example
`https://nutriplan-xyz.onrender.com`:

- **Browser:** open the address on any computer or phone.
- **Android home screen:** open it in Chrome → ⋮ menu → **Add to Home screen**. It launches full-screen like an app.
- **Real Android app (optional):** build an APK that points at the same address (section 3).

Your data lives in a Postgres database that you own (free tier is fine for one person).

---

## 1. Create the database (Neon, free)

1. Sign up at **neon.tech** → **New project** (choose the region nearest you).
2. Copy the **connection string**. It looks like
   `postgresql://user:password@ep-something.us-east-2.aws.neon.tech/neondb?sslmode=require`.
   Keep it private.

Any Postgres 14+ works: Supabase, Railway, or your host's own Postgres. NutriPlan accepts this `postgres://…`
URL format directly in `DATABASE_URL`.

## 2. Deploy the app (Render, using the Dockerfile)

The code must be in a GitHub repo Render can see. This project lives in the `nutriplan/` folder of `sunbot/intake-grid`.

Render redeploys after every master change under `nutriplan/`, docs included. A build filter (deploy only for `backend/`, `mobile/`
and the Dockerfile) was tried on 2026-12-19, but a docs-only merge still deployed, so it was removed. Skipping docs-only deploys
reliably would mean turning Render's auto-deploy off and letting CI call the deploy hook only when those paths change.

1. Sign up at **render.com** with GitHub and allow access to the repo.
2. **New → Web Service** → pick the repo → branch `master` (the default branch).
3. Settings:
   - **Root Directory:** `nutriplan`
   - **Runtime / Language:** Docker (it finds `nutriplan/Dockerfile`)
   - **Health check path:** `/health`
   - **Instance type:** the free one works but sleeps when idle, so the first open after a break takes about a minute. The cheapest paid instance stays awake.
4. **Environment variables:**

   | Key | Value |
   |---|---|
   | `DATABASE_URL` | the Neon connection string |
   | `Auth__FirebaseProjectId` | your Firebase project id. **Required: the API won't start without it.** Sign-in setup: [AUTH.md](AUTH.md) |
   | `EXPO_PUBLIC_FIREBASE_API_KEY`, `…_AUTH_DOMAIN`, `…_PROJECT_ID`, `…_APP_ID` | your Firebase web-app config (public values, used to build the web app) |
   | `Auth__OwnerSubject` | your Firebase user id, after your first sign-in (claims the existing data once) |
   | `App__TimeZone` | your time zone, e.g. `America/Chicago` (so "today" flips at your midnight) |
   | `Claude__ApiKey` | *(optional)* your Anthropic API key for smarter chat and recipe ideas |
   | `Usda__ApiKey` | *(optional)* free api.data.gov key for USDA FoodData Central: branded product search and USDA barcode lookups. Without it, branded search says it isn't set up and barcodes use Open Food Facts only |
   | `Claude__InterpreterModel` | *(optional)* `claude-haiku-5-5` to keep chat costs to cents a month |

5. **Create Web Service.** The first build takes several minutes (it builds the app and downloads USDA data).
   On first start it loads ~13,600 foods into the database in about 30 seconds.
6. Open the URL and **Continue with Google**. The first time you'll see "Not invited yet" with your account ID: set it as
   `Auth__OwnerSubject` (see [AUTH.md](AUTH.md)), let Render restart, then tap Try again. Leave the Server URL as is.

**Other hosts:** the same Dockerfile and environment variables work on Railway, Fly.io, Azure Container Apps, or a
$5 VM with `docker run`. The container listens on `$PORT` (default 8080).

## 3. Optional: an installable Android app (APK)

The home-screen web app covers most things. Build the native app if browser camera scanning or voice don't
behave well on your phone. Both always work in the native app.

On your PC (needs Node 22+), with a free account at **expo.dev**:

```bash
cd nutriplan/mobile
npm install
# Point the app at your deployment:
#   edit eas.json → build.preview.env.EXPO_PUBLIC_API_URL = "https://<your-app>.onrender.com"
npx eas-cli@latest login
npx eas-cli@latest build --platform android --profile preview
```

Expo builds it in the cloud (about 10–20 min) and gives you a link and QR code for an `.apk`. Open it on the
phone and allow "install unknown apps" for your browser. In the app: **More → Settings** → enter your API key.
Future JavaScript-only changes can be pushed without reinstalling (`eas update`), but that's optional.

## Speed on free hosting

- [Render Free](https://render.com/docs/free) spins down after about 15 minutes idle. Neon can suspend independently.
  A slow read displays “Still connecting…” after 5 seconds. A single 90-second deadline covers the entire GET including
  token retrieval, the first request, backoff and up to six more attempts for gateway 502/503/504 errors. A known provider
  failure, cancellation or lost connection stops the cycle. Writes bypass this retry loop. The existing single 401 token
  refresh is separate. A deadline limits waiting per read, not the total time to load multiple screens.
- **Monitoring:** this repo does not schedule a pinger. Check any external monitor’s target, response body and actual
  gaps between successful checks. A 10-minute schedule can miss the 15-minute window. Confirm [Render’s terms](https://render.com/acceptable-use)
  before using traffic to prevent idle sleep. A 31-day month has 744 hours out of 750 shared free workspace hours.
  The public GET /health handler returns `{"status":"ok"}` without a database query. A process restart still checks
  migrations. A successful health check does not measure signed-in app readiness.
- **Same region:** put the Render service and the Neon project in the same region, close to the people using the app. Each
  screen makes several database round trips, so a distant database multiplies the delay. Render: service → Settings → Region.
  Neon: project → Settings (the region is in the connection string, e.g. `us-east-2`). Changing a Neon region means a new
  project and a data copy, so confirm with the owner first.
- **Render logs:** compare `Ready N s after the process started` with app timings. This excludes host provisioning.
  API calls taking at least one second and server errors log a template such as
  `API request: GET /api/foods/barcode/{code} 503 1834 ms`. This timing log excludes actual route values and query strings.

### Test a branch before merging

1. Wait for backend, app and browser CI to pass. Run **Intake Grid Android APK** on the test branch with a unique
   release tag. Check Settings → About against that commit. It installs over the same Android package.
2. Confirm the server address before testing. The normal APK default points at production. For backend testing use a
   separate staging server and database with test accounts. A branch push does not deploy the production Render hook.
3. Compare an immediate reopen and an open after 20+ minutes of service inactivity. Avoid a manual health request before
   opening. Record time to the usable diary and save confirmation separately. Compare boot logs against request timing.
   Include an offline attempt, changing a pending search and a normal save. Verify the saved entry appears exactly once.

### Today performance checks

- The session response advertises `supportsToday`. A compatible app requests
  `GET /api/diary/YYYY-MM-DD?includeToday=true`. With the new server it gets the selected day's actuals, remaining
  plan entries and four summary goals together. Quick Log starts after the diary and goals arrive. The full targets
  catalog is fetched when needed. Older clients still receive the original day shape. On older servers, the app
  continues to request the week and targets separately.
- On Android, sign in and open Today, then close and reopen the app on the same day. After account validation,
  a slow read can show a timestamped calorie and macro summary while loading. Only the last summary and goals,
  server, account ID, date and timestamp go into encrypted SecureStore. The preview expires within 24 hours and
  must match the current local date, server and account. It cannot be edited or used before account verification.
  Switching accounts or servers, signing out and access denial clear it. Web uses memory only.
- In **Settings → About**, record the account check and Today timings in milliseconds. These in-memory measurements
  start with the session check after Firebase gets a token and end with the first live Today render. They exclude
  booting the phone app, the token wait and Quick Log. Open directly to Today for comparable samples.
- On the test server, compare Today against Week after planning, logging, moving, and undoing a meal. Verify that
  goals change after saving targets. Use a separate account to confirm private entries and previews remain isolated.
  An APK connected to an older server can test the preview and fallback but cannot validate the reduced request count.

### AI usage and optional spending threshold

After deploying the matching API, sign in as owner and select **Settings → AI usage → Show AI usage**.
This reads `GET /api/account/ai-usage`. Data starts at deployment. Older servers do not have this endpoint.
The additive `ai_usage` migration creates one row per UTC month, feature and response model. It stores only
aggregate counts, timing and estimated USD. There are no prompts, generated text or account IDs in this table.
A call means one SDK operation. Failed calls include transport errors, refusals, cutoffs and invalid JSON.
Reported tokens still count on failed operations. SDK retries without usage reports and storage failures may
undercount actual spending. Compare totals to Anthropic billing.

The estimates use [standard short text prices](https://platform.claude.com/docs/en/about-claude/pricing)
in USD per million input/output tokens, checked 2026-12-13. Opus 5.5 costs $4/$20, Sonnet 5.5 $2/$10
and Haiku 5.5 $0.10/$0.50 for prompts up to 100k. No caching, discounts or special tiers are assumed.
Unknown rates and missing usage are flagged and excluded from totals. Review rates in AiMeter when changing models.

Leave `Claude__MonthlyLimitUsd` unset for monitoring only. Setting it to `5` pauses further paid calls across
all users once recorded monthly estimates reach $5. Zero pauses immediately. Unknown model prices also pause
calls when a threshold is set. Existing in-flight requests can cross it. Configure provider billing controls for a
hard limit. The rules parser and saved recipes remain available. Changing this setting requires a server restart.

**Abuse limits on Ask** (`AiQuota`, 2026-12-18): a message over 1,000 characters is refused before any AI call (the app's
text box stops at 1,000); each person may send 20 Ask messages a minute (rate limiter `assistant`, HTTP 429 "Too many
requests…"); new recipe ideas (the most expensive model) are limited to 5 a minute per person, after which Ask says no ideas were made
and why. These per-minute counts are in memory (they reset on restart; one server instance assumed).

**Daily allowance per person** (2026-12-18): each person's estimated AI spend is stored per UTC day and feature in
`ai_usage_daily` (day, user id, feature, calls, estimated USD; no prompts or results; rows older than 90 days are deleted).
Once a person reaches `Claude__DailyUserLimitUsd` (default `0.50`; set it empty to turn it off) their Ask messages use the
built-in rules and no new recipe ideas are made until the next UTC day, with a note saying so. The owner's benchmark isn't
capped. Settings → AI usage shows each person's month total and today's spend. The check happens before a call, so one call
can take a person slightly past the allowance. The monthly threshold above still caps the total across everyone.
Migration `20261218200000_AiUsageDaily` only adds the table (rollback: `dotnet ef database update 20261217233220_InvitationCodes`, the
previous migration drops it, losing only the per-person history).

## Updating

Push to the branch Render deploys from. Render rebuilds automatically, and database migrations run on startup.
Your data stays in Neon.

One-time data steps that a deploy doesn't do on its own are listed in the docs that introduce them, e.g. giving USDA
Foundation foods the measures of their linked SR Legacy food (`enrich-usda-portions`, see `docs/LOGGING.md`). Run them with a
dry run first, and only with a recent backup.

## Backups

Neon keeps point-in-time history on its free tier. For your own copy:
`pg_dump "<DATABASE_URL>" > nutriplan-backup.sql`.

## GitHub Actions (automatic checks, optional deploy trigger)

`.github/workflows/nutriplan-ci.yml` runs on every push and pull request that touches `nutriplan/`:

1. **Backend:** build, then all tests against a real Postgres, then a check that the database model matches the migrations.
2. **App:** type-check, lint, and the web export the Docker image uses.
3. **Deploy (only on the default branch `master`, only if both pass):** calls a Render deploy hook, if you add the secret below.

Render already redeploys on every push to the connected branch by default. To make it deploy only after the checks pass:
in Render, turn off auto-deploy for the service (Settings → Build & Deploy); copy its **Deploy Hook** URL; in GitHub
go to repo → Settings → Secrets and variables → Actions → **New repository secret** named `RENDER_DEPLOY_HOOK_URL`.
The workflow does nothing for deploys until that secret exists, so it's safe to leave as is.

Copilot: with a Copilot plan, ask it for a review on a pull request, or use the Copilot chat in GitHub to extend this workflow.

## Android app without a computer (GitHub builds the APK)

`.github/workflows/nutriplan-android.yml` builds an installable APK in GitHub's cloud and publishes it at
`https://github.com/<owner>/<repo>/releases/tag/android-latest`.

1. (Optional) Repo → Settings → Secrets and variables → Actions → **Variables** → add `NUTRIPLAN_API_URL` = your Render address,
   so the app already knows its server. Or skip it and type the address in the app under More → Settings.
2. Repo → **Actions** → "Intake Grid Android APK" → **Run workflow** (it can also take the address as an input).
   The workflow file has to be on the repo's default branch for the Run button to appear; it also runs by itself when the file changes.
3. When it finishes (about 10–20 minutes), open the Release page **on your phone**, tap `IntakeGrid.apk`, and install
   (allow "install unknown apps" for your browser when asked). Then enter your API key under More → Settings.

Each build gets a higher build number, so a new APK installs over the old one and keeps your settings.

### Versions and releases

Every APK has two numbers:

- **Version name** (`1.1.0`): what people read. You choose it: change `"version"` in `mobile/app.json` when a release is
  worth a new name (`1.2.0` for new features, `1.1.1` for fixes only). It must be three whole numbers and may stay the
  same across builds, but CI **fails** a build whose version is lower than the newest published one. (After changing it,
  a local `npx expo export` needs `--clear`, or Metro keeps the old value; CI and Render always build fresh.)
- **Build number** (`versionCode`, e.g. 64): chosen by CI, always rising (below). Android compares this one when installing.

Releases from master:

- **`android-v<version>-build<N>`** (e.g. `android-v1.1.0-build64`): a permanent release for every master build, with the
  APK, its `version.json` manifest and a **What's new** list (the merged pull requests' titles and any direct commits since
  the previous build, from `git log --first-parent`). It is created once and never moved or replaced: if it already exists
  (re-running the same workflow run reuses its build number), CI fails and asks for a new run. To go back to an earlier
  build, install that release's APK (Android only accepts it after uninstalling, because its build number is lower).
- **`android-latest`**: a copy of the newest one, replaced by each master build. Its link never changes, which is why it's
  the one to share.

`version.json` (written by `mobile/scripts/android-release.mjs` from `src/features/about/release.ts`) holds the version
name, build number, commit, tag, the exact APK and release links, publish time and the What's new lines.

**Am I up to date?** The server reads `android-latest/version.json` (`GET /api/app/android`, signed in; cached 10 minutes;
the address is `AndroidRelease:ManifestUrl`, github.com only, and links in it must point at this repository's releases).
Settings then says **You're up to date**, **Update to version 1.2.0 (build 70)** with What's new, or **You have a test
build** (a branch build newer than the newest release), and downloads that exact build. On the web it offers the newest
version. If the server can't read the manifest it shows the plain `android-latest` download and claims nothing.

### Which build do I have?

The phone: **More → Settings → About** shows e.g. `Version 1.1.0 (build 64) · 818b134`: the version name, the Android
build number (its `versionCode`) and the first 7 characters of the commit it was built from. **Copy build details** puts
the full commit and CI run on the clipboard for a bug report. The web app shows the version and commit but no build number
(there is no APK behind it); its commit comes from Render's `RENDER_GIT_COMMIT` and reads "commit not recorded" if Render
didn't pass it to the Docker build.

The matching APK: the Release title says `Intake Grid for Android 1.1.0 (build 64)`, and its notes give the full commit and
what changed. Releases from before build 64 say only `(build N)`. `android-latest` holds the newest build from master and
`android-v<version>-build<N>` keeps each one (above). Other branches default to
`android-test-<run ID>-<attempt>` and include the branch name in the release title. Earlier test releases stay
available. When specifying a custom tag, use a new tag each time. Each run also keeps its APK as the
`IntakeGrid-apk` artifact under Actions → the run → Artifacts for the GitHub retention period.

**In the app:** Settings → "Get the Android app" (on Android, the up-to-date check above) opens the newest build's own APK,
or the `android-latest` APK (`mobile/src/features/about/androidApp.ts`) when the server can't say which that is, so invited people can install it themselves after signing in on the web; the
invitation sheet says so. It is the same debug-signed build, so Android asks to allow installs from the browser.

Will it install as an update? Android installs an APK over the app only if its build number is **equal or higher** and it
was signed with the same key; otherwise it refuses ("App not installed"), and the only way round is uninstalling, which
deletes the app's local settings (your diary lives on the server and is not affected). The build number is the workflow's run
number, which keeps rising, plus the repository variable `ANDROID_VERSION_CODE_OFFSET` (normally unset). Before building,
CI compares it with every published release's `build N` and **fails** rather than publish a lower one; that happens if the
workflow file is renamed or the app moves repository (run numbers restart). The failure message says what to set
`ANDROID_VERSION_CODE_OFFSET` to. After building, CI checks that the APK's manifest has package `com.nutriplan.app` and that
build number and version name, and that the app's code contains the commit, before publishing.

A build installed from Android Studio or `npx expo run:android` has build number 1 (from `app.json`) and says its commit
wasn't recorded; install a release APK over it only after uninstalling it if Android refuses.
The APK is signed with the standard Expo template key, which is fine for a personal sideloaded app but not for publishing
to the Play Store. For Play, create your own upload key.

### AI benchmark (Phase 4)

Open **Settings → AI benchmark** in Android build 46 or newer. The first score is from the real C# rules, precomputed at
build preparation. Each group appears once in the first 15 examples. On a signed-in Android phone, tap **Check
Gemini Nano**, download only if offered (use Wi-Fi), then **Run next 5**. AICore decides availability. No
model download or inference happens at startup. This build requires Android 8 (API 26) for ML Kit Prompt 1.0.0.
The comparison works with a Phase 3 server. Web and unsupported phones can still inspect the rules.

Keep the app open. You can pause after an example or resume a batch later. Android may throttle or temporarily
block inference. An interrupted request stops the batch and leaves that example for another attempt. Malformed
responses count as misses. No cloud fallback, diary changes, food matches, recipe generation or nutrition estimates.
Progress is local to this installation and account. **Copy test report** includes synthetic examples and model answers.
Note the phone model and whether it was a first run when comparing reports.

With the Phase 4 API, only an owner can check the server's available models and explicitly confirm
up to five paid parses at a time. The API checks the index and exact text against its embedded cases, limits requests
to 15 per minute, disables model fallback and applies the existing monthly threshold. Charges are reported under
**Benchmark** in AI usage. A failed call can still cost money. The displayed cloud times include the network.

Scores compare the same prefix in message order, using Wednesday 2026-12-09. They cover intent, food names,
item count, amount, unit, brand, cooked state, meal, date and recipe query/count. Equivalent wording may fail
the strict name check. No score measures USDA matching or nutrient accuracy. Review missed examples before
changing routing, especially quantities, raw/cooked state and edits. The cases are templated, not traffic weighted.
After changing cases or rules run `dotnet run scripts/benchmark-rules.cs` from nutriplan/ with .NET 10, commit
the refreshed rules.json, and bump the local storage version in ai-benchmark.tsx when changing the test protocol.
