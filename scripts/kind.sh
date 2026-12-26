#!/usr/bin/env bash
# Operate only on the named local kind cluster. Teardown is a separate manual command.
set -euo pipefail
cd "$(dirname "$0")/.."
cluster=${KOOWAYY_CLUSTER:-koowayy}
dir=infrastructure/kubernetes
if [[ ${1:-} == create ]]; then
  exec kind create cluster --config "$dir/cluster.yaml" --name "$cluster" --wait 180s
fi
umask 077
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
kind get kubeconfig --name "$cluster" > "$work/config"
export KUBECONFIG="$work/config"
k() { kubectl --context "kind-$cluster" --namespace koowayy "$@"; }

# Never overwrite credentials when updating an installation.
credentials() {
  local name key
  for name in viewer postgres-admin migrator runtime; do
    if [[ -n $(k get secret "$name" --ignore-not-found -o name) ]]; then continue; fi
    if [[ -n $(k get pvc data-postgres-0 --ignore-not-found -o name) ]]; then
      echo "Database already exists. Recover the missing $name secret before deploying." >&2
      return 1
    fi
    key=password
    case "$name" in
      viewer)
        : "${KOOWAYY_VIEWER_PASSWORD:?Set a viewer password for the first installation}"
        if (( ${#KOOWAYY_VIEWER_PASSWORD} < 12 )); then
          echo "Viewer password must be at least 12 characters." >&2
          return 1
        fi
        printf %s "$KOOWAYY_VIEWER_PASSWORD" > "$work/password" ;;
      *)
        if [[ $name != postgres-admin ]]; then key=spring.datasource.password; fi
        openssl rand -hex 32 | tr -d '\n' > "$work/password" ;;
    esac
    k create secret generic "$name" --from-file="$key=$work/password"
    rm "$work/password"
  done
}

render() {
  cp "$dir/$1.yaml" "$work/"
  cat > "$work/kustomization.yaml" <<YAML
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization
resources: [$1.yaml]
commonAnnotations:
  koowayy.dev/config-sha256: "$(sha256sum "$dir/application.yaml" | cut -d' ' -f1)"
images:
  - name: koowayy
    newTag: "$tag"
YAML
  k apply -k "$work"
}

deploy() {
  docker build -f infrastructure/docker/Dockerfile --iidfile "$work/image" .
  tag="build-$(cut -c8-23 "$work/image")"
  docker tag "$(cat "$work/image")" "koowayy:$tag"
  kind load docker-image --name "$cluster" "koowayy:$tag"
  k apply -f "$dir/namespace.yaml"
  credentials
  k create configmap postgres-bootstrap --from-file=infrastructure/docker/roles.sql \
    --dry-run=client -o yaml | k apply -f -
  k apply -f "$dir/application.yaml" -f "$dir/postgres.yaml"
  k rollout status statefulset/postgres --timeout=300s
  if [[ -n $(k get job initialize --ignore-not-found -o name) ]]; then
    state=$(k get job initialize -o jsonpath='{.status.conditions[?(@.status=="True")].type}')
    if [[ $state != *Complete* && $state != *Failed* ]]; then
      echo 'Another initialization is in progress.' >&2
      return 1
    fi
    k delete job initialize --wait --timeout=120s
  fi
  render initialize
  local deadline=$((SECONDS + 1860))
  until k wait --for=condition=complete job/initialize --timeout=5s 2>/dev/null; do
    if (( SECONDS >= deadline )); then echo 'Initialization timed out.' >&2; return 1; fi
    if [[ $(k get job initialize -o jsonpath='{.status.conditions[?(@.type=="Failed")].status}') == True ]]; then
      echo 'Initialization failed. Inspect kubectl logs job/initialize -n koowayy.' >&2
      return 1
    fi
  done
  render app
  k rollout status deployment/koowayy --timeout=300s
}
case "${1:-}" in
  deploy) deploy ;;
  status) k get pods,svc,jobs,pvc,deploy,statefulsets ;;
  forward) k port-forward --address 127.0.0.1 service/koowayy "${KOOWAYY_PORT:-8080}:8080" ;;
  logs) k logs deployment/koowayy -c koowayy --follow ;;
  rollback) k rollout undo deployment/koowayy; k rollout status deployment/koowayy --timeout=300s ;;
  verify) source scripts/kind-verify.sh ;;
  *) echo "Usage: $0 create|deploy|forward|status|logs|rollback|verify" >&2; exit 2 ;;
esac
