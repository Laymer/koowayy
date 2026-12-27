import { EnergyMaterials } from './energy-materials';
import { hangingLine } from './power-line';
import { Point, StructureBuilder } from './structure-builder';

/** Height of the upper conductor, which also carries the flow markers. */
export const LINE_HEIGHT = 28;
const ARM_HEIGHT = 21;
const ARM_REACH = 5;
const SAG = 2;

/** Lattice tower whose arms reach across a line along the X or Z axis. */
export function tower(
  s: StructureBuilder,
  m: EnergyMaterials,
  [x, , z]: Point,
  along: 'x' | 'z',
): void {
  const half = (y: number) => 3.2 - (2.6 * y) / 26;
  const levels = [0, 5.5, 10.5, 15, 19, 22.5, 26];
  const corner = (side: number, y: number): Point => {
    const h = half(y);
    const sx = side === 0 || side === 3 ? -1 : 1;
    const sz = side < 2 ? -1 : 1;
    return [x + sx * h, y, z + sz * h];
  };
  for (let side = 0; side < 4; side++) {
    const next = (side + 1) % 4;
    s.box(m.concrete, [corner(side, 0)[0], 0, corner(side, 0)[2]], [1.6, 0.6, 1.6]);
    s.strut(m.steel, corner(side, 0), corner(side, 26), 0.42);
    levels.forEach((y, i) => {
      const above = levels[i + 1];
      if (above === undefined) return;
      s.strut(m.steel, corner(side, y), corner(next, above), 0.2);
      s.strut(m.steel, corner(next, y), corner(side, above), 0.2);
      s.strut(m.steel, corner(side, above), corner(next, above), 0.2);
    });
  }
  const across = (offset: number, y: number): Point =>
    along === 'x' ? [x, y, z + offset] : [x + offset, y, z];
  for (const side of [-1, 1]) {
    const tip = across(side * ARM_REACH, ARM_HEIGHT + 1.6);
    s.strut(m.steel, across(side * 0.9, ARM_HEIGHT + 1.4), tip, 0.34);
    s.strut(m.steel, across(side * 0.7, ARM_HEIGHT + 4), tip, 0.26);
    s.cylinder(m.insulator, across(side * ARM_REACH, ARM_HEIGHT), 0.55, 1.5);
  }
  s.cylinder(m.insulator, [x, 26, z], 0.6, LINE_HEIGHT - 26);
}

/** Portal at the edge of a switchyard, where the conductors of one line end. */
export function gantry(
  s: StructureBuilder,
  m: EnergyMaterials,
  [x, height, z]: Point,
  along: 'x' | 'z',
): void {
  const across = (offset: number, y: number): Point =>
    along === 'x' ? [x, y, z + offset] : [x + offset, y, z];
  for (const side of [-1, 1]) {
    s.box(m.concrete, across(side * 7, 0), [1.8, 0.5, 1.8]);
    s.strut(m.steel, across(side * 7, 0), across(side * 7, height + 1.4), 0.65);
    s.strut(m.steel, across(side * 7, height - 3), across(side * 4, height + 1), 0.3);
  }
  s.strut(m.steel, across(-7.4, height + 1), across(7.4, height + 1), 0.7);
  for (const phase of [-ARM_REACH, 0, ARM_REACH])
    s.cylinder(m.insulator, across(phase, height - 0.6), 0.5, 1.5);
}

/** Three hanging conductors. Returns the route of the flow, which follows the middle one. */
export function conductors(
  s: StructureBuilder,
  m: EnergyMaterials,
  stops: readonly { readonly at: Point; readonly arms: 'x' | 'z' | null }[],
  along: 'x' | 'z',
): Point[] {
  const route: Point[] = [];
  for (const phase of [-ARM_REACH, 0, ARM_REACH]) {
    const supports = stops.map(({ at: [x, y, z], arms }): Point => {
      const height = arms ? (phase === 0 ? LINE_HEIGHT : ARM_HEIGHT) : y;
      return along === 'x' ? [x, height, z + phase] : [x + phase, height, z];
    });
    const line = hangingLine(supports, SAG);
    line.forEach((point, i) => {
      const previous = line[i - 1];
      if (previous) s.strut(m.conductor, previous, point, 0.18);
    });
    if (phase === 0) route.push(...line);
  }
  return route;
}

export function transformer(s: StructureBuilder, m: EnergyMaterials, [x, y, z]: Point): void {
  s.box(m.concrete, [x, y, z], [9, 0.5, 8]);
  s.box(m.tank, [x, y + 0.5, z], [5, 5, 4.6]);
  s.box(m.steel, [x, y + 5.5, z], [5.4, 0.3, 5]);
  s.box(m.tank, [x, y + 6.2, z - 1.7], [4.4, 1.1, 1.1]);
  for (let i = 0; i < 7; i++)
    for (const side of [-1, 1])
      s.box(m.equipment, [x - 2.2 + i * 0.73, y + 1, z + side * 3.1], [0.22, 3.9, 1.3]);
  for (const phase of [-1.6, 0, 1.6]) {
    s.cylinder(m.insulator, [x + phase, y + 5.8, z + 1], 0.6, 2.6);
    for (let k = 0; k < 4; k++)
      s.cylinder(m.insulator, [x + phase, y + 6.1 + k * 0.6, z + 1], 1, 0.16);
  }
}

/** Circuit breaker with one column per phase. */
export function breaker(
  s: StructureBuilder,
  m: EnergyMaterials,
  [x, y, z]: Point,
  along: 'x' | 'z',
): void {
  for (const phase of [-3, 0, 3]) {
    const px = along === 'x' ? x : x + phase;
    const pz = along === 'x' ? z + phase : z;
    s.box(m.concrete, [px, y, pz], [1.4, 0.4, 1.4]);
    s.box(m.equipment, [px, y + 0.4, pz], [0.9, 1.6, 0.9]);
    s.cylinder(m.insulator, [px, y + 2, pz], 0.5, 5);
    for (let k = 0; k < 5; k++) s.cylinder(m.insulator, [px, y + 2.4 + k * 0.9, pz], 0.95, 0.18);
    const size: Point = along === 'x' ? [3.4, 0.7, 0.7] : [0.7, 0.7, 3.4];
    s.box(m.steel, [px, y + 7, pz], size);
  }
}
