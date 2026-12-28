import { Box3, Frustum, Group, Vector3 } from 'three';
import { EnergyMaterials } from './energy-materials';
import { Lamps } from './lamps';
import { PowerLine } from './power-line';
import { Point, StructureBuilder } from './structure-builder';
import { breaker, conductors, gantry, tower, transformer } from './transmission';

const BUS_HEIGHT = 12;
const BUS_X = 95;
const EDGE = 52;
/** Where the lines to the data centre leave, relative to the end of the plant's lines. */
export const FEEDER_Z = [-12, 12] as const;
export const YARD_END = 146;
const CITY: Point = [112, 0, -190];
const WINDOW_COLOR = 0xffd68a;

/**
 * Switching station that receives the plant's lines, and the towns that it supplies. The origin is
 * the end of the plant's lines on the ground, and the power flows towards +X.
 */
export class PowerGrid {
  readonly bounds = new Box3(new Vector3(0, 0, -245), new Vector3(YARD_END + 4, 50, EDGE + 2));
  private readonly structures = new StructureBuilder();
  private readonly incoming: PowerLine;
  private readonly outgoing: PowerLine;
  private readonly windows: Lamps;

  /** @param lines ends of the plant's lines, relative to the origin */
  constructor(group: Group, materials: EnergyMaterials, lines: readonly Point[]) {
    const { structures: s } = this;
    const m = materials;
    const reach = Math.max(EDGE, ...lines.map(([, , z]) => Math.abs(z) + 14));
    s.box(m.concrete, [93, -0.6, 0], [114, 0.6, reach * 2]);
    const incoming = lines.map((end): Point[] => {
      const [, height, z] = end;
      const portal: Point = [44, height, z];
      gantry(s, m, portal, 'x');
      const route = conductors(
        s,
        m,
        [
          { at: end, arms: null },
          { at: portal, arms: null },
        ],
        'x',
      );
      breaker(s, m, [56, 0, z], 'x');
      transformer(s, m, [74, 0, z]);
      this.bay(m, [44, z], [BUS_X, z], height);
      const feeder = z < 0 ? FEEDER_Z[0] : FEEDER_Z[1];
      return [...route, [56, BUS_HEIGHT, z], [BUS_X, BUS_HEIGHT, z], [BUS_X, BUS_HEIGHT, feeder]];
    });

    // Two busbars across the yard, on supports.
    for (const x of [BUS_X, 108, 116]) {
      for (const phase of [-1.4, 0, 1.4])
        s.strut(m.conductor, [x + phase, BUS_HEIGHT, -44], [x + phase, BUS_HEIGHT, 44], 0.32);
      for (let z = -44; z <= 44; z += 11) {
        s.strut(m.steel, [x, 0, z], [x, 9.6, z], 0.5);
        s.box(m.steel, [x, 9.6, z], [4.4, 0.4, 0.5]);
        for (const phase of [-1.4, 0, 1.4])
          s.cylinder(m.insulator, [x + phase, 10, z], 0.42, BUS_HEIGHT - 10);
      }
    }
    for (const z of FEEDER_Z) {
      breaker(s, m, [128, 0, z], 'x');
      this.bay(m, [BUS_X, z], [YARD_END - 6, z], 18);
      gantry(s, m, [YARD_END - 6, 18, z], 'x');
    }
    s.box(m.hall, [66, 0, 6], [16, 5.5, 10]);
    s.box(m.dark, [66, 5.5, 6], [16.6, 0.4, 10.6]);
    s.box(m.dark, [66, 2, 11.05], [13, 1.6, 0.1]);

    // Two circuits run to the towns behind the yard.
    const outgoing = ([-12, 12] as const).map((offset, i): Point[] => {
      const x = i === 0 ? 108 : 116;
      const lineX = 112 + offset;
      gantry(s, m, [lineX, 18, -EDGE], 'z');
      const towers: Point[] = [
        [lineX, 0, -82],
        [lineX, 0, -114],
      ];
      for (const at of towers) tower(s, m, at, 'z');
      const start: Point = [lineX, 18, -EDGE];
      const end: Point = [lineX, 12, -140];
      gantry(s, m, end, 'z');
      transformer(s, m, [lineX, 0, -146]);
      const from = FEEDER_Z[i] ?? 0;
      return [
        [BUS_X, BUS_HEIGHT, from],
        [x, BUS_HEIGHT, from],
        [x, BUS_HEIGHT, -44],
        ...conductors(
          s,
          m,
          [
            { at: start, arms: null },
            ...towers.map((at) => ({ at, arms: 'x' as const })),
            { at: end, arms: null },
          ],
          'z',
        ),
      ];
    });

    const windows = this.towns(m);
    s.build(group);
    this.windows = new Lamps(group, windows, WINDOW_COLOR);
    this.incoming = new PowerLine(group, incoming);
    this.outgoing = new PowerLine(group, outgoing);
  }

