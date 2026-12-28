# Local high availability and recovery

P11-C04 and P11-F04 add an optional multi-worker kind installation. The existing
[Compose](operations.md) and [single-node kind](kubernetes.md) deployments keep
their in-process sessions. In those deployments, sign in again after a restart.

This installation tolerates individual worker failures within a single Docker
host. The host, kind control plane, gateway, local persistent volumes and
loopback port remain shared dependencies. Keep it private. Do not expose the port to a network.

## Install

Use Bash, Linux amd64 Docker with BuildKit, kind 0.33.0, kubectl 1.38.0, OpenSSL, curl, GNU core utilities
and Node 24.15+ or 26. The [kind workflow](../.github/workflows/kind.yml)
contains pinned Linux amd64 tools. Allow room for four nodes, three application
replicas, three 12 GiB local claims and an image build. A fresh recovery
rehearsal needs an additional cluster. Keep unrelated installations running.

Choose an unused port, a unique cluster name and a disposable viewer password
of at least 12 characters. Work from the repository root.

```bash
export KOOWAYY_CLUSTER=kw-qa-ha KOOWAYY_PORT=48311 KOOWAYY_FIXTURE=demo
read -rsp 'Viewer password ' KOOWAYY_VIEWER_PASSWORD
export KOOWAYY_VIEWER_PASSWORD
scripts/ha.sh create
scripts/ha.sh deploy
scripts/ha.sh status
export E2E_BASE_URL=http://127.0.0.1:$KOOWAYY_PORT
curl -fsS "$E2E_BASE_URL/actuator/health/readiness"
scripts/check-station.sh demo
```

Install contracts and Playwright as in [operations](operations.md) before the
last command. Use `KOOWAYY_FIXTURE=joint` in a separate cluster for a quick
35-part check. Select a single fixture per cluster. `scripts/ha.sh render`
shows the generated web and initialization resources without credentials.

