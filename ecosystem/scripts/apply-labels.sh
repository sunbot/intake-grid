#!/usr/bin/env bash
# Create or update the standard labels in one or more repos. Idempotent; never deletes labels.
# Usage: scripts/apply-labels.sh owner/repo [owner/repo ...]
# Needs: gh (authenticated), jq.
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
labels="$here/../templates/labels.json"

[ $# -ge 1 ] || { echo "usage: $0 owner/repo [...]" >&2; exit 2; }
command -v gh >/dev/null || { echo "gh not found" >&2; exit 1; }
command -v jq >/dev/null || { echo "jq not found" >&2; exit 1; }

for repo in "$@"; do
  echo "== $repo"
  jq -c '.[]' "$labels" | while read -r l; do
    name=$(jq -r .name <<<"$l"); color=$(jq -r .color <<<"$l"); desc=$(jq -r .description <<<"$l")
    enc=$(jq -rn --arg n "$name" '$n|@uri')
    if gh api "repos/$repo/labels/$enc" >/dev/null 2>&1; then
      gh api -X PATCH "repos/$repo/labels/$enc" -f color="$color" -f description="$desc" >/dev/null && echo "  updated $name"
    else
      gh api -X POST "repos/$repo/labels" -f name="$name" -f color="$color" -f description="$desc" >/dev/null && echo "  created $name"
    fi
  done
done
