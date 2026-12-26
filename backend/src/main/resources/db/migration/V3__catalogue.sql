CREATE TABLE part_category (
    id uuid PRIMARY KEY,
    code text NOT NULL UNIQUE CHECK (btrim(code) <> ''),
    name text NOT NULL CHECK (btrim(name) <> ''),
    description text NOT NULL DEFAULT '',
    property_schema jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(property_schema) = 'object'),
    property_metadata jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(property_metadata) = 'object')
);

-- A texture needs the same provenance as a model but has no physical bounding box.
CREATE TABLE model_asset (
    id uuid PRIMARY KEY,
    asset_kind text NOT NULL DEFAULT 'MODEL' CHECK (asset_kind IN ('MODEL', 'TEXTURE')),
    storage_key text NOT NULL UNIQUE CHECK (btrim(storage_key) <> ''),
    original_filename text NOT NULL CHECK (btrim(original_filename) <> ''),
    source_url text NOT NULL CHECK (btrim(source_url) <> ''),
    author text NOT NULL CHECK (btrim(author) <> ''),
    licence_id text NOT NULL CHECK (btrim(licence_id) <> ''),
    licence_url text NOT NULL CHECK (btrim(licence_url) <> ''),
    original_sha256 text NOT NULL CHECK (original_sha256 ~ '^[0-9a-fA-F]{64}$'),
    processed_sha256 text NOT NULL CHECK (processed_sha256 ~ '^[0-9a-fA-F]{64}$'),
    file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0),
    triangle_count bigint CHECK (triangle_count > 0),
    length_mm numeric CHECK (length_mm > 0 AND length_mm < 'Infinity'),
    width_mm numeric CHECK (width_mm > 0 AND width_mm < 'Infinity'),
    height_mm numeric CHECK (height_mm > 0 AND height_mm < 'Infinity'),
    normalization jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(normalization) = 'object'),
    processing_history jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(processing_history) = 'array'),
    approval_status text NOT NULL DEFAULT 'PENDING'
        CHECK (approval_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    -- Only approved IDs of the appropriate kind are eligible foreign key targets.
    -- Revoking approval while a definition or material still uses the asset also fails.
    approved_model_id uuid GENERATED ALWAYS AS (
        CASE WHEN asset_kind = 'MODEL' AND approval_status = 'APPROVED' THEN id END
    ) STORED UNIQUE,
    approved_texture_id uuid GENERATED ALWAYS AS (
        CASE WHEN asset_kind = 'TEXTURE' AND approval_status = 'APPROVED' THEN id END
    ) STORED UNIQUE,
    CONSTRAINT model_measurements CHECK (
        (asset_kind = 'MODEL' AND num_nonnulls(triangle_count, length_mm, width_mm, height_mm) = 4)
        OR (asset_kind = 'TEXTURE' AND num_nonnulls(triangle_count, length_mm, width_mm, height_mm) = 0)
    )
);

CREATE FUNCTION reject_storage_key_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Asset storage keys are immutable' USING ERRCODE = 'check_violation';
END
$$;

CREATE TRIGGER immutable_storage_key BEFORE UPDATE OF storage_key ON model_asset
    FOR EACH ROW WHEN (OLD.storage_key IS DISTINCT FROM NEW.storage_key)
    EXECUTE FUNCTION reject_storage_key_change();

CREATE TABLE material (
    id uuid PRIMARY KEY,
    code text NOT NULL UNIQUE CHECK (btrim(code) <> ''),
    name text NOT NULL CHECK (btrim(name) <> ''),
    description text NOT NULL DEFAULT '',
    base_colour text NOT NULL CHECK (base_colour ~ '^#[0-9A-Fa-f]{6}$'),
    metalness finite_float NOT NULL CHECK (metalness BETWEEN 0 AND 1),
    roughness finite_float NOT NULL CHECK (roughness BETWEEN 0 AND 1),
    texture_id uuid REFERENCES model_asset (approved_texture_id) ON DELETE RESTRICT
);

-- The initializer registers each supported version and validates its parameters
-- before writing definitions. The FK enforces registration for later writes too.
CREATE TABLE geometry_generator (
    name text NOT NULL CHECK (name ~ '^[a-z][a-z0-9]*(-[a-z0-9]+)*$'),
    version integer NOT NULL CHECK (version > 0),
    PRIMARY KEY (name, version)
);

CREATE TABLE part_definition (
    id uuid PRIMARY KEY,
    code text NOT NULL UNIQUE CHECK (btrim(code) <> ''),
    name text NOT NULL CHECK (btrim(name) <> ''),
    description text NOT NULL DEFAULT '',
    category_id uuid NOT NULL REFERENCES part_category (id) ON DELETE RESTRICT,
    material_id uuid NOT NULL REFERENCES material (id) ON DELETE RESTRICT,
    length_mm numeric NOT NULL CHECK (length_mm > 0 AND length_mm < 'Infinity'),
    width_mm numeric NOT NULL CHECK (width_mm > 0 AND width_mm < 'Infinity'),
    height_mm numeric NOT NULL CHECK (height_mm > 0 AND height_mm < 'Infinity'),
    weight_kg numeric NOT NULL CHECK (weight_kg > 0 AND weight_kg < 'Infinity'),
    geometry_type text NOT NULL,
    geometry_generator text,
    geometry_version integer,
    geometry_parameters jsonb,
    model_asset_id uuid REFERENCES model_asset (approved_model_id) ON DELETE RESTRICT,
    specific_properties jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(specific_properties) = 'object'),
    default_failure_percent probability_percent NOT NULL,
    default_failure_period probability_period NOT NULL,
    revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
    FOREIGN KEY (geometry_generator, geometry_version)
        REFERENCES geometry_generator (name, version) ON DELETE RESTRICT,
    CONSTRAINT definition_geometry CHECK (
        (geometry_type = 'GENERATED'
            AND geometry_generator IS NOT NULL AND geometry_version IS NOT NULL
            AND geometry_parameters IS NOT NULL AND jsonb_typeof(geometry_parameters) = 'object'
            AND geometry_parameters <> '{}' AND model_asset_id IS NULL)
        OR (geometry_type = 'MODEL_FILE' AND model_asset_id IS NOT NULL
            AND geometry_generator IS NULL AND geometry_version IS NULL AND geometry_parameters IS NULL)
    )
);

CREATE INDEX part_definition_category_name_idx ON part_definition (category_id, name, id);
CREATE INDEX part_definition_name_idx ON part_definition (name, id);
CREATE INDEX part_definition_material_idx ON part_definition (material_id);
CREATE INDEX part_definition_asset_idx ON part_definition (model_asset_id) WHERE model_asset_id IS NOT NULL;
CREATE INDEX material_texture_idx ON material (texture_id) WHERE texture_id IS NOT NULL;
