BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL ROLE runtime;
SET LOCAL statement_timeout = '90s';
SET LOCAL lock_timeout = '5s';
SET LOCAL TIME ZONE 'UTC';
SELECT current_user, current_database(), scene_revision FROM plant;
SELECT 'root', name FROM assembly WHERE code='TILE-001';
SELECT 'published', scene_revision, jsonb_array_length(payload->'rootAssemblies'),
       payload->'rootAssemblies'->0->>'name' FROM scene_manifest;
SELECT 'members', count(*), count(distinct part_instance_id) FROM scene_chunk_member;
SELECT 'summaries', count(*), min(scene_revision),max(scene_revision) FROM assembly_summary;
SELECT 'chunks', count(*), min(scene_revision), max(scene_revision), sum(instance_count) FROM scene_chunk;
SELECT 'inventory', sum(total) FROM definition_occurrence_count;
-- Each component hashes all row values, ordered by the primary key. Hash each row
-- before aggregating to avoid collecting multiple gigabytes of scene JSON.
SELECT 'plant',count(*),encode(sha256(string_agg(
    sha256(convert_to(t::text,'UTF8')), ''::bytea ORDER BY id)), 'hex') FROM plant t;
SELECT 'assembly',count(*),encode(sha256(string_agg(
    sha256(convert_to(t::text,'UTF8')), ''::bytea ORDER BY id)), 'hex') FROM assembly t;
SELECT 'part_instance',count(*),encode(sha256(string_agg(
    sha256(convert_to(t::text,'UTF8')), ''::bytea ORDER BY id)), 'hex') FROM part_instance t;
SELECT 'definition_occurrence_count',count(*),encode(sha256(string_agg(
    sha256(convert_to(t::text,'UTF8')), ''::bytea ORDER BY definition_id)), 'hex') FROM definition_occurrence_count t;
SELECT 'assembly_summary',count(*),encode(sha256(string_agg(
    sha256(convert_to(t::text,'UTF8')), ''::bytea ORDER BY assembly_id,scene_revision)), 'hex') FROM assembly_summary t;
SELECT 'scene_manifest',count(*),encode(sha256(string_agg(
    sha256(convert_to(t::text,'UTF8')), ''::bytea ORDER BY plant_id,scene_revision)), 'hex') FROM scene_manifest t;
SELECT 'scene_chunk',count(*),encode(sha256(string_agg(
    sha256(convert_to(t::text,'UTF8')), ''::bytea ORDER BY id)), 'hex') FROM scene_chunk t;
SELECT 'scene_chunk_member',count(*),encode(sha256(string_agg(
    sha256(convert_to(t::text,'UTF8')), ''::bytea ORDER BY chunk_id,part_instance_id)), 'hex') FROM scene_chunk_member t;
COMMIT;
