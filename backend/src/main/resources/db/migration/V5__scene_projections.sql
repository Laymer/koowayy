-- Replace a plant's projections and publish plant.scene_revision in one transaction.
CREATE TABLE scene_manifest (
    plant_id uuid NOT NULL REFERENCES plant (id) ON DELETE RESTRICT,
    scene_revision bigint NOT NULL CHECK (scene_revision > 0),
    payload jsonb NOT NULL,
    PRIMARY KEY (plant_id, scene_revision),
    CHECK (payload @> jsonb_build_object('plantId', plant_id, 'sceneRevision', scene_revision))
);

CREATE TABLE scene_chunk (
    id uuid PRIMARY KEY,
    plant_id uuid NOT NULL,
    scene_revision bigint NOT NULL,
    parent_chunk_id uuid CHECK (parent_chunk_id <> id),
    assembly_id uuid NOT NULL,
    bounds jsonb NOT NULL CHECK (valid_world_bounds(bounds)),
    geometric_error finite_float NOT NULL CHECK (geometric_error >= 0),
    level text NOT NULL CHECK (level IN ('L0', 'L1', 'L2', 'L3', 'L4')),
    instance_count integer NOT NULL CHECK (instance_count >= 0),
    payload jsonb NOT NULL,
    UNIQUE (plant_id, id),
    UNIQUE (plant_id, scene_revision, id),
    FOREIGN KEY (plant_id, scene_revision)
        REFERENCES scene_manifest (plant_id, scene_revision) ON DELETE CASCADE,
    FOREIGN KEY (plant_id, scene_revision, parent_chunk_id)
        REFERENCES scene_chunk (plant_id, scene_revision, id),
    FOREIGN KEY (plant_id, assembly_id) REFERENCES assembly (plant_id, id) ON DELETE RESTRICT,
    CHECK (payload @> jsonb_build_object(
        'plantId', plant_id, 'sceneRevision', scene_revision,
        'chunk', jsonb_build_object('id', id, 'assemblyId', assembly_id,
            'level', level, 'instanceCount', instance_count)))
);

CREATE INDEX scene_chunk_children ON scene_chunk (plant_id, scene_revision, parent_chunk_id);
CREATE INDEX scene_chunk_assembly ON scene_chunk (plant_id, assembly_id);

-- A chunk may contain only instances from its own plant.
ALTER TABLE part_instance ADD UNIQUE (plant_id, id);

CREATE TABLE scene_chunk_member (
    plant_id uuid NOT NULL,
    chunk_id uuid NOT NULL,
    part_instance_id uuid NOT NULL,
    sort_order integer NOT NULL CHECK (sort_order >= 0),
    bounds jsonb NOT NULL CHECK (valid_world_bounds(bounds)),
    PRIMARY KEY (chunk_id, part_instance_id),
    UNIQUE (chunk_id, sort_order),
    FOREIGN KEY (plant_id, chunk_id) REFERENCES scene_chunk (plant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (plant_id, part_instance_id) REFERENCES part_instance (plant_id, id) ON DELETE RESTRICT
);

CREATE INDEX scene_member_instance ON scene_chunk_member (part_instance_id, chunk_id);

CREATE TABLE assembly_summary (
    assembly_id uuid NOT NULL REFERENCES assembly (id) ON DELETE RESTRICT,
    scene_revision bigint NOT NULL CHECK (scene_revision > 0),
    direct_child_count integer NOT NULL CHECK (direct_child_count >= 0),
    descendant_assembly_count integer NOT NULL CHECK (descendant_assembly_count >= direct_child_count),
    descendant_part_count integer NOT NULL CHECK (descendant_part_count >= 0),
    world_matrix jsonb NOT NULL CHECK (jsonb_array_length(world_matrix) = 16
        AND NOT jsonb_path_exists(world_matrix, '$[*] ? (@.type() != "number")')),
    bounds jsonb NOT NULL CHECK (valid_world_bounds(bounds)),
    PRIMARY KEY (assembly_id, scene_revision)
);

DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'runtime') THEN
        GRANT SELECT ON scene_manifest, scene_chunk, scene_chunk_member, assembly_summary TO runtime;
    END IF;
END $$;
