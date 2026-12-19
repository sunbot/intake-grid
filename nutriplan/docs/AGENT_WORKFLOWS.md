# Working with Claude Code and Codex

Open a checkout containing these files at the repository root. Start a fresh session after pulling updates. Plain English works. To request a workflow explicitly, use the commands below.

| Task | Claude Code | Codex |
|---|---|---|
| Review a change | `/intake-review PR #123` | `$intake-review PR #123` |
| Fix a bug | `/intake-fix Correct the named food in Ask` | `$intake-fix Correct the named food in Ask` |
| Fix a documented review | `/intake-fix Review #125` | `$intake-fix Review #125` |
| Plan a feature | `/intake-plan` | `$intake-plan` |
| Review UI/UX | `/intake-ux-review` | `$intake-ux-review` |
| Review architecture | `/intake-architecture-review` | `$intake-architecture-review` |
| Evaluate a model | `/intake-model-eval` | `$intake-model-eval` |
| Assess release readiness | `/intake-release-check` | `$intake-release-check` |

Use the reviewed PR number. The skill finds the note in [reviews](reviews/), checks later resolutions, fixes confirmed issues and records the results there. You can add detail, for example `/intake-fix Review #125 Only address the voice issue`. These numbers are examples. For a read-only check, use `intake-review`.

**Example handoff**

1. Ask the implementing tool to fix a specific behavior and share the PR number.
2. Tell the other tool “Review PR #123. Check that two consecutive Undo commands work and repeated food requests still get suppressed.”
3. Ask the reviewer to save findings under `nutriplan/docs/reviews/<PR>-<topic>.md`. Once the note is accessible, give the implementing tool `Review #<PR>` with the fix skill. Recheck the updated commit before merging.

These files do not send messages, launch another agent, enable paid services or grant permissions. Each tool needs its own repository access. A chat with only a GitHub connector may need a direct instruction such as “Read .claude/skills/intake-review/SKILL.md from this branch and review PR #123.”

## Maintenance

- Root `AGENTS.md` owns shared rules. Root `CLAUDE.md` imports it for Claude Code. App rules stay in `nutriplan/CLAUDE.md`. Look up specific topics in [the reference](AGENT_REFERENCE.md).
- Edit the workflow body once in `.claude/skills/<name>/SKILL.md`. The Codex entry in `.agents/skills/<name>/SKILL.md` points there. Keep both names and descriptions aligned.
- To check discovery, open Claude Code's slash menu or Codex's skills list and look for the seven names. Check project trust and the current branch if either is missing.
- To evaluate token use, compare similar tasks in fresh sessions with the same model. Check context usage before and after loading the relevant files. Total cost also depends on tool output, retries and model choice.

## Merge and release safeguards

Follow root AGENTS.md even for Markdown and skill-only changes; keep those PRs small. Required checks should be Backend (build + tests), App (type-check + lint + web build) and App (browser regression tests). The owner should enable a branch ruleset for `master` after confirming these jobs run on PRs: require pull requests and passing checks, block force-pushes, and retain owner merge authority. If both agents use the same GitHub identity, do not require an impossible self-approval in GitHub; record the independent review of the exact head in the PR and let the owner authorize merging (the owner may tell either agent to merge, including its own PR). Do not require the deploy-hook job as a PR check (it is intentionally push-only). Do not alter branch protection or release settings automatically.

