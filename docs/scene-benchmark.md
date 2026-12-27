# Scene API benchmark

Use Node.js 24 and the [local Compose setup](../README.md) from the repository root.
This measures authenticated HTTP reads of published scene data. Run the hardware
browser benchmark in plan §14 separately for interaction and rendering metrics.

## Run the fixtures

Use separate project names to keep each fixture's database and credentials
together. Enter a local viewer password of at least 12 characters in Bash.
The benchmark reads the exported environment directly, including when Compose
also has a local `.env` file.

```bash
read -rs KOOWAYY_VIEWER_PASSWORD
export KOOWAYY_VIEWER_PASSWORD
KOOWAYY_FIXTURE=station KOOWAYY_PORT=8080 docker compose -p bench-station up --build --wait
BENCH_FIXTURE=station node scripts/scene-benchmark.mjs http://127.0.0.1:8080 > station.json
KOOWAYY_FIXTURE=stress KOOWAYY_PORT=8081 docker compose -p bench-stress up --build --wait
BENCH_FIXTURE=stress node scripts/scene-benchmark.mjs http://127.0.0.1:8081 > stress.json
KOOWAYY_FIXTURE=stress-million KOOWAYY_PORT=8082 docker compose -p bench-million up --build --wait --wait-timeout 480
KOOWAYY_FIXTURE=stress-million docker compose -p bench-million run --rm --no-deps initialize
BENCH_FIXTURE=stress-million BENCH_RUNS=1 BENCH_WARMUP=0 \
  node --max-old-space-size=64 scripts/scene-benchmark.mjs http://127.0.0.1:8082 > million.json
unset KOOWAYY_VIEWER_PASSWORD
```

Use `BENCH_FIXTURE=demo` on the default three-facility installation. The script
checks the identity and inventory of Kőris, Mátra and Harbor City before traversal.
For a single fixture, choose `joint`, `station`, `nuclear`, `stress` or `stress-million`.

```bash
BENCH_FIXTURE=demo node scripts/scene-benchmark.mjs http://127.0.0.1:8080 > demo.json
BENCH_FIXTURE=demo node scripts/scene-benchmark.mjs http://127.0.0.1:8080 MNP-001 > matra.json
BENCH_FIXTURE=demo node scripts/scene-benchmark.mjs http://127.0.0.1:8080 HBC-001 > harbor.json
```

The joint and both stress fixtures reuse the Kőris UUID. Keep the fixture setting
on every initializer run and use distinct Compose projects.

The million-part command is one verification pass. It checks the identities
of all 100 tiles, all 1,000,000 part codes and their deterministic UUIDs,
400,000 washers, 5,100 chunks and revision consistency. A fresh installation
should remain at revision 1 after the second initializer. For plants above
100,000 parts, the client stores the UUID index in a private temporary SQLite
database with a 4 MiB page cache. It closes the file on success or error.
The Node option limits old space only. Allow additional memory for buffers
and disk space for the index. The manual **Stress fixture** workflow accepts
`stress-million`. Weekly runs retain `stress`.

See the [installation measurements and limitations](evidence/p11-million/README.md).

Supply an optional second argument after the origin to select a single plant
by exact code or UUID. The default is all accessible plants. Use HTTPS
outside loopback. The script signs in once as `viewer` (override with
`KOOWAYY_VIEWER_USERNAME`), keeps cookies in memory, obtains fresh CSRF
tokens for login and logout, and signs out after the run. No npm install is needed.

Set `BENCH_WARMUP` (default 1) and `BENCH_RUNS` (default 5) to change the number
of full traversals per plant. Keep at least five measured passes for comparisons.
Save the JSON reports outside version control along with the commit, machine,
Docker CPU and memory limits, date and server configuration.

## Read the report

Each pass fetches a fresh manifest, then visits every root and child in breadth-first
order with one request at a time. Every response must match the plant and revision.
Each descriptor must match its chunk and count only directly included instances.
The script checks assembly, definition and material references for parts, checks
proxy materials, rejects duplicate chunk or part IDs, and compares unique instance
count with the plant's published part count. A failed check exits nonzero. Run
against a stable revision.

- `manifest` measures the initial proxy overview. `manifestAndRoots` adds all
  root bodies once per pass to show the upper bound before deeper requests.
- `allChunks` includes routing nodes. `detail` covers every chunk with at least
  one instance. Statistics pool individual requests across measured passes.
  Median averages the middle pair for even counts. The p95 is nearest rank.
