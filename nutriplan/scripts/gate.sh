#!/usr/bin/env bash
# Shared pre-merge gate. Requires Node 22+, .NET SDK, Python 3, disposable PostgreSQL
# and Playwright (see mobile/e2e/README.md). Never point at production.
# GATE_DOTNET_ARGS: extra whitespace-separated dotnet test flags (e.g. runtime override).
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export NUTRIPLAN_TEST_DB="${NUTRIPLAN_TEST_DB:-Host=localhost;Username=nutriplan;Password=nutriplan;Database=postgres;Timeout=5}"
unset DATABASE_URL DATABASE_URL_UNPOOLED NUTRIPLAN_AUDIT_DB
fail() { echo "GATE FAILED: $1" >&2; exit 1; }

# The backend result verifier requires real passing DB and API isolation tests even
# if pg_isready is missing or the configured disposable DB isn't reachable.
args=()
read -r -a args <<< "${GATE_DOTNET_ARGS:-}" || true
bash "$root/scripts/test-backend.sh" "${args[@]}" || fail "backend build + tests"
python3 -m unittest discover -s "$root/scripts" -p 'test_gate*.py' || fail "gate verifier tests"
python3 -m unittest discover -s "$root/scripts/nutritional-intelligence" -p 'test_*.py' || fail "reference script tests"

cd "$root/backend"
dotnet tool restore || fail "dotnet tools"
ConnectionStrings__NutriPlan="$NUTRIPLAN_TEST_DB" dotnet ef migrations has-pending-model-changes --project src/NutriPlan.Infrastructure --startup-project src/NutriPlan.Api || fail "database model/migrations"

cd "$root/mobile"
[ -d node_modules ] || npm ci || fail "npm ci"
npm run typecheck || fail "typecheck"
npm run lint || fail "lint"
bash "$root/scripts/run-tap.sh" npm test || fail "app unit tests"
npx expo export --platform web || fail "production web export"
npm run e2e:build || fail "browser-test web build"
bash "$root/scripts/run-tap.sh" npm run e2e || fail "browser tests"

echo "ALL REQUIRED SUITES PASSED (two opt-in audit tests may be skipped; device checks separate)"
