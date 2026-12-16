#!/usr/bin/env bash
# The one check every agent (and the owner) runs before merging to master. Same steps as CI, plus the browser tests.
#   bash nutriplan/scripts/gate.sh
# Needs: .NET SDK, Node 22+, a disposable local PostgreSQL (tests skip silently without one, and a skipped test is not a pass).
#   NUTRIPLAN_TEST_DB   connection string for the disposable test database (default below: the same throwaway one CI uses)
#   GATE_DOTNET_ARGS    extra arguments for `dotnet test`, e.g. "-p:RuntimeFrameworkVersion=10.0.15" on a machine whose
#                       .NET runtime is older than the floor pinned in NutriPlan.Api.csproj (CI and Render use a current one)
# Prints one result line per suite and "ALL SUITES PASSED" only if every suite passed; otherwise it shows why and exits 1.
set -uo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export NUTRIPLAN_TEST_DB="${NUTRIPLAN_TEST_DB:-Host=localhost;Username=nutriplan;Password=nutriplan;Database=postgres;Timeout=5}"
fail() { echo "GATE FAILED: $1"; exit 1; }

if command -v pg_isready >/dev/null 2>&1; then
  pg_isready -q || { command -v service >/dev/null 2>&1 && service postgresql start >/dev/null 2>&1; sleep 2; }
  pg_isready -q || fail "PostgreSQL is not running; the database tests would be skipped, which is not a pass"
fi

cd "$root/backend"
# DATABASE_URL must be empty so a real connection string in your shell can never be used by the tests.
out=$(DATABASE_URL= DATABASE_URL_UNPOOLED= dotnet test ${GATE_DOTNET_ARGS:-} 2>&1); rc=$?
echo "$out" | grep -E "Passed!|Failed!|Skipped!"
if [ $rc -ne 0 ] || echo "$out" | grep -q "Failed!"; then
  echo "$out" | grep -E "error |\[FAIL\]|Assert|Expected|Actual" | head -40
  fail "backend (build + tests)"
fi

# Reference-builder scripts (folder selection, finding 13). Python 3 only, no packages.
py=$(python3 -m unittest discover -s "$root/scripts/nutritional-intelligence" -p 'test_*.py' 2>&1) \
  || { echo "$py" | tail -20; fail "reference script tests"; }
echo "reference scripts: $(echo "$py" | grep -E '^Ran ')"

cd "$root/mobile"
[ -d node_modules ] || npm ci >/dev/null 2>&1 || fail "npm ci"
npx tsc --noEmit || fail "typecheck"
npm run lint >/dev/null 2>&1 || { npm run lint 2>&1 | tail -20; fail "lint"; }
# TAP output on every Node version: newer Node defaults to the "spec" reporter, which has no "# pass" summary lines.
export NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--test-reporter=tap"
unit=$(npm test 2>&1); echo "$unit" | grep -E "^# (pass|fail)"
echo "$unit" | grep -q "^# fail 0" || { echo "$unit" | grep -E "^not ok" | head; fail "app unit tests"; }
npm run e2e:build >/dev/null 2>&1 || fail "browser-test web build (npm run e2e:build)"
e2e=$(npm run e2e 2>&1); echo "$e2e" | grep -E "^# (pass|fail)"
echo "$e2e" | grep -q "^# fail 0" || { echo "$e2e" | grep -E "^not ok" | head; fail "browser tests"; }

echo "ALL SUITES PASSED"
