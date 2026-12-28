# HTTP contract

[OpenAPI 3.1](openapi.yaml) defines the same-origin API. Run
`npm ci && npm test` from `contracts/` to compare operations with section 8
of the plan, resolve local references, validate schemas and examples and
recompute nested world matrices. CI runs these checks on every PR.

## Session flow

1. GET `/api/v1/auth/csrf` before signing in. The response sets a readable
   `XSRF-TOKEN` cookie. Send its value as `X-XSRF-TOKEN` on POST requests.
2. POST form-encoded username and password to `/api/v1/auth/login`.
   Use the returned User and retain the HttpOnly session cookie.
3. Refresh CSRF after login. On reload, GET `/api/v1/auth/me` to restore state.
4. POST `/api/v1/auth/logout`. Clear local engineering data on logout or
   session expiry. Without a 204 or 401 response, treat the logout as unconfirmed
   and let the user retry it. Fetch a new CSRF token before another login.

Failures use `application/problem+json`. A 401 indicates missing or expired
authentication, or invalid credentials on login. A 403 indicates forbidden
access or an invalid CSRF token. A scene 409 requires a new manifest.

| HTTP status | Stable code | Client action |
| --- | --- | --- |
| 401 | INVALID_CREDENTIALS | Display the generic login error. |
| 401 | AUTHENTICATION_REQUIRED | Clear private data and request sign-in. |
| 403 | INVALID_CSRF_TOKEN | Fetch a fresh token before the next submission. |
| 403 | ACCESS_DENIED | Keep the session and report forbidden access. |
| 429 | LOGIN_THROTTLED | Wait for the Retry-After interval. |
| 503 | SERVICE_UNAVAILABLE | Retry sign-in later. This does not count as a failed password. |

## Check a running station

From `contracts/`, use Node.js 24 or 26 and a provisioned account on a
trusted `station` deployment. The live check needs the installed impeller
to exercise binary delivery. Use HTTPS outside loopback. In Bash, enter
the password at the prompt.

```bash
npm ci
read -rs -p 'Viewer password: ' E2E_PASSWORD
E2E_BASE_URL=http://127.0.0.1:8080 E2E_PASSWORD="$E2E_PASSWORD" npm run test:live
unset E2E_PASSWORD
```

Set `E2E_USERNAME` to override the default `viewer`. The checker reads the
operation paths, media types and schemas from OpenAPI. It signs in, checks
live JSON responses with Ajv, traverses every advertised chunk of the first
plant, checks a model's GLB header and signs out. Cookies remain in memory.
A missing operation, unexpected HTTP status or schema violation fails the run.

On 2026-12-26 the local station passed all 18 operations and 46 scene chunks,
including GLB delivery, HTTP 409 for a mismatched scene revision and HTTP 401
after logout.

## Check compatibility with the base commit

Fetch the base commit and commit your candidate locally. From `contracts/`
with dependencies installed, run the regression tests and compare the two
Git trees. Substitute the exact PR base SHA for `origin/main` in CI.

```sh
node --test ../scripts/compatibility.test.mjs
node ../scripts/compatibility.mjs origin/main
```

The check compares the base with committed `HEAD`. It allows new paths,
methods, named components and optional operation-level query parameters.
Existing operations, server and security settings and referenced definitions
stay fixed. Closed response schemas reject even optional extra fields.
The comparison is conservative and includes descriptions in existing
definitions, array order outside operation parameters and reference names.
Formatting and release metadata may change independently. Cross-review
additions and verify the live implementation separately.

The same check rejects edits, deletions and moves of merged production
migrations and versioned geometry schemas. Add a new version for changes.
