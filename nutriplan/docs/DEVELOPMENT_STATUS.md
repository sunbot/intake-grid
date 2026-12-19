# Intake Grid — Development Status

Updated after every meaningful increment. The requirements live in `docs/PRODUCT_ROADMAP.md`; this file says where work
stands right now.

## Agent handoff (2026-12-14)

Two agents work here (Claude Code and Codex) plus the owner. Rules: root `AGENTS.md`. Shared check: `bash nutriplan/scripts/gate.sh`.
Historical baseline on master `77f86f4` + the 2026-12-14 workflow change (gate output at that time): backend Domain 299, Application 450, Infrastructure 71 (+2 skipped),
API 25, all with PostgreSQL; app unit 242; browser 77; typecheck and lint clean. CI on master green; `android-latest` is build 48 (`77f86f4`).

**In flight** (advisory; check current GitHub open PRs and branch heads first):

| Agent | Branch | Areas / files | Since |
|---|---|---|---|

**Code reviews** — [Browse review notes](reviews/). For cross-agent follow-up, use one Markdown file per review named `reviews/<PR>-<topic>.md`. Link the reviewed commit, reproduction steps, checks and eventual fix PR. Keep inline discussion on the original PR.

- [#121 Ask history](reviews/121-ask-history.md) — voice cancellation, reset and unsent text recovery. All four findings and the #123 follow-ups resolved (see the note).

**Independent review of Codex's merged work** (2026-12-14, Claude; code read, suites run, nothing deployed or device-tested):
- Sound: AI metering (`AiMeter`, table `ai_usage`: month/feature/model totals only, no account ids, prompts or results; additive migration
  with a Down), owner-only usage and benchmark endpoints, the benchmark can only send its 150 curated messages and needs a paid-model
  confirmation, Quick Log's raw SQL is owner-scoped and re-checked by a join, the Today preview cache is encrypted and cleared on
  sign-out, account switch, server change and access loss, request-timing logs use route templates (an improvement on the first
  version, which logged raw paths that can contain ids and barcodes).
- **Not what "stop relying on Opus" might suggest:** the default models are still `claude-opus-5-5` for interpretation and recipes
  (`ClaudeOptions`); Codex's note says "existing models unchanged". What exists is measurement and guard rails, plus fewer calls (two
  recipe ideas by default and only on request, saved recipes first, no second call for the button). The Gemini Nano on-device model
  is a benchmark screen only; Ask still uses Claude or the built-in rules. Rules matched 113 of 150 synthetic messages.
  Owner decision needed: which model Ask should use (Haiku is about 40x cheaper per the code's own comment, accuracy unmeasured) and a monthly cap.
- The monthly cap is off unless `Claude__MonthlyLimitUsd` is set (when set, an unknown model counts as paused). Since 2026-12-18
  spend is also stored per person per day (`ai_usage_daily`, 90 days, user ids but no prompts) with a $0.50 daily allowance per
  person (`Claude__DailyUserLimitUsd`); past it Ask uses the rules. Per-minute limits stay in memory (1,000-character messages,
  20 Ask messages a minute, new ideas 5 a minute; `AiQuota`). Check Render's environment for `Claude__InterpreterModel` and `Claude__MonthlyLimitUsd`.
- The price table in `AiMeter.Estimate` (rates per million tokens, output priced at 5x input for every model) is hard-coded and was not
  checked against Anthropic's price list; treat dollar figures as estimates until it is.
- `NutriPlan.Api.csproj` pins the .NET runtime floor to 10.0.16 (CVE fix). That is deliberate and CI/Render pass, but a machine with an
  older runtime cannot build the API without `-p:RuntimeFrameworkVersion=<installed>` (the gate script takes `GATE_DOTNET_ARGS`).
- Process: these changes went to master without pull requests, including the AI-cost, migration, auth-dependency and workflow
  changes that `AGENTS.md` now routes through the other agent's review. Test APKs 43, 44 and 46 were published from `codex/*` branches.
  The Today preview uses SecureStore on Android only; its size limits have not been checked for iOS.

**Merge policy:** root `AGENTS.md` is the single source of truth; all changes use PRs and owner-authorized merges, including agent/docs changes. PR #104 proposed this policy; reconcile/close it after the replacement PR is accepted. Branch protection/rulesets are an owner-controlled GitHub setting and remain to be enabled. **Other open owner decisions:** default Ask model and monthly AI cap. PR #105 remains separate; do not treat its model changes as merged.

**Owner items outstanding:** create the `stable-phase3` tag at `429462b` (GitHub Releases → new tag); add the repository secret
`NUTRIPLAN_DATABASE_URL` so the folate backfill can run; note the Render and Neon regions; phone checks on build 48 (Phase 4, nutrition
sheet, search layout, Fill the Gaps macro setting, Ask change/remove/no-match, planning your recipe by asking, recipes at one serving,
the connecting banner, restaurant items R1/R2, Today's instant preview, the AI benchmark and Gemini Nano on a supported phone);
Google Play developer account, upload key and first manual upload to Internal testing (then Apple developer for TestFlight).

## Now

- **Phase 4 (Fill the Gaps improvements): Complete** on master 2026-12-07: calories and macros left stay in view while
  browsing; unknowns read "Can't tell yet" apart from real shortfalls. **Awaiting the owner's Android check** (not in an APK
  yet; APKs are rebuilt only on request). Latest APK: 2026-12-06 21:49 UTC (nutrition snapshot rounding and highlights).
- **Phase 3 (label photos): Complete**, merged 2026-12-06. Render deploys from master.
- **Owner-approved data tasks (2026-12-06):** "Update ingredient matches" run by the owner (2026-12-07). Foundation folate
  backfill: workflow "NutriPlan folate backfill" is ready; waiting for the repository secret `NUTRIPLAN_DATABASE_URL`, then
  a dry run, then apply.
- **Waiting on the owner:** the `stable-phase3` tag at `429462b` (confirmed by the owner; tag pushes from cloud sessions are
  cut off, so the owner creates it); the folate secret; the Phase 4 Android check;
  speed on free hosting (`docs/DEPLOY.md`, "Speed on free hosting"): note which regions Render and Neon are in (Render →
  service → Settings; Neon → project → Settings), check any existing external monitor's history, then after a few days of testers send me a
  few `API request` and `Ready … s after the process started` lines from Render's logs so we measure instead of guess.
- **Current:** Phase 5 (Ask assistant), in progress on master while the owner checks Phase 4 (APK built 2026-12-07). Done:
  logging your own recipes by asking; changing and removing logged foods by asking (preview, tap to confirm, Undo); planning
  your own recipes by asking. Next: better date and meal references ("last Tuesday", "tomorrow's breakfast"), then mixed actions
  in one request.
- **Blockers:** none.

## Phase log

| Phase | Status | Commits | Tests at last increment |
|---|---|---|---|
| 1 Unified Recipe System | Awaiting Device Verification | `17c48c7`, `765105e`, `0a2bae0`, `c6ba8c0` | backend 288 app · 203 domain · 62 infra · 12 API (Postgres); app unit 151; browser 26; typecheck, lint, web export ✓; CI ✓ |
| 2.5 Food Data Quality Audit and Restaurant Strategy | Implemented (awaiting review) | (this push) | audit SQL and benchmark run on a local USDA copy; backend suites unchanged |
| 2 Recipe Editor and Usability | Awaiting Device Verification | `ed5dd9a`, `ddff772`, `94cf56b`, review fixes | backend 313 app · 203 domain · 62 infra · 12 API (Postgres); app unit 153; browser 32; typecheck, lint ✓ |

## Builds

| What | Commit | Result |
|---|---|---|
| APK build 23 (`android-latest`) | `c6ba8c0` | ✓ published 2026-11-23 03:02 UTC (APKs are rebuilt only on request) |
| APK build 25 (`android-latest`) | `287da02` | ✓ published 2026-11-23 (bulk move with review fixes) |
| APK build 26 (`android-latest`) | master after the 2026-11-24 PR round | requested by the owner; see the increment log |
| APK builds 30–31 (`android-phase3`) | `1d6f022`, `6029f77` | ✓ test builds for label photos, tested on the owner's phone |
| APK build 32 (`android-latest`) | `429462b` | ✓ published 2026-12-06 18:09 UTC: Phase 3 + Fill the Gaps fixes; known-good. Tag `stable-phase3` approved: to be created by the owner (this session can't push tags) |

## Copilot PRs (checked at the end of Phases 2 and 2.5)

- #65 clear a meal: merged (`176768a`); Android checklist item 7.
- #67 grocery remove/restore: merged (`eeb4c25`) plus tests (`102cc98`). Production gets a new table via an additive migration on deploy.
- #66 bulk-move diary entries: merged at the owner's request once Copilot finished (`bff4a51`): conflicts with #65 resolved, Clear hidden while selecting, a fragile test fixed. Android checklist item 8.
- 2026-11-24 round: #83 (`a5b96f7`), #78 (`ed2872a`), #79 (`d088221`), #80 (`99fe930`), #76 (`e029004`) merged with follow-up
  fixes/tests; #82 rebuilt on master (`0b7a5be`, new `POST /api/diary/delete`) and closed. Details in the roadmap table.

## Blockers / safety notes

- `nutriplan/.env.local` in the dev container holds the production `DATABASE_URL`, which the app prefers over local
  settings. Local CLI runs must set `DATABASE_URL` and `DATABASE_URL_UNPOOLED` explicitly. Owner: consider removing it.
- Production can't be audited from here (no network access; correctly). Run `scripts/audit/food_data_audit.sql` read-only.

## Increment log

- 2026-12-19 — **Ask corrections** (PR #126): food names of several words ("change the chicken thighs to 4 oz"); a food named after the amount, with or without "of" ("make that 3 oz chicken thighs"), is the target rather than the food added last; a name that fits several rows, or two different foods named for one amount, asks which and changes nothing (`findTarget`); shorter blocked labels ("Set amount"); the card moves under a new reply without remounting, and the list follows with one animated scroll (web: scroll anchoring off, which had snapped the list to the top). Regression tests in `followUp.test.ts` and `e2e/ask-corrections.e2e.mjs`. Phone check outstanding: scroll smoothness on Android.

- 2026-12-19 — Engineering workflow refinement (PR #127; owner adjustment: an agent may merge its own PR when the owner tells it to; the gate's migrations check is left to CI when a runtime override is in use): align PR rules, consolidate Hearth guidance, record existing design decisions, add on-demand skills, and make required gate checks fail closed. No app feature, release, deployment or production data change.

- 2026-12-18 — **Ask refinement** (branch `claude/ask-refinement`, from the owner's revised mockup): one evolving meal
  card that spoken/typed corrections change on the phone ("make that one ounce", "remove the apple", "for lunch", "make that
  yesterday"; `followUp.ts`, `sayAmount`); "Today · Snacks ▾" opens a Meal and day sheet; large draft total marked not
  logged, "+ Add food" / "Log N foods"; short replies with the running total; "Fish (unspecified)"; voice bar with a
  one-tap Pause and a Voice sheet (mic status, Meal and day, End voice conversation); the microphone never turns back on by
  itself when you return to Ask (reverts build 60's auto-resume); one "Nutrition from USDA ⓘ" footer naming only real
  sources; "Your recipes" list and an "AI recipe idea · not saved" card; recipe search reply "No exact matches…".
- 2026-12-18 — **Ask redesign** (branch `claude/ask-redesign`, from the owner-approved mockup): slim voice bar (⋯ menu for
  Pause/Resume, End conversation, pause length; the status icon resumes), listening again when you come back to Ask,
  follow-ups adding foods to the open review card ("Just added"), a one-line meal picker, one "understood by" line per card,
  and "Fish, NFS" displayed as "Fish" (not "NFS"). Unit and browser tests for each.
- 2026-12-18 — **Ask matching fixes** (branch `claude/ask-matching-fixes`, from the owner's Ask screenshots). A bare
  "fish"/"beef"/"chicken" now means the food itself, not a dish or a meat-free stand-in (`FoodRanker`); filet mignon is matched as
  beef tenderloin (Ask and recipe lines); "2 steaks (about 8 oz each)" is 16 oz, not 8 (`QuantityTextParser`); a recipe search with
  no full match falls back to recipe names and tags only, never ingredient lines ("rice" in "1 tsp rice vinegar"), and says so;
  the recipe idea card's buttons wrap instead of running off the card. Regression tests for each; LOGGING.md has the before/after.
- 2026-12-18 — PRs #112 (a cooked word no longer turns a dish into another food), #113 (clearer invitation list) and #114
  (People & access page in Settings; no owner can be switched off) merged to master; APK build 58 from b82c01b.

- PR #110 review fixes — Pin invitation redemption to the confirmed UID, remove stale sharing controls
  and handle invitation fragments before routing even when signed in. Browser tests restore a simulated
  Firebase session across a full reload with the sign-in gate enabled.

- 2026-12-17 — Single-use invitation links in Settings → People, verified Google redemption and optional
  account deadlines implemented on `feature/invite-only-registration`. See AUTH.md for rollout and rollback.
  Owner phone check pending for Android share/copy, browser sign-in, pasted link and expired access.

- 2026-12-18 — **Ask date/meal references and voice conversation mode merged to master** at the owner's request.
  PR #109 (day words worked out by rules, also replacing Claude's date; past-day logs name the day) merged without Codex's
  review (requested, not yet posted). Voice conversation mode (`docs/VOICE.md`: continuous on-device listening, our own pause
  timer, one message at a time, microphone off in the background or away from Ask) plus tap-to-talk fixes. Gate on the merged
  result: all suites passed with PostgreSQL. Test APKs 53 (dates) and 54 (voice) built. Found on the owner's Android phone: every APK so far stripped the microphone
  permission (expo-image-picker's `microphonePermission: false` blocks `RECORD_AUDIO` for all libraries), so voice never worked
  in the APK; fixed with a guard test. Android's speech service refusing on-device recognition is no longer reported as "Microphone
  is off" (falls back to the platform recognizer). Needs a new APK to verify on the phone.
- 2026-12-16 — **Plant variety & omega-3 (draft-2) merged to master** at the owner's request: PR #107 plus its code-review fixes, PR #108
  (13 findings from the first review, then Codex's review: 1 blocker, 6 should-fix, 5 nits, all addressed). The endpoint requires
  `schema=2` (older builds get 426 "Update Intake Grid"). Gate on the merged result: all suites passed with PostgreSQL. Expert nutrition
  review tabled by the owner; Codex had not re-reviewed the last fixes when the owner asked to merge. Not device verified.
- 2026-12-14 — Added root `AGENTS.md` (rules for Claude Code, Codex and Copilot), the shared gate `nutriplan/scripts/gate.sh`, and the agent handoff section above with an independent review of Codex's merged AI-usage, Today-performance and benchmark work.
- 2026-12-13 — Set a 10.0.16 minimum for Microsoft.Bcl.Cryptography and the shared .NET runtime in the API to resolve CVE-2026-128145
  from the JWT authentication dependency chain. Verify with `dotnet package list --vulnerable --include-transitive`.

- 2026-12-13 — Phase 4 AI benchmark (Android build 46 onward). Rules match 113 of 150 synthetic messages on all scored fields.
  Gemini Nano and optional paid comparisons await device checks. See DEPLOY.md.

- 2026-12-13 — AI costs merged in c2ca03e. Owner-only monthly usage by feature and model, optional server spending
  threshold, two ideas by default, and saved matches first with explicit generation. Existing models unchanged.

- 2026-12-13 — Today performance merged in 9736e08. The day API optionally includes summary targets and
  remaining plans. Quick Log ranks in PostgreSQL before reading snapshots. Added an encrypted, read-only Android
  summary after access validation and timings in Settings → About. See DEPLOY.md for compatibility and device checks.

- 2026-12-13 — Startup reliability, merged in c6f4ceb: GET retries now share one 90-second deadline. Provider failures return
  immediately, stale reads cancel during backoff, and timing logs use route templates. See DEPLOY.md for the phone test.

- 2026-12-13 — Speed on free hosting: reads that fail because the server is asleep (502/503/504; no connection fails at once) now wait and retry for about 90 s with a "Waking the server up…" banner after 5 s (never for saves; offline fails at once); your own foods are searched after a 250 ms pause instead of per keystroke, stale searches are cancelled, results stay on screen while the next ones load, and repeat searches are remembered 5 min; responses are gzip/brotli compressed; the API logs boot time and any request over 1 s. Not measured on production (unreachable from here). Bigger ideas, not started: keep the last-seen data on the phone so the app opens instantly and reads work offline; queue logging while offline with recent foods cached. Unit tests 229, browser tests +2, API test for compression.
- 2026-12-10 — Phase 5: Ask plans your own recipes. "Plan 2 servings of turkey chili for Friday dinner" now shows the recipe in the review card with its servings (editable), and `POST /api/plan/foods` accepts `recipes` next to `items`, saved together or not at all (shared `DiaryService.BuildFoodsAndRecipesAsync`), idempotent, never counted as eaten. A recipe already in the review isn't listed again as a card; a partly-named recipe ("plan chili") still gets the card with a Plan button. Application tests 448, browser test added.
- 2026-12-09 — Fill the Gaps: a saved recipe is now suggested as ½ or 1 serving, never 2 (`GapFillPolicy.MaxRecipeServings`, owner decision). Fill the gaps a step at a time; once it's added the gaps are recalculated. Foods are unchanged (a food may still be 1½ or 2 portions, or a weighed amount). Domain tests 249; full gate to run before push.
- 2026-12-07 — Ask, unmatched food: "log some donuts" found nothing (USDA says "doughnut") yet the model's sentence claimed a donut was logged and the button read "Log 1 selected". Fixed: spelling variants before search, model sentences claiming/promising an action are dropped, plain "couldn't find it, nothing logged" message, row says "No food found. Tap to search.", button says "Choose a food to log".
- 2026-11-23 — Roadmap reconciled: phase statuses, Phases 2.5 and 2.6 added, this file created (`0dce1a2`).
- 2026-11-23 — Phase 2 API: add/remove/scale (`ed5dd9a`). Note: this push ran while local Postgres was down (DB tests failed
  to connect); re-run with Postgres up: all passed. Pushes now require every suite to pass.
- 2026-11-23 — Phase 2 app: add from search, amounts in real measures, remove, scale (`ddff772`); review flow and logging in
  recipe measures (`94cf56b`).
- 2026-11-23 — Phase 2 independent review: 10 findings fixed with regression tests (two mutation-checked).
- 2026-11-23 — Phase 2.5: read-only audit SQL, matching benchmark, local USDA copy measured; FOOD_DATA_QUALITY_AUDIT.md and
  RESTAURANT_NUTRITION_STRATEGY.md written. Curry reproduced (388 kcal versus 364 reported); coconut milk and sweet potato
  mismatches found.
- 2026-11-23 — End-of-phase Copilot review: #65 and #67 merged after local backend (Postgres), unit and browser runs; #66 left open (WIP).
- 2026-11-23 — Copilot #66 merged into master (`bff4a51`) after resolving conflicts with #65; all suites pass (backend with Postgres, unit, browser 38).
- 2026-11-23 — UX review of #66 on master (`de30230`): no-op default destination fixed, Undo added, action bar pinned, stale selections dropped; unit 157, browser 39.
- 2026-11-23 — Owner feedback: no "Select entries" button; press and hold a food starts selecting (ticked), back gesture ends it, TalkBack "Select to move"; web now publishes checked state. Unit 157, browser 40.
- 2026-11-24 — Copilot round: #83, #78, #79, #80, #76 merged (fixes: aria-checked, #52 test, log-vs-plan loading text, preview input
  validation); #82's features rebuilt on master's selection (meal "…" menu, Delete selected via atomic `POST /api/diary/delete`) and the PR
  closed. Backend 211 domain · 338 app · 63 infra · 14 API (Postgres); app unit 170; browser 46; typecheck, lint ✓.
- 2026-11-24 — Phase 2.6 on its branch: recipe matching as bought, coconut milk variants, canned context, no package for a size
  word (`78147da`); Foundation folate as DFE (`17ac02b`); coverage/confidence/completeness and match source on recipes
  (`6a1b46d`). Backend 212 domain · 354 app · 64 infra · 14 API (Postgres); app unit 174; browser 47; benchmark re-run.
- 2026-11-24 — PRs #88, #89 and #90 merged with fixes; issues done and closed:
  - #84 (`78cd508`): search match reasons, focus outline.
  - #85 (`35c9b70`): meal select-all, one-row bar, move to another day.
  - #86: leftovers UI removed.
  - #87 (`6d3ddd5`): protein pacing.
  - #69: done earlier.
  - Also on master: re-match all recipes (`2f32c1b`, owner-approved).
  - Tests: backend 217 domain · 360 app · 64 infra · 15 API (Postgres); app unit 180; browser 53.
- 2026-12-06 — Phase 3a–3c on the branch: label text reader with checks, review screen, photo → on-device text (ML Kit /
  Tesseract.js); branch APKs publish to android-phase3 (`1d6f022`).
- 2026-12-06 — Phase 3d: label foods record "photo" or "text" provenance (source id, no migration), shown on the food page.
- 2026-12-06 — Phase 3e (owner's photo tests on build 30): text levelled by its own angle before rows are rebuilt (sideways
  and tilted photos); bare "Serving size" takes a bracketed amount from the neighbouring line; mL-only labels save by volume.
- 2026-12-06 — Fill the Gaps (owner report): main dishes aren't snacks (`GapRoles.IsMainDish`), staples always in the pool and
  a page isn't all saved recipes outside "Saved recipes", plain recipe portion text, no caution for a few kcal over (`b60c920`).
- 2026-12-06 — `backfill-foundation-folate` command (`245b337`). Phase 3 merged to master; Render switched back to master.
- 2026-12-06 — Nutrition snapshot (a logged item's "View nutrition"): amounts rounded for reading (whole from 10, one decimal
  from 1, at most two below 1, "<0.01" for traces); the owner's focus nutrients listed first under "Your focus" (star, share
  of the daily goal); a limit the item alone uses ≥ 25% of is flagged (warning triangle, share of the daily limit). Colour is
  never the only signal. Needs a new APK to see on Android.
- 2026-12-06 — `NutriPlan folate backfill` workflow (manual only; dry run unless "apply" is ticked) so the approved folate
  backfill can run against production from GitHub Actions; needs the repository secret `NUTRIPLAN_DATABASE_URL`.
- 2026-12-07 — Phase 4: Fill the Gaps keeps calories and macros left in view (compact bar pinned under the header once the
  summary card scrolls away; `showTargetsBar`, unit + browser tests).
- 2026-12-07 — Phase 4: Fill the Gaps names goals it can't judge ("Can't tell yet: fiber and folate … may already be met")
  apart from real shortfalls ("Short on protein"), instead of only in the collapsed data notice.
- 2026-12-07 — Phase 4 complete on master (`99128ea`, `938bf90`); no open Copilot PRs to review (open PRs are Dependabot and
  the owner's own). Stopped for the owner's Android check.
- 2026-12-07 — Phase 5 started: Ask logs your own recipes ("my turkey chili and toast"): whole-name match (part of a name
  only after "my"), servings only from a serving count, foods and recipes saved in one request; another member's recipe is
  refused (API test).
- 2026-12-07 — Fill the Gaps (owner report): with no room for a meal, a lean protein food alone is suggested ("Protein",
  real portions, e.g. ½ can tuna); foods in a grouped idea can be unticked so only the rest is planned or logged.
- 2026-12-07 — Phase 5: change or remove a logged food by asking ("change my lunch rice to 1 cup", "remove the cookie from
  yesterday"). Your own entries on that day/meal are found and shown before → after; nothing changes until you tap, and both
  have Undo. Claude and the built-in rules both understand it. Tests: rules, matching, preview-saves-nothing, member
  isolation (Postgres), app helpers, two browser tests.
- 2026-12-07 — Fill the Gaps, carbs and fat (owner design): a per-user setting on Targets (Protein first, default; Hit all
  three; Low-carb, carbs as a limit). Additive migration `MacroStrategy` (new `targets.macro_strategy` column, default
  ProteinFirst; rollback drops the column). Meat, fish, poultry and cheese offered alone can be sized by weight (1-6 oz);
  the summary says when the macros left need more calories than are left.
- 2026-12-07 — Owner reports: (1) the nutrition view on a logged food opened short the first time (the sheet locked the height
  it had while "Loading nutrients…" showed); it now re-measures when the nutrient list arrives, with a regression test that
  fails without the fix. (2) Search: foods and USDA first; your recipes in one compact "Your recipes · N match" row below,
  opening on tap or by themselves when nothing else matches.
- 2026-12-07 — Added `docs/COMMERCIALIZATION.md`: what must be settled before opening the app up or charging (Open Food Facts
  ODbL share-alike/attribution, Claude cost per user, privacy and account deletion, signing key and store steps, market
  notes, open owner decisions). Linked from `CLAUDE.md`. Not cleared to launch.
