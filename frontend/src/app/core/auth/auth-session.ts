import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom, Subject } from 'rxjs';
import { User } from '../contracts/api';
import { ApiClient } from '../http/api-client';
import { ApiError } from '../http/api-error';

/**
 * The signed-in user. The session itself is an HttpOnly cookie, so nothing is stored in the
 * browser, and the user is restored from the server after a page reload.
 */
@Injectable({ providedIn: 'root' })
export class AuthSession {
  private readonly api = inject(ApiClient);
  /** Undefined until the server has been asked. */
  private readonly state = signal<User | null | undefined>(undefined);
  private restoring: Promise<User | null> | null = null;

  private readonly cancelReads = new Subject<void>();
  /** Cancel protected requests and any delayed retries when the session changes. */
  readonly readsCancelled = this.cancelReads.asObservable();

  readonly user = computed(() => this.state() ?? null);

  /**
   * Returns the current user, asking the server the first time.
   *
   * @throws ApiError when the server cannot tell; a later call asks again
   */
  async restore(): Promise<User | null> {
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

  /** Keep the local session until the server confirms the logout. */
  async signOut(): Promise<void> {
    try {
      await this.refreshCsrfToken();
      await firstValueFrom(this.api.logout());
    } catch (error) {
      // A 401 means that the session has already ended, which is the intended result.
      if (!(error instanceof ApiError && error.status === 401)) throw error;
    }
    this.clear();
  }

  /** Forgets the user after the server has ended the session. */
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
