import {
  BackSide,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Camera,
  Frustum,
  InstancedMesh,
  InterleavedBufferAttribute,
  Matrix4,
  Mesh,
  MeshDepthMaterial,
  MeshStandardMaterial,
  Sphere,
  WebGLRenderer,
} from 'three';
import { InstanceTable, ROW_ATTRIBUTE } from './instance-table';

export type SurfaceMesh = InstancedMesh<BufferGeometry, MeshStandardMaterial>;

/** A mesh that is drawn together with others, and every geometry that it can have. */
export interface Shape {
  readonly mesh: SurfaceMesh;
  readonly geometries: readonly BufferGeometry[];
}

/** Part of the shared index buffer. */
interface Range {
  readonly start: number;
  readonly count: number;
}

interface Entry {
  readonly mesh: SurfaceMesh;
  readonly ranges: ReadonlyMap<BufferGeometry, Range>;
  readonly firstRow: number;
}

/**
 * Draws many instanced meshes with one command. Preparing a command is most of the work of a frame, and
 * separate meshes would need one each.
 *
 * The geometries share their buffers, and a table contains the matrix and the surface of every instance.
 * The meshes are not part of the scene, but they stay the source: their geometry, visibility and number
 * of instances are read for every frame.
 */
export class CombinedMesh extends Mesh<BufferGeometry, MeshStandardMaterial> {
  override readonly customDepthMaterial: MeshDepthMaterial;
  private readonly entries: readonly Entry[];
  private readonly table: InstanceTable;
  private readonly indexBytes: number;
  // Arguments of the draw command. Every frame fills them again.
  private readonly counts: Int32Array;
  private readonly offsets: Int32Array;
  private readonly instances: Int32Array;

  constructor(shapes: readonly Shape[]) {
    const { geometry, index, entries, rows } = combine(shapes);
    const table = new InstanceTable(rows);
    super(geometry, table.connect(new MeshStandardMaterial()));
    this.customDepthMaterial = table.connect(new MeshDepthMaterial({ side: BackSide }));
    this.table = table;
    this.entries = entries;
    this.indexBytes = index.BYTES_PER_ELEMENT;
    this.counts = new Int32Array(entries.length);
    this.offsets = new Int32Array(entries.length);
    this.instances = new Int32Array(entries.length);
    this.castShadow = shapes.some(({ mesh }) => mesh.castShadow);
    this.receiveShadow = true;
    for (const { mesh } of shapes) this.update(mesh);

    // Three.js prepares its state for this mesh and then draws an empty range. This is the real command.
    this.onAfterRender = (renderer, _scene, camera) => {
      const view = frustumOf(camera);
      this.draw(renderer, ({ boundingBox }) => !boundingBox || view.intersectsBox(boundingBox));
    };
    this.onAfterShadow = (renderer) => {
      this.draw(renderer, ({ castShadow }) => castShadow);
    };
  }

  /** Estimated graphics memory. */
  get bytes(): number {
    const { attributes, index } = this.geometry;
    return [...Object.values(attributes), index].reduce(
      (sum, attribute) => sum + (attribute?.array.byteLength ?? 0),
      this.table.bytes,
    );
  }

  /** Call after the matrices, the number of instances or the visibility of a mesh have changed. */
  update(mesh: SurfaceMesh): void {
    const entry = this.entries.find((candidate) => candidate.mesh === mesh);
    if (entry) this.table.write(entry.firstRow, mesh, mesh.material);
    this.visible = this.entries.some(({ mesh: { visible } }) => visible);
  }

  override dispose(): void {
    super.dispose();
    this.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.customDepthMaterial.dispose();
    this.table.dispose();
  }

