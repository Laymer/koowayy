import {
  Box3,
  BoxGeometry,
  DynamicDrawUsage,
  Frustum,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Vector3,
} from 'three';
import { EnergyMaterials } from './energy-materials';
import { Lamps } from './lamps';
import { FEEDER_Z, YARD_END } from './power-grid';
import { PowerLine } from './power-line';
import { Point, StructureBuilder } from './structure-builder';
import { breaker, conductors, gantry, tower, transformer } from './transmission';

const ENTRY = 254;
const SPINE_HEIGHT = 15;
const FIRST_HALL = 304;
const HALL_STEP = 35;
const HALLS_PER_ROW = 5;
const HALL: Point = [29, 11, 52];
const ROW_Z = 35;
const RACK_COLOR = 0x59c8ff;
const QUARTER_TURN = new Matrix4().makeRotationY(Math.PI / 2);
/** Turns of a fan per second at full load. */
const FAN_SPEED = 1.6;

/** Ten computer halls with their own substation. Shares its origin with the power grid. */
export class DataCentre {
  readonly bounds = new Box3(new Vector3(YARD_END, 0, -68), new Vector3(470, 30, 84));
  private readonly structures = new StructureBuilder();
  private readonly feeders: PowerLine;
  private readonly branches: PowerLine;
  private readonly racks: Lamps;
  private readonly fans: InstancedMesh<BoxGeometry, MeshStandardMaterial>;
  private readonly fanPositions: Vector3[] = [];
  private readonly blade = new Matrix4();
  private angle = 0;
  private load = 0;

  constructor(group: Group, m: EnergyMaterials) {
    const { structures: s } = this;
    s.box(m.concrete, [359, -0.6, 8], [222, 0.6, 152]);

    const feeders = FEEDER_Z.map((z): Point[] => {
      const towers: Point[] = [
        [YARD_END + 30, 0, z],
        [YARD_END + 68, 0, z],
      ];
      for (const at of towers) tower(s, m, at, 'x');
      gantry(s, m, [ENTRY, 18, z], 'x');
      breaker(s, m, [262, 0, z], 'x');
      transformer(s, m, [274, 0, z]);
      for (const phase of [-3, 0, 3]) {
        s.strut(m.conductor, [ENTRY, 18, z + phase], [266, SPINE_HEIGHT, z + phase], 0.24);
        s.strut(m.conductor, [266, SPINE_HEIGHT, z + phase], [280, SPINE_HEIGHT, 0], 0.24);
      }
      return [
        [95, 12, z],
        [128, 12, z],
        ...conductors(
          s,
          m,
          [
            { at: [YARD_END - 6, 18, z], arms: null },
            ...towers.map((at) => ({ at, arms: 'x' as const })),
            { at: [ENTRY, 18, z], arms: null },
          ],
          'x',
        ),
        [266, SPINE_HEIGHT, z],
        [280, SPINE_HEIGHT, 0],
        [FIRST_HALL + (HALLS_PER_ROW - 1) * HALL_STEP, SPINE_HEIGHT, 0],
      ];
    });

    // Busbar bridge between the two rows of halls.
    const end = FIRST_HALL + (HALLS_PER_ROW - 1) * HALL_STEP;
    for (const phase of [-1, 0, 1])
      s.strut(m.conductor, [280, SPINE_HEIGHT, phase], [end, SPINE_HEIGHT, phase], 0.34);
    for (let x = 282; x <= end + 1; x += 17.5) {
      for (const side of [-1, 1]) s.strut(m.steel, [x, 0, side * 2.2], [x, 14, side * 2.2], 0.45);
      s.box(m.steel, [x, 13.8, 0], [0.6, 0.5, 5.4]);
    }

    const racks: { at: Point; size: Point }[] = [];
    const branches: Point[][] = [];
    for (let column = 0; column < HALLS_PER_ROW; column++) {
      for (const row of [-1, 1] as const) {
        const x = FIRST_HALL + column * HALL_STEP;
        branches.push(this.hall(m, x, row, racks));
      }
    }
    // Emergency generators behind the halls, tanks and an office in front.
    for (let i = 0; i < 14; i++) {
      const x = 296 + i * 11.6;
      s.box(m.equipment, [x, 0, 71], [8.4, 3.4, 3.6]);
      s.cylinder(m.steel, [x + 2.8, 3.4, 71], 0.7, 2.6);
    }
    for (const z of [-54, -42, 42, 54]) s.cylinder(m.hall, [264, 0, z], 9, 9);
    s.box(m.building, [264, 0, 73], [24, 9, 13]);
    s.box(m.dark, [264, 5.2, 79.55], [22, 1.8, 0.1]);
    s.box(m.dark, [264, 1.8, 79.55], [22, 1.8, 0.1]);

    s.build(group);
    this.racks = new Lamps(group, racks, RACK_COLOR);
    this.fans = new InstancedMesh(
      new BoxGeometry(3.3, 0.12, 0.5),
      m.steel,
      this.fanPositions.length * 2,
    );
    this.fans.instanceMatrix.setUsage(DynamicDrawUsage);
    this.turnFans();
    this.fans.computeBoundingSphere();
    group.add(this.fans);
    this.fans.updateWorldMatrix(true, false);
    this.feeders = new PowerLine(group, feeders);
    this.branches = new PowerLine(group, branches);
  }

