# P11-C03 and P11-F03 · Scene delivery and rendering

See the [hardware runs](hardware/README.md) for completed series and pending checks.

## Scope and independent review

These records describe intermediate builds for [PR #86](https://github.com/Laymer/koowayy/pull/86).
The [CITY-10 evidence](../city-10/README.md) covers the original combined facility.
Independent Codex reviewers checked Git objects in separate worktrees. Reviews
use the commit identifiers below. The shared GitHub account cannot provide
independent GitHub approvals.

- The transport reviewer checked the additive contract at `8906f4b`, the server
  at `7c41b36` and the client at `adbb80b`. When four other transfers held every
  slot, cancelling one member of a queued batch could still send the abandoned
  ID. The regression observed both IDs before the fix. At `b162347` it saw only
  the remaining ID, using the single-chunk endpoint. The reviewer confirmed
  that the response order is fixed at dispatch.
- The streaming reviewer checked `693025d`. The cache key includes publication,
  plant, requested revision and ordered IDs. A single statement reads the
  current revision and all requested records together. It returns 409 for a
  stale request even when its IDs have disappeared. The test replays a cached
  success, a stale revision and the successful revision in order.
- The shadow reviewer checked stationary updates at `3a56642`, the transport
  pool at `90c588d`, model cancellation at `d022014` and conflict resolution
  at `4539906`. The last geometry lease cancels the shared transfer. Earlier
  cancellations leave other consumers intact. Disposed entries cannot evict
  a replacement for the same key.
- The transport reviewer inspected shadow changes at `fc51ad0` and `9a018bb`.
  Light and context changes rebuild the map. Separate changed regions can
  retain the depth in the gaps. The shadow reviewer checked peer measurement
  at `dca9702` and visual workflow integration at `2bac68b` on `2e31b1d`.

## Visual review

The visual suite at `92d5390` ran on the application at `4539906` using host
Chromium 161.0.8219.4 and SwiftShader at 1280 × 720. The integration owner and
a separate reviewer inspected the three new images before accepting them at
`2bac68b`. The overview shows the complete 10 × 10 grid. In the first bay,
the selected assembly encloses aligned valves and pipework, with a distant
proxy behind it. The direct link to the individual bolt highlights its head
in gold, with the washer distinct and the tooltip hidden. The setup and three
comparisons passed on a second invocation without updating snapshots. The
existing demo setup and all 20 views also passed at the original 0.2% tolerance.

The [visual runner](../../../e2e/README.md) uses the pinned Playwright image
for CI. Use the independent stress installation for the million-part views.
Never replace the regular demo with that fixture.

## GPU diagnostics on 4539906

These short runs used Chromium 161.0.8219.4, an RTX 5090 via D3D12 and a
1920 × 1080 viewport. Other tests ran on the host. Each row represents one
context with two-second orbits. The request counts here include closing scene
requests. The later harness also counts model downloads.

| Fixture | Cycles | Orbit / zoom FPS | Hover p95 ms | Peak requests | Triangles p95 / peak |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Station](station-4539906-1-4-2-0.json) | 4 | 59.8 / 60.0 | 17.3 | 2 | 836,912 / 1,144,644 |
| [100k](stress-4539906-1-10-2-0.json) | 10 | 59.7 / 59.8 | 17.7 | 4 | 1,041,776 / 2,677,296 |
| [Million](stress-million-4539906-1-10-2-0.json) | 10 | 60.0 / 59.7 | 19.3 | 3 | 636,188 / 2,135,260 |

Resident hover generated zero requests on each route. The 100k maximum
exceeded the 2,637,192 ceiling by 40,104 triangles. A diagnostic trace in
another run identified a zoom-out frame with 1,282,092 main-view triangles
and 1,394,000 shadow triangles. This motivated retaining depth between
separate changes. Full hardware qualification remains open.

For a short reproduction from `e2e`, supply the matching local origin and
disposable credentials as described in the [benchmark guide](../../../e2e/README.md).
The concurrent variant uses 19 additional independent authenticated sessions.
Each peer checks five reads per visit with a one-second pause. The separate
browser journeys check catalogue links, hover identity and cache disposal.

```sh
BENCH_FIXTURE=stress BENCH_RUNS=1 BENCH_REPEATS=10 BENCH_ORBIT_SECONDS=2 node benchmark.mjs stress.json
BENCH_FIXTURE=stress BENCH_RUNS=1 BENCH_REPEATS=10 BENCH_ORBIT_SECONDS=2 BENCH_PEERS=19 node benchmark.mjs peers.json
```

## First disjoint update with concurrent traffic

