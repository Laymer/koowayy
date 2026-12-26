CREATE TABLE part_instance (
    id uuid PRIMARY KEY,
    plant_id uuid NOT NULL REFERENCES plant (id) ON DELETE RESTRICT,
    parent_assembly_id uuid NOT NULL,
    definition_id uuid NOT NULL REFERENCES part_definition (id) ON DELETE RESTRICT,
    instance_code text NOT NULL CHECK (btrim(instance_code) <> ''),
    position_x finite_float NOT NULL DEFAULT 0,
    position_y finite_float NOT NULL DEFAULT 0,
    position_z finite_float NOT NULL DEFAULT 0,
    rotation_x finite_float NOT NULL DEFAULT 0,
    rotation_y finite_float NOT NULL DEFAULT 0,
    rotation_z finite_float NOT NULL DEFAULT 0,
    failure_percent_override probability_percent,
    failure_period_override probability_period,
    properties jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(properties) = 'object'),
    UNIQUE (plant_id, instance_code),
    CHECK ((failure_percent_override IS NULL) = (failure_period_override IS NULL)),
    FOREIGN KEY (plant_id, parent_assembly_id)
        REFERENCES assembly (plant_id, id) ON DELETE RESTRICT
);

CREATE INDEX part_instance_assembly ON part_instance (plant_id, parent_assembly_id, instance_code);
CREATE INDEX part_instance_occurrences ON part_instance (definition_id, plant_id, instance_code);

-- The migrator owns the tables. The server has no write privileges.
-- Developer databases may use the single-role Testcontainers setup.
DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'runtime') THEN
        GRANT SELECT ON plant, assembly, part_category, material, geometry_generator,
            model_asset, part_definition, part_instance TO runtime;
    END IF;
END $$;
