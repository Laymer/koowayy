import assert from 'node:assert/strict';

function hardware(report) {
  assert.match(report.renderer, /\S/);
  assert.doesNotMatch(report.renderer, /swiftshader|llvmpipe|softpipe|lavapipe|software|basic render/i);
  assert.match(report.browser, /^\d+\./);
}

export function memory(report) {
  hardware(report);
  const { samples } = report;
  assert.equal(samples.length, 100);
  for (const [i, sample] of samples.entries()) {
    assert.equal(sample.code, i % 2 ? 'HBC-001' : 'MNP-001');
    assert.equal(sample.documents, 1);
    for (const key of ['nodes', 'heapMiB', 'backingMiB']) {
      assert(Number.isFinite(sample[key]) && sample[key] > 0, 'Invalid ' + key);
    }
  }
  // Twenty visits per window balance both sites. Skip initial JIT warm-up.
  const result = {};
  for (const [key, tolerance] of Object.entries({ heapMiB: 8, backingMiB: 2, nodes: 10 })) {
    const medians = [20, 40, 60, 80].map(start => {
      const values = samples.slice(start, start + 20).map(s => s[key]).sort((a, b) => a - b);
      return (values[9] + values[10]) / 2;
    });
    result[key] = medians;
    assert(medians[3] - medians[0] <= tolerance, key + ' exceeded retained growth allowance');
  }
  return result;
}

export function timing(report, fixture, peers) {
  hardware(report);
  assert.equal(report.fixture, fixture);
  assert.equal(report.partCount, { stress: 100000, 'stress-million': 1000000 }[fixture]);
  assert.deepEqual(report.viewport, { width: 1920, height: 1080 });
  assert.deepEqual(report.settings, { runs: 5, repeats: 10, orbitSeconds: 15, peers });
  assert.equal(report.results.length, 5);
  for (const { cycles, metrics, peerCycles } of report.results) {
    assert.equal(peerCycles.length, peers);
    assert(peerCycles.every(n => Number.isInteger(n) && n > 0));
    assert.equal(cycles.length, 10);
    assert.equal(new Set(cycles.map(c => c.bolt)).size, 10);
    for (const c of cycles) {
      assert(c.hovers === 10 && c.orbitFrames > 0 && c.zoomFrames > 0);
      for (const point of [c, c.selected]) {
        assert(Number.isInteger(point.parts) && point.parts > 0 && point.parts <= 25000);
        assert(Number.isFinite(point.gpuMiB) && point.gpuMiB > 0 && point.gpuMiB <= 512);
      }
    }
    for (const action of ['Orbit', 'Zoom']) {
      const fps = metrics[action + ', frames per second'];
      assert(Number.isFinite(fps) && fps >= 30, action + ' below 30 FPS');
    }
    for (const [label, limit] of Object.entries({
      'Overview, ms': 3000,
      'Orbit, frame time p95, ms': 33,
      'Zoom, frame time p95, ms': 33,
      'Hover latency p95, ms': 50,
      'Requests while hovering': 0,
      'Scene requests at once, completed only': 4,
      'Draw calls p95': 500,
      'Triangles p95': 2000000,
      'Draw calls, single frame with shadows': 1031,
      'Triangles, single frame with shadows': 2637192,
      'Graphics memory estimate, MiB': 512,
    })) {
      assert(Number.isFinite(metrics[label]) && metrics[label] >= 0 && metrics[label] <= limit,
        label + ' outside budget: ' + metrics[label]);
    }
  }
}

export function qualify(reports) {
  const [disposal, ...series] = reports;
  assert.equal(series.length, 4);
  for (const report of series) {
    assert.equal(report.renderer, disposal.renderer);
    assert.equal(report.browser, disposal.browser);
  }
  for (const fixture of ['stress', 'stress-million']) {
    for (const peers of [0, 19]) {
      const report = series.find(r => r.fixture === fixture && r.settings.peers === peers);
      assert(report, 'Missing ' + fixture + ' with ' + peers + ' peers');
      timing(report, fixture, peers);
    }
  }
  return memory(disposal);
}
