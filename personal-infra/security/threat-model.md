# Threat model

A light model for one person's projects. Revisit it when a stage of [the roadmap](../docs/roadmap.md) finishes, or when something public is added.

## What's worth protecting (most to least)

1. **Users' data in production** (Intake Grid diaries in Neon). Health-adjacent; losing or leaking it is the worst outcome.
2. **Credentials that reach production**: Neon, Render, GitHub (push to default branches), Google OAuth client, signing keys.
3. **Personal data on the Mac** (password manager, email, documents).
4. **The home network** and devices on it.
5. **Lab and experimental machines**: cheap to rebuild, low value.

## Who or what could cause harm

| Source | Example | Likelihood |
|---|---|---|
| Accidental leak | A token committed to a repo, pasted into a chat, printed in CI logs | **High**: the most common real-world cause |
| An AI agent doing more than intended | Deletes a branch, pushes to main, runs a migration, reads secrets from the environment | Medium |
| A malicious dependency or PR | A compromised npm package; a public PR whose CI step exfiltrates secrets | Medium |
| Opportunistic internet scanning | Exposed SSH, Proxmox UI or database | Low if nothing is exposed; high otherwise |
| Lost or stolen device | Laptop or phone | Low–medium |
| A targeted attacker | — | Low for a personal project |

## Controls, by what they stop

| Control | Stops | Where |
|---|---|---|
| Secret scanning (GitHub push protection + gitleaks in CI) | Accidental leaks | GitHub settings; [scripts/check.sh](../scripts/check.sh) |
| Secrets only in a password manager and platform secret stores | Leaks; lost device | [secrets.md](secrets.md) |
| Fine-grained, per-repo, expiring tokens | Blast radius of any leak | [permissions.md](permissions.md) |
| Agents in throwaway containers, no host mounts, approval list | Agent overreach | [../agents](../agents/) |
| Branch protection + required checks on production repos | Agent or human pushing broken or hostile code | GitHub settings |
| Hosted runners only for public repos; self-hosted runners only for private repos you own | Malicious PRs on your hardware | [ADR 0004](../docs/decisions/0004-no-untrusted-code-on-self-hosted-runners.md) |
| No port forwards; Tailscale ACLs by tag | Internet scanning; lateral movement from a compromised lab VM | [tailscale-acl.example.hujson](tailscale-acl.example.hujson) |
| Production on managed cloud, separate from the lab | A compromised lab reaching user data | [ADR 0003](../docs/decisions/0003-production-stays-in-the-cloud.md) |
| Backups with tested restores | Data loss, ransomware, bad migrations | [../backup](../backup/) |
| FileVault, screen lock, Find My | Lost device | Mac settings |
| Hardware security key or passkeys on GitHub, Google, Neon, Render, password manager | Phishing, account takeover | Each provider |

## Accepted risks (for now)

- The home server is one machine: a hardware failure takes the lab down for days. Fine, because nothing production runs there.
- Lab VMs share a hypervisor. A hypervisor escape is out of scope for a home lab.
- Neon and Render free tiers have no SLA. Accepted for a personal app; revisit if it gets real users.
