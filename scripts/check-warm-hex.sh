#!/usr/bin/env bash
# Warm-hex gate — fails if any warm-tone hex color has crept into the design
# tokens or design docs (docs/PLAN.md §7.3). Part of the Phase 1.3 acceptance
# check and re-run as a Phase 4 review dimension.
#
# Usage: scripts/check-warm-hex.sh
# Run from the repo root. Exit 0 = clean, non-zero = warm tones found.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

exec python3 scripts/check-warm-hex.py \
  "src/lib/design/tokens.ts" \
  "src/styles/tokens.css" \
  "tailwind.config.ts" \
  "src/components/ui/**/*.tsx" \
  "docs/design/**/*.html" \
  "docs/design/**/*.css"
