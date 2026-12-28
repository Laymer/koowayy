import { toError } from '../../shared/to-error';

/** Transport slots are independent of chunk tasks. One chunk may need several model files. */
export class RequestPool {
  private active = 0;
  private readonly waiting = new Set<() => void>();

  constructor(private readonly limit: number) {}

  async run<T>(load: () => Promise<T>, signal: AbortSignal): Promise<T> {
    signal.throwIfAborted();
    if (this.active < this.limit) this.active++;
    else await this.reserve(signal);
    try {
      // A caller can cancel after handoff but before the continuation starts.
      signal.throwIfAborted();
      const result = await load();
      signal.throwIfAborted();
      return result;
    } finally {
      // Hold the slot until the transport actually settles, even when it ignores an abort.
      const [next] = this.waiting;
      if (next) next();
      else this.active--;
    }
  }

  private reserve(signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
      const start = () => {
        this.waiting.delete(start);
        signal.removeEventListener('abort', cancel);
        resolve();
      };
      const cancel = () => {
        this.waiting.delete(start);
        reject(toError(signal.reason));
      };
      this.waiting.add(start);
      signal.addEventListener('abort', cancel, { once: true });
    });
  }
}

/**
 * Pulls work only when a slot is free. Replacing the iterator discards work that hasn't
 * started yet. Tasks already in flight keep their slots until they settle, even on abort.
 */
export class TaskPool {
  private running = 0;
  private waiting: Iterator<() => Promise<void>> | null = null;

  constructor(private readonly limit: number) {}

  replace(tasks: Iterable<() => Promise<void>>): void {
    this.waiting = tasks[Symbol.iterator]();
    this.fill();
  }

  private fill(): void {
    while (this.waiting && this.running < this.limit) {
      const next = this.waiting.next();
      if (next.done) {
        this.waiting = null;
        return;
      }
      this.running++;
      void this.run(next.value);
    }
  }

  private async run(task: () => Promise<void>): Promise<void> {
    try {
      await task();
    } finally {
      this.running--;
      this.fill();
    }
  }
}
