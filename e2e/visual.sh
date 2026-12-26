#!/bin/sh
# Compares the 3D view of a running station with the approved pictures, in a pinned environment.
# Usage: E2E_BASE_URL=http://127.0.0.1:8080 E2E_PASSWORD=... ./visual.sh [--update-snapshots]
set -eu
cd "$(dirname "$0")/.."
version=$(sed -n 's/.*"@playwright\/test": "\(.*\)".*/\1/p' e2e/package.json)
exec docker run --rm --network host --ipc host --user "$(id -u):$(id -g)" \
  --env HOME=/tmp --env E2E_BASE_URL --env E2E_PASSWORD --env E2E_USERNAME --env CI \
  --volume "$PWD:/work" --workdir /work/e2e "mcr.microsoft.com/playwright:v$version-noble" \
  npx playwright test --project=visual "$@"
