import { Component, input, output } from '@angular/core';
import type { FacilitySite } from '../../shared/facilities';

/** Switch the assembly tree and camera together within a shared facility. */
@Component({
  selector: 'kw-site-selector',
  host: { role: 'group', 'aria-label': 'Assembly site' },
  template: `
    <button
      type="button"
      class="kw-button"
      [attr.aria-pressed]="active() === 'plant'"
      (click)="selected.emit('plant')"
    >
      Mátra
    </button>
    <button
      type="button"
      class="kw-button"
      [attr.aria-pressed]="active() === 'city'"
      (click)="selected.emit('city')"
    >
      Harbor City
    </button>
  `,
  styleUrl: './site-selector.css',
})
export class SiteSelector {
  readonly active = input.required<FacilitySite>();
  readonly selected = output<FacilitySite>();
}
