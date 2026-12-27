import { expect, test, type Page } from '@playwright/test';
import { identifyFixture } from '../../scripts/fixture.mjs';
import type { Schemas } from './examples';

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

export type FixtureName = 'joint' | 'station';
type Chunk = Schemas['SceneChunk'];
type Part = Chunk['instances'][number] & { readonly definition: Schemas['Definition'] };

async function getJson<T>(page: Page, url: string): Promise<T> {
  const response = await page.request.get(url);
  expect(response.status(), url).toBe(200);
  return (await response.json()) as T;
}

/**
 * Reads the installed facility and skips the test if it is another one. Tests whose result would
 * be worthless when all of them skip set `required`, and fail instead.
 */
export async function openDeployment(page: Page, fixture: FixtureName, { required = false } = {}) {
  const plants = await getJson<Schemas['Plant'][]>(page, '/api/v1/plants');
  const actual = identifyFixture(plants);
  if (actual === 'stress' || actual === 'stress-million' || (required && actual !== fixture)) {
    throw new Error(`Expected ${fixture}, found ${actual}`);
  }
  test.skip(actual !== fixture, `The ${fixture} is not installed`);
  const [plant] = plants;
  if (!plant) throw new Error('No facility is installed');
  const api = `/api/v1/plants/${plant.id}`;
  const manifest = await getJson<Schemas['SceneManifest']>(page, `${api}/scene`);
  const parts = manifest.rootAssemblies.reduce((sum, root) => sum + root.descendantPartCount, 0);
  expect(manifest.plantId).toBe(plant.id);
  expect(manifest.sceneRevision).toBe(plant.sceneRevision);
  expect(parts).toBe(plant.partCount);
  return {
    api,
    manifest,
    parts,
    path: `/plants/${plant.id}`,
    get: <T>(url: string) => getJson<T>(page, `${api}${url}`),
    /** All parts of the facility, read from the same chunks that the viewer uses. */
    allParts: async (): Promise<Part[]> => {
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
