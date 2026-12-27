import { RequestPool, TaskPool } from './concurrency';

describe('RequestPool', () => {
  it('keeps an aborted transport counted until it settles and drops its late reply', async () => {
    const pool = new RequestPool(1);
    const active = new AbortController();
    const queued = new AbortController();
    const fresh = new AbortController();
    let finish: () => void = () => undefined;
    const old = pool.run(
      () =>
        new Promise<string>((resolve) => {
          finish = () => {
            resolve('obsolete');
          };
        }),
      active.signal,
    );
    const skipped = vi.fn();
    const next = vi.fn(() => Promise.resolve('current'));
    const waiting = pool.run(skipped, queued.signal);
    const current = pool.run(next, fresh.signal);
    active.abort();
    queued.abort();
    await expect(waiting).rejects.toBe(queued.signal.reason);
    await expect(pool.run(skipped, queued.signal)).rejects.toBe(queued.signal.reason);
    expect(next).not.toHaveBeenCalled();
    finish();
    await expect(old).rejects.toBe(active.signal.reason);
    await expect(current).resolves.toBe('current');
    expect(skipped).not.toHaveBeenCalled();
  });

  it('hands off a failed request and skips a caller cancelled during handoff', async () => {
    const pool = new RequestPool(1);
    const { signal } = new AbortController();
    const queued = new AbortController();
    const skipped = vi.fn();
    const failing = pool.run(() => Promise.reject(new Error('offline')), signal);
    const waiting = pool.run(skipped, queued.signal);
    const next = pool.run(() => Promise.resolve('done'), signal);
    // The failed transport releases the slot just before its successor can use it.
    await Promise.resolve();
    queued.abort();
    await expect(failing).rejects.toThrow('offline');
    await expect(waiting).rejects.toBe(queued.signal.reason);
    expect(skipped).not.toHaveBeenCalled();
    await expect(next).resolves.toBe('done');
  });
});

describe('TaskPool', () => {
  it('only pulls work for free slots and uses the latest order when a slot opens', async () => {
    const pool = new TaskPool(2);
    const started: number[] = [];
    const pulled: number[] = [];
    const finish: (() => void)[] = [];

    function* tasks(ids: number[]) {
      for (const id of ids) {
        pulled.push(id);
        yield () =>
          new Promise<void>((resolve) => {
            started.push(id);
            finish.push(resolve);
          });
      }
    }

    pool.replace(tasks([1, 2, 3, 4, 5]));
    expect(pulled).toEqual([1, 2]);
    pool.replace(tasks([5, 3]));
    expect(started).toEqual([1, 2]);
    finish[1]?.();
    await Promise.resolve();
    expect(started).toEqual([1, 2, 5]);
    finish[0]?.();
    await Promise.resolve();
    expect(started).toEqual([1, 2, 5, 3]);
    finish[2]?.();
    finish[3]?.();
    await Promise.resolve();
    expect(pulled).toEqual(started);
  });
});
