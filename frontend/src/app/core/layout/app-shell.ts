import { afterNextRender, Component, inject } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthSession } from '../auth/auth-session';
import { WebglSupport } from '../configuration/webgl-support';

/** By then a 3D view has usually answered whether WebGL works. */
const WEBGL_CHECK_MS = 1000;

/** Navigation and status bar around every page that requires a signed-in user. */
@Component({
  selector: 'kw-app-shell',
  imports: [RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './app-shell.html',
  styleUrl: './app-shell.css',
})
export class AppShell {
  private readonly support = inject(WebglSupport);
  protected readonly webgl = this.support.available;

  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);

  protected readonly user = this.session.user;

  constructor() {
    afterNextRender(() => {
      setTimeout(() => {
        this.support.check();
      }, WEBGL_CHECK_MS);
    });
  }

  /** Leaves the protected page without waiting for the server. The login page shows the result. */
  protected signOut(): void {
    void this.session.signOut();
    void this.router.navigateByUrl('/login');
  }

  /** Moves focus directly, because a fragment link would resolve against the base URL. */
  protected skipToContent(event: Event, main: HTMLElement): void {
    event.preventDefault();
    main.focus();
  }
}
