import { Box3, Group, MeshStandardMaterial, Vector3 } from 'three';
import type { NetworkFlow } from './energy-network';
import type { EnergyMaterials } from './energy-materials';
import { Lamps } from './lamps';
import { hangingLine, PowerLine } from './power-line';
import { Point, StructureBuilder } from './structure-builder';
import { conductors, gantry, tower, transformer } from './transmission';

const AMBER = 0xffd480;
function point(value: unknown): value is Point {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((n: unknown) => typeof n === 'number' && Math.abs(n) <= 4000)
  );
}

/** Detail view. All selectable streets and hardware come from the normal scene streamer. */
export class CityFeeders {
  private readonly windows: Lamps;
  private readonly lines: PowerLine[];
  private previous = 0;
  readonly intake: Point | null;

  constructor(group: Group, grid: Record<string, unknown>, offset: Point = [0, 0, 0]) {
    const translate = ([x, y, z]: Point): Point => [x + offset[0], y + offset[1], z + offset[2]];
    const paths = grid['paths'];
    const windows = grid['windows'];
    const routes = Array.isArray(paths)
      ? paths
          .slice(0, 64)
          .map((path: unknown) =>
            Array.isArray(path) && path.length > 1 && path.length <= 32 && path.every(point)
              ? path.map(translate)
              : [],
          )
      : [];
    this.intake = routes[0]?.[0] ?? null;
    this.lines = routes.map((route) => new PowerLine(group, route.length ? [route] : [], 4));
    this.windows = new Lamps(
      group,
      Array.isArray(windows)
        ? windows
            .slice(0, 4096)
            .filter(point)
            .map((at) => ({ at: translate(at), size: [3, 2, 3] as Point }))
        : [],
      AMBER,
    );
  }

  setFlow(flow: NetworkFlow): void {
    this.lines.forEach((line, i) => {
      line.setPower(flow.cityFeeders?.[i] ?? flow.cityLoad ?? 0);
    });
    this.windows.setShare(flow.cityLoad ?? 0);
  }

  update(now: number, animate: boolean): boolean {
    const elapsed = animate ? now - this.previous : 0;
    this.previous = now;
    for (const line of this.lines) line.update(elapsed);
    return animate && this.lines.some((line) => line.visible);
  }

  get bytes(): number {
    return this.lines.reduce((total, line) => total + line.bytes, this.windows.bytes);
  }

  dispose(): void {
    this.windows.dispose();
    for (const line of this.lines) line.dispose();
  }
}

/** The Harbor circuit tees off the same yard as the towns and data centre. */
function cityBranch(
  s: StructureBuilder,
  m: EnergyMaterials,
  towers: readonly number[],
  end: Point,
): Point[] {
  const bus: Point = [116, 12, -44];
  const start: Point = [116, 18, -52];
  const corner: Point = [116, 0, -112];
  gantry(s, m, start, 'z');
  gantry(s, m, end, 'x');
  tower(s, m, corner, 'z');
  s.strut(m.conductor, bus, start, 0.3);
  const supports = towers.map((x) => {
    const at: Point = [x, 0, -112];
    tower(s, m, at, 'x');
    return { at, arms: 'z' as const };
  });
  return [
    bus,
    ...conductors(
      s,
      m,
      [
        { at: start, arms: null },
        { at: corner, arms: 'x' },
      ],
      'z',
    ),
    ...conductors(
      s,
      m,
      [{ at: corner, arms: 'z' }, ...supports, { at: end, arms: null }],
      'x',
    ).slice(1),
  ];
}

/** Full-size connection to the streamed receiving station. Coordinates are relative to the yard. */
export class HarborLink {
  private readonly structures = new StructureBuilder();
  private readonly feeder: PowerLine;
  readonly bounds: Box3;

  constructor(group: Group, m: EnergyMaterials, intake: Vector3) {
    // Stay on dry land, then cross the channel to the three posts on the middle switchgear bank.
    const s = this.structures;
    const portal: Point = [528, 24, -112];
    const route = cityBranch(s, m, [164, 216, 268, 320, 372, 424, 476], portal);
    // Connect the two outer phases to the bus and turn them around the corner tower.
    for (const side of [-1, 1]) {
      s.strut(m.conductor, [116 + side * 1.4, 12, -44], [116 + side * 5, 18, -52], 0.18);
      s.strut(m.conductor, [116 + side * 5, 21, -112], [116, 21, -112 + side * 5], 0.18);
    }
    const { x, y, z } = intake;
    for (const phase of [-1, 0, 1]) {
      const wire = hangingLine(
        [
          [portal[0], portal[1], portal[2] + phase * 5],
          [x + phase * 2, y + 4, z],
        ],
        2,
      );
      wire.forEach((to, i) => {
        const from = wire[i - 1];
        if (from) s.strut(m.conductor, from, to, 0.18);
      });
      if (phase === 0) route.push(...wire.slice(1), [x, y, z]);
    }
    this.bounds = new Box3(new Vector3(108, 0, -120), new Vector3(536, 30, -44)).expandByPoint(
      new Vector3(x + 2, y + 4, z),
    );
    this.feeder = new PowerLine(group, [route]);
    s.build(group);
  }

