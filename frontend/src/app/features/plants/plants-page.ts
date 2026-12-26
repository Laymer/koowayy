import { Component } from '@angular/core';

@Component({
  selector: 'kw-plants-page',
  host: { class: 'kw-page' },
  template: `
    <h1>Facilities</h1>
    <p class="kw-muted">Facility selection is not available yet.</p>
  `,
  styles: ':host { display: block; }',
})
export class PlantsPage {}
