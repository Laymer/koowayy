import { InstancedMesh, Raycaster, Vector3 } from 'three';

export interface PickedInstance {
  readonly mesh: InstancedMesh;
  readonly instanceId: number;
}

/**
 * Closest visible instance on the ray. Only meshes whose bounds the ray crosses are examined, from
 * near to far, until no remaining one can be closer. The meshes must use world coordinates.
 */
export function pickClosest(
  raycaster: Raycaster,
  meshes: Iterable<InstancedMesh>,
): PickedInstance | null {
  const { ray, far } = raycaster;
  const point = new Vector3();
  const candidates: { mesh: InstancedMesh; distance: number }[] = [];
  for (const mesh of meshes) {
    const box = mesh.visible ? mesh.boundingBox : null;
    if (!box) continue;
    if (box.containsPoint(ray.origin)) candidates.push({ mesh, distance: 0 });
    else if (ray.intersectBox(box, point)) {
      candidates.push({ mesh, distance: point.distanceTo(ray.origin) });
    }
  }
  candidates.sort((a, b) => a.distance - b.distance);

  let closest: PickedInstance | null = null;
  for (const { mesh, distance } of candidates) {
    if (distance > raycaster.far) break;
    const hit = raycaster.intersectObject(mesh, false)[0];
    if (hit?.instanceId === undefined) continue;
    closest = { mesh, instanceId: hit.instanceId };
    raycaster.far = hit.distance; // Also skips instances that are further away.
  }
  raycaster.far = far;
  return closest;
}
