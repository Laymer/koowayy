#!/usr/bin/env bash
# Exercise the original station or the full demo through Compose or a kind port forward.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${E2E_BASE_URL:?Set the deployed origin}"
: "${KOOWAYY_VIEWER_PASSWORD:?Set the disposable viewer password}"
export E2E_PASSWORD="$KOOWAYY_VIEWER_PASSWORD"
fixture=${1:-station}
journeys=(tests/integrated/station.spec.ts tests/integrated/parity.spec.ts)
minimum=9
case "$fixture" in
  station) ;;
  demo)
    journeys+=(tests/integrated/navigation.spec.ts tests/integrated/nuclear.spec.ts tests/integrated/city.spec.ts)
    minimum=20
    ;;
  *) echo 'Usage: scripts/check-station.sh [station|demo]' >&2; exit 2 ;;
esac
npm --prefix contracts run test:live

# Check every published instance in each expected facility before running the browser.
BENCH_FIXTURE="$fixture" BENCH_METRICS=1 BENCH_RUNS=1 BENCH_WARMUP=0 node scripts/scene-benchmark.mjs "$E2E_BASE_URL" |
  node --input-type=module -e '
    import assert from "node:assert/strict";
    import { readFileSync } from "node:fs";
    import { cityParts, demoNuclearParts } from "./scripts/fixture.mjs";
    const report = JSON.parse(readFileSync(0, "utf8"));
    console.log(JSON.stringify(report, null, 2));
    const expected = [["KDH-001", 10937]];
    if (process.argv[1] === "demo") expected.push(["MNP-001", demoNuclearParts], ["HBC-001", cityParts]);
    assert.deepEqual(report.results.map(r => [r.code, r.verifiedParts]).sort(), expected.sort());
  ' "$fixture"

cd e2e
CI=true ../scripts/browser-check.sh "$minimum" npx playwright test --project=chromium --trace=off --grep-invert "application restart" \
  --output="${RUNNER_TEMP:-$PWD/test-results}/$fixture" --workers=1 --timeout=180000 \
  "${journeys[@]}"
