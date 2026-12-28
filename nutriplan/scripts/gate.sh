#!/usr/bin/env bash
# Shared pre-merge gate. Requires Node 22+, .NET SDK, Python 3, disposable PostgreSQL
# and Playwright (see mobile/e2e/README.md). Never point at production.
# GATE_DOTNET_ARGS: extra whitespace-separated dotnet test flags (e.g. runtime override).
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export NUTRIPLAN_TEST_DB="${NUTRIPLAN_TEST_DB:-Host=localhost;Username=nutriplan;Password=nutriplan;Database=postgres;Timeout=5}"
unset DATABASE_URL DATABASE_URL_UNPOOLED NUTRIPLAN_AUDIT_DB
fail() { echo "GATE FAILED: $1" >&2; exit 1; }

# A clear message when the disposable database is down (the result check below would also fail, less readably).
if command -v pg_isready >/dev/null 2>&1; then
  pg_isready -q || { command -v service >/dev/null 2>&1 && service postgresql start >/dev/null 2>&1; sleep 2; }
  pg_isready -q || fail "PostgreSQL is not running; the database and owner-isolation tests can't run"
fi

# The backend result verifier requires real passing DB and API isolation tests even
# if pg_isready is missing or the configured disposable DB isn't reachable.
args=()
read -r -a args <<< "${GATE_DOTNET_ARGS:-}" || true
# Bash 3.2 treats an empty array as unset under nounset.
bash "$root/scripts/test-backend.sh" ${args[@]+"${args[@]}"} || fail "backend build + tests"
python3 -m unittest discover -s "$root/scripts" -p 'test_gate*.py' || fail "gate verifier tests"
python3 -m unittest discover -s "$root/scripts/nutritional-intelligence" -p 'test_*.py' || fail "reference script tests"

cd "$root/backend"
# `dotnet ef` can't take GATE_DOTNET_ARGS: with a runtime override the Api project won't restore, so the check is left to
# CI's "Check the database model matches the migrations" step, and the gate says so.
if [ -n "${GATE_DOTNET_ARGS:-}" ]; then
  echo "NOTE: database model/migrations check not run locally (runtime override in use); CI runs it"
else
  dotnet tool restore || fail "dotnet tools"
  ConnectionStrings__NutriPlan="$NUTRIPLAN_TEST_DB" dotnet ef migrations has-pending-model-changes --project src/NutriPlan.Infrastructure --startup-project src/NutriPlan.Api || fail "database model/migrations"
fi

cd "$root/mobile"
[ -d node_modules ] || npm ci || fail "npm ci"
npm run typecheck || fail "typecheck"
npm run lint || fail "lint"
bash "$root/scripts/run-tap.sh" npm test || fail "app unit tests"
npx expo export --platform web || fail "production web export"
npm run e2e:build || fail "browser-test web build"
bash "$root/scripts/run-tap.sh" npm run e2e || fail "browser tests"

echo "ALL REQUIRED SUITES PASSED (two opt-in audit tests may be skipped; device checks separate)"
