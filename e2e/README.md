# Browser tests

Run `npm ci` in `frontend` and `e2e`, and `npx playwright install chromium` first.

| Command                   | Tests                                                           |
| ------------------------- | --------------------------------------------------------------- |
| `npm test`                | Everything in Chromium, with a simulated API and a local server |
| `npm run test:browsers`   | Signing in and the catalogue in Firefox and WebKit              |
| `npm run test:visual`     | Approved pictures of the 3D view, see below                     |
| `node benchmark.mjs`      | Speed of the 3D view on graphics hardware, see below            |
| `node limits.mjs`         | Viewer actions compared with local reference timings            |
| `node request-limits.mjs` | Application requests compared with loopback responses              |
| `npm run typecheck`       | Types of the tests                                              |

## Against a deployment

Set `E2E_BASE_URL` and `E2E_PASSWORD`. `E2E_USERNAME` is `viewer` by default. This also runs
`tests/integrated`, which uses the real API:

```bash
E2E_BASE_URL=http://127.0.0.1:8080 E2E_PASSWORD=… npm test
```

- Add `--workers=1` for the station. Several browsers that draw it in software at once are too slow.
- The tests check fixture ID, code, seed description, exact part count and manifest revision.
  Use the joint and then the three-facility demo to cover all journeys, including switching
  facilities, generating power and changing city demand.
- All integrated tests share one session, because the server limits sign-ins. It is stored in `.auth`,
  which must not be published. Traces and the HTML report are off, because they would contain the password. Run only one browser at a time against a deployment.

## Approved pictures

`visual.sh` compares the combined overview, six Kőris, ten Mátra and three Harbor City views with the pictures in `tests/visual/approved`. It needs
Docker with host networking, `npm ci` in `e2e`, and a deployment with the default demo.

```bash
read -rs E2E_PASSWORD && export E2E_PASSWORD
export E2E_BASE_URL=http://127.0.0.1:8080
npm run test:visual
npm run test:visual -- --update-snapshots
```

The last command replaces the approved pictures. Look at every changed picture before committing it.

- The browser, fonts and software renderer come from a Playwright image pinned by digest. When
  updating `@playwright/test`, update the image in `visual.sh` too.
- Up to 0.2% of the pixels may differ, so a very small change can pass.
- Software draws the pictures. They say nothing about speed or about faults of a graphics driver.
- Pictures of a failed comparison are in `test-results`. The session is stored in `.auth`, as above.

### Million-part pictures

On a separate `stress-million` deployment, export its `E2E_BASE_URL` and
`E2E_PASSWORD` and run the pinned browser from `e2e`.

```bash
../scripts/browser-check.sh 4 npm run test:visual -- --million --workers=1 \
  --timeout=180000 --trace=off --update-snapshots=none
```

The `visual-million` project signs in and checks three views at the same 0.2%
tolerance. Each starts from its own link. The overview checks the 100-tile
layout. The first bay and bolt on the stress route check assembly framing
and individual selection. The pointer leaves the bolt after the hover check.
The three pictures use the `million-` prefix in `tests/visual/approved`.
To capture candidates for review, replace `--update-snapshots=none` with
`--update-snapshots`. Inspect every candidate before accepting it.

## Stress navigation in Chromium

Use a separate [stress installation](../docs/scene-benchmark.md) for each size. With
`E2E_BASE_URL` and `E2E_PASSWORD` set for that installation, run from `e2e`

```bash
BENCH_FIXTURE=stress-million ../scripts/browser-check.sh 2 npx playwright test \
  --project=stress --trace=off --workers=1 --timeout=180000
```

For 100,000 parts use `BENCH_FIXTURE=stress`. The two checks sign in and navigate the
installed scene. Chromium visits opposite ends of the hall, checks individual bolt
probabilities and zero API requests during resident hover, samples the 25,000-part
limit, follows a catalogue link and confirms WebGL disposal after logout. The stress
workflow runs this separately from API traversal. These software-rendered checks
measure correctness. Use the hardware procedure for timing.

## Benchmark on graphics hardware

`benchmark.mjs` follows section 14.2 of the plan. It opens a visible Chromium window, so it needs a
display and a graphics card. With the variables from above:

```bash
BENCH_FIXTURE=demo BENCH_PLANT=MNP-001 node benchmark.mjs matra.json
BENCH_FIXTURE=demo BENCH_PLANT=HBC-001 node benchmark.mjs harbor.json
BENCH_FIXTURE=demo BENCH_PLANT=KDH-001 node benchmark.mjs station.json
```

On each isolated stress deployment, select the matching command and origin.

