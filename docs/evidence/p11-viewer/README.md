# P11-F03 · Viewer checks on 27 December 2026

The integrated viewer is `a9abe26c3136675f8d1f7ad88791cff06ec7d355`
with one additional regression in `31d44f44b3664bbc43414d02beb487e30ccef7c1`.
The first integrated scheduler, cache and browser harness are at
`29e47df79e375c584a1def8a9e7ba7dbd36b2d21` on top of
`b0b780d653b2d43e5764b66323dab8a379ebf82d`. These checks use the existing
API. The prepared responses in #57 and GLB fixes in #82 remain separate.

## Independent review

Separate Codex agents implemented the scheduler, viewer cache and browser
checks. Reviewers checked changes they did not author, using local Git
objects. This records findings for integration and confers no GitHub approval.

- The cache reviewer found that a card could prepare a scene for one
  account and expose it after another user signed in through a second
  tab. The first implementation also rejected uppercase UUID links.
  Chromium regressions in `cce6488` reproduced both on `0a6ecc9`. The
  reviewer checked the fixes in `f727c13` on the combined build `7ebe075`.
- The browser agent also reproduced a broken viewer on return after
  context loss. The cache now releases that viewer and creates a new one.
  The tests check selection on the new canvas and actual context loss
  on expiry, logout, memory pressure and revision replacement.
- An independent reviewer reproduced an eviction race on scheduler
  `f039856` in `7ebe075`. A child near the viewport edge could enter the
  queue again after its parent left the cache. The request survived
  close and left six geometries and one material allocated. The reviewer
  verified the fix in `7eaba0e` with both committed eviction regressions
  and 100 additional camera trials, then checked 60 failure, retry and
  late-response trials on `29e47df`. No open requests or resources remained.
- The scheduler agent reviewed the browser harness in `33e211a`. Frame
  samples include shadow passes inside animation callbacks. Synchronous
  drawing on attach or resize falls outside those samples.
- An independent reviewer checked the shadow update guard in
  `a6dd67fd850c98fbecb5cfec389a66a458c65ca3` on top of `29e47df`.
  Adding or removing ordinary L4 fasteners still schedules a frame. Root,
  box and caster changes still refresh shadows, including mixed updates.
  The reviewer also checked `31d44f44b3664bbc43414d02beb487e30ccef7c1`,
  which covers a proxy-free L4 root and shared boxes. The new test
  failed independently when the root check was disabled on activation
  and when it was disabled on eviction.
- Review of `0b089bc79da66382e803f356a6993aa85303b81e` caught a
  camera change after choosing which shadows can reach the screen.
  A resolution change during the panoramic Home transition moved the
  camera to the endpoint at the halfway mark. A regression test failed
  there and passed on `a9abe26c3136675f8d1f7ad88791cff06ec7d355`.
  The reviewer checked that changing pixel ratio updates only the
  drawing buffer while actual layout changes still reframe the camera.
- An independent reviewer checked `ab2f145c7e4196717baacdcdc3179e8a00ad894a`
  for batch re-entry, missing bounds and restoration of caster flags.
  Both drawing paths read the same list of shadow casters.

## Reproduction

Use the [frontend and regression checks](../../../CONTRIBUTING.md) with
the base above. Use [separate Compose projects](../../scene-benchmark.md)
for joint, demo, stress and stress-million. Each project needs its own
loopback port, disposable viewer and matching browser origin. Set
`E2E_PASSWORD` privately. Run the [browser checks](../../../e2e/README.md)
one fixture at a time. The stress project uses a dedicated Playwright
selector and first-attempt inventory gate.

From `e2e`, with the corresponding origin for each command, the hardware
diagnostics used these settings.

```sh
export BENCH_RUNS=1 BENCH_REPEATS=10 BENCH_ORBIT_SECONDS=2
BENCH_FIXTURE=demo BENCH_PLANT=KDH-001 node benchmark.mjs station.json
BENCH_FIXTURE=stress node benchmark.mjs stress.json
BENCH_FIXTURE=stress-million node benchmark.mjs million.json
```

The measurements used Chromium 161.0.8219.4 at 1920 × 1080 on an NVIDIA
GeForce RTX 5090 via WSL and D3D12. Other checks were running on the host.
Each report covers one browser context and ten navigation cycles with
ten hovers each. Opening starts at the facility link and can benefit
from preparation. The GPU column gives the highest viewer estimate
at overview checkpoints. Driver peaks can differ. The harness reads
diagnostics before garbage collection, then samples heap and backing
storage after collection. Resident part counts exclude pending work.
Zoom uses synthetic wheel events. Hover timing ends when the tooltip
text changes in the DOM.

