#!/usr/bin/env bash
# Execute a Node test command; require real passing tests, no failure, skip or todo.
set -uo pipefail
export NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--test-reporter=tap"
log="$(mktemp)" || exit 1
trap 'rm -f "$log"' EXIT
"$@" >"$log" 2>&1
rc=$?
grep -E '^# (tests|pass|fail|skipped|todo) ' "$log" || true
if [ "$rc" -ne 0 ] || ! grep -Eq '^# pass [1-9][0-9]*$' "$log" ||
   ! grep -Eq '^# fail 0$' "$log" || ! grep -Eq '^# skipped 0$' "$log" ||
   ! grep -Eq '^# todo 0$' "$log"; then
  tail -80 "$log"
  echo "GATE FAILED: test command failed, skipped/todo tests, or missing passing test results" >&2
  exit 1
fi
