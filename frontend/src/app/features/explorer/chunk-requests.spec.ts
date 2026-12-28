import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ApiClient } from '../../core/http/api-client';
import { StaleSceneError } from '../../rendering/streaming/scene-source';
import { chunkRequests } from './chunk-requests';

describe('scene chunk batches', () => {
  const path = '/api/v1/plants/A/scene/chunks';
  const data = (id: string, sceneRevision = 1) => ({ plantId: 'A', sceneRevision, chunk: { id } });
  let http: HttpTestingController;
  let load: ReturnType<typeof chunkRequests>;
  const live = new AbortController().signal;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    load = chunkRequests(TestBed.inject(ApiClient), 'A');
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
  });

  it('coalesces at most four chunks and retains the single request for the remainder', async () => {
    const ids = ['d', 'c', 'a', 'b', 'e'];
    const all = Promise.all(ids.map((id) => load(id, 1, live)));
    await Promise.resolve();
    const batch = http.expectOne(path + '?revision=1&chunkId=d&chunkId=c&chunkId=a&chunkId=b');
    http.expectOne(path + '/e?revision=1').flush(data('e'));
    batch.flush(ids.slice(0, 4).map((id) => data(id)));
    expect(await all).toEqual(ids.map((id) => data(id)));
  });

  it('keeps different revisions and repeated IDs out of the same request', async () => {
    const result = Promise.all([load('a', 1, live), load('a', 1, live), load('b', 2, live)]);
    await Promise.resolve();
    const singles = http.match(path + '/a?revision=1');
    expect(singles).toHaveLength(2);
    singles.forEach((req) => {
      req.flush(data('a'));
    });
    http.expectOne(path + '/b?revision=2').flush(data('b', 2));
    expect(await result).toEqual([data('a'), data('a'), data('b', 2)]);
  });

  it('skips members aborted before dispatch and does not send an empty request', async () => {
    const controller = new AbortController();
    const first = load('a', 1, controller.signal);
    controller.abort();
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    await expect(load('b', 1, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('stops only the discarded task while a sibling still needs the transfer', async () => {
    const controller = new AbortController();
    const first = load('a', 1, controller.signal);
    const second = load('b', 1, live);
    await Promise.resolve();
    const req = http.expectOne(path + '?revision=1&chunkId=a&chunkId=b');
    controller.abort();
    await expect(first).rejects.toMatchObject({ name: 'AbortError' });
    expect(req.cancelled).toBe(false);
    req.flush([data('a'), data('b')]);
    expect(await second).toEqual(data('b'));
  });

  it('drops a discarded member before the transport pool hands over a slot', async () => {
    const occupying = Promise.all(Array.from({ length: 4 }, () => load('x', 1, live)));
    await Promise.resolve();
    const requests = http.match(path + '/x?revision=1');
    expect(requests).toHaveLength(4);
    const controller = new AbortController();
    const obsolete = load('a', 1, controller.signal);
    const current = load('b', 1, live);
    await Promise.resolve();
    http.expectNone((request) => request.url.startsWith(path));
    controller.abort();
    await expect(obsolete).rejects.toMatchObject({ name: 'AbortError' });
    for (const request of requests) request.flush(data('x'));
    await occupying;
    http.expectOne(path + '/b?revision=1').flush(data('b'));
    expect(await current).toEqual(data('b'));
  });

  it('cancels the transfer when the final member leaves', async () => {
    const controller = new AbortController();
    const result = Promise.allSettled(['a', 'b'].map((id) => load(id, 1, controller.signal)));
    await Promise.resolve();
    const req = http.expectOne(path + '?revision=1&chunkId=a&chunkId=b');
    controller.abort();
    expect((await result).every((item) => item.status === 'rejected')).toBe(true);
    expect(req.cancelled).toBe(true);
  });

  it.each([
    { chunks: [data('b'), data('a')] },
    { chunks: [data('a')] },
    { chunks: [data('a'), { ...data('b'), plantId: 'B' }] },
  ])('rejects every member if a batch is incomplete, reordered or foreign', async ({ chunks }) => {
    const result = Promise.allSettled(['a', 'b'].map((id) => load(id, 1, live)));
    await Promise.resolve();
    http.expectOne(path + '?revision=1&chunkId=a&chunkId=b').flush(chunks);
    for (const member of await result) {
      expect(member).toMatchObject({ status: 'rejected' });
      if (member.status === 'rejected')
        expect(member.reason).toEqual(
          new Error('The server returned a different set of scene chunks.'),
        );
    }
  });

  it.each([409, 503, 200])(
    'reports stale scenes or outages to every member on %i',
    async (status) => {
      const result = Promise.allSettled(['a', 'b'].map((id) => load(id, 1, live)));
      await Promise.resolve();
      http
        .expectOne(path + '?revision=1&chunkId=a&chunkId=b')
        .flush([data('a', 2), data('b')], { status, statusText: 'test' });
      for (const member of await result) {
        expect(member).toMatchObject({ status: 'rejected' });
        if (member.status !== 'rejected') continue;
        if (status === 503) expect(member.reason).toMatchObject({ status });
        else expect(member.reason).toBeInstanceOf(StaleSceneError);
      }
    },
  );
});
