#!/bin/sh
# Compares the 3D view of a running station with the approved pictures, in a pinned environment.
# Usage: E2E_BASE_URL=http://127.0.0.1:8080 E2E_PASSWORD=... ./visual.sh [--update-snapshots]
set -eu
: "${E2E_BASE_URL:?Set the address of a running station}"
: "${E2E_PASSWORD:?Set the password of the viewer account}"
cd "$(dirname "$0")/.."
# The version must equal @playwright/test in package.json.
image=mcr.microsoft.com/playwright:v1.66.1-noble@sha256:6e51ecafc37cbc4a35e851b5610767561f89e7f0de7d2e91032b74a24f854199
exec docker run --rm --network host --ipc host --user "$(id -u):$(id -g)" \
  --env HOME=/tmp --env E2E_BASE_URL --env E2E_PASSWORD --env E2E_USERNAME --env CI \
  --volume "$PWD:/work" --workdir /work/e2e "$image" \
  npx playwright test --project=visual "$@"
