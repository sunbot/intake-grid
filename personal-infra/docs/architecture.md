# Architecture

Four places run things. Each has one job, and public production never depends on the home lab.

```
                       ┌──────────────────────── Managed cloud (production tier) ───────────────────────┐
                       │  GitHub (code, PRs, Actions on hosted runners)   Render + Neon (Intake Grid)     │
                       │  Expo EAS / App Store / Google Play              Backblaze B2 (off-site backups) │
                       └────────────▲──────────────────────────▲──────────────────────────▲──────────────┘
                                    │ push, PRs                │ deploy only from CI      │ encrypted backups
  ┌──────────── Tailscale tailnet (no open router ports) ─────────────────────────────────────────────────┐
  │                                                                                                         │
  │  Workstation (existing)        Mac (Apple Silicon)                 Linux server (x86, Proxmox VE)       │
  │  daily editing, browser,       Xcode + simulators, iOS builds,     VMs and LXCs by tier:                 │
  │  SSH/Tailscale client          agent sandbox (separate user),      personal  : backups, automation,     │
  │                                Ollama, launchd jobs,               │            monitoring             │
  │                                Neon backup                         experimental: k3s, Terraform labs,    │
  │                                                                    │            throwaway VMs          │
  │                                                                    agents    : ephemeral agent VMs      │
  └─────────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

## What runs where

| Workload | Where | Why there |
|---|---|---|
| Intake Grid in production (API, web, database) | Render + Neon | Reliable public hosting on free tiers; no home uptime or exposure risk |
| CI for public repos | GitHub-hosted runners | Free on public repos; untrusted PR code never touches home machines |
| iOS builds and native debugging | Mac | Only macOS runs Xcode |
| Coding agents | Mac (separate `agent` user), later an ephemeral VM on the server | Isolated from personal accounts and data |
| Local models (Ollama) | Mac | Unified memory; GPU passthrough on the server is optional later |
| Monitoring (Prometheus, Grafana, OTel Collector) | Server, personal tier | Always on, close to what it watches |
| Backups (restic repository, Neon dumps) | Server or Mac, plus B2 off-site | 3-2-1: two local copies, one off-site |
| Kubernetes learning (k3s) | Server, experimental tier | Practice only; no existing app is moved onto it |
| Terraform experiments | Server (Proxmox provider), personal cloud accounts | Free locally; paid cloud only with approval |
| Daily editing and browsing | Workstation | Already set up; reaches the rest over Tailscale |

## Tiers

| Tier | Examples | Can reach | Rules |
|---|---|---|---|
| **Production** | Intake Grid on Render/Neon | Only its own cloud services | Changes go through PRs and CI. No dependency on the home lab. Secrets live in the provider, not at home |
| **Personal** | Backups, monitoring, home automation, password-manager CLI on the Mac | Personal tier and the internet | Stable; changed through Ansible/Compose from this repo; backed up |
| **Experimental** | k3s, Terraform labs, throwaway VMs | Experimental tier and the internet only | Disposable. Never holds personal data or production secrets. Can be wiped at any time |
| **Agents** | Agent sandboxes | GitHub, model APIs, package registries | Least privilege, no personal data, no production secrets; one job per sandbox |

Separation is enforced in three places: separate Proxmox VMs or containers per tier, Tailscale ACL tags
([security/tailscale-acl.example.hujson](../security/tailscale-acl.example.hujson)), and separate credentials per tier
([security/permissions.md](../security/permissions.md)). A VLAN per tier comes later, when a managed switch earns its place
([networking.md](networking.md)).

## Growth path

The repo is staged so each stage stands alone ([roadmap.md](roadmap.md)):

1. **No hardware yet:** this repo, CI checks, account hardening, Tailscale on the phone and workstation.
2. **Mac arrives:** `mac/bootstrap.sh`, Xcode, the `agent` user, the Neon backup job.
3. **Server arrives:** Proxmox, one Ubuntu VM per tier from the cloud-init template, Ansible baseline, monitoring and backups.
4. **Lab work:** k3s, Terraform against Proxmox, agent VMs. Pursued for learning, at whatever pace suits.
5. **Only on a measured need:** VLANs, a second node, GPU passthrough, paid cloud, an agent orchestrator.
