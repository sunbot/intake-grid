# Phase 2 — Intake Grid migration plan (`sunbot/sandbox` → `sunbot/intake-grid`)

**Status (2026-12-09):** D1, D2 and D4 approved, and the repo stays public (D3). Step 1 is recorded. PR #98 is closed. The housekeeping commit
is prepared. **The tag, branch deletions, rename and master update are waiting for you**: this session's GitHub access refuses
those writes (see the [progress log](#progress-log)).

## Recommendation: rename the repository, then remove the unrelated folders

Rename `sunbot/sandbox` to `sunbot/intake-grid`. Then move or delete the two unrelated folders in one ordinary commit.
**Don't** extract `nutriplan/` into a fresh repository.

### Why renaming is safer

| Concern | Rename | Extract into a new repo (filter-repo) |
|---|---|---|
| Git history, SHAs referenced in docs | Kept unchanged | Rewritten. Every SHA in docs and roadmap goes stale |
| 20 issues, 78 PRs, reviews, comments | Kept | **PRs and reviews can't be moved.** Issues need one-by-one transfer |
| Releases `android-latest` / `android-phase3` and their download links | Kept. Old URLs redirect | Must be recreated. Old links break |
| **Android `versionCode`** (the workflow sets it to `GITHUB_RUN_NUMBER`, currently 36+) | Continues upward | **Restarts at 1, so Android refuses to update the installed app.** Blocked until #91 is done |
| Actions secrets and variables (prod DB URL, Firebase config, …) | Kept | Must be re-entered by hand |
| Render service (`sandbox-pxdy.onrender.com`, auto-deploy after checks pass) | Same service, verify link (below) | Re-link the service to a new repo |
| Copilot, Dependabot, Claude GitHub App install | Kept | Must be set up again |
| Old clone URLs and links | GitHub redirects them | Break |
| Leftover unrelated history (2019 calculator, 2026 toy) | Stays in old history (harmless) | Gone |

The only advantage of extraction is a clean history, and that doesn't justify losing PR history, the APK upgrade path,
and the release links.

### What doesn't change (by design)
- Android package and iOS bundle id `com.nutriplan.app`, Expo slug and scheme `nutriplan`, and .NET namespaces `NutriPlan.*`.
- The Render service, its URL `https://sandbox-pxdy.onrender.com`, and its env vars. The URL is compiled into installed APKs and listed as a
  Firebase authorized domain, so **don't create a new Render service**.
- Neon project, database, schema, and the 7 EF migrations. The Neon project has no link to GitHub.
- Firebase project and auth settings, and the Google OAuth client.
- Folder layout. `nutriplan/` stays where it is for now (see *Deferred* below).

## Pre-migration assessment (answers to your checklist)

1. **Unrelated code:** yes. `calculator-flexbox/` (2019) and `creature-garden/` (2026-10, PR #32) live in this repo. So did
   branch `claude/app-generation-capabilities-vk0n1a`, a creature-garden follow-up.
2. **Intake Grid files:** everything under `nutriplan/`, all 3 workflows in `.github/workflows/`, and the root `CLAUDE.md`.
   The workflows are path-filtered to `nutriplan/**`.
3. **Branches, issues, PRs:** see [audit §2](01-audit.md#issues-prs-branches-v). Active items to carry forward are
   #91 (issue) and #92 (draft PR). Both are kept automatically by a rename.
4. **Things that depend on the repo name or URL:**
   - Render service `repo` = `https://github.com/sunbot/sandbox` (V). Render's GitHub app normally follows renames (A), but this is **verified in step 6**.
   - Docs: `nutriplan/CLAUDE.md`, `docs/DEPLOY.md`, `INTAKE_GRID_STATUS_REPORT.md`, and the root `CLAUDE.md`.
   - Release download links bookmarked on your phones (they redirect).
   - Local clones on the Windows laptop and the Mac mini (`git remote set-url`).
   - Claude Code cloud environments and sessions that list `sunbot/sandbox`. Update the repo in environment settings.
   - Nothing in app code, the Dockerfile, or the workflows hard-codes the repo name (V, grep).
5. **History:** a rename preserves all of it.
6. **Deployment and external services:** Render (Docker, `rootDir nutriplan/`), Neon, Firebase Auth, Anthropic API, USDA FDC,
   Open Food Facts, and GitHub Releases for APKs. Only Render is tied to the repo.
7. **Credentials in history:** pattern scan of all refs is clean (placeholders only). A dedicated scanner still needs to run
   (step 1) because the repo is public.
8. **#55 / #58:** both closed and both handled by merged PR #61. Nothing to carry forward ([details](01-audit.md#issues-prs-branches-v)).

<a id="baseline"></a>
## Baseline before migration (this session, commit `680228b` = live on Render)

| Check | Result |
|---|---|
| Backend build (.NET 10.0.115, Release) | pass |
| Backend tests with disposable Postgres 16 | 764 pass, 0 fail, 2 opt-in skipped |
| EF pending model changes | none |
| Mobile `npm ci`, typecheck, lint | pass |
| Mobile unit tests | 202/202 pass |
| e2e, web export, APK | not run here. Compare against CI after migration |

## Plan

Each step names who does it. "Agent" means this or a later Claude Code session, and only once you approve.

### Step 0 — Decisions you make first
- **D1.** Approve the rename to `sunbot/intake-grid`.
- **D2.** Where do `calculator-flexbox/` and `creature-garden/` go?
  (a) a new private repo `sunbot/playground` with their history (filter-repo), (b) just delete them (they remain in
  intake-grid's history and the safety tag), or (c) something else. *Recommended: (b) for the calculator and (a) for creature-garden
  only if you still want it.*
- **D3.** Visibility: keep `intake-grid` **public** for now (free Actions minutes, free secret scanning), or make it private.
  Private Actions minutes are capped at 2,000/month on the free plan, and the CI plus APK builds use a meaningful share of that.
  See [costs](06-costs.md).
- **D4.** Never create a new repo named `sandbox` afterwards. That would break GitHub's redirects for old links and the APK URLs.
  If you want a scratch repo, use another name.

### Step 1 — Safety net (agent, about 10 min)
1. Create an annotated tag `pre-migration-2026-12` at master `680228b` and push it.
2. Record the current state in this doc: Render service JSON (no secrets), live deploy SHA, the latest APK release asset and its
   SHA-256, and the last APK workflow run number.
3. Owner: run `gitleaks git --log-opts=--all` locally (Mac mini/laptop) and turn on secret scanning + push protection.
4. Owner (optional, good habit): `pg_dump` Neon to the Mac mini. The migration doesn't touch the DB.

### Step 2 — Tidy before the rename (agent, with D2)
- Close #98 (empty) with a note. Delete its branch `ccr-214e9842-dcr7ts`.
- Delete the 17 fully merged branches and the superseded `copilot/stabilize-measurement-selector` (#55) and
  `copilot/ux-enhancement-clear-action-overflow-menu` (#82). Record each SHA in this doc first so any branch can be restored.
- Keep `fix/recipe-yield-portions` (#92) and `master`.

### Step 3 — Rename (owner, in GitHub Settings, or agent via API on approval)
`Settings → General → Repository name → intake-grid`. It takes seconds and can be undone the same way.

### Step 4 — Verify integrations right after the rename (agent, read-only)
- `GET /v1/services` on Render: does `repo` show `sunbot/intake-grid` or still resolve? If it shows an error or a stale link,
  update the repo on the **same** service (Render dashboard → Settings → Repository) without creating a new service.
- `gh api repos/sunbot/sandbox` should redirect to `intake-grid`. The old release URL should still download.

### Step 5 — Housekeeping commit on `master` (agent)
- Remove `calculator-flexbox/` and `creature-garden/` (per D2). Dependabot closes #93, #96, and #97 by itself.
- Replace the root `README.md` with a real one, and point the root `CLAUDE.md` and `AGENTS.md` at the shared instructions (Phase 3).
- Update `sunbot/sandbox` → `sunbot/intake-grid` in `nutriplan/CLAUDE.md`, `docs/DEPLOY.md`, and `INTAKE_GRID_STATUS_REPORT.md`.
  Fix `DEPLOY.md`'s stale `main` and feature-branch wording at the same time.
- Run backend tests (with Postgres), mobile typecheck, lint, and unit tests before pushing, per the repo's own rule.

### Step 6 — End-to-end validation (agent + owner)
| Check | How | Who |
|---|---|---|
| CI green on the housekeeping commit | GitHub Actions | agent |
| Render deployed that commit | Render API: live deploy SHA = new master HEAD | agent |
| `/health` OK, app loads, sign-in works on web | browser | owner |
| APK: run the workflow on master, **versionCode > 36**, installs *over* the existing app, sign-in works | phone | owner |
| Old links: `github.com/sunbot/sandbox/releases/tag/android-latest` redirects | browser | agent |
| Local clones updated | `git remote set-url origin https://github.com/sunbot/intake-grid.git` | owner |
| Claude Code environment points at `intake-grid` | claude.ai settings | owner |

### Step 7 — Close out
Mark the migration validated here and in `nutriplan/docs/DEVELOPMENT_STATUS.md`. The `sandbox` *name* stays unused. There is no
"original" repo left to delete, because the original **is** `intake-grid`, so the "keep sandbox intact until validated" requirement
is met by the safety tag plus rename reversibility.

### Rollback
- Rename: rename back to `sandbox`. Everything redirects as before as long as nothing new took the name.
- Folder removal or doc edits: `git revert` the housekeeping commit, or restore from `pre-migration-2026-12`.
- Deleted branches: `git push origin <sha>:refs/heads/<name>` using the SHAs recorded in step 2.
- Render: point the same service back at the repo. The data in Neon is untouched throughout.

### Deferred, each with its own approval
- **Flatten `nutriplan/` to the repo root.** This would mean changing Render `rootDir`, all workflow paths, the Dockerfile
  context, and every doc path. It's churn with little benefit for now. Revisit when something else needs to touch those paths.
- **Fix #91 (Android build numbering)** before any future repo move or workflow rename. It decouples `versionCode` from the run number.
- **Protected signing key** (forces one reinstall, already noted in `nutriplan/CLAUDE.md`).
- **Production Environment gate** for `NUTRIPLAN_DATABASE_URL` (strongly recommended before agents run here, see [04](04-agent-workflow.md)).

<a id="progress-log"></a>
## Progress log

### Done (2026-12-09)
- **Step 1, state recorded:**
  - master = Render live deploy = `680228bba3588a7e635a4b35f8b9d2a5556625bb`, deployed 2026-12-07T22:50Z, status live.
  - Render service `sandbox`: repo `https://github.com/sunbot/sandbox`, branch `master`, rootDir `nutriplan/`, autoDeploy after checks pass,
    URL `https://sandbox-pxdy.onrender.com`, free plan.
  - `android-latest` = build 36, tag → `06d3e6f`, `IntakeGrid.apk` 57,431,240 bytes,
    SHA-256 `618bda9d656250a0a315860a22f57b6d3180b9c7a1a7ffbbac48c523e7502e38`.
  - `android-phase3` = build 31, tag → `6029f77`. (The workflow run number can't be read from this session; build 36 is the floor for the next versionCode.)
- **Step 2:** PR #98 closed with a note.
- **Step 5 prepared:** commit `b042d5ea9ca7717c51d455a57ee066dedcf7dae0` sits directly on top of master `680228b`. It removes `calculator-flexbox/` and
  `creature-garden/`, adds a real root README, points `nutriplan/CLAUDE.md` and `docs/DEPLOY.md` at `sunbot/intake-grid`, and fixes DEPLOY.md's
  stale `main`/feature-branch/workflow/APK names. App code, workflows, identifiers and the dated status report are untouched.
  Tests weren't rerun for it: it changes no code, and the baseline above ran on its parent.

### Done by the owner from the phone, and verified (2026-12-09)
- Branches `pre-migration-2026-12` (= `680228b`) and `migration-housekeeping` (= `9aad432`) created. These stand in for the tag, since tags can't be made from the phone.
- **Repo renamed to `sunbot/intake-grid`** (public). Verified: the API answers on the new name, the old release URL 301-redirects to the new one, and Render's
  service shows `repo = https://github.com/sunbot/intake-grid` with no change needed.
- PR #99 (housekeeping) passed CI and was merged as `818b134` (a merge commit, not a rebase; the content is identical). Dependabot closed #93 and #96.
- CI on master `818b134`: backend, app checks and browser tests all pass.
- APK workflow run **#37** on master `818b134` succeeded at 01:39 UTC. `android-latest` is now "build 37" (`IntakeGrid.apk`, 57,431,668 bytes).

### After the merge (resolved 2026-12-09)
- **Render didn't auto-deploy `818b134`.** The service deploys only when *all* checks pass (`autoDeployTrigger: checksPass`), and the merge push
  also triggered two Dependabot security-update jobs for `nutriplan/mobile` (`@grpc/grpc-js`, `minimatch`). Both failed with
  `security_update_not_possible`, and they show up as failed checks on the commit.
- **Fixed by PR #100** (rebase-merged as `39b89c8`): npm `overrides` for `@grpc/grpc-js` and the two `minimatch` copies, plus `npm audit fix`
  (0 vulnerabilities). Every check on `39b89c8` passed, including Dependabot, and **Render auto-deployed `39b89c8` (live 03:01 UTC)**. Render's
  check gate was not loosened.
- Dependabot PRs #94, #95 and #97 were closed by the owner's request (superseded).
- Issue #91 (Android build numbering and build provenance) → PR #101 (open, CI running).
- Still open: phone checks (web sign-in; installing build 37, or the PR #101 test build, over build 36).

### Refused by this session's GitHub access (nothing was changed)
Pushing a tag, deleting a branch (over git and the API), and renaming the repository ("Repository settings writes are not
permitted through this proxy"). Only pushes to the session's working branch and PR or issue comments are allowed.

### For you to run (from any clone, about 5 minutes, in this order)
```bash
git fetch origin --prune --tags

# Step 1: safety tag on the current master
git tag -a pre-migration-2026-12 680228bba3588a7e635a4b35f8b9d2a5556625bb \
  -m "State of master before moving Intake Grid to sunbot/intake-grid. Render live = this commit; android-latest = build 36."
git push origin pre-migration-2026-12

# Step 2: delete 16 merged + 4 superseded branches (SHAs recorded below, so any one can be restored)
git push origin --delete \
  chatgpt/collapse-gap-data-notes-87 chatgpt/compact-gap-suggestion-cards-87 chatgpt/remove-recipe-leftovers-ui-86 \
  claude/nutrition-meal-planning-app-9e9qj9 copilot/clear-meal-category-date copilot/diary-bulk-select-move-entries \
  copilot/fix-deleted-recipe-detail-screen copilot/fix-grocery-list-crash copilot/fix-ingredient-unit-dropdown-overlap \
  copilot/implement-ask-review-partial-selection copilot/improve-403-fallback copilot/improve-ask-review-partial-selection \
  copilot/intake-grid-display-historical-nutrition copilot/remove-exclude-grocery-items \
  copilot/targets-ux-calculate-calorie-ranges copilot/verify-recipe-handling \
  ccr-214e9842-dcr7ts copilot/stabilize-measurement-selector copilot/ux-enhancement-clear-action-overflow-menu \
  claude/app-generation-capabilities-vk0n1a
```
**Step 3: rename.** GitHub → `sunbot/sandbox` → Settings → General → Repository name: `intake-grid` → Rename.
Never create a new repo called `sandbox` afterwards.

```bash
# Step 5: move master forward to the prepared housekeeping commit (a fast-forward; nothing else comes with it)
git remote set-url origin https://github.com/sunbot/intake-grid.git
git fetch origin
git push origin b042d5ea9ca7717c51d455a57ee066dedcf7dae0:refs/heads/master
```
That push runs CI. Render then deploys automatically once checks pass. Dependabot closes #93, #96 and #97 on its own, because their folders are gone.
After that, tell me and I'll run the step 4 and step 6 checks (Render link, live deploy SHA, redirects), then you do the phone checks.

**Left alone on purpose:** `copilot/ask-ux-keep-attribution-with-result`. Its PR #81 was merged, but the branch has 2 later commits that
never reached master. Decide whether they matter before deleting it. `fix/recipe-yield-portions` (draft PR #92) stays too.

### Branch SHAs before deletion (restore with `git push origin <sha>:refs/heads/<name>`)
| Branch | SHA | State |
|---|---|---|
| `chatgpt/collapse-gap-data-notes-87` | `a7974d859f8a960e47a86a7277d4011d9e77bb25` | merged |
| `chatgpt/compact-gap-suggestion-cards-87` | `0fb477410fd651af75fee9a41758538f35b7f49f` | merged |
| `chatgpt/remove-recipe-leftovers-ui-86` | `fdf19e754e2f490468a61dc795aad9357f491e2b` | merged |
| `claude/nutrition-meal-planning-app-9e9qj9` | `680228bba3588a7e635a4b35f8b9d2a5556625bb` | merged |
| `copilot/clear-meal-category-date` | `b61266862638f816766e44e296894eb0d9eef541` | merged |
| `copilot/diary-bulk-select-move-entries` | `b8e39801f82f2ede6e327958c64a0cac7211aedb` | merged |
| `copilot/fix-deleted-recipe-detail-screen` | `24ad45751077cf5afc1ae944da8f75391127ea12` | merged |
| `copilot/fix-grocery-list-crash` | `87a7d1ea5a489489166f1df89bb0ddc41c6413e9` | merged |
| `copilot/fix-ingredient-unit-dropdown-overlap` | `ec9872b39754dbc7bd162cc957ab3f74783812e1` | merged |
| `copilot/implement-ask-review-partial-selection` | `249fe810552a8d9b7ace5bc99d3ca6bc928368e3` | merged |
| `copilot/improve-403-fallback` | `52812f445398f2ac74d6e808d00265d0fa81bcd6` | merged |
| `copilot/improve-ask-review-partial-selection` | `2c08f4b67723ef432ac55b58ede6e73ab13379dd` | merged |
| `copilot/intake-grid-display-historical-nutrition` | `9716d13bc3f754261621fa858dcb9d3ca72d1d84` | merged |
| `copilot/remove-exclude-grocery-items` | `9c04743b44e66cb2195075b3c00c797b6b4b1c63` | merged |
| `copilot/targets-ux-calculate-calorie-ranges` | `f185a62114cbf760ce05e6cc7823ce8bf02550ee` | merged |
| `copilot/verify-recipe-handling` | `52638069176cfeb599a9038996af8f4321f8b049` | merged |
| `ccr-214e9842-dcr7ts` | `67f046a487c5d23107ce8ae1ba85dc7babea31f8` | unmerged |
| `copilot/stabilize-measurement-selector` | `9f0d69218f409d5192e07fb8966d22a6fcb6244d` | unmerged |
| `copilot/ux-enhancement-clear-action-overflow-menu` | `1d80cda588e856a7bad41a77cf5e522d26a6b77c` | unmerged |
| `claude/app-generation-capabilities-vk0n1a` | `e80d912613a9357a8d4c1c04e1363c63f8735e8f` | unmerged |
