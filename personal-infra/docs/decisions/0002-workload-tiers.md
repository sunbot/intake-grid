# 0002. Separate personal, experimental, agent and production workloads

- Status: accepted
- Date: 2026-12-10
- Decider: owner

## Context
The same few machines will hold backups and personal automation (must stay up, hold private data), lab experiments
(meant to break), agent runs (execute model-written code) and production apps (serve users). Mixed together, a lab mistake
or a misbehaving agent can reach personal data or production credentials.

## Decision
Four tiers, each in its own VMs, containers or cloud accounts, with its own credentials and Tailscale tag:

| Tier | Where | Holds personal data | Holds production secrets |
|---|---|---|---|
| production | managed cloud (Render, Neon, stores) | user data only, in the provider | in the provider and CI only |
| personal | `svc-*` VMs, the Mac's main user | yes | no |
| experimental | `lab-*` VMs, k3s | no | no |
| agents | `agent` Mac user, `agent-*` sandboxes | no | no |

Traffic between tiers is denied by default in the Tailscale policy, except monitoring scrapes and backups into the personal tier.

## Consequences
- A lab VM can be wiped at any time with no thought for what's on it.
- Some duplication (two Postgres containers, say) is accepted as the price of separation.
- Reversal is cheap: the tiers are naming, tags and credentials, not hardware.

## Alternatives considered
- One big Docker host for everything: simplest, but one compromised container sees the rest.
- VLANs from day one: stronger, but needs a managed switch and a firewall to learn first. Planned for Stage 4.
