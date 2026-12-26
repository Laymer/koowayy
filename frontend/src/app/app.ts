import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { WEBGL_CAPABILITY } from './core/configuration/webgl-capability.token';
import { ErrorBanner } from './core/errors/error-banner';

@Component({
  selector: 'kw-root',
  imports: [ErrorBanner, RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly webgl = inject(WEBGL_CAPABILITY);

  /** Moves focus directly, because a fragment link would resolve against the base URL. */
  protected skipToContent(event: Event, main: HTMLElement): void {
    event.preventDefault();
    main.focus();
  }
}
