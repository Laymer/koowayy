import {
  JOINT_ID,
  jointChunk,
  jointManifest,
  testId as uuid,
} from '../../frontend/src/app/rendering/testing/joint-scene';
import { example, type Schemas } from './examples';

type Definition = Schemas['Definition'];
type Occurrence = Schemas['Occurrence'];

const occurrence = example('OccurrencePage').items[0] as Occurrence;

export const FASTENER = uuid(1, 1);
export const VALVE = example('Category').id;
export const BOLT_M16 = uuid(2, 16);
export const HEATING = uuid(6, 1);
export const PUMP_TRAIN = uuid(6, 2);

/** A small catalogue with enough bolts for two result pages. Test data only. */
export class MockCatalogue {
  readonly plant = example('Plant');
  // Copies, because tests change them and the originals are shared by all tests of a worker.
  readonly manifest = structuredClone(jointManifest(this.plant.id));
  readonly chunk = structuredClone(jointChunk(this.plant.id));
  private readonly categories: Schemas['Category'][] = [
    example('Category'),
    {
      ...example('Category'),
      id: FASTENER,
      code: 'FASTENER',
      name: 'Fasteners',
      propertyMetadata: { threadPitchMm: { label: 'Thread pitch', unit: 'mm' } },
    },
  ];
  /** Two systems. The first contains a pump train, which contains the joint. */
  readonly assemblies = this.hierarchy();
  private readonly definitions: Definition[] = [
    example('Definition'),
    ...Array.from({ length: 30 }, (_, i) => this.bolt(i + 6)),
  ];
  private readonly occurrences: Occurrence[] = [0.2, 0.35, 0, 0.2, 0.2, 0.2, 0.2, 0.2].map(
    (percent, i) => ({
      ...occurrence,
      id: uuid(3, i + 1),
      definitionId: BOLT_M16,
      instanceCode: `J-101-B0${i + 1}`,
      failureProbability: {
        percent,
        period: 'YEAR',
        source: percent === 0.2 ? 'DEFINITION_DEFAULT' : 'INSTANCE_OVERRIDE',
      },
    }),
  );

  /** Answers like the backend, or returns undefined for something that does not exist. */
  respond({ pathname, searchParams: query }: URL): unknown {
    const path = pathname.replace('/api/v1', '');
    if (path === '/plants') return [this.plant];
    if (path === `/plants/${this.plant.id}`) return this.plant;
    if (path === `/plants/${this.plant.id}/scene`) return this.manifest;
    if (path.startsWith(`/plants/${this.plant.id}/scene/chunks/`)) return this.chunk;
    const [, assemblyId] = /\/assemblies(?:\/([^/]+))?$/.exec(path) ?? [];
    if (assemblyId) return this.assemblies.find(({ id }) => id === assemblyId);
    if (path.endsWith('/assemblies')) {
      const parentId = query.get('parentId');
      return this.assemblies.filter(({ parentAssemblyId }) => parentAssemblyId === parentId);
    }
    const [, partId, location] = /\/parts\/([^/]+)(\/location)?$/.exec(path) ?? [];
    if (partId) return location ? this.location(partId) : this.part(partId);
    if (path === '/catalogue/categories') return this.categories;
    if (path === '/catalogue/materials') return [example('Material')];
    if (path === '/catalogue/definitions') return this.search(query);
    const [, id, instances] = /^\/catalogue\/definitions\/([^/]+)(\/instances)?$/.exec(path) ?? [];
    const definition = this.definitions.find((candidate) => candidate.id === id);
    if (!definition || !instances) return definition;
    return paginate(
      this.occurrences.filter((occurrence) => occurrence.definitionId === id),
      query,
    );
  }

  private hierarchy(): Schemas['Assembly'][] {
    const [joint] = this.manifest.rootAssemblies;
    if (!joint) throw new Error('The scene has no assembly');
    const assembly = (id: string, parent: string | null, code: string, name: string) => ({
      ...example('Assembly'),
      id,
      parentAssemblyId: parent,
      code,
      name,
      plantId: this.plant.id,
      bounds: joint.bounds,
      directChildCount: 1,
      descendantPartCount: 35,
    });
    return [
      assembly(HEATING, null, 'HW', 'Hot water system'),
      assembly(PUMP_TRAIN, HEATING, 'P-101', 'Pump train P-101'),
      { ...assembly(JOINT_ID, PUMP_TRAIN, joint.code, joint.name), directChildCount: 0 },
      {
        ...assembly(uuid(6, 3), null, 'SAFE', 'Safety system'),
        directChildCount: 0,
        descendantPartCount: 0,
      },
    ];
  }

  private part(id: string): Schemas['Part'] | undefined {
    const instance = this.chunk.instances.find((candidate) => candidate.id === id);
    const definition = instance && this.chunk.definitions[instance.definitionId];
    if (!definition) return undefined;
    const [x = 0, y = 0, z = 0] = instance.worldMatrix.slice(12);
    const { parentAssemblyId, instanceCode, failureProbability } = instance;
    return {
      ...example('Part'),
      id,
      plantId: this.plant.id,
      parentAssemblyId,
      instanceCode,
      failureProbability,
      definition,
      position: { x, y, z },
    };
  }

  private location(partId: string): Schemas['Location'] | undefined {
    const part = this.part(partId);
    if (!part) return undefined;
    const { x, y, z } = part.position;
    const size = 0.05;
    return {
      plantId: this.plant.id,
      partId,
      assemblyPath: [HEATING, PUMP_TRAIN, part.parentAssemblyId].flatMap((id) =>
        this.assemblies
          .filter((assembly) => assembly.id === id)
          .map(({ code, name }) => ({ id, code, name })),
      ),
      bounds: {
        min: { x: x - size, y: y - size, z: z - size },
        max: { x: x + size, y: y + size, z: z + size },
      },
    };
  }

  private search(query: URLSearchParams): unknown {
    const text = (query.get('q') ?? '').toLowerCase();
    const sort = query.get('sort') === 'code' ? 'code' : 'name';
    const matches = this.definitions
      .filter(({ name, code }) => `${name}\n${code}`.toLowerCase().includes(text))
      .filter(({ categoryId }) => (query.get('categoryId') ?? categoryId) === categoryId)
      .filter(({ materialId }) => (query.get('materialId') ?? materialId) === materialId)
      .sort((a, b) => a[sort].localeCompare(b[sort], 'en', { numeric: true }));
    return paginate(matches, query);
  }

  private bolt(diameter: number): Definition {
    return {
      ...example('Definition'),
      id: uuid(2, diameter),
      code: `HB-M${diameter}`,
      name: `Hex bolt M${diameter}`,
      description: '',
      category: 'FASTENER',
      categoryId: FASTENER,
      weightKg: diameter ** 3 / 30_000,
      specificProperties: { threadPitchMm: 2, strengthClass: '8.8' },
    };
  }
}

function paginate(items: readonly unknown[], query: URLSearchParams): unknown {
  const page = Number(query.get('page') ?? 0);
  const size = Number(query.get('size') ?? 25);
  return {
    page,
    size,
    totalElements: items.length,
    items: items.slice(page * size, (page + 1) * size),
  };
}
