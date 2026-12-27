import { expect, test, type Page } from '@playwright/test';
import { identifyFixture, seedUuid } from '../../scripts/fixture.mjs';
import type { Schemas } from './examples';
import { canvas } from './scene';

/** Password of the account on a running deployment. Integrated tests are skipped without it. */
export const password = process.env['E2E_PASSWORD'] ?? '';
export const username = process.env['E2E_USERNAME'] ?? 'viewer';
/** Written by session.setup.ts. Contains the session cookie, so it must stay out of artifacts. */
export const SESSION_FILE = '.auth/session.json';

/** For tests that need a deployment and a signed-in user. */
export function useDeployment(): void {
  test.skip(password === '', 'E2E_PASSWORD is not set');
  test.use({ storageState: password === '' ? undefined : SESSION_FILE });
}

export type FixtureName = 'joint' | 'station' | 'nuclear' | 'city' | 'stress' | 'stress-million';
type Chunk = Schemas['SceneChunk'];
type Part = Chunk['instances'][number] & { readonly definition: Schemas['Definition'] };

async function getJson<T>(page: Page, url: string): Promise<T> {
  const response = await page.request.get(url);
  expect(response.status(), url).toBe(200);
  return (await response.json()) as T;
}

/** Count requested descriptors, including members sent together in one GET. */
export function requestedChunks(url: string): string[] {
  const { pathname, searchParams } = new URL(url);
  if (pathname.endsWith('/scene/chunks')) return searchParams.getAll('chunkId');
  const match = /\/scene\/chunks\/([^/]+)$/.exec(pathname);
  return match ? [match[1]!] : [];
}

/**
 * Reads the installed facility and skips the test if it is another one. Tests whose result would
 * be worthless when all of them skip set `required`, and fail instead.
 */
export async function openDeployment(page: Page, fixture: FixtureName, { required = false } = {}) {
  const plants = await getJson<Schemas['Plant'][]>(page, '/api/v1/plants');
  const actual = identifyFixture(plants);
  const installed =
    actual === fixture || (actual === 'demo' && ['station', 'nuclear', 'city'].includes(fixture));
  if (!installed && (required || actual === 'stress' || actual === 'stress-million')) {
    throw new Error(`Expected ${fixture}, found ${actual}`);
  }
  test.skip(!installed, `The ${fixture} is not installed`);
  const code = fixture === 'nuclear' ? 'MNP-001' : fixture === 'city' ? 'HBC-001' : 'KDH-001';
  const plant = plants.find((item) => item.code === code);
  if (!plant) throw new Error(`Missing facility ${code}`);
  const network =
    actual === 'demo' && (code === 'HBC-001' || code === 'MNP-001')
      ? plants.filter(({ code }) => code === 'HBC-001' || code === 'MNP-001')
      : [];
  const api = `/api/v1/plants/${plant.id}`;
  const manifest = await getJson<Schemas['SceneManifest']>(page, `${api}/scene`);
  const parts = manifest.rootAssemblies.reduce((sum, root) => sum + root.descendantPartCount, 0);
  expect(manifest.plantId).toBe(plant.id);
  expect(manifest.sceneRevision).toBe(plant.sceneRevision);
  expect(parts).toBe(plant.partCount);
  return {
    plant,
    fixture: actual,
    network,
    displayParts: network.length ? network.reduce((sum, p) => sum + p.partCount, 0) : parts,
    api,
    manifest,
    parts,
    path: `/plants/${plant.id}`,
    get: <T>(url: string) => getJson<T>(page, `${api}${url}`),
    /** Direct lookups keep the full campus out of browser test memory. */
    part: async (instanceCode: string) => {
      const id = seedUuid('instance', instanceCode, plant.code);
      const part = await getJson<Schemas['Part']>(page, `${api}/parts/${id}`);
      expect(part).toMatchObject({ id, instanceCode, plantId: plant.id });
      return part;
    },
    /** For small fixtures only. Read the same chunks that the viewer uses. */
    allParts: async (): Promise<Part[]> => {
      if (actual === 'stress' || actual === 'stress-million') throw new Error('Use direct lookups');
      const all: Part[] = [];
      let level = manifest.rootChunks;
      while (level.length > 0) {
        const chunks = await Promise.all(
          level.map(({ id }) =>
            getJson<Chunk>(page, `${api}/scene/chunks/${id}?revision=${manifest.sceneRevision}`),
          ),
        );
        for (const { instances, definitions } of chunks) {
          for (const instance of instances) {
            const definition = definitions[instance.definitionId];
            if (definition) all.push({ ...instance, definition });
          }
        }
        level = chunks.flatMap(({ children }) => children);
      }
      return all;
    },
  };
}

type Deployment = Awaited<ReturnType<typeof openDeployment>>;

export async function openCard(page: Page, { plant, path, network, displayParts }: Deployment) {
  const card = page.getByRole('listitem').filter({ hasText: plant.code });
  const name = network.length ? 'Mátra & Harbor City' : plant.name;
  if (network.length) {
    await expect(card).toContainText('MNP-001');
    await expect(card).toContainText('HBC-001');
    await expect(card.getByRole('link')).toHaveCount(1);
  } else await expect(card).toContainText(plant.description);
  const assemblies = network.length
    ? network.reduce((sum, p) => sum + p.assemblyCount, 0)
    : plant.assemblyCount;
  await expect(card.locator('dd')).toHaveText(
    [assemblies, displayParts].map((value) => value.toLocaleString('en')),
  );
  await card.getByRole('link', { name: `Open facility ${name}`, exact: true }).click();
  if (network.length && plant.code === 'HBC-001') {
    await page
      .getByRole('group', { name: 'Assembly site' })
      .getByRole('button', { name: 'Harbor City' })
      .click();
  }
  await expect(page).toHaveURL(path);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
  await expect(canvas(page)).toBeVisible();
}

/** Two identical neighbours on the same flange, one with an individual override. */
export function neighbouringBolts(parts: readonly Part[]): [Part, Part] {
  const bolts = parts.filter((part) => part.definition.code === 'PW-HB-M16');
  for (const bolt of bolts) {
    if (bolt.failureProbability.source !== 'INSTANCE_OVERRIDE') continue;
    const neighbour = bolts.find(
      ({ id, parentAssemblyId, definitionId, failureProbability }) =>
        id !== bolt.id &&
        parentAssemblyId === bolt.parentAssemblyId &&
        definitionId === bolt.definitionId &&
        failureProbability.percent !== bolt.failureProbability.percent,
    );
    if (neighbour) return [bolt, neighbour];
  }
  throw new Error('No neighbouring bolts with different probabilities');
}
