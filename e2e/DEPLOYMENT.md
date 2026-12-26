# Compare Compose and kind

`tests/integrated/parity.spec.ts` runs the same Chromium checks against both deployments.

- A linked catalogue component and a linked part open directly and survive a browser refresh.
- A viewer receives the approved impeller model. Its SHA-256 must match the record in
  `assets/approved`. A guest gets a 401 response and the login page.
- Optionally, a viewer returns to the linked part after an application restart.

The tests only read data, sign in and save sessions in `.auth`. They never restart anything.

## Prepare

Use disposable deployments with the **station** fixture. See [operations](../docs/operations.md) for
Compose and [Kubernetes](../docs/kubernetes.md) for kind. Run `npm ci` in `e2e` and
`npx playwright install chromium` once.

Unless a step says otherwise, run the commands below in one Bash terminal from `e2e`. Give each
deployment its own port. The block selects Compose on port 8080. For kind on port 8081, comment out the
first export and uncomment the second.

```bash
export E2E_BASE_URL=http://127.0.0.1:8080
# export E2E_BASE_URL=http://127.0.0.1:8081

parity() {
  npx playwright test --project=chromium --trace=off --workers=1 --timeout=180000 \
    tests/integrated/parity.spec.ts
}
```

Then enter the viewer password of that deployment.

```bash
read -rsp 'Viewer password: ' E2E_PASSWORD && export E2E_PASSWORD
```

For kind, keep the port forward running in another terminal. Start it from the repository root. If your
cluster is not called `koowayy`, export `KOOWAYY_CLUSTER` in both terminals first.

```bash
KOOWAYY_PORT=8081 scripts/kind.sh forward
```

Test one deployment at a time, because all runs in this checkout replace the same `.auth/session.json`.

## Smoke test

```bash
parity
```

| Result               | Meaning                                                                    |
| -------------------- | -------------------------------------------------------------------------- |
| 5 passed, 2 skipped  | Success. The sign-in counts as a test, and the restart checks are skipped  |
| 1 passed, 6 skipped  | Only the sign-in ran. The station fixture is not installed                 |
| 0 passed, 6 skipped  | `E2E_PASSWORD` is missing, so there was no sign-in either                  |

Playwright reports no failure in the last two cases, but neither is a successful run.

## Restart test

1. Save a signed-in visit. Expect 2 passed and 5 skipped.

   ```bash
   E2E_RESTART_STAGE=before parity
   ```

2. Restart the application of the disposable deployment yourself. Follow only the section for the
   deployment you are testing.

   **Compose**

   Find the name of your project with `docker compose ls` and enter it after `project=`. The commands
   refuse to run while it is empty.

   ```bash
   project=
   docker compose -p "${project:?Enter your Compose project name}" port app 8080
   ```

   The address must match `E2E_BASE_URL`. If it does not, you have selected another deployment. If it
   does, restart the application.

   ```bash
   docker compose -p "${project:?Enter your Compose project name}" restart app
   ```

   **kind**

   Restart the Deployment and wait for the new pod.

   ```bash
   context="kind-${KOOWAYY_CLUSTER:-koowayy}"
   kubectl --context "$context" -n koowayy rollout restart deployment/koowayy &&
     kubectl --context "$context" -n koowayy rollout status deployment/koowayy --timeout=300s
   ```

   The port forward stays tied to the old pod. After the rollout has finished, stop it with Ctrl+C in
   its own terminal and start it again from the repository root on the **same port**.

   ```bash
   KOOWAYY_PORT=8081 scripts/kind.sh forward
   ```

3. Wait until the application is ready, then continue the visit. Expect 2 passed and 5 skipped.

   ```bash
   curl -fsS --retry 30 --retry-delay 2 --retry-all-errors --max-time 5 \
     "$E2E_BASE_URL/actuator/health/readiness" &&
     E2E_RESTART_STAGE=after parity
   ```

The second stage expects the old session to be rejected, signs in again and expects to be back at the
linked part. Sessions do not survive a restart, so recovery means signing in again.

- Finish within the session timeout, which is 30 minutes by default. An expired session is rejected as
  well, so the test cannot distinguish it from a restart. Keep the output of the restart command as
  evidence.
- The visit is stored in `.auth/restart-<host>-<port>.json`. A successful second stage deletes it.
  Run the first stage again before repeating the second.
- A tab that stays open during the restart is not covered.

## Clean up

`.auth` is ignored by Git, but contains session cookies. Never publish it. It can also hold saved visits
to other deployments, so do not delete the whole directory.

Clean up after each deployment, before you change `E2E_BASE_URL`, and only when no other integrated
tests are running in this checkout. This removes the shared test session and the saved visit for the
selected origin. Other saved visits remain.

```bash
origin=${E2E_BASE_URL#*://}
rm -f -- .auth/session.json ".auth/restart-${origin//:/-}.json"
unset E2E_PASSWORD E2E_BASE_URL origin project
```

This does not stop or delete either deployment.

## Differences between the environments

Both use the same Dockerfile, PostgreSQL image, station data and in-memory sessions, so the tests have
no special cases. These differences affect how you run them.

| Topic               | Compose                                         | kind                                                                    |
| ------------------- | ----------------------------------------------- | ----------------------------------------------------------------------- |
| Access              | Port published on loopback                      | `kubectl port-forward` to the Service, on loopback                      |
| Application restart | Same container, and the port keeps working      | New pod. **Restart the port forward**, which stays bound to the old pod |
| Readiness           | `up --wait` uses the container's health check   | Probes and `rollout status`. The forward must be running as well        |
| Fixture             | `KOOWAYY_FIXTURE`, `station` by default         | `station`, set in the ConfigMap                                         |
| Viewer password     | Applied whenever `initialize` runs with one     | Only read when the Secret is first created                              |
| Credentials         | Docker volumes                                  | Kubernetes Secrets                                                      |
| Resources           | No limits                                       | 2 CPUs and 1 GiB for the application, so timings are not comparable     |
| File system         | Writable container                              | Read-only, except for `/tmp`                                            |

### Cookies when comparing by hand

Browsers separate cookies by host, not by port. Two deployments on `127.0.0.1` therefore share one
`JSESSIONID` cookie in the same browser profile.

- Opening the second deployment sends it the session ID of the first. It does not know that ID and
  treats you as a guest.
- Signing in to the second deployment replaces the cookie. The first then rejects your requests with a
  401 response, although its own session still exists on the server until it times out or the
  application restarts.
- Signing in to the first again replaces the cookie once more, so the second loses its sign-in.
- Signing out of either deployment deletes the cookie for both.

Use a separate browser profile for each deployment. The tests are not affected by your browser's
cookies, because Playwright uses its own browser contexts.

Record the commit, the date and the result of the three runs for each environment in the pull request.
