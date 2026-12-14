# Instructions for every coding agent (Claude Code, Codex, Copilot, others)

This repository is **Intake Grid** (`nutriplan/`; code keeps the original name `NutriPlan`). Two agents currently work on it, plus the
owner. These rules exist so they never overwrite each other and so "done" means the same thing to all of them.

## Read first, in this order

1. `nutriplan/CLAUDE.md`: product principles, architecture, **nutrition invariants (non-negotiable)**, security rules, validation
   commands, known gaps. It applies to every agent, whatever its filename suggests.
2. `nutriplan/docs/DEVELOPMENT_STATUS.md`: the current state, what is in flight, what waits on the owner, and the increment log.
   Trust this and the code over any prompt or summary you were handed: they go stale.
3. `nutriplan/docs/PRODUCT_ROADMAP.md`, and the feature doc for the area you touch (`FILL_THE_GAPS.md`, `LOGGING.md`,
   `RECIPES.md`, `AUTH.md`, `DEPLOY.md`, `COMMERCIALIZATION.md`).
4. For mobile work, also `nutriplan/mobile/AGENTS.md` (Expo SDK 58: check the versioned docs, don't trust memory).

## One gate, everywhere

Before you open a pull request, run **`bash nutriplan/scripts/gate.sh`** and report its exact output. It runs the backend suites
against a disposable PostgreSQL, typecheck, lint, app unit tests and the browser tests, and prints `ALL SUITES PASSED` only if all
passed. Rules for reporting:

- Say which commands you ran and what they printed. Never claim a check you did not run.
- A skipped test is not a pass (the database tests skip silently without PostgreSQL; the gate refuses to run without it).
- Browser tests prove the web build only. Android-only behaviour (touch, keyboard, sheets, native modules) needs a phone check,
  which goes on the owner's list in `docs/DEVELOPMENT_STATUS.md`.
- If an older .NET runtime than the one pinned in `NutriPlan.Api.csproj` is installed, pass
  `GATE_DOTNET_ARGS="-p:RuntimeFrameworkVersion=<installed>"` and say so. Don't edit the pin to make a local run pass.

## Branches and pull requests (owner's rule, 2026-12-14: pull requests for everything)

- Each agent works on its **own branch**, named `<agent>/<topic>` (`claude/…`, `codex/…`). Never commit to another agent's branch.
  Nothing goes to `master` except through a pull request. Never push to `master`, never force-push, never rewrite history that is
  already on the remote.
- Before you open the PR: `git fetch`, merge `origin/master` into your branch, and run the gate **on that merged result**. Put its
  exact output in the PR (the template asks for it).
- **Nobody merges their own pull request.** The other agent reviews it (correctness, security, user isolation, the nutrition
  invariants, tests, cost) and says so on the PR; the owner merges, or the reviewing agent does when the owner has asked it to.
  CI must be green. A PR touching authentication or ownership scoping, migrations, nutrition calculation or units, AI calls,
  spending or metering, workflows, secrets or deployment gets a thorough review and a note on what it could break.
- Keep PRs small and about one thing. Don't mix a refactor with a feature.
- One migration in flight at a time, additive only, timestamped after the latest. Check `dotnet ef migrations has-pending-model-changes`.
- Don't both edit the same file at once. Before starting, read the **In flight** list in `docs/DEVELOPMENT_STATUS.md` and add your
  row (agent, branch, areas/files). Remove it when your PR merges. Shared hot spots, change them deliberately and merge soon:
  `Program.cs`, `DependencyInjection.cs`, `AssistantService.cs`, `mobile/package.json` and its lockfile, `.github/workflows/*`,
  `docs/DEVELOPMENT_STATUS.md` (add at the top of the log; never rewrite another agent's entries).
- Every commit message ends with a trailer naming the agent (for example `Co-Authored-By: <agent name>`), so history shows who did what.
  Commits otherwise carry the owner's identity.
- Reviewing is real work: read the diff, run the gate on the branch, and try the risky path. "Looks good" without that isn't a review.
  Say what you checked and what you did not.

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
