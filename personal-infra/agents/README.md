# Agents: isolated execution foundations

The foundations for running coding agents safely. There is **no orchestrator yet**, by design: run agent jobs by hand from
this sandbox first. Build the Agent Hub ([design](../docs/ecosystem/07-agent-hub-proposal.md)) only once the review queue
shows a need.

| Path | What |
|---|---|
| [policies/approval.md](policies/approval.md) | What agents may do alone, and what needs a person |
| [policies/claude-settings.json](policies/claude-settings.json) | Claude Code permission rules for agent runs (deny list) |
| [policies/github-token.md](policies/github-token.md) | The scoped GitHub token agents use |
| [sandbox/Dockerfile](sandbox/Dockerfile) | Agent container: non-root, no host home, only the job's own clone mounted |
| [sandbox/run-job.sh](sandbox/run-job.sh) | Runs one job in a fresh container and removes it afterwards |

## Isolation, in layers

| Layer | Now (Stage 1, Mac) | Later (Stage 3, server) |
|---|---|---|
| Account | Separate `agent` macOS user: no Apple ID, keychain, browser or SSH keys | Separate VM in the `agents` pool |
| Process | One container per job, non-root, read-only image, CPU/memory limits, removed afterwards | One VM per job from a template, destroyed afterwards |
| Files | Only that job's fresh clone is mounted | Same |
| Network | Outbound only (GitHub, model API, package registries); nothing listens | Tailscale tag `tag:agent`: can't reach personal or lab hosts |
| Credentials | Fine-grained GitHub token for listed repos (no admin, no workflows, no secrets); a separate model API key with a spend cap | Same |
| Enforcement outside the agent | Branch rulesets: PR + your approval to merge; production secrets in a GitHub Environment you approve | Same |

The outer layer matters most: even a fully misbehaving agent can only open a pull request, which you review.

## Untrusted code

Agents work on issues **you** mark `agent-ready`. Pull requests from other people are never run on a persistent self-hosted
machine ([ADR 0004](../docs/decisions/0004-no-untrusted-code-on-self-hosted-runners.md)); GitHub-hosted runners handle them.

## Try it (Stage 1)

```bash
cd agents
docker build -t agent-sandbox:local -f sandbox/Dockerfile .
git clone https://github.com/sunbot/intake-grid.git ~/agent-work/intake-grid-123   # one fresh clone per job
sandbox/run-job.sh --dry-run ~/agent-work/intake-grid-123    # shows the docker command; runs nothing
```
