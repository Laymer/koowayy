import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Points,
  PointsMaterial,
  Vector3,
} from 'three';
import { Point } from './structure-builder';

/** Same spacing, speed and colours as the export traces of the plant. */
const SPACING = 8;
const SPEED = 0.014;
const MAX_FRAME_MS = 100;

/** Points of a conductor that hangs between supports. */
export function hangingLine(supports: readonly Point[], sag: number, steps = 8): Point[] {
  const points: Point[] = [];
  supports.forEach((to, i) => {
    const from = supports[i - 1];
    if (!from) {
      points.push(to);
      return;
    }
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      const mix = (axis: 0 | 1 | 2) => from[axis] + (to[axis] - from[axis]) * t;
      points.push([mix(0), mix(1) - 4 * sag * t * (1 - t), mix(2)]);
    }
  });
  return points;
}

/** Moving markers on routes that carry the same power. More power draws larger markers. */
export class PowerLine {
  private readonly routes: { points: Vector3[]; ends: number[]; length: number; count: number }[];
  private readonly line: LineSegments<BufferGeometry, LineBasicMaterial>;
  private readonly dots: Points<BufferGeometry, PointsMaterial>;
  private readonly positions: Float32BufferAttribute;
  private readonly cursor = new Vector3();
  private distance = 0;

  constructor(
    group: Group,
    routes: readonly (readonly Point[])[],
    private readonly scale = 1,
  ) {
    const edges: Vector3[] = [];
    this.routes = routes.map((route) => {
      const points = route.map((point) => new Vector3(...point));
      let length = 0;
      const ends = points.map((point, i) => {
        const previous = points[i - 1];
        if (previous) {
          length += previous.distanceTo(point);
          edges.push(previous, point);
        }
        return length;
      });
      return {
        points,
        ends,
        length,
        count: Math.max(1, Math.round(length / (SPACING * this.scale))),
      };
    });
    const total = this.routes.reduce((sum, { count }) => sum + count, 0);
    const overlay = { transparent: true, toneMapped: false, depthTest: false, depthWrite: false };
    this.line = new LineSegments(
      new BufferGeometry().setFromPoints(edges),
      new LineBasicMaterial({ color: 0x39e6d1, ...overlay }),
    );
    this.positions = new Float32BufferAttribute(new Float32Array(total * 3), 3);
    this.dots = new Points(
      new BufferGeometry().setAttribute('position', this.positions),
      new PointsMaterial({ color: 0xffdc83, sizeAttenuation: false, ...overlay }),
    );
    this.dots.frustumCulled = false;
    this.line.renderOrder = 10;
    this.dots.renderOrder = 11;
    group.add(this.line, this.dots);
    this.setPower(0);
  }

  /** @param share power in relation to the plant's capacity, from 0 to 1 */
  setPower(share: number): void {
    const visible = share > 1e-4;
    this.line.visible = this.dots.visible = visible;
    const strength = Math.sqrt(Math.max(0, Math.min(1, share)));
    this.line.material.opacity = 0.25 + 0.6 * strength;
    this.dots.material.opacity = Math.min(1, 0.3 + strength);
    this.dots.material.size = 2.5 + 3.5 * strength;
  }

  get visible(): boolean {
    return this.dots.visible;
  }

  get bytes(): number {
    return (
      this.positions.array.byteLength + this.line.geometry.getAttribute('position').array.byteLength
    );
  }

  update(elapsedMs: number): void {
    if (!this.visible) return;
    this.distance += Math.min(MAX_FRAME_MS, elapsedMs) * SPEED * this.scale;
    let index = 0;
    for (const { points, ends, length, count } of this.routes) {
      const spacing = length / count;
      let segment = 1;
      for (let i = 0; i < count; i++) {
        const at = i * spacing + (this.distance % spacing);
        while (segment < ends.length - 1 && (ends[segment] ?? 0) < at) segment++;
        const from = points[segment - 1];
        const to = points[segment];
        if (!from || !to) continue;
        const start = ends[segment - 1] ?? 0;
        const span = (ends[segment] ?? 0) - start;
        this.cursor.lerpVectors(from, to, span > 0 ? (at - start) / span : 0);
        this.positions.setXYZ(index++, this.cursor.x, this.cursor.y, this.cursor.z);
      }
    }
    this.positions.needsUpdate = true;
  }

  dispose(): void {
    for (const item of [this.line, this.dots]) {
      item.removeFromParent();
      item.geometry.dispose();
      item.material.dispose();
    }
  }
}
