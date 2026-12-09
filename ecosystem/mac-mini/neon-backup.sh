#!/usr/bin/env bash
# Nightly logical backup of the Intake Grid production database (Neon) to this Mac.
# Read-only against production (pg_dump). The connection string comes from the macOS login keychain, never a file:
#   security add-generic-password -a "$USER" -s intake-grid-neon-readonly -w 'postgresql://…'
# Use a READ-ONLY Neon role for this (Neon console → Roles; GRANT pg_read_all_data). Not the app's owner role.
# Needs pg_dump >= the server's major version (Neon project is PG 18): `brew install libpq`.
set -euo pipefail

DEST="${BACKUP_DIR:-$HOME/Backups/intake-grid}"
KEEP_DAYS="${KEEP_DAYS:-30}"
PG_DUMP="${PG_DUMP:-/opt/homebrew/opt/libpq/bin/pg_dump}"

mkdir -p "$DEST"; chmod 700 "$DEST"
url="$(security find-generic-password -a "$USER" -s intake-grid-neon-readonly -w)" \
  || { echo "keychain item intake-grid-neon-readonly not found" >&2; exit 1; }

out="$DEST/intake-grid-$(date +%Y%m%d-%H%M%S).dump"
"$PG_DUMP" --format=custom --no-owner --no-privileges --file="$out.partial" "$url"
mv "$out.partial" "$out"; chmod 600 "$out"
"$(dirname "$PG_DUMP")/pg_restore" --list "$out" >/dev/null   # proves the archive is readable
echo "$(date -Iseconds) ok $(du -h "$out" | cut -f1) $out"

find "$DEST" -name 'intake-grid-*.dump' -mtime +"$KEEP_DAYS" -delete
