import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'kw-not-found-page',
  imports: [RouterLink],
  host: { class: 'kw-page' },
  template: `
    <h1>Page not found</h1>
    <p><a routerLink="/plants">Go to facilities</a></p>
  `,
  styles: ':host { display: block; }',
})
export class NotFoundPage {}
