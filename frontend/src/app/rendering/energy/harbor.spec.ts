import { Group, InstancedMesh, LineSegments, Matrix4, Points, Vector3 } from 'three';
import { EnergyMaterials } from './energy-materials';
import { EnergyNetwork, NO_FLOW } from './energy-network';
import { CityFeeders, Harbor } from './harbor';

const FLOW = { ...NO_FLOW, exported: 1, city: 0.25, cityLoad: 0.5 };
const PATH = [
  [-830, 8, 105],
  [-830, 3, 36],
  [50, 3, 36],
];
const HOUSE = [100, 100, 16, 15, 29];

describe('Harbor City', () => {
  it('meters each feeder separately and keeps static lights when motion is reduced', () => {
    const group = new Group();
    const feeders = new CityFeeders(group, { paths: [PATH, PATH], windows: [...PATH, [1, 2, 3]] });
    const dots = group.children.filter((c): c is Points => c instanceof Points);
    const windows = group.children.find((c): c is InstancedMesh => c instanceof InstancedMesh);
    expect(feeders.bytes).toBeGreaterThan(0);
    expect(feeders.update(0, true)).toBe(false);
    feeders.setFlow({ ...FLOW, cityFeeders: [0, 1] });
    expect(windows?.count).toBe(2);
    expect(dots.map((d) => d.visible)).toEqual([false, true]);
    const positions = dots[1]?.geometry.getAttribute('position');
    expect(feeders.update(10, true)).toBe(true);
    const at = positions?.getZ(0);
    expect(feeders.update(100, false)).toBe(false);
    expect(positions?.getZ(0)).toEqual(at);
    feeders.setFlow(FLOW);
    expect(feeders.update(120, true)).toBe(true);
    expect(positions?.getZ(0)).not.toEqual(at);
    expect(dots.every((d) => d.visible)).toBe(true);
    feeders.setFlow(NO_FLOW);
    expect(windows?.visible).toBe(false);
    expect(feeders.update(200, true)).toBe(false);
    const disposed = vi.fn();
    windows?.geometry.addEventListener('dispose', disposed);
    feeders.dispose();
    expect(disposed).toHaveBeenCalledOnce();
    expect(group.children).toHaveLength(0);
  });

  it('joins the yard and the full-size intake, lighting only the translated city', () => {
    const group = new Group();
    const grid = { paths: [PATH], windows: [[100, 8, 120]] };
    const feeders = new CityFeeders(group, grid, [1649, 0, -196]);
    expect(feeders.intake).toEqual([819, 8, -91]);
    expect(grid.paths[0]?.[0]).toEqual([-830, 8, 105]);
    const metadata = { paths: [[[209, 18, -10]], [[209, 18, 52]]], skyline: [HOUSE] };
    const network = EnergyNetwork.create(group, metadata, feeders.intake);
    if (!network) throw new Error('Missing grid');
    const flow = { ...FLOW, cityLoad: 1 };
    feeders.setFlow(flow);
    network.setFlow(flow);
    network.update(16, false);
    feeders.update(16, false);
    const windows = group.children.find((c): c is InstancedMesh => c instanceof InstancedMesh);
    const matrix = new Matrix4();
    windows?.getMatrixAt(0, matrix);
    expect(new Vector3().setFromMatrixPosition(matrix).toArray()).toEqual([1749, 8, -76]);
    expect(windows?.visible).toBe(true);
    group.updateMatrixWorld();
    const segments: LineSegments[] = [];
    group.traverseVisible((child) => {
      if (child instanceof LineSegments) segments.push(child as LineSegments);
    });
    const endpoints = segments.map((line) => {
      const positions = line.geometry.getAttribute('position');
      return [0, positions.count - 1].map((index) =>
        line.localToWorld(new Vector3().fromBufferAttribute(positions, index)).toArray(),
      );
    });
    expect(endpoints).toContainEqual([
      [325, 12, -23],
      [819, 8, -91],
    ]);
    expect(endpoints).toContainEqual([
      [819, 8, -91],
      [1699, 3, -160],
    ]);
    expect(network.boundsOf('city').max.x).toBe(821);
    const bytes = network.bytes;
    const released = vi.fn();
    for (const line of segments) line.geometry.addEventListener('dispose', released);
    network.dispose();
    // A linked site needs neither the old miniature nor its lamps, even when supplied a skyline.
    const empty = EnergyNetwork.create(group, { ...metadata, skyline: [] }, feeders.intake);
    expect(empty?.bytes).toBe(bytes);
    empty?.dispose();
    const disconnected = EnergyNetwork.create(group, metadata, null);
    expect(disconnected?.boundsOf('city')).toEqual(disconnected?.boundsOf('grid'));
    disconnected?.dispose();
    feeders.dispose();
    expect(released).toHaveBeenCalledTimes(segments.length);
    expect(group.children).toHaveLength(0);
  });

  it('ignores malformed and impossibly large geometry before allocating markers', () => {
    const group = new Group();
    for (const grid of [{}, { paths: [null, [...PATH, [1e30, 0, 1]]], windows: [[], null] }]) {
      const feeder = new CityFeeders(group, grid);
      expect(feeder.bytes).toBe(0);
      feeder.dispose();
    }
    const m = new EnergyMaterials();
    const reference = new Harbor(group, m, [HOUSE]);
    const bytes = reference.bytes;
    reference.dispose();
    const harbor = new Harbor(group, m, [HOUSE, null, [1, 2], [0, 0, 1e30, 1, 1]]);
    expect(harbor.bytes).toBe(bytes);
    harbor.setFlow(NO_FLOW);
    harbor.update(16);
    harbor.dispose();
    expect(group.children).toHaveLength(0);
    m.dispose();
  });

  it('only adds the city branch to grids with the city skyline, and releases it on unload', () => {
    const container = new Group();
    const paths = [PATH];
    const simple = EnergyNetwork.create(container, { paths });
    expect(simple?.boundsOf('city')).toEqual(simple?.boundsOf('grid'));
    const network = EnergyNetwork.create(container, {
      paths,
      skyline: [HOUSE, [10, 0, 430, 32, 32], [50, 0, 54, 32, 32], [90, 0, 100, 32, 32]],
    });
    if (!network || !simple) throw new Error('Missing grid');
    expect(network.bytes).toBeGreaterThan(simple.bytes);
    expect(network.boundsOf('city').min.x).toBeGreaterThan(network.boundsOf('grid').max.x);
    network.setFlow(FLOW);
    expect(network.update(16, true)).toBe(true);
    expect(network.update(32, false)).toBe(false);
    network.setFlow(NO_FLOW);
    expect(network.update(48, true)).toBe(false);
    network.dispose();
    simple.dispose();
    expect(container.children).toHaveLength(0);
  });
});
