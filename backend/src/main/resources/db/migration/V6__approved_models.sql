ALTER TABLE model_asset ADD COLUMN acquired_on date;

CREATE TABLE model_content (
    asset_id uuid PRIMARY KEY REFERENCES model_asset (id) ON DELETE RESTRICT,
    content bytea NOT NULL CHECK (octet_length(content) BETWEEN 28 AND 67108864)
);

CREATE FUNCTION verify_model_content() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    PERFORM FROM model_asset
    WHERE id = NEW.asset_id AND asset_kind = 'MODEL' AND approval_status = 'APPROVED'
      AND acquired_on IS NOT NULL AND file_size_bytes = octet_length(NEW.content)
      AND lower(processed_sha256) = encode(sha256(NEW.content), 'hex')
    FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Missing approval or mismatched model content' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER verify_model_content BEFORE INSERT ON model_content
    FOR EACH ROW EXECUTE FUNCTION verify_model_content();

CREATE FUNCTION prevent_model_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Registered models are immutable' USING ERRCODE = '23514';
END $$;

CREATE TRIGGER immutable_content BEFORE UPDATE OR DELETE OR TRUNCATE ON model_content
    FOR EACH STATEMENT EXECUTE FUNCTION prevent_model_change();

-- Approval may be revoked without rewriting the content or its provenance.
CREATE FUNCTION protect_model_provenance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT FROM model_content WHERE asset_id = OLD.id) AND
       (to_jsonb(OLD) - ARRAY['approval_status','approved_model_id','approved_texture_id'])
       IS DISTINCT FROM
       (to_jsonb(NEW) - ARRAY['approval_status','approved_model_id','approved_texture_id']) THEN
        RAISE EXCEPTION 'Registered model metadata is immutable' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER immutable_model_metadata AFTER UPDATE ON model_asset
    FOR EACH ROW EXECUTE FUNCTION protect_model_provenance();

DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'runtime') THEN
        GRANT SELECT ON model_content TO runtime;
    END IF;
END $$;

-- A catalogue model must have both approval (V3) and verified, retrievable bytes.
ALTER TABLE part_definition ADD CONSTRAINT registered_model
    FOREIGN KEY (model_asset_id) REFERENCES model_content(asset_id) ON DELETE RESTRICT;