  /** @param shares power in relation to the plant's capacity */
  setPower(exported: number, region: number): boolean {
    const incoming = this.incoming.setPower(exported);
    const outgoing = this.outgoing.setPower(region);
    const windows = this.windows.setShare(region);
    return incoming || outgoing || windows;
  }

  update(elapsedMs: number, view?: Frustum): boolean {
    const incoming = this.incoming.update(elapsedMs, view);
    const outgoing = this.outgoing.update(elapsedMs, view);
    return incoming || outgoing;
  }

  get bytes(): number {
    const { structures, windows, incoming, outgoing } = this;
    return [structures, windows, incoming, outgoing].reduce((sum, { bytes }) => sum + bytes, 0);
  }

  dispose(): void {
    for (const item of [this.structures, this.windows, this.incoming, this.outgoing])
      item.dispose();
  }

  /** Tubular conductors of one bay, which descend from the gantry to the busbar. */
  private bay(
    m: EnergyMaterials,
    [fromX, fromZ]: readonly [number, number],
    [toX, toZ]: readonly [number, number],
    portal: number,
  ): void {
    const incoming = toX === BUS_X;
    for (const phase of [-3, 0, 3]) {
      const outer: Point = incoming ? [fromX, portal, fromZ + phase] : [toX, portal, toZ + phase];
      const knee: Point = [incoming ? 56 : 128, BUS_HEIGHT, fromZ + phase];
      const inner: Point = [BUS_X, BUS_HEIGHT, fromZ + phase];
      this.structures.strut(m.conductor, outer, knee, 0.24);
      this.structures.strut(m.conductor, knee, inner, 0.24);
    }
  }

  /** Buildings of the supplied region. Returns their windows. */
  private towns(m: EnergyMaterials): { at: Point; size: Point }[] {
    const windows: { at: Point; size: Point }[] = [];
    const { structures: s } = this;
    s.box(m.asphalt, [CITY[0], -0.6, CITY[2] - 1], [172, 0.6, 104]);
    for (let column = 0; column < 8; column++) {
      for (let row = 0; row < 4; row++) {
        const x = CITY[0] + (column - 3.5) * 20.5;
        const z = CITY[2] + (row - 1.5) * 21 - 6;
        // Irregular, but the same every time. The centre is taller.
        const varied = ((column * 7 + row * 13) % 11) / 11;
        const centre = 1 - Math.hypot(column - 3.5, (row - 1.5) * 1.6) / 4.6;
        const floors = Math.round(2 + varied * 3 + Math.max(0, centre) * 9);
        const width = 10 + ((column * 5 + row * 3) % 5);
        const depth = 10 + ((column * 3 + row * 7) % 4);
        const height = floors * 3.2 + 1;
        s.box(m.building, [x, 0, z], [width, height, depth]);
        s.box(m.dark, [x + 1, height, z - 1], [width * 0.4, 1.6, depth * 0.35]);
        for (let floor = 0; floor < floors; floor++) {
          const y = floor * 3.2 + 2.4;
          for (let i = 0; i < 4; i++) {
            const along = (i - 1.5) / 4;
            windows.push(
              { at: [x + along * width, y, z + depth / 2 + 0.06], size: [1.7, 1.5, 0.1] },
              { at: [x + width / 2 + 0.06, y, z + along * depth], size: [0.1, 1.5, 1.7] },
            );
          }
        }
      }
    }
    return windows;
  }
}
