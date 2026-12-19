# Intake Grid engineering reference

Paths and commands below are relative to `nutriplan/` unless specified. Consult the relevant section alongside `../CLAUDE.md`. Keep these facts current as the app changes.

## Names, deployment and repo facts

- Product name: **Intake Grid**. Code, folders, namespaces and the DB context keep the original name `NutriPlan`.
- Android package id `com.nutriplan.app` must **never** change: a new id installs as a separate app and existing installs stop updating.
- Render deploys the Docker image from `master` (auto-deploy after CI checks pass, only when the image's inputs change: the service's build filter includes `nutriplan/backend/**`, `nutriplan/mobile/**`, `nutriplan/Dockerfile` and `nutriplan/.dockerignore` and ignores `nutriplan/**/*.md`, so docs, agent rules and scripts don't redeploy; set 2026-12-19 in Render → Settings → Build Filters; the CI deploy-hook job runs only when `RENDER_DEPLOY_HOOK_URL` is set). Check the service's branch with the Render API (`GET /v1/services`) if master stops deploying: it was once left on a feature branch. Production database: Neon Postgres (not reachable from cloud sessions: port 5432 is blocked, so data commands are run by the owner, or from a manual GitHub Actions workflow such as `nutriplan-folate-backfill.yml` using the repository secret `NUTRIPLAN_DATABASE_URL`).
- APKs: workflow "Intake Grid Android APK" (`.github/workflows/nutriplan-android.yml`) on master publishes `IntakeGrid.apk` and `version.json` to a permanent `android-v<version>-build<N>` release and copies them to the moving `android-latest`; by default it publishes to a unique `android-test-<run ID>-<attempt>` test release on other branches. Only master can replace `android-latest`. CI: `.github/workflows/nutriplan-ci.yml`.

## Architecture

- `backend/src/NutriPlan.Domain`: dependency-free entities and pure rules (nutrition, quantities, weekly budgets, planning).
- `backend/src/NutriPlan.Application`: use cases, services, DTOs, provider interfaces.
- `backend/src/NutriPlan.Infrastructure`: EF Core/PostgreSQL, USDA import, external providers, Claude client.
- `backend/src/NutriPlan.Api`: thin minimal API endpoints, validation and composition.
- `backend/tests`: xUnit domain, application and Postgres integration tests.
- Fill the Gaps (`GapRecommender` in Domain, `GapFillService`, `docs/FILL_THE_GAPS.md`): deterministic, real portions only, hard constraints, nothing added when at/over target. Thresholds live in `GapFillPolicy`; don't reintroduce a global optimizer or invented serving sizes (the one approved exception: foods people weigh — meat, fish, poultry, cheese — offered alone may be sized in whole ounces from their per-gram data). Carbs and fat follow the user's `MacroStrategy` (protein first / hit all three / low-carb). "Show different ideas" pages through the same qualifying list by excluding shown idea ids (`SuggestPage`); don't add a second recommender or randomness.
- Logging and editing (`docs/LOGGING.md`): foods are logged/edited in the measures `FoodMeasures` derives (never invented weights or densities); amount edits go through `ItemAmounts`, which scales the entry's own snapshot. The app's `features/quantity` model and `QuantityPicker` are the only amount UI; don't add another. Number-led USDA portions are named by their phrase ("100-calorie package"); Foundation foods with no portions may borrow their NDB-linked SR Legacy portions only through `EquivalentPortions` / `enrich-usda-portions` (with `origin` recorded), never by guessing.
- Recipes (`docs/RECIPES.md`): one model; an ingredient line is a food or another recipe (any depth). Loops are refused
  (`RecipeGraph`), edits are pushed up to every recipe that uses the changed one (`RecipeService.PropagateAsync`), and a
  recipe used elsewhere can't be deleted. Recipe measures (`RecipeMeasures`) are servings, plus weight/volume only from the
  finished weight/volume you entered; don't estimate them from ingredients. Diary/plan snapshots never follow recipe edits.
- Voice (`docs/VOICE.md`): the phone's own recognizer only (no paid audio API). Conversation mode's timing rules live in the pure `mobile/src/features/voice/conversation.ts` state machine (unit-tested): our timer decides when a message is sent, never the recognizer's end of speech.
- `mobile`: Expo SDK 58, React Native/TypeScript, Expo Router, TanStack Query; keep reusable logic outside route components.

Dependencies point inward. Don't put business rules in endpoints or nutrition calculation in UI. Reuse existing patterns rather than creating unnecessary services or frameworks.

## Validation commands

From `nutriplan/backend`:

```bash
dotnet restore
dotnet build -c Release
dotnet test -c Release
# With disposable Postgres available:
# NUTRIPLAN_TEST_DB='Host=localhost;Username=nutriplan;Password=...;Database=postgres' dotnet test -c Release
# For EF changes:
dotnet tool restore
dotnet ef migrations has-pending-model-changes --project src/NutriPlan.Infrastructure --startup-project src/NutriPlan.Api
```

PostgreSQL tests skipped due to an absent `NUTRIPLAN_TEST_DB` are NOT proof those tests passed. `scripts/test-backend.sh` and `scripts/check_gate_results.py` verify actual nonempty TRX results for all four backend projects; only the two opt-in audit benchmarks may be skipped. Use the shared gate on a disposable database, never production. Test migrations against disposable Postgres and document production upgrade/rollback implications.

From `nutriplan/mobile`:

```bash
npm ci
npm run typecheck
npm run lint
npx expo export --platform web
npx expo-doctor
npm run e2e:build && npm run e2e   # browser regression tests (mobile/e2e/README.md); needs Playwright
```

Every bug fix gets a regression test: a unit test for logic (move logic out of screens into pure modules to make that possible),
a browser test in `mobile/e2e` for UI behaviour, and a guard test where only a device can show the failure (see `swipe.test.ts`).

Check current version-specific Expo SDK 58 documentation for native APIs and use `npx expo install` for compatible dependencies. Validate Android permission flows, barcode and voice features, loading/error/empty states, accessibility and smaller devices.

## Food database extensions

Keep the USDA importer and Open Food Facts barcode fallback. The existing `IBarcodeProvider` is barcode-only; introduce a separate provider abstraction for restaurant/branded text search. Normalize external data and source identity at the boundary. Support serving-based restaurant items explicitly where gram weight is unknown rather than fabricating mass. Define caching/licensing constraints per provider. Evaluate search changes using representative ingredient, branded, restaurant, synonym and misspelling queries; track result relevance and latency.

Current providers:
- **USDA FoodData Central Branded** (`IBrandedFoodProvider` → `UsdaBrandedProvider`, key `Usda:ApiKey`, header only): live text search
  (`/api/foods/branded`, re-ranked by `BrandedFoodService.Rank`, cached 30 min in memory with one in-flight call per query) and
  barcode lookup before Open Food Facts. Nothing is stored until a product is opened (`POST /api/foods/branded/{fdcId}`); it is then saved
  once (unique index on branded `source_id`) and refreshed when opened after 90 days unless verified. Public domain (CC0); credit
  "USDA FoodData Central". Limit 1,000 requests/hour per IP; the API rate-limits these routes to 60/min.
- **Open Food Facts**: barcodes only (ODbL: attribution; share-alike for a publicly used adapted database).
- Drinks labelled in ml are stored per 100 ml (`Food.Basis = Volume`): amounts are ml, snapshots record no gram weight, and they are
  excluded from recipe matching and gap suggestions. Labels without calories get calories calculated 4/4/9 from macros, with a note.
- Restaurant items you enter (`Food.Basis = Serving`, `Food.RestaurantItem`) are per item as the restaurant publishes them: stored
  per 100 servings, counted in their own serving name, never given a weight; source "restaurant[:site]" in `SourceId`. Use
  `Food.HasMass` (not `!IsVolume`) wherever grams are required (recipe ingredients, gap fill, portion enrichment).
- USDA's own restaurant foods (`UsdaRestaurantFoods`, R2): SR Legacy chain items (a fixed list of the 20 chains USDA names) are
  labelled "USDA chain item · 2018 or earlier" with the chain's name; generic restaurant/fast-food foods "USDA estimate". DTO fields
  `UsdaRestaurant` ("chain"/"estimate") and `Chain`. Chain spellings USDA can't match by substring are rewritten in
  `AsUsdaSpells` ("chick fil a" → "chick-fil-a"). Labels only: never change their values.

## Known gaps against these rules (keep this list current)

- Pull requests from the Copilot agent don't get CI until someone approves their workflow runs (GitHub shows `action_required`); check that CI actually ran before merging them, or run the suite locally.
- The APK workflow doesn't wait for CI and signs with the Expo template debug key. Moving to a protected key forces a one-time reinstall. Each master build is kept as `android-v<version>-build<N>` (created once, never moved) and copied to the moving `android-latest`; the version name is `app.json` "version" (bumped by a person, never lowered), the build number (versionCode = run number + `ANDROID_VERSION_CODE_OFFSET`) is checked against published releases before building, and the APK's package, version, versionCode and embedded commit are checked after. Settings checks for updates through `GET /api/app/android` (`docs/DEPLOY.md`, "Versions and releases" and "Which build do I have?").
- Daily nutrient totals still add known values only; entries missing a nutrient are counted per nutrient (`missingFrom`) and the app marks those totals as minimums (≥). The weekly heatmap now flags this per cell and per row (`missingFrom`, `incompleteDays`), and its averages cover finished days only.
- Restaurants: no restaurant data provider. You enter restaurant items yourself from the restaurant's own page (Phase 3.5 R1: per item, `NutrientBasis.Serving`, never weighed, not usable in recipes or gap fill). USDA's own restaurant foods are labelled (R2) but are per 100 g from 2018 or earlier, and only 20 chains are covered (no Five Guys, Chipotle, Starbucks…).
- Branded search: Ask doesn't search USDA Branded (only saved foods); USDA's own search order is weak, so
  some brand queries (e.g. "Fairlife protein shake" → fairlife's shakes are listed under "Core Power") need the exact USDA brand name.
- Ask quantity/state limits: a unitless amount of a food whose only USDA portion is a size ("a coffee" → "1 medium", 480 g) is
  labelled Given; "Understood by" in Ask and `/api/status` show whether Claude or the built-in rules handled a request.
  `IdempotencyStore` is in-memory (single instance, keys per user); the unique index on `diary_entries.plan_entry_id` is the durable guard.
- Open Food Facts (ODbL): scanned products are saved in the foods table and no attribution or licence notice is shown in the app; fine for a personal app, to be resolved before opening up (`docs/COMMERCIALIZATION.md`).
- Sign-in: Android Google sign-in needs the APK signing key's SHA-1 registered in Firebase (currently the template debug key).
- USDA measures: 66 Foundation foods linked to SR Legacy are left without household measures because equivalence can't be shown by name (e.g. "Cabbage, green, raw" vs "Cabbage, raw"). The 49 that qualify were enriched in production on 2026-11-22 (`enrich-usda-portions`, run by the owner after a dry run; two odd USDA portions came along unchanged: ground turkey "serving (cooked from 4 oz)" and plain whole-milk yogurt "container (4 oz)").
- Swipe-to-delete (swipe reveals Delete, tap deletes, with Undo) uses React Native's PanResponder/Pressable because taps inside the gesture-handler swipe component never arrived on one Android phone; confirmed on the owner's Android phone (tap opens the editor; swipe reveals Delete); a desktop mouse drag doesn't open it; Delete is also in the editor. Native camera focus/zoom behaviour varies by phone (`docs/LOGGING.md` lists the checks). The web scanner (1080p request, continuous focus where supported, `features/scan/ScanCamera.web.tsx`) is confirmed sharp in Chrome on the owner's Pixel; other phones/browsers are unverified.

