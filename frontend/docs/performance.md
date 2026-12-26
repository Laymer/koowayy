# Performance results

Measured on 26 December 2026 with [`e2e/benchmark.mjs`](../../e2e/README.md): five runs of ten
15-second cycles at 1920 × 1080 on an NVIDIA RTX 5090 under WSL 2. The display limits the frame rate
to 60. The build contained #44 and #46, but not the later changes of P10-F01. The budgets come from
section 14.1 of the plan.

|                                    |      Budget | Station, 10,937 parts | Stress, 100,000 parts |
| ---------------------------------- | ----------: | --------------------: | --------------------: |
| Overview, median                   |    3,000 ms |                410 ms |                506 ms |
| Orbit, median                      | 45 / 30 fps |              59.9 fps |              59.9 fps |
| Frame time, worst p95              |       33 ms |               16.8 ms |               16.8 ms |
| Hover until the tooltip, worst p95 |       50 ms |               17.4 ms |               17.3 ms |
| Requests while hovering            |           0 |                     0 |                     0 |
| Scene requests at once             |           4 |                     4 |                     4 |
| Draw calls, close view             |         500 |                   227 |                    91 |
| Triangles, close view              |   2,000,000 |             1,321,156 |               423,080 |

## Limits of these results

- **One fast computer.** They say nothing about slower graphics cards. The viewer lowers the resolution
  of moving pictures there, but nobody has measured the result.
- **Shadows.** A single frame that redraws them exceeds the budgets for draw calls and triangles, with
  up to 900 calls and 2.3 million triangles. This happens when parts are loaded, not while the
  camera moves among loaded parts.
- **Graphics memory.** The viewer's own estimate was 79 MiB for the station, of 512 MiB allowed, in a
  shorter run. The stress facility was not measured again with the corrected estimate.
- **Repeated navigation.** Twelve visits to the same three places of the stress facility kept 767
  buffers from the third visit on. The JavaScript heap went from 17.0 to 17.7 MiB. New places add to
  it, because up to 25,000 parts stay loaded.

[Rendering architecture](rendering.md) explains how these results are reached. The times of the API are
in the [scene benchmark](../../docs/scene-benchmark.md).
