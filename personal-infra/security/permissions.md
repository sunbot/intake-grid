# Accounts, tokens and permissions

Fill in the "where it lives" column with the **name** of the password-manager entry or platform secret, never the value. Review every row once a quarter: delete what isn't used, shorten what's too broad, rotate what's old.

| Credential | Held by | Scope | Lives in | Expires | Last reviewed |
|---|---|---|---|---|---|
| GitHub account | You | Everything you own | Password manager + passkey | — | |
| GitHub fine-grained token for agents | Agent sandbox jobs | One repo; Contents RW, Pull requests RW, Issues RW. **No** Administration, Secrets, Workflows | Password manager; passed per job | 30–90 days | |
| GitHub Actions `GITHUB_TOKEN` | CI | `permissions:` block per workflow; default `contents: read` | GitHub | Per run | |
| Neon owner role | You | Production database | Password manager | — | |
| Neon app role | Render API service | The app's tables | Render env var | Rotate yearly | |
| Neon read-only backup role | Backup job | `SELECT` only | Mac Keychain / `svc-personal` env file | Rotate yearly | |
| Render API key | You only (deploys are via GitHub) | Account | Password manager | — | |
| Google OAuth client secret | Render API service | Sign-in | Render env var | — | |
| Android signing keystore + passwords | Release workflow | App signing | GitHub Actions secret + password manager attachment | — | |
| Apple Developer account | You (Stage 3) | App Store Connect | Password manager + 2FA | — | |
| Anthropic / AI API keys | Agent jobs | Spend-limited workspace key | Password manager; passed per job | Set a monthly spend limit | |
| Tailscale account | You | Tailnet admin | Password manager + passkey | — | |
| Tailscale auth keys | New VMs joining the tailnet | One-off, pre-tagged, 1-day expiry | Generated when needed; never saved | 1 day | |
| Proxmox `root@pam` | You | Hypervisor | Password manager | — | |
| Proxmox API token `tofu@pve!lab` | OpenTofu | `lab` and `experimental` pools only (PVEVMAdmin on those pools, PVEDatastoreUser) | Password manager; `TF_VAR_` at run time | Review yearly | |
| restic repository password | Backup jobs | Backup encryption | Password manager + env file (mode 600) | Never (losing it loses the backups) | |
| Backblaze B2 application key | restic | One bucket | Password manager + env file | Review yearly | |

## Principles

- **One credential, one purpose.** Don't reuse the agent token for CI or your own laptop.
- **Expiry by default** for anything an agent or automation holds.
- **Separate accounts for separate tiers** where the provider makes it cheap (a Neon project per tier; a Proxmox pool per tier).
- **No employer identities.** Personal GitHub, personal email, personal cloud accounts only ([ADR 0005](../docs/decisions/0005-no-employer-resources.md)).