- `ms` runs from request issuance through receipt of the final byte, including
  server work and transport. Authentication, plant discovery, local decompression,
  JSON parsing and integrity checks are outside the timed interval.
- `wallMs` covers the whole traversal, including validation. `decodeMs` measures
  synchronous gzip decompression when needed, conversion to text and JSON
  parsing. `firstWarmup` separates the first traversal when warmup is enabled.
  Restart the application to measure the first traversal of a fresh process.
- `wireBytes` counts actual response body bytes excluding headers and framing.
  The client requests gzip. Small bodies may arrive uncompressed, so compare
  `gzipResponses` with `requests`. `decodedBytes` counts uncompressed JSON bytes.
  Model files and frontend assets are outside this measurement.
- `withinBudget` applies §14's 500 KiB limit to both the largest manifest and the combined manifest and root transfers,
  250 KiB typical detail limit to median detail bytes, and 200 ms limit to
  detail p95. Budget misses are reported as false and leave the report available.

## Measure authenticated navigation

Export the same viewer password again if you unset it after traversal.
Use a stable station or stress installation.
Run these commands once per candidate and repeat in reverse candidate order.
Use the same client version for every build. The following example uses
the stress deployment above. For the larger installation substitute
`BENCH_FIXTURE=stress-million` and port 8082 on both commands.

```bash
BENCH_FIXTURE=stress BENCH_VIEWERS=1 BENCH_WARMUP=12 BENCH_RUNS=40 \
  node scripts/navigation-benchmark.mjs http://127.0.0.1:8081 > single.json
BENCH_FIXTURE=stress BENCH_VIEWERS=20 BENCH_WARMUP=2 BENCH_RUNS=10 \
  node scripts/navigation-benchmark.mjs http://127.0.0.1:8081 > concurrent.json
```

Each session uses its own cookies and makes 11 sequential reads per cycle.
It opens the plant list, root assemblies, manifest, first root and first child,
searches for `PW-W-17`, reads the first, middle and last occurrence pages,
then checks the last part and its location. Authentication and logout are
outside the timer. Sessions advance independently after the warmup phase.
Cycle `wallMs` includes local decoding and assertions. Endpoint `ms` ends at
the last byte. Throughput divides all measured reads by elapsed wall time.
One Node process shares synchronous decoding across all viewers.

Compare `firstCycleSha256` for the same fixture and revision. It covers the
parsed responses of the first measured cycle for the first viewer, with
sorted object keys and original array order. The script computes the hash
outside the timer. Use this workload to investigate server costs and the
[example results](evidence/p11-catalogue/README.md). Browser interactivity
and sustained capacity require separate tests.

## Inspect database execution

To separate PostgreSQL work from transport and application costs, inspect the
manifest and the largest transferred chunk on the same revision. The following
uses the first result and the runtime role. Change both variables for the stress
run. PostgreSQL 19's `SERIALIZE TEXT` includes output conversion. Record planning
and execution times and buffer reads separately from the HTTP statistics.

```bash
report=station.json
project=bench-station
docker compose -p "$project" exec -T postgres psql -X -U postgres -d koowayy \
  -v ON_ERROR_STOP=1 \
  -v plant="$(node -p "require('./$report').results[0].id")" \
  -v revision="$(node -p "require('./$report').results[0].revision")" \
  -v chunk="$(node -p "require('./$report').results[0].largestChunkId")" <<'SQL'
SET ROLE runtime;
EXPLAIN (ANALYZE, BUFFERS, SERIALIZE TEXT)
SELECT m.payload FROM plant p
JOIN scene_manifest m ON m.plant_id = p.id AND m.scene_revision = p.scene_revision
WHERE p.id = :'plant';
EXPLAIN (ANALYZE, BUFFERS, SERIALIZE TEXT)
SELECT p.scene_revision, c.payload FROM plant p
LEFT JOIN scene_chunk c ON c.plant_id = p.id AND c.scene_revision = p.scene_revision
    AND c.id = :'chunk' AND c.scene_revision = :'revision'
WHERE p.id = :'plant';
SQL
```

## P07-C01 measurements on 2026-12-26

Both fixtures passed all three API budgets. Detailed chunk p95 was **7.672 ms**
on the station and **3.944 ms** on the stress fixture. The largest gzip body
among detailed chunks was 20,031 bytes. These local runs establish a baseline
for serial requests with warm caches. Browser frame rate and concurrent load
require separate tests.

