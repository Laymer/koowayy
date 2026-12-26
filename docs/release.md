# Koowayy v1.0.0 candidate notes

This is a working candidate for a local, read-only viewer. Publication
requires Laymer's decision. No release tag or public licence is implied.

## What to try

Sign in, open the Kőris station and expand secondary circulation.
Follow P-301 into the pump assembly. Inspect the impeller, then search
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
  approved for this sample and has no separate public licence. The
  freely licensed model requirement remains open.

## Verification record

The 2026-12-26 rehearsal used a fresh Git clone, a separate Compose project
and empty volumes matching the source tree of
[bc339fb](https://github.com/Laymer/koowayy/commit/bc339fb).
Docker's local build cache was available. For the
following checks, use the commands in [operations](operations.md),
[model validation](../assets/README.md) and [scene benchmarks](scene-benchmark.md).
The [implementation plan](../FULL_IMPLEMENTATION_PLAN.md) defines the full
acceptance criteria in sections 14 and 21.

| Check | Evidence |
| --- | --- |
| Backend | 130 tests passed on JDK 27 with PostgreSQL 19, including populated migration, invalid references, authorization, read-only grants and projection recovery |
| Contracts | 18 operations, 17 examples, 33 generator versions and nested transforms validated |
| Assets | Five checks passed and rebuilding the impeller left the approved files unchanged |
| Frontend | Lint, 1,072 unit tests and production build passed on the P07-F01 viewer |
| Cross-browser | An isolated Playwright 1.66.1 configuration ran the integrated auth and catalogue specs from this checkout in Firefox and WebKit over loopback on the joint fixture. All eight checks passed |
| Clean Compose installation | The authenticated traversal verified 10,937 parts in 46 chunks. Chromium completed pump inspection and spare focus |
| Stress | Two installations of the seed on the same database retained revision 1. Five measured traversals verified 100,000 parts in 510 chunks |
| Security | [PR #29](https://github.com/Laymer/koowayy/pull/29) passed dependency review, history scanning and image checks for fixable high and critical issues |
| Persistence | Independent Compose restore verified a working viewer and new database credentials. The kind restore matched all public table digests and checked grants |
| Kubernetes | [PR #30](https://github.com/Laymer/koowayy/pull/30) documents local initialization failure, recovery, pod replacement, image rollback and the forwarded browser journey |

## Before publication

Use the exact proposed commit for the final pass. Record its SHA with
workflow links and reports. Exclude secrets, browser sessions and database
archives from published artifacts.

- [ ] Verify login, expiry, logout, protected assets and the read-only catalogue.
- [ ] Complete the station walkthrough, including fastener selection, zero
      override, model focus and resident hover with no network requests.
- [ ] Check Firefox and WebKit authentication and catalogue coverage on main.
- [ ] Review reference screenshots, keyboard navigation and reduced motion.
- [ ] Attach five-run hardware results for both fixtures, including timing,
      resource counts and memory after repeated navigation.
- [ ] Verify clean installation, recovery and rollback on the candidate commit.
- [ ] Confirm all required checks and cross-reviews passed.
- [ ] Resolve model licensing and obtain the publication decision from Laymer.
