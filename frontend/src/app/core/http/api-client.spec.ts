import { HttpHeaders, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { ApiClient } from './api-client';
import { ApiError } from './api-error';

describe('ApiClient', () => {
  let api: ApiClient;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(ApiClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('fills path parameters and omits undefined query parameters', () => {
    api.get('/plants/{id}/assemblies', { path: { id: 'a/b' }, query: {} }).subscribe();
    http.expectOne('/api/v1/plants/a%2Fb/assemblies').flush([]);

    api.get('/catalogue/definitions', { query: { q: 'M16 & up', page: 0 } }).subscribe();
    const request = http.expectOne((r) => r.url === '/api/v1/catalogue/definitions');
    expect(request.request.params.toString()).toBe('q=M16%20%26%20up&page=0');
    request.flush({ page: 0, size: 25, totalElements: 0, items: [] });
  });

  it('sends the login as a form and keeps special characters', () => {
    api.login('viewer', 'a+b&c=ü').subscribe();
    const { request } = http.expectOne('/api/v1/auth/login');
    expect(request.detectContentTypeHeader()).toContain('application/x-www-form-urlencoded');
    const sent = new URLSearchParams(request.serializeBody() as string);
    expect(sent.get('username')).toBe('viewer');
    expect(sent.get('password')).toBe('a+b&c=ü');
  });

  it('reports the status and machine-readable code of a failure', async () => {
    const result = firstValueFrom(api.get('/plants')).catch((error: unknown) => error);
    http.expectOne('/api/v1/plants').flush(
      { type: 'about:blank', title: 'x', status: 503, code: 'DATABASE_DOWN', detail: 'y' },
      {
        status: 503,
        statusText: 'Unavailable',
        headers: new HttpHeaders({ 'Content-Type': 'application/problem+json' }),
      },
    );
    const error = await result;
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 503, code: 'DATABASE_DOWN', unavailable: true });
  });

  it('reports an unreachable server and non-JSON failures', async () => {
    const offline = firstValueFrom(api.get('/plants')).catch((error: unknown) => error);
    http.expectOne('/api/v1/plants').error(new ProgressEvent('error'));
    expect(await offline).toMatchObject({ status: 0, code: null, unavailable: true });

    const html = firstValueFrom(api.get('/plants')).catch((error: unknown) => error);
    http.expectOne('/api/v1/plants').flush('<html>', { status: 500, statusText: 'Error' });
    expect(await html).toMatchObject({ status: 500, code: null, unavailable: false });
  });
});
