# Agent instructions — <PROJECT NAME>

This is the single source of truth for every coding agent (Claude Code, Copilot, Codex, local models). `CLAUDE.md` imports
this file, and tool-specific files point here. Keep it short, true, and current. When it disagrees with the code, fix whichever is wrong.

## What this project is
<One paragraph: purpose, users, current stage (prototype / personal use / public).>

## Map
| Path | What |
|---|---|
| `src/…` | … |
| `docs/architecture.md` | how the parts fit together |
| `docs/decisions/` | decisions that are expensive to reverse. Read before changing those areas |

## Commands
```bash
# install
# run locally
# build
# test (say which tests need external services, and how to provide them)
# lint / typecheck
```
A skipped test is not a passed test. Say which checks you ran and which you didn't.

## Conventions
- <language/style rules that a linter does not already enforce>
- Reuse existing patterns. Avoid unrelated refactors and style churn.
- Every bug fix gets a regression test.

## Invariants (never break)
- <identifiers that must not change: package ids, bundle ids, DB schema rules, public URLs>
- <data rules: e.g. user data scoped by owner; unknown values stay unknown>

## Agent working rules
These apply to every autonomous run.
1. Work only on the issue you were given, in your own branch or worktree (`agent/<issue>-<slug>`). Touch nothing outside its scope.
   If the issue is unclear or too big, stop and comment on it rather than guess.
2. Never merge, approve, or push to the default branch. Open a pull request and stop.
3. Never weaken checks to get green: no skipping, deleting, or loosening tests, lint rules, type checks, or security controls.
4. Never read, print, copy, or commit secrets, `.env` files, personal data, or production data. Use only the test fixtures provided.
5. Never run destructive or production commands (data migrations against real databases, deploys, `git push --force`, `rm -rf` outside
   the worktree, deleting branches, releases, or cloud resources). Never create paid resources.
6. Add or change a dependency only when the issue needs it, and say why in the PR.
7. Before opening the PR: run the commands above, then review your own diff as a stranger would (correctness, security, scope).
8. The PR description must cover what changed, why, how it was tested (commands and results), what was not verified, and risks.

## Known limitations
- <things that are knowingly incomplete, so agents don't "fix" them unasked>
