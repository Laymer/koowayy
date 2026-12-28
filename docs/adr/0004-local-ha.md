# ADR 0004 · Replicate the local viewer and isolate session writes

Proposed in P11-C04 and P11-F04.

The single-process session store makes a valid session disappear during a
restart. Affinity cannot preserve the session when a worker disappears. An
unavailable identity store must also be distinguishable from expired access.

Offer a separate [multi-worker deployment](../ha.md). Place one application
and one PostgreSQL instance on each of three workers. Send requests through
a control-plane HAProxy listener and the application Service without sticky
routing. Keep loopback reachable across empty application endpoint sets.
The gateway never retries a request. All local users share its source address
for sign-in limiting.

Keep the engineering role read-only. Use a second pool with restricted access
to a private schema for Spring Session and login attempts. Store the account
revision as the security context and reload enabled viewer privileges at use.
Commit synchronously on the primary and at least one standby. Use CloudNativePG
failover quorum and primary isolation. Sacrifice availability when replication
cannot meet the write guarantee. Keep liveness independent of the database.
Discard active sessions and throttle history on disaster recovery.

This costs three database volumes, additional connections and replication
latency. One Docker host, its control plane and the listener remain common
failure points. Compose and singleton kind retain their original session
lifetime. Their restart test requires explicit authentication.
