import { Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import type { NetworkFlow, NetworkSite } from '../../rendering/energy/energy-network';
import {
  advanceNetwork,
  DATA_CENTRE_SHARE,
  GenerationTick,
  IDLE_NETWORK,
  POWER_USAGE_EFFECTIVENESS,
} from './energy-balance';
import type { Generation } from './energy-flow';

const VIEWS: readonly { readonly site: NetworkSite; readonly name: string }[] = [
  { site: 'system', name: 'Whole network' },
  { site: 'plant', name: 'Plant' },
  { site: 'grid', name: 'Grid' },
  { site: 'dataCentre', name: 'Data centre' },
];

/**
 * Follows the simulated energy from the plant through the grid to the data centre. The plant's panel
 * owns the clock and calls advance(), so both always show the same moment.
 */
@Component({
  selector: 'kw-energy-network',
  templateUrl: './energy-network-panel.html',
  styleUrl: './energy-network-panel.css',
})
export class EnergyNetworkPanel {
  readonly generation = input.required<Generation>();
  readonly plantOn = input.required<boolean>();
  readonly plantPhase = input.required<string>();
  readonly plantToggle = output();
  readonly flowChange = output<NetworkFlow>();
  readonly siteShown = output<NetworkSite>();

  protected readonly views = VIEWS;
  protected readonly dataCentreOn = signal(true);
  protected readonly workload = signal(80);
  private readonly state = signal(IDLE_NETWORK);
  protected readonly power = computed(() => this.state().power);
  protected readonly energy = computed(() => this.state().energy);
  protected readonly computing = computed(
    () => this.power().dataCentre / POWER_USAGE_EFFECTIVENESS,
  );
  private readonly capacity = computed(
    () => this.generation().unitCount * this.generation().netPowerPerUnitGw,
  );
  /** A plant cannot export without a grid, so starting it connects the grid. */
  protected readonly gridOn = linkedSignal<boolean, boolean>({
    source: this.plantOn,
    computation: (plantOn, previous) => plantOn || (previous?.value ?? true),
  });
  protected readonly gridPhase = computed(() => {
    if (this.gridOn()) return this.power().exported > 0 ? 'Supplying' : 'Waiting for power';
    return this.power().exported > 0 ? 'Disconnecting' : 'Disconnected';
  });
  protected readonly dataCentrePhase = computed(() => {
    const { dataCentre } = this.state();
    if (!this.dataCentreOn()) return this.power().dataCentre > 0 ? 'Shutting down' : 'Off';
    if (this.power().dataCentre === 0) return 'Waiting for power';
    return dataCentre === 1 && this.plantOn() ? 'Computing' : 'Changing load';
  });

  /** Moves the network on together with the plant. */
  advance(tick: GenerationTick): void {
    const capacity = this.capacity();
    const demand = { dataCentreOn: this.dataCentreOn(), workload: this.workload() / 100 };
    const state = advanceNetwork(this.state(), capacity, demand, tick);
    this.state.set(state);
    const { exported, region, dataCentre } = state.power;
    this.flowChange.emit({
      exported: exported / capacity,
      region: region / capacity,
      dataCentre: dataCentre / capacity,
      dataCentreLoad: dataCentre / (capacity * DATA_CENTRE_SHARE),
    });
  }

  /** Starting from here is about the whole network, so the camera shows it. */
  protected togglePlant(): void {
    if (!this.plantOn()) this.siteShown.emit('system');
    this.plantToggle.emit();
  }

  /** The plant ramps down before the grid is disconnected. */
  protected toggleGrid(): void {
    this.gridOn.update((on) => !on);
    if (!this.gridOn() && this.plantOn()) this.plantToggle.emit();
  }

  protected toggleDataCentre(): void {
    this.dataCentreOn.update((on) => !on);
    // Without power there is nothing to shut down when the plant starts again.
    if (this.power().exported === 0) this.state.update((state) => ({ ...state, dataCentre: 0 }));
  }

  protected setWorkload(event: Event): void {
    this.workload.set((event.target as HTMLInputElement).valueAsNumber);
  }

  /** Share of the plant's capacity, for the width of a connection. */
  protected share(power: number): number {
    return power / this.capacity();
  }
}