## Short hardware runs

The 100,000-part route already exceeded the 2,637,192-triangle peak
limit on the base application. For that control the deployed application
sources match `b0b780d` and the harness is `33e211a`. All rows use
the same browser harness. Each report includes the per-cycle heap,
backing storage and WebGL counts.

| Fixture and application | Open ms | Orbit / zoom FPS | Hover p95 ms | Calls p95 / max | Triangles p95 / max | GPU MiB |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Station 29e47df](station-29e47df.json) | 541.7 | 59.8 / 59.9 | 19.0 | 51 / 90 | 987,692 / 1,600,344 | 106 |
| [Station a9abe26](station-a9abe26.json) | 495.3 | 59.9 / 60.0 | 17.1 | 47 / 78 | 789,928 / 1,150,552 | 106 |
| [100k b0b780d](stress-b0b780d.json) | 102.1 | 59.7 / 60.0 | 18.3 | 147 / 236 | 1,971,988 / 3,245,928 | 116 |
| [100k 29e47df](stress-29e47df.json) | 106.7 | 59.7 / 60.0 | 19.9 | 145 / 233 | 1,977,208 / 3,204,128 | 116 |
| [100k a6dd67f](stress-a6dd67f.json) | 107.5 | 59.7 / 60.0 | 20.9 | 118 / 217 | 1,604,320 / 2,987,148 | 116 |
| [100k a9abe26](stress-a9abe26.json) | 118.6 | 59.6 / 59.9 | 21.1 | 95 / 192 | 1,266,184 / 2,690,124 | 116 |
| [100k a9abe26 repeat](stress-a9abe26-repeat.json) | 152.0 | 59.8 / 59.9 | 18.3 | 108 / 200 | 1,430,000 / 2,760,716 | 116 |
| [100k ab2f145](stress-ab2f145.json) | 175.8 | 59.5 / 60.0 | 23.1 | 101 / 196 | 1,315,944 / 2,642,528 | 116 |
| [100k ab2f145 repeat](stress-ab2f145-repeat.json) | 104.1 | 59.6 / 59.9 | 18.5 | 108 / 197 | 1,376,392 / 2,643,744 | 116 |
| [Million 29e47df](million-29e47df.json) | 272.3 | 60.0 / 59.9 | 20.5 | 62 / 163 | 860,888 / 2,277,696 | 135 |
| [Million a6dd67f](million-a6dd67f.json) | 243.2 | 60.0 / 60.0 | 21.8 | 52 / 172 | 649,152 / 2,434,892 | 135 |
| [Million a9abe26](million-a9abe26.json) | 257.8 | 60.0 / 60.0 | 21.0 | 52 / 152 | 681,552 / 2,168,204 | 135 |

In these runs, orbit and zoom frame times were 16.8 ms at p95.
No resident hover made an API request. At most four scene requests
overlapped when excluding cancelled requests. Chromium recorded up to
eight including cancellations still closing. The million-part route
reached 24,960 resident parts after returning to the overview.

On `a6dd67f` a [five-cycle trace](stress-depth.txt) tracked offscreen
draws. A temporary copy of the harness tracked the framebuffer bound for
drawing, split triangle counts by framebuffer and logged the highest
total in each phase. The trace labels an offscreen draw as a caster
and the return after zoom as retract.
In one frame while pulling back from a bay, the viewer submitted 1,170,564
triangles for the main picture and 1,572,040 for depth. Removing redundant
shadow updates on additive details alone leaves the peak above the limit.

## Shadow decision

The integration branch keeps `a9abe26`. It omits L2 shadows only when
the whole chunk's projected shadow falls outside the view. The directional
check includes the height of the caster, normal bias and filtering.
Both 100k observations improved over the base peak of 3,245,928, but
**both exceeded 2,637,192**. The highest was 2,760,716. The station
and million-part routes remained below the cap in these short runs.

The separate `codex/P11-F03-shadow-batches` experiment at `ab2f145`
also checks individual groups inside a chunk. Its peaks were lower in
both runs, but still exceeded the cap by 5,336 and 6,552 triangles.
The p95 ranges overlap. The added per-batch checks and additional
shadow updates on re-entry have yet to demonstrate a consistent gain
across the three routes. No detail threshold, visual tolerance or
performance target changed. The 100k peak remains an open gate.

## Delivery and regression checks

The server and contract files are unchanged. The bounded API traversal
used one run per fixture, no warmup and a 64 MiB Node heap limit.
The combined bytes include the manifest and all root chunks, compressed.

