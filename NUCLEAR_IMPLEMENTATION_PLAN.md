# Mátra Nuclear Power Station · Codex implementation track

The [linked demo extension](CITY_IMPLEMENTATION_PLAN.md) adds Harbor City and 16 reserve modules to the original standalone design below.

Add the fictional MNP-001 beside Kőris in the authenticated Facilities list.
Use the same read-only catalogue, scene streaming, navigation, inspection,
and per-instance illustrative probabilities. Model the exterior and serviceable
parts of ten units with open buildings, each based on a validated 18,028-part
template. Add 1,244 parts in a common electrical yard for a total of 181,524.
Exclude sealed internals, real operational controls and real plant layouts.
Provide a viewer-only animation of the fictional 20 GW plant feeding the grid.

## Parallel bundles

Codex owns every NPP task including browser, rendering, assets and review.
Branch from verified main in dedicated worktrees with isolated ports, builds
and volumes. Coordinate the publication and fixture helpers with Phase 11.
Keep each bundle separately reviewable. Implement first, then add focused
tests before acceptance. Use independent Codex review against the exact head.

| ID (NPP-) | Deliverable | Depends on |
|---|---|---|
| 001 | Plan, ownership and placement conventions | main |
| 002 | Plant-scoped identities preserving KDH-001 and J-101 | 001 |
| 003 | Generic shell-course v1 geometry contract, bounds and clearance | 001 |
| 004 | Site layout, named anchors, roots and equipment conventions | 001 |
| 005 | Facility selection and viewer switching | 001 |
| 006 | Shared catalogue, locked installation and publication | 002 |
| 007 | Per-plant inventory and physical validation | 002, 004 |
| 008 | Shell renderer and catalogue preview | 003 |
| 009 | Cutaway containment, foundation and dome | 003, 004 |
| 010 | Vessel exterior and supports | 004 |
| 011 | Steam generator exteriors and circulation | 004 |
| 012 | Turbine, drive train and generator | 004 |
| 013 | Condenser and pump trains | 015 |
| 014 | Two cooling towers and basins | 003, 004 |
| 015 | Cooling water pumps, headers and valves | 004 |
| 016 | Foundations, hall, racks, walkways and stairs | 015 |
| 017 | Instrumentation and workshop | 004 |
| 018 | Integrate modules, connections, exact inventory, installation defaults | 005–017 |
| 019 | Multi-facility journeys, visual and performance evidence | 018 |
| 020 | Compose and kind qualification, documentation and review | 018, 019 |
| 021 | Accessible on/off switch, flow diagram, GW and GWh meters | 023 |
| 022 | Ten-unit campus, grid, stable prefixes, progressive overview | 018 |
| 023 | Three.js export routes and animated pulses | 018 |
| 024 | Responsive camera framing and compact flow panel | 021, 022 |
| 025 | Combined deployment, live compact output, upgrade protection and walkthrough | 018–024 |
| 026 | Accurate selection highlights on fasteners far from the origin | 025, combined drawing |

The expanded user request supersedes the original single-unit delivery.
Qualify 019 and 020 against the combined 021–024 result. Retain the single
unit as a reusable template and integrity check. Keep one public facility ID.

## Generation display

Each UNIT-01 through UNIT-10 owns ten functional groups. Retain the original
codes for unit 1 and prefix subsequent units with U02- through U10-. GRID
owns ten transformer bays, two collection buses and twenty transmission
supports. Publish energyFlow in GRID assembly properties with unitCount,
netPowerPerUnitGw and paths in world metres. Do not send control requests.

A local switch ramps net output between zero and 20 GW over four seconds.
Integrate elapsed time including partial ramps to calculate exported GWh.
Switching off retains the session total. Leaving the viewer resets it.
Render real structural components in the wide overview and progressively
stream smaller machinery and hardware. Animate the grid paths and accessible
diagram while respecting reduced motion. Release animation resources on exit.

## Placement and interfaces

Use the existing station template package and millimetres, +Y up, camera
toward the site from +X,+Y,+Z. The ten group codes NPP-100 through NPP-1000
increment by 100. In order they own containment, reactor equipment, steam
generation, turbine hall, condensation, cooling towers, cooling water,
instrumentation, structures and workshop. Keep the containment opening toward
the camera, towers behind the machinery and roofs open. Each module owns its
local equipment, poses, defined connection faces and hardware. The integrator
owns the shared coordinate layout, registration and inter-system joints.

Use shell-course v1 with bottomDiameterMm, topDiameterMm, heightMm,
wallThicknessMm and sweepDegrees (180 or 360). The bottom centre is the
origin. Half courses occupy negative Z. Stack individually identifiable
courses into the dome and waisted towers. Reuse existing templates and
the approved impeller. Keep facility data out of Angular.

Use the existing plant API and schema. Install both facilities by default
with KOOWAYY_FIXTURE=demo. Keep station, nuclear, joint and stress isolated
and preserve future stress-million support. Upgrade Kőris in place, keep
stable IDs, merge identical catalogue entries and reject conflicting entries.
Rebuild both scenes in one transaction. Repeating installation must preserve
unchanged revisions and inventory digests.

## Acceptance

- Retain Kőris's 10,937 parts, 563 assemblies, 183 referenced definitions,
  inventory digest and six reference views. Validate both plants independently
  for hierarchy, extents, stock, physical connections, clearance and scene
  membership. Test fresh, upgrade, repeat and failed publication.
- Sign in, open both cards, inspect the cutaway, turbines, towers and a pump
  down to adjacent bolts. Compare overrides, follow a shared impeller across
  plants, refresh a deep link and switch repeatedly with delayed responses.
  Check cleanup, context recovery, logout, anonymous denial and wrong-plant IDs.
- Review ten Mátra views covering overview, containment, vessel, steam
  equipment, turbine, towers, pump, bolt, one complete unit and grid. Use deterministic framing,
  observable settlement, real pointer events and credentialed Playwright.
- Apply sections 14–17 of the main plan and the contributor quality gates.
  Measure real hardware separately from software CI. Verify clean Compose
  and kind deployments and record unmet criteria before integration.