```bash
BENCH_FIXTURE=stress node benchmark.mjs stress.json
BENCH_FIXTURE=stress-million node benchmark.mjs million.json
```

Both routes alternate between distant rows or tiles and inspect ten distinct bolts in ten
cycles. The harness derives the bay and bolt UUIDs from the seed codes so preparation
doesn't fetch detail chunks. Each cycle records its bolt code. For memory checks set
`BENCH_RUNS=1 BENCH_REPEATS=100` and compare the same destination after each ten-cycle
loop. Check the resident counts before comparing heap and graphics resources.

Both hardware tools require `BENCH_FIXTURE`. They check the UUID, code, seed description and
exact part count before measuring. The optional report file is overwritten if it exists.

| Variable              | Default | Allowed | Meaning                             |
| --------------------- | ------- | ------- | ----------------------------------- |
| `BENCH_RUNS`          | 5       | 1–20    | Runs, each in a new browser context |
| `BENCH_REPEATS`       | 10      | 1–100   | Cycles in each run                  |
| `BENCH_ORBIT_SECONDS` | 15      | 1–60    | Length of the orbit in each cycle   |
| `BENCH_PEERS`         | 0       | 0 or 19 | Additional authenticated API sessions |

Smaller values are for trying it out. Only the defaults or more satisfy the plan. They take more than
15 minutes, during which the window must stay visible and the computer otherwise idle.

Each cycle orbits the facility, zooms into an assembly, hovers ten times over one bolt and returns to
the overview.

- **Frame times** are the times between consecutive frames that drew something. Pauses between two
  draws count as slow frames. The display's refresh rate limits the frame rate.
- **Zooming** uses one synthetic wheel event per frame, because Playwright's own arrive only 30 times
  per second. This leaves out the browser's handling of real wheel input.
- **Hover latency** is the time from the pointer event until the tooltip with the code of that bolt is
  in the page. It leaves out the time until the display shows it.
- **Requests while hovering** are the API requests that the page sent during these hovers.
- **Scene requests at once** counts manifests, single and batched chunk transfers and model
  downloads. The browser counts a cancelled request until it closes. The second number
  leaves out all cancelled requests.
- **Close view** is the last frame after zooming. The p95 and peak values include
  shadow passes and count draws in the same animation frame together. The harness removes
  frame samples from the page before the memory check.
- **Graphics memory** is the viewer's own estimate, not a value of the driver. The summary uses the
  highest value of any cycle in the run. The estimate adds up these parts:
  - the buffers of all loaded geometry and instances, even if they are not drawn now
  - the antialiased drawing buffer and the images shown on screen
  - the reflections, with six cube faces at every mip level and 8 bytes per pixel
  - the shadow map, with 4 bytes of colour and 4 bytes of depth per pixel, so 32 MiB at 2048 × 2048
- **Memory of each cycle** is read after the return to the overview. It shows whether something is
  not released. The console prints the first run, and the report has all runs under `cycles`.
  - `parts` and `chunks` count what the viewer keeps in memory, including what is out of view. They
    can grow while the cycles visit new assemblies, because the viewer keeps up to 25,000 parts. Other
    memory that keeps growing while they stay the same suggests a leak.
  - `heapMiB` is the used JS heap after a garbage collection.
  - `backingStorageMiB` comes from the same call of the Chrome DevTools Protocol (CDP),
    `Runtime.getHeapUsage`. It covers array buffers and external strings, which `heapMiB` leaves out.
    Geometry data is in such buffers. The value is `null` if the browser does not report it.
  - `gpuMiB` is the graphics memory estimate from above.
  - `alive` contains the number of WebGL objects that were created and not deleted. The console shows
    one column for each kind.
- **Median and p95** in the summary compare the runs, by nearest rank. With five runs, p95 is the
  worst run for times, but the best one for frames per second. `results` contains every run.

The benchmark stops with an error and writes no report if samples are missing or the browser draws in
software. The report contains the number of samples of each cycle. It does not compare the results with
the budgets in section 14.1. Counting adds a little work to each frame.

The password is not passed to the browser process, and the session is kept only in memory. Addresses
other than this computer need HTTPS. Do not set Playwright's `DEBUG` variable, because its log can
contain the password.

### One browser and 19 additional sessions

Set `E2E_BASE_URL` to an isolated station, stress or million-part deployment. Run the
matching command with the same settings as the comparison run with no peers.

```bash
BENCH_FIXTURE=station BENCH_PEERS=19 node benchmark.mjs station-peers.json
BENCH_FIXTURE=stress BENCH_PEERS=19 node benchmark.mjs stress-peers.json
BENCH_FIXTURE=stress-million BENCH_PEERS=19 node benchmark.mjs million-peers.json
```

