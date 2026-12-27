import { Box3, BufferGeometry, Vector3 } from 'three';
import { Geometry } from '../../core/contracts/api';

export type GeometryDescriptor = Geometry;

/** Semantic detail levels from plan section 9.4: 0 is the facility overview, 4 is fasteners. */
export type DetailLevel = 0 | 1 | 2 | 3 | 4;

export interface AttachmentPoint {
  readonly name: string;
  /** Local position in metres. */
  readonly position: Vector3;
  /** Unit vector pointing out of the component. */
  readonly direction: Vector3;
}

export interface GeometryPrimitive {
  readonly geometry: BufferGeometry;
  /** Named material slot, or null for the definition's own material. */
  readonly materialSlot: string | null;
}

/** Geometry in local metres. Whoever resolves it owns it and must dispose it. */
export interface ResolvedGeometry {
  readonly primitives: readonly GeometryPrimitive[];
  readonly bounds: Box3;
  readonly attachments: readonly AttachmentPoint[];
  dispose(): void;
}

export interface GeometryProvider {
  supports(descriptor: GeometryDescriptor): boolean;
  resolve(
    descriptor: GeometryDescriptor,
    level: DetailLevel,
    signal?: AbortSignal,
  ): Promise<ResolvedGeometry>;
}
