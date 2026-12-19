# Instructions for every coding agent (Claude Code, Codex, Copilot, others)

This repository is **Intake Grid** (`nutriplan/`; code keeps the original name `NutriPlan`). Two agents currently work on it, plus the
owner. These rules exist so they never overwrite each other and so "done" means the same thing to all of them.

## Start with the task

1. Follow `nutriplan/CLAUDE.md` for app work, including nutrition and security rules. Use instructions already in context once.
2. Check **In flight** and the relevant current entries in `nutriplan/docs/DEVELOPMENT_STATUS.md`. Verify against the current branch and source. For a review, confirm the PR head SHA first.
3. Read the affected section of `nutriplan/docs/PRODUCT_ROADMAP.md` and the matching feature docs. For Ask use `LOGGING.md` and, for speech, `VOICE.md`. Search by heading or symbol before loading long files. Expand when a change crosses areas or context is missing.
4. For mobile work, follow `nutriplan/mobile/AGENTS.md` and the versioned Expo SDK 58 docs.

Use `intake-fix` for a requested bug fix and `intake-review` for a review or recheck. For planning, UX, architecture, model evaluation and release readiness use the corresponding opt-in skills listed in `nutriplan/docs/AGENT_WORKFLOWS.md`. If skills are unavailable, read the matching `.claude/skills/<name>/SKILL.md` directly. Examples live in `nutriplan/docs/AGENT_WORKFLOWS.md`. A review alone authorizes no changes. Keep replies short. Lead with findings or outcome, tests and any unresolved risk.

## One gate, everywhere

Before requesting merge, run **`bash nutriplan/scripts/gate.sh`** on the candidate revision and report its output. If the environment cannot run the full gate, open a draft PR, state what was not run, and use required CI before requesting merge. It runs the backend suites
against a disposable PostgreSQL, typecheck, lint, app unit tests and the browser tests, and prints `ALL REQUIRED SUITES PASSED` only when required checks succeed. Rules for reporting:

- Say which commands you ran and what they printed. Never claim a check you did not run.
- A skipped required test is not a pass. The only expected backend skips are the two opt-in USDA audit benchmarks (`MatchingBenchmark` and `LogVsRecipeComparison`), which require a separate audit database and are not release checks. The gate requires nonempty reports and passing disposable PostgreSQL/API isolation tests. Mobile unit and browser suites must execute and have no skipped/todo tests.
- Browser tests prove the web build only. Android-only behaviour (touch, keyboard, sheets, native modules) needs a phone check,
  which goes on the owner's list in `docs/DEVELOPMENT_STATUS.md`.
- If an older .NET runtime than the one pinned in `NutriPlan.Api.csproj` is installed, pass
  `GATE_DOTNET_ARGS="-p:RuntimeFrameworkVersion=<installed>"` and say so. With an override the gate skips the migrations check (it prints a NOTE) and CI's migrations step covers it. Don't edit the pin to make a local run pass.

## Branches and merging

- Each agent works on its **own branch**, named `<agent>/<topic>` (`claude/…`, `codex/…`). Never commit to another agent's branch.
- Every change, including Markdown, agent instructions, skills, tests and tiny UI fixes, goes through a pull request. Never push directly to `master`, force-push, or rewrite remote history.
- Before merge, synchronize with current `origin/master`, run the gate on the candidate/merged result and require green CI. Use a concise PR for trivial edits; do not skip review or checks. The other agent or the owner reviews the exact head SHA. Merging needs the owner's say-so: the owner merges, or tells an agent to merge, and that may be the implementing agent merging its own PR ("merge it once CI passes"). The instruction covers that PR at a green, reviewed head; it isn't standing approval for later PRs. Without it, report the PR as ready and leave it open.
- Changes to authentication, user ownership, migrations, nutrition, units, AI calls/costs, workflow permissions, secrets or deployment require a particularly careful independent review and relevant targeted tests.
- One migration in flight at a time, additive only, timestamped after the latest. Check `dotnet ef migrations has-pending-model-changes`.
- Check open PRs and **In flight** in `docs/DEVELOPMENT_STATUS.md` before editing. Record scope on the working branch or draft PR; do not push a coordination-only commit to master. The in-flight list is advisory, not a lock. Coordinate overlapping edits, and clear completed entries in the next relevant PR. Shared hot spots, change them deliberately and merge soon:
  `Program.cs`, `DependencyInjection.cs`, `AssistantService.cs`, `mobile/package.json` and its lockfile, `.github/workflows/*`,
  `docs/DEVELOPMENT_STATUS.md` (add at the top of the log; never rewrite another agent's entries).
- Every commit message ends with a trailer naming the agent (for example `Co-Authored-By: <agent name>`), so history shows who did what.
  Commits otherwise carry the owner's identity.

## Only the owner decides

Stop and ask before any of these, and don't treat an earlier approval as covering a new one:

- Publishing or rebuilding an APK or other release, creating or moving tags (`stable-<feature>-vN` only after the owner confirms it
  works on a phone), deploying, changing branch protection.
- Anything that changes production data or the production database (Neon is unreachable from cloud sessions; the owner runs data
  commands). Destructive or irreversible migrations need approval **and a manual `pg_dump` first**.
- Paid services, new accounts, new third-party data sources, and anything touching `docs/COMMERCIALIZATION.md` gates.
- Changing the default AI model, the monthly AI budget or any limit, or adding a new place that calls a paid model. All paid model
  calls go through `AiMeter` / `ClaudeJsonClient` so they are metered and capped. A language model may parse a request or write
  prose; it never supplies nutrition numbers, and it never logs, plans, changes or removes anything itself.
- Removing existing functionality, or architectural changes that go beyond the task.

## Status words (use these exactly)

`implemented` → `PR opened` → `CI verified` → `merged` → `deployed` → `device verified` → `owner confirmed stable`.
Merged is not deployed, and passing CI is not device verified. Don't call something stable until the owner says so.

## Safety that applies to everyone

- The repository is **public**. Never commit secrets, tokens, real diaries, or personal data; never print them in logs or
  summaries. Secrets belong in GitHub secrets or the host's environment settings, set by the owner.
- Every user-owned read or write is scoped by owner in the repository layer and the EF query filters; raw SQL must name the owner.
  Never take a user id from request data.
- Keep documentation true to the code: when behaviour changes, update the feature doc, the roadmap and the status log in the same
  change.
- The Android package id `com.nutriplan.app` must never change.
