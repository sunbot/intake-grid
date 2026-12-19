#!/usr/bin/env bash
# Run the actual four test projects and reject missing/unexpectedly skipped results.
# GATE_RESULTS_DIR can be set for artifact retention; the run creates a fresh subdirectory.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export NUTRIPLAN_TEST_DB="${NUTRIPLAN_TEST_DB:-Host=localhost;Username=nutriplan;Password=nutriplan;Database=postgres;Timeout=5}"
# Never inherit a production database or opt-in USDA audit connection.
unset DATABASE_URL DATABASE_URL_UNPOOLED NUTRIPLAN_AUDIT_DB
if [ -n "${GATE_RESULTS_DIR:-}" ]; then
  mkdir -p "$GATE_RESULTS_DIR"
  results="$(mktemp -d "$GATE_RESULTS_DIR/run.XXXXXX")"
else
  results="$(mktemp -d)"
  trap 'rm -rf "$results"' EXIT
fi
cd "$root/backend"
for suite in Domain Application Infrastructure Api; do
  project="tests/NutriPlan.$suite.Tests/NutriPlan.$suite.Tests.csproj"
  mkdir -p "$results/$suite"
  dotnet test "$project" "$@" --logger "trx;LogFileName=results.trx" --results-directory "$results/$suite"
  python3 "$root/scripts/check_gate_results.py" "$results/$suite/results.trx" "$suite"
done
