# Sourced by kind.sh verify. Run only on a disposable test cluster.
database_snapshot() {
  k exec postgres-0 -- psql -X -U postgres -d koowayy -v ON_ERROR_STOP=1 -Atc \
    'SELECT system_identifier, id, scene_revision, (SELECT count(*) FROM part_instance)
       FROM pg_control_system(), plant ORDER BY id'
}
image_name() {
  k get deployment koowayy -o jsonpath='{.spec.template.spec.containers[0].image}'
}

before=$(database_snapshot)
test -n "$before"
old_uid=$(k get pod postgres-0 -o jsonpath='{.metadata.uid}')
k delete pod postgres-0 --wait --timeout=120s
k rollout status statefulset/postgres --timeout=180s
test "$old_uid" != "$(k get pod postgres-0 -o jsonpath='{.metadata.uid}')"
test "$before" = "$(database_snapshot)"
echo 'PostgreSQL replacement preserved identity, inventory and revision.'
k delete pod -l app.kubernetes.io/name=koowayy --wait --timeout=120s
k rollout status deployment/koowayy --timeout=180s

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
