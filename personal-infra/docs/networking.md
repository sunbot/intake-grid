# Networking

The home network stays closed: **no router port forwards**. Everything reaches everything else over Tailscale (WireGuard),
which needs no inbound ports and works from the phone.

## Now: Tailscale tailnet

| Item | Setting |
|---|---|
| Plan | Tailscale Personal (free, non-commercial use) |
| Names | MagicDNS on. Hosts named by role, not by owner: `mac`, `pve` (Proxmox), `svc-personal`, `lab-01`, `agent-01`, `workstation` |
| Tags | `tag:personal`, `tag:lab`, `tag:agent`, `tag:server`. Servers use tags (not your user identity), with key expiry handled by tagging |
| Access policy | [security/tailscale-acl.example.hujson](../security/tailscale-acl.example.hujson): your devices reach everything; tiers can't reach each other except monitoring and backups into the personal tier |
| SSH | Tailscale SSH on Linux hosts, or OpenSSH bound to the tailnet with keys only. Password login off |
| Exit node / subnet router | Off by default. A subnet router on the server only when a device can't run Tailscale (a printer, a smart plug) |
| Public demos | Tailscale Funnel or Cloudflare Tunnel, short-lived, never for production ([ADR 0003](decisions/0003-production-stays-in-the-cloud.md)) |

## LAN addressing (plan; adjust to your router)

| Range | Use |
|---|---|
| Router's DHCP pool | Phones, laptops, the workstation |
| A fixed block outside the pool (for example `.10–.49`) | Proxmox host, Mac (DHCP reservation) |
| A second fixed block (for example `.50–.99`) | Proxmox VMs with static addresses |

Record the real values in a private note, not here.

## Later: VLANs (Stage 4, only on need)

When tailnet ACLs aren't enough (IoT devices you don't trust, a lab that runs its own DHCP), add a managed switch and an
OPNsense VM on Proxmox:

| VLAN | Tier |
|---|---|
| 10 | trusted (your devices) |
| 20 | personal services |
| 30 | lab |
| 40 | agents |
| 50 | IoT |

Proxmox supports VLAN-aware bridges, so VMs can move between VLANs without rewiring.

## DNS

- Inside the tailnet: MagicDNS.
- Optional later: a personal domain with DNS at Cloudflare (free) for public demos, and an internal subdomain served by a
  local resolver (AdGuard Home or Pi-hole) in the personal tier.
