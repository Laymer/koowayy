# Rendering architecture

`src/app/rendering` has no dependency on Angular:

| Part                                                           | Responsibility                                                                              |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `engine/viewer-engine.ts`                                      | Canvas, renderer, frame scheduling, resizing, loss of the graphics context, destruction     |
| `engine/lighting.ts`, `engine/environment.ts`                  | Lights, shadows and ready-made reflections                                                  |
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
[geometry-generators.md](geometry-generators.md).

The selected part or assembly is part of the address (`?part=` or `?assembly=`). The explorer reads
its bounds from the API, so a link works before the 3D view has loaded the object. The assembly tree
requests each level when it is first opened and follows the ARIA tree pattern: arrow keys move and
open rows, Enter selects.

## Opening a facility

Creating the graphics context, compiling the shaders and building the geometry takes much longer than
showing the result. `features/explorer/facility-viewers.ts` therefore separates the 3D view from its
page:

- The list prepares a standalone facility when its card is first or receives pointer or keyboard
  focus. Direct links preload the explorer code during startup. The protected plant response
  determines which inventories to load before any renderer is allocated for the link.
  This prevents a second renderer and duplicate manifest requests when a link opens the pair.
- Only one closed facility stays ready, for at most five minutes. Its canvas stays detached and draws
  no frames. Leaving before loading finishes discards the viewer and cancels outstanding chunk requests.
- Reopening or using a scene prepared by a facility card waits for the protected plant response and a
  fresh `/auth/me` check in parallel. Initial deep links share the route guard's identity check. The server
  must confirm the same user and plant before the page can read or display a cached scene. A changed
  revision starts a new viewer. A failed check discards the old one.
- Ending the session, switching facilities or losing the cached graphics context releases the viewer.
  The cache also listens for page hide, freeze and memory pressure events. Browser support for these
  signals varies, so the five-minute deadline also applies when timers run late.
- A guest can prepare shaders without scene data. The first visit uses the protected plant response
  to reject stale preparation, including a manifest that arrives late.

The engine draws without a page as well. It assumes the size that the 3D view will have. Changing the
size afterwards costs about 10 ms, so the page reserves the space of texts that appear later.

- **Shaders** are compiled in the background as soon as the context exists. The viewer keeps one sample
  of every material, so they are never compiled twice. Those for marking parts follow after the first
  complete picture.
- **Reflections** are part of the program. `e2e/bake-reflections.mjs` calculates them in advance. The
  brightness differs from the calculated one by 0.4 % at most. The two sharpest levels are left out,
  because only surfaces with a roughness below 0.23 could show them. The material registry limits the
  roughness accordingly.
- **Program files:** `finish-build.mjs` names the two large files of the explorer in the page, so that
  the browser fetches them together with the program. It also compresses every file in advance.

## Loading by distance

The panoramic overview for a generation site fits a 1.65 aspect ratio. A narrower canvas moves
the camera back until the whole site fits. Once the user navigates or focuses an object, resizing
preserves that camera until they press Home. Other facilities keep the square reference framing.

The campus starts with real L2 parts for large structures and supports. The server
groups smaller equipment at L3 and hardware at L4, so approaching one area adds
detail without replacing whole buildings. The grid paths come from the manifest.
`EnergyTrails` draws a line and moving points outside the picking index. Detaching
turns the flow off. Closing the scene releases its materials and buffers.

At Kőris, each assembly starts as a box. A chunk replaces the box when the assembly is in view and looks large
enough: 120 CSS pixels for a system, 180 for an assembly inside it. Fasteners appear when they are
larger than 8 pixels. The box stays until its replacement is complete, and it returns when the
assembly becomes 20 % smaller than these sizes. The meaning of chunks is described in issue #22.

Four work slots cover chunk requests and geometry preparation. Each slot takes the next
chunk from the largest and most central assemblies in view. A separate pool permits at
most four simultaneous transfers across both sites, including manifests, model downloads
and batches of up to four chunk IDs per plant and revision. A camera change replaces
the queue and cancels obsolete requests. Chunks for a single box appear together, in
manifest order. The viewer checks the plant, chunk ID, revision and expected part count.
A failed or cancelled group releases its prepared geometry and leaves the box in place.

The budget includes pending work. It allows 25,000 parts, 512 chunks including routing
nodes, and an estimated 512 MiB of graphics resources. A pending chunk reserves 256 KiB
until its buffer and texture sizes are known. Shared source buffers count once. The
viewer first evicts unused groups, starting with the oldest. Under part pressure it can
defer lower-priority additive detail until the user zooms in. Whole replacement groups
stay together. Fixed targets that cannot fit even without geometry produce an error.

## Power grid, data centre and city

`energy/energy-network.ts` continues the export lines of a generating facility. It starts where the
paths in the manifest's `energyFlow` end, so a facility without them has no network. `PowerGrid`
builds the switching station and the towns, `DataCentre` ten computer halls. Both consist of
instanced boxes and cylinders, with one draw call per shape and material.

