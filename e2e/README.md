# Browser tests

Run `npm ci` in `frontend` and `e2e`, and `npx playwright install chromium` first.

| Command                 | Tests                                                           |
| ----------------------- | --------------------------------------------------------------- |
| `npm test`              | Everything in Chromium, with a simulated API and a local server |
| `npm run test:browsers` | Signing in and the catalogue in Firefox and WebKit              |
| `npm run typecheck`     | Types of the tests                                              |

## Against a deployment

Set `E2E_BASE_URL` and `E2E_PASSWORD`. `E2E_USERNAME` is `viewer` by default. This also runs
`tests/integrated`, which uses the real API:

```bash
E2E_BASE_URL=http://127.0.0.1:8080 E2E_PASSWORD=… npm test
```

- The tests find out which fixture is installed. Those for the joint or the station skip themselves on
  the other one, so a complete run needs both.
- All integrated tests share one session, because the server limits sign-ins. It is stored in `.auth`,
  which must not be published. Traces and the HTML report are off, because they would contain the password. Run only one browser at a time against a deployment.

## Conventions

- The simulated API answers with the examples in `contracts/examples` and the scenes in
  `frontend/src/app/rendering/testing`.
- Tests use real pointer and wheel events. `support/scene.ts` calculates where a part is on the page
  without using code of the viewer.
