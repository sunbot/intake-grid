# Roadmap: staged checklists

Each stage needs only the ones before it. Tick items here as they're done. Anything that costs money is marked **($)** and
needs your approval first.

## Stage 0: before any hardware (now)

- [x] Write this repo and copy in the earlier ecosystem work
- [ ] **You:** create an empty private GitHub repo `personal-infra`, then have an agent push this content to it
- [x] Docs: architecture, tiers, decisions, networking, security, operations
- [x] CI checks on GitHub-hosted runners (lint, secret scan, Ansible syntax, Compose config)
- [ ] **You:** password manager with CLI access; passkeys or security keys on GitHub, Apple, Google and cloud accounts
- [ ] **You:** Tailscale account (free personal plan); install on phone and workstation; MagicDNS on
- [ ] **You:** branch protection on `intake-grid` `master` (require PR + checks), as in [ecosystem/04](ecosystem/04-agent-workflow.md)
- [ ] **You:** Backblaze B2 account with a spending cap of $0–5 **($, a few dollars a month once used)**; nothing stored yet
- [ ] Decide on the server hardware ([linux/proxmox/README.md](../linux/proxmox/README.md#hardware))
- [ ] Optional learning with no hardware: run `docker/` and `monitoring/` stacks on the workstation; work through k3s with
      `k3d` there

## Stage 1: the Mac arrives

- [ ] macOS basics, FileVault, two users (`you` and `agent`) — [mac/README.md](../mac/README.md)
- [ ] `mac/bootstrap.sh --check`, then core + `dotnet postgres containers tailscale`
- [ ] Xcode, simulators, an iOS simulator build of Intake Grid — [mac/ios.md](../mac/ios.md)
- [ ] Neon backup job (launchd) and one restore drill — [backup/README.md](../backup/README.md)
- [ ] Agent sandbox image builds and runs a dry-run job — [agents/README.md](../agents/README.md)
- [ ] Ollama with one small model, for a month's trial

## Stage 2: the Linux server arrives

- [ ] Proxmox VE installed; storage, updates and the no-subscription repo set — [linux/proxmox/README.md](../linux/proxmox/README.md)
- [ ] Ubuntu cloud-init template; one VM per tier: `svc-personal`, `lab-01`, later `agent-01`
- [ ] Ansible baseline applied to every VM (`ansible-playbook playbooks/site.yml --check`, then for real)
- [ ] Monitoring stack on `svc-personal`; node metrics from every host
- [ ] restic backups of `svc-personal` and the Mac to the server, then to B2 **($)**; one restore drill
- [ ] Proxmox Backup Server (as a VM or on a second disk) for VM-level backups

## Stage 3: lab work (for learning; any order, any pace)

- [ ] k3s on `lab-01`; deploy the sample app; break and rebuild it — [kubernetes/README.md](../kubernetes/README.md)
- [ ] Terraform/OpenTofu creates and destroys a Proxmox VM — [terraform/README.md](../terraform/README.md)
- [ ] OpenTelemetry traces from a local Intake Grid API run into the monitoring stack (no change to production)
- [ ] Agent jobs in an ephemeral VM instead of a container (stronger isolation)
- [ ] Tailscale ACLs with tags per tier, tested by trying a blocked connection

## Stage 4: only on a measured need

- [ ] VLANs per tier with a managed switch and a firewall VM (OPNsense) — when the tailnet ACLs aren't enough
- [ ] Second server node or more RAM — when memory pressure is measured
- [ ] GPU in the server — when a local-model workload needs more than the Mac
- [ ] Agent orchestrator (Agent Hub milestone 1) — when you have more agent-ready issues than you can start by hand
- [ ] Paid hosting tier or managed services **($)** — when users or limits need it
- [ ] Self-hosted runner for a *private* repo, ephemeral VM only — when hosted minutes run out

## Decisions waiting for you

| # | Decision | Recommendation |
|---|---|---|
| H1 | Server hardware | A used or new mini PC / small tower: 8+ cores, 64 GB RAM (upgradeable), 1 TB NVMe for VMs + a second disk for backups |
| H2 | Delete the `claude/personal-dev-ecosystem-ispjx7` branch in `intake-grid` now that its content lives here | Yes, after you've looked at this repo |
| H3 | Off-site backup provider | Backblaze B2 (cheap, S3-compatible, restic supports it); approve before any upload **($)** |
