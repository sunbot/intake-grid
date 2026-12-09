# Phase 5 — Mac mini bootstrap (Apple Silicon)

The Mac mini is your always-on development box, automation host, and backup target. Set it up in this order.
Steps marked **(you)** need a person: a sign-in, a licence, or a security permission.

## 1. macOS basics (you)
1. Update macOS. Turn on FileVault. Set a firmware/login password.
2. Create two accounts: **your admin user** (daily use) and a **standard user `agent`** for unattended agent runs. The `agent`
   user never gets your Apple ID, browser profiles, password manager, or SSH keys.
3. Energy: prevent sleep, and start after a power failure (the script reports the `pmset` command).
   Note: with FileVault on, a reboot waits at the unlock screen until someone logs in. Either accept that or use a UPS.
4. Sharing: enable Remote Login (SSH) only if you need it. Prefer Tailscale SSH (step 3).

## 2. Run the bootstrap (automated)
```bash
git clone https://github.com/sunbot/<repo-holding-this-folder>.git ~/dev/ecosystem   # wherever these files end up
cd ~/dev/ecosystem/mac-mini
./bootstrap.sh --check            # see what's there; changes nothing
./bootstrap.sh                    # core: CLT, Homebrew, git, gh, jq, ripgrep, gitleaks, fnm + Node 22, Claude Code
./bootstrap.sh dotnet postgres containers tailscale    # what Intake Grid + agents need on this box
```
Re-run it as often as you like. It skips what's installed and ends with a summary of failures and manual steps.
It exits non-zero if anything failed or is missing.

| Module | Installs | Install now? |
|---|---|---|
| core | Xcode CLT, Homebrew, git, gh, jq, ripgrep, gitleaks, fnm, Node 22, Claude Code | **Yes** |
| `dotnet` | .NET SDK (current; Intake Grid targets .NET 10) | **Yes** (Intake Grid backend) |
| `postgres` | PostgreSQL 16 server (test DBs, matching CI) + `libpq` client tools (for backups of Neon PG 18) | **Yes** |
| `containers` | Colima + docker CLI + compose (free, headless; no Docker Desktop licence questions) | Yes, if you want to build the Docker image locally |
| `tailscale` | Tailscale (headless formula) | **Yes**, for remote access from the laptop and phones |
| `mobile` | watchman, CocoaPods; checks for Xcode.app | When you start iOS work. Xcode itself is a manual App Store install |
| `android` | JDK 17 (Zulu), Android command-line tools | When you build APKs locally. CI already builds them |
| `ollama` | Ollama | Optional. Only for local-model experiments (16 GB+ RAM recommended) |

**Not tested on a Mac yet.** I wrote the script in a Linux session. It passes `bash -n` and `shellcheck`, but Homebrew's
package index wasn't reachable from that session, so cask and formula names (`claude-code`, `dotnet-sdk`, `zulu@17`,
`android-commandlinetools`) are unconfirmed. Run `--check` first on the Mac. If one name has changed, the summary lists it as failed
and the rest still installs.

## 3. Manual sign-ins (you, once)
```bash
gh auth login                 # your account, for your own use
claude                        # sign in to Claude Code
sudo brew services start tailscale && sudo tailscale up --ssh
```
For the `agent` user: sign in to `gh` with a **fine-grained token limited to the agent repos** (see
[04-agent-workflow.md](../04-agent-workflow.md)), not your personal login. Its Claude Code sign-in should have a spend limit set.

## 4. Scheduled jobs with launchd
Use a **LaunchAgent** (`~/Library/LaunchAgents`, runs as your user, can read your keychain) for personal jobs, and a
LaunchAgent under the `agent` user for agent jobs. Avoid cron, because it is deprecated on macOS and loses jobs while asleep.

Included example: **nightly Neon backup** of Intake Grid.
1. In Neon, create a read-only role (`GRANT pg_read_all_data`). Put its connection string in the keychain:
   `security add-generic-password -a "$USER" -s intake-grid-neon-readonly -w 'postgresql://…'`
2. Edit `launchd/com.user.intake-grid-backup.plist` (replace `YOUR_USER`), copy it to `~/Library/LaunchAgents/`, then
   `launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.user.intake-grid-backup.plist`.
3. Test with `launchctl kickstart gui/$(id -u)/com.user.intake-grid-backup` and check `~/Library/Logs/intake-grid-backup.log`.
4. Restore drill (do it once): `pg_restore --no-owner -d postgresql://localhost/restore_test <file>.dump`.

This takes Neon's free 6-hour recovery window up to 30 days of nightly copies, at no cost.

## 5. Devices
- **iPhone 16e:** Developer Mode on, paired in Xcode. Expo Go works for JS-only testing. Native builds need Xcode plus an Apple Developer
  account ($99/yr, only once you distribute via TestFlight or the App Store).
- **Android phone:** USB debugging on, or install the APK from GitHub Releases as today.
- **Windows laptop:** Git, GitHub CLI, Node 22 (fnm or nvm-windows), .NET SDK, VS Code, and Tailscale to reach the Mac mini. Point clones at
  `intake-grid` after the migration.
