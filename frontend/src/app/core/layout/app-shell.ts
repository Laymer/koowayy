import { afterNextRender, Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthSession } from '../auth/auth-session';
import { WebglSupport } from '../configuration/webgl-support';
import { ErrorNotifications } from '../errors/error-notifications';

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
  protected readonly signingOut = signal(false);

  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  private readonly errors = inject(ErrorNotifications);

  protected readonly user = this.session.user;

  constructor() {
    afterNextRender(() => {
      setTimeout(() => {
        this.support.check();
      }, WEBGL_CHECK_MS);
    });
  }

  protected async signOut(): Promise<void> {
    if (this.signingOut()) return;
    this.signingOut.set(true);
    try {
      await this.session.signOut();
      await this.router.navigateByUrl('/login');
    } catch {
      this.errors.show('Sign-out failed. You are still signed in. Try again.');
    } finally {
      this.signingOut.set(false);
    }
  }

  /** Moves focus directly, because a fragment link would resolve against the base URL. */
  protected skipToContent(event: Event, main: HTMLElement): void {
    event.preventDefault();
    main.focus();
  }
}
