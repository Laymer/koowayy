CREATE TABLE bootstrap_probe (
    id integer PRIMARY KEY,
    server_major integer NOT NULL
);

INSERT INTO bootstrap_probe (id, server_major)
VALUES (1, current_setting('server_version_num')::integer / 10000);
