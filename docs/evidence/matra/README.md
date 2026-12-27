# Mátra hardware sample

On 27 December 2026 the demo at `ac64b9c` served both facilities on loopback
with combined drawing from #60.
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
| Open to interactive overview, ms | 562.6 | 645.0 |
| Orbit, frames/s | 58.6 | 60.0 |
| Zoom, frames/s | 59.1 | 60.0 |
| Orbit frame time p95, ms | 16.8 | 16.8 |
| Zoom frame time p95, ms | 16.8 | 16.8 |
| Hover latency p95, ms | 19.6 | 25.4 |
| Requests during hover | 0 | 0 |
| Estimated resident GPU memory, MiB | 146 | 148 |
| Close view draw calls | 64 | 74 |
| Close view triangles | 2,211,808 | 3,039,808 |

The earlier sample at `7fac612` recorded 1,069 median close-view draw calls.
Combined drawing brought every sample under the 500-call budget. Three close
views still exceeded two million triangles. A frame including shadows reached
12,097,176 triangles. Four runs had five overlapping scene requests when counting
cancellations. At most four overlapped when counting only requests that completed.

Separate diagnostic runs tracked framebuffer bindings. The initial overview drew
1,275,152 triangles on screen and another 1,275,152 off screen. Two close
views drew 1,532,696 and 3,307,808 triangles entirely on screen. The camera
angle at the end of the orbit affects how much equipment stays in view.

In another close view, 1,100 instances of a 928-triangle mesh accounted for
1,020,800 of 3,336,332 triangles. The published unit 01 geometry maps this
mesh size to weld-neck flanges. Gaskets, pipes and reducers with 256 triangles
per instance accounted for a further 475,648 triangles. Combining submissions
preserves these individual surfaces.

To reproduce the sample, export `E2E_BASE_URL` and `E2E_PASSWORD` for the
running demo. The [benchmark](../../../e2e/benchmark.mjs) used revision
`ac64b9c` and counted each group in `WEBGL_multi_draw`.

```sh
cd e2e
BENCH_FIXTURE=demo BENCH_PLANT=MNP-001 BENCH_RUNS=5 BENCH_REPEATS=1 \
  BENCH_ORBIT_SECONDS=3 node benchmark.mjs /tmp/matra.json
```

## Generation

In a separate desktop check the panel first showed 0.00 GW. Playwright
observed 20.00 GW 4.32 seconds after switching on, including polling time.
Over the next five seconds the browser delivered 301 animation callbacks
(60.0/s, p95 interval 18.4 ms). This measures the browser callback cadence.
The navigation table above counts frames with actual WebGL draws.

Session energy rose from 0.0411 GWh at the end of sampling to 0.0539 GWh
at shutdown. There were no page errors or network requests during generation
or shutdown. Both rows of units and the grid endpoints fit the
[desktop view](../../../frontend/docs/guide/matra-generation.png),
[1024 × 690](../../../frontend/docs/guide/matra-compact.png) and
[390 × 844](../../../frontend/docs/guide/matra-narrow.png). The two smaller
windows at `e0f3da8` showed 20.00 GW and the switch with the diagram collapsed.

## Facility switching and sign-out

The [cleanup check](cleanup.mjs) alternated Kőris and Mátra ten times each
in a single page. Each visit to Mátra started with generation off and zero
session energy. The check turned generation on and left while power was
flowing. At `ac64b9c` each Mátra overview used 50 buffers, 20 textures
and seven programs.

The [selection run](cleanup.json) at `e0f3da8` opened a Kőris impeller and
a bolt in Mátra unit 10 on every visit. The check counted WebGL object
creation and deletion in each live context and queried `isContextLost()`
when sampling. Exactly one context remained active at every checkpoint,
and none remained after sign-out. No page errors occurred. The number of
buffers varies with the chunks loaded during framing.

To repeat from the repository root, use the same environment as above.

```sh
node docs/evidence/matra/cleanup.mjs
node docs/evidence/matra/cleanup.mjs --select
```
