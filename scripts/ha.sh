#!/usr/bin/env bash
# Local four-node kind only. Never change the caller's kubeconfig or reclaim other installations.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
cluster=${KOOWAYY_CLUSTER:?Set a unique KOOWAYY_CLUSTER}
port=${KOOWAYY_PORT:?Set a free KOOWAYY_PORT}
fixture=${KOOWAYY_FIXTURE:-demo}
[[ $cluster =~ ^[a-z][a-z0-9-]{0,40}[a-z0-9]$ && $port =~ ^[1-9][0-9]{3,4}$ ]]
(( port >= 1024 && port <= 65535 ))
case "$fixture" in joint|station|nuclear|demo|stress|stress-million) ;; *) echo 'Unknown fixture' >&2; exit 2 ;; esac
dir=infrastructure/ha
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export KUBECONFIG="$work/config"
k() { kubectl --context "kind-$cluster" --namespace koowayy "$@"; }

create() {
  sed "s/HOST_PORT/$port/" "$dir/cluster.yaml" |
    kind create cluster --config - --name "$cluster" --wait 180s
  kubectl wait --for=condition=Ready nodes --all --timeout=180s
  k apply -f infrastructure/kubernetes/namespace.yaml
  k create configmap ha-installation --from-literal=origin="127.0.0.1:$port"
}

operator() {
  local image=ghcr.io/cloudnative-pg/cloudnative-pg:1.31.0
  local digest=sha256:6ed63fb1eabc68487e1abdc5ca70973ccb8caced885f887a8953f0260ca9293e
  curl -fsSL --retry 3 https://raw.githubusercontent.com/cloudnative-pg/cloudnative-pg/v1.31.0/releases/cnpg-1.31.0.yaml -o "$work/operator"
  echo "8c21ba315125dc9b32f7c7e91dd25afd417b13865d5d4b1fd924b3387a404520  $work/operator" | sha256sum --check
  # Pin the operator and its instance manager. A worker fault must not evict the controller.
  sed "s|$image$|$image@$digest|" "$work/operator" | kubectl apply --server-side -f -
  kubectl -n cnpg-system patch deployment cnpg-controller-manager --type merge -p \
    '{"spec":{"template":{"spec":{"nodeSelector":{"node-role.kubernetes.io/control-plane":""},"tolerations":[{"key":"node-role.kubernetes.io/control-plane","operator":"Exists","effect":"NoSchedule"}]}}}}'
  kubectl -n cnpg-system rollout status deployment cnpg-controller-manager --timeout=240s
}

