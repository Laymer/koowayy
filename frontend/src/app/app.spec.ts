import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ErrorHandler } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, Routes } from '@angular/router';
import { App } from './app';
import { appConfig } from './app.config';
import { routes } from './app.routes';
import { WebglSupport } from './core/configuration/webgl-support';
import { User } from './core/contracts/api';
import { UNEXPECTED_ERROR_MESSAGE } from './core/errors/global-error-handler';
import { ApiClient } from './core/http/api-client';
import { apiSceneSource } from './features/explorer/api-scene-source';
import { FacilityViewers } from './features/explorer/facility-viewers';
import { SceneListener } from './rendering/scene-viewer';
import { jointChunk } from './rendering/testing/joint-scene';

const viewer: User = {
  id: '9287cf4d-40fd-4a56-9fb0-bee18f8423cd',
  username: 'viewer',
  roles: ['VIEWER'],
};
const unauthorized = { status: 401, statusText: 'Unauthorized' };

describe('App', () => {
  let fixture: ComponentFixture<App>;
  let http: HttpTestingController;
  let router: Router;

  const element = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => element().querySelector(selector)?.textContent.trim();

  /** Lets promises, navigation and rendering finish. whenStable() would wait for open requests. */
  const settle = async () => {
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    }
  };

  const answer = async (url: string, body: object | null, failure?: typeof unauthorized) => {
    http.expectOne(`/api/v1${url}`).flush(body, failure);
    await settle();
  };

  const open = async (url: string) => {
    TestBed.configureTestingModule({
      providers: [...appConfig.providers, provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(App);
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    void router.navigateByUrl(url);
    await settle();
  };

  const submit = async (username: string, password: string) => {
    for (const [id, value] of Object.entries({ username, password })) {
      const input = element().querySelector<HTMLInputElement>(`#${id}`);
      if (!input) throw new Error(`missing ${id}`);
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }
    element().querySelector<HTMLButtonElement>('button[type=submit]')?.click();
    await settle();
  };

  // Load every page up front, so that no test depends on how long the first import takes.
  beforeAll(async () => {
    const load = async (list: Routes): Promise<void> => {
      for (const route of list) {
        await route.loadComponent?.();
        await load(route.children ?? []);
      }
    };
    await load(routes);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    sessionStorage.clear();
    // Pages also load their own data, which these tests ignore.
    expect(http.match(({ url }) => url.includes('/auth/'))).toEqual([]);
  });

  it.each([
    ['/', 'Facilities'],
    ['/plants', 'Facilities'],
    ['/catalogue', 'Catalogue'],
  ])('restores the session and opens %s', async (url, heading) => {
    await open(url);
    expect(text('h1')).toBeUndefined();
    await answer('/auth/me', viewer);
    expect(text('h1')).toBe(heading);
    expect(text('.username')).toBe('viewer');
  });

  it('opens the chosen card and clears the old selection during a facility switch', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    await open('/plants');
    const viewers = TestBed.inject(FacilityViewers);
    const prepare = vi.spyOn(viewers, 'prepare').mockResolvedValue(undefined);
    const show = vi.spyOn(viewers, 'show').mockImplementation(
      () =>
        ({
          select: vi.fn(),
          preview: vi.fn(),
          partsOf: () => [],
        }) as unknown as ReturnType<FacilityViewers['show']>,
    );
    const hide = vi.spyOn(viewers, 'hide').mockImplementation(() => undefined);
    await answer('/auth/me', viewer);
    const first = { id: 'a', name: 'East', code: 'A', assemblyCount: 2, partCount: 35 };
    const second = { id: 'b', name: 'West', code: 'B', assemblyCount: 5, partCount: 350 };
    await answer('/plants', [first, second]);
    const cards = element().querySelectorAll<HTMLAnchorElement>('kw-plants-page li a');
    expect(Array.from(cards, (link) => link.getAttribute('aria-label'))).toEqual([
      'Open facility East',
      'Open facility West',
    ]);
    await vi.waitFor(() => {
      expect(prepare).toHaveBeenCalledWith('a', 'idle');
    });
    cards[1]?.focus();
    await vi.waitFor(() => {
      expect(prepare).toHaveBeenLastCalledWith('b', 'chosen');
    });
    cards[1]?.click();
    await settle();
    expect(router.url).toBe('/plants/b');
    await answer('/plants/b', second);
    const assembly = jointChunk('b').assemblies[0];
    if (!assembly) throw new Error('Missing test assembly');
    await answer('/plants/b/assemblies', [{ ...assembly, parentAssemblyId: null }]);
    element().querySelector<HTMLElement>('[role=treeitem]')?.click();
    await settle();
    const listener: SceneListener | undefined = show.mock.calls[0]?.[2];
    listener?.onHover({ kind: 'assembly', id: assembly.id, assembly }, null);
    await settle();
    expect(text('kw-assembly-inspector h2')).toBe(assembly.code);
    expect(text('[role=tooltip] strong')).toBe(assembly.code);
    expect(text('nav[aria-label="Selected assembly"]')).toContain(assembly.name);

    await router.navigateByUrl('/plants/a?assembly=other');
    await settle();
    expect(hide).toHaveBeenCalledWith('b', show.mock.results[0]?.value);
    expect(show.mock.calls.map(([id]) => id)).toEqual(['b', 'a']);
    expect(text('kw-assembly-inspector h2')).toBeUndefined();
    expect(text('[role=tooltip]')).toBeUndefined();
    expect(text('nav[aria-label="Selected assembly"]')).toBeUndefined();
    await answer('/plants/a', first);
    expect(text('h1')).toBe('East');
    expect(text('[role=treeitem]')).toBeUndefined();
    fixture.destroy();
  });

  it('shows unknown addresses as not found', async () => {
    await open('/unknown');
    expect(text('h1')).toBe('Page not found');
  });

  it('asks anonymous users to sign in, then returns to the requested page', async () => {
    await open('/catalogue');
    await answer('/auth/me', null, unauthorized);
    expect(router.url).toBe('/login?returnUrl=%2Fcatalogue');

    await submit('viewer', 'correct');
    expect(text('button[type=submit]')).toBe('Signing in…');
    await answer('/auth/csrf', { headerName: 'X-XSRF-TOKEN', token: 't' });
    await answer('/auth/login', viewer);
    expect(router.url).toBe('/catalogue');
  });

  it('checks for empty fields without contacting the server', async () => {
    await open('/login');
    await answer('/auth/me', null, unauthorized);
    await submit('', '');
    expect(text('#username-error')).toBe('Enter your username.');
    expect(text('#password-error')).toBe('Enter your password.');
    expect(element().querySelector('#username')?.getAttribute('aria-invalid')).toBe('true');
  });

  it.each([
    [401, 'The username or password is incorrect.'],
    [429, 'Too many attempts. Wait a moment, then try again.'],
    [503, 'koowayy cannot be reached. Try again in a moment.'],
    [500, 'Sign-in failed. Try again.'],
  ])('explains login failure %d and clears the password', async (status, message) => {
    await open('/login');
    await answer('/auth/me', null, unauthorized);
    await submit('viewer', 'wrong');
    await answer('/auth/csrf', { headerName: 'X-XSRF-TOKEN', token: 't' });
    await answer('/auth/login', null, { status, statusText: 'Failure' });

    expect(text('form [role=alert]')).toBe(message);
    expect(element().querySelector<HTMLInputElement>('#password')?.value).toBe('');
    expect(element().querySelector<HTMLInputElement>('#username')?.value).toBe('viewer');
    expect(text('#password-error')).toBe('');
    expect(router.url).toBe('/login');
  });

  it('offers a retry when the session cannot be checked', async () => {
    const outage = {
      status: 503,
      statusText: 'Unavailable',
      headers: { 'Retry-After': '60' },
    };
    await open('/catalogue?q=m16');
    await answer('/auth/me', null, outage);
    // The login page must not ask again before the user does.
    http.expectNone('/api/v1/auth/me');
    expect(router.url).toBe('/login?reason=unavailable&returnUrl=%2Fcatalogue%3Fq%3Dm16');
    expect(text('.notice')).toContain('cannot be reached');

    // The link still works after another failure.
    element().querySelector<HTMLAnchorElement>('.notice a')?.click();
    await settle();
    await answer('/auth/me', null, outage);
    http.expectNone('/api/v1/auth/me');

    element().querySelector<HTMLAnchorElement>('.notice a')?.click();
    await settle();
    await answer('/auth/me', viewer);
    expect(router.url).toBe('/catalogue?q=m16');
    expect(text('h1')).toBe('Catalogue');
  });

  it.each([
    ['/catalogue?q=m16', '/catalogue?q=m16'],
    ['//evil.example/phish', '/plants'],
  ])('retries %s at %s', async (returnUrl, target) => {
    await open(`/login?reason=unavailable&returnUrl=${encodeURIComponent(returnUrl)}`);
    // Opening this address directly is not a redirect, so the session is checked.
    await answer('/auth/me', null, { status: 503, statusText: 'Unavailable' });
    const link = element().querySelector<HTMLAnchorElement>('.notice a');
    expect(link?.getAttribute('href')).toBe(target);

    link?.click();
    await settle();
    await answer('/auth/me', viewer);
    expect(router.url).toBe(target);
  });

  it('keeps signed-in users away from the login page', async () => {
    await open('/login');
    await answer('/auth/me', viewer);
    expect(router.url).toBe('/plants');
  });

  const signOut = async () => {
    element().querySelector<HTMLButtonElement>('.account button')?.click();
    await settle();
  };
  const retryButton = () => element().querySelector<HTMLButtonElement>('main > button');

  it('signs out', async () => {
    await open('/plants');
    await answer('/auth/me', viewer);
    await signOut();
    // The page is gone before the server has answered.
    expect(router.url).toBe('/login');
    expect(element().querySelector('kw-app-shell')).toBeNull();
    expect(text('main > button')).toBe('Signing out…');
    await answer('/auth/csrf', { headerName: 'X-XSRF-TOKEN', token: 't' });
    await answer('/auth/logout', null);
    expect(router.url).toBe('/login');
    expect(text('.notice')).toBeUndefined();
    expect(retryButton()).toBeNull();
    expect(element().querySelector<HTMLElement>('form')?.hidden).toBe(false);
    expect(sessionStorage.length).toBe(0);
  });

  it.each([
    ['token', 500],
    ['token', 503],
    ['logout', 503],
  ])('leaves the retry to the user when the %s request fails with %d', async (stage, status) => {
    const failure = { status, statusText: 'Failure' };
    const token = { headerName: 'X-XSRF-TOKEN', token: 't' };
    await open('/catalogue');
    await answer('/auth/me', viewer);
    await signOut();
    if (stage === 'logout') await answer('/auth/csrf', token);
    await answer(stage === 'token' ? '/auth/csrf' : '/auth/logout', null, failure);

    expect(router.url).toBe('/login');
    expect(text('main > [role=alert]')).toContain('Sign-out could not be confirmed');
    expect(element().querySelector<HTMLElement>('form')?.hidden).toBe(true);
    // The session may still exist, but its pages stay closed until the user has decided.
    await router.navigateByUrl('/catalogue');
    await settle();
    expect(router.url).toBe('/login?returnUrl=%2Fcatalogue');

    retryButton()?.click();
    retryButton()?.click();
    await settle();
    expect(retryButton()?.getAttribute('aria-disabled')).toBe('true');
    expect(text('main > [role=alert]')).toBe('');
    await answer('/auth/csrf', token);
    await answer('/auth/logout', null, unauthorized); // The first request did end the session.
    expect(retryButton()).toBeNull();
    expect(text('.notice')).toBeUndefined();

    await submit('viewer', 'correct');
    await answer('/auth/csrf', token);
    await answer('/auth/login', viewer);
    expect(router.url).toBe('/catalogue');
  });

  it('cancels the open reads of the page that signing out closes', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await open('/plants/a?assembly=b');
    await answer('/auth/me', viewer);
    const model = new AbortController();
    const download = apiSceneSource(TestBed.inject(ApiClient), 'a').model(
      '/api/v1/models/1',
      model.signal,
    );
    const reads = http.match(({ url }) => !url.includes('/auth/'));
    const urls = reads.map(({ request }) => request.url);
    expect(urls).toContain('/api/v1/plants/a/assemblies');
    expect(urls).toContain('/api/v1/plants/a/assemblies/b');
    await signOut();
    model.abort(); // The viewer does this, but cannot be created without WebGL.
    await expect(download).rejects.toThrow();
    expect(router.url).toBe('/login');
    expect(reads.filter(({ cancelled }) => !cancelled)).toEqual([]);
    await answer('/auth/csrf', { headerName: 'X-XSRF-TOKEN', token: 't' });
    await answer('/auth/logout', null);
  });

  it('does not restore the session after a reload while sign-out is unconfirmed', async () => {
    await open('/plants');
    await answer('/auth/me', viewer);
    await signOut();
    await answer('/auth/csrf', null, { status: 503, statusText: 'Unavailable' });
    fixture.destroy();
    TestBed.resetTestingModule();

    await open('/catalogue');
    http.expectNone('/api/v1/auth/me');
    expect(router.url).toBe('/login?returnUrl=%2Fcatalogue');
    expect(text('main > [role=alert]')).toContain('Sign-out could not be confirmed');
    expect(text('main > button')).toBe('Retry sign-out');
  });

  it('closes the page when browser storage is blocked', async () => {
    const blocked = () => {
      throw new DOMException('Blocked', 'SecurityError');
    };
    vi.stubGlobal('sessionStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
    await open('/plants');
    await answer('/auth/me', viewer);
    await signOut();
    await answer('/auth/csrf', null, { status: 503, statusText: 'Unavailable' });
    expect(text('main > [role=alert]')).toContain('Sign-out could not be confirmed');
    retryButton()?.click();
    await settle();
    await answer('/auth/csrf', { headerName: 'X-XSRF-TOKEN', token: 't' });
    await answer('/auth/logout', null);
    expect(retryButton()).toBeNull();
    vi.unstubAllGlobals();
  });

  it('returns to the login page once when the session expires', async () => {
    await open('/catalogue');
    await answer('/auth/me', viewer);
    const api = TestBed.inject(ApiClient);
    const failures: unknown[] = [];
    const onError = { error: (error: unknown) => failures.push(error) };
    api.get('/plants').subscribe(onError);
    api.get('/plants/{id}', { path: { id: '1' } }).subscribe(onError);
    http.expectOne('/api/v1/plants').flush(null, unauthorized);
    http.expectOne('/api/v1/plants/1').flush(null, unauthorized);
    await settle();

    expect(failures).toHaveLength(2);
    expect(router.url).toBe('/login?reason=expired&returnUrl=%2Fcatalogue');
    expect(text('.notice')).toContain('Your session has expired.');
  });

  it('explains missing WebGL 2 support only when it is missing', async () => {
    await open('/plants');
    await answer('/auth/me', viewer);
    expect(text('[role=note]')).toBeUndefined(); // Not known yet.

    const support = TestBed.inject(WebglSupport);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    support.check();
    await settle();
    expect(text('[role=note]')).toContain('WebGL 2 is unavailable');
    expect(text('footer')).toBe('WebGL 2 unavailable');

    support.confirm();
    await settle();
    expect(text('[role=note]')).toBeUndefined();
    expect(text('footer')).toBe('WebGL 2 available');
  });

  it('presents unhandled errors safely and lets the user dismiss them', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await open('/unknown');
    const error = new Error('secret internal detail');
    TestBed.inject(ErrorHandler).handleError(error);
    await settle();

    expect(text('kw-error-banner')).toContain(UNEXPECTED_ERROR_MESSAGE);
    expect(text('kw-error-banner')).not.toContain('secret internal detail');
    expect(consoleError).toHaveBeenCalledWith(error);

    element().querySelector<HTMLButtonElement>('kw-error-banner button')?.click();
    await settle();
    expect(text('kw-error-banner')).toBe('');
    consoleError.mockRestore();
  });
});
