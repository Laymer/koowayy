# Koowayy

Explore the Kőris District Heating Station in 3D. The synthetic facility
contains 10,937 individually selectable components across seven systems,
from the heat exchangers to the spare impeller on the maintenance bench.
Angular and Spring Boot serve the application on one origin with PostgreSQL 19.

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

## Explore the station

Sign in as `viewer`, open the heating station and select **SYS-300** in the
assembly tree. Open **P-301** and its centrifugal pump, inspect the casing
and return to Overview. In Catalogue search for `EQ-IMPELLER-200`. The four
installed impellers and the spare share one definition. Choose
`MA-701-IMPELLER` to see the spare on the maintenance bench.

Compose installs the station by default. Upgrading the sample joint keeps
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
  both the station and a separate 100,000-part stress fixture.
- [Model provenance](assets/README.md) records the original impeller, its
  reproducible build and current licensing status.
- [Release notes and verification](docs/release.md) tracks limitations,
  acceptance evidence and outstanding release decisions.
