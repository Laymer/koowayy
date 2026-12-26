import { Box3, Vector3 } from 'three';
import { chamferedHexagon, threadedShank } from './hardware';
import { expectClosed, expectSoundMesh, volumeMm3 } from './testing';

const sizeOf = (geometry: ReturnType<typeof chamferedHexagon>) => {
  geometry.computeBoundingBox();
  return (geometry.boundingBox ?? new Box3()).getSize(new Vector3()).toArray();
};
const prismArea = (Math.sqrt(3) / 2) * 24 ** 2;

describe('chamferedHexagon', () => {
  it.each([
    ['bolt head', {}, prismArea * 10],
    ['nut', { bore: 16, chamferBottom: true }, (prismArea - Math.PI * 64) * 10],
  ])('cuts the corners of a %s without changing its size', (_name, options, fullVolume) => {
    const geometry = chamferedHexagon(24, 10, options);
    expectSoundMesh(geometry);
    expectClosed(geometry);
    [48 / Math.sqrt(3), 10, 24].forEach((value, axis) => {
      expect(sizeOf(geometry)[axis]).toBeCloseTo(value, 4);
    });
    const volume = volumeMm3(geometry) / 1e9;
    expect(volume).toBeLessThan(fullVolume);
    expect(volume).toBeGreaterThan(fullVolume * 0.95);
  });

  it('stays valid for a very flat head', () => {
    const geometry = chamferedHexagon(24, 1, { chamferBottom: true });
    expectSoundMesh(geometry);
    expectClosed(geometry);
  });
});

describe('threadedShank', () => {
  const thread = { diameter: 16, pitch: 2, threadLength: 44 };
  const triangles = (geometry: ReturnType<typeof threadedShank>) =>
    (geometry.getIndex()?.count ?? 0) / 3;

  it.each([44, 70])('cuts grooves over %d mm of a 70 mm shank', (threadLength) => {
    const geometry = threadedShank({ ...thread, threadLength }, -70, 0, 4);
    expectSoundMesh(geometry);
    expectClosed(geometry);
    [16, 70, 16].forEach((value, axis) => {
      expect(sizeOf(geometry)[axis]).toBeCloseTo(value, 4);
    });
  });

  it('is smooth at lower detail and for long threads', () => {
    expect(triangles(threadedShank(thread, -70, 0, 3))).toBeLessThan(100);
    const rod = threadedShank({ ...thread, threadLength: 1000 }, 0, 1000, 4);
    expect(triangles(rod)).toBeLessThan(100);
    expect(triangles(threadedShank(thread, -70, 0, 4))).toBeGreaterThan(1000);
  });
});
