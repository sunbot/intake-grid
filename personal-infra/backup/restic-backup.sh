#!/usr/bin/env bash
# restic backup with retention. Settings and secrets come from an env file kept outside the repo.
#
#   restic-backup.sh --env FILE           # back up, then forget/prune by the retention policy
#   restic-backup.sh --env FILE --check   # dry run: list what would be backed up; changes nothing
#   restic-backup.sh --env FILE init      # create the repository (once)
#   restic-backup.sh --env FILE verify    # check repository integrity (reads 5% of the data)
set -euo pipefail

ENV_FILE=""; MODE=backup
while [ $# -gt 0 ]; do
  case "$1" in
    --env) ENV_FILE="${2:?--env needs a file}"; shift 2 ;;
    --check) MODE=check; shift ;;
    init|verify) MODE="$1"; shift ;;
    -h|--help) sed -n '2,8p' "$0"; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
done
[ -n "$ENV_FILE" ] || { echo "Give --env FILE (see restic.env.example)." >&2; exit 2; }
[ -r "$ENV_FILE" ] || { echo "Can't read $ENV_FILE" >&2; exit 2; }
case "$(stat -c %a "$ENV_FILE" 2>/dev/null || stat -f %Lp "$ENV_FILE")" in
  600|400) ;;
  *) echo "warning: $ENV_FILE should be mode 600 (it holds the repository password)" >&2 ;;
esac
command -v restic >/dev/null || { echo "restic isn't installed (apt install restic / brew install restic)." >&2; exit 1; }

set -a
# shellcheck disable=SC1090
. "$ENV_FILE"
set +a
: "${RESTIC_REPOSITORY:?set in $ENV_FILE}" "${RESTIC_PASSWORD:?set in $ENV_FILE}" "${BACKUP_PATHS:?set in $ENV_FILE}"

read -r -a PATHS <<< "$BACKUP_PATHS"
EXCLUDES=()
for e in ${BACKUP_EXCLUDES:-}; do EXCLUDES+=(--exclude "$e"); done
TAG="host:$(hostname -s)"

case "$MODE" in
  init)   restic init ;;
  verify) restic check --read-data-subset=5% ;;
  check)  restic backup --dry-run --verbose --tag "$TAG" "${EXCLUDES[@]}" "${PATHS[@]}" ;;
  backup)
    restic backup --tag "$TAG" --one-file-system "${EXCLUDES[@]}" "${PATHS[@]}"
    restic forget --tag "$TAG" --prune \
      --keep-daily "${KEEP_DAILY:-7}" --keep-weekly "${KEEP_WEEKLY:-4}" --keep-monthly "${KEEP_MONTHLY:-12}"
    ;;
esac
