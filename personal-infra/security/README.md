# Security

| File | What it covers |
|---|---|
| [threat-model.md](threat-model.md) | What's worth protecting, from whom, and the controls that matter most |
| [permissions.md](permissions.md) | Every account and token: who holds it, its scope, where it lives, when it's reviewed |
| [secrets.md](secrets.md) | Where secrets live and how they reach machines and agents |
| [tailscale-acl.example.hujson](tailscale-acl.example.hujson) | Tailnet access policy by tag (paste into the Tailscale admin console) |
| [gitleaks.toml](gitleaks.toml) | Secret-scanning rules for this repo |

Agent-specific rules are in [../agents/policies](../agents/policies/).

## Rules that are never relaxed

1. No secret, personal data or production credential in any repository. Examples use placeholders.
2. Production (public apps) stays on managed cloud. The home lab is never on the path of a production request.
3. Nothing listens on the public internet from home. Remote access is Tailscale only; no router port forwards.
4. Untrusted code (public PRs, unknown repos, downloaded binaries) never runs on persistent self-hosted machines.
5. Agents get the least access that does the job, run in throwaway sandboxes, and need a person's approval for anything in [../agents/policies/approval.md](../agents/policies/approval.md).
6. No employer accounts, devices, networks or cloud credits are used for personal projects ([ADR 0005](../docs/decisions/0005-no-employer-resources.md)).
