# Wave 18 hardware verification in progress

Both million-part timing series are complete. The station and 100k series,
the 100-cycle memory comparison and final independent qualification
remain open. The original budgets and acceptance criteria still apply.

## Builds and checks

All three isolated deployments ran the same local build of
`29efbc1dfe926f1f1294b7bc6a80837c1c9d13dc`. Its frontend, backend and
contract trees are identical to the [CI candidate](https://github.com/Laymer/koowayy/actions/runs/52156055493)
at `e1c1727b5e0101715362dbb30e540a09720ec32a`. The timing script and its
dependencies at `7dd079a` match those at `29efbc1`. The optional endurance
probe uses the reviewed harness at `9577021`. Its extra observation is
restricted to 100-cycle runs.

The [adjacent API reports](../README.md#candidate-at-29efbc1) describe the
image, inventories, wire sizes and full traversals. The renderer was
Chromium 161.0.8219.4 on an NVIDIA GeForce RTX 5090 via D3D12 under WSL.
Chromium ran in a visible window at 1920 × 1080. Each run used a new
browser process and an independent authenticated context. The services
stayed running. No other hardware tests ran in parallel. The 19-peer
variant added 19 independent sessions, each verifying five API responses
per visit. Only the main browser rendered the scene.

The five reports in each million-part directory are the original JSON outputs in
measurement order. The filename records the fixture and peer count.
The revision recorded inside each file identifies the data publication.
Every context performed ten 15-second orbits, zooms, close inspections,
ten resident hovers per inspection and returns to the overview. The routes
alternate between ten distant bolts on the two stress fixtures. The
station route reuses the known bolt for comparison.

## Timing results

Resident hover required zero API requests in all ten million-part runs. Each row shows the slowest opening, lowest frame rates and highest latency
percentiles among five independent runs. The checker recomputes median and
p95 across runs from the files. Each context must pass individually.

| Fixture and peers | Open ms | Orbit FPS | Zoom FPS | Orbit p95 ms | Zoom p95 ms | Hover p95 ms | Transfers | Peer visits | Peer detail p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [stress-million-0](stress-million-0/) | 138.84 | 59.96 | 59.96 | 16.80 | 16.80 | 16.90 | 3 | — | — |
| [stress-million-19](stress-million-19/) | 152.56 | 59.96 | 59.96 | 16.80 | 16.80 | 17.30 | 3 | 21,564 | 1.019 |

## Rendering and memory

Each row shows the highest value across the group. Frame counts include
shadow work. The memory figures are checkpoint estimates after returning
to the overview. They exclude driver allocations.

| Fixture and peers | Draws p95 | Peak draws | Triangles p95 | Peak triangles | Parts | Chunks | GPU MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [stress-million-0](stress-million-0/) | 45 | 128 | 609,672 | 1,715,776 | 24,960 | 364 | 136 |
| [stress-million-19](stress-million-19/) | 46 | 133 | 613,240 | 1,801,372 | 24,960 | 365 | 136 |

## First 100k run

The [first full-length 100k context](stress-first.json) used no peers.
It opened in 99.21 ms. It peaked at 166 draws and 2,164,076 triangles
including shadows, within the historical limits. It reached four concurrent
transfers. The offline checker detected no budget violation. This single
context does not establish a five-run result.

## Reproduction

See the [hardware instructions](../../../../e2e/README.md#benchmark-on-graphics-hardware).
From the repository root, recompute both completed series.

```bash
set -eu
dir=docs/evidence/p11-streaming/hardware
for peers in 0 19; do
  node e2e/check-performance.mjs stress-million "$dir/stress-million-$peers/"*.json
done
```

## Cross-review

Independent review of `55cb077` found that treating the rounded GPU
estimate as a matching key could hide growth. The shared-size check at
`5aa58f5` also looks for growth across different identities. Review of the
identity probe at `1a4c39b` found city IDs with revision prefixes, handled at
`d117830`, and the possibility that the same IDs could refer to a new
publication. At `9577021` independent review confirmed that a missing view,
a reversed descriptor pair and a different publication all fail closed.
A live check matched consecutive observations on all three fixtures and
the combined network, and rejected a different expected revision.

Two reviewers independently checked `e1c1727` for the integrated resource,
stale revision, shadow, paired facility and delivery changes they did not
author. Neither identified a remaining code blocker. This review does not
replace final independent acceptance of the full project.
