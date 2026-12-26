import { Box3, Vector3 } from 'three';
import { Bounds } from '../../core/contracts/api';

export function toBox({ min, max }: Bounds): Box3 {
  return new Box3(new Vector3(min.x, min.y, min.z), new Vector3(max.x, max.y, max.z));
}
