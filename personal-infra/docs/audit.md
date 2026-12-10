# Audit: what existed before this repo (2026-12-10)

## Existing projects

| Repo | Infrastructure it has | Used here |
|---|---|---|
| `sunbot/intake-grid` | Dockerfile (API + web), `docker-compose.yml` (local Postgres 16), three GitHub Actions workflows, Render (free, Docker, deploys after checks) and Neon (free). Production | Not moved. Its Compose pattern is the base of [docker/postgres-dev](../docker/postgres-dev/). Its backup is in [backup/neon-backup.sh](../backup/neon-backup.sh) |
| `sunbot/intake-grid`, branch `claude/personal-dev-ecosystem-ispjx7` | `ecosystem/`: audit, repo standards, agent workflow, costs, Agent Hub proposal, Mac bootstrap, Neon backup, launchd job, repo templates, label script | **Copied here** (see below). The branch stays as it is until you decide to delete it |
| `sunbot/life-assistant` | Expo app; no infrastructure config found in the earlier audit. Not reachable from this session | Nothing to reuse |
| `sunbot/nestbook` | Next.js, Prisma (SQLite), `vercel.json`; no workflows | Nothing to reuse. It's dormant |
| `sunbot/ado-flow` | PowerShell module | Nothing to reuse |
| Other repos (2015–2025) | Inactive | Not inspected |

## Reused, not replaced

| From `ecosystem/` | Now at | Changes |
|---|---|---|
| `mac-mini/bootstrap.sh`, `README.md` | [mac/](../mac/) | Paths updated. Logic unchanged: it was already idempotent with `--check` |
| `mac-mini/neon-backup.sh` | [backup/neon-backup.sh](../backup/neon-backup.sh) | None |
| `mac-mini/launchd/*.plist` | [mac/launchd/](../mac/launchd/) | Script path updated |
| `scripts/apply-labels.sh` | [scripts/apply-labels.sh](../scripts/apply-labels.sh) | None |
| `templates/` | [docs/standards/templates/](standards/templates/) | None |
| `01`–`07` docs | [docs/ecosystem/](ecosystem/) | None; kept as the record of the December 2026 setup |

## Gaps found

| Gap | Where it's handled |
|---|---|
| No home for infrastructure outside an app repo's feature branch | This repo |
| No Linux host setup, configuration management or IaC | [linux/](../linux/), [ansible/](../ansible/), [terraform/](../terraform/) |
| Workload tiers were implied, never written down or enforced | [ADR 0002](decisions/0002-workload-tiers.md), [security/tailscale-acl.example.hujson](../security/tailscale-acl.example.hujson) |
| Agent isolation relied on a separate macOS user only | [agents/sandbox](../agents/sandbox/): a container with no host mounts beyond its worktree, running as non-root |
| Backups covered Neon only; no host backups, no restore drill schedule | [backup/](../backup/) |
| No monitoring | [monitoring/](../monitoring/) |
| No threat model | [security/threat-model.md](../security/threat-model.md) |
| The earlier architecture review suggested the employer's Azure allowance for labs | Superseded by [ADR 0005](decisions/0005-no-employer-resources.md): no employer resources for personal work |

## Better alternatives and complexity to avoid

| Considered | Recommendation |
|---|---|
| Kubernetes for Intake Grid "for consistency" | **No.** It runs well on Render. k3s stays a lab ([ADR 0006](decisions/0006-kubernetes-is-a-lab.md)) |
| Self-hosted GitHub runners for public repos | **No** for public repos ([ADR 0004](decisions/0004-no-untrusted-code-on-self-hosted-runners.md)). An ephemeral runner VM for *private* repos only, later |
| Docker Desktop on the Mac | Colima (already in the bootstrap), or OrbStack if you prefer its UI (free for personal use). No licence questions |
| HashiCorp Vault for secrets | Overkill for one person. Password manager + macOS keychain now; SOPS + age if encrypted files in git are ever needed ([security/secrets.md](../security/secrets.md)) |
| Terraform vs OpenTofu | Same language. OpenTofu is fully open source; the code here works with either |
| Proxmox vs Incus vs plain Ubuntu + KVM | Proxmox: best web UI, snapshots, backups (PBS), most learning material. Incus is a good lighter alternative. See [linux/proxmox](../linux/proxmox/README.md) |
| A full ELK/Loki logging stack | Later. Prometheus + Grafana + OTel Collector first; add Loki when you need log search |
| An agent orchestrator service now | Not yet. The policies and sandbox come first; the Agent Hub design ([ecosystem/07](ecosystem/07-agent-hub-proposal.md)) waits until the review queue shows a need |
| A NAS | Not yet. The server's disks plus off-site B2 cover backups until data outgrows them |

## Not checked from this session

- The workstation's OS and current setup (assumed: Windows or Linux with a browser, SSH and an editor).
- Homebrew package names in `mac/bootstrap.sh` (Homebrew's index was unreachable when it was written).
- `terraform validate` (no Terraform or OpenTofu binary here). Run `tofu init && tofu validate` locally.
- `life-assistant` contents (not attached to this session).
