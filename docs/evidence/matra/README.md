# Mátra hardware sample

On 27 December 2026 the demo at `7fac612` served both facilities on loopback.
Chromium 161.0.8219.4 used the NVIDIA GeForce RTX 5090 (driver 621.14) through
ANGLE and D3D12 under WSL. Other work was active on the host.

## Navigation

The [raw results](hardware.json) cover five fresh browser contexts at
1920 × 1080 with generation off. Each run opened the 181,524-part station,
orbited for three seconds, zoomed into unit 01, hovered over a resident bolt
ten times and returned to the overview. The p95 column takes the highest of
the five run values. The shorter runs leave long-term memory stability and
the full ten-cycle, 15-second orbit protocol unverified.

| Metric | Median | p95 |
| --- | ---: | ---: |
| Open to interactive overview, ms | 446.7 | 612.0 |
| Orbit, frames/s | 51.6 | 59.0 |
| Zoom, frames/s | 54.6 | 54.6 |
| Orbit frame time p95, ms | 16.8 | 16.8 |
| Zoom frame time p95, ms | 33.4 | 33.4 |
| Hover latency p95, ms | 19.6 | 20.2 |
| Requests during hover | 0 | 0 |
| Estimated resident GPU memory, MiB | 102 | 102 |
| Close view draw calls | 1,069 | 1,142 |
| Close view triangles | 3,650,488 | 4,541,168 |

All five close views exceeded the proposed 500 draw calls and two million
triangles. Four runs exceeded the 33 ms zoom frame budget by 0.4 ms. Two runs
had five overlapping scene requests when counting cancellations. At most
four overlapped when counting only requests that completed.

To reproduce the sample, export `E2E_BASE_URL` and `E2E_PASSWORD` for the
running demo. The [benchmark](../../../e2e/benchmark.mjs) used revision
`861645e`.

```sh
cd e2e
BENCH_FIXTURE=demo BENCH_PLANT=MNP-001 BENCH_RUNS=5 BENCH_REPEATS=1 \
  BENCH_ORBIT_SECONDS=3 node benchmark.mjs /tmp/matra.json
```

## Generation

In a separate desktop check the panel first showed 0.00 GW. Playwright
observed 20.00 GW 4.31 seconds after switching on, including polling time.
Over the next five seconds the browser delivered 301 animation callbacks
(60.0/s, p95 interval 18.6 ms). This measures the browser callback cadence.
The navigation table above counts frames with actual WebGL draws.

Session energy rose from 0.0411 GWh at the end of sampling to 0.0536 GWh
at shutdown. There were no page errors or network requests during generation
or shutdown. Both rows of units and the grid endpoints fit the
[desktop view](../../../frontend/docs/guide/matra-generation.png),
1024 × 690 and [390 × 844](../../../frontend/docs/guide/matra-narrow.png).
The two smaller windows kept the switch visible with the diagram collapsed.
