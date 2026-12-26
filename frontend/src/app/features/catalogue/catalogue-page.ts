import { Component } from '@angular/core';

@Component({
  selector: 'kw-catalogue-page',
  host: { class: 'kw-page' },
  template: `
    <h1>Catalogue</h1>
    <p class="kw-muted">The component catalogue is not available yet.</p>
  `,
  styles: ':host { display: block; }',
})
export class CataloguePage {}
