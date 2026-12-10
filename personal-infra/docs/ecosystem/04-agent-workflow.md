# Phase 4 — AI agent workflow

## The loop

```
 you: open issue ──► refine (agent drafts, you edit) ──► you add `agent-ready`
                                                         │
 Mac mini runner: claim (→ `agent-in-progress`) ──► new worktree on agent/<n>-<slug>
   ──► implement ──► run checks ──► independent review (fresh context) ──► open PR (→ `needs-human-review`)
                                                         │
 you: review, request changes or merge ──► CI ──► deploy through the existing pipeline (Render after checks pass)
```

The labels are a simple state machine. Only **you** move an issue into `agent-ready`, and only **you** merge.

| Label | Meaning | Set by |
|---|---|---|
| `needs-refinement` | Not yet clear enough to implement | issue template / you |
| `agent-ready` | Approved for autonomous work. Acceptance criteria and scope are filled in | **you only** |
| `agent-in-progress` | Claimed by a runner (comment names the run/branch) | runner |
| `needs-human-review` | PR open, or the agent stopped with a question | runner |
| `blocked` | Waiting on a decision, credential, or another issue | anyone |
| `bug`, `enhancement`, `security`, `technical-debt` | Type | anyone |

The definitions are in [`templates/labels.json`](templates/labels.json). [`scripts/apply-labels.sh`](scripts/apply-labels.sh) creates
or updates them in a repo. It's idempotent and adds labels without deleting existing ones.

## Steps 2 and 7: refinement and independent review
- **Refinement:** an agent reads the issue and the code, then comments a proposed rewrite in the task template shape
  (outcome, acceptance criteria, scope, tests, risk). You edit the issue and add `agent-ready`. The agent never adds `agent-ready` itself.
- **Independent review:** a second agent run with **fresh context** gets only the issue, the diff, and `AGENTS.md`. It checks
  correctness, security, scope creep, weakened tests, and the acceptance criteria one by one. Its findings go in the PR description
  or a PR comment. If it finds blocking issues, the implementing agent gets one fix round. After that, a person decides.

## Guardrails: enforced, not just requested
Agent instructions (`AGENTS.md` → "Agent working rules") say what not to do. These settings make it impossible or visible:

| Risk | Control | Where |
|---|---|---|
| Agent merges its own PR or pushes to master | Branch ruleset on the default branch: require a PR and 1 approval, block force pushes and deletion. The agent's token is **not** a bypass actor. You keep bypass so your direct-to-master habit still works | GitHub → Settings → Rules |
| Agent reads prod secrets via an edited workflow | Put prod secrets (`NUTRIPLAN_DATABASE_URL`) in a GitHub **Environment** `production` with **required reviewer = you** and deployment branches = `master` only. Jobs that use it declare `environment: production` | GitHub → Settings → Environments |
| Agent workflows run unreviewed | Settings → Actions → "Require approval for all outside collaborators" (already the behaviour for Copilot PRs). Keep `permissions:` minimal in every workflow | repo settings / workflows |
| Leaked credentials | Secret scanning + push protection on. Agent tokens never get admin, `workflow`, or delete scopes | repo settings |
| Too broad a token | Runner uses a **fine-grained PAT or GitHub App** limited to the listed repos: Contents R/W, Pull requests R/W, Issues R/W, Metadata R. No Administration, Secrets, Environments, or Actions write | GitHub developer settings |
| Personal or production data | Runner is a separate macOS user with no access to your home directory, keychain, browser profiles, or `~/.ssh`. Test DB is local, disposable Postgres | Mac mini |
| Runaway cost | Per-job token budget and wall-clock limit. A daily spend cap at the provider (Anthropic Console → Limits) | provider settings |
| Destructive commands | Claude Code `settings.json` deny rules for the runner user (e.g. `git push --force`, `rm -rf /`, `gh api -X DELETE`, `gh pr merge`), plus the PR-only token | runner config |

### Claude Code settings for the runner user (starting point)
`~agent/.claude/settings.json`:
```json
{
  "permissions": {
    "deny": [
      "Bash(git push --force*)", "Bash(git push -f*)", "Bash(git push origin master*)", "Bash(git push origin main*)",
      "Bash(gh pr merge*)", "Bash(gh api -X DELETE*)", "Bash(gh repo delete*)", "Bash(gh release*)",
      "Read(~/.ssh/**)", "Read(**/.env)", "Read(**/.env.*)"
    ]
  }
}
```
These are a speed bump, not the security boundary. The token's permissions and the branch ruleset are the boundary.

## Intake Grid specifics
- The repo's current rule is "commit directly to master once tests pass." That stays true **for you**. Agents in the new
  workflow use PRs. Add one line to `AGENTS.md`: "Autonomous runs open PRs; they never commit to master."
- The existing Copilot rule (review open Copilot PRs at the end of each phase) still applies. Mac mini agent PRs join that review queue.
- CI already runs backend tests with Postgres, plus the app checks and e2e, on PRs. No new CI is needed. Render deploys only after checks pass on master.
- Before agents run here, do the two must-fix items: **production Environment for `NUTRIPLAN_DATABASE_URL`** and the **branch ruleset**.

## What to do now vs. later
| Now (cheap, manual) | Later (Agent Hub, see [07](07-agent-hub-proposal.md)) |
|---|---|
| Labels, templates, ruleset, Environment | Polling for `agent-ready` |
| Start a Claude Code session on an issue by hand, telling it to follow `AGENTS.md` and open a PR | Automatic claim, worktree, run, review, and PR |
| Review PRs on your phone | Notifications, cost tracking, job history |
