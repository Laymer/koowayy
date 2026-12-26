# Koowayy v1.0.0 candidate notes

This is a working candidate for a local, read-only viewer. Publication
requires Laymer's decision. No release tag or public licence is implied.

## What to try

Sign in, open the Kőris station and expand secondary circulation.
Follow P-301 into the pump assembly. Inspect the casing, then search
the catalogue for `EQ-IMPELLER-200` and focus the spare on the maintenance
bench. For a smaller target, inspect the fasteners of J-101. To see
a zero override, search the catalogue for `PM-VESSEL-900` and select
`EV-402-SHELL`. Its 0% per year overrides the definition's 0.12% per year.

The station contains 10,937 placements, 563 assemblies and 183 referenced
definitions. Its geometry combines 33 versioned generators with an
[original model](../assets/README.md). PostgreSQL publishes revisioned
chunks for progressive loading. Operators can use [Docker Compose](operations.md)
or a [local kind cluster](kubernetes.md).

## Upgrades and limits

- Back up first. The initializer can upgrade the sample joint into the
  full station while retaining its links. Use a fresh project for stress
  testing. Downgrading the application does not undo migrations.
- The V5 upgrade test covers the shipped generated fixture. Independently
  populated V5 model references may fail the new V6 content foreign key.
  Rehearse upgrades on a copy before opening an existing installation.
- The station illustrates catalogue relationships and camera navigation.
  Geometry, component ratings and failure probabilities are synthetic.
  Alignment tests cover connections and selected clearances. They do
  not certify collision-free geometry or engineering suitability.
- Sessions and throttling live in one application process. Keep the
  service on loopback. Restarting it signs viewers out.
- Flyway 12.11.0 warns that PostgreSQL 19 is beyond the major versions
  it has verified. PostgreSQL 19.0 passed the migration and recovery tests.
- The project has no public source licence. The original impeller is
  approved for this sample and has no public licence either. Laymer
  confirmed this on 26 December 2026 and dropped the requirement for a
  freely licensed model.

## Verification record

