#!/bin/sh
set -eu

# Provision each login once. Only the matching service mounts its password.
for role in runtime migrator; do
  dir="/credentials/$role"
  if [ ! -s "$dir/spring.datasource.password" ]; then
    umask 077
    openssl rand -hex 32 | tr -d '\n' > "$dir/password.tmp"
    test -s "$dir/password.tmp"
    chmod 0640 "$dir/password.tmp"
    chown 10001:postgres "$dir/password.tmp"
    mv "$dir/password.tmp" "$dir/spring.datasource.password"
  fi
done
umask 022

# The checkout can be private to the host user. Only the PostgreSQL
# account needs this script after the entrypoint drops privileges.
install -o postgres -m 0400 /bootstrap-roles.sql /docker-entrypoint-initdb.d/roles.sql

# Administration uses the local socket inside this container.
export POSTGRES_PASSWORD="$(openssl rand -hex 32)"
exec docker-entrypoint.sh postgres
