# CITY-10 · Mátra and Harbor City

[Facility list](../../../frontend/docs/guide/facilities.png) ·
[Shared overview](../../../frontend/docs/guide/matra-harbor.png) ·
[Renderer details](../../../frontend/docs/rendering.md#power-grid-data-centre-and-city)

The integration started at `5129c01`, with the local P11-F03 viewer
(`333f426`) and merged delivery and model changes (`15ea18c`). It includes
the subsequent handoff on `56ac46b`. The tested code is
`538d45d51eafcaec2f8052d28abd2eb6198a2f72`.

One card opens one world with 12,035 assemblies and 258,906 parts. The
original scene publications remain independently revisioned. The renderer
validates each owner and the reciprocal station and city links. A failed
manifest cancels the other request. Both inventories use metres and the same
geometry cache, four streaming slots and one simulation timer.

## Review and fixes

- At `e3aa6b5` independent review found a resident part from another site could
  receive camera focus via an invalid URL. A site change during startup could
  also lose the camera request. Both failures reproduced before `f8cc3c6`.
  Route tests at `8ad1b54` include those paths, paired and standalone startup,
  a missing WebGL context, the inspector, previews and cleanup.
- At `c2f73c5` the integrated review confirmed the selection guards and
  sibling cancellation in `492a9f4`. A second reviewer found tablet widths
  that still obscured the station and a speculative single-site fetch on
  direct links. Review of `135fd86` confirmed both fixes and the new check
  for one request per manifest on reload.
- The initial demo comparison saw a different still frame after generation
  stopped. A separate capture showed 93 changed pixels on the data centre
  roof. The fans had retained their last angle. The regression test failed
  before `a3b04cd` and passed once the last power update parked the rotors.
  The original byte-for-byte browser comparison remains in place.
- Independent review of `a3b04cd` found that a delayed shutdown could leave
  a tiny nonzero network load after the plant clock stopped. We reproduced
  both the 400 ms and 1,000 ms cases. At `538d45d` the network uses the
  plant clock's exact fraction on the final substep. A separate sweep of
  14,000 duration and fraction combinations found no clock mismatches or
  residual power on shutdown.

## Verification

Run the following from the repository root with dependencies installed in
`frontend`, `contracts` and `e2e`. The browser commands require a disposable
demo with `E2E_BASE_URL`, `KOOWAYY_VIEWER_PASSWORD` and `E2E_PASSWORD` set.

```sh
npm --prefix contracts test
node scripts/compatibility.mjs 56ac46b
npm --prefix e2e run typecheck
npm --prefix frontend run lint
node --test frontend/architecture.test.mjs
npm --prefix frontend run test:ci
scripts/frontend-coverage.sh 56ac46b
python3 -B scripts/frontend-mutations.py
npm --prefix frontend run build
scripts/check-station.sh demo
```

All 1,322 Angular tests in 55 files passed. The comparison with `56ac46b`
covered 497 of 498 changed executable lines and 395 of 401 changed branches.
Both renderer disposal and request cancellation mutations were detected.
The API compatibility check covered migrations and versioned geometry.
The live deployment validated all 18 operations, 1,026 chunks, protected GLB
delivery and error responses. Full traversal verified 182,933 Mátra parts,
75,973 Harbor parts and the separate 10,937 Kőris parts.

All 21 deployed checks passed in 8.2 minutes on the final build without
retries. We checked the shared view at 1440, 1280, 1024, 900 and 390 CSS
pixels wide, including a fresh phone-width visit, opening the tree, switching
to Harbor City and signing out.

The shared overview at 1440 × 900 showed 8,721 parts from 31 chunk requests.
Going from the card to the plant, city and back to the network retained one
canvas and made two manifest requests in total. The browser test picks an
object from each inventory in the panorama and checks the owner URL. A direct
reload checks both manifests once again. Changing facilities, context loss
and sign-out exercise cleanup.

For the host browser pass, run these from `e2e` with `CI=true` and the
reference fonts available to Chromium.

```sh
E2E_PASSWORD='' KOOWAYY_VIEWER_PASSWORD='' ../scripts/browser-check.sh 80 npx playwright test --project=chromium --grep-invert 'integrated/' --trace=off --workers=1
../scripts/browser-check.sh 21 npx playwright test --project=visual --workers=1 --timeout=120000 --trace=off
```

The 80 simulated browser checks passed. The visual pass covered session setup
and all 20 views. Only the Harbor overview reference changed, adding the
station, grid and data centre to its left. The combined panorama is a new
reference. We inspected both and retained the 0.2% threshold. The original
Mátra overview uses the Mátra site selector. Host Chromium with SwiftShader
and reference fonts provided the comparisons. These runs do not establish
hardware performance. The browser ran locally without mounting the checkout
or passing credentials to an external browser container.