The application candidate is [`d3684e6de1ae7563a20b8c5a067545ff18c8dab8`](https://github.com/Laymer/koowayy/commit/d3684e6de1ae7563a20b8c5a067545ff18c8dab8).
The verification report and guide links were added afterwards. No release
tag was created.

On 26 December 2026 a fresh Git clone with `umask 077` and empty Compose
volumes ran the [quick start](../README.md#start-locally). Docker's build
cache was available. [PR #48](https://github.com/Laymer/koowayy/pull/48)
fixed access to the role script and approved models in a private checkout.
The host files remained mode 0600. The initializer succeeded and the
application read the GLB with its non-root account.

| Check | Result |
| --- | --- |
| Backend | JDK 27.0.1.1 and PostgreSQL 19.0 passed 138 tests, including populated migration, read-only grants, unauthorized access, idle expiry and projection recovery. |
| Contracts and assets | Verified 18 operations, 17 examples, 33 generator versions and nested transforms. Five model tests passed. Rebuilding the impeller left the approved files unchanged. |
| Frontend | Node 24.19.0 passed lint, contract drift detection, 1,108 unit tests, the production build and Playwright type checking. |
| Browser | [Main CI](https://github.com/Laymer/koowayy/actions/runs/51982436008) passed 71 simulated Chromium checks, seven deployed joint checks, 47 Firefox and WebKit checks, nine station checks and all six pinned visual comparisons plus setup. Fixture-specific cases and Chromium-only login failures skip in other configurations. |
| Live preview | A held material response changed the rotated impeller's colour without changing its screen bounds or fetching the GLB again. A forced HTTP 503 left an empty canvas and an error. Choosing a bolt restored the preview. |
| Compose recovery | Both restart stages passed. A checksum-verified dump restored in one transaction on a second project with fresh database credentials. Both databases reported revision 1, 10,937 parts, 46 chunks, one model and no runtime UPDATE privilege on part instances. |
| Deployment checks | Before and after restore, all 18 live operations, protected GLB delivery, HTTP 401 and 409 handling, and nine regular Chromium checks passed. The two session restart cases run separately. |
| Kubernetes | [Kind CI](https://github.com/Laymer/koowayy/actions/runs/51982449755) passed pod replacements, persistence, Service readiness, rollback after an unavailable image, table digest checks after restore, 18 live API operations and nine browser checks through the local forward. |
| Security | [Security CI](https://github.com/Laymer/koowayy/actions/runs/51982455411) and the local Gitleaks and Trivy runs passed. Gitleaks reported 136 commits scanned. The dependency and image scans cover fixable high and critical vulnerabilities. |
| Stress API | [Stress CI](https://github.com/Laymer/koowayy/actions/runs/51982452442) retained revision 1 through two initializations. After warm-up, five traversals verified 100,000 parts in 510 chunks each. The 2,500 detailed requests had p95 latency of 5.028 ms and p95 transfer size of 15,158 bytes. The manifest and roots transferred 29,248 bytes compressed. [Raw traversal results](evidence/d3684e6/api-stress.json) |

### Reproduce the checks

Follow [host verification and Compose recovery](operations.md),
[model validation](../assets/README.md), [deployment parity](../e2e/DEPLOYMENT.md),
[kind verification](kubernetes.md) and [API benchmarks](scene-benchmark.md).
The [implementation plan](../FULL_IMPLEMENTATION_PLAN.md) defines the budgets
in section 14 and the release checklist in section 21.

## Hardware measurements

The [station report](evidence/d3684e6/station.json) and
[stress report](evidence/d3684e6/stress.json) are from the unmodified
[hardware benchmark](../e2e/README.md#benchmark-on-graphics-hardware)
at the candidate commit. Each fixture used five fresh browser contexts
with an authenticated session. Each context ran ten cycles of a 15-second
orbit, assembly zoom, ten pointer hovers on one resident bolt and a return
to the overview.

The machine ran Chromium 161.0.8219.4 at 1920 × 1080 under WSLg with an
NVIDIA GeForce RTX 5090, driver 621.14 and ANGLE over D3D12. Timing measures
frame submission and tooltip updates in the browser. Physical display
latency is outside these measurements. Zoom uses a synthetic wheel event
on each animation frame. Orbit and hover use Playwright pointer input.

| Standard five-run benchmark | Station, 10,937 parts | Stress, 100,000 parts |
| --- | ---: | ---: |
| Interactive overview, median / p95 | 406 / 600 ms | 418 / 510 ms |
| Orbit, median FPS | 59.9 | 59.9 |
| Zoom, median FPS | 59.9 | 60.0 |
| Worst frame time p95 across both motions | 16.8 ms | 16.8 ms |
| Worst tooltip latency p95 | 17.4 ms | 17.2 ms |
| API requests during 500 hovers | 0 | 0 |
| Most overlapping scene requests, including cancellations | 4 | 5 |
| Most overlapping scene requests, excluding cancellations | 4 | 4 |
| Maximum close-view draw calls | 256 | 85 |
| Maximum close-view triangles | 1,408,472 | 407,416 |
| Peak draw calls including shadows | 648 | 878 |
| Peak triangles including shadows | 1,983,748 | 2,231,112 |
| Highest graphics memory estimate | 99 MiB | 98 MiB |

In the standard five runs, close-view samples stayed within the typical
budgets of 500 calls and two million triangles. Shadow redraws exceeded the call budget on both
fixtures and the triangle budget on stress. The stress run also exceeded
four simultaneous requests when counting requests the browser was still
cancelling. The [scheduler](../frontend/src/app/rendering/streaming/scene-streamer.ts)
limits active work to four. The graphics estimate includes reflection
faces, mip levels and the shadow depth buffer. Earlier estimates omitted
some of this storage. Driver allocations and performance on slower GPUs
remain unverified.

### Repeated navigation and cleanup

A separate [memory check](evidence/d3684e6/README.md#repeat-route-memory-check)
repeated ten destinations three times with a three-second orbit. Values
below were taken after garbage collection at cycles 10, 20 and 30. A
two-second pilot stopped when it could not find a visible point on the
target bolt. Both three-second checks and the standard benchmarks above
completed with every required hover sample.

| Metric at cycles 10 / 20 / 30 | Station | Stress |
| --- | --- | --- |
| Resident parts | 8,377 / 8,377 / 8,377 | 17,440 / 17,680 / 18,000 |
| Resident chunks | 35 / 35 / 35 | 165 / 168 / 169 |
| JavaScript heap, MiB | 17.40 / 17.84 / 18.07 | 28.24 / 28.95 / 29.07 |
| Backing storage, MiB | 3.80 / 3.80 / 3.80 | 2.85 / 2.86 / 2.88 |
| Live buffers | 914 / 915 / 915 | 1,635 / 1,668 / 1,668 |
| Vertex arrays | 789 / 792 / 792 | 2,918 / 3,058 / 3,103 |

The supplemental runs produced different close views and peak frames.
The station reached 523 calls in a close view, above the 500-call
target. The highest stress frame counts across all tests came from this
run, with 1,031 calls and 2,637,192 triangles including shadows. These
are independent maxima and can occur on different frames.

| Supplemental 30-cycle check | Station | Stress |
| --- | ---: | ---: |
| Maximum close-view draw calls | 523 | 45 |
| Maximum close-view triangles | 1,559,656 | 296,640 |
| Peak draw calls including shadows | 633 | 1,031 |
| Peak triangles including shadows | 1,821,292 | 2,637,192 |
| Most overlapping requests including / excluding cancellations | 4 / 4 | 5 / 4 |

The stress viewer retained additional chunks. At cycle 11 it added three
chunks, 240 parts and 33 buffers. The station heap grew by 0.67 MiB even
with the same number of resident parts. Vertex array counts on stress
were still increasing at the last reading. These checks do not establish
long-term memory stability. Both fixtures stayed below the 25,000-part
cache limit during these runs.

Switching to Catalogue removed the canvas and fired `webglcontextlost`
in both runs. The collected heap fell to 10.44 MiB on the station and
9.93 MiB on stress. The browser counters cannot measure implicit release
of driver memory after a context is lost.

## Candidate checklist

- [x] Verify login, expiry, logout, protected assets and the read-only catalogue.
- [x] Inspect individual fasteners, probability overrides, model focus and resident hover.
- [x] Check Firefox and WebKit authentication and catalogue coverage on main.
- [x] Review the guide, walkthrough, reference screenshots, keyboard and reduced motion.
- [x] Record five-run hardware results and repeated navigation for both fixtures.
- [x] Verify clean installation, independent recovery and image rollback.
- [x] Record cross-reviews and required checks on the final implementation PRs
      [#48](https://github.com/Laymer/koowayy/pull/48),
      [#49](https://github.com/Laymer/koowayy/pull/49) and
      [#50](https://github.com/Laymer/koowayy/pull/50).
- [x] Decide on licensing. The project and the original impeller stay unlicensed.
- [ ] Before publication, review the performance exceptions.
- [ ] Obtain explicit authorization from Laymer before tagging or publishing.
      On 26 December 2026 Laymer decided not to publish a release yet.
