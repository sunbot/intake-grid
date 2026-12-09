# Phase 1 — Repository and infrastructure audit

Audited 2026-12-09 from a cloud session (read-only). **V** = verified directly (API, git, or files). **A** = assumption
or inference, not checked. Secret *values* were never read or printed. Only names were.

## 1. Repository inventory

| Repo | Vis. | Last push | Stack | Status | Recommendation |
|---|---|---|---|---|---|
| `sunbot/sandbox` | public | 2026-12-07 | Intake Grid (.NET 10 + Expo 58) + 2 unrelated toys | **Active, in production** | Becomes `intake-grid` (see [migration plan](02-intake-grid-migration-plan.md)) |
| `sunbot/life-assistant` | public | 2026-12-07 | Expo SDK 58 / RN 0.88, design docs | Active, early prototype | Add standards (Phase 3). Decide on visibility (it holds a personal design spec and a family-use brief) |
| `sunbot/nestbook` | private | 2025-08-18 | Next.js 15, Prisma 6, SQLite, Vercel config | Dormant, 4 open issues + 2 open Copilot PRs | Park it. Before any revival, remove the committed `prisma/dev.db` (see §5) |
| `sunbot/ado-flow` | private | 2026-08-01 | PowerShell module (Azure DevOps CLI) | Small utility, one branch | Leave as is. It needs only a README and a LICENSE choice |
| `Edi837PGenerator`, `FlexionCodingChallenge` | private | 2023–2025 | — | Inactive | Leave alone (not inspected in depth) |
| `threejs-journey`, `travel-blog`, `algorithms`, `blog`, `burgerbuilder`, `Puzzlers` | mixed | 2015–2021 | — | Inactive | Candidates to archive, **only with your approval** |
| `tailwindcss`, `tailwind-stencil-examples` | public forks | 2019 | — | Inactive forks | Candidates to delete or archive, **only with your approval** |

(V: repo list, visibility, and push dates come from the GitHub API. The inactive repos were not cloned.)

## 2. `sunbot/sandbox` in detail

