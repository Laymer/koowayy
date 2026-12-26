type Limiter = <T>(task: () => Promise<T>) => Promise<T>;

/** Runs at most `limit` tasks at the same time, in the order they were added. */
export function limitConcurrency(limit: number): Limiter {
  const waiting: (() => void)[] = [];
  let running = 0;
  return async (task) => {
    if (running >= limit) await new Promise<void>((start) => waiting.push(start));
    else running++;
    try {
      return await task();
    } finally {
      // Hand the slot over directly, so that a new task cannot take it first.
      const next = waiting.shift();
      if (next) next();
      else running--;
    }
  };
}
