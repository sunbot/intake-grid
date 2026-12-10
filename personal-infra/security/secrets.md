# Secrets

## Where secrets live

| Kind | Store | How it reaches the workload |
|---|---|---|
| Personal logins, recovery codes, signing keys | Password manager (1Password, Bitwarden or KeePassXC) | You |
| Production app config | The platform's secret store (Render env vars, GitHub Actions secrets) | Injected by the platform |
| Home-lab services | An env file next to the Compose file, mode 600, **not** in git (`.env` is ignored) | `env_file:` / `--env-file` |
| Scheduled jobs on the Mac | Keychain (`security find-generic-password`) or a mode-600 file in `~/.config` | The script reads it |
| Agent jobs | Passed into the sandbox per job as environment variables; never written to the clone | [../agents/sandbox/run-job.sh](../agents/sandbox/run-job.sh) |
| OpenTofu | `TF_VAR_*` environment variables at run time; state is local and ignored by git | Shell |

Every secret this repo needs has a `*.example` file showing its **name** with a placeholder value.

## Later: secrets in git, encrypted (optional, Stage 3+)

When there are enough home-lab services that env files get hard to track, use **SOPS + age** (both free, open source): commit encrypted `*.enc.yaml` files and decrypt them on the host with an age key that lives only there. It's much simpler than running Vault, which is a lot of infrastructure for one person.

## If a secret leaks

Follow the compromise runbook in [../docs/operations.md](../docs/operations.md): revoke first, then rotate, then clean history, then check logs.