  setFlow(flow: NetworkFlow): void {
    this.feeder.setPower(flow.city ?? 0);
  }

  update(elapsed: number): void {
    this.feeder.update(elapsed);
  }

  get bytes(): number {
    return this.feeder.bytes + this.structures.bytes;
  }

  dispose(): void {
    this.feeder.dispose();
    this.structures.dispose();
  }
}

/** Miniature on the network map. Use the same building centres, heights and footprints as the city. */
export class Harbor {
  private readonly structures = new StructureBuilder();
  private readonly feeder: PowerLine;
  private readonly windows: Lamps;
  private readonly river = new MeshStandardMaterial({ color: 0x24557a, roughness: 0.31 });
  private readonly glass = new MeshStandardMaterial({
    color: 0x477f97,
    roughness: 0.4,
    metalness: 0.36,
  });
  readonly bounds = new Box3(new Vector3(203, -1, -290), new Vector3(480, 70, -116));

  constructor(group: Group, m: EnergyMaterials, skyline: readonly unknown[]) {
    const s = this.structures;
    const lamps: { at: Point; size: Point }[] = [];
    const end: Point = [211, 17, -112];
    transformer(s, m, [220, 0, -112]);
    const route = [
      ...cityBranch(s, m, [164], end),
      [220, 8, -112] as Point,
      [213, 1, -121] as Point,
      [213, 1, -187] as Point,
      [224, 2, -187] as Point,
      [224, 1, -196] as Point,
      [344, 1, -196] as Point,
      [344, 2, -164] as Point,
      [429, 1, -164] as Point,
    ];
    s.strut(m.conductor, end, [220, 8, -112], 0.3);
    for (const z of [-239, -142]) s.box(m.asphalt, [344, -1, z], [270, 1, z === -239 ? 88 : 46]);
    s.box(this.river, [344, -1, -180], [270, 0.72, 30]);
    // The intake island and the bridges align with the same three crossings in the detailed city.
    s.box(m.concrete, [224, -1, -187], [14, 2, 11]);
    transformer(s, m, [224, 1, -187]);
    const scale = 0.145;
    for (const j of [-510, -410, -310, -210, -110, -10, 310, 410, 510]) {
      for (let i = -850; i <= 850; i += 100)
        s.box(m.building, [344 + i * scale, 0, -202 + j * scale], [12.2, 0.12, 12.2]);
    }
    for (const side of [-1, 1]) {
      for (let pier = -4; pier <= 4; pier++)
        s.box(
          m.insulator,
          [344 + (pier * 200 + 70) * scale, -0.5, -180 + side * 13.4],
          [3.2, 0.6, 4.7],
        );
    }
    s.box(m.steel, [431, 0.5, -180], [2, 0.45, 34]);
    for (const x of [257, 344]) {
      s.box(m.steel, [x, 0.5, -180], [3, 0.9, 34]);
      for (const z of [-188, -172]) {
        s.box(m.concrete, [x, -0.5, z], [4, 2, 2]);
        s.strut(m.steel, [x, 1, z], [x, 12, z], 0.5);
        for (const tip of [-10, 10]) s.strut(m.steel, [x, 12, z], [x, 2, z + tip], 0.15);
      }
    }
    skyline.slice(0, 1024).forEach((row, i) => {
      if (!Array.isArray(row) || row.length !== 5 || !row.every(Number.isFinite)) return;
      const [cx, cz, height, w, d] = row as [number, number, number, number, number];
      if (
        Math.abs(cx) > 900 ||
        Math.abs(cz) > 560 ||
        height <= 0 ||
        height > 600 ||
        w <= 0 ||
        w > 100 ||
        d <= 0 ||
        d > 100
      )
        return;
      const x = 344 + cx * scale,
        z = -202 + cz * scale,
        h = height * scale,
        width = w * scale,
        depth = d * scale;
      const material =
        h < 4 ? m.insulator : i % 3 === 0 ? m.building : i % 3 === 1 ? this.glass : m.steel;
      s.box(material, [x, 0.12, z], [width, h, depth]);
      s.box(m.dark, [x, h, z], [width * 0.65, 0.55, depth * 0.65]);
      if (h > 35) s.strut(m.steel, [x, h, z], [x, h + 7, z], 0.3);
      for (let y = 1.1; y < h; y += 1.65) {
        lamps.push({ at: [x, y, z + depth / 2 + 0.03], size: [width * 0.78, 0.36, 0.08] });
        lamps.push({ at: [x + width / 2 + 0.03, y, z], size: [0.08, 0.36, depth * 0.78] });
      }
    });
    this.feeder = new PowerLine(group, [route]);
    this.windows = new Lamps(group, lamps, AMBER);
    s.build(group);
  }

  setFlow(flow: NetworkFlow): void {
    this.feeder.setPower(flow.city ?? 0);
    this.windows.setShare(flow.cityLoad ?? 0);
  }

  update(elapsed: number): void {
    this.feeder.update(elapsed);
  }

  get bytes(): number {
    return this.feeder.bytes + this.windows.bytes + this.structures.bytes;
  }

  dispose(): void {
    this.feeder.dispose();
    this.windows.dispose();
    this.river.dispose();
    this.glass.dispose();
    this.structures.dispose();
  }
}
