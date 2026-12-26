#!/usr/bin/env bash
# Pin the minimum inventory so a missing spec cannot silently turn green.
set -euo pipefail
minimum=${1:?Supply minimum passing tests}
shift
log=$(mktemp)
trap 'rm -f "$log"' EXIT
"$@" --retries=0 --reporter=dot 2>&1 | tee "$log"
awk -v minimum="$minimum" '
  $1 ~ /^[0-9]+$/ && $2 == "passed" { passed = $1 }
  $1 ~ /^[0-9]+$/ && $2 ~ /^(failed|skipped|flaky|interrupted|did)$/ { invalid = 1 }
  END { if (invalid || passed + 0 < minimum || !passed) exit 1 }
' "$log"
