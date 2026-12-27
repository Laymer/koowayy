# Koowayy architecture

Koowayy serves a read-only 3D plant viewer and a shared parts catalogue.
Spring Boot serves the Angular shell and the API from [one origin](adr/0001-single-origin.md).
PostgreSQL holds the engineering records, approved model bytes and prepared scenes.

```text
Flyway + reviewed models + fixture builders
                    │ migrator writes during initialization
                    ▼
                PostgreSQL
                    ▲ runtime reads via JDBC
                    │
              Spring Boot
                    ▲ session cookie, JSON and GLB over HTTP
                    │
             Angular + Three.js
```

The same application image runs twice. The non-web `migrate` profile applies
[Flyway migrations](../backend/src/main/resources/db/migration), provisions the
viewer when configured, imports reviewed models and optionally seeds a plant.
The HTTP process starts after initialization succeeds. It runs with Flyway
disabled and a [separate database login](adr/0002-postgresql.md). Readiness
includes database connectivity. Liveness stays independent of the database.

## From catalogue to physical part

```text
plant ──< assembly ──< part_instance >── part_definition >── part_category
            │                                  ├────────> material
            └──< child assembly                └────────> geometry_generator
                                                          or model_asset ── model_content
```

The fork marks the many side. A root assembly has no parent. Composite
foreign keys keep children and instances within their plant. PostgreSQL
checks the final hierarchy after each insert or update statement and
serializes competing parent changes per plant to prevent cycles.

A definition describes a reusable design. For example, four installed
impellers and the spare on the maintenance bench share one definition
and one GLB. Each instance has its own UUID, engineering code, local pose
and properties. A category supplies a schema and display metadata for
definition-specific properties. Geometry comes from a registered generator
and version with validated parameters, or from an approved model with
verified content.

Failure probabilities are synthetic percentages per day, month or year.
An instance overrides both percentage and period together. Zero is a valid
override. Otherwise the server returns the definition default. The API
identifies the source as `INSTANCE_OVERRIDE` or `DEFINITION_DEFAULT`.

## Catalogue pagination

A search or occurrence page and its exact total come from one PostgreSQL
statement. Even an empty page sees the same inventory as its total. A missing
definition still returns 404. Separate HTTP requests can see different commits.

[Migration V7](../backend/src/main/resources/db/migration/V7__definition_occurrence_counts.sql)
blocks inventory writes during backfill and installs statement triggers in
the same transaction. Each statement groups changed instances by definition.
Reassignment adjusts both counts, rollback undoes both changes, and truncation
clears the summary. A missing count means zero. The runtime can only read it.
This adds work during publication and can serialize concurrent changes to a
popular definition. Keep the triggers enabled during imports.

Occurrence queries walk the existing index from the nearer end. The unique
plant and instance code pair determines the order. The query joins plant and
assembly metadata after paging and restores ascending order. Middle pages
still require walking up to half the matching entries. See the
[measured costs](evidence/p11-catalogue/README.md).

## Coordinates and geometry

Use right-handed coordinates with +Y up. The station origin lies on the
floor, X runs along the headers and +Z points toward maintenance.
Seed builders use millimetres. The writer divides positions by 1,000 for
storage. Database and API positions, bounds and model coordinates use
metres. Definition length, height and width span X, Y and Z in millimetres.

Local rotations use XYZ Euler angles in degrees. Convert to radians for
trigonometry. With column vectors, `local = T × Rx × Ry × Rz` and
`world = parentWorld × local`. Scene matrices contain 16 column-major
numbers with translation at indices 12–14. Apply a scene world matrix
directly. Applying ancestor transforms again would move the part twice.

The [geometry contracts](../contracts/geometry/README.md) specify each
origin and connection direction. For example, a flange starts at its
sealing face and extends along −Y. Transform connection points with the
full matrix and directions with its rotation. The
[nested transform fixture](../contracts/examples/TransformFixture.json)
checks the order of rotations and translations.

## Deterministic generation

Set `KOOWAYY_SEED_ENABLED=true` on the initializer and choose
`KOOWAYY_FIXTURE`. Compose selects `demo` by default.

| Fixture | Inventory and purpose |
| --- | --- |
| `demo` | Kőris (10,937 parts), Mátra with its 16-module annex (182,933 parts) and Harbor City (75,973 parts), published in one transaction |
| `nuclear` | Standalone Mátra with ten generating units and a shared export grid (181,524 parts) |
| `joint` | 35 parts in one DN100 joint for integration tests |
| `station` | Seven systems covering the heating circuits, heat transfer, pressure management, structure, instruments and maintenance |
| `stress` | 100,000 parts (10 rows × 25 bays × 5 valve lines × 80 parts) for [scene benchmarks](scene-benchmark.md) |
| `stress-million` | 100 tiles × 25 bays × 5 valve lines × 80 parts in a 10 × 10 grid |

The [builders](../backend/src/main/java/com/laymer/koowayy/bootstrap)
derive UUIDs from the entity kind and stable code. Assembly and instance
keys include the plant code. Upgrading the joint to the station preserves
links such as `J-101-B01` while moving the joint to the maintenance bench.
Give each stress fixture its own database. They share the plant ID with
the station and joint. The installer checks the fixture marker while holding
the plant table lock.

