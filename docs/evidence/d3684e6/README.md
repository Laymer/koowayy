# Measurements for d3684e6

[Candidate notes](../../release.md#hardware-measurements) give the hardware,
results and caveats. All files here describe the public synthetic fixtures.

- [station.json](station.json) and [stress.json](stress.json) are the
  unmodified output of the [standard benchmark](../../../e2e/README.md#benchmark-on-graphics-hardware).
  To repeat with the current client, run
  `BENCH_FIXTURE=station node benchmark.mjs report.json` in `e2e` with the documented base URL
  and viewer credential. Use `BENCH_FIXTURE=stress` for the larger plant. Leave the three
  sampling settings unset for the standard five runs.
- [api-stress.json](api-stress.json) is the traversal artifact downloaded
  from [stress CI](https://github.com/Laymer/koowayy/actions/runs/51982452442).
  This measures HTTP delivery separately from browser rendering.

## Repeat-route memory check

[memory-station.json](memory-station.json) and [memory-stress.json](memory-stress.json)
are supplemental, with one context per fixture. Copy
`e2e/benchmark.mjs` to `e2e/repeat.mjs`. In the copy, change the
assembly index in `measure` from `i % children.length` to
`(i % 10) % children.length`. This revisits the same destinations on
passes two and three even when the stress fixture has more than ten
children. Keep all checks for missing samples.

After recording the peak in `measure`, immediately before closing the
context, collect the post-navigation readings with the following code.
Include `post` alongside `metrics` and `cycles` in the return value.

```js
await viewCanvas(page).evaluate((element) => {
  window.__lost = false;
  element.addEventListener('webglcontextlost', () => (window.__lost = true), { once: true });
});
await page.getByRole('link', { name: 'Catalogue', exact: true }).first().click();
await page.getByRole('heading', { name: 'Catalogue', exact: true }).waitFor();
await page.waitForFunction(
  () => window.__lost && !document.querySelector('canvas'), null, { timeout: 10000 },
);
await page.waitForTimeout(1000);
await cdp.send('HeapProfiler.collectGarbage');
const post = await page.evaluate(() => ({
  lost: window.__lost,
  alive: window.__benchmark.alive,
  canvas: document.querySelectorAll('canvas').length,
}));
post.memory = await cdp.send('Runtime.getHeapUsage');
```

Set the base URL and viewer credential for each deployment before running
its command from `e2e/`.

```sh
BENCH_FIXTURE=station BENCH_RUNS=1 BENCH_REPEATS=30 BENCH_ORBIT_SECONDS=3 node repeat.mjs memory-station.json
BENCH_FIXTURE=stress BENCH_RUNS=1 BENCH_REPEATS=30 BENCH_ORBIT_SECONDS=3 node repeat.mjs memory-stress.json
```

The `post.memory` values use bytes. The per-cycle heap and backing
storage figures use MiB. The WebGL counts track explicit creates and
deletes. Implicit cleanup when the context is lost can leave nonzero
counts even though the canvas has gone.
