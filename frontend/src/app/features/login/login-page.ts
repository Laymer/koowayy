import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { AuthSession } from '../../core/auth/auth-session';
import { returnTarget } from '../../core/auth/login-url';
import { ApiError } from '../../core/http/api-error';

const REASONS: Readonly<Record<string, string>> = {
  expired: 'Your session has expired. Sign in again to continue.',
  unavailable: 'koowayy cannot be reached right now.',
};

@Component({
  selector: 'kw-login-page',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './login-page.html',
  styleUrl: './login-page.css',
})
export class LoginPage {
  /** Query parameters. */
  readonly reason = input<string>();
  readonly returnUrl = input<string>();

  /** The template's `required` attributes add the validation. */
  protected readonly form = new FormGroup({
    username: new FormControl('', { nonNullable: true }),
    password: new FormControl('', { nonNullable: true }),
  });
  protected readonly submitted = signal(false);
  protected readonly pending = signal(false);
  protected readonly failure = signal<string | null>(null);
  protected readonly notice = computed(() =>
    this.failure() === null ? (REASONS[this.reason() ?? ''] ?? null) : null,
  );
  /** Parsed, because routerLink would encode the query of a string as part of the path. */
  protected readonly target = computed(() => this.router.parseUrl(returnTarget(this.returnUrl())));

  private readonly session = inject(AuthSession);
  private readonly router = inject(Router);
  protected readonly signOutState = this.session.signOutState;
  private readonly retried = signal(false);
  private readonly usernameInput = viewChild.required<ElementRef<HTMLInputElement>>('username');
  private readonly passwordInput = viewChild.required<ElementRef<HTMLInputElement>>('password');

  constructor() {
    afterRenderEffect(() => {
      // The retry button had the focus and is gone now.
      if (this.retried() && this.signOutState() === 'none') {
        this.usernameInput().nativeElement.focus();
      }
    });
  }

  protected retrySignOut(): void {
    this.retried.set(true);
    void this.session.signOut();
  }

  protected async signIn(): Promise<void> {
    if (this.pending()) return;
    this.submitted.set(true);
    this.failure.set(null);
    const { username, password } = this.form.controls;
    if (this.form.invalid) {
      (username.invalid ? this.usernameInput() : this.passwordInput()).nativeElement.focus();
      return;
    }

    this.pending.set(true);
    try {
      await this.session.signIn(username.value, password.value);
    } catch (error) {
      this.failure.set(failureMessage(error));
      password.reset();
      this.submitted.set(false); // The empty password field is not a mistake by the user.
      this.passwordInput().nativeElement.focus();
      return;
    } finally {
      this.pending.set(false);
    }
    await this.router.navigateByUrl(this.target());
  }
}

/** Never says whether the account exists. */
function failureMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'The username or password is incorrect.';
    if (error.status === 429) return 'Too many attempts. Wait a moment, then try again.';
    if (error.unavailable) return 'koowayy cannot be reached. Try again in a moment.';
  }
  return 'Sign-in failed. Try again.';
}