The P07-C01 working tree based on `78263a8` ran on an AMD Ryzen 9 9950X3D
under x86-64 WSL2 Linux 6.6.87.2. Docker Engine 29.8.2 reported 32 logical
CPUs and 31.2 GiB of memory with no per-container CPU or memory limits.
The station and stress application image IDs started with `4661003246da` and
`08e117e39f54` respectively. Node.js 24.19.0 ran one warmup and five measured
passes per fixture against separate Compose deployments of KDH-001 revision 1.

Every pass verified **10,937** unique station parts across 46 chunks (8 roots)
and **100,000** stress parts across 510 chunks (10 roots). All measured scene
responses used gzip. The stress traversal included 10 routing chunks per pass.
The manifest p95 is the slowest of five requests.

| Fixture and request | Samples | Median ms | p95 ms | Max ms | Median gzip bytes | Median decoded bytes |
|---|---:|---:|---:|---:|---:|---:|
| Station manifest | 5 | 3.242 | 5.821 | 5.821 | 1,757 | 7,736 |
| Station chunks (all detailed) | 230 | 4.786 | 7.672 | 16.786 | 14,474 | 146,896.5 |
| Stress manifest | 5 | 1.509 | 1.823 | 1.823 | 1,403 | 9,850 |
| Stress chunks (all) | 2,550 | 2.514 | 3.938 | 11.094 | 8,405.5 | 68,541.5 |
| Stress detailed chunks | 2,500 | 2.785 | 3.944 | 11.094 | 11,710.5 | 123,828.5 |

Including every root with the manifest raised station transfer to 93,768 bytes
(735,901 decoded) and stress transfer to 29,248 bytes (240,747 decoded).
Both totals stayed constant across the five passes.

### PostgreSQL 19.0 spot checks

One read-only execution of each query above used the runtime role after
the HTTP runs. All four plans returned one row and reported zero shared
blocks read from storage. Execution includes text serialization. The two
hit counts show the top plan node and serialization separately, excluding planning.

| Fixture and query | Planning ms | Execution ms | Serialization ms | Shared hits (plan / serialization) |
|---|---:|---:|---:|---:|
| Station manifest | 0.268 | 0.140 | 0.094 | 4 / 30 |
| Station largest chunk | 0.145 | 0.680 | 0.642 | 10 / 31 |
| Stress manifest | 0.324 | 0.165 | 0.109 | 4 / 30 |
| Stress largest chunk | 0.146 | 0.534 | 0.495 | 5 / 29 |

Both manifest lookups used the primary key. For the station, PostgreSQL
used `scene_chunk_children` and filtered 23 rows by ID. For the larger
stress fixture it used the unique index on plant, revision and chunk ID.

## Repeat the stress check in CI

The **Stress fixture** workflow runs the 100,000-part check weekly. In
Actions, choose `stress` or `stress-million` for a manual run. Both paths
initialize a fresh database twice, expect revision 1, check every part
and require all four HTTP budget checks to pass. The million-part option
also verifies all 100 tile identities and the washer count. Each run
compares the first navigation cycle across one and twenty sessions.
The workflow also runs the [Chromium stress journey](../e2e/README.md#stress-navigation-in-chromium)
on that installation after timing the API clients. Browser checks are reported separately.
Download the `stress-traversal` artifact within 30 days for all three reports.
A failed run may have only a partial report. Runner timings show server
regressions. Use a hardware-enabled browser for rendering measurements.

## Inspect service metrics

Set `BENCH_METRICS=1` for aggregate server readings after the measured
passes. The script makes one additional catalogue request, then reads
the following Actuator metrics using the same viewer session. The
metric list and other metrics remain inaccessible.

| Name under `/actuator/metrics/` | Interpretation |
| --- | --- |
| `application.started.time`, `application.ready.time` | Seconds to startup and readiness |
| `hikaricp.connections.active`, `hikaricp.connections.pending` | Connections in use and threads waiting at sampling time |
| `http.server.requests` | HTTP count and server time. Filter with `?tag=status:404` for a status count after that response occurs |
| `koowayy.query` | Scene or catalogue query and mapping time, including failed lookups. Filter with `?tag=area:scene` or `?tag=operation:definitions` |

Counters include other clients and warmup requests since process start.
Timers include a rolling maximum. A filter with no matching observations
can return 404. Use differences between readings for an interval. Keep
the HTTP transfer measurements above for response size and latency.
For initialization duration, use the completed Job duration from
`scripts/kind.sh status` or the Compose initializer's start and finish times.