### Contents (V)
| Path | What | Commits on master | Since |
|---|---|---|---|
| `nutriplan/` | **Intake Grid**: nutrition diary, recipes, meal planning | 173 | 2026-11-20 |
| `.github/workflows/` | 3 workflows, all Intake Grid | 10 | 2026-11-21 |
| `CLAUDE.md` | Pointer to `nutriplan/CLAUDE.md` | 1 | 2026-11-21 |
| `calculator-flexbox/` | React 16 / CRA 3 calculator (2019 exercise) | 17 | 2019-06-29 |
| `creature-garden/` | Express "sim creatures" toy (PR #32) | 3 | 2026-10-21 |
| `README.md` | Contains only "# sandbox" | 1 | 2019 |

History: 235 commits on master and 264 across all refs. The repo was created in 2019. A `mom-assistant/` folder lived
only on branch `ccr-214e9842-dcr7ts` and was removed there after moving to `life-assistant` (V).

### Intake Grid stack (V)
- **Backend:** .NET 10 minimal API in clean-architecture layers (Domain / Application / Infrastructure / Api), EF Core + PostgreSQL, and xUnit tests including Postgres integration tests.
- **App:** Expo SDK 58, React Native 0.88, TypeScript 6, Expo Router, TanStack Query. There is a web build (served by the API container) and an Android APK. Playwright e2e tests run against the web build.
- **Container:** `nutriplan/Dockerfile` builds both halves and downloads USDA data at build time.
- **Identifiers (must not change):** Android package and iOS bundle id are `com.nutriplan.app`. Expo slug and URL scheme are `nutriplan`. There is no EAS project id yet.
- **Root `nutriplan/package.json` / `neon.ts`:** these hold Neon CLI config (`@neon/config`) with branch TTL policy, used locally only (A).

### Deployment and external services
| Service | What | Evidence |
|---|---|---|
| **Render** web service `sandbox` | Free plan, Virginia. Docker from `sunbot/sandbox`, branch `master`, root dir `nutriplan/`. Health check is `/health`. Auto-deploy only **after GitHub checks pass**. URL `https://sandbox-pxdy.onrender.com`. Live deploy is `680228b` (= master HEAD). | V (Render API) |
| **Neon Postgres** project `Nutriplan` | Free org plan, aws-us-east-2, PG 18. Single `production` branch, ~58 MB logical size. 6 h point-in-time history. Autoscale 0.25–2 CU. No IP allow-list. | V (Neon API) |
| **Firebase Auth** | Google sign-in, invite-only. The project id is in Render env and the GitHub variables. The authorized domain must include `sandbox-pxdy.onrender.com`. | V (docs and env names); Firebase console not checked |
| **Anthropic API** | `Claude__ApiKey` (optional). Interpreter model is configurable (`Claude__InterpreterModel`). | V (env names) |
| **USDA FoodData Central** | `Usda__ApiKey`: free, 1,000 req/h. | V |
| **Open Food Facts** | Barcode fallback, no key, ODbL licence. | V (code/docs) |
| **GitHub Releases** | `android-latest` (build 36, from master) and `android-phase3` (test builds). Both are mutable tags. | V |

### Environment variables and secrets (names only)
- **Render (V):** `DATABASE_URL`, `Auth__FirebaseProjectId`, `Auth__OwnerSubject`, `Api__Key`, `App__TimeZone`,
  `Claude__ApiKey`, `Claude__InterpreterModel`, `Usda__ApiKey`, `EXPO_PUBLIC_FIREBASE_{API_KEY,APP_ID,AUTH_DOMAIN,PROJECT_ID}`.
- **GitHub Actions, as referenced by workflows (A: presence not verifiable here, because the API is refused to this session):**
  secrets `NUTRIPLAN_DATABASE_URL` and `RENDER_DEPLOY_HOOK_URL` (optional). Variables `NUTRIPLAN_API_URL`, `FIREBASE_API_KEY`,
  `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`, `FIREBASE_APP_ID`, `GOOGLE_WEB_CLIENT_ID`.
- **`.env.example`:** none exists. The variables are documented in `nutriplan/docs/DEPLOY.md` only.

### CI/CD (V)
| Workflow | Trigger | Does |
|---|---|---|
| `nutriplan-ci.yml` "NutriPlan CI" | push/PR touching `nutriplan/**`, manual | Backend build + tests against a Postgres 16 service, app typecheck/lint/export, e2e. Optional Render hook on the default branch. |
| `nutriplan-android.yml` "Intake Grid Android APK" | manual, or a push that changes the workflow file | Builds the APK with **`versionCode = GITHUB_RUN_NUMBER`** and publishes it to a release. Has `contents: write`. |
| `nutriplan-folate-backfill.yml` | manual only | Runs a data backfill against **production** using `NUTRIPLAN_DATABASE_URL`. Dry run by default. |

### Issues, PRs, branches (V)
- Totals: 20 issues and 78 PRs (39 merged). **Open:** issue #91 (Android build numbering and provenance) and 7 PRs:
  - #92 *draft*, "Fix AI recipe serving counts" (branch `fix/recipe-yield-portions`, 1 commit, not validated). Keep it.
  - #94, #95: Dependabot for `nutriplan/mobile` (cross-spawn, node-forge). Review them.
  - #93, #96, #97: Dependabot for `calculator-flexbox` / `creature-garden`. These go away with those folders.
  - #98, "technology evaluation for Korean-first life-admin assistant": **0 net file changes** (the work moved to `life-assistant`). Close it.
- **PR #55 and issue #58 are no longer active.** #55 (stable measurement editor, Copilot) was closed unmerged on 2026-11-22 as
  *superseded by #61*, which fixed #52 differently and ported #55's browser test. #58 (Ask review partial selection) was
  closed as completed by #61 (merged). The partial selection logic is present in `mobile/src/features/ask/` and recorded in
  `docs/PRODUCT_ROADMAP.md`. Nothing from either needs carrying forward. Branch `copilot/stabilize-measurement-selector` is dead.
- **Branches:** 40 remote branches. 17 are fully merged into master and safe to delete. The unmerged ones are
  `fix/recipe-yield-portions` (#92, keep), `ccr-214e9842-dcr7ts` (#98, delete after closing), `copilot/stabilize-measurement-selector`
  (#55, superseded), `copilot/ux-enhancement-clear-action-overflow-menu` (#82, closed unmerged),
  `copilot/ask-ux-keep-attribution-with-result` (#81: merged, then the branch got 2 extra commits), `claude/app-generation-capabilities-vk0n1a`
  (creature-garden phone version, 1 commit), plus 17 Dependabot branches.
- **Uncommitted changes:** none in this checkout. The Windows laptop and the Mac mini were not inspected (A: unknown).

### Secrets in history
- A pattern scan of **all refs** (AWS, Google, Anthropic, OpenAI, GitHub, Slack, Render, Neon, private keys, and
  credential-bearing Postgres URLs) found only two **placeholder** Neon URLs in docs/tests. No real secret was found.
- `appsettings.Development.json` is committed but holds only log levels. `.gitignore` excludes `.env*`, keystores, and `*.pem`.
- A dedicated scanner (gitleaks) **could not run in this session**: running a downloaded binary was refused. Because the repo is
  **public**, run `gitleaks git --log-opts=--all` on the Mac mini, or enable GitHub secret scanning + push protection
  (free for public repos), before and after migration.
- The Firebase web config values in `EXPO_PUBLIC_*` are public by design.

## 3. Build/test baseline (before migration, this session)

| Check | Result |
|---|---|
| `mobile`: `npm ci`, `typecheck`, `lint` | pass |
| `mobile`: unit tests | **202/202 pass** |
| `backend`: `dotnet build -c Release` (.NET 10.0.115) | pass, 0 errors |
| `backend`: `dotnet test` against a disposable local Postgres 16 | **764 pass, 0 fail**. 2 skipped are opt-in benchmark/report tests that need USDA data. Without Postgres, 31 tests skip; those don't count as passing. |
| EF `has-pending-model-changes` | no drift (7 migrations, latest `20261207023851_MacroStrategy`) |
| e2e (Playwright), `expo export`, APK build | not run here. CI runs them on every push |

## 4. Technical debt and organizational problems

1. **Unrelated code in the product repo.** The 2019 calculator and the creature-garden toy generate Dependabot noise (3 of 7 open PRs).
2. **Prod DB credentials are reachable from any branch.** `NUTRIPLAN_DATABASE_URL` is a plain repository secret. Any workflow on any
   branch can read it, including a workflow an agent or Copilot edits. This must be fixed **before** autonomous agents run here:
   move it to a GitHub **Environment** `production` with a required reviewer.
3. **APK versioning is tied to the workflow run number** (issue #91). It is fragile across repos and workflow renames. The APK is
   signed with the Expo template debug key, and `android-latest` is a mutable release. All of this is already listed in `nutriplan/CLAUDE.md`.
4. **Direct-to-master workflow** (the owner's 2026-11-23 choice). This works for a solo developer, but it conflicts with the agent workflow
   you want (PRs + human review). Add branch protection on master *for agents* (see [agent workflow](04-agent-workflow.md)).
5. **Stale docs:** `DEPLOY.md` still mentions `main` and a feature branch, and the old workflow name "NutriPlan Android APK".
   `INTAKE_GRID_STATUS_REPORT.md` and `APP_HANDOFF.md` overlap with `docs/DEVELOPMENT_STATUS.md`.
6. **Naming drift:** product "Intake Grid" vs code `NutriPlan` vs Render service `sandbox`. This is acceptable and documented. Don't rename identifiers.
7. **No `.env.example`, root README, SECURITY.md, issue templates, or labels.**
8. **Leftover credential:** Render still has `Api__Key`, the shared key that `docs/AUTH.md` step 7 says to remove once Firebase
   sign-in works. Check that nothing uses it, then delete it from Render.
9. **Free tiers with real risk:** the Render free instance sleeps (cold start of about 1 min). Neon free keeps only 6 h of history and the docs mention no backup routine.
10. **nestbook:** `prisma/dev.db` is committed (2 property rows, 1 tenant row; contents not read). `vercel.json` hard-codes a SQLite
   `DATABASE_URL`. There are 2 duplicate issues (#17/#20, #21/#23) and 2 overlapping auth PRs (#12, #15).

## 5. Recommended actions (none taken)

| # | Action | Risk | Needs approval |
|---|---|---|---|
| 1 | Migrate Intake Grid by **renaming** `sandbox` → `intake-grid` (plan in doc 02) | Low | **Yes** |
| 2 | Move `NUTRIPLAN_DATABASE_URL` into a `production` Environment with a required reviewer | None to the app | **Yes** (settings change) |
| 3 | Enable secret scanning + push protection and Dependabot alerts (free on public repos) | None | Yes |
| 4 | Close #98, delete the 17 merged branches and the superseded ones listed above | Low; branches can be restored from their SHAs | **Yes** |
| 5 | Review and merge Dependabot #94 and #95 after local tests | Low | Per the repo's existing Copilot/Dependabot rule |
| 6 | nestbook: stop tracking `prisma/dev.db` and, if it ever held real tenant data, purge it from history | Medium (history rewrite) | **Yes** |
| 7 | Decide what to archive among the 10 inactive repos | Low | **Yes** |
| 8 | Remove the retired `Api__Key` from Render (AUTH.md step 7) | Low; rollback is documented in AUTH.md | **Yes** |
| 9 | Weekly `pg_dump` of Neon to the Mac mini (launchd) | None | Uses an existing secret on the Mac |
