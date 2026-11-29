#!/usr/bin/env bash
# Runs every quality gate in order; stops at the first failure.
set -euo pipefail
cd "$(dirname "$0")/.."

echo "==> format:check"; npm run format:check
echo "==> lint";         npm run lint
echo "==> typecheck";    npm run typecheck
echo "==> test";         npm run test
echo "==> build";        npm run build
echo "All checks passed."
