#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

docker version --format 'Docker server {{.Server.Version}}'
docker compose version
docker compose config --quiet
docker buildx version

# These tools are optional for a Compose-only installation.
for tool in java node kind kubectl; do
  if ! command -v "$tool" >/dev/null; then
    echo "$tool unavailable on host"
    continue
  fi
  case "$tool" in
    kubectl) kubectl version --client ;;
    kind) kind version ;;
    *) "$tool" --version ;;
  esac
done
echo 'Container builds use Java 27 and Node 26.15.1. Host Angular development also supports Node 24.15+ on the 24.x line.'