One Node worker signs in each peer separately. Each uses its own cookies and reads the
plant list, root assemblies, manifest, first root chunk and its first child. Every visit
checks the fixture, revision, chunk IDs and instance counts. Peers start evenly over
one second and wait one second between visits. Measurement starts after all 19 peers
complete their first visit. They keep reading across all browser runs. Only Chromium
renders frames.

The report's `peers` section counts complete visits per session during measurement,
five requests per visit, elapsed time and latency distributions. `visitMs` includes
decoding and checks. `detailMs` measures the child chunk through its last byte.
Both include nearest-rank p95. Warm-up and visits crossing a measurement boundary
are excluded. A missing sample for any peer, a failed request or a logout error
invalidates the run. The harness attempts to sign out every session on failure.
Run `node --test support/benchmark-peers.test.mjs` to check the workload against a
local synthetic server without graphics hardware.

## Checking hardware reports

Use one application commit and one fixture, publication, browser, renderer and peer mode per
comparison. Record the application commit and image ID separately. The revision field in
the reports identifies the data publication. Save each run to a unique file. From `e2e`,
the following commands check the 100k series and a separate endurance run.

```bash
node check-performance.mjs stress stress.json
node check-performance.mjs stress stress-peers.json
BENCH_FIXTURE=stress BENCH_RUNS=1 BENCH_REPEATS=100 node benchmark.mjs stress-memory.json
node check-memory.mjs stress stress-memory.json
```

The timing checker accepts several report paths. It requires five distinct browser contexts,
at least ten cycles in each and at least 15 seconds per orbit. It checks every context against
the budgets, including maximum frame counts with shadows. A failed budget exits 1. Invalid
evidence exits 2. Add `--diagnostic` before the fixture to inspect shorter trials. Diagnostics
never grant acceptance. Check the initial wire bytes and complete inventory separately
using the [API traversal](../docs/scene-benchmark.md).

At 100 cycles the browser also identifies the chunks in memory. After sampling the heap,
the probe uses a short-lived Chrome DevTools object group to find one fully loaded set
matching the diagnostics. It checks the plant, publication, descriptor IDs, views and
geometry status before recording a digest of sorted chunk IDs. The probe releases the
object group after each checkpoint, including on failure. Reports contain no heap dumps.

The memory checker compares the same destination, resident IDs, part count and chunk count
in the first, middle and last thirds of each context. It lists unmatched visits and checks
equal-size groups separately for growth when identities change. A rising trend or a destination
without a match in all three periods exits 1 for investigation. Inspect the raw values,
coverage of the route and changes in live WebGL counts before drawing conclusions. A trend
can also reflect cache warmup. This command always produces a diagnostic result.

## Limits

`limits.mjs` takes about 40 seconds and needs the same variables and hardware as the benchmark. It
compares opening, turning and pointing with reference timings in the same browser.

- **Opening** ends when the graphics card finishes the first picture of the complete overview.
  The reference uses an empty page with the same graphics context and shaders, or half a frame
  if the 3D view is ready before the click.
- **Turning and pointing** depend on the refresh rate. With uniformly timed input, the average
  wait for the next picture is half a frame. "Frame without display limit" switches off the
  display cap and compares the viewer with an empty picture.

`BENCH_PLANT=MNP-001 node request-limits.mjs` needs no graphics card. On deployments
with multiple plants, specify the plant code. Use a disposable deployment since the
test makes 300 timed requests per route, then sends traffic over 32 connections.
Throughput includes the time to finish outstanding requests. A separate loopback
server returns the same byte count without authentication or application work.
Its results are an empirical reference for this client and machine. The script
keeps credentials on the application origin and signs out when finished.

`frontend/docs/performance.md` contains and explains the results.

## Reflections

`node bake-reflections.mjs` calculates the reflections of the 3D view and writes them to
`reflections.generated.ts`. Run it only to change them, or if an update of Three.js filters reflections
differently. The approved pictures show whether the result is the same.

## Pictures of the user guide

`capture-guide.mjs` replays the steps of the [user guide](../frontend/docs/user-guide.md) on the
standard station and replaces its pictures and video. It needs a graphics card and the same variables
as the benchmark:

```bash
node capture-guide.mjs
node capture-guide.mjs --matra
```

The first command records the Kőris walkthrough. The second requires the demo and records
Mátra switching on and off, starting after sign-in. Look at every picture before committing it.
The Kőris video shows the username and the password as dots.

## Conventions

- The simulated API answers with the examples in `contracts/examples` and the scenes in
  `frontend/src/app/rendering/testing`.
- Tests use real pointer and wheel events. `support/scene.ts` calculates where a part is on the page
  without using code of the viewer.
