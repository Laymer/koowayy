import {
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  Frustum,
  Matrix4,
  Group,
  InstancedMesh,
  Material,
  Mesh,
  Points,
  Vector3,
} from 'three';
import { EnergyNetwork, NO_FLOW } from './energy-network';
import { hangingLine, PowerLine } from './power-line';

const PATHS = {
  paths: [
    [
      [0, 5, -10],
      [209, 18, -10],
    ],
    [
      [10, 5, -10],
      [209, 18, -10],
    ],
    [
      [0, 5, 52],
      [209, 18, 52],
    ],
  ],
};
const FLOW = { exported: 1, region: 0.75, dataCentre: 0.22, dataCentreLoad: 0.9 };

function setup() {
  const container = new Group();
  const network = EnergyNetwork.create(container, PATHS);
  const [group] = container.children;
  if (!network || !group) throw new Error('Missing network');
  const visiblePoints = () =>
    group.children.filter((child): child is Points => child instanceof Points && child.visible);
  return { container, network, group, visiblePoints };
}

describe('EnergyNetwork', () => {
  it('needs to know where the export lines end', () => {
    for (const metadata of [null, {}, { paths: 1 }, { paths: [null, [], [[1, 2]], [[1, 2, 'x']]] }])
      expect(EnergyNetwork.create(new Group(), metadata)).toBeNull();
  });

  it('continues both lines of the plant without a gap', () => {
    const { network, group, visiblePoints } = setup();
    expect(group.position.toArray()).toEqual([209, 0, 21]);
    expect(network.boundsOf('grid').min.x).toBe(209);
    expect(network.boundsOf('dataCentre').min.x).toBeGreaterThan(209);
    network.setFlow(FLOW);
    network.update(0, false);
    const starts = visiblePoints().map((points) =>
      new Vector3()
        .fromBufferAttribute(points.geometry.getAttribute('position'), 0)
        .add(group.position)
        .toArray(),
    );
    expect(starts).toContainEqual([209, 18, -10]);
  });

  it('moves only while there is power and animation is allowed', () => {
    const { network, visiblePoints } = setup();
    expect(visiblePoints()).toHaveLength(0);
    expect(network.update(0, true)).toBe(false);
    network.setFlow(FLOW);
    expect(visiblePoints()).toHaveLength(4);
    expect(network.update(100, true)).toBe(true);
    expect(network.update(200, false)).toBe(false);
    network.setFlow({ ...FLOW, dataCentre: 0, dataCentreLoad: 0 });
    expect(visiblePoints()).toHaveLength(2);
    network.setFlow(NO_FLOW);
    expect(visiblePoints()).toHaveLength(0);
    expect(network.update(300, true)).toBe(false);
  });

  it('skips unchanged flow, offscreen animation and static marker and fan uploads', () => {
    const { network, group, visiblePoints } = setup();
    expect(network.setFlow(FLOW)).toBe(true);
    expect(network.setFlow({ ...FLOW })).toBe(false);
    const fans = group.children.find(
      (child): child is InstancedMesh =>
        child instanceof InstancedMesh && child.instanceMatrix.usage === DynamicDrawUsage,
    );
    const versions = () => [
      fans?.instanceMatrix.version,
      ...visiblePoints().map(
        (points) => (points.geometry.getAttribute('position') as BufferAttribute).version,
      ),
    ];
    const view = new Frustum().setFromProjectionMatrix(new Matrix4());
    expect(network.update(100, true, view)).toBe(false);
    expect(versions()).toEqual([1, 0, 0, 0, 0]);
    view.setFromProjectionMatrix(new Matrix4().makeScale(0.001, 0.001, 0.001));
    expect(network.update(200, false, view)).toBe(false);
    expect(versions()).toEqual([1, 1, 1, 1, 1]);
    expect(network.update(300, true, view)).toBe(true);
    expect(versions()).toEqual([2, 2, 2, 2, 2]);
    const first = new Matrix4();
    const second = new Matrix4();
    fans?.getMatrixAt(0, first);
    fans?.getMatrixAt(1, second);
    const angle = 0.1 * 1.6 * FLOW.dataCentreLoad * 2 * Math.PI;
    expect(first.elements[0]).toBeCloseTo(Math.cos(angle));
    expect(second.elements[0]).toBeCloseTo(-Math.sin(angle));
    expect(new Vector3().setFromMatrixPosition(first)).toEqual(
      new Vector3().setFromMatrixPosition(second),
    );
    expect(network.update(400, false, view)).toBe(false);
    expect(versions()).toEqual([2, 2, 2, 2, 2]);
    expect(network.setFlow({ ...FLOW, dataCentre: 0.1 })).toBe(true);
    expect(network.setFlow({ ...FLOW, dataCentre: 0, dataCentreLoad: 0 })).toBe(true);
    expect(network.update(500, true, view)).toBe(true);
    expect(fans?.instanceMatrix.version).toBe(2);
    network.dispose();
  });

  it('lights more windows and racks with more power', () => {
    const { network, group } = setup();
    const lamps = () =>
      group.children
        .filter((child): child is InstancedMesh => child instanceof InstancedMesh && child.visible)
        .reduce((sum, { count }) => sum + count, 0);
    const dark = lamps();
    network.setFlow({ ...FLOW, region: 0.3, dataCentreLoad: 0.3 });
    const dim = lamps();
    network.setFlow(FLOW);
    expect(dim).toBeGreaterThan(dark);
    expect(lamps()).toBeGreaterThan(dim);
    network.setFlow(NO_FLOW);
    expect(lamps()).toBe(dark);
  });

  it('releases every geometry and material', () => {
    const { container, network, group } = setup();
    const resources = new Set<BufferGeometry | Material>();
    group.traverse((object) => {
      if (!(object instanceof Mesh || object instanceof Points) && !('geometry' in object)) return;
      const { geometry, material } = object as Mesh<BufferGeometry, Material>;
      resources.add(geometry).add(material);
    });
    expect(network.bytes).toBeGreaterThan(0);
    const disposed = new Set<unknown>();
    for (const resource of resources) {
      // Both kinds report their release to the renderer with this event.
      (resource as Material).addEventListener('dispose', () => disposed.add(resource));
    }
    network.dispose();
    expect(disposed.size).toBe(resources.size);
    expect(container.children).toHaveLength(0);
  });
});

describe('PowerLine', () => {
  it('moves markers evenly along the whole route, corners included', () => {
    const group = new Group();
    const line = new PowerLine(group, [
      [
        [0, 0, 0],
        [16, 0, 0],
        [16, 0, 16],
      ],
    ]);
    const dots = group.children.find((child): child is Points => child instanceof Points);
    line.setPower(1);
    line.update(0);
    const position = dots?.geometry.getAttribute('position');
    const at = (i: number) => position && [position.getX(i), position.getZ(i)];
    expect([0, 1, 2, 3].map(at)).toEqual([
      [0, 0],
      [8, 0],
      [16, 0],
      [16, 8],
    ]);
    line.update(100);
    expect(position?.getX(0)).toBeCloseTo(1.4);
    expect(position?.getZ(3)).toBeCloseTo(9.4);
    line.dispose();
    expect(group.children).toHaveLength(0);
  });

  it('hangs between supports', () => {
    const line = hangingLine(
      [
        [0, 20, 0],
        [40, 20, 0],
      ],
      2,
      2,
    );
    expect(line).toEqual([
      [0, 20, 0],
      [20, 18, 0],
      [40, 20, 0],
    ]);
  });
});
