# Koowayy

Explore the Kőris District Heating Station in 3D. The synthetic facility
contains 10,937 individually selectable components across seven systems,
from the heat exchangers to the spare impeller on the maintenance bench.
Angular and Spring Boot serve the application on one origin with PostgreSQL 19.

## Start locally

Use Linux containers with Docker Engine or Docker Desktop, Buildx and
Docker Compose. WSL users should enable Docker Desktop integration for
their distribution. Set a viewer password as described below before the first launch.
Run these commands in the repository root.

```sh
./scripts/preflight.sh
docker compose up --build --wait
docker compose ps
```

Open [Facilities](http://127.0.0.1:8080/plants) or check
[readiness](http://127.0.0.1:8080/actuator/health/readiness).
The default port is bound to loopback. For parallel installations, copy
`.env.example` to `.env` and choose a unique project name and port.
Host Java, Node, kind and kubectl are optional for this demonstration.

PostgreSQL generates separate passwords for the migrator and runtime roles
during provisioning. The database and passwords live in three project-scoped
volumes. Keep these volumes together. PostgreSQL has no published host port.
The one-shot `initialize` service runs Flyway before the web process starts.
An exit code of zero is expected.

## Provision a local viewer

Set `KOOWAYY_VIEWER_PASSWORD` in the shell or your ignored `.env` file before
starting Compose. Use a unique random value of at least 12 characters. For
example, in Bash or Zsh, read the password without saving it in shell history.

```sh
read -rs KOOWAYY_VIEWER_PASSWORD
export KOOWAYY_VIEWER_PASSWORD
docker compose up --build --wait
unset KOOWAYY_VIEWER_PASSWORD
```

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
