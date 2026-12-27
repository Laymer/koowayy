import type { GenerationTick } from './energy-balance';
import { Component, computed, input, OnDestroy, output, signal } from '@angular/core';

export interface Generation {
  readonly unitCount: number;
  readonly netPowerPerUnitGw: number;
}

/** Optional display metadata. The rest of the explorer works without it. */
export function hasGeneration(value: unknown): value is Generation {
  if (!value || typeof value !== 'object') return false;
  const { unitCount, netPowerPerUnitGw } = value as Partial<Generation>;
  return (
    typeof unitCount === 'number' &&
    Number.isInteger(unitCount) &&
    unitCount > 0 &&
    unitCount <= 64 &&
    typeof netPowerPerUnitGw === 'number' &&
    netPowerPerUnitGw > 0 &&
    Number.isFinite(unitCount * netPowerPerUnitGw)
  );
}

const RAMP_MS = 4000;
const HOUR_MS = 3600000;

/** Integrate the linear ramp and any remaining time at constant power, including delayed ticks. */
export function advanceGeneration(from: number, on: boolean, elapsedMs: number) {
  const target = on ? 1 : 0;
  const rampMs = Math.abs(target - from) * RAMP_MS;
  const changing = Math.min(elapsedMs, rampMs);
  const fraction = changing === rampMs ? target : from + (on ? changing : -changing) / RAMP_MS;
  const fullPowerHours =
    (((from + fraction) * changing) / 2 + target * (elapsedMs - changing)) / HOUR_MS;
  return { fraction, fullPowerHours };
}

/** A local illustration of power delivered to the grid during this visit. */
@Component({
  selector: 'kw-energy-flow',
  templateUrl: './energy-flow.html',
  styleUrl: './energy-flow.css',
})
export class EnergyFlow implements OnDestroy {
  readonly generation = input.required<Generation>();
  readonly fractionChange = output<number>();
  /** Every step of the simulation, so that whatever the plant supplies uses the same clock. */
  readonly advanced = output<GenerationTick>();

  readonly enabled = signal(false);
  protected readonly collapsed = signal(matchMedia('(width < 90rem), (height < 60rem)').matches);
  protected readonly fraction = signal(0);
  protected readonly energy = signal(0);
  protected readonly capacity = computed(
    () => this.generation().unitCount * this.generation().netPowerPerUnitGw,
  );
  readonly phase = computed(() =>
    this.enabled()
      ? this.fraction() === 1
        ? 'Generating'
        : 'Ramping up'
      : this.fraction() === 0
        ? 'Offline'
        : 'Ramping down',
  );
  protected readonly units = computed(() => {
    const count = this.generation().unitCount;
    const spacing = Math.min(12, 120 / count);
    return Array.from({ length: count }, (_, index) => {
      const y = 62 + (index - (count - 1) / 2) * spacing;
      return { y, path: `M100 ${String(y)} H134 C176 ${String(y)} 167 62 202 62` };
    });
  });
  private lastTick = 0;
  private timer?: ReturnType<typeof setInterval>;

  toggle(): void {
    const now = performance.now();
    if (this.timer !== undefined) this.update(now);
    this.enabled.update((value) => !value);
    this.lastTick = now;
    this.timer ??= setInterval(() => {
      this.update(performance.now());
    }, 100);
  }

  private update(now: number): void {
    const tick = { from: this.fraction(), on: this.enabled(), elapsedMs: now - this.lastTick };
    const { fraction, fullPowerHours } = advanceGeneration(tick.from, tick.on, tick.elapsedMs);
    this.lastTick = now;
    this.energy.update((value) => value + this.capacity() * fullPowerHours);
    if (fraction !== this.fraction()) {
      this.fraction.set(fraction);
      this.fractionChange.emit(fraction);
    }
    this.advanced.emit(tick);
    if (!this.enabled() && fraction === 0) this.stop();
  }

  private stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  ngOnDestroy(): void {
    this.stop();
  }
}
