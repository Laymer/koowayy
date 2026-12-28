-- Optional HA database only. Bootstrap creates session_private, the restricted
-- login and its boolean quorum probe. Engineering data stays read-only.
REVOKE ALL ON SCHEMA session_private FROM PUBLIC;
GRANT USAGE ON SCHEMA session_private TO session_runtime;

CREATE TABLE session_private.spring_session (
    primary_id char(36) PRIMARY KEY,
    session_id char(36) UNIQUE NOT NULL,
    creation_time bigint NOT NULL,
    last_access_time bigint NOT NULL,
    max_inactive_interval integer NOT NULL,
    expiry_time bigint NOT NULL,
    principal_name varchar(100)
);
CREATE INDEX session_expiry ON session_private.spring_session(expiry_time);
CREATE INDEX session_principal ON session_private.spring_session(principal_name);
CREATE TABLE session_private.spring_session_attributes (
    session_primary_id char(36) REFERENCES session_private.spring_session ON DELETE CASCADE,
    attribute_name varchar(200) NOT NULL,
    attribute_bytes bytea NOT NULL,
    PRIMARY KEY (session_primary_id, attribute_name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON session_private.spring_session,
    session_private.spring_session_attributes TO session_runtime;

-- A new random revision also revokes earlier sessions after a password
-- is changed back, an account is re-enabled or a role is re-granted.
ALTER TABLE public.app_user ADD COLUMN session_revision uuid NOT NULL UNIQUE DEFAULT gen_random_uuid();
CREATE FUNCTION session_private.revoke_sessions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.session_revision := gen_random_uuid();
    RETURN NEW;
END $$;
CREATE TRIGGER revoke_sessions BEFORE UPDATE OF username,password_hash,enabled ON public.app_user
    FOR EACH ROW EXECUTE FUNCTION session_private.revoke_sessions();

CREATE FUNCTION session_private.revoke_role_sessions() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    UPDATE public.app_user SET session_revision = gen_random_uuid() WHERE id = OLD.user_id;
    RETURN OLD;
END $$;
CREATE TRIGGER revoke_role_sessions AFTER DELETE OR UPDATE ON public.user_role
    FOR EACH ROW EXECUTE FUNCTION session_private.revoke_role_sessions();

-- Short serialized reservations across all replicas. Do not retain client
-- addresses indefinitely or hold this lock during password verification.
CREATE TABLE session_private.login_attempt (
    token uuid PRIMARY KEY,
    client text NOT NULL,
    expires timestamptz NOT NULL,
    failed boolean NOT NULL DEFAULT false
);
CREATE INDEX login_client ON session_private.login_attempt(client);
CREATE INDEX login_expiry ON session_private.login_attempt(expires);

CREATE FUNCTION session_private.reserve_login(address text, ticket uuid)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,session_private AS $$
DECLARE
    now_at timestamptz;
    retry bigint;
BEGIN
    PERFORM pg_advisory_xact_lock(48022112);
    now_at := clock_timestamp();
    DELETE FROM login_attempt WHERE expires <= now_at;
    SELECT CASE WHEN bool_and(failed) THEN ceil(extract(epoch FROM min(expires) - now_at))::bigint
                ELSE 1 END INTO retry
      FROM login_attempt WHERE client = address HAVING count(*) >= 5;
    IF retry IS NOT NULL THEN RETURN retry; END IF;
    IF NOT EXISTS (SELECT FROM login_attempt WHERE client = address)
       AND (SELECT count(DISTINCT client) FROM login_attempt) >= 4096 THEN RETURN 1; END IF;
    INSERT INTO login_attempt(token, client, expires) VALUES (ticket, address, now_at + interval '1 minute');
    RETURN 0;
END $$;

CREATE FUNCTION session_private.finish_login(ticket uuid, status integer)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog,session_private AS $$
BEGIN
    PERFORM pg_advisory_xact_lock(48022112);
    IF status = 401 THEN
        UPDATE login_attempt SET failed = true, expires = clock_timestamp() + interval '1 minute'
         WHERE token = ticket;
    ELSE
        IF status = 200 THEN
            DELETE FROM login_attempt WHERE failed
               AND client = (SELECT client FROM login_attempt WHERE token = ticket);
        END IF;
        DELETE FROM login_attempt WHERE token = ticket;
    END IF;
END $$;
REVOKE ALL ON FUNCTION session_private.reserve_login(text,uuid),
    session_private.finish_login(uuid,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION session_private.reserve_login(text,uuid),
    session_private.finish_login(uuid,integer) TO session_runtime;
