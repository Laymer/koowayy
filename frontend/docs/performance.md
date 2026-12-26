# Performance results

Measured on 26 December 2026 at `d3684e6` with [`e2e/benchmark.mjs`](../../e2e/README.md): five runs of
ten cycles at 1920 × 1080 on an NVIDIA RTX 5090 under WSL 2. Each cycle has a 15-second orbit, a zoom
into an assembly, ten hovers over one bolt and a return to the overview. The display limits the frame
rate to 60. The budgets come from section 14.1 of the plan. The [release notes](../../docs/release.md#hardware-measurements)
contain all measurements, with links to the raw reports.

|                                            |      Budget | Station, 10,937 parts | Stress, 100,000 parts |
| ------------------------------------------ | ----------: | --------------------: | --------------------: |
| Overview, median                           |    3,000 ms |                406 ms |                418 ms |
| Orbit, median                              | 45 / 30 fps |              59.9 fps |              59.9 fps |
| Frame time, worst p95                      |       33 ms |               16.8 ms |               16.8 ms |
| Hover until the tooltip, worst p95         |       50 ms |               17.4 ms |               17.2 ms |
| Requests while hovering                    |           0 |                     0 |                     0 |
| Scene requests at once, without cancelled  |           4 |                     4 |                     4 |
| Draw calls, close view, highest            |         500 |                   256 |                    85 |
| Triangles, close view, highest             |   2,000,000 |             1,408,472 |               407,416 |
| Graphics memory, the viewer's own estimate |     512 MiB |                99 MiB |                98 MiB |

## Limits of these results

- **One fast computer.** They say nothing about slower graphics cards. The viewer lowers the resolution
  of moving pictures there, but nobody has measured the result.
- **Shadows.** A frame that redraws them can exceed the budgets, with up to 1,031 draw calls and
  2.6 million triangles. This happens when the drawn parts change, not in every frame.
- **Close views.** In a longer check of repeated navigation, one close view of the station needed 523
  draw calls, more than the budget of 500.
- **Requests.** The viewer waits for at most four. The browser can still be closing a cancelled one, so
  the stress facility reached five for a moment.
- **Repeated navigation.** A supplemental check ran 30 cycles between the same ten places, with a
  three-second orbit in each. From cycle 10 to cycle 30, the JavaScript heap grew from 17.4 to 18.1 MiB
  on the station and from 28.2 to 29.1 MiB on the stress facility. Growth had not stopped completely,
  so longer sessions are not proven. Leaving the 3D view releases its graphics context.

[Rendering architecture](rendering.md) explains how these results are reached. The times of the API are
in the [scene benchmark](../../docs/scene-benchmark.md).
