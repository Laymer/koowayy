# Performance results

The first part compares each step with the shortest time that is possible for it. The second part is
the benchmark that the plan asks for.

## How close each step is to its limit

[`e2e/limits.mjs`](../../e2e/README.md#limits) measures a step and, in the same browser, its lower
limit. All times are medians in milliseconds from 26 December 2026, station / stress facility, on the
computer described below. "Before" is version `3744812`.

| Step                                    |    Before |       Now | Lower limit | What sets the limit                              |
| --------------------------------------- | --------: | --------: | ----------: | ------------------------------------------------ |
| Open a facility from the list           | 626 / 346 |   21 / 15 |           8 | A click waits half a frame for the next picture  |
| Open it again                           | 318 / 282 |   14 / 14 |           8 | The same                                         |
| Open it by its address                  | 439 / 416 | 222 / 205 |         110 | One request, a graphics context and two shaders  |
| The same as first page of a new browser |   945 / – |   783 / – |         464 | The same, with the start of the graphics process |
| Frame while turning                     |      16.7 |      16.7 |        16.6 | The display shows 60 pictures per second         |
| Pointing until the tooltip              |       8.2 |       8.3 |         8.3 | The next picture                                 |

- **A factor of 100 is impossible for every step.** From the list it would need 6 ms, but the display
  shows a picture only every 16.7 ms. Turning and pointing have reached this limit already.
- **The lower limits are measured, not estimated.** For an address, the script opens an empty page that
  creates the same graphics context, compiles the same two shaders and draws two triangles. Whatever
  the program does, it cannot be faster than this page.
- **The rest of the time by address** is the work of the page on one processor core: reading 1.1 MB of
  program code, starting Angular, creating 116 shapes and the first frames. No single part of it takes
  more than about 40 ms.
- Runs on other days differed by up to a third, in both versions. Compare only values of one run.

### What made the difference

| Change                                                                                             | Gain by address |
| -------------------------------------------------------------------------------------------------- | --------------: |
| Ready-made reflections, instead of calculating them with six more shader programs                  |          145 ms |
| The final size of the picture from the start, and shaders compiled while the data is still loading |           55 ms |
| Handing the shaders over at once instead of with the next picture                                  |           18 ms |
| Naming the two largest program files in the page                                                   |           17 ms |
| Not asking for four graphics features that the viewer does not use                                 |            9 ms |

Opening from the list or again skips all of this, because the 3D view is prepared before its page opens
and kept afterwards. [Rendering architecture](rendering.md#opening-a-facility) explains how.

The reflections add 14 KB to the compressed program.

### What did not help

- Drawing the incomplete facility less often while it loads: no difference.
- Naming all 13 files and requests in the page: 9 ms slower with network delay, because a browser opens
  only six connections.
- Compiling all shaders at once, or the reflections only when they are needed: no difference.

## Drawing a picture

Measured on 27 December 2026 while turning, without the display limit of 60 pictures per second: three
rounds for each version in turn. "Before" is `b17e60a`. All values are medians.

| View                | Work of the page, ms | Time per picture, ms | Commands |
| ------------------- | -------------------: | -------------------: | -------: |
| Station, overview   |        0.284 → 0.184 |        0.625 → 0.539 | 188 → 31 |
| Station, close view |        0.314 → 0.150 |        0.674 → 0.510 | 213 → 35 |
| Stress, overview    |        0.117 → 0.101 |        0.476 → 0.451 |   10 → 1 |
| Stress, close view  |        0.184 → 0.132 |        0.552 → 0.499 |   28 → 7 |

- **The change:** all parts of a chunk, and the boxes of all chunks, need one command each.
- **The limit:** the display allows 16.7 ms per picture, so nobody sees these gains on this computer. They
  leave more room on slower ones, which nobody has measured. About 0.1 ms of the work does not depend on
  the number of commands. Joining all chunks could therefore save about 0.05 ms more.
- **Memory:** opening and closing the station 20 times used 67 buffers after every visit, instead of 559.
- **Without `WEBGL_multi_draw`:** the pictures are identical, with one command per kind of part.

## Benchmark of the plan

Measured on 26 December 2026 at `d3684e6` with [`e2e/benchmark.mjs`](../../e2e/README.md): five runs of
ten cycles at 1920 × 1080 on an NVIDIA RTX 5090 under WSL 2. Each cycle has a 15-second orbit, a zoom
into an assembly, ten hovers over one bolt and a return to the overview. The display limits the frame
rate to 60. The budgets come from section 14.1 of the plan. The [release notes](../../docs/release.md#hardware-measurements)
contain all measurements, with links to the raw reports.

These results are older than the combined drawing described above.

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
  so longer sessions are not proven.
- **Opening and closing.** Opening the station 30 times used one graphics context and the same number of
  buffers, textures and shader programs after every visit. Signing out released all of them.

[Rendering architecture](rendering.md) explains how these results are reached. The times of the API are
in the [scene benchmark](../../docs/scene-benchmark.md).
