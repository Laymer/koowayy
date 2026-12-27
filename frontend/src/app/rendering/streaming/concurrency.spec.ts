import { TaskPool } from './concurrency';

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
