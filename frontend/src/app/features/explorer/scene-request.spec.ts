import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiClient } from '../../core/http/api-client';
import { StaleSceneError } from '../../rendering/streaming/scene-source';
import { apiSceneSource } from './api-scene-source';

describe('scene transport', () => {
  it.each([409, 404])(
    'releases a chunk slot to a queued model after a %i response',
    async (status) => {
      TestBed.configureTestingModule({
        providers: [provideHttpClient(), provideHttpClientTesting()],
      });
      const http = TestBed.inject(HttpTestingController);
      const source = apiSceneSource(TestBed.inject(ApiClient), 'station');
      const { signal } = new AbortController();
      const chunk = source.chunk('detail', 3, signal);
      await Promise.resolve();
      const request = http.expectOne('/api/v1/plants/station/scene/chunks/detail?revision=3');
      const prefix = '/api/v1/models/';
      const models = Promise.all(
        ['one', 'two', 'three', 'four'].map((name) => source.model(prefix + name, signal)),
      );
      http.expectNone(prefix + 'four');
      request.flush({}, { status, statusText: 'failed' });
      if (status === 409) await expect(chunk).rejects.toBeInstanceOf(StaleSceneError);
      else await expect(chunk).rejects.toMatchObject({ status });
      const files = http.match((req) => req.url.startsWith(prefix));
      expect(files).toHaveLength(4);
      files.forEach((file) => {
        file.flush(new ArrayBuffer(16));
      });
      await expect(models).resolves.toHaveLength(4);
      http.verify();
    },
  );

  it('shares four active slots across both inventories, model files and a new viewer', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const http = TestBed.inject(HttpTestingController);
    const api = TestBed.inject(ApiClient);
    const station = apiSceneSource(api, 'station');
    const city = apiSceneSource(api, 'city');
    const next = apiSceneSource(api, 'next');
    const { signal } = new AbortController();
    const inFlight = new AbortController();
    const queued = new AbortController();
    const model = '/api/v1/models/';
    const first = station.manifest(signal);
    const second = city.manifest(signal);
    const cancelled = station.model(model + 'a', inFlight.signal);
    const fourth = city.model(model + 'b');
    const omitted = city.model(model + 'c', queued.signal);
    const fifth = next.manifest(signal);
    const sixth = next.model(model + 'd', signal);
    const left = http.expectOne('/api/v1/plants/station/scene');
    const right = http.expectOne('/api/v1/plants/city/scene');
    const download = http.expectOne(model + 'a');
    const other = http.expectOne(model + 'b');
    http.verify();

    queued.abort();
    await expect(omitted).rejects.toBe(queued.signal.reason);
    inFlight.abort();
    expect(download.cancelled).toBe(true);
    expect(other.cancelled).toBe(false);
    await expect(cancelled).rejects.toThrow();
    const replacement = http.expectOne('/api/v1/plants/next/scene');
    http.verify();
    left.flush({ plantId: 'station' });
    await expect(first).resolves.toMatchObject({ plantId: 'station' });
    http.expectOne(model + 'd').flush(new ArrayBuffer(16));
    right.flush({ plantId: 'city' });
    other.flush(new ArrayBuffer(12));
    replacement.flush({ plantId: 'next' });
    await expect(Promise.all([second, fourth, fifth, sixth])).resolves.toMatchObject([
      { plantId: 'city' },
      { byteLength: 12 },
      { plantId: 'next' },
      { byteLength: 16 },
    ]);
    http.verify();
  });
});
