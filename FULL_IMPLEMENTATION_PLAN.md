# koowayy — Full implementation plan

**[Nuclear facility](NUCLEAR_IMPLEMENTATION_PLAN.md) — Codex exclusive.**
Codex and its subagents own all NPP work including contracts, data, geometry,
rendering, frontend, tests, documentation, review and integration. Claude Code
must leave NPP tasks and branches untouched, continue only its existing
performance assignments and coordinate shared files with the integration owner.
This exception overrides older assignments for this track only.

**An interactive 3D digital twin explorer for the energy sector**

| Project | Details |
|---|---|
| Repository | `Laymer/koowayy` |
| Visibility | Public |
| Architecture | Modular monolith with an Angular 3D client |
| Primary development agents | Codex and Claude Code |
| Target release | v1.0.0 |
| Deployment | Docker Compose and local Kubernetes |
| Planning baseline | 26 December 2026 |
| Document purpose | Implementation specification, task backlog and coordination guide |

---

## 1. Product vision

### 1.1 The idea

**koowayy** is an interactive engineering application that allows users to explore an industrial energy facility through a realistic, progressively detailed 3D representation backed by a relational database.

Its first facility will be the fictional **Kőris District Heating Station**, a heat-transfer facility connecting a primary heating network to a secondary distribution network.

The station will contain thousands of individually identifiable physical components, including heat exchangers, centrifugal pumps, expansion vessels, pressure valves, pipework, structural steel, instrumentation, flanges, bolts, nuts, washers and screws.

The defining experience is the ability to move continuously from an overview of the entire station down to an individual fastener and inspect its engineering properties.

Every physical component has an identity, location, catalogue definition and failure probability.

### 1.2 Target users

- Energy engineering students exploring industrial equipment.
- Maintenance engineers familiarising themselves with a facility.
- Reliability engineers inspecting component properties.
- Technical trainers demonstrating industrial systems.
- Software engineers evaluating digital twin architectures.

### 1.3 The flagship demonstration

The first release must support this uninterrupted journey.

1. Sign in.
2. Open the Kőris District Heating Station.
3. Orbit around the complete facility.
4. Hover over the secondary circulation system.
5. Inspect its description and component count.
6. Zoom into a pump train.
7. Hover over a pressure relief valve.
8. Inspect its material, dimensions, pressure rating and failure probability.
9. Zoom into its flange.
10. Hover over an individual bolt.
11. Move to an identical neighbouring bolt with a different failure probability.
12. Open the shared catalogue definition.
13. Find other occurrences of the same bolt.
14. Navigate directly to another occurrence.
15. Zoom back out to the complete station.
16. Sign out.

The application must accomplish this without downloading the entire detailed plant at startup or requesting properties on every pointer movement.

---

## 2. Assumptions and open questions

### 2.1 Confirmed decisions

| Decision | Agreed direction |
|---|---|
| Sample facilities | Kőris district heating station, Mátra nuclear power station and [Harbor City](CITY_IMPLEMENTATION_PLAN.md) |
| Model completeness | All external and serviceable components |
| Sealed equipment internals | Excluded from v1 |
| Sample size | 10,937 at Kőris, 182,933 at Mátra and 75,973 in Harbor City in the linked demo |
| Performance fixture | 100,000 instances |
| Catalogue | Authenticated, browsable and searchable |
| Authentication | Local Spring Security accounts |
| Deployment | Docker Compose and kind with kubectl |
| Sample distribution | Public synthetic seed data and approved original or freely licensed assets |
| Agent ownership | Stable ownership with cross-review |
| Application permissions | Read-only |
| Initial repository contents | `FULL_IMPLEMENTATION_PLAN.md` exclusively |

### 2.2 Engineering assumptions

- The application targets desktop browsers with WebGL 2 support.
- English is the initial interface language.
- Engineering measurements use metric units.
- All three sample facilities are fictional. Dimensions, energy output and reliability values are illustrative.
- All authenticated viewers can access all three facilities in the default deployment.
- The application operates locally without external runtime services.
- The backend owns plant structure, placement, catalogue properties, material assignments and geometry parameters.
- The frontend owns generic rendering algorithms, interaction behaviour and presentation.
- Physical components remain identifiable even when rendered through shared GPU geometry.
- Assembly representations used at distant zoom levels are derived from backend data.
- The application does not connect to operational industrial control systems.

### 2.3 Open questions and resolution policy

These questions have implementation defaults and do not block development.

| Question | Default resolution | Revisit |
|---|---|---|
| Which GPU establishes the performance baseline? | Record the development machine's browser, GPU, resolution and driver during benchmarking | Phase 8 |
| Which downloaded models are suitable? | Use the candidates in Section 10 after binary inspection and licence verification | Phase 5 |
| Which source-code licence should be adopted? | Decided by Laymer on 26 December 2026: the project stays without a public licence | Decided |
| Will the application eventually require per-plant access control? | Keep authorization behind a dedicated service | Future release |
| Will CAD/BIM imports be needed? | Preserve stable identifiers and extensible geometry descriptors | Future release |
| Will failure simulation use independent or dependent probabilities? | Store probabilities and periods without implementing simulation semantics | Future release |
| Will mobile devices be supported? | Provide responsive navigation, targeting desktop for the full 3D experience | After v1 |

### 2.4 Explicit exclusions

The following capabilities must remain outside v1.

- Plant creation and editing.
- Component creation, modification or deletion through the application.
- Drag-and-drop placement.
- Failure simulation.
- Live telemetry.
- SCADA integration.
- Predictive maintenance.
- Real industrial facility data.
- CAD authoring.
- Multiplayer collaboration.
- Cloud infrastructure.
- Microservices.
- Billing, subscriptions and registration.

---

## 3. Repository initialization

### 3.1 Initial delivery

The first execution step is to create the public GitHub repository.

```text
https://github.com/Laymer/koowayy
```

The initial commit must contain exactly one tracked file.

```text
koowayy/
└── FULL_IMPLEMENTATION_PLAN.md
```

Do not generate application code, workflows, placeholder directories, README files or infrastructure during this initial delivery.

After the initial commit, verify the default branch, public visibility and single-file tree before starting Phase 1.

### 3.2 Bootstrap task

| ID | Owner | Task |
|---|---|---|
| R-001 | Codex | Recheck repository availability |
| R-002 | Codex | Initialize Git with `main` as the default branch |
| R-003 | Codex | Materialize this document as `FULL_IMPLEMENTATION_PLAN.md` |
| R-004 | Codex | Validate Markdown structure and task identifiers |
| R-005 | Codex | Create the public GitHub repository under Laymer |
| R-006 | Codex | Configure the Git remote |
| R-007 | Codex | Commit the implementation plan |
| R-008 | Codex | Push the initial commit |
| R-009 | Codex | Verify public visibility and default branch |
| R-010 | Codex | Verify that the remote tree contains exactly one file |

**Initial commit message**

```text
docs: establish the complete koowayy implementation plan
```

**Exit criterion**

Both development agents can clone the same repository and begin work using this document exclusively.

---

## 4. Multi-agent development protocol

### 4.1 Agent responsibilities

#### Agent A — Codex

Primary responsibility for the backend and platform.

- System architecture.
- API contracts.
- Java and Maven.
- Spring Boot.
- Spring Security.
- PostgreSQL.
- Database migrations.
- Sample data generation.
- Spatial indexing and scene delivery.
- Backend testing.
- Docker Compose.
- Kubernetes.
- GitHub Actions.
- Integration and release coordination.

#### Agent B — Claude Code

Primary responsibility for the frontend and 3D experience.

- Angular architecture.
- Design system.
- Navigation and authentication screens.
- Three.js integration.
- Geometry generators.
- Material rendering.
- Model sourcing and preparation.
- Camera interaction.
- Progressive loading.
- GPU instancing.
- Hover detection.
- Catalogue interface.
- Playwright journeys.
- Visual regression testing.

Both agents independently review work produced by the other agent.

These assignments apply regardless of the particular model version available when implementation begins.

### 4.2 Ownership boundaries

The following is the intended repository structure after development begins.

```text
koowayy/
├── FULL_IMPLEMENTATION_PLAN.md
├── README.md
├── AGENTS.md
├── CLAUDE.md
├── CONTRIBUTING.md
├── SECURITY.md
├── contracts/
│   ├── openapi/
│   ├── geometry/
│   └── examples/
├── backend/
│   ├── pom.xml
│   ├── mvnw
│   └── src/
├── frontend/
│   ├── package.json
│   ├── angular.json
│   └── src/
├── assets/
│   ├── models/
│   ├── references/
│   └── provenance/
├── e2e/
├── infrastructure/
│   ├── docker/
│   └── kubernetes/
├── scripts/
├── docs/
├── compose.yaml
└── .github/
    └── workflows/
```

**27 December 2026 handoff.** The table below records the original
division of work. [Current instructions](CLAUDE.md) transfer all unstarted
Claude tasks to Codex. Claude retains tasks it already began. Assign an
independent reviewer to each change.

| Area | Primary owner | Reviewer |
|---|---|---|
| `backend/` | Codex | Claude |
| `frontend/` | Claude | Codex |
| `contracts/` | Codex | Claude |
| `assets/` | Claude | Codex |
| `e2e/` | Claude | Codex |
| `infrastructure/` | Codex | Claude |
| `scripts/` | Codex | Claude |
| `.github/` | Codex | Claude |
| Root documentation | Codex | Claude |
| Frontend documentation | Claude | Codex |

An agent requiring a change to another agent's owned area must establish the change through a separate contract or coordination PR.

### 4.3 Branch conventions

```text
codex/P01-C01-backend-bootstrap
claude/P01-F01-angular-bootstrap

codex/P02-C02-session-security
claude/P02-F01-login-interface
```

Branch names contain the owner, phase, task bundle and purpose.

Use independent Git worktrees to avoid interference.

```text
koowayy/                 main
koowayy-codex/           Codex worktree
koowayy-claude/          Claude Code worktree
```

Each agent must use its own build outputs, development ports and Compose project name when working concurrently.

### 4.4 Pull request rules

1. Each PR implements one identified task bundle.
2. Each PR states its dependencies.
3. Each PR lists the task identifiers it completes.
4. Each PR includes tests for its behaviour.
5. Each PR includes reproducible validation instructions.
6. Frontend PRs include screenshots when visual behaviour changes.
7. Rendering PRs include relevant performance measurements.
8. Database migrations remain immutable after merging.
9. Shared contracts change before dependent implementations.
10. Neither agent force-pushes to `main`.
11. Neither agent merges an unfinished dependency.
12. Record cross-review findings before merging.
13. GitHub approvals must respect the identities actually available. Two agents using the same account cannot supply independent GitHub approvals.
14. Merge and release actions follow Laymer's authorization.

### 4.5 Contract-first workflow

```mermaid
flowchart TD
    A[Approved implementation plan] --> B[Shared API and geometry contracts]
    B --> C[Codex backend implementation]
    B --> D[Claude frontend implementation]
    C --> E[Backend contract tests]
    D --> F[Frontend fixture tests]
    E --> G[Integrated application]
    F --> G
    G --> H[Playwright validation]
    H --> I[Cross-review]
    I --> J[Phase demonstration]
```

The frontend may use contract fixtures during development and tests.

Fixtures must never become production plant data.

### 4.6 Tracking progress

Treat this document as the canonical specification.

Track execution through GitHub issues, PRs and milestones using the task identifiers below. Avoid concurrent edits to the master plan for routine progress updates.

Each task progresses through:

```text
Ready → In progress → Review → Verified → Complete
```

Blocked tasks must identify the dependency or failed acceptance criterion.

---

## 5. Technology baseline

### 5.1 Selected stack

Use the latest compatible stable releases available when implementation begins.

The following versions establish the planning baseline.

