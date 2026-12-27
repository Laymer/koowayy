import { BufferGeometry } from 'three';
import { ChunkView } from '../scene/chunk-view';

/** Includes groups that have their boxes but no physical parts. */
const MAX_CHUNKS = 512;
export const MAX_PARTS = 25_000;
const MAX_GPU_BYTES = 512 * 2 ** 20;
/**
 * Reserve 256 KiB until the buffers are known. A full 512-part instance texture uses
 * 40 KiB. The million-part route retained about 30 MiB across 361 chunks above the
 * render targets. Replace the estimate with actual sizes as each sibling arrives.
 */
const PENDING_BYTES = 256 * 1024;

/** Combined buffers and instance textures are private. Source geometry can have many users. */
export class SceneBudget {
  private readonly sources = new Map<BufferGeometry, number>();
  private parts = 0;
  private chunks = 0;
  private bytes = 0;

  get reserved() {
    return { parts: this.parts, chunks: this.chunks, bytes: this.bytes };
  }

  exceeds(fixedBytes: number, parts = MAX_PARTS): boolean {
    return (
      this.parts > Math.min(parts, MAX_PARTS) ||
      this.chunks > MAX_CHUNKS ||
      this.bytes + fixedBytes > MAX_GPU_BYTES
    );
  }

  reserve(parts: number, chunks: number): void {
    this.parts += parts;
    this.chunks += chunks;
    this.bytes += chunks * PENDING_BYTES;
  }

  stage(view: ChunkView): void {
    this.adjust(view, 1);
  }

  release(parts: number, chunks: number, views: readonly ChunkView[]): void {
    // Staged siblings can be sparse and out of order.
    views.forEach((view) => {
      this.adjust(view, -1);
    });
    this.parts -= parts;
    this.chunks -= chunks;
    this.bytes -= chunks * PENDING_BYTES;
  }

  private adjust(view: ChunkView, change: 1 | -1): void {
    this.bytes += change * (view.object.bytes - PENDING_BYTES);
    for (const batch of view.batches) {
      for (const { geometries } of batch.shapes) {
        for (const geometry of geometries) this.reference(geometry, change);
      }
    }
    for (const mesh of view.proxies.meshes) this.reference(mesh.geometry, change);
  }

  /** Sources are shared for picking and may also be uploaded for highlighting. */
  private reference(geometry: BufferGeometry, change: 1 | -1): void {
    const previous = this.sources.get(geometry) ?? 0;
    const users = previous + change;
    if (users) this.sources.set(geometry, users);
    else this.sources.delete(geometry);
    if (users && previous) return;

    const { attributes, index } = geometry;
    const arrays = new Set(Object.values(attributes).map(({ array }) => array));
    if (index) arrays.add(index.array);
    for (const array of arrays) this.bytes += change * array.byteLength;
  }
}
