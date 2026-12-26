import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { openDeployment, password, useDeployment, username } from '../../support/facility';
import { signIn } from '../../support/login';

/** The same checks for Compose and kind. See DEPLOYMENT.md for the commands. */
useDeployment();

/** Selects one half of the restart check. The operator restarts the application in between. */
const stage = process.env['E2E_RESTART_STAGE'] ?? '';
if (!['', 'before', 'after'].includes(stage)) {
  throw new Error('E2E_RESTART_STAGE must be "before" or "after"');
}

const GUEST = { cookies: [], origins: [] };

const approved = JSON.parse(
  readFileSync(
    new URL('../../../assets/approved/closed-impeller-200.model.json', import.meta.url),
    'utf8',
  ),
) as { readonly id: string; readonly processedSha256: string };
const MODEL_URL = `/api/v1/models/${approved.id}`;

/** Finds the spare impeller, which is drawn from the imported model. */
async function findImpeller(page: Page) {
  const { path, allParts } = await openDeployment(page, 'station');
  const part = (await allParts()).find(
    ({ definition: { geometry }, instanceCode }) =>
      geometry.type === 'MODEL_FILE' &&
      geometry.url === MODEL_URL &&
      !instanceCode.includes('PUMP'),
  );
  if (!part) throw new Error('The station has no spare impeller with the approved model');
  return { part, path: `${path}?part=${part.id}` };
}

async function expectLinkedPart(page: Page, path: string, code: string): Promise<void> {
  await expect(page).toHaveURL(path);
  const inspector = page.getByRole('complementary', { name: 'Selected part' });
  await expect(inspector.getByRole('heading', { name: code, exact: true })).toBeVisible();
  // The scene has loaded too, not only the details.
  await expect(page.getByText(/^[\d,]+( of [\d,]+)? parts shown$/)).toBeVisible({
    timeout: 30_000,
  });
}

async function expectLogin(page: Page, returnUrl: string): Promise<void> {
  await expect(page).toHaveURL(
    (url) => url.pathname === '/login' && url.searchParams.get('returnUrl') === returnUrl,
  );
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
}

test.describe('deployed station', () => {
  test.skip(stage !== '', 'Only the restart check runs in this mode');

  test('a linked component survives a browser refresh', async ({ page }) => {
    const { part } = await findImpeller(page);
    const path = `/catalogue?definition=${part.definition.id}`;
    const details = page.getByRole('complementary', { name: 'Component details' });
    for (const load of [() => page.goto(path), () => page.reload()]) {
      expect((await load())?.status()).toBe(200);
      await expect(page).toHaveURL(path);
      await expect(page.getByRole('heading', { level: 1, name: 'Catalogue' })).toBeVisible();
      await expect(details.getByRole('heading', { name: part.definition.name })).toBeVisible();
    }
  });

  test('a linked part survives a browser refresh', async ({ page }) => {
    const { part, path } = await findImpeller(page);
    for (const load of [() => page.goto(path), () => page.reload()]) {
      expect((await load())?.status()).toBe(200);
      await expectLinkedPart(page, path, part.instanceCode);
    }
  });

  test('a viewer receives the approved model', async ({ page }) => {
    const { part, path } = await findImpeller(page);
    const [shown] = await Promise.all([
      page.waitForResponse((response) => new URL(response.url()).pathname === MODEL_URL),
      page.goto(path),
    ]);
    expect(shown.status()).toBe(200);
    await expectLinkedPart(page, path, part.instanceCode);

    const response = await page.request.get(MODEL_URL);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('model/gltf-binary');
    expect(response.headers()['cache-control']).toContain('no-store');
    const glb = await response.body();
    expect(glb.toString('latin1', 0, 4)).toBe('glTF');
    expect(glb.readUInt32LE(8), 'length in the GLB header').toBe(glb.length);
    expect(createHash('sha256').update(glb).digest('hex')).toBe(approved.processedSha256);
  });

  test('a guest receives neither the model nor the linked part', async ({ browser, page }) => {
    const { path } = await findImpeller(page);
    const context = await browser.newContext({ storageState: GUEST });
    try {
      const response = await context.request.get(MODEL_URL);
      expect(response.status()).toBe(401);
      expect(response.headers()['content-type']).toContain('application/problem+json');
      expect(await response.json()).toMatchObject({ code: 'AUTHENTICATION_REQUIRED' });

      const guest = await context.newPage();
      const models: string[] = [];
      guest.on('request', (request) => {
        if (request.url().includes('/api/v1/models/')) models.push(request.url());
      });
      await guest.goto(path);
      await expectLogin(guest, path);
      expect(models).toEqual([]);
    } finally {
      await context.close();
    }
  });
});

interface SavedVisit {
  readonly path: string;
  readonly code: string;
  readonly storageState: Awaited<ReturnType<BrowserContext['storageState']>>;
}

/**
 * Separate from the shared session, which every run replaces. Each origin has its own file, so a
 * visit to Compose cannot be continued in kind.
 */
function visitFile(baseURL: string | undefined): string {
  if (!baseURL) throw new Error('No base URL');
  return `.auth/restart-${new URL(baseURL).host.replace(/[^\w.-]/g, '-')}.json`;
}

test.describe('application restart', () => {
  test('saves a signed-in visit', async ({ baseURL, page }) => {
    test.skip(stage !== 'before', 'E2E_RESTART_STAGE is not "before"');
    const { part, path } = await findImpeller(page);
    await page.goto(path);
    await expectLinkedPart(page, path, part.instanceCode);
    const visit: SavedVisit = {
      path,
      code: part.instanceCode,
      storageState: await page.context().storageState(),
    };
    await writeFile(visitFile(baseURL), JSON.stringify(visit), { mode: 0o600 });
  });

  test('returns to the linked part after signing in again', async ({ baseURL, browser }) => {
    test.skip(stage !== 'after', 'E2E_RESTART_STAGE is not "after"');
    const file = visitFile(baseURL);
    const visit = JSON.parse(await readFile(file, 'utf8')) as SavedVisit;
    const context = await browser.newContext({ storageState: visit.storageState });
    try {
      // Sessions are kept in memory, so the old cookie must have become worthless.
      const old = await context.request.get('/api/v1/auth/me');
      expect(old.status(), 'the old session, which ends when the application restarts').toBe(401);

      const page = await context.newPage();
      await page.goto(visit.path);
      await expectLogin(page, visit.path);
      await signIn(page, username, password);
      await expectLinkedPart(page, visit.path, visit.code);

      await page.reload();
      await expectLinkedPart(page, visit.path, visit.code);
      expect((await context.request.get('/api/v1/auth/me')).status()).toBe(200);
    } finally {
      await context.close();
    }
    await rm(file);
  });
});
