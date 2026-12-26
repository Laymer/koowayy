import { Box3 } from 'three';
import {
  DetailLevel,
  GeometryDescriptor,
  GeometryProvider,
  ResolvedGeometry,
} from '../geometry-provider';
import { Generator } from './generator';
import { equipmentGenerators } from './equipment';
import { jointGenerators } from './joint';
import { pipeworkGenerators } from './pipework';
import { structureGenerators } from './structure';

const GENERATORS: ReadonlyMap<string, Generator> = new Map(
  [jointGenerators, pipeworkGenerators, structureGenerators, equipmentGenerators].flatMap((group) =>
    Object.entries(group),
  ),
);

/** Creates geometry from the parameters in the catalogue. */
export class ProceduralGeometryProvider implements GeometryProvider {
  supports(descriptor: GeometryDescriptor): boolean {
    return this.find(descriptor) !== undefined;
  }

  resolve(descriptor: GeometryDescriptor, level: DetailLevel): Promise<ResolvedGeometry> {
    return new Promise((resolve) => {
      const generator = this.find(descriptor);
      if (!generator || descriptor.type !== 'GENERATED') throw new Error('Unsupported geometry');
      const { geometry, attachments } = generator(descriptor.parameters, level);
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      resolve({
        primitives: [{ geometry, materialSlot: null }],
        bounds: geometry.boundingBox ?? new Box3(),
        attachments,
        dispose: () => {
          geometry.dispose();
        },
      });
    });
  }

  private find(descriptor: GeometryDescriptor): Generator | undefined {
    return descriptor.type === 'GENERATED'
      ? GENERATORS.get(`${descriptor.generator}@${String(descriptor.version)}`)
      : undefined;
  }
}
