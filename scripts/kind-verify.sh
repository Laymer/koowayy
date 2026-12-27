# Sourced by kind.sh verify. Run only on a disposable test cluster.
database_snapshot() {
  k exec postgres-0 -- psql -X -U postgres -d koowayy -v ON_ERROR_STOP=1 -Atc \
    'SELECT system_identifier, id, scene_revision, (SELECT count(*) FROM part_instance WHERE plant_id=p.id)
       FROM pg_control_system(), plant p ORDER BY id'
}
image_name() {
  k get deployment koowayy -o jsonpath='{.spec.template.spec.containers[0].image}'
}

before=$(database_snapshot)
test -n "$before"
old_uid=$(k get pod postgres-0 -o jsonpath='{.metadata.uid}')
test -n "$old_uid"
k delete pod postgres-0 --wait --timeout=120s
k rollout status statefulset/postgres --timeout=180s
new_uid=$(k get pod postgres-0 -o jsonpath='{.metadata.uid}')
test -n "$new_uid"
test "$old_uid" != "$new_uid"
test "$before" = "$(database_snapshot)"
echo 'PostgreSQL replacement preserved identity, inventory and revision.'
# Only replace a single ready application pod. A selector with no matches
# can otherwise make delete succeed without exercising a replacement.
application_pod() {
  local name
  name=$(k get pods -l app.kubernetes.io/name=koowayy -o name) || return 1
  [[ $name == pod/* && $name != *$'\n'* ]] || {
    echo 'Expected exactly one application pod.' >&2
    return 1
  }
  printf '%s\n' "$name"
}
old_app=$(application_pod)
k wait --for=condition=Ready "$old_app" --timeout=180s
old_app_uid=$(k get "$old_app" -o jsonpath='{.metadata.uid}')
test -n "$old_app_uid"
k delete "$old_app" --wait --timeout=120s
k rollout status deployment/koowayy --timeout=180s
new_app=$(application_pod)
k wait --for=condition=Ready "$new_app" --timeout=180s
new_app_uid=$(k get "$new_app" -o jsonpath='{.metadata.uid}')
test -n "$new_app_uid"
test "$old_app_uid" != "$new_app_uid"
# Service endpoints may lag the pod's Ready condition.
service_ready=false
for attempt in {1..15}; do
  if k get --request-timeout=5s --raw /api/v1/namespaces/koowayy/services/koowayy:8080/proxy/actuator/health/readiness |
    grep -Eq '"status"[[:space:]]*:[[:space:]]*"UP"'; then
    service_ready=true
    break
  fi
  sleep 2
done
test "$service_ready" = true
echo 'A new application pod is ready and serving requests.'

# A nonexistent local image cannot replace the healthy replica with maxUnavailable zero.
previous=$(image_name)
restore_on_failure() {
  if [[ $(image_name) == koowayy:missing-rollback-test ]]; then
    k rollout undo deployment/koowayy || echo 'Run scripts/kind.sh rollback to recover.' >&2
  fi
}
trap 'restore_on_failure; rm -rf "$work"' EXIT
k set image deployment/koowayy koowayy=koowayy:missing-rollback-test
observed=false
for attempt in {1..30}; do
  if k get pods -l app.kubernetes.io/name=koowayy \
    -o jsonpath='{.items[*].status.containerStatuses[*].state.waiting.reason}' | grep -q ErrImageNeverPull; then
    observed=true
    break
  fi
  sleep 2
done
available=$(k get deployment koowayy -o jsonpath='{.status.availableReplicas}')
k rollout undo deployment/koowayy
trap 'rm -rf "$work"' EXIT
k rollout status deployment/koowayy --timeout=180s
test "$previous" = "$(image_name)"
test "$observed" = true
test "$available" = 1
test "$before" = "$(database_snapshot)"
echo 'Application replacement and rollback to the previous image passed.'
