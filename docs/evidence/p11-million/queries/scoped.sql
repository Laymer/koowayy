-- 835bfcd, SceneBuilder.java lines 141, 181-190, 206-207 and 247.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL ROLE runtime;
SET LOCAL statement_timeout = '30s';
SELECT id AS plant,scene_revision AS revision FROM plant
WHERE id='ba0835b7-82f3-30cc-ad72-67cf2ae59f36' AND code='KDH-001'
  AND description='DN100 valve million-part fixture' \gset
SELECT id AS root FROM assembly
WHERE plant_id=:'plant' AND code='TILE-001' AND parent_assembly_id IS NULL \gset

EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
SELECT id FROM assembly WHERE plant_id=:'plant' AND parent_assembly_id IS NULL ORDER BY sort_order,id;

EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
WITH RECURSIVE hierarchy AS (
  SELECT a.id,a.plant_id,a.parent_assembly_id,a.position_x,a.position_y,a.position_z,
         a.rotation_x,a.rotation_y,a.rotation_z,0 AS depth
  FROM assembly a WHERE plant_id=:'plant' AND id=:'root'
  UNION ALL
  SELECT a.id,a.plant_id,a.parent_assembly_id,a.position_x,a.position_y,a.position_z,
         a.rotation_x,a.rotation_y,a.rotation_z,h.depth+1
  FROM assembly a JOIN hierarchy h
    ON a.plant_id=h.plant_id AND a.parent_assembly_id=h.id
) SELECT * FROM hierarchy ORDER BY depth,id;

-- Rebuild the Java array outside EXPLAIN. Pass it as a single uuid[].
WITH RECURSIVE tree(id,depth) AS (
  SELECT :'root'::uuid,0
  UNION ALL SELECT a.id,t.depth+1 FROM assembly a JOIN tree t ON a.parent_assembly_id=t.id
  WHERE a.plant_id=:'plant'
) SELECT array_agg(id ORDER BY depth,id) AS ids FROM tree \gset

EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
SELECT * FROM part_instance WHERE plant_id=:'plant' AND parent_assembly_id=ANY(:'ids'::uuid[])
ORDER BY instance_code,id;

EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
SELECT * FROM assembly WHERE plant_id=:'plant' AND id=ANY(:'ids'::uuid[]) ORDER BY sort_order,id;
SELECT json_build_object(
  'server_version_num', current_setting('server_version_num'), 'block_bytes', current_setting('block_size'),
  'work_mem', current_setting('work_mem'), 'revision', :'revision'::int, 'ids', cardinality(:'ids'::uuid[]));
ROLLBACK;
