# Koowayy backend

Run commands from `backend/` with `JAVA_HOME` pointing to JDK 27.
The wrapper checks the Maven distribution against the SHA-256 in
`.mvn/wrapper/maven-wrapper.properties`.

## Verify

```sh
./mvnw --batch-mode clean verify
```

By default Testcontainers starts a disposable PostgreSQL 19 instance.
The image digest in `KoowayyApplicationTest` should also be used for Compose.
For hosts without Docker, supply a **dedicated disposable PostgreSQL 19
database** with schema creation privileges. The test writes a probe table and
Flyway history. Never point it at an application database.

```sh
export KOOWAYY_TEST_URL=jdbc:postgresql://127.0.0.1:5432/koowayy_test
export KOOWAYY_TEST_USER=koowayy_test
# Supply KOOWAYY_TEST_PASSWORD through the environment if required.
./mvnw --batch-mode clean verify
```

The test runs the non-web migration profile, validates checksums and runs
migration again. It starts the default HTTP runtime on a random loopback
port, checks the test-only migration via JDBC and verifies public routes,
health probes and anonymous access restrictions.
The compiler treats lint warnings as errors. Run `./mvnw spotless:apply`
to apply the Java formatting checked during verification.

### Architecture checks

Run `./mvnw clean -Dtest=ArchitectureTest test` to check compiled production
classes with the JDK's `jdeps` and Class-File API. The
[dependency rules](src/test/java/com/laymer/koowayy/ArchitectureTest.java)
limit direct feature references, keep JDBC out of MVC controllers and
restrict common JDBC write methods to installation code. Security may reuse
the shell's route constants without depending on seed builders.
Review any new dependency or writer before extending the rules. Static
analysis cannot determine SQL semantics or indirect calls. Keep the
database role and read-only integration tests in place.

## Run locally

Set `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME` and
`SPRING_DATASOURCE_PASSWORD` for the runtime database, then run

```sh
java -jar target/koowayy-0.0.1-SNAPSHOT.jar
```

Check `http://127.0.0.1:8080/actuator/health/readiness` for database and
application readiness. Liveness at `/actuator/health/liveness` is independent
of database availability. When packaged with Angular, the runtime also
serves the shell, its top-level routes and its JS, CSS and favicon.
Engineering requests require a viewer session. The default idle timeout is
30 minutes. Use `KOOWAYY_SESSION_TIMEOUT` on the runtime to change it
(for example, `15m`). An active request refreshes the session. After expiry,
the same cookie no longer grants access to the account, plants or models.
The HTTP test advances the session's idle age inside embedded Tomcat.
Five failed logins in a rolling minute throttle further attempts from that
client address on this application instance.

The default runtime has Flyway disabled. For migration testing, activate
`SPRING_PROFILES_ACTIVE=migrate` and supply separate
`KOOWAYY_MIGRATION_USER` and `KOOWAYY_MIGRATION_PASSWORD` values.
Set `SPRING_MAIN_WEB_APPLICATION_TYPE=none` to run migrations without
starting the HTTP server. Supply KOOWAYY_VIEWER_PASSWORD only to that migration process for account provisioning. See the [local startup guide](../README.md).

## Implementation baseline

| Component | Version |
| --- | --- |
| OpenJDK | 27.0.1.1 |
| Maven / Wrapper | 3.10.3 / 3.4.0 |
| Spring Boot / Security | 4.2.1 / 7.2.1 |
| PostgreSQL / JDBC driver | 19.0 / 42.7.15 |
| Flyway with PostgreSQL module | 12.11.0 |
| Testcontainers | 2.0.5 |
| Spotless Maven plugin | 3.12.0 |

Flyway warns that its latest verified PostgreSQL major is 18. The smoke
test covers initial and repeated migration on PostgreSQL 19. Keep it
running as production migrations are added.

Use feature packages under `com.laymer.koowayy` as listed in section 6.3
of the [implementation plan](../FULL_IMPLEMENTATION_PLAN.md). Keep each
feature's queries, services and HTTP mapping together. Return explicit
response DTOs from controllers.

## Domain migrations

V2–V4 introduce plants, assemblies, catalogue definitions and occurrences.
Compose grants the migrator USAGE and CREATE on the public schema.
The migrator owns the tables it creates. Migrations grant the separate
runtime login SELECT on application tables.
An instance inherits the definition probability unless both override fields
are present. A zero percent override remains meaningful.

