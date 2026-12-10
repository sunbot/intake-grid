#!/usr/bin/env bash
# Run one agent job in a fresh, disposable container.
#
#   ./run-job.sh [--dry-run] <job-clone> [command...]
#
# <job-clone> is a fresh `git clone` for this job (not a git worktree: a worktree's .git points back into the main
# repository, which is deliberately not mounted). Only <job-clone> is mounted (at /work). The container runs as non-root with a read-only root filesystem, no added
# capabilities, CPU/memory/PID limits, and is removed when it exits. Credentials are read from the macOS keychain (or
# environment variables on Linux) at run time and passed as environment variables; nothing is written to disk.
set -euo pipefail

DRY_RUN=0
if [ "${1:-}" = "--dry-run" ]; then DRY_RUN=1; shift; fi
WORKTREE="${1:?usage: run-job.sh [--dry-run] <job-clone> [command...]}"; shift || true
IMAGE="${AGENT_IMAGE:-agent-sandbox:local}"

[ -d "$WORKTREE/.git" ] || { echo "Not a standalone git clone: $WORKTREE (worktrees aren't supported; clone the repo for the job)" >&2; exit 2; }
WORKTREE="$(cd "$WORKTREE" && pwd)"
case "$WORKTREE" in
  "$HOME"|"$HOME/") echo "Refusing to mount your whole home directory." >&2; exit 2 ;;
esac

secret() { # name in keychain (macOS) or environment variable (Linux)
  local name="$1" env="$2"
  if [ -n "${!env:-}" ]; then printf '%s' "${!env}"
  elif command -v security >/dev/null 2>&1; then security find-generic-password -s "$name" -w 2>/dev/null || true
  fi
}

# shellcheck disable=SC2054  # commas belong to --tmpfs/--mount values
ARGS=(run --rm --init
  --user 10001:10001
  --read-only --tmpfs /tmp:rw,size=1g --tmpfs /home/agent/.cache:rw,size=2g --tmpfs /home/agent/.npm:rw,size=1g
  --cap-drop ALL --security-opt no-new-privileges
  --cpus "${AGENT_CPUS:-2}" --memory "${AGENT_MEMORY:-6g}" --pids-limit 512
  --mount "type=bind,src=$WORKTREE,dst=/work"
  --env GH_TOKEN --env ANTHROPIC_API_KEY
  "$IMAGE")
[ $# -gt 0 ] && ARGS+=("$*")

if [ $DRY_RUN = 1 ]; then
  printf 'docker'; printf ' %q' "${ARGS[@]}"; printf '\n'
  echo "(dry run: nothing started; secrets are not shown)"
  exit 0
fi

GH_TOKEN="$(secret agent-github-token AGENT_GH_TOKEN)"
ANTHROPIC_API_KEY="$(secret agent-anthropic-key AGENT_ANTHROPIC_API_KEY)"
export GH_TOKEN ANTHROPIC_API_KEY
[ -n "$GH_TOKEN" ] || echo "warning: no agent GitHub token found; the job can't push or open PRs" >&2
exec docker "${ARGS[@]}"
