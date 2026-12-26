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
   session expiry. Fetch a new CSRF token before another login.

Failures use `application/problem+json`. A 401 indicates missing or expired
authentication, or invalid credentials on login. A 403 indicates forbidden
access or an invalid CSRF token. A scene 409 requires a new manifest.
