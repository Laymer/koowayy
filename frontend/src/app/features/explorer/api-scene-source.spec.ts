import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiClient } from '../../core/http/api-client';
import { readRecovery } from '../../core/http/read-recovery';
import { StaleSceneError } from '../../rendering/streaming/scene-source';
import { apiSceneSource } from './api-scene-source';

describe('scene transport recovery', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(withInterceptors([readRecovery])), provideHttpClientTesting()],
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(HttpTestingController).verify();
  });

  it('aborts model retries when a loading viewer is destroyed', async () => {
    const source = apiSceneSource(TestBed.inject(ApiClient), 'station');
    const controller = new AbortController();
    const model = '/api/v1/models/impeller';
    const result = source.model(model, controller.signal);
    TestBed.inject(HttpTestingController).expectOne(model).flush(null, {
      status: 503,
      statusText: 'Unavailable',
    });
    controller.abort();
    await expect(result).rejects.toThrow();
    vi.advanceTimersByTime(60_000);
  });

  it('sends a revision conflict to the scene loader without a transport retry', async () => {
    const source = apiSceneSource(TestBed.inject(ApiClient), 'station');
    const controller = new AbortController();
    const result = source.chunk('bolt', 2, controller.signal);
    TestBed.inject(HttpTestingController)
      .expectOne('/api/v1/plants/station/scene/chunks/bolt?revision=2')
      .flush(null, { status: 409, statusText: 'Conflict' });
    await expect(result).rejects.toBeInstanceOf(StaleSceneError);
    vi.advanceTimersByTime(60_000);
  });
});
