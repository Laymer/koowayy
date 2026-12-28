# P11-F03 · Native Windows WebGL measurements

The `before` recordings use `56ac46b4317fd3023c53e43eb0eb6bf2c1f773ea`.
The `after` recordings use `f55ba5ba17356f0736aa295147edcdb206f4a91b`.
Each ran via Docker Compose with a fresh project, separate database, the
demo fixture and identical credentials. The primary Windows display was
2560 × 1440 at 180 Hz. Each run opened a new disposable, headed browser
profile. The renderer field records the browser's own WebGL string. Firefox
reported “GTX 980 … or similar” while Edge and NVIDIA's system tool
identified the RTX 5090. Edge used a 2560 × 1440 viewport via CDP.

## Results

| Firefox at 20 GW | Before | After, system default | After, Animate energy on | Peak demand, animation on |
| --- | ---: | ---: | ---: | ---: |
| Mátra | 9.99 | 9.98 | 180.32 | 180.49 |
| Harbor City | 9.99 | 0 | 180.50 | 180.77 |

These are median WebGL submissions per second over five runs. Reduced motion
remains the default on this machine. Mátra redraws as data centre demand
varies. Harbor City can stay idle with unchanged feeders while the meters
advance. In a separate matched comparison with motion already allowed,
Mátra measured 180.41 FPS before and 180.23 after. The reported 10 Hz
cadence comes from the simulation clock when motion is reduced.

In the five opt-in trials, pooled active frame p95 was at most 7 ms per
phase and site, resident hover p95 at most 15 ms, with zero hover API
requests. The highest estimated graphics memory was 169 MiB.

The separate motion-allowed candidate runs varied more. Two were slower
during higher browser CPU usage. The lowest Mátra powered sample was
109.23 FPS, peak demand 85.32 FPS and orbit 68.15 FPS. Pooled p95 reached
14 ms for navigation and 27 ms for hover. Background activity varied and
some earlier trials overlapped local checks. The precise cause of the
variation is unknown. All trials are included, including an offline
baseline window in trial 5 with pointer activity.

Firefox reported no multi-draw support. At 20 GW the first opt-in Mátra
run submitted 1,048 calls and 1,601,808 triangles. Accelerated Edge reached
180.36 FPS with 62 calls. Neither browser needed a static image cache
to reach the target. The full viewport was 2560 × 1440 and the 3D canvas
inside the application was 2288 × 1325.

Run `python summary.py` here for all phases, CPU and GPU samples, memory
and timings. The JSON files store raw intervals and diagnostics. Selected
first-run screenshots show [Mátra before](Firefox-before-default-1-MNP-001.png)
and [after](Firefox-after-override-1-MNP-001.png), [Harbor City before](Firefox-before-default-1-HBC-001-peak.png)
and [after](Firefox-after-override-1-HBC-001-peak.png), and [Kőris before](Firefox-before-default-1-KDH-001.png)
and [after](Firefox-after-override-1-KDH-001.png). A separate [powered data centre](chromium-data-centre.png)
view used Playwright Chromium with SwiftShader on the candidate.

## Repeat a trial

Set `E2E_BASE_URL` to the loopback origin of that checkout's isolated
Compose project, without a trailing slash. Supply `E2E_PASSWORD` for the
disposable viewer. Use native Windows Python 3.13 with Selenium 4.55.0,
psutil 7.2.2 and `nvidia-smi` on PATH. Leave the browser in the foreground.

```powershell
# Against the baseline
python bench.py Firefox before default 1 full
python bench.py Firefox before allow 1 full
python bench.py Edge before default 1 full

# Change E2E_BASE_URL to the candidate
python bench.py Firefox after override 1 full
python bench.py Firefox after allow 1 full
python bench.py Edge after override 1 full
```

For trials 2 through 5 repeat the Firefox commands with the corresponding
trial number. Omit `full` for `allow` in trials 2 through 5 to measure Mátra
only. All other Firefox trials include Harbor City and Kőris. Trial 1
captures PNGs. Kőris has no energy controls.
Each trial writes its JSON in the script directory, overwriting any previous
recording with the same name.

- `default` follows Windows, which requested reduced motion during these tests.
- `override` follows Windows and records `powered` before clicking **Animate
  energy**. It then records `override` and leaves animation on for the remaining
  phases. Compare `powered` to `powered` for the unchanged system preference.
- `allow` sets Firefox's disposable profile preference
  `ui.prefersReducedMotion=0` for a matched comparison with animation enabled.
  No system preferences or graphics flags change.

## Interpretation

The probe counts default-framebuffer WebGL clears, at most one per animation
tick, and records the actual submission intervals in milliseconds. These are
CPU-side frame submissions. The test does not measure monitor presentation
or GPU completion time. `rafHz` is the frequency of the page's animation
callbacks. Idle periods can have a high `rafHz` and no WebGL work. Diagnostics
are sampled separately and may retain older frames, especially on the baseline.

Each powered sample spans two seconds after output reaches 20 GW. The other
windows span 1.3 seconds. The peak condition uses 16:00, Heatwave and 100%
electrification with automatic reserve. Synthetic orbit and zoom follow it.
The hover probe moves onto resident geometry, waits for a tooltip on an
animation tick, then clears it and repeats. It counts API resource entries
during the probe. CPU is browser process-tree CPU seconds per wall second.
The GPU percentage is an end-of-window device-wide sample. Graphics memory
is the viewer's estimate. These are short local measurements with normal
background activity. Aggregate FPS using the median of per-trial rates and
p95 using the nearest rank on pooled intervals or hover latencies.
