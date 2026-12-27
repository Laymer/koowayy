import { advanceGeneration, advanceNetwork, GenerationTick } from './energy-balance';
import type { Feeder } from './city-demand';
import { NetworkMeters, NetworkSession } from './network-session';
import {
  Component,
  computed,
  inject,
  input,
  OnDestroy,
  OnInit,
  output,
  signal,
} from '@angular/core';

export interface Generation {
  readonly unitCount: number;
  readonly netPowerPerUnitGw: number;
  readonly cityId?: string;
  readonly plantId?: string;
  readonly feeders?: readonly Feeder[];
  readonly reserveUnits?: number;
  readonly reserveUnitMw?: number;
}

export function reserveCapacity({ reserveUnits, reserveUnitMw }: Generation): number {
  return typeof reserveUnits === 'number' &&
    Number.isInteger(reserveUnits) &&
    reserveUnits > 0 &&
    typeof reserveUnitMw === 'number' &&
    reserveUnitMw > 0 &&
    Number.isFinite(reserveUnits * reserveUnitMw)
    ? (reserveUnits * reserveUnitMw) / 1000
    : 0;
}

/** Optional display metadata. The rest of the explorer works without it. */
export function hasGeneration(value: unknown): value is Generation {
  if (!value || typeof value !== 'object') return false;
  const { unitCount, netPowerPerUnitGw, cityId, plantId, feeders } = value as Partial<Generation>;
  return (
    (cityId === undefined || typeof cityId === 'string') &&
    (plantId === undefined || typeof plantId === 'string') &&
    (feeders === undefined || (Array.isArray(feeders) && feeders.every(validFeeder))) &&
    typeof unitCount === 'number' &&
    Number.isInteger(unitCount) &&
    unitCount > 0 &&
    unitCount <= 64 &&
    typeof netPowerPerUnitGw === 'number' &&
    netPowerPerUnitGw > 0 &&
    Number.isFinite(unitCount * netPowerPerUnitGw)
  );
}

function validFeeder(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false;
  const { id, name, sector, feeder, demandMw } = value as Partial<Feeder>;
  return (
    typeof id === 'string' &&
    typeof name === 'string' &&
    typeof sector === 'string' &&
    Number.isInteger(feeder) &&
    typeof demandMw === 'number' &&
    Number.isFinite(demandMw) &&
    demandMw > 0
  );
}

export { advanceGeneration } from './energy-balance';

/** A local illustration of power delivered to the grid during this visit. */
@Component({
  selector: 'kw-energy-flow',
  templateUrl: './energy-flow.html',
  styleUrl: './energy-flow.css',
})
export class EnergyFlow implements OnInit, OnDestroy {
  readonly generation = input.required<Generation>();
  readonly fractionChange = output<number>();
  /** Every step of the simulation, so that whatever the plant supplies uses the same clock. */
  readonly advanced = output<GenerationTick>();

  private readonly session = inject(NetworkSession, { optional: true });
  private readonly meters = this.session?.meters ?? new NetworkMeters();
  readonly enabled = this.meters.enabled;
  protected readonly collapsed = signal(matchMedia('(width < 90rem), (height < 60rem)').matches);
  protected readonly fraction = this.meters.fraction;
  protected readonly energy = computed(() => this.meters.state().energy.exported);
  protected readonly reserve = computed(() => reserveCapacity(this.generation()));
  protected readonly exported = computed(() => this.meters.state().power.exported);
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
  private timer?: ReturnType<typeof setInterval>;
  private sentFraction = 0;

  ngOnInit(): void {
    const { cityId, plantId } = this.generation();
    this.session?.connect(cityId ?? plantId);
    // Catch up on the next tick, including time spent loading the linked facility.
    if (this.enabled() || this.fraction()) this.start();
  }

  toggle(): void {
    const now = performance.now();
    if (this.timer !== undefined) this.update(now);
    this.enabled.update((value) => !value);
    if (this.enabled()) this.meters.gridConnected = true;
    this.meters.lastTick = now;
    this.start();
  }

  private start(): void {
    this.timer ??= setInterval(() => {
      this.update(performance.now());
    }, 100);
  }

  private update(now: number): void {
    const tick = {
      from: this.fraction(),
      on: this.enabled(),
      elapsedMs: now - this.meters.lastTick,
    };
    const { fraction } = advanceGeneration(tick.from, tick.on, tick.elapsedMs);
    this.meters.lastTick = now;
    // Inside the explorer, the network panel updates the shared meters on every tick.
    if (!this.session)
      this.meters.state.update((state) =>
        advanceNetwork(state, this.capacity(), { dataCentreOn: false, workload: 0 }, tick),
      );
    this.fraction.set(fraction);
    if (fraction !== this.sentFraction) {
      this.sentFraction = fraction;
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
