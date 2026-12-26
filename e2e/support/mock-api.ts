import type { Page, Route } from '@playwright/test';
import { example } from './examples';
import { MockCatalogue } from './mock-catalogue';

type Handler = (route: Route, url: URL) => Promise<void> | void;

export const credentials = { username: 'viewer', password: 'correct horse+battery&staple' };

/** Simulates the API in the browser. The application under test is unchanged. */
export class MockApi {
  signedIn = false;
  readonly catalogue = new MockCatalogue();
  readonly requests: string[] = [];
  private readonly handlers = new Map<string, Handler>();

  static async install(page: Page, { signedIn = false } = {}): Promise<MockApi> {
    const api = new MockApi();
    api.signedIn = signedIn;
    await page.route('**/api/v1/**', (route) => api.handle(route));
    return api;
  }

  /** Overrides one endpoint, for example `GET /plants`. */
  on(endpoint: string, handler: Handler): void {
    this.handlers.set(endpoint, handler);
  }

  static problem(route: Route, status: number, code: string): Promise<void> {
    return route.fulfill({
      status,
      contentType: 'application/problem+json',
      body: JSON.stringify({ ...example('Problem'), status, code }),
    });
  }

  private async handle(route: Route): Promise<void> {
    const request = route.request();
    const url = new URL(request.url());
    const endpoint = `${request.method()} ${url.pathname.replace('/api/v1', '')}`;
    this.requests.push(endpoint);

    const override = this.handlers.get(endpoint);
    if (override) return override(route, url);

    const csrfValid =
      (await request.headerValue('x-xsrf-token')) === 'example-only' || request.method() === 'GET';
    if (!csrfValid) return MockApi.problem(route, 403, 'INVALID_CSRF_TOKEN');

    switch (endpoint) {
      case 'GET /auth/csrf':
        return route.fulfill({
          json: example('Csrf'),
          headers: { 'Set-Cookie': 'XSRF-TOKEN=example-only; Path=/; SameSite=Lax' },
        });
      case 'POST /auth/login': {
        const form = new URLSearchParams(request.postData() ?? '');
        this.signedIn =
          form.get('username') === credentials.username &&
          form.get('password') === credentials.password;
        return this.signedIn
          ? route.fulfill({ json: example('User') })
          : MockApi.problem(route, 401, 'INVALID_CREDENTIALS');
      }
    }

    if (!this.signedIn) return MockApi.problem(route, 401, 'AUTHENTICATION_REQUIRED');
    const engineering = this.catalogue.respond(url);
    if (engineering !== undefined) return route.fulfill({ json: engineering });
    switch (endpoint) {
      case 'GET /auth/me':
        return route.fulfill({ json: example('User') });
      case 'POST /auth/logout':
        this.signedIn = false;
        return route.fulfill({ status: 204 });
      default:
        return MockApi.problem(route, 404, 'NOT_FOUND');
    }
  }
}
