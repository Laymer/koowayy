export interface Lease<T> {
  readonly value: T;
  /** Returns the resource. Further calls have no effect. */
  readonly release: () => void;
}

interface Entry<T> {
  readonly value: T;
  leases: number;
}

/** Shares resources by key and disposes each one when its last lease is released. */
export class LeaseCache<T> {
  private readonly entries = new Map<string, Entry<T>>();

  constructor(private readonly dispose: (value: T) => void) {}

  get size(): number {
    return this.entries.size;
  }

  acquire(key: string, create: () => T): Lease<T> {
    let entry = this.entries.get(key);
    if (!entry) {
      entry = { value: create(), leases: 0 };
      this.entries.set(key, entry);
    }
    entry.leases++;
    return this.lease(key, entry);
  }

  /** Stops sharing a value, so that the next request creates it again. */
  forget(key: string, value: T): void {
    if (this.entries.get(key)?.value === value) {
      this.entries.delete(key);
    }
  }

  private lease(key: string, entry: Entry<T>): Lease<T> {
    let released = false;
    return {
      value: entry.value,
      release: () => {
        if (released) return;
        released = true;
        entry.leases--;
        if (entry.leases === 0) {
          this.forget(key, entry.value);
          this.dispose(entry.value);
        }
      },
    };
  }
}
