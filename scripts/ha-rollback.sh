# Sourced by ha.sh verify-rollback against a disposable cluster.
[[ $cluster == kw-qa-* && ${QA_DISPOSABLE:-} == "$cluster" ]] ||
  { echo 'Set QA_DISPOSABLE to the disposable kw-qa-* cluster name.' >&2; exit 2; }
k rollout status deployment/koowayy --timeout=120s
template() {
  k get deployment koowayy -o jsonpath='{.spec.template.spec.containers[0].image} {.spec.template.spec.containers[0].envFrom[0].configMapRef.name}'
}
healthy() {
  [[ $(k get deployment koowayy -o jsonpath='{.status.availableReplicas}') == 3 ]]
  curl -fsS --max-time 3 "http://127.0.0.1:$port/actuator/health/readiness" |
    grep -Eq '"status"[[:space:]]*:[[:space:]]*"UP"'
}
before=$(template)
[[ $before =~ ^koowayy:build-[a-f0-9]{16}\ application-[a-z0-9]+$ ]]
healthy
revision=$(k get deployment koowayy -o jsonpath='{.metadata.annotations.deployment\.kubernetes\.io/revision}')
[[ $revision =~ ^[0-9]+$ ]]
bad_image=koowayy:missing-rollback-test
bad_config=missing-rollback-config
undo() {
  k rollout undo deployment/koowayy --to-revision="$revision"
  k rollout status deployment/koowayy --timeout=180s
}
recover() {
  if [[ $(template) == "$bad_image $bad_config" ]]; then undo; fi
}
trap 'recover; rm -rf "$work"' EXIT
k patch deployment koowayy --type=json -p "[
  {\"op\":\"replace\",\"path\":\"/spec/template/spec/containers/0/image\",\"value\":\"$bad_image\"},
  {\"op\":\"replace\",\"path\":\"/spec/template/spec/containers/0/envFrom/0/configMapRef/name\",\"value\":\"$bad_config\"}
]"
[[ $(template) == "$bad_image $bad_config" ]]
observed=false
for attempt in {1..60}; do
  healthy
  if k get pods -l app.kubernetes.io/name=koowayy \
      -o jsonpath='{.items[*].status.containerStatuses[*].state.waiting.reason}' | grep -qw ErrImageNeverPull; then
    observed=true
    break
  fi
  sleep 1
done
[[ $observed == true ]]
undo
[[ $(template) == "$before" ]]
healthy
verify_access
echo 'The three original replicas remained available. Image and configuration were restored together.'
