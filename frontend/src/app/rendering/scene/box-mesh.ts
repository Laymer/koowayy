import {
  BackSide,
  Box3,
  BoxGeometry,
  BufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshDepthMaterial,
  MeshStandardMaterial,
  Sphere,
} from 'three';
import { InstanceTable, ROW_ATTRIBUTE } from './instance-table';
import { ProxyLayer } from './proxy-layer';

/** Draws the visible boxes of all layers with one command, however many layers there are. */
export class BoxMesh extends Mesh<InstancedBufferGeometry, MeshStandardMaterial> {
  override readonly customDepthMaterial: MeshDepthMaterial;
  private readonly proxyLayers = new Set<ProxyLayer>();
  private readonly table: InstanceTable;
  private outdated = false;

  constructor() {
    const box = new BoxGeometry();
    const geometry = new InstancedBufferGeometry();
    geometry.setIndex(box.index);
    geometry.setAttribute('position', box.getAttribute('position'));
    geometry.setAttribute('normal', box.getAttribute('normal'));
    // All boxes use the same points, so their first row is always 0.
    const points = box.getAttribute('position').count;
    geometry.setAttribute(ROW_ATTRIBUTE, new BufferAttribute(new Float32Array(points), 1));
    geometry.instanceCount = 0;
    geometry.boundingSphere = new Sphere();
    const table = new InstanceTable(1);
    super(geometry, table.connect(new MeshStandardMaterial()));
    this.customDepthMaterial = table.connect(new MeshDepthMaterial({ side: BackSide }));
    this.table = table;
    this.castShadow = true;
    this.receiveShadow = true;
    this.visible = false;
  }

  /** Estimated graphics memory. */
  get bytes(): number {
    const { attributes, index } = this.geometry;
    return [...Object.values(attributes), index].reduce(
      (sum, attribute) => sum + (attribute?.array.byteLength ?? 0),
      this.table.bytes,
    );
  }

  addLayer(layer: ProxyLayer): void {
    this.proxyLayers.add(layer);
    layer.onChange = () => {
      this.outdated = true;
    };
    this.outdated = true;
  }

  removeLayer(layer: ProxyLayer): void {
    if (!this.proxyLayers.delete(layer)) return;
    layer.onChange = null;
    this.outdated = true;
  }

  /** Copies the visible boxes if any of them changed. Call before drawing. */
  refresh(): void {
    if (!this.outdated) return;
    this.outdated = false;
    const meshes = [...this.proxyLayers]
      .flatMap((layer) => layer.meshes)
      .filter(({ count }) => count);
    const boxes = meshes.reduce((sum, { count }) => sum + count, 0);
    this.table.reserve(boxes);
    const bounds = new Box3();
    let row = 0;
    for (const mesh of meshes) {
      this.table.write(row, mesh, mesh.material);
      if (mesh.boundingBox) bounds.union(mesh.boundingBox);
      row += mesh.count;
    }
    this.geometry.instanceCount = boxes;
    this.geometry.boundingSphere = bounds.getBoundingSphere(new Sphere());
    this.visible = boxes > 0;
  }

  override dispose(): void {
    super.dispose();
    this.removeFromParent();
    for (const layer of this.proxyLayers) layer.onChange = null;
    this.proxyLayers.clear();
    this.geometry.dispose();
    this.material.dispose();
    this.customDepthMaterial.dispose();
    this.table.dispose();
  }
}
