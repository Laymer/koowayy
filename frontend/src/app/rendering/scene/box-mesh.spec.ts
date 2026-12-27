import { Vector3 } from 'three';
import { SceneAssembly } from '../../core/contracts/api';
import { MaterialRegistry } from '../materials/material-registry';
import { StationScene } from '../testing/station-scene';
import { BoxMesh } from './box-mesh';
import { ProxyLayer } from './proxy-layer';

/** Boxes of all systems of a small station. */
function layerOf(systems: number, registry = new MaterialRegistry()) {
  const manifest = new StationScene('plant', { systems, jointsPerSystem: 1 }).manifest();
  const assemblies: readonly SceneAssembly[] = manifest.rootAssemblies;
  const layer = new ProxyLayer({ ...manifest, assemblies }, registry);
  return { layer, ids: manifest.proxies.map(({ assemblyId }) => assemblyId) };
}

describe('BoxMesh', () => {
  it('draws the boxes of all layers together', () => {
    const boxes = new BoxMesh();
    expect(boxes.visible).toBe(false);
    const small = layerOf(2);
    const large = layerOf(5);
    boxes.addLayer(small.layer);
    boxes.addLayer(large.layer);
    boxes.refresh();
    expect(boxes.visible).toBe(true);
    expect(boxes.geometry.instanceCount).toBe(7);

    boxes.removeLayer(large.layer);
    boxes.removeLayer(large.layer); // Has no effect any more.
    boxes.refresh();
    expect(boxes.geometry.instanceCount).toBe(2);
    boxes.removeLayer(small.layer);
    boxes.refresh();
    expect(boxes.visible).toBe(false);
    boxes.dispose();
  });

  it('follows boxes that are hidden and shown again', () => {
    const boxes = new BoxMesh();
    const { layer, ids } = layerOf(3);
    const [first = '', ...others] = ids;
    boxes.addLayer(layer);
    boxes.refresh();
    layer.setVisible(first, false);
    boxes.refresh();
    expect(boxes.geometry.instanceCount).toBe(2);
    for (const id of others) layer.setVisible(id, false);
    boxes.refresh();
    expect(boxes.visible).toBe(false);
    layer.setVisible(first, true);
    boxes.refresh();
    expect(boxes.visible).toBe(true);
    expect(boxes.geometry.instanceCount).toBe(1);
    const center = layer.find(first)?.bounds.getCenter(new Vector3());
    expect(boxes.geometry.boundingSphere?.center.distanceTo(center ?? new Vector3())).toBeCloseTo(
      0,
    );
    boxes.dispose();
  });

  it('copies boxes only after a change', () => {
    const boxes = new BoxMesh();
    const { layer, ids } = layerOf(3);
    boxes.addLayer(layer);
    boxes.refresh();
    const sphere = boxes.geometry.boundingSphere;
    boxes.refresh();
    layer.setVisible(ids[0] ?? '', true); // Is visible already.
    boxes.refresh();
    expect(boxes.geometry.boundingSphere).toBe(sphere);
    layer.setVisible(ids[0] ?? '', false);
    boxes.refresh();
    expect(boxes.geometry.boundingSphere).not.toBe(sphere);
    boxes.dispose();
  });

  it('releases its memory and stops following the layers', () => {
    const boxes = new BoxMesh();
    const { layer } = layerOf(1);
    boxes.addLayer(layer);
    const released = vi.fn();
    boxes.geometry.addEventListener('dispose', released);
    boxes.material.addEventListener('dispose', released);
    boxes.customDepthMaterial.addEventListener('dispose', released);
    expect(boxes.bytes).toBeGreaterThan(0);
    boxes.dispose();
    expect(released).toHaveBeenCalledTimes(3);
    expect(layer.onChange).toBeNull();
  });
});