| Fixture | Verified identities | Roots | Total chunks | Combined bytes | Detail p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| [100k](api-stress.json) | 100,000 | 10 | 510 | 29,248 | 7.292 ms |
| [Million](api-million.json) | 1,000,000 | 100 | 5,100 | 290,588 | 5.888 ms |

The million-part traversal also checked 400,000 washers. The demo
inventory covered 10,937 Kőris parts, 182,933 Mátra parts and 75,973
Harbor City parts. Live contract validation covered 18 operations,
1,026 chunks, GLB delivery and the 401 and 409 cases. The offline checks
covered 17 examples, 34 generator versions, transforms, OpenAPI
compatibility and immutable migrations. All 34 Node and 19 Python checks
passed.

At `31d44f4`, frontend lint, generated contract synchronization, six
architecture checks, 1,277 Angular tests, both mutation probes and the
production build passed. Coverage against `b0b780d` included 188/188
changed lines and 134/138 changed branches. The pinned Trivy scan
reported zero fixable high or critical vulnerabilities across the four
lockfiles, Maven POM and locally built runtime.

The Linux host ran Playwright 1.66.1 with separate browser state for the
disposable installations. Chromium passed all 80 simulated checks,
seven joint checks and two checks on each stress fixture including
sign-in. The demo command `scripts/check-station.sh demo` passed
20 checks on `29e47df`, `a6dd67f` and `a9abe26`. Firefox and WebKit passed the 47 joint checks. All 19 approved
views matched using the reference font selection on the host.
The initial host run wrapped the Mátra pump toolbar differently. The
repeat used WenQuanYi Zen Hei and Liberation Sans. Baselines and
tolerances are unchanged.

## Million-part visual comparison

A separate run of the stress journey compared `a6dd67f`,
`a9abe26` and `ab2f145`.
The host used the same font configuration as the demo comparisons.
In a temporary copy of the test, move the pointer to (0, 0) and
use `captureScene(page)` from [scene.ts](../../../e2e/support/scene.ts)
after the overview settles, after selecting the first bay and after
the first resident hover check. This records the canvas without overlays.

The [100-tile overview](million-overview.png), [selected bay](million-bay.png)
and [individual bolt](million-bolt.png) matched byte for byte across all
three builds. The bay outline, pipe colours, valve wheels and the selected
bolt head and washer remained visible. These captures are evidence for
review. They do not change the visual test baselines.

## Opening the viewer

The separate [opening probe](../../../e2e/limits.mjs) ran on `a6dd67f`
with `BENCH_FIXTURE=stress`, then reported medians over nine repetitions
after discarding one warmup. The only card in this installation belongs
to the tested facility. The direct link used a fresh browser context,
with a running server and a previously started browser. The other timings
start after 700 ms on the list or in the catalogue. They exclude that wait.
The probe waits for a settled overview and GPU fence completion.

| Installation | Direct link | From list | Return through history |
| --- | ---: | ---: | ---: |
| [100,000 parts](stress-openings.txt) | 288.3 ms | 34.1 ms | 29.3 ms |
| [Kőris in demo](station-openings.txt) | 424.4 ms | 303.3 ms | 34.9 ms |

Repeat the demo probe with `BENCH_FIXTURE=demo BENCH_PLANT=KDH-001`.
The demo list can prepare a different facility first. Only the single
facility run isolates the effect of preparing the selected card.

## Authenticated navigation

The [stress workflow](../../../.github/workflows/stress.yml) makes 11 reads
per navigation cycle. One session made 440 measured requests and 20
independent sessions made 2,200 measured requests for each fixture.
Each pair produced identical first-cycle response digests at revision 1.
Other tests ran on the host during timing. This workload
exercises the API independently of the hardware browser.

| Fixture | Sessions | Cycle p95 | Detail request p95 |
| --- | ---: | ---: | ---: |
| [100k](stress-single.json) | 1 | 89.118 ms | 3.820 ms |
| [100k](stress-concurrent.json) | 20 | 220.499 ms | 24.938 ms |
| [Million](million-single.json) | 1 | 864.906 ms | 5.495 ms |
| [Million](million-concurrent.json) | 20 | 2,424.530 ms | 187.164 ms |

## Remaining work

These are diagnostic runs. Full qualification still requires five
independent runs per fixture with 15-second orbits, a repeat with
19 additional authenticated viewers, a 100-cycle memory comparison
at equivalent resident sets and independent reproduction. Check the
four-request budget through cancellation, count pending work and routing
chunks against resource limits and confirm the peak triangle budget on
all routes. Further delivery work includes request batching and cancellation
of outstanding shared model downloads. Existing visual checks cover the
three demo sites. The three million-part views require review before use as baselines.
