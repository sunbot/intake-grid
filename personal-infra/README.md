# personal-infra

Configuration, scripts and documentation for a personal development, infrastructure and AI ecosystem:

- an Apple Silicon Mac for iOS development and agent runs,
- an expandable x86 Linux home server (Proxmox) for the home lab,
- an existing workstation,
- managed cloud services for anything public.

The aim is a foundation that grows one stage at a time. Nothing here has to be built before there is hardware for it or a
workload that needs it. Learning and experimentation are goals in their own right, so the lab parts are expected to be
built, broken and rebuilt.

Start with [docs/roadmap.md](docs/roadmap.md), the staged checklist. [docs/audit.md](docs/audit.md) records what existed
before this repo, and what was reused.

## Layout

| Folder | What it holds | Status |
|---|---|---|
| [docs/](docs/) | Architecture, decisions (ADRs), networking, operations, the roadmap, earlier ecosystem docs | Ready |
| [mac/](mac/) | macOS bootstrap (idempotent, `--check` mode), launchd jobs, iOS setup | Ready; not yet run on a Mac |
| [linux/](linux/) | Proxmox install notes, Ubuntu VM bootstrap, cloud-init | Ready; waiting for the server |
| [ansible/](ansible/) | Roles for every Linux host: base hardening, Docker, Tailscale | Ready; syntax-checked |
| [terraform/](terraform/) | Infrastructure-as-code experiments, starting with Proxmox VMs | Draft; not yet validated |
| [docker/](docker/) | One folder per Compose stack, each deployable alone | Ready |
| [kubernetes/](kubernetes/) | K3s learning environment, in the experimental tier only | Ready; waiting for a lab VM |
| [agents/](agents/) | Isolated agent runs: sandbox container, permission policy, approval rules | Foundations; no orchestrator yet |
| [monitoring/](monitoring/) | OpenTelemetry Collector, Prometheus, Grafana as one Compose stack | Ready |
| [backup/](backup/) | Backup and restore scripts (Neon dump, restic for hosts) | Ready |
| [security/](security/) | Threat model, permissions, secret handling, Tailscale policy | Ready |
| [scripts/](scripts/) | Shared helpers and repo checks | Ready |

## Rules for everything here

1. **No secrets, credentials or personal details in this repo.** Each folder has `*.example` files; real values live in a
   password manager, the macOS keychain or files outside the repo. CI runs a secret scan.
2. **Three workload tiers, kept apart:** personal, experimental and production
   ([ADR 0002](docs/decisions/0002-workload-tiers.md)). Public production stays on managed cloud services, never in the home
   lab ([ADR 0003](docs/decisions/0003-production-stays-in-the-cloud.md)).
3. **Every module deploys on its own.** A Compose stack, an Ansible role or a Terraform folder never needs another one to be
   applied first, except where its README says so.
4. **Idempotent and checkable.** Scripts can be run again safely, and most have a `--check` (or Ansible `--check`) mode that
   changes nothing.
5. **Agents get least privilege.** They run in isolation, and a person approves anything sensitive
   ([agents/policies/approval.md](agents/policies/approval.md)). Untrusted public pull requests never run on persistent
   self-hosted machines ([ADR 0004](docs/decisions/0004-no-untrusted-code-on-self-hosted-runners.md)).
6. **No employer resources.** Personal projects and experiments use personal accounts only
   ([ADR 0005](docs/decisions/0005-no-employer-resources.md)).
7. **Free and open-source first.** Paid cloud resources are never created without the owner's approval.

## Checks

```bash
scripts/check.sh   # shellcheck, yamllint, Compose config, Ansible syntax, secret scan (each skipped if the tool is missing)
```

CI ([.github/workflows/checks.yml](.github/workflows/checks.yml)) runs the same checks on GitHub-hosted runners, read-only.
