# Million-part query plans

Measured 27 December 2026 at 07:50 UTC after concurrent navigation.
Build `835bfcd4462d0646018191baf74b6187e78a32f2` had a single published
million-part fixture at revision 1. PostgreSQL 19.0 used 8 KiB blocks and
4 MiB of work memory. Each query ran once under the runtime role in a
read-only repeatable-read transaction. Each SQL statement matches the source
at that commit after substituting real plant, root, assembly and part values.

| Query | Rows | Plan ms | Execute ms | Shared hits | Shared reads | Temp reads | Temp writes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| SceneBuilder root IDs | 100 | 0.090 | 0.071 | 10 | 2 | 0 | 0 |
| TILE-001 hierarchy | 1,026 | 0.212 | 4.148 | 3,188 | 72 | 0 | 0 |
| TILE-001 parts | 10,000 | 0.374 | 27.499 | 1,723 | 1,724 | 0 | 0 |
| TILE-001 assembly details | 1,026 | 0.174 | 3.267 | 2,353 | 732 | 0 | 0 |
| PlantQueries root list and counts | 100 | 0.501 | 535.321 | 318,323 | 13,188 | 6,582 | 7,108 |
| PlantQueries part row by ID | 1 | 0.109 | 0.040 | 2 | 2 | 0 | 0 |

Scene preparation found root IDs by an index-only scan of `assembly_children`.
TILE-001 used the same index to traverse the hierarchy. Its 1,026 assembly
IDs selected 10,000 parts with a bitmap scan of `part_instance_assembly`.
The sort used 2,103 KiB of memory. Loading assembly details used
`assembly_plant_id_id_key`. All four queries stayed within memory for
sorts and used no temporary blocks.

The separate read API root-list query still visited 102,600 assemblies
and scanned all 1,000,000 part rows. It wrote 7,108 temporary blocks.
The individual part lookup used `part_instance_plant_id_id_key`.

These are post-installation SQL spot checks with literal parameters.
Server-side prepared plan selection, cache state and the timing of table
statistics can change results on another run. Shared reads may come from
the OS cache. Counts come from the top execution node, excluding planning.
Times exclude result serialization, JDBC mapping, the part definition query
and HTTP transfer. The query plans do not establish peak application memory.

## Reproduce

From the repository root, set the Compose project to the million-part
installation. Run these statements after timing navigation.

```sh
project=bench-million
dir=docs/evidence/p11-million/queries
for query in "$dir/scoped.sql" "$dir/runtime.sql"
do
  docker compose -p "$project" exec -T postgres \
    psql -X -U postgres -d koowayy -v ON_ERROR_STOP=1 -qAt < "$query"
done
```

The SQL files use `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)`.
To read text plans, omit `, FORMAT JSON`. The `ids` setup outside EXPLAIN
reconstructs the single ordered UUID array bound by the Java application.
The part row is first in instance-code order. The sanitized `plans.json`
contains counts, timings and plan structure.
