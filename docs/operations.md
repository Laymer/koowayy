# Development and operations

Run the examples from the repository root in Bash. See the [quick start](../README.md)
for the first sign-in and [Kubernetes operations](kubernetes.md) for kind.

## Develop on the host

Use a JDK 27 installation as `JAVA_HOME`, Node.js and npm. Docker must be
available to Testcontainers. The Maven wrapper downloads Maven. Keep the
sibling `contracts` directory in place for generator schemas and API types.

```bash
./scripts/preflight.sh
(cd contracts && npm ci && npm test)
(cd backend && ./mvnw -B -ntp clean verify)
(cd frontend && npm ci && npm run lint && npm run test:ci && npm run build)
(cd e2e && npm ci && npm run typecheck && npx playwright install chromium && npm test)
```

The backend tests create disposable PostgreSQL databases. Leave
`KOOWAYY_TEST_URL` unset for the full suite. See the [backend guide](../backend/README.md)
for the restricted external test database option. Angular lint checks the
generated API types. After editing the OpenAPI contract, run
`npm --prefix frontend run contracts:generate` and review the generated changes.

For frontend development, start Compose and run `npm --prefix frontend start`.
Open [the dev server](http://localhost:4200). It proxies API calls to
`http://127.0.0.1:8080`. Set `KOOWAYY_API_URL` if the backend uses another
port. The host Maven build produces a backend JAR. The Docker build also
packages the Angular production files.

For backend development against a dedicated host PostgreSQL 19 database,
provision the separate `migrator` and `runtime` logins and schema grants
described in [roles.sql](../infrastructure/docker/roles.sql). The password
file paths in that file belong to Compose. Use your own role credentials
on the host. Compose keeps its database port private.

```bash
export SPRING_DATASOURCE_URL=jdbc:postgresql://127.0.0.1:5432/koowayy
jar=backend/target/koowayy-0.0.1-SNAPSHOT.jar
(
  set -e
  read -rsp 'Migrator password: ' KOOWAYY_MIGRATION_PASSWORD
  read -rsp 'Viewer password: ' KOOWAYY_VIEWER_PASSWORD
  export KOOWAYY_MIGRATION_PASSWORD KOOWAYY_VIEWER_PASSWORD
  export KOOWAYY_MIGRATION_USER=migrator SPRING_DATASOURCE_USERNAME=migrator
  export SPRING_DATASOURCE_PASSWORD="$KOOWAYY_MIGRATION_PASSWORD"
  export SPRING_PROFILES_ACTIVE=migrate SPRING_MAIN_WEB_APPLICATION_TYPE=none
  export KOOWAYY_MODELS_DIRECTORY="$PWD/assets/approved"
  KOOWAYY_SEED_ENABLED=true KOOWAYY_FIXTURE=demo java -jar "$jar"
)
```

After successful migration, run the web process with the read-only login.
Use the Angular dev server for the UI.

```bash
(
  read -rsp 'Runtime password: ' SPRING_DATASOURCE_PASSWORD
  export SPRING_DATASOURCE_PASSWORD SPRING_DATASOURCE_USERNAME=runtime
  java -jar "$jar"
)
```

The Playwright command above starts a dev server on port 4273. Tests that
require credentials skip when `E2E_PASSWORD` is absent. CI starts with a
separate joint fixture. It runs Chromium on pull requests and adds Firefox
and WebKit authentication and catalogue coverage on pushes to main. It then
upgrades that joint to Kőris and adds Mátra and Harbor City. To repeat the Chromium checks, use the
same disposable password for initialization and sign-in.

```bash
(
  set -e
  read -rsp 'Disposable viewer password: ' KOOWAYY_VIEWER_PASSWORD
  export KOOWAYY_VIEWER_PASSWORD KOOWAYY_FIXTURE=joint KOOWAYY_PORT=8081
  docker compose -p koowayy-joint up --build --wait
  export E2E_BASE_URL=http://127.0.0.1:8081
  (cd e2e && E2E_PASSWORD="$KOOWAYY_VIEWER_PASSWORD" npx playwright test --project=chromium)
  docker compose -p koowayy-joint stop app
  KOOWAYY_FIXTURE=station docker compose -p koowayy-joint up --wait
  docker compose -p koowayy-joint stop app
  KOOWAYY_FIXTURE=demo docker compose -p koowayy-joint up --wait --wait-timeout 600
  scripts/check-station.sh demo
)
```

The last command also works with a [kind port forward](kubernetes.md).
Set `E2E_BASE_URL` to the forwarded origin and supply the viewer password
as above. Install the contracts and browser dependencies first. The script
checks the live API, all three facility inventories, metrics and deployed Chromium
journeys, including refreshed deep links and the protected model checksum.
The [deployment comparison](../e2e/DEPLOYMENT.md) explains how to replay
a saved visit after an application restart. Run those two optional stages
on disposable deployments. Keep `e2e/.auth` private and remove the saved
session after use.

Compose CI also compares the combined overview, six Kőris, ten Mátra and three Harbor City views in a pinned browser container.
See the [browser guide](../e2e/README.md) for reproduction. When a comparison
fails, CI keeps the expected, actual and difference images for seven days.
Only simulated tests with empty credentials may upload traces or HTML reports.

## Manage Compose

Use a distinct project and port for each installation. The examples below
use `koowayy-dev`. Substitute your actual project name consistently. Use
`docker compose ls` to identify running projects. Set a unique viewer password
of at least 12 characters. Avoid shell tracing and sharing container environment
dumps. The initializer receives the password, which Docker administrators can
inspect.

```bash
export KOOWAYY_PORT=8080 KOOWAYY_FIXTURE=demo
(
  read -rsp 'Viewer password: ' KOOWAYY_VIEWER_PASSWORD
  export KOOWAYY_VIEWER_PASSWORD
  docker compose -p koowayy-dev up --build --wait
)
docker compose -p koowayy-dev ps --all
docker compose -p koowayy-dev logs --tail 80 postgres initialize app
curl -fsS http://127.0.0.1:8080/actuator/health/readiness
```

- PostgreSQL provisions the database and role secrets on first startup.
  Keep the `pgdata`, `migrator` and `runtime` volumes together. Replacing a
  credential volume alone can leave a role password out of sync.
- `initialize` runs Flyway, registers approved assets and prepares the fixture.
  Exit code 0 is normal. If it fails, inspect its logs before retrying.
  The web server starts after initialization succeeds. Readiness includes a
  database check. Liveness at `/actuator/health/liveness` checks the process.
- Compose defaults to `demo`, which installs three inventories. The Facilities
  page groups Mátra and Harbor City on one card and shows Kőris on another.
  Upgrading from `joint` or `station` preserves IDs. Use a separate project to run
  just `station`, `nuclear`, `joint` or `stress`.
  See [scene benchmarks](scene-benchmark.md) for the 100,000-part fixture.
- To rotate the viewer password, repeat the startup block with the new
  password, then run `docker compose -p koowayy-dev restart app` to invalidate
  old sessions. An empty password skips provisioning and leaves existing
  credentials intact. `KOOWAYY_SESSION_TIMEOUT` defaults to `30m`.
- `docker compose -p koowayy-dev down` retains all three volumes. To resume,
  use the same project and fixture. Adding `--volumes` permanently removes
  data and credentials. Only use it to discard a disposable project.

## Back up a running project

Use a private directory on a filesystem that enforces Unix permissions.
Choose a trusted, encrypted storage location outside the checkout. The dump
contains password hashes, model bytes, catalogue records and scene projections.
It excludes cluster logins, volume secrets and web sessions. Keep the source
revision and the matching application build with the backup.

```bash
umask 077
backup_dir=$(mktemp -d "$HOME/koowayy-backup.XXXXXXXX")
archive="$backup_dir/database.dump"
(
  set -e
  docker compose -p koowayy-dev exec -T postgres \
    pg_dump -U postgres -Fc -d koowayy > "$archive.partial"
  docker compose -p koowayy-dev exec -T postgres \
    pg_restore --list < "$archive.partial" >/dev/null
  mv "$archive.partial" "$archive"
  git rev-parse HEAD > "$backup_dir/revision"
  (cd "$backup_dir" && sha256sum database.dump > database.sha256)
)
```

Use a new directory for every backup. A failed dump leaves a partial file.
Keep the archive and checksum together. A readable archive directory alone
cannot establish that all data can be restored. Rehearse the following steps
before relying on the backup.

## Recover into a fresh project

Use the matching trusted checkout and the original Compose file. Restore
only archives you trust because PostgreSQL executes SQL from the dump.
Choose an unused port and a **new project with no existing volumes**.
Keep the source running. Use the same shell as above or set `backup_dir`
to the saved directory. The new PostgreSQL container generates fresh role
passwords. The archive restores table ownership and grants to those role
names and preserves the viewer's original password hash.

```bash
(
  set -e
  (cd "$backup_dir" && sha256sum -c database.sha256)
  export KOOWAYY_PORT=8082 KOOWAYY_VIEWER_PASSWORD=
  project=koowayy-recovery
  if [ -n "$(docker volume ls -q --filter "label=com.docker.compose.project=$project")" ]; then
    echo "Choose a fresh recovery project" >&2
    exit 1
  fi
  docker compose -p "$project" up -d --wait postgres
  docker compose -p "$project" exec -T postgres \
    pg_restore -U postgres -d koowayy --single-transaction --exit-on-error \
    < "$backup_dir/database.dump"
  docker compose -p "$project" up -d --wait --build --no-deps app
  curl -fsS http://127.0.0.1:8082/actuator/health/readiness
)
```

Starting only the web service with `--no-deps` skips migration and reseeding.
Keep using that option after starting PostgreSQL when checking this restored
snapshot. A normal full startup can run the initializer and update data.
If restore fails, inspect the error privately and retry in a fresh project.
Keep the original project and its volumes intact.

Compare counts, revisions and runtime permissions while the source is stable.

```bash
for project in koowayy-dev koowayy-recovery; do
  docker compose -p "$project" exec -T postgres psql -X -U postgres -d koowayy -v ON_ERROR_STOP=1 <<'SQL'
SET ROLE runtime;
SELECT code, scene_revision,
       (SELECT count(*) FROM part_instance WHERE plant_id = p.id) AS parts,
       (SELECT count(*) FROM scene_chunk WHERE plant_id = p.id
           AND scene_revision = p.scene_revision) AS chunks,
       (SELECT count(*) FROM model_content) AS models,
       has_table_privilege('part_instance','UPDATE') AS writable
FROM plant p;
SQL
done
```

Expect matching counts and `writable = f`. Authenticate with the original viewer
password and verify all restored chunks. This single traversal checks integrity.
Use the full benchmark for performance measurements.

```bash
(
  read -rsp 'Original viewer password: ' KOOWAYY_VIEWER_PASSWORD
  export KOOWAYY_VIEWER_PASSWORD
  BENCH_WARMUP=0 BENCH_RUNS=1 node scripts/scene-benchmark.mjs http://127.0.0.1:8082
)
```

A recovery rehearsal on 2026-12-26 used independent projects on ports 48331
and 48332. Both reported KDH-001 revision 1, 10,937 parts, 46 chunks, one
model and read-only access. The recovered app reached readiness, accepted
the original viewer login and verified all parts. The runtime login hashes
differed between projects. The custom archive was 1,588,613 bytes with
mode `0600`. Archive sizes vary between installations.

## Tested dependency versions

These versions describe the local recovery run, build configuration and
locked dependencies. See the [Dockerfile](../infrastructure/docker/Dockerfile),
[Compose file](../compose.yaml), [Maven build](../backend/pom.xml) and
[CI jobs](../.github/workflows/ci.yml) for the corresponding pins.

| Component | Version |
| --- | --- |
| Docker Engine / Compose / Buildx | 29.8.2 / 5.6.0 / 0.37.2 |
| PostgreSQL / JDBC | 19.0 / 42.7.15 |
| Java / Maven / Maven Wrapper | 27.0.1.1 / 3.10.3 / 3.4.0 |
| Spring Boot / Spring Security | 4.2.1 / 7.2.1 |
| Flyway / Testcontainers / Spotless Maven plugin | 12.11.0 / 2.0.5 / 3.12.0 |
| Node.js in CI and Docker / host benchmark / host npm | 26.15.1 / 24.19.0 / 11.19.0 |
| Angular core / CLI / TypeScript | 22.3.4 / 22.3.2 / 6.0.3 |
| Three.js / Vitest / Playwright | 0.188.0 / 5.1.2 / 1.66.1 |

Flyway reports that PostgreSQL 19 is beyond its verified major version.
Keep the migration and recovery checks in the upgrade process.