  /**
   * @param share power in relation to the plant's capacity
   * @param load power in relation to the data centre's own maximum
   */
  setPower(share: number, load: number): boolean {
    const previous = this.load;
    this.load = Math.max(0, Math.min(1, load));
    const feeders = this.feeders.setPower(share);
    const branches = this.branches.setPower(share / 2);
    this.racks.setShare(this.load);
    return previous !== this.load || feeders || branches;
  }

  update(elapsedMs: number, view?: Frustum): boolean {
    const feeders = this.feeders.update(elapsedMs, view);
    const branches = this.branches.update(elapsedMs, view);
    if (!this.load || (view && !view.intersectsObject(this.fans))) return feeders || branches;
    if (!elapsedMs) return true;
    this.angle += (Math.min(100, elapsedMs) / 1000) * FAN_SPEED * this.load * Math.PI * 2;
    this.turnFans();
    return true;
  }

  get bytes(): number {
    const { structures, racks, feeders, branches, fans } = this;
    return [structures, racks, feeders, branches].reduce(
      (sum, { bytes }) => sum + bytes,
      fans.instanceMatrix.array.byteLength,
    );
  }

  dispose(): void {
    for (const item of [this.structures, this.racks, this.feeders, this.branches]) item.dispose();
    this.fans.removeFromParent();
    this.fans.geometry.dispose();
    this.fans.dispose();
  }

  /** Builds one hall and returns the route of its power from the bridge to the roof. */
  private hall(
    m: EnergyMaterials,
    x: number,
    row: -1 | 1,
    racks: { at: Point; size: Point }[],
  ): Point[] {
    const { structures: s } = this;
    const [width, height, depth] = HALL;
    const z = row * ROW_Z;
    s.box(m.hall, [x, 0, z], HALL);
    s.box(m.dark, [x, height, z], [width - 1, 0.35, depth - 1]);
    // Glazed fronts and sides, so that the racks behind them are visible.
    const front = z + depth / 2;
    s.box(m.dark, [x, 1.4, front + 0.03], [width - 3, 7.6, 0.1]);
    s.box(m.dark, [x + width / 2 + 0.03, 1.4, z], [0.1, 7.6, depth - 4]);
    for (let level = 0; level < 4; level++) {
      const y = 2.5 + level * 1.8;
      for (let i = 0; i < 12; i++)
        racks.push({ at: [x + (i - 5.5) * 2.1, y, front + 0.12], size: [1.5, 0.55, 0.1] });
      for (let i = 0; i < 20; i++)
        racks.push({
          at: [x + width / 2 + 0.12, y, z + (i - 9.5) * 2.35],
          size: [0.1, 0.55, 1.6],
        });
    }
    // Coolers on the roof, each with a fan.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 6; i++) {
        const at: Point = [x + side * 6.4, height + 0.35, z + (i - 2.5) * 7.6];
        s.box(m.equipment, at, [6.4, 2.1, 5.2]);
        s.cylinder(m.dark, [at[0], at[1] + 2.1, at[2]], 4, 0.35);
        this.fanPositions.push(new Vector3(at[0], at[1] + 2.6, at[2]));
      }
    }
    const inner = row * (ROW_Z - depth / 2);
    s.box(m.tank, [x, height + 0.3, inner + row * 2.4], [3.4, 2, 3]);
    const drop: Point = [x, height + 2.3, inner + row * 2.4];
    s.strut(m.conductor, [x, SPINE_HEIGHT, 0], drop, 0.3);
    return [[x, SPINE_HEIGHT, 0], drop, [x, height + 2.3, z]];
  }

  private turnFans(): void {
    this.fanPositions.forEach((position, i) => {
      // Neighbours start at different angles. Each pair shares a hub.
      this.blade.makeRotationY(this.angle + i * 0.7).setPosition(position);
      this.fans.setMatrixAt(i * 2, this.blade);
      this.fans.setMatrixAt(i * 2 + 1, this.blade.multiply(QUARTER_TURN));
    });
    this.fans.instanceMatrix.needsUpdate = true;
  }
}
