# Intake Grid — Development Status

Updated after every meaningful increment. The requirements live in `docs/PRODUCT_ROADMAP.md`; this file says where work
stands right now.

## Now

- **Phase 3 (label photos): Complete**, merged to master 2026-12-06 after testing on the owner's phone (builds 30–31).
  Render deploys from master again (it had been left on the Phase 2.6 branch, which is why master stopped deploying after
  2026-11-27; found with the Render API on 2026-12-06).
- **Owner-approved data tasks (2026-12-06):** re-match existing recipes (the owner runs "Update ingredient matches" in the
  app: it previews first); Foundation folate backfill (`backfill-foundation-folate`, to be run by the owner with the
  production `DATABASE_URL`: this environment can't reach the database). `.env.local` removed from the sandbox.
- **Current phase:** Phase 2 — Recipe Editor and Usability: Implemented, **Awaiting Device Verification**.
- **Phase 2.5** (audit and restaurant strategy): Implemented; awaiting owner review of the findings.
- **Owner testing:** the 2026-11-24 Copilot PR round is on master (and the next APK). Phase 2.6 is developed on branch
  `claude/nutrition-meal-planning-app-9e9qj9` so master stays testable.
- **Phase 2.6 (in progress, branch `claude/nutrition-meal-planning-app-9e9qj9`):** matcher fixes, folate import, and
  coverage/confidence/completeness shown separately are done (see roadmap). Pending owner decisions: re-match existing recipes
  and backfill Foundation folate (data changes).
- **Next action (earlier plan):** Phase 2.6, starting with fixes the audit demonstrated (coconut milk variants; recipe matching preferring
  "as purchased" foods over FNDDS cooked dishes; separate coverage, confidence and completeness), each with a regression
  test, and no data migration. Re-matching existing recipes or adding a restaurant provider needs owner approval.
- **Waiting on the owner:** Android checks for Phase 1 (`docs/LOGGING.md` item 5) and Phase 2 (item 6). Phase 2 isn't in an
  APK yet: build 23 predates it, and APKs are rebuilt only on request. Decisions on `stable-recipes-v1` and a Phase 2 tag.
- **Blockers:** none. (Live-site checks: this environment can't reach the Render host, so deploys are verified through
  CI plus the owner.)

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
