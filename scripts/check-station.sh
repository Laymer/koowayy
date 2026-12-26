#!/usr/bin/env bash
# Exercise the same station through Compose or a Kubernetes port forward.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${E2E_BASE_URL:?Set the deployed origin}"
: "${KOOWAYY_VIEWER_PASSWORD:?Set the disposable viewer password}"
export E2E_PASSWORD="$KOOWAYY_VIEWER_PASSWORD"
npm --prefix contracts run test:live

# Fail on a joint fixture before Playwright has a chance to skip the station tests.
BENCH_FIXTURE=station BENCH_METRICS=1 BENCH_RUNS=1 BENCH_WARMUP=0 node scripts/scene-benchmark.mjs "$E2E_BASE_URL" |
  node -e '
    const report = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
    console.log(JSON.stringify(report, null, 2));
    require("node:assert/strict").deepEqual(report.results.map(r => r.verifiedParts), [10937]);
  '

cd e2e
../scripts/browser-check.sh 9 npx playwright test --project=chromium --trace=off --grep-invert "application restart" \
  --output="${RUNNER_TEMP:-$PWD/test-results}/station" --workers=1 --timeout=180000 \
  tests/integrated/station.spec.ts tests/integrated/parity.spec.ts
