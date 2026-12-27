# Koowayy

Explore **Mátra & Harbor City** in one 3D view. Follow electricity from the nuclear
station to the towns, data centre and waterfront districts. A second facility,
**Kőris District Heating Station**, has seven systems to inspect. All three fictional
sites share a searchable catalogue and individually selectable parts down to the fasteners.
Angular and Spring Boot serve the application on one origin with PostgreSQL 19.

[Illustrated user guide](frontend/docs/user-guide.md) ·
[Harbor City demonstration](frontend/docs/guide/harbor-tour.webm) ·
[Demand and generation research](docs/harbor-energy.md) ·
[Watch Mátra send power to the grid](frontend/docs/guide/matra.webm) ·
[Kőris walkthrough](frontend/docs/guide/walkthrough.webm) ·
[Candidate verification](docs/release.md#verification-record)

[![Mátra at 20 GW with the ten units connected to the grid](frontend/docs/guide/matra-generation.png)](frontend/docs/user-guide.md#follow-simulated-electricity-generation)

## Start locally

Use Linux containers with Docker Engine or Docker Desktop, Buildx and
Docker Compose. On WSL, enable Docker Desktop integration for your distribution.
The container build supplies Java and Node. Choose a unique viewer password
of at least 12 characters. In Bash, run the following from the directory
where you want the checkout.

```bash
git clone https://github.com/Laymer/koowayy.git
cd koowayy
./scripts/preflight.sh
read -rsp 'Viewer password: ' KOOWAYY_VIEWER_PASSWORD
export KOOWAYY_VIEWER_PASSWORD
docker compose up --build --wait
unset KOOWAYY_VIEWER_PASSWORD
docker compose ps --all
```

Open [Facilities](http://127.0.0.1:8080/plants) and sign in as **viewer**.
If the page is unavailable, check [readiness](http://127.0.0.1:8080/actuator/health/readiness)
and inspect the logs below. A successful `initialize` service exits with
code zero. The web service and PostgreSQL should be healthy.

The default port binds to loopback. For parallel installations, copy
`.env.example` to `.env` and choose a unique project name and port.
PostgreSQL has no published host port. Its data and the two generated
database passwords live in three volumes. Keep them together.

## Viewer accounts

Initialization creates the `viewer` account or updates its password. An empty
value leaves existing accounts unchanged and creates no account on a fresh
database. Only the initializer receives the password. Users with Docker
access can inspect its environment. Treat this as a local deployment.
Restart the application to invalidate existing sessions after rotation.

The idle timeout defaults to 30 minutes. Override `KOOWAYY_SESSION_TIMEOUT`
with a duration such as `15m`. See the [API guide](contracts/openapi/README.md)
for cookie handling and failure codes.

## Send power to the grid at Mátra

Open **Mátra & Harbor City**. **Overview** shows the whole network.
Choose **Plant** to see Mátra up close and switch on **Power generation**
in the **Energy flow** panel. Follow the moving markers through the
generator transformers onto two transmission
lines. Each unit contributes 2 GW at full output. The display ramps to 20 GW
in four seconds. Expand the panel to see the diagram and cumulative energy
sent to the grid in GWh. Switching off preserves the total until you leave
the viewer. The simulation runs locally and uses fictional values.

Select a generating unit in the assembly tree to explore its cutaway
containment, open turbine hall, two cooling towers and pump galleries.
Each unit contains 18,028 parts. The electrical yard adds 1,244 and the modular
annex adds 1,409 for **182,933 inspectable parts** in the demo. The standalone
[nuclear fixture](NUCLEAR_IMPLEMENTATION_PLAN.md) retains the original ten units.

## Supply Harbor City at peak demand

Choose **City** in the network controls or **Harbor City** above the assembly
tree to explore 18 districts and 75,973 parts. Switching sites keeps the same
clock, demand settings and power meters running. Open **City demand** and try a
16:00 heatwave with 100% electrification. The plant can call on 16 extra 300 MW
modules, bringing installed capacity to **24.80 GW**. Toggle **Automatic reserve**
to see how much of the city's demand the original plant could supply.
See the [calculation and research](docs/harbor-energy.md).

[![Harbor City with active feeders along the waterfront](frontend/docs/guide/harbor-city.png)](frontend/docs/user-guide.md#inspect-harbor-city)

## Inspect the 10,937 parts at Kőris

Sign in as `viewer`, open the heating station and expand **Secondary
circulation**. Select **P-301**, expand it and open the centrifugal pump.
Drag to orbit, use the wheel to zoom and point at a part to identify it.
Click to pin its properties. Press **F** to focus. Choose **Overview**
or press **Home** outside the assembly tree to return to the whole station.

In **Catalogue**, search for `EQ-IMPELLER-200`. Drag the preview to turn
the impeller. Kőris has four installed pump impellers and one spare. Mátra shares the same definition.
Choose `MA-701-IMPELLER` to see the spare on the maintenance bench.

To compare individual fasteners, search for `PW-HB-M16`. Follow an
occurrence into the station and inspect a neighbouring bolt. Each bolt
has its own identity and can override the catalogue failure probability.

Compose and kind install all three inventories by default (`KOOWAYY_FIXTURE=demo`).
The Facilities page shows two cards. Mátra and Harbor City keep their original
addresses, so existing links to parts and assemblies still open the correct site.
For a single facility, use `station` or `nuclear` in a fresh Compose
project. Upgrading the sample joint keeps
its 35 part IDs and moves J-101 to the bench. For the small regression fixture,
use a separate project and port with a viewer password set.

```sh
KOOWAYY_FIXTURE=joint KOOWAYY_PORT=8081 docker compose -p koowayy-joint up --build --wait
```

The [backend guide](backend/README.md) describes the templates and inventory.
All measurements and failure percentages are illustrative.

## Inspect or stop the deployment

```sh
docker compose logs --tail 100 postgres initialize app
docker compose down
```

Normal shutdown retains the volumes. Adding `--volumes` deletes local data
and credentials. Use only for a deliberate reset of a disposable installation.

## Verified candidate

[Application revision d3684e6de1ae7563a20b8c5a067545ff18c8dab8](https://github.com/Laymer/koowayy/commit/d3684e6de1ae7563a20b8c5a067545ff18c8dab8)
was tested from a fresh clone on Compose and kind. See the [verification
record](docs/release.md#verification-record) for workflow links, recovery
results and [hardware measurements](docs/release.md#hardware-measurements).
The original impeller remains unlicensed. No release has been published.

## Development

See [contributing](CONTRIBUTING.md) for the automated checks and PR process,
[backend](backend/README.md) and [frontend](frontend/README.md) for host
builds, and the [implementation plan](FULL_IMPLEMENTATION_PLAN.md) for scope.
The Dockerfile pins Node 26.15.1 and Temurin 27 by digest. Local verification
used Docker Engine 29.8.2, Compose 5.6.0 and Buildx 0.37.2.

## Local Kubernetes

The [kind guide](docs/kubernetes.md) covers a single-node installation,
loopback access, monitoring, rollout recovery, verified PostgreSQL backups
and explicit teardown. It uses the Compose application image and the same
PostgreSQL digest.

## Guides

- [Architecture and API](docs/architecture.md) covers data ownership, transforms,
  geometry generation, progressive loading and security.
- [Development and operations](docs/operations.md) covers host builds, version
  pins, Compose troubleshooting and a restore into a fresh project.
- [Benchmarking](docs/scene-benchmark.md) runs authenticated traversals of
  the station and isolated 100,000-part and million-part fixtures. See the
  [million-part results](docs/evidence/p11-million/README.md) for API limits.
- [Model provenance](assets/README.md) records the original impeller, its
  reproducible build and current licensing status.
- [Release notes and verification](docs/release.md) tracks limitations,
  acceptance evidence and outstanding release decisions.
