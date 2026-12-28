import assert from 'node:assert/strict';
import test from 'node:test';
import { qualify } from './budgets.mjs';

function control() {
  const hardware = { renderer: 'Test GPU', browser: '161.0' };
  const disposal = { ...hardware, samples: Array.from({ length: 100 }, (_, i) => ({
    code: i % 2 ? 'HBC-001' : 'MNP-001', documents: 1, nodes: 100, heapMiB: 10, backingMiB: 1,
  })) };
  const runs = [disposal];
  for (const [fixture, partCount] of [['stress', 100000], ['stress-million', 1000000]]) {
    for (const peers of [0, 19]) {
      runs.push({ ...hardware, fixture, partCount, viewport: { width: 1920, height: 1080 },
        settings: { peers, repeats: 10, runs: 5, orbitSeconds: 15 },
        results: Array.from({ length: 5 }, () => ({
          cycles: Array.from({ length: 10 }, (_, bolt) =>
            ({ bolt, parts: 25000, gpuMiB: 512, selected: { parts: 24000, gpuMiB: 400 }, hovers: 10, orbitFrames: 900, zoomFrames: 70 })),
          peerCycles: Array(peers).fill(10),
          metrics: {
            'Orbit, frames per second': 30, 'Zoom, frames per second': 30,
            'Overview, ms': 3000, 'Orbit, frame time p95, ms': 33, 'Zoom, frame time p95, ms': 33,
            'Hover latency p95, ms': 50, 'Requests while hovering': 0,
            'Scene requests at once, completed only': 4, 'Draw calls p95': 500, 'Triangles p95': 2000000,
            'Draw calls, single frame with shadows': 1031, 'Triangles, single frame with shadows': 2637192,
            'Graphics memory estimate, MiB': 512,
          },
        })),
      });
    }
  }
  return runs;
}

test('complete independent runs at the published limits', () => {
  assert.deepEqual(qualify(control()).heapMiB, [10, 10, 10, 10]);
});
test('false passes from incomplete, slow, idle, software or leaking runs are rejected', () => {
  for (const breakReport of [
    r => r.pop(), r => r[1].results.pop(), r => r[1].settings.peers++,
    r => r[2].results[0].peerCycles.fill(0), r => r[0].renderer = 'SwiftShader',
    r => r[1].results[4].metrics['Requests while hovering']++,
    r => r[1].results[4].metrics['Triangles p95']++,
    r => r[1].results[4].metrics['Zoom, frame time p95, ms'] = 33.3,
    r => r[1].results[0].cycles[0].parts++, r => r[0].samples[0].backingMiB = null,
    r => r[0].samples.slice(-20).forEach(s => s.heapMiB += 9),
  ]) {
    const reports = control();
    breakReport(reports);
    assert.throws(() => qualify(reports));
  }
});
