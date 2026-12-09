# Personal development ecosystem — working folder

Prepared 2026-12-09. This folder is on branch `claude/personal-dev-ecosystem-ispjx7` of `sunbot/sandbox`, **not on master**.
It doesn't belong to Intake Grid long-term. Once you approve, it moves to its own repo (for example `sunbot/dev-ecosystem`, or into
`agent-hub`) and this branch is deleted.

| Doc | Phase |
|---|---|
| [01-audit.md](01-audit.md) | 1 — Inventory of repos, infrastructure, secrets, CI, issues, and debt |
| [02-intake-grid-migration-plan.md](02-intake-grid-migration-plan.md) | 2 — **Migration plan for your approval** |
| [03-repo-standards.md](03-repo-standards.md) + [templates/](templates/) | 3 — Repository standards and reusable files |
| [04-agent-workflow.md](04-agent-workflow.md) + [scripts/apply-labels.sh](scripts/apply-labels.sh) | 4 — Agent workflow, labels, guardrails |
| [mac-mini/](mac-mini/README.md) | 5 — Bootstrap script, launchd backup job |
| [06-costs.md](06-costs.md) | 6 — Costs, free-tier limits, backups |
| [07-agent-hub-proposal.md](07-agent-hub-proposal.md) | 7 — Agent Hub MVP design (not implemented) |

## Checklist

### Done (read-only or local only)
- [x] Audited all 14 repos (3 active ones cloned and inspected). Checked Render and Neon through their APIs, read-only, with secret values never read.
- [x] Scanned sandbox history for credentials using patterns: clean (placeholders only).
- [x] Confirmed PR #55 and issue #58 are closed, and their work landed through merged PR #61.
- [x] Pre-migration baseline: backend build plus **764 tests pass** against a disposable Postgres. No EF drift. Mobile typecheck, lint, and **202/202** unit tests pass.
- [x] Migration plan written. **Recommendation: rename, don't extract.** The decisive reason is that APK `versionCode` = `GITHUB_RUN_NUMBER`, so a new repo would break app updates.
- [x] Templates: `AGENTS.md` (single source of truth), `CLAUDE.md` pointer, issue/PR templates, labels, `SECURITY.md`, ADR template, Intake Grid `.env.example`.
- [x] Mac mini `bootstrap.sh` (idempotent, modular, `--check` mode), Neon backup script, and launchd plist. They pass `bash -n`, `shellcheck`, and plist parsing.
- [x] Cost and backup documentation. Agent Hub proposal.

### Migration (D1, D2, D3 = public, D4 approved 2026-12-09)
- [x] Step 1: state recorded (Render, live SHA, APK hash)
- [x] Step 2: PR #98 closed. Branch SHAs recorded
- [x] Step 5 prepared: commit `b042d5e` (removes calculator-flexbox and creature-garden, updates docs)
- [x] **You:** safety branch, rename to `sunbot/intake-grid`, merged PR #99 (`818b134`). CI on master is green. APK run #37 started
- [x] Render deploy: unblocked by PR #100 (`39b89c8`); every check passed and Render auto-deployed it (live 2026-12-09 03:01 UTC)
- [x] Dependabot PRs #94, #95, #97 closed. Issue #91 → PR #101
- [x] PR #102 (restaurant items) merged as `f6b41b9`; PR #101 (build provenance, closes #91) merged as `2bdd6dc`. CI #272 green; APK build 39 published to `android-latest` (2026-12-09)
- [ ] Delete the 20 old branches (later, from a computer)
- [x] Steps 4 and 6 (agent): Render repo link, CI, redirects, live deploy SHA
- [ ] Step 6 (you): web sign-in, and install build 39 over the old APK (Settings → About should show build 39 · `2bdd6dc`)
- [ ] Step 7: close out

### Pending
- [ ] Architecture review (hardware, costs, roadmap): https://claude.ai/artifact/L9ZdxPVRePfLQHsePTG8HS. Decide on the Mac before running the bootstrap.
- [ ] Apply the standards to `intake-grid` (migration step 5) and then to `life-assistant`.
- [ ] Apply labels (`scripts/apply-labels.sh sunbot/intake-grid sunbot/life-assistant`).
- [ ] Run the bootstrap on the Mac mini (`--check` first) and install the backup job.
- [ ] Create the `agent-hub` repo and build milestone 1 (dry run).

### Blockers / not verifiable from this session
- Couldn't list GitHub Actions secrets or variables, webhooks, or the security settings: the API is refused here. The names are inferred from the workflows.
- Couldn't run gitleaks (running a downloaded binary was refused). Run it on the Mac mini.
- Couldn't check the bootstrap's Homebrew package names (formulae.brew.sh is blocked), and the script hasn't run on a Mac.
- Firebase console, Anthropic Console usage, and Expo account not inspected. The Windows laptop and Mac mini weren't reachable, so their uncommitted work is unknown.
- Free-tier limits for Render, Neon, Firebase, and GitHub are from memory (marked **A**). Check them on the pricing pages.

## Decisions needed from you
| # | Decision | Recommendation |
|---|---|---|
| D1 | Rename `sunbot/sandbox` → `sunbot/intake-grid` | ✅ approved 2026-12-09 |
| D2 | Fate of `calculator-flexbox/` and `creature-garden/` | ✅ delete both (approved 2026-12-09) |
| D3 | Keep `intake-grid` public, or make it private | ✅ public (2026-12-09) |
| D4 | Close #98. Delete the 16 merged branches plus the superseded ones (SHAs recorded first) | ✅ approved. #98 closed. Branch deletion is waiting on you (see above) |
| D5 | Move `NUTRIPLAN_DATABASE_URL` into a `production` Environment and add a branch ruleset for agents | **Approve before any autonomous agent runs** |
| D6 | Remove the retired `Api__Key` from Render | Approve (AUTH.md already planned it) |
| D7 | Turn on secret scanning, push protection, and Dependabot alerts | Approve (free) |
| D8 | Set an Anthropic Console spend limit. Use a separate API key for agents | Approve |
| D9 | Archive any of the 10 inactive repos (list in doc 01) | Your call. Nothing is done without a list from you |
| D10 | nestbook: untrack `prisma/dev.db`, and purge it from history if it ever held real tenant data | Untrack now. Purge only if the data is real |
| D11 | Where this folder lives (new `dev-ecosystem` repo, or inside `agent-hub`) | Inside `agent-hub` once it exists. Until then, keep this branch |
