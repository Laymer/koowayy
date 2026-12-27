# Performance results

See the [linked Mátra delivery comparison](../../docs/evidence/p11-delivery/README.md)
for the three-site deployment, the 1,000× target and per-request measurements.

## Viewer timings and hardware references

[`e2e/limits.mjs`](../../e2e/README.md#limits) compares each action with a reference on
the same browser and machine. All times are medians in milliseconds from 26 December 2026, station / stress facility, on the
computer described below. "Before" is version `3744812`.

| Step                                    |    Before |       Now |   Reference | How the reference was measured                              |
| --------------------------------------- | --------: | --------: | ----------: | ------------------------------------------------ |
| Open a facility from the list           | 626 / 346 |   21 / 15 |           8 | A click waits half a frame for the next picture  |
| Open it again                           | 318 / 282 |   14 / 14 |           8 | The same                                         |
| Open it by its address                  | 439 / 416 | 222 / 205 |         110 | One request, a graphics context and two shaders  |
| The same as first page of a new browser |   945 / – |   783 / – |         464 | The same, with the start of the graphics process |
| Frame while turning                     |      16.7 |      16.7 |        16.6 | The display shows 60 pictures per second         |
| Pointing until the tooltip              |       8.2 |       8.3 |         8.3 | The next picture                                 |

- At 60 Hz a new picture can appear every 16.7 ms. A 1,000× increase in visible frame rate
  would require a 60,000 Hz display. A single input can still arrive just before a refresh.
- The reference page creates the same graphics context, compiles the same two shaders and draws
  two triangles. Its timings describe this browser and hardware. Other rendering paths may differ.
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

## Requests to the server

[`e2e/request-limits.mjs`](../../e2e/README.md#limits) compares every request with a bare server that
sends the same number of bytes. Medians in milliseconds from 26 December 2026, station / stress
facility. "Before" is version `3744812`.

| Request                       |      Before |         Now |    Loopback |
| ----------------------------- | ----------: | ----------: | ----------: |
| Main program                  |   8.4 / 8.3 | 0.55 / 0.53 |        0.25 |
| Three.js, 734 KB              |        16.0 | 0.57 / 0.57 |        0.24 |
| Parts tree, first level       |  3.3 / 31.0 | 0.79 / 0.78 |        0.20 |
| Parts tree, second level      |  2.5 / 14.5 | 0.79 / 0.89 |        0.20 |
| Largest scene chunk           |   3.7 / 2.9 | 0.64 / 0.63 |        0.21 |
| Facilities                    |   1.0 / 4.4 | 0.71 / 0.68 |        0.20 |
| One part                      |   1.4 / 1.4 | 0.73 / 0.71 |        0.20 |
| Occurrences of a component    |   1.8 / 3.6 | 0.86 / 1.08 |        0.20 |
| Scene manifest                |   0.8 / 0.8 | 0.62 / 0.61 |        0.20 |
| 3D model, 232 KB, now 52 KB   |         0.8 |        0.65 |        0.21 |
| Signed-in user, for comparing | 0.45 / 0.45 | 0.46 / 0.44 |        0.20 |

- The last request is the smallest one that the server can answer. It checks
  the session and needs no database. The measured plant, catalogue and model API calls check the database
  for current data. A round trip took about 0.2 ms. Static files are served separately.
- The first level of the stress tree improved from 31.0 to 0.78 ms (39.7×).
  Reaching 1,000× from the same baseline would require 0.031 ms. The loopback reference took
  0.20 ms for the same byte count, about 6.5 times that target. This comparison applies to the
  measured client and transport. The loopback timings are empirical and can vary with load.
- These historical medians predate the change to isolate the loopback server from application
  cookies. Current throughput includes outstanding requests through completion.
- Searching the component list takes 1.4 / 1.0 ms, because it compares the text of every component.

| Change                                                               | Effect                              |
| -------------------------------------------------------------------- | ----------------------------------- |
| Program files are compressed by the build, not for every request     | 8.4 → 0.55 ms, 12 % fewer bytes     |
| Browsers keep program files, whose names change with their content   | 317 KB less for every further visit |
| Compressed scene data stays in memory while its revision is current  | 3.7 → 0.64 ms                       |
| Totals come from the published summary instead of counting all parts | 31 → 1.3 ms                         |
| One query for each request of the tree instead of two or three       | 1.3 → 0.8 ms                        |
| The database keeps the number of occurrences of every component      | 3.6 → 1.08 ms                       |
| Models are sent compressed                                           | 232 → 52 KB                         |

Not used: Brotli for scene data, for which Java has no compressor, and virtual threads, which only help
with far more simultaneous requests.

## Start of the server

| Step                                             | Before |   Now |
| ------------------------------------------------ | -----: | ----: |
| Web application until its first answer           |  2.4 s | 1.1 s |
| The same with two processors and 1 GiB of memory |  3.6 s | 1.9 s |
| `docker compose up --wait`, existing station     | 13.5 s | 5.8 s |
| `docker compose up --wait`, first installation   | 14.7 s | 7.3 s |

- **Classes** are loaded and linked while the image is built (0.9 s). The image grows from 665 to 751 MB.
- **Bean definitions** of Spring are prepared as well (0.3 s).
- **Docker** checks a starting container every 200 ms instead of every 3 to 5 seconds.
- **The rest** is creating the objects of the application, connecting to the database and starting the
  web server. A Java program that only opens a port takes 30 ms.
- **No measurable difference:** another garbage collector, less logging, and sending requests while the
  image is prepared.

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
