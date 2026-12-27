# Mátra delivery measurements

On 27 December 2026 the linked plant had 182,933 parts and 529 chunks.
Opening the first level of its assembly tree improved about **36×**.
For a synthetic mix of one request per row in the benchmark, the sum of
median latencies improved **8.89×**. The mix weights all 17 routes equally.
Actual page loads overlap requests, reuse cached files and render frames.
These measurements do not establish an overall application speedup.

## Observations

[All four runs](requests.csv) include byte counts, latency and throughput.
The table averages the two medians per deployment, in milliseconds.

| Request | City | Combined | Speedup |
| --- | ---: | ---: | ---: |
| First-level assemblies | 49.310 | 1.370 | 35.99× |
| Three.js | 17.165 | 0.555 | 30.93× |
| Facilities | 10.550 | 0.705 | 14.96× |
| Chunk with the most instances | 4.045 | 0.655 | 6.18× |
| Manifest | 1.375 | 0.640 | 2.15× |
| Materials | 0.695 | 0.715 | 0.97× |
| Sum across 17 requests | 110.755 | 12.465 | 8.89× |

The 1,000× target for the mix would require 0.111 ms total. A loopback
worker serving the same byte counts as the combined deployment took
3.38 ms summed across the same requests, over 30 times that target.
It performs no authentication, database queries or compression. Even the
fastest improving route would need 0.049 ms against a measured 0.19 ms
loopback reference. These are empirical comparisons on this client and
transport. They cannot rule out different hardware, fewer requests or a
different protocol. Several small reads showed little change, and two
runs cannot distinguish small differences from noise.

## Reproduction

Use two isolated Compose projects with the default three-site demo.
The city build used `cc85684` from #84. The combined build included that
application plus #61, #62, #64, #82 and the repaired #57. The results
cover the combination rather than isolating any one change.
The following Git tree IDs identify the tested application sources.

| Source | City | Combined |
| --- | --- | --- |
| backend/src/main | `f7adff9f33863ca2ea37b7b1bd252b17ba3f261a` | `b0fbd160541b1432396356ba9bc7a0a06a13f8bc` |
| frontend/src | `f8f7bc164a3a580a4fe3bb6c0b41a93ba5fda14d` | `7eda9de7790e9fecd1f2c0ad5aedd6054154a335` |
| infrastructure/docker | `2849712f8b55e27f164c848c5dbc0fe7a8ae5738` | `93e230919a54a7b8841601547dc529bb8762faa5` |

Node 24.19.0 ran on a Ryzen 9 9950X3D host. Docker reported 32 logical
CPUs and 31 GiB RAM. Both sites were already running and had served scene
reads. Use the same [request benchmark](../../../e2e/request-limits.mjs)
for both. Set `E2E_PASSWORD` in the environment for a disposable viewer
and set `CITY_URL` and `COMBINED_URL` to the local origins.

```bash
for origin in "$CITY_URL" "$COMBINED_URL" "$COMBINED_URL" "$CITY_URL"; do
  BENCH_PLANT=MNP-001 E2E_BASE_URL="$origin" node e2e/request-limits.mjs
done
```

Each route gets 100 warm-up pairs followed by 300 timed pairs alternating
the application and the loopback reference. A separate throughput pass
uses 32 connections and includes the time to finish in-flight requests.
To reproduce the mix, sum the 17 median_ms entries for each run. Divide
the sum of the two city totals by the sum of the two combined totals.
