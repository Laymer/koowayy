# P11-C02 · Million-part installation and API checks

On 27 December 2026 the isolated fixture published 1,000,000 parts in 100
tiles, 102,600 assemblies, 5,100 chunks and 1,000,000 chunk memberships. A
second initialization kept revision 1. This establishes 10× the earlier
100,000-part test inventory for publication and API traversal. Browser frame
rate, visual fidelity and high availability still need separate qualification.

## Installation

The application image was built from `835bfcd4462d0646018191baf74b6187e78a32f2`.
The [benchmark client](../../scene-benchmark.md) at
`a7366c65b4de6d6a87c622984628ae861de83b21` adds deterministic identity checks.
The application sources match across both commits. The host was an AMD Ryzen
9 9950X3D running Linux under WSL2. Loopback Compose used PostgreSQL 19,
Java 27 and a Node 24.19.0 client. Other builds ran on the host. Timings
are diagnostic observations from this installation.

For the initializer, layer this override on top of `compose.yaml` for both
the first installation and the repeat run in the [fixture guide](../../scene-benchmark.md).

```yaml
services:
  initialize:
    environment:
      JAVA_TOOL_OPTIONS: "-Xmx384m -Xlog:gc"
```

- The initial container ran for 77.87 seconds from Docker start to exit 0.
  The highest observed cgroup `memory.peak` reading was 509,214,720 bytes,
  sampled every half second while running. This includes native and other
  container memory. The 384 MiB limit applies to the Java heap only.
- `pg_database_size('koowayy')` returned 1,396,374,047 bytes after the first
  installation and 1,440,102,943 after the repeat. Allow additional room
  for staging, temporary files, WAL and recovery. These sizes describe
  the stored database after each run.
- In three separate upgrades from the previous installer, the joint kept
  35 parts and 1 chunk, the station kept 10,937 parts and 46 chunks and
  the original stress fixture kept 100,000 parts and 510 chunks. All stayed
  at revision 1. Each passed a complete API traversal.

## HTTP measurements

The [full traversal](traversal.json) verified the UUID and expected code
for every part, including 400,000 washer occurrences. With Node old space
limited to 64 MiB the verification pass took 23.66 seconds. It made 5,101
sequential requests. This duration includes identity validation and decoding.

| Measurement | Observed | Budget |
| --- | ---: | ---: |
| Gzip manifest plus 100 root bodies | 290,588 B | 512,000 B |
| Median gzip detail body | 11,732 B | 256,000 B |
| Detail p95 across 5,000 requests | 5.333 ms | 200 ms |

Each [navigation cycle](../../scene-benchmark.md#measure-authenticated-navigation)
makes eleven serial reads. Sessions advance independently. The recorded
first-cycle response digests match. The concurrent test used API clients.
It does not measure rendered frames.

| Clients | Cycles | Requests | Cycle median | Cycle p95 | Detail p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| [1](single.json) | 40 | 440 | 577.225 ms | 772.220 ms | 3.689 ms |
| [20](concurrent.json) | 200 | 2,200 | 1,368.666 ms | 1,858.852 ms | 133.857 ms |

The [execution plans](queries/README.md) show that the builder reads one
tile using the assembly index. The current root-list endpoint still scans
one million part rows. It took 535 ms in the separate SQL check. Switching
that endpoint to revision-matched summaries is tracked in
[PR #57](https://github.com/Laymer/koowayy/pull/57). These results use the
existing endpoint and exclude changes from that PR.

## Interrupted replacement

A second disposable million-part database already held revision 1. The
initializer from the measured build ran with a test trigger that changed
the first tile name inside its transaction. A second trigger paused it
after all 5,100 replacement chunks and the first 1,280 memberships of
revision 2 had been inserted. At this point all one million memberships
and 102,600 summaries were staged. A concurrent runtime reader still saw
revision 1. Terminating just that writer's PostgreSQL connection caused
the initializer to exit 1. No staging objects survived.

The [reader query](rollback/snapshot.sql) covers all rows of the eight
inventory and projection tables using primary key order. The
[before](rollback/before.txt), [during](rollback/during.txt) and
[after](rollback/after.txt) snapshots matched byte for byte. The
[experiment record](rollback/result.txt) includes their SHA-256 values.
The check compares one database with itself. Timestamps can differ on a
new installation. PostgreSQL stayed up throughout this experiment.

For repeatable transactional failure cases run `./mvnw -B -ntp verify`
in `backend/`. The integration tests cover incomplete and duplicate
membership, stale revisions, a concurrent reader and rollback.
