# Phase 2 — Intake Grid migration plan (`sunbot/sandbox` → `sunbot/intake-grid`)

**Status: awaiting your approval. No remote change has been made.**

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
