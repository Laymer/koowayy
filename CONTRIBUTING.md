# Contributing to Koowayy

**[Nuclear facility](NUCLEAR_IMPLEMENTATION_PLAN.md) — Codex exclusive.**
Codex and its subagents own all NPP work including contracts, data, geometry,
rendering, frontend, tests, documentation, review and integration. Claude Code
must leave NPP tasks and branches untouched, continue only its existing
performance assignments and coordinate shared files with the integration owner.
This exception overrides older assignments for this track only.

Use the [implementation plan](FULL_IMPLEMENTATION_PLAN.md) as the specification.
Track task IDs and blockers in GitHub issues, milestones and PRs. Keep routine
progress updates out of the plan.

## Start a bundle

Check sections 4, 13 and 19 for ownership, dependencies and the current wave.
Start from the same verified commit on `main` as the other agent. For example,
from the main checkout, create a new worktree for the contracts bundle with

```sh
git worktree add -b codex/P02-C01-contracts ../koowayy-contracts main
```

Name branches by owner, bundle and purpose. Keep build outputs, development
ports and Compose project names distinct across concurrent worktrees.

The [27 December handoff](CLAUDE.md) assigns tasks individually, including
those within a partially started bundle. It supersedes earlier area assignments.

| Owner | Scope | Reviewer |
| --- | --- | --- |
| Codex | Existing Codex areas and all tasks unstarted at handoff | Independent reviewer who did not implement the change |
| Claude Code | Work already started, including PR #57 and combined drawing | Codex |

Coordinate changes across ownership boundaries in a separate PR. Agree on
[shared contracts](contracts/) before dependent work. Never ship fixtures
as plant data, commit credentials or edit merged migrations. Record significant
architecture decisions in [docs/adr](docs/adr/).

## Verify and submit

Run the checks for the affected areas from the repository root. See the
[backend](backend/README.md) and [frontend](frontend/README.md) guides for prerequisites.

```sh
(cd backend && ./mvnw --batch-mode verify)
(cd frontend && npm ci && npm run lint && npm run test:ci && npm run build)
(cd contracts && npm ci && npm test)
(cd e2e && npm ci && npm run typecheck && npx playwright install chromium)
```

Follow the [credentialed browser checks](docs/operations.md#develop-on-the-host)
on a disposable Compose installation. They cover both the joint and station.
Without `E2E_PASSWORD`, the deployed journeys skip. Run the phase
demonstration and check previous demonstrations for regressions.

Submit one bundle per PR. Include dependencies, completed IDs, tests, updated
documentation, reproducible commands and results. Include screenshots for visual
changes and measurements for rendering work. Identify any failed acceptance criterion.

Record cross-review findings and resolve defects before merging. A shared
GitHub account cannot provide independent approvals. Wait for dependencies and
checks to pass, respect Laymer's merge and release authorization, and never
force-push to `main`.

## Security checks

From a full Linux amd64 checkout with Docker running, run
`scripts/security.sh secrets` for the reachable commit history and
`scripts/security.sh image` for dependency files, the application and HA workloads.
The scripts download checksum-pinned scanners. Trivy also downloads current
advisory databases. Before pushing, run the secrets check. It rejects
`e2e/.auth/` in the index or any reachable commit, even if a later commit
deletes the session. If a session is committed, invalidate it and remove it
from every affected unpublished commit. Do not share the session file.

Run the scans before opening a PR and rerun after changes
to dependencies or container images. Gitleaks redacts matches. Never copy a
credential into an issue or test report.

CI also reviews dependency changes against the base branch. The image check
rejects fixable high and critical vulnerabilities. The runtime upgrades Ubuntu
packages at build time, so refresh the build cache when validating new fixes.
A clean scan covers the selected advisories and thresholds only.

## Phase 11 regression checks

Use a full checkout, Java 27, Python 3.11+, Node 24.15+ and Docker.
After installing contract dependencies, run the following against the
current base commit. Commit candidate changes locally first. CI checks the
PR merge result against its base.

```sh
base=$(git rev-parse origin/main)
(cd backend && ./mvnw -B -ntp clean verify)
python3 -B -m unittest discover -s scripts -p 'test_*.py'
scripts/backend-coverage.sh "$base"
python3 scripts/backend-mutations.py
node --test --experimental-test-coverage --test-coverage-lines=95 --test-coverage-branches=90 scripts/*.test.mjs
node --test --experimental-test-coverage --test-coverage-lines=95 --test-coverage-branches=90 scripts/qa/*.test.mjs
node scripts/compatibility.mjs "$base"
```

The [baseline](docs/evidence/p11-baseline/README.md) covers the entire Maven
module. JaCoCo counts a line when at least one instruction runs. CI requires
95% of changed executable lines and 90% of their branches. It rebuilds the
base in a temporary directory to compare overall line and branch ratios
without rounding. Use the same environment for both runs. Inspect the
HTML report in `backend/target/site/jacoco/` locally. Keep raw Surefire
reports private. Name test suites with the `Test`, `Tests` or `TestCase`
suffix for the inventory check.

Mutation checks run in scratch copies. Maintain their unique anchors and
expected assertion sites alongside refactors. The compatibility check freezes
published migrations, versioned geometry schemas and existing OpenAPI
definitions, including their descriptions. New paths, operations, components
and optional query parameters still require contract review.

The required PR check `pr-quality` collects backend, contracts, frontend,
Compose, model, security and kind results. Playwright runs without retries
and checks its minimum passing inventory. Select only applicable journeys
for each fixture and update the counts when expanding the suite. Record
independent review against the precise head SHA before merging.

### Angular results and coverage

Run the following from the repository root with a full Git checkout.
Commit the candidate locally first so the comparison uses the intended diff.

```sh
npm ci --prefix frontend
npm --prefix frontend run lint
npm --prefix frontend run test:ci
scripts/frontend-coverage.sh "$(git rev-parse origin/main)"
python3 -B scripts/frontend-mutations.py
npm --prefix frontend run build
```

The CI test command checks every `.spec.ts` and `.test.ts` in `frontend/src`
for a nonempty result and one successful attempt per test. It rejects skips,
retries, missing files and unhandled errors. Use the regular `npm test` command
inside `frontend` for focused development runs.

The [coverage check](scripts/frontend_coverage.py) inventories TypeScript
sources independently of the test imports. It excludes test files, declarations
and four named fixture helpers. Inspect the HTML report in
`frontend/coverage/koowayy`. The check measures the base in a temporary
directory and compares overall line and branch ratios without rounding.
At least 95% of changed executable lines and 90% of changed branch outcomes
must be covered. Type-only edits can contribute no executable locations.

The frontend mutations cover obsolete chunk cancellation, renderer disposal,
unsafe request replay and reserve dispatch at exact MW thresholds. Each must fail
at the intended assertion after a clean control. When refactoring these paths,
update the source and assertion anchors in the same change.

## Industrial qualification

Use the [QA plan](QA_TEST_PLAN.md) for all 26 risk areas and the [HA guide](docs/ha.md)
for the optional cluster. Run `node scripts/qa/inventory.mjs` to export the case
matrix and tracked file responsibility map. This maps files to test areas. Actual
execution and coverage require the corresponding test reports. Run
`node --test scripts/qa/*.test.mjs` for the qualification gates. Keep results,
SBOMs, secrets, dumps and browser sessions outside the checkout.