`StationInventory` checks the station hierarchy, stock references,
geometry, counts and connection alignment. It hashes sorted inventory
records for comparison across runs. `StationWriter` writes parents and
places parts in batches of 1,000. The stress generator builds one row or
one 20 m tile at a time. Both have 10,000 parts. Each million-part tile
contains a 5 × 5 grid of bays. The seed transaction includes scene publication.

## Scene publication and retrieval

[SceneBuilder](../backend/src/main/java/com/laymer/koowayy/scene/SceneBuilder.java)
composes transforms from roots to leaves, then accumulates counts and
world bounds back up the tree. `assembly_summary` stores those results.
Only the catalogue, root IDs and overview survive between roots. Memory
for detailed scene preparation scales with the largest root. The fixture
layout supplies that limit. An arbitrary imported hierarchy could have a
larger root.

The scene tree groups assemblies and splits oversized groups along their
widest world axis.

1. Fetch `GET /api/v1/plants/{id}/scene`. The `scene_manifest` supplies the
   camera, root assemblies, box proxies and root chunk descriptors.
2. Follow `/api/v1/plants/{id}/scene/chunks/{chunkId}?revision={sceneRevision}`.
   Each `scene_chunk` contains its own assembly, definition and material
   references. A descriptor counts direct instances only, at most 512.
3. Refine visible regions using child bounds and `geometricErrorM`.
   Replace a coarse proxy as its assembly loads. Keep parent instances
   visible when adding child detail such as L4 fasteners. Each physical
   part belongs to exactly one chunk. Leaves have zero geometric error.

`SceneStore` validates the descriptor tree and stages one root at a time in
unlogged tables. A transaction-scoped advisory lock protects their shared
names. A unique index on part IDs rejects duplicates across roots. Full joins
against the source inventory detect missing or foreign parts and assemblies.
The writer replaces the projections in the same transaction, inserting
membership in batches and checking the plant revision before commit.
Readers keep seeing the prior committed scene until publication succeeds.
The database still needs space for staging, index builds and transaction logs.

An unchanged rebuild preserves the revision. Changes or
repairs advance it, even if all scene tables lost their rows and the plant
still carries its published bounds. A failed rebuild rolls back. On HTTP
409 `SCENE_REVISION_CHANGED`, discard stale chunks and fetch a new manifest.

## Ready-made answers

Reading, converting and compressing a chunk takes several times longer than
the rest of its request. [CompressedAnswers](../backend/src/main/java/com/laymer/koowayy/delivery/CompressedAnswers.java)
therefore keeps the gzip bytes of manifests, chunks and models in the memory
of the server, up to 32 MiB for scenes and 16 MiB for models. The answers
that were unused for the longest time go first.

- Every request still passes Spring Security and asks the database for the
  current revision or approval. A new publication or a revoked model takes
  effect with the next request, and stale chunks still give a 409.
- The key of a scene answer includes the time of the publication, because a
  database that was set up again can repeat a revision. The key of a model
  is its digest.
- Browsers still must not store engineering data (`no-store`).

`/plants` and `/assemblies` read their counts from `assembly_summary`, which
belongs to the same publication as the scene. Without a complete summary they
answer 503, as they do without bounds.

The build of the [frontend](../frontend/finish-build.mjs) stores a Brotli and
a gzip copy of each program file. Their names contain a hash of the content,
so browsers keep them for a year. The page itself is never stored and always
names the current files.

## Start

The image contains the classes of the web application in loaded and linked
form (`app.aot`, a JDK AOT cache) and the bean definitions that Spring
prepared during the build. Java maps the file instead of loading the classes
from the libraries. If it does not fit, for example with another Java version,
Java ignores it and starts more slowly. The prepared bean definitions apply
only to the web application, so the initialization starts without
`spring.aot.enabled`.

## API and access control

The [OpenAPI contract](../contracts/openapi/openapi.yaml) defines UUIDs,
payloads and errors under `/api/v1`. Run `npm ci && npm test` in
`contracts/` to validate the schemas, examples and transforms.

| Viewer action | GET path relative to the API root |
| --- | --- |
| Browse plant roots and children | `/plants`, `/plants/{id}/assemblies` with optional `parentId` |
| Inspect a placement | `/plants/{id}/parts/{partId}` |
| Locate a selection | Append `/location` for current `scene_chunk_member` bounds and the root-to-parent assembly path |
| Find reusable designs | `/catalogue/definitions` with `q`, `categoryId`, `materialId` and `sort` |
| Find placements of a design | `/catalogue/definitions/{id}/instances` |
| Load an approved GLB | `/models/{assetId}` returns `model/gltf-binary` with private, no-store caching |

Definition and occurrence pages start at zero and default to 25 entries
with a maximum of 100. Errors use `application/problem+json`.

Spring Security allows public access to the shell, CSRF bootstrap and
health probes. Engineering data and model requests require `VIEWER`.
The [session flow](../contracts/openapi/README.md) uses form login,
an HttpOnly session cookie and an `X-XSRF-TOKEN` header for POST requests.
Login rotates the session ID. Refresh CSRF after login and clear private
client data on logout or expiry. Sessions and login throttling are local
to one process. Five failed attempts from an address within a minute
trigger HTTP 429 with `Retry-After`.

The initializer stores a salted PBKDF2-HMAC-SHA256 password hash in
`app_user` and grants membership through `user_role`. The runtime role
has SELECT access. [Model registration](../backend/ASSETS.md) checks
the processed digest and embedded GLB data before storing immutable bytes.
The serving endpoint checks approval on each request. Missing or revoked
models return HTTP 404 to an authenticated viewer.
