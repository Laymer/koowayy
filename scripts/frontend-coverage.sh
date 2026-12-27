#!/usr/bin/env bash
# Run after npm run test:ci. Measure the actual base on the same runner.
set -euo pipefail
cd "$(dirname "$0")/.."
base=$(git rev-parse --verify --end-of-options "${1:?Supply the base commit}^{commit}")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
git archive "$base" frontend contracts scripts | tar -x -C "$work"

# The first base predates Vitest coverage. Use the new runner configuration
# and locked provider for that comparison, retaining the original src tree.
if [[ ! -f $work/scripts/frontend-coverage.sh ]]; then
  cp frontend/{angular.json,package.json,package-lock.json} "$work/frontend/"
fi
(
  cd "$work/frontend"
  # Only the candidate needs the repository's test inventory reporter.
  node <<'JS'
const fs = require('node:fs');
const config = require('./angular.json');
const ci = config.projects.koowayy.architect.test.configurations.ci;
ci.reporters = ['default'];
delete ci.outputFile;
fs.writeFileSync('angular.json', JSON.stringify(config));
JS
  npm ci --no-audit --no-fund
  ./node_modules/.bin/ng test --no-watch --configuration=ci
)
python3 -B scripts/frontend_coverage.py "$base" "$work/frontend"
