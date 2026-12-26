CREATE TABLE app_user (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    username text UNIQUE NOT NULL
        CHECK (username <> '' AND username = lower(btrim(username))),
    password_hash text NOT NULL CHECK (password_hash <> ''),
    enabled boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE user_role (
    user_id uuid NOT NULL REFERENCES app_user (id) ON DELETE RESTRICT,
    role_name text NOT NULL CHECK (role_name = 'VIEWER'),
    PRIMARY KEY (user_id, role_name)
);

-- Compose creates the read-only runtime login before migrations run.
DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'runtime') THEN
        GRANT SELECT ON app_user, user_role TO runtime;
    END IF;
END $$;
