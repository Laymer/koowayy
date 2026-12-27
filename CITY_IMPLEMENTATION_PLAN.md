# Harbor City · second urban load on Mátra's network

Build on PR #83, which includes the grid, towns and data centre on top of
PR #81. Keep the existing urban load. Give the second city its own metered
connection and a selectable, fully streamed inventory. All illustration and
simulation stay local. Keep Kőris and the standalone fixtures working.

| Bundle | Work | Verification |
| --- | --- | --- |
| CITY-01 | Integrate a third site into the demo transaction, catalogue, manifest and chunk hierarchy | Fresh, repeat and upgrade on PostgreSQL, exact membership and API links |
| CITY-02 | Generate a fictional waterfront metropolis with 18 districts, buildings, public works, transit, substations and service hardware | Catalogue identity, placement, levels of detail and stable inventory |
| CITY-03 | Share the plant clock, losses and consumers between directly linked views. Model daily demand, weather, electrification and flexibility | Energy conservation, sector profiles, shortages, session isolation and accessible controls |
| CITY-04 | Exercise the three-site demo through existing API, browser, visual and installation gates | Compare the network, inspect city parts and revisit a deep link |
| CITY-05 | Connect a scaled skyline on the grid to the detailed model, illuminate buildings and animate feeder routes | Check alignment, camera, reduced motion and resource disposal |
| CITY-06 | Document energy assumptions and investigate additional nuclear electricity options | Primary sources, clear limits and reproducible scenarios |

The bundles run in separate Codex worktrees from the same grid commit. Reconcile
changes to the shared network at integration. Do not edit Claude's worktree.
Use the normal facility API. Store the city link and a simplified skyline on
the plant's grid assembly, and metadata for feeder routes and the source on the
city intake. Link to inspect the full city rather than fetching it at plant startup.
Use world metres for animation routes and millimetres for component templates.

## Peak demand extension

The highest selectable case combines a 16:00 heatwave, full electrification,
no demand response and full data centre workload. With grid losses and the towns'
allocation preserved, the original 20 GW plant cannot cover that load.

| Bundle | Work | Verification |
| --- | --- | --- |
| CITY-07 | Add an inspectable annex with 16 fictional 300 MW modules to the linked plant | Keep existing part IDs, trace each module to its bus and validate each mounting |
| CITY-08 | Ramp extra power up to 4.8 GW only when needed. Offer a switch to compare against the original plant | Test all hourly peaks, power and energy accounting, shutdown and returning between views |
| CITY-09 | Illuminate the annex separately, integrate publication and document the capacity calculation | Compare demand against delivery on the deployed grid, check visual and API budgets |

The expanded demo uses 24.8 GW of installed net capacity. The original plant remains
available as the standalone nuclear fixture. Neither grid losses nor the maximum
data centre workload change when adding generation.

## CITY-10 · Combined facility display

The demo groups Mátra and Harbor City in one card and streams both inventories in a
single full-scale world. This supersedes the scaled skyline and deferred city opening in
CITY-05 for paired installations. Each inventory retains its authenticated API, catalogue
identity, scene revision and selection addresses. Kőris and standalone fixtures remain
independent. See the [combined view](frontend/docs/user-guide.md#choose-a-facility) and
[rendering architecture](frontend/docs/rendering.md#power-grid-data-centre-and-city).
