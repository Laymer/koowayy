-- PostgreSQL orders NaN above positive infinity.
CREATE DOMAIN finite_float AS double precision
    CHECK (VALUE > '-Infinity' AND VALUE < 'Infinity');

CREATE DOMAIN probability_percent AS numeric(12, 9)
    CHECK (VALUE BETWEEN 0 AND 100);

CREATE DOMAIN probability_period AS text
    CHECK (VALUE IN ('DAY', 'MONTH', 'YEAR'));

-- Bounds remain NULL until preparation has computed them in world space.
CREATE FUNCTION valid_world_bounds(box jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT AS $$
    SELECT (
        jsonb_typeof(box) = 'object'
        AND box - ARRAY['min', 'max'] = '{}'::jsonb
        AND (box->'min') - ARRAY['x', 'y', 'z'] = '{}'::jsonb
        AND (box->'max') - ARRAY['x', 'y', 'z'] = '{}'::jsonb
        AND NOT EXISTS (
            SELECT FROM unnest(ARRAY['x', 'y', 'z']) AS coordinate(axis)
            WHERE jsonb_typeof(box->'min'->axis) IS DISTINCT FROM 'number'
               OR jsonb_typeof(box->'max'->axis) IS DISTINCT FROM 'number'
               OR box->'min'->axis > box->'max'->axis
        )
    ) IS TRUE
$$;

CREATE TABLE plant (
    id uuid PRIMARY KEY,
    code text NOT NULL UNIQUE CHECK (btrim(code) <> ''),
    name text NOT NULL CHECK (btrim(name) <> ''),
    description text NOT NULL DEFAULT '',
    scene_revision bigint NOT NULL DEFAULT 1 CHECK (scene_revision > 0),
    bounds jsonb CHECK (valid_world_bounds(bounds)),
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE assembly (
    id uuid PRIMARY KEY,
    plant_id uuid NOT NULL REFERENCES plant (id) ON DELETE RESTRICT,
    parent_assembly_id uuid,
    code text NOT NULL CHECK (btrim(code) <> ''),
    name text NOT NULL CHECK (btrim(name) <> ''),
    description text NOT NULL DEFAULT '',
    assembly_type text NOT NULL CHECK (btrim(assembly_type) <> ''),
    position_x finite_float NOT NULL DEFAULT 0,
    position_y finite_float NOT NULL DEFAULT 0,
    position_z finite_float NOT NULL DEFAULT 0,
    rotation_x finite_float NOT NULL DEFAULT 0,
    rotation_y finite_float NOT NULL DEFAULT 0,
    rotation_z finite_float NOT NULL DEFAULT 0,
    bounds jsonb CHECK (valid_world_bounds(bounds)),
    properties jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(properties) = 'object'),
    sort_order integer NOT NULL DEFAULT 0,
    UNIQUE (plant_id, id),
    UNIQUE (plant_id, code),
    CHECK (id <> parent_assembly_id),
    FOREIGN KEY (plant_id, parent_assembly_id)
        REFERENCES assembly (plant_id, id) ON DELETE RESTRICT
);

CREATE INDEX assembly_children ON assembly (plant_id, parent_assembly_id, sort_order, id);

-- Check the final graph of each statement, including links between new rows.
CREATE FUNCTION check_assembly_hierarchy() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
    affected_plant uuid;
BEGIN
    -- Serialize competing edits in stable plant order. The write ensures a stale
    -- repeatable-read snapshot fails with a serialization error. At read committed
    -- the subsequent query gets a fresh snapshot after any wait.
    FOR affected_plant IN
        SELECT DISTINCT plant_id FROM changed WHERE parent_assembly_id IS NOT NULL ORDER BY plant_id
    LOOP
        UPDATE plant SET updated_at = clock_timestamp() WHERE id = affected_plant;
    END LOOP;

    -- UNION deduplicates visited edges per starting node and terminates on cycles.
    IF EXISTS (
        WITH RECURSIVE ancestors(start_id, ancestor_id) AS (
            SELECT id, parent_assembly_id FROM changed WHERE parent_assembly_id IS NOT NULL
            UNION
            SELECT a.start_id, p.parent_assembly_id
            FROM ancestors a JOIN assembly p ON p.id = a.ancestor_id
            WHERE p.parent_assembly_id IS NOT NULL
        )
        SELECT FROM ancestors WHERE start_id = ancestor_id
    ) THEN
        RAISE EXCEPTION 'Assembly hierarchy cannot contain a cycle' USING ERRCODE = '23514';
    END IF;
    RETURN NULL;
END $$;

CREATE TRIGGER assembly_insert_hierarchy
AFTER INSERT ON assembly REFERENCING NEW TABLE AS changed
FOR EACH STATEMENT EXECUTE FUNCTION check_assembly_hierarchy();

CREATE TRIGGER assembly_update_hierarchy
AFTER UPDATE ON assembly REFERENCING NEW TABLE AS changed
FOR EACH STATEMENT EXECUTE FUNCTION check_assembly_hierarchy();
