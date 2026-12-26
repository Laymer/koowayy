CREATE ROLE migrator LOGIN;
CREATE ROLE runtime LOGIN;
REVOKE ALL ON DATABASE koowayy FROM PUBLIC;
GRANT CONNECT ON DATABASE koowayy TO migrator, runtime;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO migrator;
GRANT USAGE ON SCHEMA public TO runtime;

-- Read the generated secrets server-side so they never appear in SQL logs.
DO $$
BEGIN
    EXECUTE format('ALTER ROLE migrator PASSWORD %L',
        pg_read_file('/credentials/migrator/spring.datasource.password'));
    EXECUTE format('ALTER ROLE runtime PASSWORD %L',
        pg_read_file('/credentials/runtime/spring.datasource.password'));
END $$;
