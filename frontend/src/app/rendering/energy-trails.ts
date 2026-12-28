import {
  BufferGeometry,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Frustum,
  Group,
  LineBasicMaterial,
  LineSegments,
  Points,
  PointsMaterial,
  Vector3,
} from 'three';

interface Segment {
  start: Vector3;
  end: Vector3;
  length: number;
  count: number;
}
function validPoint(point: unknown): point is [number, number, number] {
  return Array.isArray(point) && point.length === 3 && point.every(Number.isFinite);
}

/** Decorative export traces only. Keep out of the part index and shadow pass. */
export class EnergyTrails {
  private readonly segments: Segment[] = [];
  private readonly line;
  private readonly dots;
  private readonly positions;
  private readonly cursor = new Vector3();
  private power = -1;
  private distance = 0;
  private lastTime = 0;
  constructor(container: Group, metadata: unknown, source: 'base' | 'reserve' = 'base') {
    const paths = (metadata as { paths?: unknown } | null)?.paths;
    const vertices: Vector3[] = [];
    const edges = new Set<string>();
    let total = 0;
    if (Array.isArray(paths)) {
      for (const path of paths) {
        if (!Array.isArray(path) || !path.every(validPoint)) continue;
        for (let i = 1; i < path.length; i++) {
          const a = path[i - 1],
            b = path[i];
          if (!a || !b) continue;
          const key = JSON.stringify([a, b]);
          if (edges.has(key)) continue;
          edges.add(key);
          const start = new Vector3(...a),
            end = new Vector3(...b);
          const length = start.distanceTo(end);
          if (!length) continue;
          const count = Math.min(100, Math.ceil(length / 8));
          this.segments.push({ start, end, length, count });
          total += count;
          vertices.push(start, end);
        }
      }
    }
    this.line = new LineSegments(
      new BufferGeometry().setFromPoints(vertices),
      new LineBasicMaterial({
        color: source === 'base' ? 0x39e6d1 : 0xaa9cff,
        transparent: true,
        toneMapped: false,
        depthWrite: false,
        depthTest: false,
      }),
    );
    this.positions = new Float32BufferAttribute(new Float32Array(total * 3), 3);
    this.dots = new Points(
      new BufferGeometry().setAttribute('position', this.positions),
      new PointsMaterial({
        color: source === 'base' ? 0xffdc83 : 0xf3dbff,
        size: 4,
        sizeAttenuation: false,
        transparent: true,
        toneMapped: false,
        depthTest: false,
        depthWrite: false,
      }),
    );
    // Use the entire route for culling. The current markers can all be at one end.
    this.line.geometry.computeBoundingSphere();
    this.dots.geometry.boundingSphere = this.line.geometry.boundingSphere;
    this.positions.setUsage(DynamicDrawUsage);
    this.line.renderOrder = 10;
    this.dots.renderOrder = 11;
    container.add(this.line, this.dots);
    this.dots.updateWorldMatrix(true, false);
    this.setPower(0);
  }
  get bytes(): number {
    return (
      this.positions.array.byteLength + this.line.geometry.getAttribute('position').array.byteLength
    );
  }
  setPower(fraction: number): boolean {
    const power = Math.max(0, Math.min(1, fraction));
    if (this.power === power) return false;
    this.power = power;
    this.line.visible = this.dots.visible = this.power > 0;
    this.line.material.opacity = 0.85 * this.power;
    this.dots.material.opacity = this.power;
    return this.segments.length > 0;
  }
  update(now: number, animate: boolean, view?: Frustum): boolean {
    if (!this.power || !this.segments.length) return false;
    const elapsed = animate ? now - this.lastTime : 0;
    this.lastTime = now;
    if (view && !view.intersectsObject(this.dots)) return false;
    if (!elapsed && this.positions.version > 0) return animate;
    this.distance += Math.min(100, elapsed) * 0.014 * this.power;
    let index = 0;
    for (const { start, end, length, count } of this.segments) {
      for (let i = 0; i < count; i++) {
        const p = this.cursor.lerpVectors(
          start,
          end,
          ((i + 0.5) / count + this.distance / length) % 1,
        );
        this.positions.setXYZ(index++, p.x, p.y, p.z);
      }
    }
    this.positions.needsUpdate = true;
    return animate;
  }
  dispose(): void {
    for (const item of [this.line, this.dots]) {
      item.removeFromParent();
      item.geometry.dispose();
      item.material.dispose();
    }
  }
}
