# Phase 7 — Agent Hub: MVP design proposal (not implemented)

**Goal:** the Mac mini picks up issues you approved (`agent-ready`), implements each one in isolation, gets it reviewed
independently, and opens a PR for you, with logs, costs, and a notification when it needs you.

## Recommendation: one small local program, launched by launchd

```
launchd (every 5 min) ──► agent-hub tick
                             ├─ poll GitHub: open issues labelled agent-ready in repos listed in config
                             ├─ claim one (label agent-in-progress + comment), record a job in SQLite
                             ├─ git worktree add ~/agent-work/<repo>/<issue>  (branch agent/<n>-<slug>)
                             ├─ run implementer:  claude -p "<issue + AGENTS.md rules>"   (budget + timeout)
                             ├─ run repo checks:  commands from the repo's hub config
                             ├─ run reviewer:     fresh claude -p with only issue + diff + AGENTS.md
                             ├─ push branch, gh pr create (template filled), label needs-human-review
                             └─ notify you; record tokens, cost, duration, and outcome; remove the worktree
```

- **Runtime:** TypeScript on Node 22 (you already maintain TypeScript). One process, no server, and nothing listening on a port.
- **State:** a single SQLite file (`jobs`, `runs`, `events`). Logs are plain files per job under `~/agent-hub/logs/<job>/`.
- **Concurrency:** one job at a time to start. A lock file stops overlapping ticks. Raise the limit only once you see a queue.
- **Scheduling:** a launchd `StartInterval` under the dedicated `agent` macOS user. Polling avoids exposing webhooks to the internet.
- **Agents:** call Claude Code headless (`claude -p`, JSON output for usage and cost). An adapter interface (`run(prompt, cwd, limits) → result`)
  lets Copilot, Codex, or a local Ollama model slot in later. Don't build that until you need a second agent.
- **Notifications:** v1 uses GitHub itself (the PR, plus an issue comment with an @-mention of you, which reaches GitHub Mobile). Add a push service
  (for example ntfy) only if that turns out to be too slow.
- **Cost tracking:** store usage from each run's JSON output. Enforce a per-job budget (stop the run) and a daily budget (stop claiming).

### Per-repo config (`.github/agent-hub.yml`, versioned with the repo)
```yaml
enabled: true
base_branch: master
setup: ["cd nutriplan/mobile && npm ci", "cd nutriplan/backend && dotnet restore"]
checks:
  - "cd nutriplan/backend && dotnet build -c Release && dotnet test -c Release"
  - "cd nutriplan/mobile && npm run typecheck && npm run lint && npm test"
services: [postgres]            # local disposable Postgres; NUTRIPLAN_TEST_DB points at it
limits: { max_minutes: 60, max_usd: 5 }
paths_forbidden: [".github/workflows/**"]   # agents may not edit CI, so they can't loosen checks or reach secrets
```

## Safety model
- **Credentials:** fine-grained token limited to listed repos (contents, PRs, issues). No admin, actions, secrets, or delete rights. A separate Anthropic
  key with a spend limit. None of it lives in the repo.
- **Isolation:** `agent` macOS user, one worktree per job, no access to your home directory. Test databases are local and disposable. There are no production
  secrets on this account at all.
- **Enforcement is on GitHub's side:** a branch ruleset requires a PR and your approval, and production secrets sit behind an Environment with you as
  required reviewer. Even a misbehaving agent can't merge or deploy.
- **The hub refuses to:** claim issues without `agent-ready`, run when the daily budget is spent, or push a diff that touches
  `paths_forbidden` or deletes or skips tests. In those cases it marks the issue `needs-human-review` and explains why.

## Why not something bigger
| Option | Verdict |
|---|---|
| GitHub Actions self-hosted runner on the Mac mini, triggered by the label | Attractive (no polling, logs in the Actions UI), but **risky on public repos**: workflow code from PRs could run on your Mac. Reconsider for private repos only, using an ephemeral runner |
| Claude Code GitHub Action or cloud sessions | Valid alternative with no hardware. Use it when the Mac mini is offline. Compare costs against the subscription |
| Queue or broker (Redis, RabbitMQ), Kubernetes, microservices | Not justified for one machine and a handful of jobs a day |
| Web dashboard | Later. `agent-hub status` (a CLI table) plus GitHub's own UI is enough at first |

## Milestones (each a small PR in `sunbot/agent-hub`, after you approve creating that repo)
1. **Dry run:** poll, claim, and *comment the plan* on the issue without changing code. This proves the auth, labels, and config.
2. Worktree, implementer, and checks: open a **draft** PR.
3. Independent reviewer, PR template filled, ready-for-review.
4. Budgets, cost log, and the `agent-hub status` CLI.
5. Multiple repos, plus stale-job recovery (crashed runs release their claim).

Estimated cost to run: $0 for infrastructure. Agent usage is bounded by the per-job and daily budgets you set.
