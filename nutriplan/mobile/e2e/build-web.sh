#!/usr/bin/env bash
# Never deploy dist-e2e. Most tests use a temporary gate bypass with mocked API responses.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist-e2e
(
  GATE=src/auth/AuthGate.tsx
  cp "$GATE" "$GATE.e2e-orig"
  trap 'mv -f "$GATE.e2e-orig" "$GATE"' EXIT
  sed -i 's/^  const { state } = useAuth();/  if (children) return <>{children}<\/>;\n  const { state } = useAuth();/' "$GATE"
  grep -q "if (children) return" "$GATE" || { echo "AuthGate.tsx changed shape: update e2e/build-web.sh" >&2; exit 1; }
  npx expo export --platform web --output-dir dist-e2e
)

# Registration tests run the restored gate and the Firebase SDK with a local test identity.
EXPO_NO_DOTENV=1 EXPO_PUBLIC_API_URL='' EXPO_PUBLIC_FIREBASE_API_KEY=test \
  EXPO_PUBLIC_FIREBASE_PROJECT_ID=local-test EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=example.invalid \
  EXPO_PUBLIC_FIREBASE_APP_ID=local-app npx expo export --platform web --output-dir dist-e2e/auth
