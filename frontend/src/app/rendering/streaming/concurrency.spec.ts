import { limitConcurrency } from './concurrency';

describe('limitConcurrency', () => {
  it('runs every task, never more than the limit at once', async () => {
    const run = limitConcurrency(4);
    let running = 0;
    let highest = 0;
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) =>
        run(async () => {
          highest = Math.max(highest, ++running);
          await new Promise((resolve) => setTimeout(resolve, i % 3));
          running--;
          if (i === 5) throw new Error('failed');
          return i;
        }),
      ),
    );
    expect(highest).toBe(4);
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(19);
  });
});
