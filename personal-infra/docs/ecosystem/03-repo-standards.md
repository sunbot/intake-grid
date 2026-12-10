# Phase 3 — Repository standards

These are lightweight conventions every active repo follows. The reusable files are in [`templates/`](templates/). Copy what a
repo needs and leave out what it doesn't. **Don't add empty files.** A missing doc is better than a stub that goes stale.

## One source of truth for agent instructions

```
AGENTS.md                          ← the instructions (Codex, Copilot coding agent, Cursor and others read this natively)
CLAUDE.md                          ← one line: @AGENTS.md   (Claude Code imports it), plus Claude-only notes if any
.github/copilot-instructions.md    ← optional, one line pointing at AGENTS.md (only for older Copilot features)
```

- In a monorepo or a repo with a subfolder app (Intake Grid's `nutriplan/`), a nested `AGENTS.md` and `CLAUDE.md` may refine the root file.
  They never contradict it.
- Intake Grid today keeps its instructions in `nutriplan/CLAUDE.md` and a mobile-only `nutriplan/mobile/AGENTS.md`. In migration step 5,
  rename `nutriplan/CLAUDE.md` → `nutriplan/AGENTS.md` (content unchanged) and leave a `nutriplan/CLAUDE.md` that contains `@AGENTS.md`.
  The root files then say "the app is in `nutriplan/`; read `nutriplan/AGENTS.md`".

## Layout by repo size

| File | Small utility (ado-flow) | App (intake-grid, life-assistant) |
|---|---|---|
| `README.md` (what, quick start, links) | ✓ | ✓ |
| `AGENTS.md` + `CLAUDE.md` pointer | if agents work on it | ✓ |
| `SECURITY.md` | — | ✓ (public repos especially) |
| `CONTRIBUTING.md` | — | only once someone other than you or agents contributes. Until then, `AGENTS.md` covers workflow |
| `.env.example` | if it reads env vars | ✓ |
| `docs/architecture.md`, `development.md`, `deployment.md` | — | ✓ (Intake Grid already has these under other names; **keep its names** and don't duplicate them) |
| `docs/product-roadmap.md` | — | ✓ |
| `docs/decisions/NNNN-title.md` (ADRs) | — | ✓ for decisions that are expensive to reverse |
| `.github/ISSUE_TEMPLATE/`, `PULL_REQUEST_TEMPLATE.md` | optional | ✓ |
| `.github/workflows/ci.yml` | lint only | build + test on PR and push |
| Labels (see [04](04-agent-workflow.md)) | optional | ✓ |

### Intake Grid mapping (adapt, don't duplicate)
| Suggested | Intake Grid has | Action |
|---|---|---|
| `docs/architecture.md` | `nutriplan/docs/ARCHITECTURE.md` | keep |
| `docs/development.md` | `nutriplan/README.md`, `mobile/AGENTS.md`, validation commands in `CLAUDE.md` | keep. Add a "Troubleshooting" section to `README.md` |
| `docs/deployment.md` | `nutriplan/docs/DEPLOY.md` | keep, fix the stale branch names |
| `docs/product-roadmap.md` | `nutriplan/docs/PRODUCT_ROADMAP.md` | keep |
| `docs/decisions/` | decisions are spread over `CLAUDE.md` and status docs | add ADRs only for new decisions. Backfill 3: rename-not-extract, package id fixed, deterministic Fill the Gaps |
| `.env.example` | none | add [`templates/intake-grid/.env.example`](templates/intake-grid/.env.example) |
| `SECURITY.md` | none | add |
| `INTAKE_GRID_STATUS_REPORT.md`, `APP_HANDOFF.md` | overlap with `docs/DEVELOPMENT_STATUS.md` | move them to `docs/archive/` (owner's call) |

## Conventions (all repos)
- Default branch: keep what exists (`master` for intake-grid, `main` elsewhere). Don't rename it just for consistency.
- Commits: imperative subject, one logical change per commit. Agents add a `Co-Authored-By` trailer.
- Branches for agent work: `agent/<issue-number>-<slug>`. Branches for human work: anything.
- Every bug fix comes with a regression test (Intake Grid already enforces this).
- Secrets never go in git. `.env*` is git-ignored except `.env.example`, which holds names and safe defaults only.
- Docs describe what *is*. Update them in the same commit as the behaviour change.

## Troubleshooting section (to add to each app README)
Minimum content: how to tell which build or commit is running, how to restart, how to read logs, and the 3 most common failures with
their fixes. For Intake Grid these are the Render cold start, `Auth__FirebaseProjectId` missing (the API refuses to start), and the
Android sign-in SHA-1 mismatch.
