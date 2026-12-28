#!/usr/bin/env bash
# Run only on an isolated Compose station with disposable credentials.
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${KOOWAYY_VIEWER_PASSWORD:?Disposable viewer required}"
[[ ${COMPOSE_PROJECT_NAME:-} =~ ^kwqa[a-z0-9-]+$ && $KOOWAYY_FIXTURE == station ]]
[[ $E2E_BASE_URL == "http://127.0.0.1:$KOOWAYY_PORT" ]]
[[ $(docker compose port app 8080) == "127.0.0.1:$KOOWAYY_PORT" ]]
export E2E_PASSWORD="$KOOWAYY_VIEWER_PASSWORD" CI=true
stage() {
  (cd e2e && E2E_RESTART_STAGE="$1" ../scripts/browser-check.sh 2 npx playwright test \
    --project=chromium --trace=off --workers=1 --grep "$2" tests/integrated/parity.spec.ts)
}
trap 'rm -f "e2e/.auth/restart-127.0.0.1-$KOOWAYY_PORT.json"' EXIT
stage before 'saves a signed-in visit'
docker compose restart app
docker compose up -d --wait --no-deps --wait-timeout 180 app
stage after 'returns to the linked part after signing in again'
app=$(docker compose ps -q app)
started=$(docker inspect -f '{{.State.StartedAt}}' "$app")
trap 'docker compose start postgres' EXIT
docker compose stop postgres
curl -fsS --max-time 5 "$E2E_BASE_URL/actuator/health/liveness" | grep -q '"UP"'
[[ $(curl -sS -o /dev/null -w '%{http_code}' --max-time 45 "$E2E_BASE_URL/actuator/health/readiness") == 503 ]]
docker compose start postgres
trap - EXIT
curl -fsS --retry 30 --retry-delay 2 --retry-max-time 180 --max-time 40 \
  "$E2E_BASE_URL/actuator/health/readiness" | grep -q '"UP"'
[[ $(docker inspect -f '{{.State.StartedAt}}' "$app") == "$started" ]]
npm --prefix contracts run test:live
