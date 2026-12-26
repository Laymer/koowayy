import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ErrorBanner } from './core/errors/error-banner';

@Component({
  selector: 'kw-root',
  imports: [ErrorBanner, RouterOutlet],
  template: `
    <kw-error-banner />
    <router-outlet />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      height: 100dvh;
    }
  `,
})
export class App {}
