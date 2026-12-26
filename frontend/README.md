# koowayy frontend

Angular application and, from Phase 4, the Three.js viewer. The specification is
[`FULL_IMPLEMENTATION_PLAN.md`](../FULL_IMPLEMENTATION_PLAN.md).

## Commands

Use the Node.js version in `.node-version`. Node 24.15 or later in the 24.x line also works.

```bash
npm ci
npm start          # http://localhost:4200
npm run lint       # ESLint and Prettier check
npm run test:ci    # Vitest, single run
npm run build      # production build in dist/koowayy/browser
```

The dev server forwards `/api` to `http://127.0.0.1:8080`. Set `KOOWAYY_API_URL` to use another
backend, and pass `-- --port <port>` to `npm start` to run several servers side by side.

Browser tests live in [`e2e/`](../e2e) and start their own dev server on port 4273:

```bash
cd ../e2e
npm ci
npx playwright install chromium
npx playwright test
```

`E2E_PORT` changes that port. `E2E_BASE_URL` tests a running deployment instead. Most tests simulate
the API with the examples from `contracts/`. Those in `tests/integrated` need the real backend and are
skipped unless `E2E_PASSWORD` is set. `E2E_USERNAME` defaults to `viewer`:

```bash
E2E_BASE_URL=http://127.0.0.1:8080 E2E_PASSWORD=... npx playwright test
```

## API types

`src/app/core/contracts/api.generated.ts` is generated from the OpenAPI contract. After a contract
change, run `npm run contracts:generate` and commit the result. `npm run lint` fails when the file is
out of date. The generator declares support for TypeScript 5 only, so `package.json` overrides that
requirement. Its output with TypeScript 6.0 is identical.

## Sessions

`core/auth` keeps the signed-in user in memory. The session itself is an HttpOnly cookie, and nothing
is written to browser storage. A 401 on any request returns the user to the login page, which destroys
the current page. Engineering data must therefore belong to a page, never to a root service.

## Structure

| Folder in `src/app` | Contents                                                                                                   |
| ------------------- | ---------------------------------------------------------------------------------------------------------- |
| `core/`             | Application-wide services: errors, configuration, authentication, HTTP and contracts, plus the page layout |
| `features/`         | One lazy-loaded folder per screen                                                                          |
| `rendering/`        | 3D engine. ESLint rejects imports of Angular, `core/` and `features/` here                                 |
| `shared/`           | Presentation reused between features                                                                       |

Folders from plan section 6.4 are added with the first file that needs them.

Design tokens are in `src/styles/tokens.css`. Components use the tokens instead of raw colours.
Fonts and other assets must be served by the application, never by an external host.

## 3D engine

`src/app/rendering` has no dependency on Angular:

| Part                                                           | Responsibility                                                                              |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `engine/viewer-engine.ts`                                      | Canvas, renderer, frame scheduling, resizing, loss of the graphics context, destruction     |
| `engine/lighting.ts`                                           | Lights, shadows and locally generated reflections                                           |
| `camera/camera-rig.ts`                                         | Orbit controls, framing, focus transitions and clipping planes                              |
| `geometry/geometry-provider.ts`                                | Common interface for generated and imported geometry                                        |
| `geometry/geometry-cache.ts`, `materials/material-registry.ts` | Resources shared by reference count                                                         |
| `geometry/transforms.ts`                                       | Local and nested world matrices, checked against `contracts/examples/TransformFixture.json` |
| `streaming/scene-streamer.ts`                                  | Loads and shows the chunks that the camera needs                                            |
| `scene/scene-view.ts`                                          | Visible objects, their identities, picking and highlights                                   |

`scene-viewer.ts` combines these parts for one facility. It loads the scene through a `SceneSource`
(`features/explorer/api-scene-source.ts` in the application), draws repeated parts as instances and
reports what the pointer touches. Everything that the tooltip and inspector show comes with the
scene, so hovering never sends a request. The parameters of each generator are listed in
[docs/geometry-generators.md](docs/geometry-generators.md).

The selected part or assembly is part of the address (`?part=` or `?assembly=`). The explorer reads
its bounds from the API, so a link works before the 3D view has loaded the object. The assembly tree
requests each level when it is first opened and follows the ARIA tree pattern: arrow keys move and
open rows, Enter selects.

### Loading by distance

Each assembly starts as a box. A chunk replaces the box when the assembly is in view and looks large
enough: 120 CSS pixels for a system, 180 for an assembly inside it. Fasteners appear when they are
larger than 8 pixels. The box stays until its replacement is complete, and it returns when the
assembly becomes 20 % smaller than these sizes. The meaning of chunks is described in issue #22.

At most four requests run at the same time, the largest and most central assemblies first. Requests
stop when the camera turns away. Parts that are not needed stay in memory up to 25,000 parts. Above
that, those that were unused for the longest time are removed.

### Performance

- **Finding objects:** the pointer's ray is first compared with the bounds of each batch. Triangles are
  examined only in batches that can contain the closest hit.
- **Resolution:** if frames take longer than 25 ms, the picture has fewer pixels while the camera moves.
  It is always sharp when the camera stops.
- **Fasteners:** threads and other small details are drawn only while at least one part of a batch is
  60 pixels large. Other batches use a simpler geometry with about 30 times fewer triangles per bolt.
- **Shadows:** parts of level L4 cast none, because they would double the triangles of every shadow
  update without a visible difference.
- **No workers:** the 182 generated shapes of the station take 61 ms together and at most 8 ms each, so
  creating them does not interrupt the camera.

"Diagnostics" above the 3D view shows frame times, draw calls and the estimated graphics memory. The
estimate includes both geometries of each fastener batch, even before the detailed one is drawn.

### Navigation

| Input                        | Effect                                                       |
| ---------------------------- | ------------------------------------------------------------ |
| Left drag, right drag, wheel | Orbit, pan, zoom                                             |
| Click, double click          | Pin a part, move the camera to it                            |
| F, Home, Escape              | Focus the pinned part, return to the overview, clear the pin |

Frames are drawn only when something changes. Code that changes the scene calls
`contentChanged()` or `requestRender()`. A cached resource is released through its lease and disposed
with the last one.

## Resolved versions

| Package                     | Version                                |
| --------------------------- | -------------------------------------- |
| Angular / Angular CLI       | 22.3.4 / 22.3.2                        |
| TypeScript                  | 6.0.x, the range Angular 22.3 supports |
| Three.js and `@types/three` | 0.188.0 (r188)                         |
| Vitest                      | 5.1.2                                  |
| Playwright                  | 1.66.1                                 |
