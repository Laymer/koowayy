# koowayy frontend

Angular application and, from Phase 4, the Three.js viewer. The specification is
[`FULL_IMPLEMENTATION_PLAN.md`](../FULL_IMPLEMENTATION_PLAN.md).

## Commands

Use the Node.js version in `.node-version`. Node 24.15 or later in the 24.x line also works.

```bash
npm ci
npm start          # http://localhost:4200
npm run lint       # ESLint and Prettier check
node --test architecture.test.mjs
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

`core/auth` keeps the signed-in user in memory. The session itself is an HttpOnly cookie.
A tab with an unconfirmed logout stores only a pending flag in `sessionStorage`, so a reload
cannot silently restore the user. If storage is disabled this guard lasts only until reload. A 401 on any request returns the user to the login page, which destroys
the current page. Engineering data must therefore belong to a page. The only exception is
`FacilityViewers`, which keeps one 3D view and releases it when the session ends.

### Recovery during an outage

The Angular client retries reads under `/api/v1/` on connection failure or HTTP 502, 503 and 504.
Each attempt times out after ten seconds. Three retries wait 250–500 ms, 500–1,000 ms and
1,000–2,000 ms respectively. The client honors a longer `Retry-After` delay up to five seconds.
Beyond that, or after the final attempt, use the displayed retry action. Login, logout and CSRF
token requests run once. If sign-out cannot be confirmed, retry it before leaving the machine.

A session change cancels pending reads. Leaving an incomplete scene destroys the viewer and
cancels outstanding model downloads. A revision conflict uses the viewer's existing reload path.
Run `python3 -B scripts/frontend-mutations.py` from the repository root to verify the tests detect
incorrect reserve dispatch, unsafe request replay, missing chunk cancellation and renderer leaks.

## Structure

| Folder in `src/app` | Contents                                                                                                   |
| ------------------- | ---------------------------------------------------------------------------------------------------------- |
| `core/`             | Application-wide services: errors, configuration, authentication, HTTP and contracts, plus the page layout |
| `features/`         | One lazy-loaded folder per screen                                                                          |
| `rendering/`        | 3D engine, independent of Angular and feature pages                                                        |
| `shared/`           | Presentation reused between features                                                                       |

The [dependency rules](../docs/adr/0003-frontend-dependencies.md) cover type imports,
re-exports and lazy imports as well as direct imports. Folders from plan section 6.4 are
added with the first file that needs them.

Design tokens are in `src/styles/tokens.css`. Components use the tokens instead of raw colours.
Fonts and other assets must be served by the application, never by an external host.

## Guides

- [User guide](docs/user-guide.md) with pictures and a recorded walkthrough
- [Rendering architecture](docs/rendering.md)
- [Performance results](docs/performance.md)
- [Geometry generators](docs/geometry-generators.md)
- [Models and their origin](../assets/README.md)

## Resolved versions

| Package                     | Version                                |
| --------------------------- | -------------------------------------- |
| Angular / Angular CLI       | 22.3.4 / 22.3.2                        |
| TypeScript                  | 6.0.x, the range Angular 22.3 supports |
| Three.js and `@types/three` | 0.188.0 (r188)                         |
| Vitest                      | 5.1.2                                  |
| Playwright                  | 1.66.1                                 |
