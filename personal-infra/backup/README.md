# Backup and recovery

Rule: **3-2-1**. Three copies, on two kinds of storage, one off-site. And a backup only counts once it has been restored.

| What | Tool | Where | When | Script |
|---|---|---|---|---|
| Intake Grid database (Neon) | `pg_dump` with a read-only role | Mac (or `svc-personal`), then off-site with restic | Nightly | [neon-backup.sh](neon-backup.sh) + Mac launchd job ([../mac/launchd](../mac/launchd/)) |
| Mac home folder | Time Machine | External SSD | Hourly | macOS settings |
| Mac and Linux hosts (selected folders) | restic (BSD-2, encrypted, deduplicated) | Server's backup disk, then Backblaze B2 | Nightly | [restic-backup.sh](restic-backup.sh) |
| Proxmox VMs | Proxmox Backup Server, or `vzdump` | Server's second disk | Nightly (personal tier), weekly (lab) | Proxmox UI |
| Code | GitHub | — | Every push | — |
| Signing keys (Android keystore, Apple certificates) | Password manager attachment | Password manager | When created | — |

Lab VMs aren't backed up beyond a weekly snapshot: they're rebuilt from this repo.

## restic setup (Stage 2)

```bash
cp restic.env.example ~/.config/restic/home.env    # outside the repo; fill in from your password manager
chmod 600 ~/.config/restic/home.env
./restic-backup.sh --env ~/.config/restic/home.env init      # once per repository
./restic-backup.sh --env ~/.config/restic/home.env --check   # shows what would be backed up; changes nothing
./restic-backup.sh --env ~/.config/restic/home.env           # backup, then prune by the retention policy
```

Off-site to B2 costs money (a few dollars a month at this size) and needs your approval first.

## Restore drills

Once a quarter, pick one and record the date here:

| Drill | How | Last done |
|---|---|---|
| Neon dump → local Postgres | `pg_restore --no-owner -d postgresql://localhost/restore_test <dump>`; count rows in a few tables | never |
| A file from restic | `restic restore latest --target /tmp/restore --include <path>` | never |
| A whole VM from Proxmox backup | Restore to a new VM id, boot it, check, delete it | never |
| A file from Time Machine | Finder → Enter Time Machine | never |
