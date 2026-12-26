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

`E2E_PORT` changes that port. `E2E_BASE_URL` tests a running deployment instead.

## Structure

| Folder in `src/app` | Contents                                                                                       |
| ------------------- | ---------------------------------------------------------------------------------------------- |
| `core/`             | Application-wide services: errors, configuration, and later authentication, HTTP and contracts |
| `features/`         | One lazy-loaded folder per screen                                                              |
| `rendering/`        | 3D engine. ESLint rejects imports of Angular, `core/` and `features/` here                     |
| `shared/`           | Presentation reused between features                                                           |

Folders from plan section 6.4 are added with the first file that needs them.

Design tokens are in `src/styles/tokens.css`. Components use the tokens instead of raw colours.
Fonts and other assets must be served by the application, never by an external host.

## Resolved versions

| Package                     | Version                                |
| --------------------------- | -------------------------------------- |
| Angular / Angular CLI       | 22.3.4 / 22.3.2                        |
| TypeScript                  | 6.0.x, the range Angular 22.3 supports |
| Three.js and `@types/three` | 0.188.0 (r188)                         |
| Vitest                      | 5.1.2                                  |
| Playwright                  | 1.66.1                                 |
