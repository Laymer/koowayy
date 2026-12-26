-- Keep the backfill and trigger installation in the same Flyway transaction.
-- Readers can continue while publishers wait for the counts to become visible.
LOCK TABLE part_instance IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE definition_occurrence_count (
    definition_id uuid PRIMARY KEY REFERENCES part_definition (id) ON DELETE CASCADE,
    total bigint NOT NULL CHECK (total >= 0)
);

INSERT INTO definition_occurrence_count (definition_id, total)
SELECT definition_id, count(*) FROM part_instance GROUP BY definition_id;

-- Capture the schema used for this installation, including upgrades outside public.
-- Transition relations contain only rows actually changed by this event, even
-- when one INSERT ... ON CONFLICT causes both insert and update triggers to fire.
CREATE FUNCTION maintain_definition_occurrences() RETURNS trigger
LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
DECLARE
    change record;
BEGIN
    IF TG_OP = 'TRUNCATE' THEN
        DELETE FROM definition_occurrence_count;
    ELSIF TG_OP = 'INSERT' THEN
        INSERT INTO definition_occurrence_count AS c (definition_id, total)
        SELECT definition_id, count(*) FROM added GROUP BY definition_id ORDER BY definition_id
        ON CONFLICT (definition_id) DO UPDATE SET total = c.total + EXCLUDED.total;
    ELSIF TG_OP = 'DELETE' THEN
        UPDATE definition_occurrence_count c SET total = c.total - d.removed
        FROM (SELECT definition_id, count(*) AS removed FROM dropped GROUP BY definition_id) d
        WHERE c.definition_id = d.definition_id;
    ELSE
        -- Ignore position and property updates. Apply net changes in key order
        -- so opposite moves acquire count row locks in the same order.
        FOR change IN
            SELECT definition_id, sum(delta) AS delta
            FROM (
                SELECT definition_id, 1 AS delta FROM added
                UNION ALL
                SELECT definition_id, -1 AS delta FROM dropped
            ) events
            GROUP BY definition_id HAVING sum(delta) <> 0 ORDER BY definition_id
        LOOP
            IF change.delta > 0 THEN
                INSERT INTO definition_occurrence_count AS c (definition_id, total)
                VALUES (change.definition_id, change.delta)
                ON CONFLICT (definition_id) DO UPDATE SET total = c.total + EXCLUDED.total;
            ELSE
                UPDATE definition_occurrence_count SET total = total + change.delta
                WHERE definition_id = change.definition_id;
            END IF;
        END LOOP;
    END IF;
    RETURN NULL;
END $$;

CREATE TRIGGER count_inserted_parts AFTER INSERT ON part_instance
    REFERENCING NEW TABLE AS added
    FOR EACH STATEMENT EXECUTE FUNCTION maintain_definition_occurrences();
CREATE TRIGGER count_updated_parts AFTER UPDATE ON part_instance
    REFERENCING OLD TABLE AS dropped NEW TABLE AS added
    FOR EACH STATEMENT EXECUTE FUNCTION maintain_definition_occurrences();
CREATE TRIGGER count_deleted_parts AFTER DELETE ON part_instance
    REFERENCING OLD TABLE AS dropped
    FOR EACH STATEMENT EXECUTE FUNCTION maintain_definition_occurrences();
CREATE TRIGGER clear_part_counts AFTER TRUNCATE ON part_instance
    FOR EACH STATEMENT EXECUTE FUNCTION maintain_definition_occurrences();

DO $$
BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'runtime') THEN
        GRANT SELECT ON definition_occurrence_count TO runtime;
    END IF;
END $$;
