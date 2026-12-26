/** Statistics of the latest measurements. */
export class RecentValues {
  private readonly values: number[] = [];

  constructor(private readonly capacity: number) {}

  add(value: number): void {
    this.values.push(value);
    if (this.values.length > this.capacity) this.values.shift();
  }

  get mean(): number | null {
    const { length } = this.values;
    return length > 0 ? this.values.reduce((sum, value) => sum + value, 0) / length : null;
  }

  /** The value that 95 % of the measurements do not exceed. */
  get p95(): number | null {
    const sorted = [...this.values].sort((a, b) => a - b);
    return sorted[Math.ceil(sorted.length * 0.95) - 1] ?? null;
  }
}
