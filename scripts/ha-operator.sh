#!/usr/bin/env bash
# Sourced by ha.sh after selecting a disposable kind cluster. Standalone
# "build" only creates a local Linux amd64 image and prints its reference.
build_ha_operator() (
  set -euo pipefail
  cd "$(dirname "${BASH_SOURCE[0]}")/.."
  local platform recipe image
  platform=$(docker info --format '{{.OSType}}/{{.Architecture}}')
  case "$platform" in
    linux/x86_64|linux/amd64) ;;
    *) echo 'The local CloudNativePG build requires Linux amd64 Docker.' >&2; exit 1 ;;
  esac

  # Send only the recipe, with no checkout, kubeconfig or credentials in the
  # build context. Normalize timestamps to the upstream release date.
  recipe=$(sha256sum infrastructure/ha/Operator.Dockerfile)
  image="localhost/koowayy-cnpg:1.31.0-${recipe:0:16}"
  docker build --platform linux/amd64 --provenance=false --tag "$image" \
    --build-arg SOURCE_DATE_EPOCH=1796860800 \
    --output "type=docker,rewrite-timestamp=true,dest=$work/operator.tar" \
    - < infrastructure/ha/Operator.Dockerfile >&2
  docker load --input "$work/operator.tar" >&2
  docker run --rm --network none --read-only "$image" version >&2
  printf '%s\n' "$image"
)

operator() {
  local image
  image=$(build_ha_operator)
  curl -fsSL --retry 3 https://raw.githubusercontent.com/cloudnative-pg/cloudnative-pg/v1.31.0/releases/cnpg-1.31.0.yaml -o "$work/operator"
  echo "8c21ba315125dc9b32f7c7e91dd25afd417b13865d5d4b1fd924b3387a404520  $work/operator" | sha256sum --check
  # The controller also distributes its manager binary to the database pods.
  # Load every node before applying either image reference.
  sed -e "s|ghcr.io/cloudnative-pg/cloudnative-pg:1.31.0$|$image|" \
    -e 's/^        imagePullPolicy: Always$/        imagePullPolicy: IfNotPresent/' \
    "$work/operator" > "$work/operator-local"
  grep -Fxq "        image: $image" "$work/operator-local"
  grep -Fxq "          value: $image" "$work/operator-local"
  grep -Fxq '        imagePullPolicy: IfNotPresent' "$work/operator-local"
  kind load docker-image --name "$cluster" "$image"
  kubectl --context "kind-$cluster" apply --server-side -f "$work/operator-local"
  # A worker fault must not evict the controller.
  kubectl --context "kind-$cluster" -n cnpg-system patch deployment cnpg-controller-manager --type merge -p \
    '{"spec":{"template":{"spec":{"nodeSelector":{"node-role.kubernetes.io/control-plane":""},"tolerations":[{"key":"node-role.kubernetes.io/control-plane","operator":"Exists","effect":"NoSchedule"}]}}}}'
  kubectl --context "kind-$cluster" -n cnpg-system rollout status deployment cnpg-controller-manager --timeout=240s
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then
  set -euo pipefail
  [[ $# == 1 && $1 == build ]] || { echo 'Usage: scripts/ha-operator.sh build' >&2; exit 2; }
  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  build_ha_operator
fi