The domain tests require their own PostgreSQL container to create roles.
Setting `KOOWAYY_TEST_URL` skips the role, fixture and HA integration tests. Unset it for
the full verification suite. To install the joint, set
`KOOWAYY_SEED_ENABLED=true` and `KOOWAYY_FIXTURE=joint` on the migration
process.

## Scene projections

Initialization computes world matrices, assembly counts, bounds, part
locations and one detailed chunk for the 35-part joint. The manifest and
chunk share a scene revision. A changed projection advances that revision
within the seed transaction. An unchanged rebuild preserves the revision.
A rollback restores the previous projection.

Request the manifest at `/api/v1/plants/{id}/scene` with a viewer session.
Use a root chunk ID and the returned sceneRevision to fetch
`/api/v1/plants/{id}/scene/chunks/{chunkId}?revision={sceneRevision}`.
On HTTP 409, discard the cached scene and start again from the manifest.
Use `/api/v1/plants/{id}/parts/{partId}/location` for the root-first
assembly path and world bounds. The joint fits in one chunk. For the station
and stress fixtures the viewer follows child descriptors, replacing proxies
with progressively more detailed [spatial chunks](../docs/architecture.md#scene-publication-and-retrieval).

## Industrial geometry

The seed process registers each versioned [generator schema](../contracts/geometry/)
packaged in the application and checks the dimensions before publishing a scene.
The [material catalogue](src/main/java/com/laymer/koowayy/bootstrap/MaterialCatalogue.java)
supplies twelve synthetic finishes. Each chunk includes the finishes used
by its proxies and part definitions. A chunk containing only proxies can
therefore include materials.

For imported components see [approved model registration](ASSETS.md).
A definition can reference a model only after the migration job has registered
its approval, provenance and binary content. The viewer fetches the GLB by UUID
through its authenticated session.

## Station templates

The [station builder](src/main/java/com/laymer/koowayy/bootstrap/station/)
uses millimetres and XYZ Euler degrees relative to the parent assembly.
It assigns stable IDs from the plant and engineering code. Add the parent
before its children. Each occurrence has a suffix within its assembly and
references a shared catalogue entry. Conflicting definitions fail construction.

The hall origin is at floor level in the centre of the 36 m × 22 m footprint.
Headers run along X. Moving towards +Z takes the viewer from primary supply
and return through heat transfer to secondary distribution and the pump trains.
The open perimeter frame reaches 9 m. The seven root systems follow plan §11.2.

Pipe run endpoints are bare ends or outer sealing faces. Internal DN100 joints
include two flanges, one gasket and eight sets of M16 hardware. Use the
hardware-only connection when mating an existing equipment port. The pump
template returns its suction and discharge faces in train-local coordinates.
Pump casing and drive share the same shaft elevation.

Ratings are illustrative annual percentages. A deterministic subset of
occurrences receives overrides, including explicit zeroes. The template tests
assemble a sample in memory. Compose installs all three facilities by default.

### Circuit inventory

The circuit generator assembles 8,221 components from 136 stock items across
461 assemblies, including the seven system roots. The upper and lower headers
run at 2,000 mm and 440 mm. Three exchangers connect the circuits through 150
plates each. Each of four pump trains uses a separately addressable impeller
inside its casing. Pressure management connects to the secondary return at
X = 14 m. A floor inlet and open relief drains mark the make-up water and
discharge boundaries. Check valves show the external shell and hardware.
Strainer baskets omit perforations. The geometry is illustrative.

Run `./mvnw -Dtest=CircuitStationTest,HeatTransferTest,PumpCircuitTest,PressureManagementTest test`
for the circuit layout checks. The structural and maintenance systems are
populated separately before database publication.

### Mátra campus

`NuclearStation` assembles an 18,028-part unit from ten equipment groups.
`NuclearCampus` places two rows of five with one transformer per generator,
two collection buses and twenty transmission supports. Unit 01 retains the
template codes. Units 02 through 10 add prefixes such as `U02-`. The standalone
`MNP-001` inventory has 181,524 parts, 11,113 assemblies and 246 referenced
definitions. The shared catalogue rejects different specifications for the
same item code. Part and assembly IDs are scoped to a plant.

The GRID root supplies `energyFlow` display metadata in its assembly properties.
Each path is an ordered list of world positions in metres. The viewer simulates
2 GW of net output per unit. It keeps time and session energy locally.
The plant API remains read-only. See the [plan](../NUCLEAR_IMPLEMENTATION_PLAN.md)
for geometry and [measurements](../docs/evidence/matra/README.md) for browser results.

### Linked demo

In the demo, `ModularAnnex` adds 16 generators under `GRID` and 1,409 parts,
for 182,933 parts across 11,130 assemblies and 275 definitions. The original
IDs remain stable. The plant and city publish the same additional capacity,
16 × 300 MW. Separate reserve paths connect the modules to the existing bus.

`HarborCity` creates `HBC-001`, with 75,973 parts across 905 assemblies and
216 definitions. Each district reports its feeder number, sector, building
count and mean demand in MW. The intake's `cityGrid` metadata links back
to the generating site. The plant uses the same building locations, footprints
and roof heights for a lightweight preview. The [energy model](../docs/harbor-energy.md)
explains how loads, losses and supply fit together.

### Full installation

With the migrate profile and seeding enabled, select `KOOWAYY_FIXTURE=demo`
and point `KOOWAYY_MODELS_DIRECTORY` at the repository’s `assets/approved`.
Compose supplies these settings. A single transaction installs the shared
catalogue and publishes three scenes under the plant table lock. A failure in
any facility rolls back the entire update. Existing Kőris databases can be
upgraded in place. Use `station` for Kőris or `nuclear` for Mátra alone in
separate databases. The standalone initializer defaults to
`joint` when no fixture is specified. To switch from a station to a joint use a
separate database. A station upgrade retains the original joint identifiers.

The initializer logs the inventory, counts by system and a SHA-256 digest
over sorted engineering records. Kőris has 10,937 occurrences, 183
referenced definitions and 563 assemblies. Rerunning the initializer with
unchanged inputs preserves the scene revision. Installation validates the
hierarchy, pipe endpoints, flange and bolt alignment, probability limits
and fastener clearance. The clearance check projects separate head and shaft
envelopes into the local coordinates of piping, equipment and structures.
It allows designed contact at holes, taps and anchors. It does not check
individual triangles or collisions between pairs of fasteners. Visually
inspect remaining intersections. The four discharge supports retain their
original `SUP-3250` tags for existing links, with their centres now at
3,100 mm along the run to clear the flange bolts. The joint browser journeys in CI run with
`KOOWAYY_FIXTURE=joint`. The startup test selects the joint explicitly even if
the shell exports a different fixture. The backend suite also upgrades a disposable joint
database, installs the station twice and verifies scene membership, HTTP
navigation, catalogue occurrences and model delivery.

## Optional high availability profile (P11-C04)

The default Compose and single-worker kind installations retain local servlet
sessions and the local login limiter. Start the optional HA cluster with the
[HA deployment script](../scripts/ha.sh). It provisions the restricted
`session_runtime` login, `session_private` schema and a one-bit replication
probe before the migration job starts. The non-web job uses profiles
`migrate,ha` and applies V1–V7 plus the [HA migration](src/main/resources/db/ha/V8__shared_sessions.sql).
Keep the HA migration location enabled for future upgrades of this database.

Start each web replica with profile `ha` and the regular Spring bean graph.
The image's default AOT definitions are for local sessions. Mount
`koowayy.session.password` alongside the ordinary runtime credentials.
Both connection pools target the primary. Each replica admits up to ten
engineering connections and six session connections. Each pool waits up to
1.5 seconds for a lease. Database waits have separate one-second lock,
three-second statement and four-second socket limits. The initialization
job uses a separate Flyway connection for long publications.

Spring Session keeps the JSESSIONID cookie and stores an account revision in
PostgreSQL. An enabled viewer role with that revision is required on each
request. Changing the password, username, enabled flag or removing the role
revokes old sessions. Login reserves a slot before checking the password.
Five failures or outstanding reservations from the same source address
throttle further attempts across all replicas. The limiter uses the socket
address visible to the app. A proxy can group clients under a single limit.
Reservations abandoned by a terminated replica expire after one minute.

A failed quorum check takes the replica out of readiness and returns HTTP
503 with `Retry-After` on API requests. Health probes use separate routes.
Once service recovers, retry idempotent reads and verify the current user.
Sign-in and sign-out can have an uncertain outcome if the connection fails
after a commit. Never replay these automatically. During restore, keep
traffic disabled until private session and login tables are confirmed empty.

Run `./mvnw -B -ntp -Dtest=SharedSessionsTest,AvailabilityFilterTest test`
to exercise two independent Spring servers against PostgreSQL 19. The test
supplies a controlled quorum result and exhausts both connection pools.
Actual standby promotion and worker loss require the multi-worker drills.
