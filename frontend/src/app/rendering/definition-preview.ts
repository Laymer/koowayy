import { Box3, BufferGeometry, Mesh, MeshStandardMaterial, Sphere, Vector3 } from 'three';
import { Geometry, Material } from '../core/contracts/api';
import { GraphicsBackend, ViewerEngine } from './engine/viewer-engine';
import { GeometryCache } from './geometry/geometry-cache';
import { ProceduralGeometryProvider } from './geometry/generators';
import { ModelGeometryProvider, ModelSource } from './geometry/model-geometry-provider';
import { Lease } from './lease-cache';
import { MaterialRegistry, materialDescriptor } from './materials/material-registry';

const DETAIL_LEVEL = 4;
const DIRECTION = new Vector3(1, 0.7, 1.2);

export interface DefinitionPreviewOptions {
  readonly model: ModelSource;
  readonly backgroundColor: string;
  readonly onContextChange?: (available: boolean) => void;
}

/**
 * Box whose surrounding sphere just contains the geometry, however it is turned. The sphere around
 * the usual bounds is much larger for round parts, which would then look small.
 */
function turningBounds(geometries: readonly BufferGeometry[]): Box3 {
  const sphere = new Sphere();
  for (const geometry of geometries) {
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    if (geometry.boundingSphere) sphere.union(geometry.boundingSphere);
  }
  const side = (2 * sphere.radius) / Math.sqrt(3);
  return new Box3().setFromCenterAndSize(sphere.center, new Vector3(side, side, side));
}

/** Draws a single catalogue component, which can be turned with the pointer. */
export class DefinitionPreview {
  private readonly geometries: GeometryCache;
  private readonly materials = new MaterialRegistry();
  private readonly engine: ViewerEngine;
  private shown = 0;
  private release: () => void = () => undefined;
  private meshes: readonly Mesh[] = [];
  private material: Lease<MeshStandardMaterial>;

  constructor(
    container: HTMLElement,
    { model, ...options }: DefinitionPreviewOptions,
    backend?: GraphicsBackend,
  ) {
    this.geometries = new GeometryCache([
      new ProceduralGeometryProvider(),
      new ModelGeometryProvider(model),
    ]);
    this.material = this.materials.acquire(materialDescriptor(null));
    const { clientWidth: width, clientHeight: height } = container;
    this.engine = new ViewerEngine({ ...options, size: { width, height } }, backend);
    this.engine.attach(container);
    // The wheel and vertical swipes scroll the panel around the preview.
    this.engine.rig.controls.enableZoom = false;
    this.engine.rig.controls.enablePan = false;
    this.engine.canvas.style.touchAction = 'pan-y';
  }

  /** Resources in use, for leak checks. */
  get resourceCounts(): { readonly geometries: number; readonly materials: number } {
    return { geometries: this.geometries.size, materials: this.materials.size };
  }

  /** Replaces the component. The view stays empty until the new one is ready, or if it fails. */
  async show(descriptor: Geometry): Promise<void> {
    this.clear();
    const request = this.shown;
    const geometry = await this.geometries.acquire(descriptor, DETAIL_LEVEL);
    if (request !== this.shown) {
      geometry.release();
      return;
    }
    const { primitives } = geometry.value;
    this.meshes = primitives.map((item) => new Mesh(item.geometry, this.material.value));
    this.engine.content.add(...this.meshes);
    this.release = () => {
      this.engine.content.remove(...this.meshes);
      this.meshes = [];
      geometry.release();
    };
    this.engine.contentChanged(geometry.value.bounds);
    const visible = turningBounds(primitives.map((item) => item.geometry));
    this.engine.rig.frame(visible, { direction: DIRECTION, animate: false });
  }

  /** Changes only the appearance, so the component keeps its position. Null is a neutral grey. */
  setMaterial(material: Material | null): void {
    const previous = this.material;
    this.material = this.materials.acquire(materialDescriptor(material));
    for (const mesh of this.meshes) mesh.material = this.material.value;
    previous.release();
    this.engine.requestRender();
  }

  destroy(): void {
    this.clear();
    this.material.release();
    this.engine.destroy();
  }

  /** Removes the component and ignores one that is still loading. */
  clear(): void {
    this.shown++;
    this.release();
    this.release = () => undefined;
    this.engine.requestRender();
  }
}
