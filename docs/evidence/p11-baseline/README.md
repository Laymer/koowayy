# P11-C01 baseline

The production sources and migrations match `d66c832`. On 26 December 2026
the Java 27.0.1.1 Testcontainers run with PostgreSQL 19 covered 3,147 of
3,231 Java lines and 1,262 of 1,576 branches. The 138 original tests and
two new architecture checks all ran. No production Java lines changed.

## Reproduce the API measurements

Follow the [Compose benchmark](../../scene-benchmark.md) with one joint
project upgraded to station and a separate stress project. With the viewer
password exported, run these from the root using the corresponding origins.

```sh
BENCH_FIXTURE=station node scripts/scene-benchmark.mjs http://127.0.0.1:18961
BENCH_FIXTURE=stress node scripts/scene-benchmark.mjs http://127.0.0.1:18962
```

These are serial loopback requests on a Ryzen 9 9950X3D, Docker Desktop
with 32 logical CPUs and 33,460,178,944 bytes of memory, Node 24.19.0.
Other work was active on the host. One warmup preceded five complete
traversals of each installation with a single authenticated client.

| Fixture | Revision | Parts | Chunks | Max manifest + roots, bytes | Detail p95, ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Station](station.json) | 2 | 10,937 | 46 | 93,773 | 8.268 |
| [Stress](stress.json) | 1 | 100,000 | 510 | 29,248 | 3.925 |

Use the [previous GPU and memory evidence](../d3684e6/README.md) as historical
context only. Phase 11 browser, memory, concurrency and million-part acceptance
requires separate measurements on reviewed commits.
