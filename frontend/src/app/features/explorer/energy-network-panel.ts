import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { cityDemand, districtLoads } from './city-demand';
import { CityDemandPanel } from './city-demand-panel';
import { NetworkMeters, NetworkSession } from './network-session';
import type { NetworkFlow, NetworkSite } from '../../rendering/energy/energy-network';
import {
  advanceNetwork,
  DATA_CENTRE_SHARE,
  GenerationTick,
  POWER_USAGE_EFFECTIVENESS,
} from './energy-balance';
import { Generation, reserveCapacity } from './energy-flow';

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
  imports: [CityDemandPanel, RouterLink],
  templateUrl: './energy-network-panel.html',
  styleUrl: './energy-network-panel.css',
})
export class EnergyNetworkPanel {
  readonly generation = input.required<Generation>();
  readonly inspecting = input(false);
  protected readonly collapsed = linkedSignal(() => this.inspecting() && !!this.linkedSite());
  readonly plantOn = input.required<boolean>();
  readonly plantPhase = input.required<string>();
  readonly plantToggle = output();
  readonly flowChange = output<NetworkFlow>();
  readonly siteShown = output<NetworkSite>();

  protected readonly views = VIEWS;
  private readonly meters =
    inject(NetworkSession, { optional: true })?.meters ?? new NetworkMeters();
  protected readonly dataCentreOn = this.meters.dataCentreOn;
  protected readonly workload = this.meters.workload;
  protected readonly cityOn = this.meters.cityOn;
  protected readonly automaticReserve = this.meters.automaticReserve;
  protected readonly reserve = computed(() => reserveCapacity(this.generation()));
  protected readonly conditions = this.meters.conditions;
  protected readonly linkedSite = computed(
    () => this.generation().cityId ?? this.generation().plantId,
  );
  protected readonly city = computed(() => cityDemand(this.conditions()));
  protected readonly districts = computed(() =>
    districtLoads(this.city(), this.generation().feeders ?? []),
  );
  protected readonly demandOpen = signal(false);
  private readonly state = this.meters.state;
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
    computation: (plantOn, previous) => plantOn || (previous?.value ?? this.meters.gridConnected),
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

  constructor() {
    // Folding the meters can move the focused button behind the city demand.
    afterRenderEffect(() => {
      this.collapsed();
      untracked(() => {
        this.uncoverFocus();
      });
    });
  }

  /** Moves the network on together with the plant. */
  advance(tick: GenerationTick): void {
    const capacity = this.capacity();
    const request = this.linkedSite() ? this.city().requested : 0;
    const demand = {
      dataCentreOn: this.dataCentreOn(),
      workload: this.workload() / 100,
      city: this.cityOn() ? request : 0,
      reserve: this.automaticReserve() ? this.reserve() : 0,
    };
    const state = advanceNetwork(this.state(), capacity, demand, tick);
    this.state.set(state);
    const { exported, region, dataCentre, city } = state.power;
    const cityLoad = request ? city / request : 0;
    this.flowChange.emit({
      exported: this.share(exported),
      region: this.share(region),
      dataCentre: this.share(dataCentre),
      ...(this.reserve() && { reserve: state.power.reserve / this.reserve() }),
      dataCentreLoad: dataCentre / (capacity * DATA_CENTRE_SHARE),
      ...(request && {
        city: this.share(city),
        cityLoad,
        // A feeder reaches peak brightness at twice its district's reference load.
        cityFeeders: this.districts().map((district) =>
          Math.min(1, (cityLoad * district.gw * 1000) / (2 * district.demandMw)),
        ),
      }),
    });
  }

  /** Starting from here is about the whole network, so the camera shows it. */
  protected togglePlant(): void {
    if (!this.plantOn() && !this.generation().plantId) this.siteShown.emit('system');
    this.plantToggle.emit();
  }

  /** The plant ramps down before the grid is disconnected. */
  protected toggleGrid(): void {
    this.gridOn.update((on) => !on);
    this.meters.gridConnected = this.gridOn();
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

  private readonly demandButton = viewChild<ElementRef<HTMLButtonElement>>('demandButton');
  protected closeDemand(): void {
    this.demandOpen.set(false);
    this.demandButton()?.nativeElement.focus({ preventScroll: true });
  }

  /** Closes the city demand if it is open, and returns whether it was. */
  dismissDemand(): boolean {
    const open = this.demandOpen();
    if (open) this.closeDemand();
    return open;
  }

  private readonly demandPanel = viewChild(CityDemandPanel, { read: ElementRef });

  /**
   * The city demand covers different controls of the 3D view at each window size. It closes when
   * the keyboard is on one of them, and stays open next to the others.
   */
  uncoverFocus(): void {
    const control = document.activeElement;
    const panel = this.demandPanel()?.nativeElement as HTMLElement | undefined;
    // A pointer can only focus what is visible, and its click must still find the panel open.
    if (!panel || panel.contains(control) || !control?.matches(':focus-visible')) return;
    const cover = panel.getBoundingClientRect();
    const box = control.getBoundingClientRect();
    const apart =
      box.right <= cover.left ||
      box.left >= cover.right ||
      box.bottom <= cover.top ||
      box.top >= cover.bottom;
    if (!apart) this.demandOpen.set(false);
  }

  protected toggleCity(): void {
    this.cityOn.update((on) => !on);
  }

  /** Share of the plant's capacity, for the width of a connection. */
  protected share(power: number): number {
    return power / (this.capacity() + this.reserve());
  }
}
