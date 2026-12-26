# Contributing to Koowayy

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

| Owner | Scope | Reviewer |
| --- | --- | --- |
| Codex | Backend, contracts, infrastructure, scripts, CI and root documentation | Claude Code |
| Claude Code | Frontend and its documentation, assets and browser journeys | Codex |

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
`scripts/security.sh image` for dependency files and the built runtime.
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
