import { BufferGeometry, Vector3 } from 'three';
import { AttachmentPoint, DetailLevel } from '../geometry-provider';
import { Parameters } from './parameters';

export interface GeneratedPart {
  readonly geometry: BufferGeometry;
  readonly attachments: readonly AttachmentPoint[];
}

/** Creates one physical component from its parameters, in local metres. */
export type Generator = (parameters: Parameters, level: DetailLevel) => GeneratedPart;

/** Generators keyed by `name@version`. A visibly different result needs a new version. */
export type GeneratorGroup = Readonly<Record<string, Generator>>;

const MM = 0.001;

/** Scales a geometry that was built in millimetres. */
export function fromMillimetres(geometry: BufferGeometry): BufferGeometry {
  return geometry.scale(MM, MM, MM);
}

/** Attachment on the local Y axis. */
export function axisAttachment(name: string, heightMm: number, up: boolean): AttachmentPoint {
  return {
    name,
    position: new Vector3(0, heightMm * MM, 0),
    direction: new Vector3(0, up ? 1 : -1, 0),
  };
}

/** Number of straight segments that approximate a full circle. */
export function circleSegments(level: DetailLevel): number {
  return level >= 4 ? 48 : level === 3 ? 32 : 16;
}
