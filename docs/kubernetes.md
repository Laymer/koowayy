# Run Koowayy in kind

This local installation uses Docker, Bash, OpenSSL, kind 0.33.0 and kubectl
1.38.0. The [cluster configuration](../infrastructure/kubernetes/cluster.yaml)
pins Kubernetes 1.37.0 by digest. The [installation check](../.github/workflows/kind.yml)
shows Linux amd64 downloads and checksums. Allow several GiB for image
builds, the database and initialization. Run the scripts from the checkout root.

## First installation

Use a fresh cluster. To work alongside another installation, export a unique
`KOOWAYY_CLUSTER` and an unused `KOOWAYY_PORT` in each terminal. The defaults
are `koowayy` and `8080`. Set `KUBECONFIG` to a separate file before creation
if you want to keep your current context unchanged.

```bash
scripts/kind.sh create
read -rs KOOWAYY_VIEWER_PASSWORD
export KOOWAYY_VIEWER_PASSWORD
scripts/kind.sh deploy
unset KOOWAYY_VIEWER_PASSWORD
scripts/kind.sh status
scripts/kind.sh forward
```

Choose a unique viewer password of at least 12 characters. Visit
[Facilities](http://127.0.0.1:8080/plants) and sign in as `viewer`.
The forward runs in the foreground on loopback. Restart it after replacing a
pod. PostgreSQL has an internal headless Service. Keep the application at one
replica because it stores sessions in memory.

The deploy script builds the Compose Dockerfile, tags the image by build
ID, and loads it into kind. It provisions the restricted namespace, Secrets,
ConfigMaps and a PostgreSQL StatefulSet with a 4 GiB claim. PostgreSQL starts
from the same digest and role bootstrap SQL as Compose. A one-shot migration
Job installs Kőris, Mátra and Harbor City together using the `demo` fixture. The script waits for success before applying the
Deployment. Each new application pod also checks for a published scene with
the runtime login. Liveness tests the process and readiness includes the database.

## Updates and diagnosis

Run `scripts/kind.sh deploy` again from the desired checkout. It preserves
credentials and storage, reruns initialization, and waits for the rollout.
The viewer input applies only when creating the Secret. Restrict access to
the cluster, kubeconfig and Docker socket. Anyone who can read Secrets can
obtain the passwords. Never paste Secret objects into reports.

```bash
context="kind-${KOOWAYY_CLUSTER:-koowayy}"
kubectl --context "$context" get nodes
scripts/kind.sh status
kubectl --context "$context" -n koowayy logs job/initialize
kubectl --context "$context" -n koowayy get events --sort-by=.lastTimestamp
scripts/kind.sh logs
```

If initialization fails, inspect the Job and events before retrying. Check
image pulls, available memory, volume binding and the existing credential
set. Restore missing database credentials from a trusted copy. Generating new
Secrets alone cannot change passwords stored inside PostgreSQL.

For a failed application update with an earlier revision available, run
`scripts/kind.sh rollback`. This restores the previous pod template. Confirm
schema compatibility first. The database, ConfigMaps and Secrets stay at
their current versions. Redeploy from the intended checkout to reconcile
the desired configuration.

## Verify persistence and recovery

On a disposable installation, run `scripts/kind.sh verify`. This interrupts
service. It checks for new pod UIDs and calls readiness through the Service
proxy after the application restarts. It checks the database system identifier, plant
IDs, revisions and inventory, then deploys a deliberately unavailable image.
It verifies the healthy replica remains available and rolls back. Afterward
restart the port forward and run the [scene benchmark](scene-benchmark.md).

For a verified database archive, pause deployments and writes. Choose a new
path on protected storage outside the checkout with room for a full dump.
The database volume also needs room for a second copy.

```bash
mkdir -p -m 700 "$HOME/koowayy-backups"
scripts/kind-data.sh "$HOME/koowayy-backups/$(date -u +%Y%m%dT%H%M%SZ).dump"
```

The script restores a custom-format dump into a temporary database on the
same cluster. It compares all public table counts and content digests,
checks ownership, read-only access and scene availability, then drops the
temporary database. It publishes the verified archive with mode 0600.
Backups contain account hashes and engineering data. Secure the cluster
credentials separately. The dump assumes existing roles and excludes
Kubernetes Secrets. Rehearse recovery on an isolated installation with
matching roles before switching any workload to a restored database.

## Explicit teardown

Deleting a cluster destroys its local volumes. Verify the backup and selected
cluster name first. Stop the forward with Ctrl+C. To remove that cluster,
run the following command separately.

```bash
kind delete cluster --name "${KOOWAYY_CLUSTER:-koowayy}"
```
