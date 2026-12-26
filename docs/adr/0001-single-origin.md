# ADR 0001 · Serve the browser application and API from one origin

Accepted in P01-C02.

The browser needs access to a generic application shell before sign-in.
Engineering data and model files require authenticated access.

Spring Boot serves the Angular build alongside the versioned API.
Angular's development proxy preserves the same browser origin during local
development. This allows session cookies and CSRF protection to work without
cross-origin credential sharing.

Direct navigation to a client route must load the shell. API, model and
management requests must retain their own access controls and response types.
Exercise both deep links and anonymous access denial in integration checks.