  private draw(renderer: WebGLRenderer, isNeeded: (mesh: SurfaceMesh) => boolean): void {
    const { counts, offsets, instances } = this;
    let size = 0;
    let triangles = 0;
    for (const { mesh, ranges } of this.entries) {
      const range = ranges.get(mesh.geometry);
      if (!range || !mesh.visible || !isNeeded(mesh)) continue;
      counts[size] = range.count;
      offsets[size] = range.start * this.indexBytes;
      instances[size] = mesh.count;
      triangles += (range.count / 3) * mesh.count;
      size++;
    }
    if (size === 0) return;

    const gl = renderer.getContext() as WebGL2RenderingContext;
    const type = this.indexBytes === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT;
    const { extensions, info } = renderer;
    if (extensions.has('WEBGL_multi_draw')) {
      const extension = extensions.get('WEBGL_multi_draw') as WEBGL_multi_draw;
      // prettier-ignore
      extension.multiDrawElementsInstancedWEBGL(
        gl.TRIANGLES, counts, 0, type, offsets, 0, instances, 0, size,
      );
    } else {
      for (let i = 0; i < size; i++) {
        const [count = 0, offset = 0, instanceCount = 0] = [counts[i], offsets[i], instances[i]];
        gl.drawElementsInstanced(gl.TRIANGLES, count, type, offset, instanceCount);
      }
      info.render.calls += size;
    }
    info.render.triangles += triangles;
  }
}

/** Copies everything into shared buffers. */
function combine(shapes: readonly Shape[]) {
  const all = shapes.flatMap(({ geometries }) => geometries);
  const points = all.reduce((sum, geometry) => sum + pointCount(geometry), 0);
  const indices = all.reduce((sum, geometry) => sum + indexCount(geometry), 0);
  const positions = new Float32Array(points * 3);
  const normals = new Float32Array(points * 3);
  const rows = new Float32Array(points);
  const index = points > 0xffff ? new Uint32Array(indices) : new Uint16Array(indices);
  const bounds = new Box3();
  const entries: Entry[] = [];
  let point = 0;
  let start = 0;
  let row = 0;
  for (const { mesh, geometries } of shapes) {
    const ranges = new Map<BufferGeometry, Range>();
    for (const geometry of geometries) {
      const count = indexCount(geometry);
      copy(geometry.getAttribute('position'), positions, point);
      copy(geometry.getAttribute('normal'), normals, point);
      for (let i = 0; i < count; i++) {
        index[start + i] = point + (geometry.index ? geometry.index.getX(i) : i);
      }
      ranges.set(geometry, { start, count });
      rows.fill(row, point, point + pointCount(geometry));
      point += pointCount(geometry);
      start += count;
    }
    entries.push({ mesh, ranges, firstRow: row });
    row += mesh.instanceMatrix.count;
    if (!mesh.boundingBox) mesh.computeBoundingBox();
    if (mesh.boundingBox) bounds.union(mesh.boundingBox);
  }

  const geometry = new BufferGeometry()
    .setAttribute('position', new BufferAttribute(positions, 3))
    .setAttribute('normal', new BufferAttribute(normals, 3))
    .setAttribute(ROW_ATTRIBUTE, new BufferAttribute(rows, 1))
    .setIndex(new BufferAttribute(index, 1));
  geometry.setDrawRange(0, 0);
  geometry.boundingSphere = bounds.getBoundingSphere(new Sphere());
  return { geometry, index, entries, rows: row };
}

function pointCount(geometry: BufferGeometry): number {
  return geometry.getAttribute('position').count;
}

function indexCount(geometry: BufferGeometry): number {
  return geometry.index?.count ?? pointCount(geometry);
}

/** Model files can store their numbers in other formats. */
function copy(
  source: BufferAttribute | InterleavedBufferAttribute,
  target: Float32Array,
  point: number,
): void {
  if (source instanceof BufferAttribute && source.array instanceof Float32Array) {
    target.set(source.array, point * 3);
    return;
  }
  for (let i = 0; i < source.count; i++) {
    target.set([source.getX(i), source.getY(i), source.getZ(i)], (point + i) * 3);
  }
}

const frustum = new Frustum();
const viewProjection = new Matrix4();

function frustumOf(camera: Camera): Frustum {
  viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  return frustum.setFromProjectionMatrix(viewProjection);
}
