#!/usr/bin/env bash
# Resolve the reporter relative to e2e/ both on the host and in visual.sh.
set -euo pipefail
minimum=${1:?Supply minimum passing tests}
shift
log=$(mktemp)
trap 'rm -f "$log"' EXIT
"$@" --retries=0 --reporter=dot,../scripts/browser-results.cjs 2>&1 | tee "$log"
awk -v minimum="$minimum" '
  /^Verified browser checks: [0-9]+$/ { passed = $4 }
  END { if (passed + 0 < minimum || !passed) exit 1 }
' "$log"
