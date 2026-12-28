import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom, Subject } from 'rxjs';
import { User } from '../contracts/api';
import { ApiClient } from '../http/api-client';
import { ApiError } from '../http/api-error';

const SIGN_OUT_MARKER = 'koowayy.logoutPending';
type LogoutStatus = 'idle' | 'pending' | 'failed';

function initialLogoutStatus(): LogoutStatus {
  try {
    return sessionStorage.getItem(SIGN_OUT_MARKER) === '1' ? 'failed' : 'idle';
  } catch {
    return 'idle';
  }
}

/** User data stays in memory. Only the server can invalidate the HttpOnly cookie. */
@Injectable({ providedIn: 'root' })
export class AuthSession {
  private readonly api = inject(ApiClient);
  /** Undefined until the server has been asked. */
  private readonly state = signal<User | null | undefined>(undefined);
  private restoring: Promise<User | null> | null = null;

  private readonly cancelReads = new Subject<void>();
  /** Cancel protected requests and any delayed retries when the session changes. */
  readonly readsCancelled = this.cancelReads.asObservable();

  private readonly logout = signal<LogoutStatus>(initialLogoutStatus());
  readonly logoutStatus = this.logout.asReadonly();

  readonly user = computed(() => this.state() ?? null);

  /**
   * Returns the current user, asking the server the first time.
   *
   * @throws ApiError when the server cannot tell; a later call asks again
   */
  async restore(): Promise<User | null> {
    if (this.logout() !== 'idle') return null;
    const known = this.state();
    if (known !== undefined) return known;
    this.restoring ??= this.fetchUser().finally(() => {
      this.restoring = null;
    });
    return this.restoring;
  }

  async signIn(username: string, password: string): Promise<void> {
    await this.refreshCsrfToken();
    const user = await firstValueFrom(this.api.login(username, password));
    this.cancelReads.next();
    this.state.set(user);
  }

  /** Discard protected data immediately. A lost response requires explicit confirmation. */
  async signOut(): Promise<void> {
    if (this.logout() === 'pending') return;
    this.logout.set('pending');
    this.clear();
    this.rememberLogout(true);
    try {
      await this.refreshCsrfToken();
      await firstValueFrom(this.api.logout());
    } catch (error) {
      // A 401 means that the session has already ended, which is the intended result.
      if (!(error instanceof ApiError && error.status === 401)) {
        this.logout.set('failed');
        return;
      }
    }
    this.rememberLogout(false);
    this.logout.set('idle');
  }

  /** Prevent a reload from automatically reopening a session with an unconfirmed logout. */
  private rememberLogout(pending: boolean): void {
    try {
      if (pending) sessionStorage.setItem(SIGN_OUT_MARKER, '1');
      else sessionStorage.removeItem(SIGN_OUT_MARKER);
    } catch {
      // Storage may be disabled. Keep the guard active in memory in the current page.
    }
  }

  /** Forgets the user on logout or expiry. */
  clear(): void {
    this.state.set(null);
    this.cancelReads.next();
  }

  private async fetchUser(): Promise<User | null> {
    try {
      const user = await firstValueFrom(this.api.get('/auth/me'));
      this.state.set(user);
      return user;
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) throw error;
      this.state.set(null);
      return null;
    }
  }

  /** Issues a new XSRF-TOKEN cookie, which Angular copies to a header on the next POST. */
  private async refreshCsrfToken(): Promise<void> {
    await firstValueFrom(this.api.get('/auth/csrf'));
  }
}