credentials() {
  local role name
  for role in migrator runtime session_runtime viewer; do
    name=${role/_/-}
    if [[ -n $(k get secret "$name" --ignore-not-found -o name) ]]; then continue; fi
    if [[ -n $(k get pvc -o name) ]]; then
      echo "Database volumes exist. Recover the $name secret before deploying." >&2
      return 1
    fi
    if [[ $role == viewer ]]; then
      : "${KOOWAYY_VIEWER_PASSWORD:?Set a disposable password for first installation}"
      (( ${#KOOWAYY_VIEWER_PASSWORD} >= 12 ))
      printf %s "$KOOWAYY_VIEWER_PASSWORD" > "$work/password"
    else
      openssl rand -hex 32 | tr -d '\n' > "$work/password"
    fi
    k create secret generic "$name" --type=kubernetes.io/basic-auth \
      --from-literal="username=$role" --from-file="password=$work/password"
    rm "$work/password"
  done
}

database() {
  credentials
  k apply -f "$dir/network.yaml"
  k apply -f "$dir/postgres.yaml"
  k wait --for=condition=Ready cluster/koowayy --timeout=600s
  local deadline=$((SECONDS + 180))
  until [[ $(sql -c "SELECT count(*) FROM pg_roles WHERE rolcanlogin AND rolname IN ('runtime','session_runtime','migrator')") == 3 ]]; do
    if (( SECONDS >= deadline )); then echo 'Roles not provisioned' >&2; return 1; fi
    sleep 2
  done
  sql < "$dir/access.sql"
}

build() {
  docker build -f infrastructure/docker/Dockerfile --iidfile "$work/image" .
  tag="build-$(cut -c8-23 "$work/image")"
  docker tag "$(cat "$work/image")" "koowayy:$tag"
  kind load docker-image --name "$cluster" "koowayy:$tag"
}

# Generate immutable, content-addressed configuration. Retain previous objects for rollout undo.
render() {
  local resource=$1
  cp "infrastructure/kubernetes/$resource.yaml" "$dir/$resource-patch.yaml" "$work/"
  cat > "$work/kustomization.yaml" <<YAML
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
namespace: koowayy
resources: [$resource.yaml]
images:
  - name: koowayy
    newTag: "$tag"
configMapGenerator:
  - name: application
    options:
      immutable: true
    literals:
      - KOOWAYY_FIXTURE=$fixture
      - KOOWAYY_SESSION_TIMEOUT=30m
      - SERVER_ADDRESS=0.0.0.0
      - SPRING_DATASOURCE_URL=jdbc:postgresql://koowayy-rw:5432/koowayy?sslmode=verify-full&sslrootcert=/credentials/ca.crt
patches:
  - path: $resource-patch.yaml
YAML
  kubectl kustomize "$work"
}

initialize() {
  local state deadline
  if [[ -n $(k get job initialize --ignore-not-found -o name) ]]; then
    state=$(k get job initialize -o jsonpath='{.status.conditions[?(@.status=="True")].type}')
    if [[ $state != *Complete* && $state != *Failed* ]]; then
      echo 'Another initialization is in progress.' >&2
      return 1
    fi
    k delete job initialize --wait --timeout=120s
  fi
  render initialize | k apply -f -
  deadline=$((SECONDS + 1860))
  until k wait --for=condition=complete job/initialize --timeout=5s 2>/dev/null; do
    if (( SECONDS >= deadline )); then echo 'Initialization timed out.' >&2; return 1; fi
    if [[ $(k get job initialize -o jsonpath='{.status.conditions[?(@.type=="Failed")].status}') == True ]]; then
      echo 'Initialization failed. Inspect job/initialize privately.' >&2
      return 1
    fi
  done
}

gateway() {
  local service
  service=$(k get service koowayy -o jsonpath='{.spec.type}')
  cp "$dir/gateway.yaml" "$dir/haproxy.cfg" "$work/"
  cat > "$work/kustomization.yaml" <<YAML
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
namespace: koowayy
resources: [gateway.yaml]
configMapGenerator:
  - name: gateway
    options:
      immutable: true
    files: [haproxy.cfg]
YAML
  k apply -k "$work"
  k rollout status deployment/gateway --timeout=180s
  # Existing installations may already expose the application on port 30950.
  if [[ $service == NodePort ]]; then
    k patch service koowayy --type=merge -p '{"spec":{"type":"ClusterIP","externalTrafficPolicy":null}}'
  fi
  k apply -f "$dir/gateway-service.yaml"
  curl -fsS --retry 10 --retry-all-errors --retry-delay 1 --max-time 5 \
    "http://127.0.0.1:$port/actuator/health/readiness"
}

serve() {
  k apply -f "$dir/budget.yaml"
  render app | k apply -f -
  k rollout status deployment/koowayy --timeout=300s
  gateway
}

if [[ ${1:-} == render ]]; then
  tag=local
  render initialize
  echo ---
  render app
  exit
fi
if [[ ${1:-} == create ]]; then
  create
  operator
  exit
fi
kind get kubeconfig --name "$cluster" > "$KUBECONFIG"
[[ $(k get configmap ha-installation -o jsonpath='{.data.origin}') == "127.0.0.1:$port" ]] ||
  { echo 'Wrong cluster or loopback port' >&2; exit 1; }
source scripts/ha-data.sh
case "${1:-}" in
  deploy) build; database; initialize; verify_access; serve ;;
  gateway) gateway ;;
  status) k get cluster,pods,svc,jobs,pvc,deploy,pdb -o wide ;;
  verify-rollback) source scripts/ha-rollback.sh ;;
  rollback) k rollout undo deployment/koowayy; k rollout status deployment/koowayy --timeout=300s ;;
  backup) backup "${2:?Provide a new private archive directory}" ;;
  restore) restore "${2:?Provide a trusted archive directory}" ;;
  *) echo 'Usage: scripts/ha.sh create|deploy|status|gateway|rollback|verify-rollback|backup DIR|restore DIR' >&2; exit 2 ;;
esac
