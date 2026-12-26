import {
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

/** A small catalogue with enough bolts for two result pages. Test data only. */
export class MockCatalogue {
  readonly plant = example('Plant');
  readonly manifest = jointManifest(this.plant.id);
  readonly chunk = jointChunk(this.plant.id);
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