- They are illustrative and not part of the facility. They have no part data, cannot be picked and do
  not count as loaded parts. Diagnostics includes their memory.
- `PowerLine` moves markers along the conductors. Their size grows with the power on that line.
  `Lamps` lights windows and racks in proportion to the supply. Fans turn with the data centre's load.
- When just one site is visible, the shadow map covers that inventory to keep shadows sharp.
- `features/explorer/energy-balance.ts` calculates the power without any 3D code. The plant's panel
  emits every step of its clock (`advanced`), so all connected sites show the same moment.

In the demo, `streaming/combined-source.ts` loads both manifests, checks the reciprocal
station and intake links and validates each revision. One streamer schedules both sets of
chunks. Every descriptor keeps a route to its own publication, including children requested
later. The translated instances and assemblies keep their original IDs. A weak set identifies
city hits without retaining evicted objects. Leaving the shared explorer releases the viewer
because a single cached scene revision cannot validate both publications.

Harbor City sits at (1649, 0, −196) metres in the station world. This places its intake at
(819, 8, −91), in line with the eastern switchyard connection. The same translation applies
to world matrices, bounds, previews, camera targets and feeder lights. The combined overview
uses the detailed city in place of the miniature skyline. Roads, the river and towers stay
visible at L2. L3 adds smaller architectural details and L4 adds fasteners.

`camera/facility-panorama.ts` fits the two sites and grid above the controls. Both site
cameras retain their published directions for close-ups. The tree follows the owner in the
URL. Its site selector and the network panel share a single viewer and simulation clock.

The intake publishes 18 paths in feeder order. `CityFeeders` lights them in proportion to
district loads. The plant's extra modules have a separate set of violet `EnergyTrails` that
show only while reserve is in use. These overlays share the viewer's render lifecycle.
Reduced motion keeps the markers still. Disposal removes all routes, lamps and network
geometry. Their GPU buffers are included in diagnostics.

## Performance

- **Drawing:** `combined-mesh.ts` draws all parts of a chunk with one command, and `box-mesh.ts` the
  boxes of all chunks with another one. The browser extension `WEBGL_multi_draw` does this. Without it,
  a loop draws the same picture. Three.js prepares its state, then the mesh sends the real command.
  `instance-table.ts` keeps the matrix and the surface of every part in a texture for the shaders. An
  update of Three.js that changes the shaders it extends stops with an error instead of a wrong picture.
- **Finding objects:** the pointer's ray is first compared with the bounds of each batch. Triangles are
  examined only in batches that can contain the closest hit.
- **Resolution:** if frames take longer than 25 ms, the picture has fewer pixels while the camera moves.
  It is always sharp when the camera stops.
- **Fasteners:** threads and other small details are drawn only while at least one part of a batch is
  60 pixels large. Other batches use a simpler geometry with about 30 times fewer triangles per bolt.
- **Shadows:** level L4 fasteners receive shadows and cast none. Adding or removing only those
  details reuses the shadow map. A change to a caster, a proxy box or a root group still updates it.
  An L2 chunk skips the shadow pass only when its shadow cannot reach the view. The check follows
  the light direction down to the bottom of the facility and allows for filtering and normal bias.
  Camera motion alone refreshes the map only when a previously omitted shadow can enter the view.
- **No workers:** the 182 generated shapes of the station take 61 ms together and at most 8 ms each, so
  creating them does not interrupt the camera.

"Diagnostics" above the 3D view shows frame times, draw calls and the estimated graphics memory. The
estimate includes both geometries of each fastener batch, even before the detailed one is drawn.

## Navigation

| Input                        | Effect                                                       |
| ---------------------------- | ------------------------------------------------------------ |
| Left drag, right drag, wheel | Orbit, pan, zoom                                             |
| Click, double click          | Pin a part, move the camera to it                            |
| F, Home, Escape              | Focus the pinned part, return to the overview, clear the pin |

Frames are drawn only when something changes. Code that changes the scene calls
`contentChanged()` or `requestRender()`. A cached resource is released through its lease and disposed
with the last one.

A movement is drawn until each step is invisible at the current distance. The controls themselves
stop reporting steps below 1 mm, which is several pixels close to a bolt.

## Marking parts

- **Hover** draws a transparent tint over the part, so its own colour stays visible.
- **Selection** draws a lit amber surface instead. It has the same colour on every part and keeps the
  shape readable.
- An assembly that is not loaded completely gets an outline of its bounds.

Both lie slightly in front of the original. The offset is constant, because one that grows with the
slope would pull steep inner faces through the surface in front of them.

## Component preview

`definition-preview.ts` draws one component in the catalogue with the same engine, geometry and
materials. It has its own graphics context, which is released when the details are closed. The 3D code
is loaded only when details are opened for the first time.

- A new component clears the previous one at once, so the picture never belongs to another name.
- A new material changes only the appearance. It does not load the geometry again or turn it back.
