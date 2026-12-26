# P11-C02 catalogue measurements

On the 100,000-part fixture, the catalogue change cut a mixed API cycle
from **138.28 to 65.08 ms** for one viewer, a **2.12×** speedup. The cycle
includes three pages for a common fastener. A user who only views a scene
does not exercise the changed queries.

| Fixture | Sessions | Baseline mean ms | Catalogue mean ms | Baseline reads/s | Catalogue reads/s |
| --- | ---: | ---: | ---: | ---: | ---: |
| Station | 1 | 37.01 | 29.43 | 297 | 374 |
| Station | 20 | 83.32 | 81.12 | 2,516 | 2,617 |
| Stress | 1 | 138.28 | 65.08 | 80 | 169 |
| Stress | 20 | 190.84 | 105.36 | 1,092 | 2,027 |

The smaller station has 3,632 matching washers versus 40,000 in stress.
At 20 sessions the station result varied by round. Its second-round p95
rose from 100.02 to 122.92 ms. The two stress p95s fell from 251.15 and
225.48 ms to 165.12 and 143.14 ms. Two rounds offer limited evidence about
variance. No maximum sustainable throughput was established.

## Database work

For the stress fixture, one viewer requested pages of 25 occurrences in
ascending plant and instance code order. HTTP time ends at the last byte.
The SQL columns show median execution time in PostgreSQL, excluding planning,
transfer and mapping. The old page required a separate count each time.

| Offset | Baseline HTTP mean ms | Catalogue HTTP mean ms | Old page alone ms | New page with total ms | New instance rows read |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 0 | 8.24 | 1.58 | 0.092 | 0.115 | 25 |
| 20,000 | 25.96 | 5.19 | 17.972 | 3.197 | 20,000 |
| 39,975 | 46.31 | 1.62 | 38.536 | 0.163 | 25 |

The old count alone took 5.931 ms and visited 40,000 matching instances.
An isolated lookup of the new total with the same definition existence
check took 0.023 ms and checked seven summary rows. The last page now uses
a backward index scan. Middle offsets retain linear cost. Trigger maintenance
moves work into inventory writes. These timings describe reads only.

To inspect the plans, prepare the occurrence statements from each revision
of [CatalogueQueries](../../../backend/src/main/java/com/laymer/koowayy/catalogue/CatalogueQueries.java)
as the runtime role. Bind the definition UUID
`14e248b8-24f9-336b-8d01-5339115baf47`, size 25 and the offsets above as
`uuid`, `integer` and `bigint`. Use PostgreSQL's automatic plan selection
and `EXPLAIN (ANALYZE, BUFFERS, TIMING OFF, SUMMARY ON)`. Alternate statement
order on each sweep. Discard six warmup sweeps and take the median of 19
executions per offset or 57 for the counts.

## Conditions and limits

- On 26 December 2026, the same [Node client](../../scene-benchmark.md#measure-authenticated-navigation)
  exercised baseline `267e897` and catalogue `fb371df`. Both ran in Docker
  on a Ryzen 9 9950X3D under WSL with 32 logical CPUs, 33,460,178,944 bytes
  of Docker memory, Java 27, PostgreSQL 19 and Node 24.19.0. Other host
  activity was possible.
- For each fixture the applications shared a disposable database seeded
  on the baseline, migrated to V7 and vacuumed with statistics refreshed.
  Reads used revision 1. A separate fresh V7 stress installation initialized
  twice retained revision 1 and exact totals for all 100,000 parts.
- [Navigation records](cycles.csv) include two equal-sized rounds with
  reversed build order. Each viewer performed 12 warmups and 40 measured
  cycles alone or 2 warmups and 10 measured cycles at 20 sessions. Average
  the two cycle means. Divide 11 times the sum of cycles by total elapsed
  seconds for throughput. Each fixture has one matching first-cycle digest
  across the runs. Authentication and rendering are excluded.
- [Full scene traversals](traversals.csv) verified every identity once per
  pass, with one warmup and five measured passes. Both builds met all scene
  transfer and latency budgets. The scene path is unchanged. The station
  mean rose from 237.75 to 242.23 ms and stress fell from 2,269.98 to
  2,031.11 ms. Treat these differences as run variability.
- For a serial workload with baseline time T and unchanged client decoding
  cost D, even eliminating every other cost gives at most T / D speedup.
  Baseline stress traversal spent 286.326 ms decompressing and parsing JSON
  out of 2,269.978 ms. That gives **7.93×** under this assumption. A 1,000×
  target allows **2.270 ms** for the entire traversal. On the mixed cycle,
  1.185 ms of decoding alone exceeds its **0.138 ms** target. Changing the
  client, representation or workload changes these bounds.
- The [historical hardware run](../d3684e6/README.md) measured approximately
  59.9 submitted frames/s. On the [60 Hz display](../../../frontend/docs/performance.md)
  only 60 distinct complete refreshes/s are available. Faster rendering can
  free resources and improve responsiveness. This API experiment does not
  measure current FPS, million-part capacity or browser latency.
