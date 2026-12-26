#!/usr/bin/env bash
# Run after a clean verify. Rebuild the base to ratchet coverage with every merge.
set -euo pipefail
cd "$(dirname "$0")/.."
base=$(git rev-parse --verify --end-of-options "${1:?Supply the base commit}^{commit}")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
git archive "$base" backend contracts assets | tar -x -C "$work"
(
  cd "$work/backend"
  jacoco=org.jacoco:jacoco-maven-plugin:0.8.16
  # The initial Phase 10 base predates JaCoCo.
  if grep -q '<artifactId>jacoco-maven-plugin</artifactId>' pom.xml; then
    ./mvnw -B -ntp verify
  else
    ./mvnw -B -ntp "$jacoco:prepare-agent" test "$jacoco:report"
  fi
)
python3 scripts/coverage_gate.py "$base" "$work/backend/target/site/jacoco/jacoco.xml"
