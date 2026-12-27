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
