-- Run after CloudNativePG has provisioned all three logins and before Flyway.
BEGIN;
REVOKE ALL ON DATABASE koowayy FROM PUBLIC;
GRANT CONNECT ON DATABASE koowayy TO runtime, session_runtime, migrator;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO migrator;
GRANT USAGE ON SCHEMA public TO runtime;
CREATE SCHEMA IF NOT EXISTS session_private AUTHORIZATION migrator;
REVOKE ALL ON SCHEMA session_private FROM PUBLIC;
GRANT USAGE ON SCHEMA session_private TO session_runtime;

-- Expose just one bit of replication state. Never grant the web logins pg_monitor.
CREATE OR REPLACE FUNCTION session_private.quorum_ready() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
  SELECT NOT pg_is_in_recovery()
     AND current_setting('synchronous_commit') IN ('on', 'remote_apply')
     AND EXISTS (SELECT FROM pg_stat_replication
                 WHERE state='streaming' AND sync_state IN ('quorum','sync'))
$$;
REVOKE ALL ON FUNCTION session_private.quorum_ready() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION session_private.quorum_ready() TO session_runtime;
COMMIT;
