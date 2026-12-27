import { Component, computed, effect, inject, Injector } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { ApiClient } from '../../core/http/api-client';
import { FacilityCard, facilityCards } from '../../shared/facilities';
import { formatNumber } from '../../shared/format/format';
import { prepareFacility } from '../explorer/prepare-facility';
import { RequestError } from '../../shared/request-error/request-error';

@Component({
  selector: 'kw-plants-page',
  imports: [RequestError, RouterLink],
  host: { class: 'kw-page' },
  templateUrl: './plants-page.html',
  styleUrl: './plants-page.css',
})
export class PlantsPage {
  private readonly api = inject(ApiClient);

  protected readonly plants = rxResource({ stream: () => this.api.get('/plants') });
  protected readonly cards = computed(() =>
    this.plants.hasValue() ? facilityCards(this.plants.value()) : [],
  );
  protected readonly formatNumber = formatNumber;
  private readonly injector = inject(Injector);

  constructor() {
    effect(() => {
      const [first] = this.cards();
      if (first) this.prepare(first, 'idle');
    });
  }

  /** Whoever looks at a facility will probably open it. */
  protected prepare(card: FacilityCard, priority: 'idle' | 'chosen' = 'chosen'): void {
    // Preparing just one site would load a scene that the combined view cannot reuse.
    if (!card.combined) void prepareFacility(this.injector, card.id, priority);
  }
}
