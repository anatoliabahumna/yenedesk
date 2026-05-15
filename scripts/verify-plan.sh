#!/usr/bin/env bash
# verify-plan.sh — full plan-level verification suite
#
# Runs every check that gates "plan complete" per IMPLEMENTATION_PLAN.md §1.
# Exits 0 only when every check passes. Run from the repo root.
#
# Environment:
#   SKIP_DOCKER=1   skip the docker build steps (useful in sandboxes
#                   without docker daemon access)
#   SKIP_LINT=1     skip lint steps (only for emergencies)

set -euo pipefail

cd "$(dirname "$0")/.."

red()    { printf '\033[31m%s\033[0m\n' "$1"; }
green()  { printf '\033[32m%s\033[0m\n' "$1"; }
yellow() { printf '\033[33m%s\033[0m\n' "$1"; }

step() {
  printf '\n=== %s ===\n' "$1"
}

fail() {
  red "VERIFY FAILED: $1"
  exit 1
}

step "1. npm ci (clean install)"
npm ci || fail "npm ci failed"

step "2. npm test (all workspaces)"
npm test || fail "npm test failed"

step "3. npm audit (no critical, no high)"
npm audit --omit=dev --audit-level=high \
  || fail "npm audit found critical or high advisories"

if [ "${SKIP_LINT:-0}" != "1" ]; then
  step "4. backend lint"
  npm -w @yenedesk/backend run lint || fail "backend lint failed"

  step "5. frontend lint"
  npm -w @yenedesk/frontend run lint || fail "frontend lint failed"

  step "6. ops-dashboard lint"
  npm -w @yenedesk/ops-dashboard run lint || fail "ops-dashboard lint failed"
else
  yellow "Skipping lint steps (SKIP_LINT=1)"
fi

step "7. frontend build"
npm -w @yenedesk/frontend run build || fail "frontend build failed"

step "8. ops-dashboard build"
npm -w @yenedesk/ops-dashboard run build || fail "ops-dashboard build failed"

if [ "${SKIP_DOCKER:-0}" != "1" ]; then
  step "9. docker build backend"
  docker build -f Dockerfile.backend . -t yenedesk-backend:verify \
    || fail "Dockerfile.backend build failed"

  step "10. docker build frontend"
  docker build -f Dockerfile.frontend . -t yenedesk-frontend:verify \
    || fail "Dockerfile.frontend build failed"
else
  yellow "Skipping docker builds (SKIP_DOCKER=1)"
fi

step "11. success-criteria grep checks"

# Plan §1: no obsolete fireworks imports outside tests
if grep -rn "require.*fireworks" backend/ 2>/dev/null \
     | grep -v -E '/tests/|/node_modules/' \
     | grep -q .; then
  fail "found require('...fireworks...') outside tests — T-704 incomplete"
fi

# Plan §1: shared/schemas package deleted
if [ -d "shared/schemas" ]; then
  fail "shared/schemas/ still exists — T-801 incomplete"
fi

# Plan §1: ios/Packages/YeneDeskKit deleted
if [ -d "ios/Packages/YeneDeskKit" ]; then
  fail "ios/Packages/YeneDeskKit/ still exists — T-802 incomplete"
fi

# Plan §1: no @yenedesk/schemas references in source
if grep -rn "@yenedesk/schemas" backend/ frontend/ ops-dashboard/ 2>/dev/null \
     | grep -v node_modules \
     | grep -q .; then
  fail "found @yenedesk/schemas references in source — T-801 incomplete"
fi

# Plan §1: dashboard hook no longer uses Promise.allSettled
if grep -q "Promise.allSettled" frontend/src/hooks/useDashboardData.js 2>/dev/null; then
  fail "useDashboardData.js still uses Promise.allSettled — T-403 incomplete"
fi

# Plan §1: actionConfirmation not in publicConfig
if grep -A 20 "function publicConfig" ops-dashboard/server/app.js \
     | grep -q "actionConfirmation"; then
  fail "publicConfig still returns actionConfirmation — T-102 incomplete"
fi

# Plan §1: no BLOCKED-*.md files
if ls BLOCKED-*.md >/dev/null 2>&1; then
  fail "BLOCKED-*.md file(s) exist — see them and unblock before claiming complete"
fi

# Plan §1: no HANDOFF-*.md files (HANDOFFs are mid-task; not a completion state)
if ls HANDOFF-*.md >/dev/null 2>&1; then
  fail "HANDOFF-*.md file(s) exist — resume those tasks before claiming complete"
fi

green ""
green "============================================="
green "  ALL VERIFICATION CHECKS PASSED"
green "============================================="