At `2e31b1d`, a [10-cycle 100k diagnostic](stress-2e31b1d-1-10-2-19.json)
used 19 additional sessions on top of the hardware browser. They completed
1,868 visits. Their detail response p95 was 2.664 ms. The browser opened
the overview in 224.5 ms, sustained 59.8 orbit FPS and 60.0 zoom FPS, and
submitted at most 2,122,468 triangles in a single frame including shadows.
The maximum number of simultaneous transfers was three including model
requests and cancellations. This run used two-second orbits. The offline
checker classifies it as a diagnostic only.

```sh
node e2e/check-performance.mjs --diagnostic stress docs/evidence/p11-streaming/stress-2e31b1d-1-10-2-19.json
```

## Delivery and workflow checks

The live demo on the server at `693025d` validated 19 operations, all 1,026
chunks, protected model access and failure responses. All 21 deployment
checks passed on the first attempt. On separate joint data the seven
Chromium checks passed. The host lacked WebKit libraries. Both Firefox
and WebKit ran in the pinned Playwright image with a temporary authentication
directory. All 47 checks passed on that runner. A complete backend mutation
run detected all five mutations after an earlier session-fixation probe
returned an unexpected result. The isolated control and both session and
revision mutations subsequently behaved as expected.

The integrated code at `0e38770` passed 1,366 Angular tests and changed-code
coverage of 850/852 lines and 614/621 branches relative to `56ac46b`.
Backend verification passed 191 tests, 27/27 changed lines and 18/18
changed branches. Chromium exercised both stress deployments and matched
the three new references at the original tolerance.

## Candidate at 29efbc1

The streaming implementer fixed a target-size overflow at `f1ef0c0`.
An independent reviewer confirmed that a large empty frame now trips the
budget and that resizing can recover without restarting unrelated failures.
At `b941e1b` the report checker detects short orbits relabelled as full runs
and rejects more than 512 chunks. Independent reproduction checked both sides
of that boundary. The stale publication fix at `039672b` cancels outstanding
groups even if one of them never returns. A late response cannot close a
newer scene. Two independent reviewers checked this change in `29efbc1`.
The original failing cases and all 81 viewer and streamer tests passed there.

The following separate deployments shared the same local application image
built from `29efbc1dfe926f1f1294b7bc6a80837c1c9d13dc`. Its local image ID was
`sha256:c081fd5602dc03f60ed2ecf0f8d729a207ee85e875711ac5954c5397e0ef9176`.
The database volumes were already initialized. Each traversal checked every
chunk at revision 1. The million-part traversal also checked 400,000 washers.
Other test workloads ran on the host during API timing.

| Installation | Parts | Chunks | Manifest and roots, wire bytes | Detail p95 ms |
| --- | ---: | ---: | ---: | ---: |
| [Station](station-29efbc1-api.json) | 10,937 | 46 | 91,583 | 17.259 |
| [Stress](stress-29efbc1-api.json) | 100,000 | 510 | 28,918 | 7.638 |
| [Million](stress-million-29efbc1-api.json) | 1,000,000 | 5,100 | 285,380 | 6.495 |

For each installation, set `BENCH_FIXTURE`, `E2E_BASE_URL` and the disposable
viewer credentials in the environment. The [scene guide](../../scene-benchmark.md)
describes the request sequence and memory limits.

```sh
BENCH_METRICS=1 BENCH_RUNS=1 BENCH_WARMUP=0 node --max-old-space-size=64 \
  scripts/scene-benchmark.mjs "$E2E_BASE_URL"
```

The Angular suite passed 1,373 tests. Against `56ac46b`, changed-code coverage
was 870/872 lines and 645/653 branches. Both frontend mutations were detected.
The deployed stress journeys passed, including individual failure rates,
catalogue links, resident hover and sign-out. The pinned Chromium runner
matched all 20 existing demo images, including the combined network.

### Corrections to the browser tests at 7dd079a

The first simulated run passed 76 of 80 checks. The four impeller tests inserted
an extra part into a 35-part joint without updating the number of instances
in the manifest. The viewer rejected the inconsistent count before loading
the model. The fixture now reports 36 instances in both descriptors and
both assembly records. All 80 checks then passed without retries. The valid
case still downloads one impeller and the three error cases keep 35 parts usable.

The pinned runner matched the million overview and bay. The first bolt
comparison found a 688 × 605 canvas where the host had captured 688 × 570.
The long breadcrumb wraps onto a second toolbar row on the host. Adding
35 pixels of height to the host viewport produced a **byte-identical**
688 × 605 image. Independently reviewing the two captures confirmed the
selected hex head and separate washer on the same flange, with the adjoining
pipe and support visible. The pinned reference has SHA-256
`63bf42ec1c20eb4d8ec3dcabfb1b2956fbd1a75ef21d4cee196eb61dcedaaad1`.
All four checks including sign-in passed in the pinned runner with snapshot
updates disabled and the original 0.2% tolerance. A separate reviewer checked
both the metadata corrections and the image at `7dd079a`.