The [script](../scripts/ha.sh) creates an isolated kubeconfig and checks the
cluster's recorded address. The control plane maps loopback to the gateway's
[NodePort](https://kind.sigs.k8s.io/docs/user/configuration/#nodeport-with-port-mappings)
30950. The [HAProxy gateway](../infrastructure/ha/haproxy.cfg) stays on the
control plane and accepts connections even if all application endpoints go
offline. Its readiness probe checks the gateway listener. Probe the forwarded
application readiness URL separately to check the database and session store.
The gateway routes through the `koowayy` ClusterIP without session affinity.
The application replicas spread across workers within each rollout revision.
Two replicas must remain available during voluntary disruptions.

The gateway opens a fresh upstream connection for each request with a 750 ms
connection deadline and a 10 s server inactivity limit. It never retries a
request. The three web replicas observe the same gateway source address, so
the shared login limit applies across all local browser clients. Client-supplied
forwarding headers do not determine the limit. To upgrade an older direct
NodePort deployment, run `scripts/ha.sh gateway` with its existing cluster
name and port. The script starts the gateway before switching the port.
Allow a brief interruption during that switch.

The operator runs on the control plane so stopping any one worker leaves it
running. The manifest is verified before use. The [operator build](../infrastructure/ha/Operator.Dockerfile)
uses checksum-verified CloudNativePG 1.31.0 source and digest-pinned base
images. The local build includes the x/net update tracked by #97. It runs on
Linux amd64 only and is loaded directly into kind on every node. The
controller and instance manager use the same local image. Prefer an official
patch release after it passes the image and failover gates. To update a
disposable cluster after changing this recipe, run `scripts/ha.sh operator`
and check the database rollout before running another drill.
Gateway, PostgreSQL and node images are pinned by digest. Database and web pods are
distributed across the three workers. Network policies limit database ingress
to the applications, initialization, database peers and operator. Application
egress permits cluster DNS and PostgreSQL. Database clients verify the primary
Service certificate. The web pods receive separate read-only engineering and
session logins. Only the migration Job receives the migrator login and initial
viewer password. Preserve all Secrets. Deploying again does not replace them.

## Diagnose and recover

Use a private temporary kubeconfig to inspect the named cluster.

```bash
(
  set -eu
  umask 077
  export KUBECONFIG="$(mktemp)"
  trap 'rm -f "$KUBECONFIG"' EXIT
  kind get kubeconfig --name "$KOOWAYY_CLUSTER" > "$KUBECONFIG"
  kubectl -n koowayy get cluster,failoverquorum,pods -o wide
  kubectl -n koowayy get events --sort-by=.lastTimestamp
  primary=$(kubectl -n koowayy get cluster koowayy -o jsonpath='{.status.currentPrimary}')
  kubectl -n koowayy exec "$primary" -c postgres -- psql -X -U postgres -d koowayy \
    -c 'SELECT application_name, state, sync_state FROM pg_stat_replication' \
    -c 'SELECT session_private.quorum_ready()'
)
```

Expect one writable primary and two streaming replicas on distinct workers.
[CloudNativePG 1.31](https://cloudnative-pg.io/docs/1.31/replication/) requires
one synchronous standby acknowledgment, retains primary isolation checks and
checks the failover quorum before promotion. The application tests the current
primary and synchronous standby state before accepting requests. If the
quorum disappears, application readiness drops. When the application is
unreachable, the gateway can return 502, 503 or 504 with HTML and no
`Retry-After` header. The web application returns a 503 problem response when
it can process the request but lacks quorum. A deadline expiring during commit
leaves the outcome
uncertain. Inspect state instead of replaying writes. Never force promotion
to recover availability. Restore the missing worker or network first, confirm
there is one primary and wait for replication and application readiness.

Run `scripts/ha.sh deploy` to update a healthy cluster. The migration Job must
complete and the database grants and scenes must pass validation before a new
application version rolls out. For a failed application rollout verify schema
compatibility, then run `scripts/ha.sh rollback`. This restores the previous
image and immutable ConfigMap reference together. Database migrations and
Secrets remain unchanged. After a successful rollback, rerun the live checks.

To rehearse a failed rollout on a disposable installation, run
`QA_DISPOSABLE="$KOOWAYY_CLUSTER" scripts/ha.sh verify-rollback`.
This replaces the candidate image and ConfigMap references with missing names,
checks existing replicas and readiness during the failure, then restores
the exact original revision and verifies both references and database access.
Do not run concurrent updates or other drills on the same cluster.

## Private backup and restore

Pause migrations, provisioning and engineering changes. Use protected storage
outside the checkout. The archive contains engineering data and password hashes.
Keep the originating image in Docker, the matching checkout and the original
viewer password. Only restore trusted archives. Checksums detect corruption
and do not establish trust.

```bash
archive="$(mktemp -d "$HOME/koowayy-ha.XXXXXXXX")/backup"
scripts/ha.sh backup "$archive"
(
  set -e
  export KOOWAYY_CLUSTER=kw-qa-restored KOOWAYY_PORT=48312
  scripts/ha.sh create
  scripts/ha.sh restore "$archive"
  scripts/ha.sh status
)
```

Choose a **new cluster** and the **same fixture and password**. The restore
script refuses to overwrite an existing deployment. It provisions fresh database
credentials, restores the schema and data transactionally and compares all
public table counts and content digests. Session and throttle tables are
restored empty. Before serving, it checks ownership, read-only grants, scene
revisions and replication. Finally it signs in with the original viewer
password, verifies every published scene and signs out. If any step fails,
keep the source intact. Inspect the failed destination privately, correct the
cause and repeat on another fresh cluster. Do not upload backups, browser
sessions, Kubernetes Secrets or raw application logs.

For QA-21, keep the source running. Use the same environment as the source
and install the E2E dependencies. Create an empty destination as above,
omitting the restore step. Run this alternative rehearsal with a **new**
archive path and the empty destination's name and port.

```bash
QA_DISPOSABLE="$KOOWAYY_CLUSTER" node e2e/ha-restore.mjs \
  "$(mktemp -d "$HOME/koowayy-ha.XXXXXXXX")/backup" kw-qa-restored 48312
```

The check signs in before backup, restores into the empty destination,
and requires HTTP 200 on the source and 401 on the destination for that same
session. Cookies stay in memory. The source session is then signed out.

## Teardown

Remove only disposable clusters created for this run. This destroys their
local volumes. Verify names with `kind get clusters` first. Use
`kind delete cluster --name "$KOOWAYY_CLUSTER"` for the selected cluster
and repeat with the recovery cluster name. Unset the viewer password when
finished. Retain private backups only as long as needed.
