#!/usr/bin/env bash
# Run from a full Linux amd64 checkout with Docker available for the image check.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# Check the release archive against the pinned upstream digest before extraction.
install_scanner() {
  local asset=$1 digest=$2 binary=$3
  curl --fail --silent --show-error --location --retry 3 \
    "https://github.com/$asset" --output "$work/tool.tar.gz"
  echo "$digest  $work/tool.tar.gz" | sha256sum --check
  tar -xzf "$work/tool.tar.gz" -C "$work" "$binary"
}

case "${1:-}" in
  secrets)
    # Opaque session IDs can escape pattern-based detection. Check paths
    # without reading the session, including files deleted in a later commit.
    staged=$(git ls-files --cached -- e2e/.auth/)
    history=$(git rev-list -1 --full-history HEAD -- e2e/.auth/)
    if [[ -n $staged || -n $history ]]; then
      echo 'Browser session files in the index or commit history. Remove them before pushing.' >&2
      exit 1
    fi
    install_scanner gitleaks/gitleaks/releases/download/v8.30.1/gitleaks_8.30.1_linux_x64.tar.gz \
      551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb gitleaks
    "$work/gitleaks" git --redact=100 --no-banner --log-opts='HEAD -m' .
    ;;
  image)
    install_scanner aquasecurity/trivy/releases/download/v0.77.0/trivy_0.77.0_Linux-64bit.tar.gz \
      c9504e6ff8184b91e8e7266c84ad8538f76347f1e5488e07cb083855883cd9a6 trivy
    checks=(--scanners vuln --no-progress --ignore-unfixed --severity HIGH,CRITICAL --exit-code 1)
    # Cover all four npm lockfiles and the Maven POM, including development dependencies.
    "$work/trivy" fs "${checks[@]}" --include-dev-deps .
    docker build --file infrastructure/docker/Dockerfile --iidfile "$work/image" .
    if [[ -n ${QA_SBOM_DIR:-} ]]; then
      mkdir -p "$QA_SBOM_DIR"
      "$work/trivy" fs --format cyclonedx --include-dev-deps --output "$QA_SBOM_DIR/source.cdx.json" .
    fi
    scan_image() {
      local name=$1 image=$2
      "$work/trivy" image --timeout 12m --image-src docker "${checks[@]}" "$image"
      if [[ -n ${QA_SBOM_DIR:-} ]]; then
        "$work/trivy" image --image-src docker --format cyclonedx --output "$QA_SBOM_DIR/$name.cdx.json" "$image"
      fi
    }
    scan_image runtime "$(cat "$work/image")"
    # Scan the exact additional workloads used by HA. Reject an unpinned reference.
    gateway=$(awk '$1 == "image:" { print $2 }' infrastructure/ha/gateway.yaml)
    postgres=$(awk '$1 == "imageName:" { print $2 }' infrastructure/ha/postgres.yaml)
    [[ $postgres == "$(awk '$1 == "image:" { print $2 }' infrastructure/ha/app-patch.yaml)" ]]
    for name in gateway postgres; do
      ref=${!name}
      [[ $ref =~ ^[a-zA-Z0-9._:/-]+@sha256:[0-9a-f]{64}$ ]]
      docker pull "$ref"
      scan_image "$name" "$(docker image inspect --format '{{.Id}}' "$ref")"
    done
    scripts/ha-operator.sh build > "$work/operator"
    scan_image operator "$(tail -n 1 "$work/operator")"
    ;;
  *)
    echo "Usage: $0 secrets|image" >&2
    exit 2
    ;;
esac
