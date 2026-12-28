# Koowayy quality and resilience qualification

This is the test specification for P11-C04/F04, operational controls in P11-C05/F05
and independent P11-C06/F06 verification. It covers the local, read-only digital twin,
its synthetic engineering data and its delivery pipeline. Mátra and Harbor City are
illustrative. No result validates a real plant, physical safety function or control system.

## Basis and ownership

Use [ISO/IEC 25010:2023](https://www.iso.org/standard/25010) for quality characteristics
and [25023](https://www.iso.org/standard/35747.html) for measurement design.
Follow ISO/IEC/IEEE 29119 for [process](https://www.iso.org/standard/79428.html),
[documentation](https://www.iso.org/standard/79429.html) and
[design techniques](https://www.iso.org/standard/79430.html). The engineering budgets
below come from this repository and the approved Phase 11 plan. These mappings do
not assert certification or complete conformance.

Review applicable Level 2 controls against [OWASP ASVS 5.0.0](https://asvs.owasp.org/downloads/),
using [WSTG 4.2](https://wstg.owasp.org/stable/) for scope and
[NIST SSDF 1.1](https://csrc.nist.gov/Projects/ssdf/publications) for build integrity,
defect response and independent review. Use [WCAG 2.2 AA](https://www.w3.org/TR/WCAG22/)
for accessibility checks. Revisit editions on each qualification cycle.

The author runs focused tests. Another engineer reproduces results on the assembled
commit, checking both the controls and the failure paths of the test harness.
Keep all databases, clusters, viewer accounts and ports disposable and distinct.
Do not start destructive drills against an existing installation. Reserve an idle
GPU host for timing and isolate benchmark traffic from other benchmarks.

## Requirements matrix

The table is also the input to `scripts/qa/inventory.mjs`. Its command groups are
defined below. Each row links to an executable check or a manual protocol.
Critical risks include disclosure, incorrect engineering identity or calculations,
unsafe writes, incomplete publication and lost sessions during HA failover.
High risks prevent normal use or violate a performance target. Medium risks concern
operability, maintainability and diagnostics. All mandatory tests must pass.

| ID | Risk | Group | Procedure and expected result | Evidence source |
| --- | --- | --- | --- | --- |
| QA-01 | High | deploy | Install fresh and repeat, sign in, open a plant and inspect a part, verify readiness and logout | scripts/check-station.sh |
| QA-02 | High | fast | Discover all Java and Angular unit/component suites and reject missing, skipped or retried cases | scripts/frontend-results.mjs |
| QA-03 | High | deploy | Reproduce E001–E024, switch facilities, inspect the city, operate the grid and refresh a linked component | e2e/tests/integrated |
| QA-04 | Critical | contract | Reject out-of-range pagination, wrong plant, extra or mistyped generator parameters and stale revisions | contracts/validate.mjs |
| QA-05 | Critical | contract | Exercise all published operations and each protected GET with a logged-out cookie, validate media, schema and status | contracts/live.mjs |
| QA-06 | Critical | fast | Run PostgreSQL 19 fresh, upgrade and repeated initialization, detect partial publication via independent connection | backend/src/test/java/com/laymer/koowayy/StationInstallationTest.java |
| QA-07 | Critical | fast | Compare SQL percentages through HTTP, analytic energy and integer-MW thresholds including adjacent values | frontend/src/app/features/explorer/energy-balance.spec.ts |
| QA-08 | High | fast | Compare seeded nested rotations to independently transformed corners, check geometry bounds and invalid inputs | backend/src/test/java/com/laymer/koowayy/scene/SceneMathTest.java |
| QA-09 | High | fast | Pass clean controls, then kill every targeted Java and Angular mutant at its expected assertion | scripts/backend-mutations.py |
| QA-10 | High | deploy | Use pinned Chromium, compare approved cameras, inspect diffs without automatic baseline updates | e2e/tests/visual |
| QA-11 | High | manual | Check live keyboard focus, motion, contrast and announcements together with axe and assistive technology | e2e/tests/accessibility.spec.ts |
| QA-12 | High | deploy | Run Chromium journeys and Firefox/WebKit sign-in, session and catalogue checks | e2e/playwright.config.ts |
| QA-13 | Critical | security | Verify session rotation, CSRF, revocation, per-address throttle, authorization and safe outage behavior | backend/src/test/java/com/laymer/koowayy/SharedSessionsTest.java |
| QA-14 | Critical | security | Verify pinned dependencies, secrets history, component inventories, images and model reproducibility | scripts/security.sh |
| QA-15 | High | hardware | Measure actual rendered frames, opening, hover and completed scene/model transfers against the limits below | e2e/benchmark.mjs |
| QA-16 | High | load | Compare revision, identities and response digests across independent 1 and 20 viewer sessions | scripts/navigation-benchmark.mjs |
| QA-17 | High | load | Ramp through 20, 40, 60 and 80 viewers or to saturation, return to 20 without pending connections | scripts/qa/load.mjs |
| QA-18 | High | load | Sustain 20 viewers for five minutes after warm-up with zero unexpected errors and bounded latency | scripts/qa/load.mjs |
| QA-19 | Critical | deploy | Lose database connectivity, restart, inject unavailable reads, verify liveness, safe retry and reauthentication | scripts/qa/recovery.sh |
| QA-20 | Critical | ha | Terminate app, database primary and worker, interrupt replication, recover sessions and acknowledged writes | scripts/qa/failover.mjs |
| QA-21 | Critical | ha | Undo failed image/config rollout, recover private backup into fresh cluster, compare digests and access | e2e/ha-restore.mjs |
| QA-22 | High | hardware | Alternate Mátra and Harbor City 100 times, verify context loss, same document and post-GC retention | e2e/qa-memory.mjs |
| QA-23 | Medium | fast | Check architectural dependencies, compilation warnings, lint, immutable migrations, API and geometry compatibility | scripts/compatibility.mjs |
| QA-24 | High | deploy | Repeat installation on clean Compose, singleton kind and three-worker HA kind, compare parity | scripts/kind-verify.sh |
| QA-25 | Medium | load | Record restricted pool and query metrics, startup, traffic, errors, probes and redacted diagnostics | scripts/scene-benchmark.mjs |
| QA-26 | Critical | manual | Independently reproduce the assembled commit from a clean checkout and confirm every mandatory job | .github/workflows/ci.yml |

## Oracles and fixtures

Use separate installations for joint (35), station (10,937), standalone Mátra
(181,524), demo (10,937 + 182,933 + 75,973), stress (100,000) and stress-million
(1,000,000). Harbor City belongs to the demo. Fixture identity includes the seed
marker and plant UUID. Validate the complete hierarchy and all published IDs,
including 100 tiles, 5,100 chunks and 400,000 washers in the million-part fixture.
For this qualification defer dedicated Kőris timing. Keep existing regression and
installation checks intact.

Verify catalogue inheritance and exact percentage/period overrides, including zero.
Compose local transforms into world matrices, check metre/millimetre conversions,
finite vertices, normals, indices, connectors, selection and adjacent fasteners.
Reproduce [the energy example](docs/harbor-energy.md) with 20 GW base, 16 × 300 MW
reserve and 0.0015 × P² losses. At peak demand with 5.15 GW data-centre draw,
3.907 GW reserve must suffice and one MW less must fail. Check the quarter-share
constraint, 24-hour profiles, partial ramps and elapsed GWh separately.

## Command groups and gates

Use Java 27, Node 24.15+ on the 24.x line or the pinned CI runtime, Python 3.11+,
Docker, kind and kubectl. Follow [the contributor guide](CONTRIBUTING.md) to
install dependencies and run fast, contract and security checks. Unset
`KOOWAYY_TEST_URL` so all Docker suites run. Require 95% of changed executable
lines, 90% of changed branches and no overall line or branch coverage regression
in either module. Rebuild the base and candidate with identical tools.
Node gate tests must meet the existing 95/90 threshold. A timeout, compilation
error or unrelated failing test cannot kill a targeted mutant.

### Deploy and security

Follow [Compose](docs/operations.md), [singleton kind](docs/kubernetes.md)
and [HA](docs/ha.md) instructions. Run the entire PR workflow, including browser
inventory controls. Run `scripts/check-station.sh demo` with a disposable viewer.
For the singleton outage check set a unique `COMPOSE_PROJECT_NAME` starting with
`kwqa`, `KOOWAYY_FIXTURE=station`, matching port and loopback E2E origin, then run
`scripts/qa/recovery.sh`. A restart must reject the old session and recover its deep
link after explicit sign-in. A database-only outage must preserve app liveness,
remove readiness and recover without restarting the web process.

Require clean secret history and zero fixable high/critical image findings.
Set `QA_SBOM_DIR` to a private absolute folder outside the checkout for
`scripts/security.sh image`. Retain the source, runtime, gateway, PostgreSQL and operator CycloneDX inventories. Review ASVS V2
validation, V3 browser controls, V4 APIs, V6 authentication, V7 sessions, V8 access
control, V13 configuration, V14 data protection and V16 errors/logging. Verify
the remaining chapters for applicability when the deployment changes.
A separate authorized penetration assessment may cover these controls on a
disposable loopback installation with synthetic data. Record scope, assessor,
residual risk and remediation separately. This suite provides defensive control
tests only. Never publish credentials, exploitable details, session traces,
private backups, process environments or raw Surefire reports.

### Load and reliability

Use [the fixture guide](docs/scene-benchmark.md) to set the viewer password,
`BENCH_FIXTURE` and trusted loopback `E2E_BASE_URL`. Repeat for stress and
stress-million. Save stdout to separate private reports.

```bash
BENCH_RUNS=1 BENCH_WARMUP=0 node --max-old-space-size=64 scripts/scene-benchmark.mjs "$E2E_BASE_URL"
BENCH_VIEWERS=1 BENCH_WARMUP=12 BENCH_RUNS=40 node scripts/navigation-benchmark.mjs "$E2E_BASE_URL"
BENCH_VIEWERS=20 BENCH_WARMUP=2 BENCH_RUNS=10 node scripts/navigation-benchmark.mjs "$E2E_BASE_URL"
node scripts/qa/load.mjs "$E2E_BASE_URL" smoke
node scripts/qa/load.mjs "$E2E_BASE_URL" endurance
node scripts/qa/load.mjs "$E2E_BASE_URL" stress
```

All traversal budget flags must be true. Compressed manifest plus roots ≤500 KiB,
median detailed body ≤250 KiB and detail p95 ≤200 ms. Record p50/p95/p99, throughput,
errors and active/pending connections. The 300-second normal load must finish
without error. It establishes short-duration stability only. During overload
only a controlled 503 or crossing the latency budget can end escalation early.
The subsequent 20-client stage must meet normal targets again.

Run `scripts/ha.sh verify-rollback`, then `node scripts/qa/failover.mjs full` with
`QA_DISPOSABLE` equal to the exact disposable `kw-qa-*` cluster name. Use the same
fixture, port and password as installation. Re-establish three healthy workers
before each of three repetitions. One browser and 19 independent HTTP sessions
must survive. Measure from injection to the first of three complete authenticated
rounds, within 5 seconds for application loss and 60 seconds for primary or
worker loss. On quorum loss require blocked synchronous commit and no successful
protected reads. Measure recovery from reconnection. Compare every acknowledged
marker using an isolated temporary database role. Confirm one writer on rejoin.
Test backup restoration as documented in the HA guide, including old cookie denial.
One host emulates worker faults. Physical host and control-plane loss remain outside scope.

### Hardware and lifecycle

Use the same hardware-accelerated browser and driver at 1920 × 1080 on an idle
host. Set both viewer password variables to the same disposable credential.
On the demo run `node e2e/qa-memory.mjs "$OUT/memory.json"`. This exercises logout
during linked-part focus on alternate sites and compares empty authenticated
resident sets. Require every context to be lost. Discard 20 warm-up visits.
Compare median post-GC retention in the next and last 20 visits. Investigate
trends across all four windows. Fail on growth above 8 MiB JS heap, 2 MiB backing
storage or 10 DOM nodes. These local noise allowances are provisional engineering
limits. Missing measurements fail qualification.

On each of stress and stress-million run the following in sequence with the
corresponding origin. Keep `OUT` outside the checkout.

```bash
for peers in 0 19; do
  BENCH_PEERS=$peers BENCH_RUNS=5 BENCH_REPEATS=10 BENCH_ORBIT_SECONDS=15 \
    node e2e/benchmark.mjs "$OUT/$BENCH_FIXTURE-$peers.json"
done
```

Validate all five reports together using
`node scripts/qa/qualify.mjs "$OUT/memory.json" "$OUT"/stress-*.json`
in a directory containing only these reports. Require opening ≤3 seconds, orbit
and zoom ≥30 FPS and frame p95 ≤33 ms, resident hover p95 ≤50 ms with zero API
calls, ≤4 concurrent completed transfers, ≤25,000 resident parts and estimated
GPU resources ≤512 MiB. Report cancelled transfer overlap separately. Per-frame
p95 ceilings including shadows are 500 draw calls and 2,000,000 triangles, with
absolute limits 1,031 and 2,637,192. No software-rendered timing qualifies.

### Manual acceptance and defect handling

Use a keyboard and desktop screen reader to sign in, navigate the catalogue,
change the demand controls, follow a deep link, recover from an outage and sign
out. Verify the spoken label, value, focus location, status and error announcement
at each step. Check 200% zoom, contrast, reduced motion and focus visibility.
Inspect reference views for clipping, identity, material fidelity and alignment.
Record any unavailable assistive technology explicitly.

For each confirmed defect, search for duplicates, then file a GitHub issue with
task ID, severity, commit, prerequisites, steps, expected and actual results,
sanitized evidence, proposed correction and regression criteria. Link small
suite-blocking fixes to their issues. Keep other work separate. Count a flaky
or missing result as a failure until investigated. Never refresh a golden or
weaken a threshold to clear a failing job.

Record the candidate and base SHAs, image IDs, versions, fixture revisions,
machine, commands, results, issue links and reviewer findings for each run.
Require resolved review threads, independently reviewed current head, passing
`pr-quality` and all applicable local evidence before merging the single PR.
Recheck main CI after merge. No release, license change or public deployment.