| Technology | Baseline | Purpose |
|---|---:|---|
| [Docker Compose](https://github.com/docker/compose/releases/tag/v5.8.1) | 5.8.1 | Local orchestration |
| [Java](https://www.oracle.com/java/technologies/downloads/) | 27 | Backend runtime |
| [Spring Boot](https://github.com/spring-projects/spring-boot/releases/tag/v4.2.1) | 4.2.1 | Application framework |
| [Spring Security](https://docs.spring.io/spring-security/reference/) | 7.2.1 | Authentication and authorization |
| [Apache Maven](https://maven.apache.org/download.cgi) | 3.10.3 | Java build |
| [PostgreSQL](https://www.postgresql.org/support/versioning/) | 19.0 | Relational database |
| [Angular](https://github.com/angular/angular/releases/tag/v22.3.4) | 22.3.4 | Frontend |
| [Angular CLI](https://github.com/angular/angular-cli/releases/tag/v22.3.2) | 22.3.2 | Frontend tooling |
| [Node.js](https://nodejs.org/en/download) | 26.15.1 LTS | Frontend runtime |
| TypeScript | 6.0.x | Static typing |
| [Three.js](https://github.com/mrdoob/three.js/releases/tag/r188) | r188 | 3D rendering |
| [Playwright](https://github.com/microsoft/playwright/releases/tag/v1.66.1) | 1.66.1 | Browser automation |
| [kind](https://github.com/kubernetes-sigs/kind/releases/tag/v0.33.0) | 0.33.0 | Local Kubernetes |
| Kubernetes | 1.37.0 | Supported kind node image |
| [kubectl](https://kubernetes.io/releases/) | 1.38.0 | Deployment and inspection |

Spring Boot's dependency management controls the Spring Security version. Angular dependencies must follow its [official compatibility matrix](https://angular.dev/reference/versions).

The selected kubectl and Kubernetes versions are within the [supported version skew](https://kubernetes.io/releases/version-skew-policy/).

### 5.2 Supporting technologies

| Technology | Purpose |
|---|---|
| Spring MVC | REST endpoints |
| Spring JDBC / JdbcClient | Explicit relational and spatial queries |
| Flyway | Versioned database migrations |
| Spring Boot Actuator | Health and readiness |
| Testcontainers | PostgreSQL integration tests |
| JUnit | Java tests |
| AssertJ | Backend assertions |
| OpenAPI | Shared API specification |
| JSON Schema | Geometry parameter validation |
| Angular Signals | Reactive UI state |
| RxJS | Asynchronous request coordination |
| Vitest | Frontend unit tests |
| Three.js GLTFLoader | Model loading |
| Three.js OrbitControls | Navigation |
| Blender | Offline asset inspection and preparation |
| Khronos glTF Validator | GLB validation |
| GitHub Actions | Continuous integration |
| Kustomize | Kubernetes configuration |

### 5.3 Version resolution rules

At bootstrap:

- Resolve current stable releases from authoritative sources.
- Exclude previews, snapshots and release candidates.
- Commit the Maven Wrapper and verify its distribution checksum.
- Commit the npm lockfile.
- Pin container image digests.
- Pin GitHub Actions dependencies.
- Match Playwright browser binaries to the installed Playwright version.
- Record the resolved matrix in the implementation documentation.
- Run a complete compatibility smoke test before accepting the baseline.

Flyway currently lists verification through PostgreSQL 18 in its [PostgreSQL documentation](https://documentation.red-gate.com/flyway/reference/database-driver-reference/postgresql-database).

Test PostgreSQL 19 migrations immediately. Include the PostgreSQL-specific Flyway module. If compatibility fails, retain PostgreSQL 19 and execute the same ordered SQL migrations through a checksum-tracked migration job using PostgreSQL's native client.

### 5.4 Local environment considerations

For WSL2 development, check the installed Java, Maven and Node.js versions against the pinned build environment.

Phase 1 must verify Docker Desktop WSL integration, daemon connectivity, Compose availability and local Kubernetes prerequisites. Containerized builds should minimize host dependency drift.

The 3D benchmark must run in a hardware-accelerated browser.

---

## 6. System architecture

### 6.1 High-level design

```mermaid
flowchart TB
    U[Authenticated user]
    U --> ANG[Angular application]

    subgraph Browser
        ANG --> UI[Application interface]
        ANG --> VIEW[Three.js viewer]
        VIEW --> STREAM[Scene streaming]
        VIEW --> GEO[Geometry registry]
        VIEW --> PICK[Picking and highlighting]
        VIEW --> CACHE[Memory caches]
    end

    subgraph Spring Boot
        SEC[Spring Security]
        API[REST API]
        CAT[Catalogue service]
        PLANT[Plant service]
        SCENE[Scene delivery service]
        MODEL[Protected model service]
    end

    ANG --> SEC
    SEC --> API
    API --> CAT
    API --> PLANT
    API --> SCENE
    API --> MODEL

    CAT --> DB[(PostgreSQL)]
    PLANT --> DB
    SCENE --> DB
    MODEL --> DB
    MODEL --> GLB[Approved GLB storage]

    SEED[Offline seed and preparation job] --> DB
```

### 6.2 Architecture decisions

- Build one Spring Boot application.
- Use package boundaries for domain separation.
- Use PostgreSQL as the authoritative domain store.
- Use explicit SQL projections for scene delivery.
- Serve the production Angular build through the same origin as the backend.
- Use session cookies for authentication.
- Expose versioned REST endpoints.
- Store approved GLB binaries in immutable application-managed storage.
- Store asset ownership, dimensions, checksums and licensing metadata in PostgreSQL.
- Keep plant-specific information outside production frontend source.
- Avoid additional runtime databases, brokers and distributed caches in v1.

### 6.3 Backend modules

```text
com.laymer.koowayy
├── authentication
├── authorization
├── plant
├── assembly
├── catalogue
├── instance
├── geometry
├── scene
├── asset
├── reliability
├── bootstrap
└── shared
```

Each module owns its domain types, services, persistence queries and transport mapping.

Controllers must return explicit response DTOs.

### 6.4 Frontend modules

```text
src/app/
├── core/
│   ├── auth/
│   ├── http/
│   ├── contracts/
│   └── configuration/
├── features/
│   ├── login/
│   ├── plants/
│   ├── catalogue/
│   └── explorer/
├── rendering/
│   ├── engine/
│   ├── camera/
│   ├── geometry/
│   ├── materials/
│   ├── models/
│   ├── streaming/
│   ├── instancing/
│   ├── picking/
│   └── diagnostics/
└── shared/
```

Keep the Three.js rendering engine independent from Angular component lifecycles wherever practical.

Angular controls the interface and state. The rendering engine controls GPU resources and frame updates.

---

## 7. Database design

### 7.1 Entity relationships

```mermaid
erDiagram
    PLANT ||--o{ ASSEMBLY : contains
    ASSEMBLY o|--o{ ASSEMBLY : contains
    ASSEMBLY ||--o{ PART_INSTANCE : contains
    PLANT ||--o{ PART_INSTANCE : owns
    PART_CATEGORY ||--o{ PART_DEFINITION : classifies
    MATERIAL ||--o{ PART_DEFINITION : describes
    PART_DEFINITION ||--o{ PART_INSTANCE : instantiated_as
    MODEL_ASSET o|--o{ PART_DEFINITION : provides
    PLANT ||--o{ SCENE_CHUNK : partitions
    SCENE_CHUNK ||--o{ SCENE_CHUNK_MEMBER : contains
    PART_INSTANCE ||--o{ SCENE_CHUNK_MEMBER : represented_by
    APP_USER ||--o{ USER_ROLE : receives
```

### 7.2 Core tables

#### `plant`

| Column | Type | Purpose |
|---|---|---|
| id | UUID | Stable facility identity |
| code | VARCHAR | Unique business identifier |
| name | VARCHAR | Display name |
| description | TEXT | Facility description |
| scene_revision | BIGINT | Scene consistency version |
| bounds | JSONB | Derived world-space bounds |
| created_at | TIMESTAMPTZ | Creation timestamp |
| updated_at | TIMESTAMPTZ | Last preparation timestamp |

#### `assembly`

| Column | Type | Purpose |
|---|---|---|
| id | UUID | Assembly identity |
| plant_id | UUID | Owning plant |
| parent_assembly_id | UUID, nullable | Parent assembly |
| code | VARCHAR | Engineering identifier |
| name | VARCHAR | Display name |
| description | TEXT | Functional description |
| assembly_type | VARCHAR | Assembly classification |
| position_x/y/z | DOUBLE PRECISION | Local position |
| rotation_x/y/z | DOUBLE PRECISION | Local rotation |
| bounds | JSONB | Derived bounds |
| properties | JSONB | Assembly-specific information |
| sort_order | INTEGER | Stable navigation ordering |

Support unlimited logical nesting without a fixed number of hierarchy columns.

Enforce same-plant relationships through composite foreign keys. Reject cyclic hierarchies using database validation and seed validation.

#### `part_category`

- UUID.
- Unique code.
- Name.
- Description.
- Specific-property validation schema.
- Property presentation metadata, including engineering units.

#### `material`

- UUID.
- Unique code.
- Display name.
- Description.
- Base colour.
- Metalness.
- Roughness.
- Optional approved texture reference.

#### `part_definition`

| Column | Type |
|---|---|
| id | UUID |
| code | VARCHAR UNIQUE |
| name | VARCHAR |
| description | TEXT |
| category_id | UUID |
| material_id | UUID |
| length_mm | NUMERIC |
| width_mm | NUMERIC |
| height_mm | NUMERIC |
| weight_kg | NUMERIC |
| geometry_type | VARCHAR |
| geometry_generator | VARCHAR, nullable |
| geometry_version | INTEGER |
| geometry_parameters | JSONB, nullable |
| model_asset_id | UUID, nullable |
| specific_properties | JSONB |
| default_failure_percent | NUMERIC(12,9) |
| default_failure_period | VARCHAR |
| revision | INTEGER |

A catalogue definition is independent of any plant.

#### `part_instance`

| Column | Type |
|---|---|
| id | UUID |
| plant_id | UUID |
| parent_assembly_id | UUID |
| definition_id | UUID |
| instance_code | VARCHAR |
| position_x/y/z | DOUBLE PRECISION |
| rotation_x/y/z | DOUBLE PRECISION |
| failure_percent_override | NUMERIC(12,9), nullable |
| failure_period_override | VARCHAR, nullable |
| properties | JSONB |

An instance references a definition. Shared properties must remain on the definition.

#### `model_asset`

- UUID.
- Immutable storage key.
- Original filename.
- Source URL.
- Author.
- Licence identifier.
- Licence URL.
- Original checksum.
- Processed checksum.
- File size.
- Triangle count.
- Measured bounding dimensions.
- Normalization information.
- Processing history.
- Approval status.

#### Authentication tables

`app_user`

- UUID.
- Unique normalized username.
- Password hash.
- Enabled flag.
- Creation timestamp.

`user_role`

- User ID.
- Role name.

Initial role:

```text
VIEWER
```

### 7.3 Derived scene tables

#### `scene_chunk`

- UUID.
- Plant ID.
- Scene revision.
- Parent chunk ID.
- Owning assembly ID.
- World-space bounding box.
- Geometric error.
- Representation level.
- Instance count.
- Proxy descriptors.
- Child chunk references.

#### `scene_chunk_member`

- Chunk ID.
- Part instance ID.
- Stable ordering index.
- Representation level.

#### `assembly_summary`

- Assembly ID.
- Scene revision.
- Direct child count.
- Descendant assembly count.
- Descendant part count.
- World transform.
- World bounds.

These tables are rebuildable projections of canonical plant data.

A failed projection rebuild must leave the previous complete scene revision usable.

### 7.4 Integrity rules

- All business identifiers are stable.
- All physical dimensions and weights are positive.
- Failure percentages are between zero and 100 inclusive.
- Failure percentage and period overrides occur together.
- Generated geometry requires a registered generator and valid parameters.
- Model-file geometry requires an approved model asset.
- A definition cannot simultaneously select both geometry methods.
- An assembly cannot parent itself.
- An assembly cannot become its own descendant.
- A part instance belongs to the same plant as its parent assembly.
- A part instance must always reference a valid catalogue definition.
- Referential deletion is restricted.
- Invalid coordinates, non-finite numbers and malformed geometry descriptors are rejected.

### 7.5 Failure probability semantics

Supported initial periods:

```text
DAY
MONTH
YEAR
```

Resolution:

```text
effective probability =
    instance override when present
    otherwise catalogue default
```

Example:

| Component | Default | Override | Effective |
|---|---:|---:|---:|
| Bolt A | 0.2% / year | — | 0.2% / year |
| Bolt B | 0.2% / year | 0.35% / year | 0.35% / year |
| Bolt C | 0.2% / year | 0% / year | 0% / year |

Zero is a valid override.

The backend resolves effective probabilities. The interface displays their source and period.

Do not calculate aggregate assembly failure probabilities in v1.

### 7.6 Indexes

Create and benchmark indexes covering:

- Assembly children by plant and parent.
- Part instances by plant and parent.
- Part instances by definition.
- Unique engineering codes within plants.
- Catalogue category and name.
- Material references.
- Scene chunks by plant, revision and parent.
- Chunk memberships by chunk.
- Reverse instance-to-chunk lookup.
- Username lookup.

Use PostgreSQL query plans to verify large scene requests. Avoid recursive database queries for individual rendered parts.

### 7.7 Coordinate conventions

| Property | Convention |
|---|---|
| World position | Metres |
| Definition dimensions | Millimetres |
| Rotation | Degrees |
| Coordinate system | Right-handed |
| Vertical axis | Positive Y |
| Rotation order | XYZ |
| Local transforms | Relative to parent assembly |
| Browser conversion | Degrees to radians |
| Model import | Normalize to metres and Y-up |
| Scaling | Derived from approved geometry parameters |

Compose transforms using parent and child matrices. Do not accumulate Euler angles through simple addition.

Create shared coordinate fixtures containing nested rotations, offsets and expected world coordinates.

---

## 8. API specification

### 8.1 Principles

- Base path `/api/v1`.
- JSON responses except binary model assets.
- OpenAPI as the shared contract.
- UUID identifiers.
- Consistent problem-detail errors.
- Paginated catalogue and occurrence endpoints.
- Bounded scene payloads.
- Authentication for all engineering data.
- No domain-changing HTTP endpoints.

### 8.2 Authentication endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/auth/csrf` | Obtain CSRF protection |
| POST | `/auth/login` | Authenticate |
| GET | `/auth/me` | Retrieve current user |
| POST | `/auth/logout` | Invalidate session |

Use Spring Security's SPA CSRF integration and Angular's [XSRF support](https://angular.dev/best-practices/security).

### 8.3 Plant endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/plants` | List accessible facilities |
| GET | `/plants/{id}` | Plant metadata |
| GET | `/plants/{id}/assemblies` | Root or direct child assemblies |
| GET | `/plants/{id}/assemblies/{assemblyId}` | Assembly details |
| GET | `/plants/{id}/parts/{partId}` | Complete instance details |
| GET | `/plants/{id}/parts/{partId}/location` | Navigation path and bounds |

### 8.4 Catalogue endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/catalogue/categories` | Categories |
| GET | `/catalogue/materials` | Materials |
| GET | `/catalogue/definitions` | Search and filter |
| GET | `/catalogue/definitions/{id}` | Definition details |
| GET | `/catalogue/definitions/{id}/instances` | Accessible physical occurrences |

Support search by name and engineering code, category and material filters, deterministic sorting and pagination.

Default page size is 25. Maximum page size is 100.

### 8.5 Scene endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/plants/{id}/scene` | Scene manifest |
| GET | `/plants/{id}/scene/chunks` | Ordered batch of 1–4 distinct `chunkId` query values for one required `revision` |
| GET | `/plants/{id}/scene/chunks/{chunkId}` | Progressive chunk |
| GET | `/models/{assetId}` | Protected GLB binary |

Chunk requests include the expected scene revision.

A revision mismatch returns a structured conflict response. The client discards stale state and fetches the new manifest.

### 8.6 Example part response

```json
{
  "id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
  "plantId": "3f2b8c1e-5d4a-4f6b-9a7c-1e2d3c4b5a69",
  "parentAssemblyId": "a1b2c3d4-1111-4222-8333-444455556666",
  "instanceCode": "PRV-201",
  "position": {
    "x": 12.4,
    "y": 3.1,
    "z": -7.8
  },
  "rotation": {
    "x": 0,
    "y": 90,
    "z": 0
  },
  "failureProbability": {
    "percent": 0.35,
    "period": "YEAR",
    "source": "INSTANCE_OVERRIDE"
  },
  "definition": {
    "id": "b7e23ec2-9f1a-4c3d-8e5f-6a7b8c9d0e1f",
    "name": "Pressure relief valve DN50",
    "category": "VALVE",
    "dimensionsMm": {
      "length": 230,
      "width": 165,
      "height": 310
    },
    "weightKg": 14.2,
    "material": "Stainless steel 316L",
    "geometry": {
      "type": "GENERATED",
      "generator": "pressure-relief-valve",
      "version": 1,
      "parameters": {
        "nominalDiameterMm": 50,
        "flangeBoltCount": 4
      }
    },
    "specificProperties": {
      "maxPressureBar": 16
    },
    "defaultFailureProbability": {
      "percent": 0.2,
      "period": "YEAR"
    }
  }
}
```

For an imported component such as the spare impeller, the backend supplies this alternative `geometry` value. The URL points to the authenticated asset endpoint on the application origin.

```json
{
  "type": "MODEL_FILE",
  "url": "/api/v1/models/fc40d91c-9c31-45c5-9296-c134ab94b903"
}
```

### 8.7 Scene payload design

The manifest contains:

- Plant identity and revision.
- Scene bounds.
- Recommended initial camera framing.
- Root assembly summaries.
- Lightweight assembly representations.
- Root chunk descriptors.
- Material metadata required by the overview.

Each chunk contains:

- Chunk identity and revision.
- Bounding information.
- Child descriptors.
- Deduplicated definition dictionary.
- Instance records referencing dictionary entries.
- Effective probabilities.
- Assembly information needed for hover.
- World transforms or sufficient parent transforms to resolve them.
- Required material information.
- Protected model asset references.

No individual API request should be needed to construct a tooltip for an already resident object.

### 8.8 Error behaviour

| Status | Behaviour |
|---|---|
| 400 | Invalid request or unsupported parameter |
| 401 | Authentication required or expired |
| 403 | Access denied or CSRF validation failed |
| 404 | Resource unavailable within accessible scope |
| 409 | Scene revision changed |
| 500 | Unexpected internal error |
| 503 | Required application dependency unavailable |

Errors must include a stable machine-readable code and a safe user-facing description.

---

## 9. Interactive 3D architecture

### 9.1 Rendering principles

The renderer must support:

- Continuous camera movement.
- Progressive appearance of smaller parts.
- Instanced geometry.
- Efficient picking.
- Immediate hover feedback.
- Reusable procedural generators.
- Protected GLB assets.
- Bounded memory consumption.
- Explicit resource disposal.

Use Three.js `WebGLRenderer` as the v1 rendering backend.

### 9.2 Rendering pipeline

```mermaid
flowchart LR
    A[Scene manifest] --> B[Visibility evaluation]
    B --> C[Chunk scheduler]
    C --> D[Chunk cache]
    D --> E[Definition registry]
    E --> F[Procedural generators]
    E --> G[GLB loader]
    F --> H[Geometry cache]
    G --> H
    H --> I[Instance batches]
    I --> J[Three.js scene]
    J --> K[GPU rendering]
    J --> L[Spatial picking]
    L --> M[Hover inspector]
```

### 9.3 Geometry abstraction

Both generated and imported geometry must resolve into the same conceptual interface.

```typescript
interface GeometryProvider {
  supports(descriptor: GeometryDescriptor): boolean;

  resolve(
    descriptor: GeometryDescriptor,
    level: DetailLevel
  ): Promise<ResolvedGeometry>;
}
```

A resolved geometry contains renderable geometry, material bindings, local bounds, attachment information and resource-disposal ownership.

The renderer must treat both sources equally after resolution.

### 9.4 Level of detail

Use semantic levels.

| Level | Visible representation | Hover identity |
|---|---|---|
| L0 | Complete facility overview | Major assemblies |
| L1 | Systems and equipment groups | Subassemblies |
| L2 | Individual equipment and major pipework | Equipment and large parts |
| L3 | Valves, brackets, fittings and flanges | Individual parts |
| L4 | Bolts, screws, washers and detailed features | Individual physical instances |

Use projected screen size and geometric error to determine refinement.

Initial thresholds:

- Begin refining an assembly when its projected diameter exceeds 120 CSS pixels.
- Refine intermediate groups above 180 CSS pixels.
- Expose small individual components once their geometry is visibly distinguishable.
- Enable detailed fastener geometry above approximately eight projected pixels.
- Apply 20% hysteresis when moving between levels.

Tune thresholds using measured results.

A parent representation remains visible and pickable until replacement geometry, metadata and picking information are ready.

Switch representations atomically to avoid disappearing assemblies and duplicate hover targets.

### 9.5 Progressive loading

Partition the scene using assembly boundaries and spatial subdivisions.

Target 256–512 physical instances per detailed chunk.

Algorithm:

1. Fetch the scene manifest.
2. Render lightweight root representations.
3. Determine visible chunks using the camera frustum.
4. Prioritize visible chunks by projected size and distance to the viewport centre.
5. Fetch up to four scene requests concurrently.
6. Deduplicate requested definitions.
7. Resolve geometry asynchronously.
8. Create render batches.
9. Activate replacement geometry.
10. Cancel unnecessary pending requests after significant camera movement.
11. Evict distant chunks using least-recently-used ordering.
12. Release resources when no active chunk references them.

Cached objects must be scoped to the current authenticated session, plant and scene revision.

### 9.6 Instanced rendering

Use [Three.js InstancedMesh](https://threejs.org/docs/pages/InstancedMesh.html) for repeated geometry.

Batch by:

```text
Spatial chunk
+ geometry identity
+ geometry revision
+ material
+ detail level
```

Maintain bidirectional mappings.

```text
Batch ID + instance index → Part instance UUID
Part instance UUID → Batch ID + instance index
```

This allows thousands of identical bolts to share geometry while retaining unique identities.

Requirements:

- Support instance index zero.
- Recompute bounds after batch changes.
- Restore the previous instance colour after hover.
- Update GPU buffers only when necessary.
- Preserve identity across chunk activation and eviction.
- Allow a GLB made of multiple mesh primitives to represent one physical component.

### 9.7 Hover and picking

Use a two-stage picking algorithm.

**Broad phase**

- Intersect the pointer ray with active spatial bounds.
- Reject off-screen and unrelated chunks.
- Find candidate batches.

**Narrow phase**

- Use [Three.js Raycaster](https://threejs.org/docs/pages/Raycaster.html) against candidate geometry.
- Resolve the closest actual visible intersection.
- Translate its instance index to the backend UUID.
- Retrieve properties from resident metadata.
- Highlight the selected object.
- Update the Angular inspector only when the effective selection changes.

Perform at most one picking pass per animation frame.

Trigger recalculation following pointer movement, camera movement, zoom, chunk changes and representation changes.

Bounding boxes must never produce a final hit through empty space.

### 9.8 Camera behaviour

Use [OrbitControls](https://threejs.org/docs/pages/OrbitControls.html).

| Interaction | Behaviour |
|---|---|
| Left drag | Orbit |
| Right drag | Pan |
| Mouse wheel | Zoom |
| Double click | Focus on object |
| F | Frame current selection |
| Home | Return to facility overview |
| Escape | Clear pinned selection |

Include damping, adaptive clipping planes, focus transitions and camera reset.

Support keyboard-accessible alternatives through the assembly hierarchy and catalogue.

### 9.9 Rendering quality

Implement:

- Physically based materials.
- Metallic and painted surfaces.
- Directional and ambient lighting.
- Environment reflections.
- Contact shadows where performance permits.
- Adaptive shadow quality.
- Anti-aliasing.
- Responsive canvas sizing.
- Pixel-ratio limits.
- Clear visual distinction between steel, concrete, rubber, bronze and painted surfaces.

Never bake separately identifiable fasteners into a texture or an undifferentiated equipment mesh.

### 9.10 Resource management

Maintain reference-counted caches for:

- Geometry.
- Materials.
- Model assets.
- Textures.
- Active instances.
- Scene chunks.

Dispose of unused GPU resources on eviction, facility switching, logout and viewer destruction.

Handle WebGL context loss with a recoverable viewer state.

---

## 10. Industrial geometry and model acquisition

### 10.1 Procedural geometry catalogue

| Family | Generator | Parameters |
|---|---|---|
| Straight pipe | `straight-pipe` | Diameter, wall thickness, length |
| Elbow | `pipe-elbow` | Diameter, bend radius, angle |
| Tee | `pipe-tee` | Main diameter, branch diameter |
| Reducer | `pipe-reducer` | Inlet and outlet diameter, length |
| Flange | `flange` | Bore, thickness, bolt circle, hole dimensions |
| Gasket | `gasket` | Inner diameter, outer diameter, thickness |
| Hex bolt | `hex-bolt` | Diameter, length, pitch, head size |
| Hex nut | `hex-nut` | Diameter, height, pitch |
| Washer | `washer` | Inner diameter, outer diameter, thickness |
| Screw | `socket-screw` | Thread size, length, head dimensions |
| Beam | `steel-beam` | Section type, length, flange dimensions |
| Column | `steel-column` | Profile and height |
| Baseplate | `baseplate` | Dimensions and hole pattern |
| Bracket | `support-bracket` | Profile and mounting holes |
| Pipe clamp | `pipe-clamp` | Diameter, width, thickness |
| Handwheel | `handwheel` | Diameter, rim and spoke count |
| Ball valve body | `ball-valve-body` | Bore, body dimensions, ports |
| Relief valve body | `pressure-relief-valve` | Nominal diameter, housing parameters |
| Vessel | `pressure-vessel` | Diameter, length, head profile |
| Pump motor | `electric-motor` | Diameter, length, fin dimensions |
| Heat exchanger plate | `exchanger-plate` | Plate dimensions and port pattern |
| Pressure gauge | `pressure-gauge` | Dial diameter, depth, range |
| Stair tread | `stair-tread` | Width, depth, profile |
| Railing | `railing-segment` | Diameter and length |
| Concrete slab | `concrete-slab` | Dimensions |

Generators create the geometry of the requested physical component.

For example, the flange generator creates holes. The backend supplies separately identified bolts, washers, nuts and gaskets.

### 10.2 Detail-level variations

A bolt should demonstrate the progression clearly.

| Detail | Geometry |
|---|---|
| Distant | Omitted within assembly proxy |
| Intermediate | Simplified shaft and hexagonal head |
| Close | Chamfers, accurate head proportions and shank |
| Inspection | Detailed head recesses and thread representation |

Share parameterized geometries between equal definitions.

Use procedural thread detail selectively to protect the triangle budget.

### 10.3 Free model candidates

The following candidates were identified during planning.

| Model | Intended use | Author | Licence |
|---|---|---|---|
| [Centrifugal pump skid](https://www.innerscene.com/tools/library/3d-parts/centrifugal-pump-skid-with-baseplate-and-motor-2dcc3ad2) | Pump housing extraction and assembly reference | Innerscene | CC0 |
| [Vertical inline pump](https://www.innerscene.com/tools/library/3d-parts/vertical-inline-pump-generic-c476c3d7) | Alternative housing and dimensional reference | Innerscene | CC0 |
| [Closed pump impeller](https://www.innerscene.com/tools/library/3d-parts/closed-pump-impeller-200-mm-6-backward-curved-vanes-23be0149) | Visible spare component on maintenance bench | Innerscene | CC0 |
| [Semi-open impeller](https://www.innerscene.com/tools/library/3d-parts/semi-open-pump-impeller-160-mm-6-vanes-96d91efd) | Alternative visible model-file component | Innerscene | CC0 |
| [Centrifugal pump cutaway](https://www.innerscene.com/tools/library/3d-parts/pump-volute-casing-cutaway-with-closed-impeller-v2-d32227c8) | Housing reference | Innerscene | CC0 |
| [Plate heat exchanger](https://www.innerscene.com/tools/library/3d-parts/plate-heat-exchanger-f6cd1b02) | Procedural exchanger reference | Innerscene | CC0 |
| [DN100 flanged valve](https://www.innerscene.com/tools/library/3d-parts/flanged-ball-valve-dn100-pn16-full-bore-gear-operated-2944374c) | Valve and flange reference | Innerscene | CC0 |

The [library terms](https://www.innerscene.com/tools/library/terms) permit modification and redistribution of CC0 contributions.

The model listings were inspected during planning. Binary geometry, component separability and import quality still require verification.

### 10.4 Asset processing workflow

For every candidate:

- [ ] Verify the source page.
- [ ] Verify the licence.
- [ ] Record the original author.
- [ ] Record the acquisition date.
- [ ] Download the original asset.
- [ ] Calculate the original checksum.
- [ ] Inspect it in Blender.
- [ ] Verify physical scale.
- [ ] Verify coordinate orientation.
- [ ] Identify separately serviceable components.
- [ ] Remove embedded duplicate hardware.
- [ ] Remove unnecessary geometry.
- [ ] Remove external dependencies.
- [ ] Normalize the origin and attachment points.
- [ ] Repair incorrect normals.
- [ ] Optimize excessive polygon counts.
- [ ] Export self-contained GLB.
- [ ] Validate the processed file.
- [ ] Calculate the processed checksum.
- [ ] Record transformations.
- [ ] Commit approved redistribution assets and provenance.
- [ ] Register the asset in PostgreSQL.
- [ ] Verify authenticated rendering and picking.

A downloaded complete pump skid must never enter the catalogue as one indivisible physical component.

If suitable housing geometry cannot be isolated, produce an original parameterized housing or original offline GLB. The sample facility keeps at least one approved model-file component. Laymer dropped the requirement that it be freely licensed on 26 December 2026, so the original impeller is sufficient.

---

## 11. Sample facility design

### 11.1 Kőris District Heating Station

```text
Plant code       KDH-001
Facility type    District heating transfer station
Footprint        Approximately 36 m × 22 m
Maximum height   Approximately 10 m
Environment      Open industrial equipment hall
```

The facility contains two separate water circuits exchanging heat through plate heat exchangers.

The model exposes the equipment through an open-roof presentation with enough space for inspection.

### 11.2 Functional hierarchy

```text
KDH-001 Kőris District Heating Station
├── SYS-100 Primary heating circuit
│   ├── Supply header
│   ├── Return header
│   ├── Isolation valves
│   ├── Strainers
│   └── Measuring equipment
├── SYS-200 Heat transfer station
│   ├── HX-201 Heat exchanger
│   ├── HX-202 Heat exchanger
│   └── HX-203 Heat exchanger
├── SYS-300 Secondary circulation
│   ├── P-301 Pump train
│   ├── P-302 Pump train
│   ├── P-303 Pump train
│   ├── P-304 Pump train
│   └── Distribution headers
├── SYS-400 Pressure management
│   ├── Expansion vessels
│   ├── Relief valve groups
│   └── Make-up water equipment
├── SYS-500 Structural support
│   ├── Foundations
│   ├── Structural columns
│   ├── Pipe racks
│   ├── Access platforms
│   ├── Staircases
│   └── Handrails
├── SYS-600 Instrumentation
│   ├── Pressure gauges
│   ├── Temperature sensors
│   ├── Flow measurement
│   ├── Cable trays
│   └── Supporting brackets
└── SYS-700 Maintenance area
    ├── Maintenance bench
    ├── Spare impeller
    ├── Spare valve
    └── Spare fastener assemblies
```

### 11.3 Representative pump hierarchy

```text
P-301 Pump train
├── Foundation
│   ├── Concrete plinth
│   ├── Anchor bolts
│   └── Anchor washers
├── Base frame
│   ├── Longitudinal beams
│   ├── Cross members
│   └── Mounting hardware
├── Centrifugal pump
│   ├── Pump casing
│   ├── Bearing housing
│   ├── Mounting feet
│   └── Casing screws
├── Electric motor
│   ├── Motor body
│   ├── Fan cover
│   ├── Terminal box
│   └── Mounting hardware
├── Coupling guard
├── Suction connection
│   ├── Pipe spool
│   ├── Isolation valve
│   └── Flanged joints
└── Discharge connection
    ├── Pipe spool
    ├── Check valve
    └── Flanged joints
```

### 11.4 First vertical slice

Use a single DN100 flanged joint to validate the complete architecture before scaling.

| Component | Quantity |
|---|---:|
| Flanges | 2 |
| Gasket | 1 |
| M16 bolts | 8 |
| M16 nuts | 8 |
| Washers | 16 |
| **Total** | **35** |

Use an illustrative flange outer diameter of 220 mm, a 180 mm bolt circle and eight 18 mm holes, consistent with the identified reference geometry.

This fixture must establish:

- Physical alignment.
- Individual identities.
- Shared catalogue definitions.
- Nested transforms.
- Different failure probability overrides.
- Geometry instancing.
- Hover selection.
- Catalogue navigation.
- Correct assembly and part counts.

### 11.5 Full facility component budget

| Family | Target instances |
|---|---:|
| Pipework and fittings | 900 |
| Flanges and gaskets | 850 |
| Valve components | 650 |
| Pumps and motors | 350 |
| Heat exchangers | 600 |
| Vessels and accessories | 250 |
| Structural members | 1,000 |
| Supports and clamps | 1,250 |
| Instrumentation | 450 |
| Fasteners | 10,500 |
| Platforms and maintenance equipment | 700 |
| **Estimated total** | **17,500** |

These quantities guide the modelling effort. Generate the final counts from actual assemblies and connection patterns.

Do not populate the facility with artificial duplicate components solely to achieve the target.

### 11.6 Seed generation

Implement a deterministic Java-based seed generator operating through a dedicated installation job.

Capabilities:

- Stable UUID generation from engineering identifiers.
- Reusable equipment templates.
- Reusable connection templates.
- Parametric pipe routes.
- Automatic flange placement.
- Circular bolt-pattern placement.
- Automatic washer and nut placement.
- Repeated structural frame placement.
- Deterministic probability overrides.
- Assembly hierarchy construction.
- Bounds calculation.
- Scene projection generation.
- Validation reports.
- Idempotent installation.

The seed generator must detect:

- Missing definitions.
- Duplicate engineering identifiers.
- Orphan components.
- Invalid transforms.
- Incorrect bolt counts.
- Unmatched pipe connections.
- Misaligned flange faces.
- Hardware penetrating unrelated components.
- Invalid probabilities.
- Unsupported generators.
- Missing model assets.

Provide three deterministic fixtures.

| Fixture | Purpose |
|---|---|
| `joint` | 35-part integration and rendering tests |
| `station` | Full user-facing facility |
| `stress` | 100,000-instance performance evaluation |

Only `station` is installed in the standard demonstration environment.

---

## 12. User interface specification

### 12.1 Visual identity

Create a professional industrial engineering interface.

- Dark graphite application shell.
- Neutral steel-coloured surfaces.
- Teal primary interaction colour.
- Amber selection highlight.
- Restrained typography.
- Monospaced engineering identifiers.
- High-contrast property values.
- Compact controls.
- Minimal visual obstruction of the 3D viewport.

### 12.2 Screens

#### Login

- koowayy wordmark.
- Username.
- Password.
- Sign-in action.
- Loading feedback.
- Accessible validation errors.
- Session-expired message.

#### Plant selection

- Plant name.
- Facility description.
- Assembly count.
- Part count.
- Open facility action.
- Catalogue navigation.

#### Explorer

```text
┌──────────────────────────────────────────────────────────────┐
│ koowayy   Kőris District Heating Station      Catalogue  User │
├───────────────┬─────────────────────────────┬────────────────┤
│               │                             │                │
│ Assembly tree │                             │   Inspector    │
│               │                             │                │
│ Primary       │                             │   PRV-201      │
│ Heat transfer │        3D VIEWPORT          │   DN50         │
│ Secondary     │                             │   16 bar       │
│ Pressure      │                             │   14.2 kg      │
│ Structure     │                             │   0.35% / year │
│ Instruments   │                             │                │
│ Maintenance   │                             │                │
├───────────────┴─────────────────────────────┴────────────────┤
│ Ready             Loaded components                 Camera   │
└──────────────────────────────────────────────────────────────┘
```

Panels must be collapsible.

Hover displays immediate contextual information. Clicking pins the selected component in the inspector.

#### Catalogue

- Search bar.
- Category filters.
- Material filters.
- Paginated results.
- Definition details.
- Geometry preview.
- Shared properties.
- Default failure probability.
- Physical occurrences.
- Navigate-to-instance action.

### 12.3 Interface states

Implement explicit states for:

- Initial authentication.
- Authentication failure.
- Loading plant metadata.
- Loading scene overview.
- Progressive refinement.
- Empty catalogue search.
- Asset loading failure.
- Network interruption.
- Expired session.
- Unsupported WebGL.
- Lost graphics context.
- Scene revision change.

---

## 13. Implementation roadmap

### Phase 1 — Repository foundation and executable skeleton

**Objective** — establish a reproducible application that both agents can develop independently.

**Dependencies** — R-001 through R-010.

#### Codex PR — P01-C01

- [ ] C001 Create backend Maven project.
- [ ] C002 Configure Java toolchain.
- [ ] C003 Configure Maven Wrapper.
- [ ] C004 Import Spring Boot dependency management.
- [ ] C005 Configure Spring MVC.
- [ ] C006 Configure security dependencies.
- [ ] C007 Configure JDBC and PostgreSQL.
- [ ] C008 Configure Flyway.
- [ ] C009 Configure Testcontainers.
- [ ] C010 Configure Actuator.
- [ ] C011 Establish package conventions.
- [ ] C012 Create application configuration profiles.
- [ ] C013 Add startup smoke test.
- [ ] C014 Verify PostgreSQL 19 migration compatibility.
- [ ] C015 Configure backend formatting and static checks.

#### Claude PR — P01-F01

- [ ] F001 Initialize Angular workspace.
- [ ] F002 Configure strict TypeScript.
- [ ] F003 Configure standalone components.
- [ ] F004 Configure application routing.
- [ ] F005 Install Three.js and matching type definitions.
- [ ] F006 Configure Vitest.
- [ ] F007 Configure Playwright.
- [ ] F008 Establish frontend folder structure.
- [ ] F009 Define design tokens.
- [ ] F010 Create application shell.
- [ ] F011 Implement global error presentation.
- [ ] F012 Configure development API proxy.
- [ ] F013 Add frontend smoke tests.
- [ ] F014 Configure linting and formatting.
- [ ] F015 Verify WebGL capability detection.

These PRs run in parallel.

#### Codex PR — P01-C02

Depends on P01-C01 and P01-F01.

- [ ] C016 Write architectural decision records.
- [ ] C017 Establish shared contract directories.
- [ ] C018 Establish container build stages.
- [ ] C019 Create PostgreSQL Compose service.
- [ ] C020 Create application Compose service.
- [ ] C021 Configure health checks.
- [ ] C022 Configure persistent database volume.
- [ ] C023 Configure environment templates.
- [ ] C024 Implement development preflight checks.
- [ ] C025 Configure GitHub Actions.
- [ ] C026 Create contributor instructions.
- [ ] C027 Create consistent AGENTS.md and CLAUDE.md entry instructions.
- [ ] C028 Document local startup.

#### Demonstration

```bash
docker compose up --build --wait
docker compose ps
```

A browser displays the Angular shell, PostgreSQL is healthy and the Spring Boot application reports readiness.

#### Exit criteria

- Clean checkout builds successfully.
- Backend and frontend tests pass.
- PostgreSQL migrations execute twice without unintended changes.
- No credentials are committed.
- CI validates both applications.

---

### Phase 2 — Shared contracts and authentication

**Objective** — establish secure application access and freeze the first cross-agent interfaces.

#### Codex PR — P02-C01

- [ ] C029 Define OpenAPI document.
- [ ] C030 Define authentication DTOs.
- [ ] C031 Define plant DTOs.
- [ ] C032 Define assembly DTOs.
- [ ] C033 Define definition DTOs.
- [ ] C034 Define instance DTOs.
- [ ] C035 Define geometry discriminated union.
- [ ] C036 Define scene manifest DTOs.
- [ ] C037 Define scene chunk DTOs.
- [ ] C038 Define catalogue pagination.
- [ ] C039 Define problem-detail responses.
- [ ] C040 Publish representative JSON examples.
- [ ] C041 Publish nested transform fixtures.
- [ ] C042 Validate all examples against schemas.
- [ ] C043 Configure contract drift detection.

Claude reviews the contract before dependent PRs begin.

#### Codex PR — P02-C02

- [ ] C044 Create user and role migrations.
- [ ] C045 Implement local account provisioning.
- [ ] C046 Implement adaptive password hashing.
- [ ] C047 Configure session-based authentication.
- [ ] C048 Configure SPA CSRF protection.
- [ ] C049 Implement login success and failure responses.
- [ ] C050 Implement current-user endpoint.
- [ ] C051 Implement logout.
- [ ] C052 Configure session expiration.
- [ ] C053 Restrict engineering endpoints.
- [ ] C054 Restrict future model endpoints.
- [ ] C055 Configure authentication error handling.
- [ ] C056 Test session rotation.
- [ ] C057 Test invalid CSRF requests.
- [ ] C058 Test anonymous access denial.

#### Claude PR — P02-F01

Runs in parallel with P02-C02 using approved contract examples.

- [ ] F016 Generate TypeScript contract types.
- [ ] F017 Implement API client.
- [ ] F018 Implement authentication service.
- [ ] F019 Implement current-user state.
- [ ] F020 Implement route guards.
- [ ] F021 Implement login form.
- [ ] F022 Implement authentication loading states.
- [ ] F023 Implement invalid credential presentation.
- [ ] F024 Implement logout.
- [ ] F025 Implement expired-session handling.
- [ ] F026 Integrate CSRF handling.
- [ ] F027 Add authenticated navigation shell.
- [ ] F028 Write authentication component tests.
- [ ] F029 Create authentication Playwright journeys.

#### Demonstration

Sign in with a locally provisioned account, reload the browser, verify the session, sign out and attempt to reopen a protected route.

#### Exit criteria

- Anonymous API requests cannot retrieve protected data.
- Invalid login does not disclose account existence.
- Authentication survives a browser refresh within the session.
- Logout invalidates the session.
- Authentication tests pass against the integrated application.

---

### Phase 3 — Domain persistence and catalogue

**Objective** — persist a reusable industrial catalogue and the 35-part joint.

#### Codex PR — P03-C01

- [ ] C059 Create plant migration.
- [ ] C060 Create assembly migration.
- [ ] C061 Create material migration.
- [ ] C062 Create category migration.
- [ ] C063 Create asset migration.
- [ ] C064 Create definition migration.
- [ ] C065 Create instance migration.
- [ ] C066 Implement probability constraints.
- [ ] C067 Implement geometry constraints.
- [ ] C068 Implement cross-plant integrity constraints.
- [ ] C069 Implement hierarchy cycle validation.
- [ ] C070 Create query indexes.
- [ ] C071 Implement read-only application database role.
- [ ] C072 Implement dedicated initialization role.
- [ ] C073 Write migration integration tests.

#### Codex PR — P03-C02

- [ ] C074 Implement geometry schema registry.
- [ ] C075 Implement specific-property validation.
- [ ] C076 Implement deterministic identifier generation.
- [ ] C077 Implement definition templates.
- [ ] C078 Implement material seed.
- [ ] C079 Implement catalogue seed.
- [ ] C080 Implement joint placement algorithm.
- [ ] C081 Implement circular fastener placement.
- [ ] C082 Seed the 35-part fixture.
- [ ] C083 Implement probability resolution.
- [ ] C084 Implement assembly summaries.
- [ ] C085 Implement plant queries.
- [ ] C086 Implement assembly queries.
- [ ] C087 Implement instance queries.
- [ ] C088 Implement catalogue search.
- [ ] C089 Implement catalogue occurrence lookup.
- [ ] C090 Verify reuse across two test plants.
- [ ] C091 Verify deterministic reseeding.

#### Claude PR — P03-F01

Runs in parallel with the backend work.

- [ ] F030 Implement plant selection.
- [ ] F031 Implement responsive application navigation.
- [ ] F032 Implement reusable property presentation.
- [ ] F033 Implement catalogue table.
- [ ] F034 Implement search.
- [ ] F035 Implement category filtering.
- [ ] F036 Implement material filtering.
- [ ] F037 Implement pagination.
- [ ] F038 Implement definition inspector.
- [ ] F039 Implement occurrence list.
- [ ] F040 Implement measurement formatting.
- [ ] F041 Implement probability presentation.
- [ ] F042 Implement default and override distinction.
- [ ] F043 Implement empty and error states.
- [ ] F044 Add catalogue Playwright tests.

#### Demonstration

Open the catalogue, search for an M16 bolt, inspect its shared properties and list all eight occurrences in the joint fixture.

#### Exit criteria

- Exactly 35 physical instances exist in the fixture.
- Catalogue definitions are reusable.
- Each physical occurrence has a unique ID.
- Probability overrides resolve correctly.
- Domain write operations are unavailable to application users.

---

### Phase 4 — First interactive 3D vertical slice

**Objective** — deliver an end-to-end rendering and interaction proof.

#### Codex PR — P04-C01

- [ ] C092 Add scene projection migrations.
- [ ] C093 Implement local matrix calculations.
- [ ] C094 Implement world matrix composition.
- [ ] C095 Implement bounding-box transformations.
- [ ] C096 Implement assembly bounds aggregation.
- [ ] C097 Implement scene revision management.
- [ ] C098 Implement initial chunk builder.
- [ ] C099 Implement scene manifest endpoint.
- [ ] C100 Implement scene chunk endpoint.
- [ ] C101 Deduplicate definition payloads.
- [ ] C102 Include complete hover metadata.
- [ ] C103 Implement instance location response.
- [ ] C104 Test nested transforms.
- [ ] C105 Test authenticated scene retrieval.

#### Claude PR — P04-F01

- [ ] F045 Initialize renderer.
- [ ] F046 Implement canvas lifecycle.
- [ ] F047 Implement scene initialization.
- [ ] F048 Implement perspective camera.
- [ ] F049 Integrate OrbitControls.
- [ ] F050 Implement resize handling.
- [ ] F051 Implement camera framing.
- [ ] F052 Implement lighting.
- [ ] F053 Implement material registry.
- [ ] F054 Implement geometry provider interface.
- [ ] F055 Implement geometry cache.
- [ ] F056 Implement assembly transform handling.
- [ ] F057 Implement renderer destruction.

#### Claude PR — P04-F02

- [ ] F058 Implement flange generator.
- [ ] F059 Implement through-hole geometry.
- [ ] F060 Implement gasket generator.
- [ ] F061 Implement hex bolt generator.
- [ ] F062 Implement nut generator.
- [ ] F063 Implement washer generator.
- [ ] F064 Implement basic instance batches.
- [ ] F065 Implement scene manifest loading.
- [ ] F066 Implement chunk loading.
- [ ] F067 Implement pointer raycasting.
- [ ] F068 Implement UUID resolution.
- [ ] F069 Implement hover highlight.
- [ ] F070 Implement contextual tooltip.
- [ ] F071 Implement pinned inspector.
- [ ] F072 Implement focus navigation.
- [ ] F073 Implement catalogue-to-scene navigation.
- [ ] F074 Test all eight bolt positions.
- [ ] F075 Test adjacent identical bolts.
- [ ] F076 Verify hover generates no requests.

#### Demonstration

Rotate, pan and zoom around the joint. Hover each bolt separately. Compare the properties of neighbouring bolts. Focus a catalogue occurrence.

#### Exit criteria

- All 35 physical components are represented.
- No frontend fixture is required in production.
- Bolt centres align with flange holes.
- Assembly and instance identities are correct.
- Hover operates entirely from loaded data.
- The viewer releases resources when closed.

**This phase is the first major architectural checkpoint. Resolve fundamental rendering or identity problems before modelling the full station.**

---

### Phase 5 — Industrial geometry and approved assets

**Objective** — establish a convincing reusable industrial component library.

#### Codex PR — P05-C01

- [ ] C106 Define all generator parameter schemas.
- [ ] C107 Define generator version handling.
- [ ] C108 Define attachment-point conventions.
- [ ] C109 Implement material catalogue.
- [ ] C110 Implement model asset registration.
- [ ] C111 Implement immutable asset storage.
- [ ] C112 Implement protected binary delivery.
- [ ] C113 Validate asset content type and checksums.
- [ ] C114 Protect asset references against invalid paths.
- [ ] C115 Reject unapproved assets.
- [ ] C116 Implement asset provenance queries.
- [ ] C117 Add asset delivery integration tests.

#### Claude PR — P05-F01

- [ ] F077 Implement straight pipes.
- [ ] F078 Implement hollow pipe cross-sections.
- [ ] F079 Implement elbows.
- [ ] F080 Implement tees.
- [ ] F081 Implement reducers.
- [ ] F082 Implement configurable flange variants.
- [ ] F083 Implement pipe supports.
- [ ] F084 Implement pipe clamps.
- [ ] F085 Test connection dimensions.
- [ ] F086 Test procedural geometry bounds.

#### Claude PR — P05-F02

- [ ] F087 Implement steel beams.
- [ ] F088 Implement structural columns.
- [ ] F089 Implement baseplates.
- [ ] F090 Implement brackets.
- [ ] F091 Implement concrete components.
- [ ] F092 Implement handrails.
- [ ] F093 Implement stair components.
- [ ] F094 Implement detailed screws.
- [ ] F095 Implement bolt chamfers.
- [ ] F096 Implement selective thread details.

#### Claude PR — P05-F03

- [ ] F097 Implement pressure relief valve geometry.
- [ ] F098 Implement ball valve geometry.
- [ ] F099 Implement handwheels.
- [ ] F100 Implement electric motors.
- [ ] F101 Implement motor cooling fins.
- [ ] F102 Implement pressure vessel geometry.
- [ ] F103 Implement pressure gauge geometry.
- [ ] F104 Implement exchanger plate geometry.
- [ ] F105 Implement exchanger frame geometry.
- [ ] F106 Implement geometry quality tiers.

#### Claude PR — P05-F04

- [ ] F107 Acquire candidate models.
- [ ] F108 Verify licensing.
- [ ] F109 Document provenance.
- [ ] F110 Inspect model hierarchy.
- [ ] F111 Extract suitable pump housing geometry.
- [ ] F112 Prepare the spare impeller.
- [ ] F113 Normalize dimensions.
- [ ] F114 Normalize transforms.
- [ ] F115 Validate GLBs.
- [ ] F116 Implement authenticated model fetching.
- [ ] F117 Integrate GLTFLoader.
- [ ] F118 Integrate model resource caching.
- [ ] F119 Test generated and imported part selection.
- [ ] F120 Implement asset failure presentation.

#### Demonstration

Inspect a complete pump assembly containing procedurally generated components and an imported component. Inspect the spare impeller and compare its catalogue properties.

#### Exit criteria

- Every generator has a schema and geometry tests.
- Every imported model has approved provenance.
- Model files are inaccessible anonymously through the running application.
- Generated and model-file components share one selection mechanism.
- No individually serviceable part is inadvertently merged into unrelated geometry.

---

### Phase 6 — Full station modelling

**Objective** — generate the complete Kőris facility.

#### Codex PR — P06-C01

- [ ] C118 Create facility coordinate layout.
- [ ] C119 Create system hierarchy.
- [ ] C120 Create equipment placement templates.
- [ ] C121 Create pipe-routing templates.
- [ ] C122 Create connection templates.
- [ ] C123 Create support-spacing rules.
- [ ] C124 Create mounting templates.
- [ ] C125 Create structural bay templates.
- [ ] C126 Create equipment naming rules.
- [ ] C127 Create sample probability dataset.
- [ ] C128 Implement equipment-specific property assignment.

#### Codex PR — P06-C02

- [ ] C129 Generate primary supply header.
- [ ] C130 Generate primary return header.
- [ ] C131 Generate primary isolation equipment.
- [ ] C132 Generate three heat exchangers.
- [ ] C133 Generate exchanger branches.
- [ ] C134 Generate four pump trains.
- [ ] C135 Generate secondary distribution headers.
- [ ] C136 Generate secondary return connections.
- [ ] C137 Generate pressure-management equipment.
- [ ] C138 Generate expansion vessels.
- [ ] C139 Generate valve groups.
- [ ] C140 Generate instrumentation.

#### Codex PR — P06-C03

- [ ] C141 Generate foundations.
- [ ] C142 Generate structural frame.
- [ ] C143 Generate pipe racks.
- [ ] C144 Generate platforms.
- [ ] C145 Generate staircases.
- [ ] C146 Generate handrails.
- [ ] C147 Generate maintenance area.
- [ ] C148 Generate spare equipment.
- [ ] C149 Generate all connection hardware.
- [ ] C150 Validate instance counts.
- [ ] C151 Validate connection alignment.
- [ ] C152 Validate duplicate identifiers.
- [ ] C153 Validate assembly reachability.
- [ ] C154 Produce deterministic facility inventory.

#### Claude PR — P06-F01

- [ ] F121 Implement explorer layout.
- [ ] F122 Implement hierarchical assembly tree.
- [ ] F123 Implement lazy hierarchy expansion.
- [ ] F124 Implement assembly breadcrumbs.
- [ ] F125 Implement assembly highlighting.
- [ ] F126 Implement assembly inspector.
- [ ] F127 Implement part inspector.
- [ ] F128 Implement system navigation.
- [ ] F129 Implement camera transitions.
- [ ] F130 Implement overview reset.
- [ ] F131 Implement collapsible panels.
- [ ] F132 Implement facility loading feedback.
- [ ] F133 Implement component-count presentation.
- [ ] F134 Implement catalogue occurrence navigation.
- [ ] F135 Review and report geometry alignment defects.

#### Demonstration

Open the complete station. Navigate through the hierarchy to a pump train, inspect its equipment and return to the facility overview.

#### Exit criteria

- One complete facility contains 10,000–25,000 meaningful physical instances.
- Required functional systems are present.
- Every physical component is backed by PostgreSQL.
- Every component references a valid definition.
- Deterministic reseeding produces matching identifiers and inventory.
- The complete facility is visually coherent.

---

### Phase 7 — Progressive loading and large-scene performance

**Objective** — maintain interactive behaviour as scene complexity grows.

#### Codex PR — P07-C01

- [ ] C155 Implement hierarchical chunk partitioning.
- [ ] C156 Implement spatial subdivision.
- [ ] C157 Implement projected-error metadata.
- [ ] C158 Implement coarse assembly proxies.
- [ ] C159 Implement child chunk descriptors.
- [ ] C160 Implement revision-consistent publication.
- [ ] C161 Optimize scene SQL projections.
- [ ] C162 Remove redundant catalogue payloads.
- [ ] C163 Enable response compression.
- [ ] C164 Benchmark manifest queries.
- [ ] C165 Benchmark chunk queries.
- [ ] C166 Implement stress dataset generation.
- [ ] C167 Generate 100,000-instance fixture.
- [ ] C168 Record response size and query metrics.

#### Claude PR — P07-F01

- [ ] F136 Implement frustum visibility evaluation.
- [ ] F137 Implement screen-space error evaluation.
- [ ] F138 Implement detail-level hysteresis.
- [ ] F139 Implement prioritized loading queue.
- [ ] F140 Implement bounded request concurrency.
- [ ] F141 Implement request deduplication.
- [ ] F142 Implement cancellation.
- [ ] F143 Reject stale responses.
- [ ] F144 Implement atomic detail transitions.
- [ ] F145 Implement parent fallback.
- [ ] F146 Implement chunk eviction.
- [ ] F147 Implement geometry reference counting.
- [ ] F148 Implement texture reference counting.

#### Claude PR — P07-F02

- [ ] F149 Implement spatially bounded instance batches.
- [ ] F150 Implement multi-primitive GLB instancing.
- [ ] F151 Implement batch remapping.
- [ ] F152 Implement reverse identity indexes.
- [ ] F153 Implement broad-phase picking.
- [ ] F154 Implement candidate-only raycasting.
- [ ] F155 Implement per-instance highlighting.
- [ ] F156 Implement stationary-pointer reevaluation.
- [ ] F157 Implement frame scheduling.
- [ ] F158 Implement adaptive render resolution.
- [ ] F159 Move expensive procedural mesh preparation into workers where measurements justify it.
- [ ] F160 Implement rendering diagnostics.
- [ ] F161 Implement GPU resource reporting.

#### Demonstration

Navigate continuously between the complete station and an individual screw. Repeat against the 100,000-instance stress facility while monitoring requests, draw calls and frame times.

#### Exit criteria

- The detailed facility is never downloaded in a single initial payload.
- Distant components remain represented by lightweight geometry.
- Camera movement cancels obsolete work.
- Hover remains accurate after eviction.
- Resource use remains bounded.
- The performance targets in Section 14 are measured.

---

### Phase 8 — Quality engineering and security hardening

**Objective** — establish release-grade functional, visual and performance evidence.

#### Codex PR — P08-C01

- [ ] C169 Expand database constraint tests.
- [ ] C170 Expand hierarchy integrity tests.
- [ ] C171 Expand probability resolution tests.
- [ ] C172 Expand asset authorization tests.
- [ ] C173 Expand API authorization tests.
- [ ] C174 Test invalid scene revisions.
- [ ] C175 Test missing catalogue references.
- [ ] C176 Test migration from the preceding schema.
- [ ] C177 Test application startup after database restart.
- [ ] C178 Test scene rebuild recovery.
- [ ] C179 Verify read-only database permissions.
- [ ] C180 Configure dependency checks.
- [ ] C181 Configure secret scanning.
- [ ] C182 Configure container checks.
- [ ] C183 Record performance query evidence.

#### Claude PR — P08-F01

- [ ] F162 Test login and logout.
- [ ] F163 Test route protection.
- [ ] F164 Test facility opening.
- [ ] F165 Test assembly navigation.
- [ ] F166 Test orbit.
- [ ] F167 Test pan.
- [ ] F168 Test wheel zoom.
- [ ] F169 Test assembly hover.
- [ ] F170 Test valve hover.
- [ ] F171 Test fastener hover.
- [ ] F172 Test instance index zero.
- [ ] F173 Test neighbouring identical components.
- [ ] F174 Test failure probability overrides.
- [ ] F175 Test imported model selection.
- [ ] F176 Test catalogue search.
- [ ] F177 Test catalogue focus.
- [ ] F178 Test startup network requests.
- [ ] F179 Test absence of hover requests.
- [ ] F180 Test malformed model handling.
- [ ] F181 Test delayed chunks.
- [ ] F182 Test session expiration.
- [ ] F183 Test WebGL context recovery.
- [ ] F184 Test repeated viewer creation and destruction.

#### Claude PR — P08-F02

- [ ] F185 Establish deterministic screenshot cameras.
- [ ] F186 Capture facility overview baseline.
- [ ] F187 Capture pump station baseline.
- [ ] F188 Capture heat exchanger baseline.
- [ ] F189 Capture flanged joint baseline.
- [ ] F190 Capture detailed bolt baseline.
- [ ] F191 Capture imported impeller baseline.
- [ ] F192 Run accessibility checks.
- [ ] F193 Verify keyboard navigation.
- [ ] F194 Verify reduced-motion behaviour.
- [ ] F195 Run hardware-accelerated performance benchmark.
- [ ] F196 Record memory behaviour across repeated navigation.

#### Demonstration

Run the complete test suite and reproduce the flagship user journey with Playwright, including the no-network hover assertion.

#### Exit criteria

- All required automated tests pass.
- Performance evidence is recorded.
- No unresolved critical security or data-integrity defects remain.
- Approved screenshots demonstrate acceptable visual quality.
- The full user journey works reliably.

---

### Phase 9 — Local Kubernetes and monitoring

**Objective** — make koowayy deployable and observable through real kubectl commands.

#### Codex PR — P09-C01

- [ ] C184 Create kind cluster configuration.
- [ ] C185 Pin the supported Kubernetes node image.
- [ ] C186 Create application namespace.
- [ ] C187 Create PostgreSQL StatefulSet.
- [ ] C188 Create PostgreSQL service.
- [ ] C189 Configure persistent volume claim.
- [ ] C190 Configure application secrets.
- [ ] C191 Configure application ConfigMap.
- [ ] C192 Create migration and seed Job.
- [ ] C193 Create application Deployment.
- [ ] C194 Create application Service.
- [ ] C195 Configure startup probes.
- [ ] C196 Configure liveness probes.
- [ ] C197 Configure readiness probes.
- [ ] C198 Configure resource requests and limits.
- [ ] C199 Configure non-root application containers.
- [ ] C200 Configure local image loading.
- [ ] C201 Configure port forwarding.
- [ ] C202 Create deployment scripts.
- [ ] C203 Create monitoring scripts.
- [ ] C204 Test deployment rollback.
- [ ] C205 Test pod replacement.
- [ ] C206 Test database persistence.
- [ ] C207 Implement database backup and restore checks.
- [ ] C208 Document cluster teardown.

#### Claude PR — P09-F01

- [ ] F197 Parameterize Playwright base URL.
- [ ] F198 Execute browser smoke tests against Compose.
- [ ] F199 Execute browser smoke tests against kind.
- [ ] F200 Verify protected model delivery in both environments.
- [ ] F201 Verify frontend routing after browser refresh.
- [ ] F202 Verify session recovery after application restart.
- [ ] F203 Record environment parity differences.

#### Demonstration

```bash
kind create cluster --name koowayy
kubectl get nodes
kubectl get pods --namespace koowayy
kubectl get services --namespace koowayy
kubectl get jobs --namespace koowayy
```

After deploying through the implementation scripts:

```bash
kubectl rollout status deployment/koowayy \
  --namespace koowayy

kubectl logs deployment/koowayy \
  --namespace koowayy \
  --follow

kubectl port-forward service/koowayy \
  8080:8080 \
  --namespace koowayy
```

Open the application through the forwarded port and perform the same user journey available under Compose.

#### Exit criteria

- Both local deployment modes work.
- A fresh cluster can install the application reproducibly.
- Failed initialization prevents application readiness.
- Pod replacement preserves the database.
- Application image rollback is demonstrated.
- Destructive teardown remains a separate explicit operation.

---

### Phase 10 — Documentation and v1.0.0 release candidate

**Objective** — deliver a polished, reproducible public engineering project.

#### Codex PR — P10-C01

- [ ] C209 Write project overview.
- [ ] C210 Write quick-start guide.
- [ ] C211 Write architecture documentation.
- [ ] C212 Document database relationships.
- [ ] C213 Document API contracts.
- [ ] C214 Document coordinate conventions.
- [ ] C215 Document seed generation.
- [ ] C216 Document security architecture.
- [ ] C217 Document local development.
- [ ] C218 Document Docker Compose operations.
- [ ] C219 Document Kubernetes operations.
- [ ] C220 Document backup and recovery.
- [ ] C221 Document tested dependency versions.
- [ ] C222 Document known limitations.
- [ ] C223 Prepare release checklist.
- [ ] C224 Validate clean-room installation.
- [ ] C225 Prepare release notes.

#### Claude PR — P10-F01

- [ ] F204 Polish login screen.
- [ ] F205 Polish plant selection.
- [ ] F206 Polish explorer panels.
- [ ] F207 Polish selection feedback.
- [ ] F208 Polish loading transitions.
- [ ] F209 Polish catalogue presentation.
- [ ] F210 Create visual user guide.
- [ ] F211 Capture approved project screenshots.
- [ ] F212 Document geometry generators.
- [ ] F213 Document rendering architecture.
- [ ] F214 Document asset provenance.
- [ ] F215 Document performance results.
- [ ] F216 Record demonstration walkthrough.

#### Demonstration

Clone the repository into a clean environment, start the application from its documented instructions and complete the flagship user journey.

#### Exit criteria

- Clean installation succeeds.
- Documentation accurately describes implemented behaviour.
- All required checks pass.
- Both deployment modes are verified.
- Release evidence is attached to the candidate.
- The release is ready for Laymer's publication decision.

---

## 14. Performance requirements

These are proposed acceptance budgets to validate during implementation.

### 14.1 Interactive performance

| Metric | Target |
|---|---:|
| Initial interactive facility overview | ≤ 3 seconds |
| Resident-object hover latency, p95 | ≤ 50 ms |
| Requests triggered by resident-object hover | 0 |
| Typical full-station navigation | ≥ 45 FPS |
| Typical navigation frame time, p95 | ≤ 33 ms |
| Stress fixture navigation | ≥ 30 FPS |
| Detailed chunk response, p95 | ≤ 200 ms |
| Initial scene payload, compressed | ≤ 500 KiB |
| Typical detailed chunk, compressed | ≤ 250 KiB |
| Concurrent scene requests | ≤ 4 |
| Typical visible draw calls | ≤ 500 |
| Typical visible triangles | ≤ 2 million |
| Estimated resident GPU resources | ≤ 512 MiB |

Measure startup from an authenticated plant-open action with application services already running.

Record results for a 1920 × 1080 viewport on the chosen reference hardware.

### 14.2 Benchmark procedure

1. Start the application with the standard facility.
2. Start a clean browser context.
3. Authenticate.
4. Open the facility.
5. Record time to first interactive overview.
6. Orbit for 15 seconds.
7. Zoom into the pump station.
8. Inspect individual fasteners.
9. Return to the overview.
10. Repeat the navigation sequence ten times.
11. Record frame timing, network requests and resident resource counts.
12. Repeat against the stress fixture.
13. Save median and p95 measurements from at least five runs.

CI software rendering validates correctness and regression trends. Hardware-accelerated browser runs establish the user-facing frame-rate acceptance result.

---

## 15. Testing strategy

### 15.1 Backend

#### Unit tests

- Probability inheritance.
- Zero probability overrides.
- Invalid percentages.
- Engineering dimensions.
- Coordinate composition.
- Hierarchy traversal.
- Geometry parameter validation.
- Deterministic identifiers.
- Chunk ordering.
- Asset metadata validation.

#### Integration tests

Use Testcontainers running the same PostgreSQL image selected for deployment.

Verify:

- All migrations.
- Fresh initialization.
- Repeat initialization.
- Referential constraints.
- Nested assemblies.
- Cross-plant reuse.
- Invalid cycle rejection.
- Inventory correctness.
- Effective probabilities.
- Protected endpoints.
- SQL query behaviour.
- Scene consistency.
- Database read-only permissions.

### 15.2 Frontend

#### Geometry tests

Each generator must verify:

- Finite vertex positions.
- Valid indices.
- Valid normals.
- Expected bounds.
- Correct engineering scale.
- Correct attachment points.
- Stable output for identical parameters.
- Graceful rejection of invalid parameters.

#### Renderer tests

- Geometry caching.
- Reference counting.
- Detail selection.
- Frustum evaluation.
- Instance mapping.
- Instance colour restoration.
- Request cancellation.
- Stale-response rejection.
- Resource disposal.

### 15.3 Playwright acceptance scenarios

| ID | Scenario | Expected result |
|---|---|---|
| E001 | Anonymous plant access | Authentication required |
| E002 | Invalid login | Safe validation message |
| E003 | Valid login | Plant selection |
| E004 | Open facility | Interactive overview |
| E005 | Orbit camera | View changes correctly |
| E006 | Pan camera | Camera target moves |
| E007 | Zoom | Detail increases |
| E008 | Hover assembly | Correct system highlighted |
| E009 | Hover valve | Correct valve properties |
| E010 | Hover bolt | Individual identity resolved |
| E011 | Hover adjacent identical bolt | Different UUID and override |
| E012 | Hover imported asset | Correct definition displayed |
| E013 | Search catalogue | Matching results |
| E014 | Focus occurrence | Correct camera destination |
| E015 | Move pointer repeatedly | No hover API calls |
| E016 | Delay chunk response | Parent remains visible |
| E017 | Fail model request | Recoverable error |
| E018 | Expire session | Protected scene cleared |
| E019 | Logout | Session invalidated |
| E020 | Reopen viewer repeatedly | Stable resource use |
| E021 | Browser refresh | Correct application route |
| E022 | Change camera under stationary pointer | Correct hover recalculation |
| E023 | Request protected GLB anonymously | Access denied |
| E024 | Navigate stress facility | Bounded loading and memory |

Use actual pointer and wheel events for core interaction tests.

Test-only camera controls may establish deterministic starting positions. They must be excluded from production builds.

---

## 16. Security requirements

### 16.1 Authentication

- Spring Security session authentication.
- Adaptive password hashing through Spring Security's [PasswordEncoder](https://docs.spring.io/spring-security/reference/servlet/authentication/passwords/password-encoder.html).
- Secret-provisioned accounts.
- Session fixation protection.
- HttpOnly session cookie.
- SameSite cookie policy.
- Secure cookies when using HTTPS.
- CSRF protection for authentication actions.
- Configurable session timeout.
- Login attempt throttling.
- Generic authentication errors.

### 16.2 Authorization

Protect:

- Plant metadata.
- Assembly metadata.
- Part instances.
- Catalogue definitions.
- Scene manifests.
- Scene chunks.
- Model files.
- Engineering-related diagnostics.

Public resources are limited to the login application shell, required generic static resources, authentication bootstrap and minimal health information.

### 16.3 Data protection

- Keep application database credentials separate from migration credentials.
- Restrict runtime engineering tables to read-only access.
- Bind local development services to loopback where host exposure is needed.
- Keep PostgreSQL internal to the deployment network by default.
- Prevent protected response storage in shared browser caches.
- Clear authenticated scene memory on logout.
- Do not persist plant data into localStorage or IndexedDB.
- Do not place authentication credentials in frontend bundles.
- Avoid external runtime asset URLs.
- Validate GLB contents and disallow external resource dependencies.
- Avoid engineering properties, authentication secrets and raw sessions in logs.

The publicly available synthetic seed data allows independent reproduction of the sample facility. Runtime authentication protects access to the running application and its engineering APIs.

---

## 17. Continuous integration

### 17.1 Required GitHub Actions checks

```mermaid
flowchart TD
    A[Pull request] --> B[Contract validation]
    A --> C[Backend verification]
    A --> D[Frontend verification]
    A --> E[Asset validation]
    A --> F[Dependency and secret checks]
    B --> G[Container build]
    C --> G
    D --> G
    E --> G
    F --> G
    G --> H[Compose integration]
    H --> I[Playwright]
    I --> J[Release readiness]
```

### 17.2 Backend checks

```bash
cd backend
./mvnw --batch-mode verify
```

### 17.3 Frontend checks

```bash
cd frontend
npm ci
npm run lint
npm run test:ci
npm run build
```

### 17.4 Integrated checks

```bash
docker compose config --quiet
docker compose up --build --wait
```

```bash
cd e2e
npm ci
npx playwright install --with-deps chromium
npx playwright test
```

The commands become available as their respective implementation phases merge.

### 17.5 CI execution policy

- Run unit, contract and static checks on each PR.
- Run integrated Chromium journeys on application changes.
- Run Firefox and WebKit authentication and catalogue coverage on PRs and main.
- Run full visual regression checks against a pinned rendering environment.
- Run the stress fixture on a scheduled or manually initiated benchmark workflow.
- Run Kubernetes installation checks on deployment changes and release candidates.
- Preserve failure traces, screenshots and reports.
- Use least-privilege workflow permissions.

---

## 18. Local deployment architecture

### 18.1 Docker Compose

Primary daily development environment.

```mermaid
flowchart LR
    B[Browser] --> APP[Angular and Spring Boot]
    APP --> PG[(PostgreSQL)]
    JOB[Migration and seed job] --> PG
    APP --> ASSETS[Approved model assets]
```

Services:

| Service | Purpose |
|---|---|
| `postgres` | Persistent database |
| `initialize` | Schema migration, account provisioning and sample installation |
| `app` | Spring Boot API and compiled Angular application |
| `e2e` | Optional browser test profile |

Startup ordering:

1. PostgreSQL becomes healthy.
2. Initialization completes successfully.
3. Application starts.
4. Readiness succeeds.
5. Browser tests may begin.

Everyday operations:

```bash
docker compose up --build --wait
docker compose ps
docker compose logs --follow app
docker compose stats
docker compose down
```

Normal shutdown preserves the database volume.

### 18.2 Kubernetes

Use kind for the cluster and kubectl for management.

```text
Namespace koowayy
├── Deployment
│   └── koowayy
├── StatefulSet
│   └── postgres
├── Job
│   └── initialize
├── Service
│   ├── koowayy
│   └── postgres
├── ConfigMap
├── Secret
└── PersistentVolumeClaim
```

Start with one application replica because sessions are local to the application instance.

Use the same application and database images as Compose.

### 18.3 Observability

Expose Spring Boot Actuator health groups following its [official probe documentation](https://docs.spring.io/spring-boot/reference/actuator/endpoints.html).

Track:

- Application startup duration.
- Readiness.
- Database connection pool activity.
- Request duration.
- Scene query duration.
- Scene payload sizes.
- Initialization duration.
- Catalogue query duration.
- Error counts.
- Browser frame times.
- Draw calls.
- Active chunks.
- Loaded geometries.
- Resident instances.

Keep detailed diagnostic information authenticated or restricted to local management access.

---

## 19. Dependency graph and parallel execution schedule

### 19.1 Phase dependencies

```mermaid
flowchart TD
    R[Repository and plan] --> P1[1 Foundation]
    P1 --> P2[2 Contracts and security]
    P2 --> P3[3 Domain and catalogue]
    P3 --> P4[4 Interactive joint]
    P4 --> P5[5 Industrial geometry]
    P5 --> P6[6 Complete station]
    P6 --> P7[7 Streaming and performance]
    P7 --> P8[8 Quality engineering]
    P1 --> K[Early Kubernetes preparation]
    P8 --> P9[9 Deployment verification]
    K --> P9
    P9 --> P10[10 Release candidate]
```

### 19.2 Parallel PR schedule

Apply the [current assignments](CLAUDE.md) to both columns and retain
the original task IDs and dependencies. Start each wave from the same verified commit on `main`. Work in the two columns can proceed concurrently. Within a column, finish the PRs in the listed order. An entry without a PR number is a review or verification task. Each wave ends when both agents can reproduce the integration check on the merged branch.

| Wave | Codex | Claude Code | Integration gate |
|---|---|---|---|
| 0 | R-001 through R-010 | Verify clone | One-file repository |
| 1 | P01-C01 backend bootstrap | P01-F01 Angular bootstrap | Both compile |
| 2 | P01-C02 Compose and CI | Verify the shell through Compose | Healthy application |
| 3 | P02-C01 shared contracts | Review examples and transforms | Approved schemas |
| 4 | P02-C02 authentication | P02-F01 login and session UI | Real authenticated session |
| 5 | P03-C01 schema, P03-C02 seed and queries | P03-F01 catalogue against fixtures, then live API | Eight M16 bolt occurrences |
| 6 | P04-C01 scene projections and API | P04-F01 Three.js engine | Transform equivalence |
| 7 | Verify scene IDs and counts | P04-F02 joint geometry and picking | Interactive 35-part joint |
| 8 | P05-C01 generator schemas and assets | Inspect and validate candidate models for P05-F04 | Approved generator and asset contracts |
| 9 | Review geometry and verify asset registration | P05-F01 pipework, P05-F02 structure, P05-F03 equipment, P05-F04 models | Complete pump and spare impeller |
| 10 | P06-C01 templates, P06-C02 equipment, P06-C03 structure and inventory | P06-F01 explorer and assembly tree | Complete station |
| 11 | P07-C01 spatial chunking and stress fixture | P07-F01 progressive loading | Adaptive refinement |
| 12 | Verify query and payload budgets | P07-F02 instancing and picking | Performance baseline |
| 13 | P08-C01 security and persistence | P08-F01 journeys, P08-F02 visual and hardware benchmarks | Integrated acceptance |
| 14 | P09-C01 Kubernetes deployment | P09-F01 environment parity | Both deployments work |
| 15 | P10-C01 documentation and recovery | P10-F01 visual polish and walkthrough | Release candidate |
| 16 | P11-C01 regression checks | P11-F01 browser and coverage checks | Verified baselines and required PR checks |
| 17 | P11-C02 bounded publication | P11-F02 architecture | Million-part inventory and atomic publication |
| 18 | P11-C03 scene delivery | P11-F03 rendering and cache | Navigation, picking and resource budgets |
| 19 | P11-C04 high availability | P11-F04 recovery | Repeated failover and session continuity |
| 20 | P11-C05 operational security | P11-F05 browser security | Security evidence and runbooks |
| 21 | P11-C06 qualification | P11-F06 qualification | Independent integrated acceptance |

### 19.3 Critical path

The highest-risk dependency chain is:

```text
Geometry contracts
    ↓
World transform correctness
    ↓
35-part joint
    ↓
Reusable geometry library
    ↓
Complete facility
    ↓
Spatial partitioning
    ↓
Accurate picking at scale
    ↓
Performance acceptance
```

Protect this sequence from unrelated feature expansion.

---

## 20. Risk register

| Risk | Probability | Impact | Mitigation |
|---|---|---|---|
| Excessive draw calls | High | High | Spatially bounded instancing and level of detail |
| Excessive browser memory | High | High | Cache limits, reference counting and eviction |
| Incorrect component selection | High | High | Stable UUID mappings and real pointer tests |
| Incorrect nested transformations | Medium | Critical | Shared matrix fixtures and alignment assertions |
| Large initial payload | High | High | Lightweight manifest and bounded chunks |
| Poor visual realism | Medium | High | Industrial references and visual checkpoints |
| Downloaded models combine serviceable components | High | High | Offline separation and procedural fallback |
| Missing asset licensing evidence | Medium | High | Provenance registry and CI validation |
| PostgreSQL migration incompatibility | Medium | High | Immediate compatibility proof and native SQL fallback |
| Frontend and backend contract drift | High | High | OpenAPI, generated types and contract validation |
| Concurrent agent merge conflicts | Medium | High | Stable ownership and separate worktrees |
| Hard-coded sample-specific frontend logic | Medium | Critical | Alternate fixtures and architecture review |
| Authentication bypass through asset paths | Medium | Critical | Protected binary delivery and integration tests |
| GPU differences between environments | High | Medium | Hardware benchmark and pinned visual environment |
| Unrealistic sample inventory | Medium | Medium | Template-driven placement and inventory validation |
| WSL Docker integration issues | Medium | High | Preflight checks and documented setup |
| Scope expansion into simulation | High | High | Explicit v1 exclusions |
| Dependency churn | Medium | Medium | Pinned versions and controlled upgrades |

---

## 21. Definition of done

A task is complete when:

- [ ] Its implementation matches the approved contract.
- [ ] Relevant automated tests pass.
- [ ] Relevant documentation is updated.
- [ ] No unrelated changes are included.
- [ ] No credentials are committed.
- [ ] The assigned agent provides verification evidence.
- [ ] The reviewing agent has evaluated the result.
- [ ] Discovered defects affecting the task are resolved.

A phase is complete when:

- [ ] All required task bundles are merged.
- [ ] The integrated application builds.
- [ ] The phase demonstration succeeds.
- [ ] Previous phase demonstrations continue working.
- [ ] Relevant performance and security requirements are satisfied.
- [ ] The next phase has approved prerequisites.

### v1.0.0 release checklist

#### Product

- [ ] Authenticated login.
- [ ] Session expiration and logout.
- [ ] Complete sample facility.
- [ ] Interactive 3D navigation.
- [ ] Assembly-level hover.
- [ ] Individual component hover.
- [ ] Individual fastener hover.
- [ ] Shared catalogue definitions.
- [ ] Catalogue search and navigation.
- [ ] Probability overrides.
- [ ] Generated geometry.
- [ ] Approved model-file geometry.
- [ ] Read-only application behaviour.

#### Architecture

- [ ] PostgreSQL remains the authoritative source of engineering data.
- [ ] No sample structure is hard-coded into production Angular code.
- [ ] Every rendered physical component maps to a backend object.
- [ ] Catalogue definitions support reuse across plants.
- [ ] Scene refinement is progressive.
- [ ] Repeated geometry is instanced.
- [ ] Hover requires no new data requests.
- [ ] GPU resources are disposed correctly.

#### Engineering

- [ ] Backend verification passes.
- [ ] Frontend verification passes.
- [ ] Contract verification passes.
- [ ] Asset validation passes.
- [ ] Playwright acceptance passes.
- [ ] Security checks pass.
- [ ] Performance evidence is recorded.
- [ ] Stress fixture is verified.

#### Operations

- [ ] Docker Compose installation succeeds.
- [ ] Kubernetes installation succeeds.
- [ ] kubectl monitoring works.
- [ ] Logs are accessible.
- [ ] Database persistence works.
- [ ] Database recovery is tested.
- [ ] Application rollback is tested.
- [ ] Clean installation is documented.

---

## 22. Future extension points

Preserve the following architectural options without implementing their user-facing capabilities in v1.

### v1.1 — Advanced exploration

- Section planes.
- Assembly isolation.
- Exploded views.
- Measurement tools.
- Saved viewpoints.
- Additional facilities.

### v2.0 — Plant authoring

- Editable facility layouts.
- Catalogue management.
- Component placement.
- Connection snapping.
- Revision history.
- Editor permissions.
- Change approval workflows.

### v3.0 — Reliability engineering

- Configurable failure distributions.
- Component dependencies.
- Failure propagation.
- Maintenance schedules.
- Monte Carlo simulations.
- Availability analysis.
- Reliability heatmaps.

### v4.0 — Connected digital twins

- Authorized telemetry ingestion.
- Historical equipment states.
- Time-based visualisation.
- External asset-management integration.
- Facility-specific access control.

---

## 23. Agent startup instructions

### Codex

```text
Read FULL_IMPLEMENTATION_PLAN.md in full.

You own backend development, contracts, database design,
sample generation, infrastructure, integration and every Claude task
that was unstarted at the 27 December 2026 handoff. Read AGENTS.md.

Identify the earliest incomplete assigned PR bundle whose
dependencies have been satisfied.

Inspect the repository and existing pull requests.

Work in an isolated worktree on a dedicated branch.

Implement the assigned bundle, including its tests.

Respect Claude Code's ownership boundaries.

Validate the relevant phase demonstration.

Report completed task IDs, verification evidence,
remaining risks and dependencies.
```

### Claude Code

```text
Read FULL_IMPLEMENTATION_PLAN.md in full.

Read CLAUDE.md. Finish only tasks already underway at the
27 December 2026 handoff. Leave unstarted tasks to Codex.
Stop once the retained work is complete.

Inspect the repository and existing pull requests.

Work in an isolated worktree on a dedicated branch.

Use the approved contracts and shared examples.

Never hard-code plant-specific production data.

Implement the assigned bundle, including its tests.

Validate rendering quality, resource management and
the relevant phase demonstration.

Report completed task IDs, verification evidence,
remaining risks and dependencies.
```

---

## 24. Final project objective

The success of koowayy will be measured by a deceptively simple experience.

A user opens an industrial heating station containing thousands of interconnected physical components. The entire facility appears in 3D. They move closer to a circulation pump, inspect its pressure valve, zoom into a flange and hover over a single bolt.

That bolt has its own identity, location, catalogue definition, geometry, material and failure probability.

The same architecture works for every other physical component in the facility.

**From an entire energy facility down to a single screw, every component is real within the data model.**
