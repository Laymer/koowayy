#!/bin/sh
# Usage: scripts/kind-data.sh /private/path/koowayy.dump
# Run while migrations and seed updates are idle. Requires GNU ln and mktemp.
# The archive includes login hashes. Protect the directory and the backup.
set -eu
umask 077

if [ "$#" -ne 1 ] || [ -z "$1" ]; then
  echo "Usage: $0 NEW_BACKUP_PATH" >&2
  exit 2
fi
backup=$1
if [ -e "$backup" ] || [ -L "$backup" ]; then
  echo "Refusing to overwrite an existing backup path." >&2
  exit 1
fi

postgres() {
  kubectl --context "kind-${KOOWAYY_CLUSTER:-koowayy}" -n koowayy exec -i postgres-0 -- "$@"
}

sql() {
  postgres psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d "$1"
}

# Compare counts and order-independent content digests for every public table,
# including the catalogue, assets, scene payloads, members and Flyway history.
# Only aggregate fingerprints leave PostgreSQL, never individual account rows.
snapshot() {
  sql "$1" <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'UTC';
SELECT format($query$
  SELECT %L, count(*), encode(sha256(convert_to(
    coalesce(string_agg(digest, '' ORDER BY digest), ''), 'UTF8')), 'hex')
  FROM (SELECT encode(sha256(convert_to(to_jsonb(t)::text, 'UTF8')), 'hex') AS digest
        FROM public.%I t) rows_to_compare
$query$,
  tablename, tablename)
FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename
\gexec
SELECT id, scene_revision FROM plant ORDER BY id;
COMMIT;
SQL
}

staging=$(mktemp -d -- "$(dirname -- "$backup")/.koowayy.XXXXXXXX")
config=$(mktemp)
created=false
cleanup() {
  status=$?
  trap - EXIT
  trap '' HUP INT TERM
  if [ "$created" = true ]; then
    if ! postgres dropdb -U postgres "$scratch" </dev/null; then
      echo "Could not remove temporary database $scratch." >&2
      status=1
    fi
  fi
  rm -f -- "$staging/archive" "$staging/source" "$staging/restored"
  rm -f -- "$config"
  rmdir -- "$staging"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM

kind get kubeconfig --name "${KOOWAYY_CLUSTER:-koowayy}" > "$config"
export KUBECONFIG="$config"
snapshot koowayy > "$staging/source"
postgres pg_dump -U postgres -Fc -d koowayy </dev/null > "$staging/archive"
chmod 600 "$staging/archive"

# Only postgres can connect at limit zero. Never use --create on pg_restore:
# the archive names the live database. Roles already exist on this cluster.
scratch=$(sql postgres <<'SQL'
SELECT 'koowayy_check_' || replace(gen_random_uuid()::text, '-', '');
SQL
)
printf '%s\n' "$scratch" | grep -Eq '^koowayy_check_[0-9a-f]{32}$'
sql postgres <<SQL
CREATE DATABASE "$scratch" TEMPLATE template0 CONNECTION LIMIT 0;
SQL
created=true
if ! postgres pg_restore -U postgres --single-transaction --exit-on-error -d "$scratch" \
    < "$staging/archive" 2>/dev/null; then
  # Restore errors may include a COPY row containing a password hash.
  echo "Backup restore failed in $scratch. No archive published." >&2
  exit 1
fi
snapshot "$scratch" > "$staging/restored"
if ! cmp -s "$staging/source" "$staging/restored"; then
  echo "Restored data differs. Retry with writes paused." >&2
  exit 1
fi

sql "$scratch" <<'SQL'
SET ROLE runtime;
DO $$
BEGIN
  IF has_schema_privilege('public', 'CREATE') OR EXISTS (
    SELECT FROM pg_tables WHERE schemaname = 'public'
      AND has_table_privilege(format('%I.%I', schemaname, tablename),
                              'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
  ) THEN
    RAISE EXCEPTION 'Runtime role has write privileges';
  END IF;
  IF EXISTS (
    SELECT FROM pg_tables WHERE schemaname = 'public'
      AND tablename <> 'flyway_schema_history'
      AND NOT has_table_privilege(format('%I.%I', schemaname, tablename), 'SELECT')
  ) THEN
    RAISE EXCEPTION 'Runtime read privileges missing';
  END IF;
  IF NOT has_schema_privilege('migrator', 'public', 'CREATE') OR EXISTS (
    SELECT FROM pg_tables WHERE schemaname = 'public' AND tableowner <> 'migrator'
  ) THEN
    RAISE EXCEPTION 'Migrator ownership or privileges missing';
  END IF;
  IF NOT EXISTS (SELECT FROM plant) OR EXISTS (
    SELECT FROM plant p
    LEFT JOIN scene_manifest m ON (m.plant_id, m.scene_revision) = (p.id, p.scene_revision)
    WHERE m.plant_id IS NULL OR NOT EXISTS (
      SELECT FROM scene_chunk c WHERE c.plant_id = p.id AND c.scene_revision = p.scene_revision
    )
  ) THEN
    RAISE EXCEPTION 'Current scene missing';
  END IF;
END $$;
SELECT p.code, p.scene_revision,
       (SELECT count(*) FROM assembly WHERE plant_id = p.id),
       (SELECT count(*) FROM part_instance WHERE plant_id = p.id),
       (SELECT count(*) FROM scene_chunk WHERE plant_id = p.id AND scene_revision = p.scene_revision)
FROM plant p ORDER BY p.code;
SQL

# Publish atomically without replacing a path created during verification.
ln -T -- "$staging/archive" "$backup"
echo "Verified backup saved (plant | revision | assemblies | parts | chunks above)."
