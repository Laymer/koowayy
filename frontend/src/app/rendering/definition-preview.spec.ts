import { Mesh, MeshStandardMaterial, Texture, WebGLRenderer } from 'three';
import { Geometry, Material } from '../core/contracts/api';
import { DefinitionPreview } from './definition-preview';
import { GraphicsBackend, ViewerEngine } from './engine/viewer-engine';
import { jointChunk } from './testing/joint-scene';

class FakeResizeObserver {
  observe(): void {
    // Tests never resize.
  }
  disconnect(): void {
    // Nothing to stop.
  }
}

const backend: GraphicsBackend = {
  createRenderer: () =>
    ({
      shadowMap: {},
      info: { reset: () => undefined },
      render: () => undefined,
      compile: () => undefined,
      setRenderTarget: () => undefined,
      setDrawingBufferSize: () => undefined,
      dispose: () => undefined,
      forceContextLoss: () => undefined,
    }) as unknown as WebGLRenderer,
  createEnvironment: () => ({ texture: new Texture(), bytes: 0, dispose: () => undefined }),
};

const definitions = Object.values(jointChunk('3f2b8c1e-5d4a-4f6b-9a7c-1e2d3c4b5a69').definitions);
const geometryOf = (generator: string): Geometry => {
  const found = definitions.find(
    ({ geometry }) => geometry.type === 'GENERATED' && geometry.generator === generator,
  );
  if (!found) throw new Error(`The joint has no ${generator}`);
  return found.geometry;
};

describe('DefinitionPreview', () => {
  function setup(model = () => Promise.reject<ArrayBuffer>(new Error('offline'))) {
    vi.stubGlobal('ResizeObserver', FakeResizeObserver);
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    const preview = new DefinitionPreview(
      document.createElement('div'),
      { model, backgroundColor: '#000' },
      backend,
    );
    const { engine } = preview as unknown as { readonly engine: ViewerEngine };
    const meshes = () => {
      const found: Mesh[] = [];
      engine.content.traverse((object) => {
        if (object instanceof Mesh) found.push(object as Mesh);
      });
      return found;
    };
    return { preview, engine, meshes };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('replaces the component and releases the previous one', async () => {
    const { preview, meshes } = setup();
    const material = { baseColour: '#b08d57', metalness: 1, roughness: 0.4 } as Material;
    preview.setMaterial(material);
    await preview.show(geometryOf('hex-bolt'));
    const [bolt] = meshes();
    expect((bolt?.material as MeshStandardMaterial).color.getHexString()).toBe('b08d57');

    await preview.show(geometryOf('washer'));
    expect(meshes()).toHaveLength(1);
    expect(meshes()[0]?.geometry).not.toBe(bolt?.geometry);
    expect(preview.resourceCounts).toEqual({ geometries: 1, materials: 1 });

    preview.destroy();
    expect(preview.resourceCounts).toEqual({ geometries: 0, materials: 0 });
  });

  it('frames an open shell around the centre of its occupied half and releases it', async () => {
    const { preview, engine, meshes } = setup();
    await preview.show({
      type: 'GENERATED',
      generator: 'shell-course',
      version: 1,
      parameters: {
        bottomDiameterMm: 12000,
        topDiameterMm: 10000,
        heightMm: 2000,
        wallThicknessMm: 250,
        sweepDegrees: 180,
      },
    });
    expect(engine.rig.controls.target.toArray()).toEqual([0, 1, -3]);
    expect(meshes()).toHaveLength(1);
    preview.destroy();
    expect(preview.resourceCounts).toEqual({ geometries: 0, materials: 0 });
  });

  it('moves the camera to the size of the component', async () => {
    const { preview, engine } = setup();
    const distance = () => engine.rig.camera.position.distanceTo(engine.rig.controls.target);
    await preview.show(geometryOf('washer'));
    const near = distance();
    await preview.show(geometryOf('flange'));
    expect(distance()).toBeGreaterThan(near * 2);
    preview.destroy();
  });

  it('changes the material without loading or moving the component', async () => {
    const { preview, engine, meshes } = setup();
    await preview.show(geometryOf('washer'));
    const [washer] = meshes();
    engine.rig.camera.position.x += 0.01;
    const position = engine.rig.camera.position.clone();
    preview.setMaterial({ baseColour: '#b08d57', metalness: 1, roughness: 0.4 } as Material);
    expect(meshes()).toEqual([washer]);
    expect((washer?.material as MeshStandardMaterial).color.getHexString()).toBe('b08d57');
    expect(engine.rig.camera.position).toEqual(position);
    expect(preview.resourceCounts).toEqual({ geometries: 1, materials: 1 });
    preview.destroy();
  });

  it('never shows the previous component while another one loads or after it failed', async () => {
    let fail: (error: Error) => void = () => undefined;
    const { preview, meshes } = setup(() => new Promise((_, reject) => (fail = reject)));
    const model: Geometry = { type: 'MODEL_FILE', url: '/api/v1/models/impeller' };
    await preview.show(geometryOf('washer'));
    const result = preview.show(model);
    expect(meshes()).toEqual([]);
    fail(new Error('offline'));
    await expect(result).rejects.toThrow('offline');
    expect(meshes()).toEqual([]);
    expect(preview.resourceCounts).toEqual({ geometries: 0, materials: 1 });
    preview.destroy();
  });

  it('ignores a component that arrives too late', async () => {
    const { preview, meshes } = setup();
    await preview.show(geometryOf('washer'));
    const [washer] = meshes();
    const late = preview.show(geometryOf('hex-bolt'));
    const latest = preview.show(geometryOf('washer'));
    await Promise.all([late, latest]);
    expect(meshes()).toHaveLength(1);
    expect(meshes()[0]?.geometry.attributes['position']?.count).toBe(
      washer?.geometry.attributes['position']?.count,
    );
    expect(preview.resourceCounts.geometries).toBe(1);

    const unfinished = preview.show(geometryOf('hex-bolt'));
    preview.destroy();
    await unfinished;
    expect(preview.resourceCounts).toEqual({ geometries: 0, materials: 0 });
  });
});
