-- 835bfcd, PlantQueries.java lines 108-127 with the root predicate and lines 181-184.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL ROLE runtime;
SET LOCAL statement_timeout = '30s';
SELECT id AS plant FROM plant WHERE id='ba0835b7-82f3-30cc-ad72-67cf2ae59f36'
  AND code='KDH-001' AND description='DN100 valve million-part fixture' \gset
SELECT id AS part FROM part_instance WHERE plant_id=:'plant' ORDER BY instance_code LIMIT 1 \gset

EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
WITH RECURSIVE selected AS (
  SELECT id, plant_id, parent_assembly_id, code, name, description, assembly_type,
         position_x, position_y, position_z, rotation_x, rotation_y, rotation_z,
         bounds, properties, sort_order
  FROM assembly WHERE plant_id = :'plant' AND parent_assembly_id IS NULL
), subtree(root, id) AS (
  SELECT id, id FROM selected
  UNION ALL
  SELECT s.root, a.id FROM subtree s
  JOIN assembly a ON a.plant_id = :'plant' AND a.parent_assembly_id = s.id
), counts AS (
  SELECT s.root, count(i.id) AS part_count FROM subtree s
  LEFT JOIN part_instance i ON i.plant_id = :'plant' AND i.parent_assembly_id = s.id
  GROUP BY s.root
)
SELECT a.*, c.part_count,
       (SELECT count(*) FROM assembly
        WHERE plant_id = :'plant' AND parent_assembly_id = a.id) AS child_count
FROM selected a JOIN counts c ON c.root = a.id
ORDER BY a.sort_order, a.id;

EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
SELECT parent_assembly_id, instance_code, definition_id, properties,
       position_x, position_y, position_z, rotation_x, rotation_y, rotation_z,
       failure_percent_override, failure_period_override
FROM part_instance WHERE plant_id = :'plant' AND id = :'part';
ROLLBACK;
