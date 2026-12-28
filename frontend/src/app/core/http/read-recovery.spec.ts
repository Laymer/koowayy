import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthSession } from '../auth/auth-session';
import { ApiClient } from './api-client';
import { readRecovery } from './read-recovery';

describe('read recovery', () => {
  let api: ApiClient;
  let http: HttpTestingController;
  const path = '/api/v1/plants';
  const unavailable = { status: 503, statusText: 'Unavailable' };
  const failed = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    failed.mockClear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([readRecovery])), provideHttpClientTesting()],
    });
    api = TestBed.inject(ApiClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    http.verify();
  });

  it('backs off exponentially and stops after three retries', () => {
    api.get('/plants').subscribe({ error: failed });
    for (const delay of [375, 750, 1500]) {
      const transfer = http.expectOne(path);
      expect(transfer.request.timeout).toBe(10_000);
      transfer.flush(null, unavailable);
      vi.advanceTimersByTime(delay - 1);
      http.expectNone(path);
      vi.advanceTimersByTime(1);
    }
    http.expectOne(path).flush(null, unavailable);
    expect(failed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ status: 503 }));
    vi.advanceTimersByTime(60_000);
  });

  it.each([401, 403, 404, 409, 429, 500])('passes %i to the caller immediately', (status) => {
    api.get('/plants').subscribe({ error: failed });
    http.expectOne(path).flush(null, { status, statusText: 'Failure' });
    expect(failed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ status }));
  });

  it('never retries authentication writes or the token request', () => {
    api.login('viewer', 'test').subscribe({ error: failed });
    api.logout().subscribe({ error: failed });
    api.get('/auth/csrf').subscribe({ error: failed });
    for (const endpoint of ['login', 'logout', 'csrf']) {
      http.expectOne('/api/v1/auth/' + endpoint).flush(null, unavailable);
    }
    expect(failed).toHaveBeenCalledTimes(3);
    vi.advanceTimersByTime(60_000);
  });

  it('does not alter requests outside the application API', () => {
    TestBed.inject(HttpClient).get('/assets/icon.svg').subscribe({ error: failed });
    const asset = http.expectOne('/assets/icon.svg');
    expect(asset.request.timeout).toBeUndefined();
    asset.flush(null, unavailable);
    expect(failed).toHaveBeenCalledOnce();
  });

  it('recovers the original model bytes across offline and gateway errors', () => {
    const next = vi.fn();
    const model = '/api/v1/models/impeller';
    api.download(model).subscribe(next);
    http.expectOne(model).error(new ProgressEvent('error'));
    vi.advanceTimersByTime(375);
    for (const status of [502, 504]) {
      http.expectOne(model).flush(null, { status, statusText: 'Gateway failed' });
      vi.advanceTimersByTime(1500);
    }
    const bytes = new Uint8Array([0x67, 0x6c, 0x54, 0x46]).buffer;
    http.expectOne(model).flush(bytes);
    expect(next).toHaveBeenCalledExactlyOnceWith(bytes);
  });

  it('respects relative and absolute retry times and gives up before a long wait', () => {
    vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
    api.get('/plants').subscribe({ error: failed });
    for (const value of ['3', 'Thu, 01 Jan 2026 00:00:06 GMT']) {
      http.expectOne(path).flush(null, { ...unavailable, headers: { 'Retry-After': value } });
      vi.advanceTimersByTime(2999);
      http.expectNone(path);
      vi.advanceTimersByTime(1);
    }
    http.expectOne(path).flush(null, { ...unavailable, headers: { 'Retry-After': '60' } });
    expect(failed).toHaveBeenCalledOnce();
  });

  it('cancels the timer when the caller leaves or the session ends', () => {
    const subscription = api.get('/plants').subscribe();
    http.expectOne(path).flush(null, unavailable);
    subscription.unsubscribe();
    api.get('/plants').subscribe();
    http.expectOne(path).flush(null, unavailable);
    TestBed.inject(AuthSession).clear();
    vi.advanceTimersByTime(60_000);
    http.expectNone(path);
  });
});
