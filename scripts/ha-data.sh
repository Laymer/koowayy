# Sourced by ha.sh. Backups include account hashes. Only restore trusted local files.
postgres() {
  local primary
  primary=$(k get cluster koowayy -o jsonpath='{.status.currentPrimary}')
  [[ $primary =~ ^koowayy-[0-9]+$ ]]
  k exec -i "$primary" -c postgres -- "$@"
}
sql() {
  postgres psql -X -qAt -v ON_ERROR_STOP=1 -U postgres -d koowayy "$@"
}

# Repeatable-read fingerprints of the entire public schema, including the Flyway history.
snapshot() {
  sql <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL TIME ZONE 'UTC';
SELECT format($query$
  SELECT %L, count(*), encode(sha256(convert_to(
    coalesce(string_agg(digest, '' ORDER BY digest), ''), 'UTF8')), 'hex')
  FROM (SELECT encode(sha256(convert_to(to_jsonb(t)::text, 'UTF8')), 'hex') AS digest
        FROM public.%I t) rows_to_compare
$query$, tablename, tablename)
FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename
\gexec
SELECT id, scene_revision FROM plant ORDER BY id;
COMMIT;
SQL
}

verify_access() {
  sql <<'SQL'
DO $$
BEGIN
  IF has_schema_privilege('runtime', 'public', 'CREATE')
      OR has_schema_privilege('session_runtime', 'public', 'USAGE')
      OR has_schema_privilege('runtime', 'session_private', 'USAGE')
      OR has_schema_privilege('session_runtime', 'session_private', 'CREATE')
      OR NOT has_table_privilege('session_runtime', 'session_private.spring_session','INSERT')
      OR EXISTS (
        SELECT FROM pg_tables WHERE schemaname = 'public' AND (
          tableowner <> 'migrator' OR
          has_table_privilege('runtime', format('%I.%I', schemaname, tablename),
                              'INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES') OR
          (tablename <> 'flyway_schema_history' AND
           NOT has_table_privilege('runtime', format('%I.%I', schemaname, tablename), 'SELECT'))
        )
      ) THEN
    RAISE EXCEPTION 'Invalid HA login or table privileges';
  END IF;
  IF NOT session_private.quorum_ready() OR NOT EXISTS (SELECT FROM plant)
    OR EXISTS (SELECT FROM plant p WHERE NOT EXISTS (
      SELECT FROM scene_manifest m JOIN scene_chunk c USING (plant_id, scene_revision)
      WHERE m.plant_id = p.id AND m.scene_revision = p.scene_revision
    )) THEN
    RAISE EXCEPTION 'Missing synchronous replica or published scene';
  END IF;
END $$;
SQL
}

backup() {
  local archive=$1
  [[ $archive == /* ]]
  verify_access
  mkdir -m 700 -- "$archive"
  snapshot > "$archive/tables"
  # Retain session table definitions and grants, never session rows or login history.
  postgres pg_dump -U postgres -Fc -d koowayy -n public -n session_private \
    --exclude-table-data='session_private.*' > "$archive/database.dump"
  postgres pg_restore --list < "$archive/database.dump" >/dev/null
  snapshot > "$work/after"
  cmp -s "$archive/tables" "$work/after" || { echo 'Data changed during backup' >&2; return 1; }
  k get deployment koowayy -o jsonpath='{.spec.template.spec.containers[0].image}' > "$archive/image"
  (cd "$archive" && sha256sum tables database.dump image > SHA256SUMS)
  echo 'Private archive written. Verify by restoring in a fresh cluster.'
}

restore() {
  local archive=$1
  [[ $archive == /* ]]
  (cd "$archive" && sha256sum tables database.dump image | cmp -s - SHA256SUMS) ||
    { echo 'Invalid archive checksums' >&2; return 1; }
  local existing
  existing=$(k get cluster,pvc,job,deployment -o name)
  [[ -z $existing ]] || { echo 'Restore requires a fresh installation' >&2; return 1; }
  # Require the matching image that was used by the source deployment.
  tag=$(cat "$archive/image")
  [[ $tag =~ ^koowayy:build-[a-f0-9]{16}$ ]]
  kind load docker-image --name "$cluster" "$tag"
  tag=${tag#koowayy:}
  database
  # Only the blank destination exists. The dump supplies the private schema
  # including its functions. Do not initialize, migrate or reseed the database.
  if ! postgres pg_restore -U postgres -d koowayy --clean --if-exists --single-transaction \
      --exit-on-error < "$archive/database.dump" 2>"$work/restore-errors"; then
    echo 'Restore failed. Data may be sensitive, inspect the destination privately.' >&2
    return 1
  fi
  sql < "$dir/access.sql"
  snapshot > "$work/restored"
  cmp -s "$archive/tables" "$work/restored" || { echo 'Restored data differs' >&2; return 1; }
  [[ $(sql -c 'SELECT count(*) FROM session_private.spring_session') == 0 ]]
  [[ $(sql -c 'SELECT count(*) FROM session_private.login_attempt') == 0 ]]
  verify_access
  serve
}
