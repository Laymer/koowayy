import {
  AfterViewInit,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { cityDemand, CityConditions, CityDemand, Feeder } from './city-demand';
import type { EnergyTotals, PowerBalance } from './energy-balance';

/** A sector breakdown of the same load that drives the 3D district feeders. */
@Component({
  selector: 'kw-city-demand',
  imports: [RouterLink],
  templateUrl: './city-demand-panel.html',
  styleUrl: './city-demand-panel.css',
})
export class CityDemandPanel implements AfterViewInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  ngAfterViewInit(): void {
    this.host.nativeElement.querySelector('button')?.focus({ preventScroll: true });
  }

  readonly city = input.required<CityDemand>();
  readonly conditions = model.required<CityConditions>();
  readonly power = input.required<PowerBalance>();
  readonly energy = input.required<EnergyTotals>();
  readonly districts = input.required<readonly (Feeder & { gw: number })[]>();
  readonly cityId = input<string>();
  readonly reserveCapacity = input(0);
  readonly automaticReserve = input(false);
  readonly toggleReserve = output();
  readonly closed = output();
  protected readonly showingDistricts = signal(false);
  protected readonly shortfall = computed(() =>
    Math.max(0, this.city().requested - this.power().city),
  );
  protected readonly peak = computed(() => Math.max(...this.city().sectors.map((s) => s.gw)));

  protected readonly day = computed(() => {
    const hours = Array.from(
      { length: 24 },
      (_, hour) => cityDemand({ ...this.conditions(), hour }).requested,
    );
    const peak = Math.max(...hours);
    const time = String(hours.indexOf(peak)).padStart(2, '0') + ':00';
    return { hours, peak, label: peak.toFixed(2) + ' GW at ' + time };
  });

  protected adjust(values: Partial<CityConditions>): void {
    // A second control can change before the parent has rendered the first edit.
    this.conditions.update((current) => ({ ...current, ...values }));
  }

  protected weather(value: string): void {
    if (value === 'Mild' || value === 'Heatwave' || value === 'Cold snap')
      this.adjust({ weather: value });
  }
}
