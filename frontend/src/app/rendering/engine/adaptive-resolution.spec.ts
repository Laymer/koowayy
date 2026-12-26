import { AdaptiveResolution } from './adaptive-resolution';

function run(resolution: AdaptiveResolution, frames: number, intervalMs: number): number {
  for (let i = 0; i < frames; i++) resolution.add(intervalMs);
  return resolution.scale;
}

describe('AdaptiveResolution', () => {
  it('keeps the full resolution on a fast device', () => {
    const resolution = new AdaptiveResolution();
    expect(run(resolution, 1000, 16.7)).toBe(1);
    // A single slow frame, for example while parts are added, changes nothing.
    resolution.add(120);
    expect(run(resolution, 100, 16.7)).toBe(1);
  });

  it('lowers the resolution step by step, down to half', () => {
    const resolution = new AdaptiveResolution();
    expect(run(resolution, 9, 50)).toBe(1);
    expect(run(resolution, 1, 50)).toBe(0.8);
    expect(run(resolution, 10, 50)).toBe(0.65);
    expect(run(resolution, 100, 50)).toBe(0.5);
  });

  it('raises it again once frames are fast', () => {
    const resolution = new AdaptiveResolution();
    run(resolution, 20, 50);
    expect(run(resolution, 60, 16.7)).toBe(0.8);
    expect(run(resolution, 60, 16.7)).toBe(1);
  });

  it('waits longer after a higher resolution turned out to be too slow', () => {
    const resolution = new AdaptiveResolution();
    run(resolution, 10, 50);
    expect(run(resolution, 60, 16.7)).toBe(1);
    expect(run(resolution, 10, 50)).toBe(0.8);
    expect(run(resolution, 119, 16.7)).toBe(0.8);
    expect(run(resolution, 1, 16.7)).toBe(1);
  });
});
