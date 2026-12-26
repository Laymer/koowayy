# Koowayy

Koowayy is an industrial facility explorer under development. The first
milestone serves the Angular shell from Spring Boot with PostgreSQL 19.
The sample DN100 joint has 35 parts across five catalogue definitions.

## Start locally

Use Linux containers with Docker Engine or Docker Desktop, Buildx and
Docker Compose. WSL users should enable Docker Desktop integration for
their distribution. Run these commands in the repository root.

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

## Verify the catalogue

Sign in as `viewer`, open Catalogue, search for `M16` and select **Hex bolt M16**.
The eight occurrences share one definition. The first bolt has a 0% yearly
override, the second has 0.35%, and the other six inherit 0.2%. Reload the
page to check that the selection persists. The values are illustrative.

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
