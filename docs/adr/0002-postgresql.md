# ADR 0002 · Separate database initialization from application access

Accepted in P01-C02.

A reproducible facility needs schema migrations and data imports. Normal
browsing requires read-only access to the resulting engineering tables.

Use PostgreSQL as the authoritative domain store. Run versioned Flyway
migrations with separate credentials during initialization. Start the
application with runtime credentials after initialization succeeds. Keep the
database internal and preserve its volume across ordinary shutdowns.

Readiness includes database connectivity. Liveness stays independent of it.
Check initial and repeated migration against PostgreSQL 19 as schemas evolve.
The bootstrap test covers a test-only migration. Domain tables and seed data
arrive in later bundles.
