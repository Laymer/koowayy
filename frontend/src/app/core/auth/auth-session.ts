import { computed, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom, switchMap, timeout } from 'rxjs';
import { User } from '../contracts/api';
import { ApiClient } from '../http/api-client';
import { ApiError } from '../http/api-error';

/** Set in this tab while a sign-out is unconfirmed. Contains nothing about the user. */
const SIGN_OUT_KEY = 'koowayy.sign-out';

/** A stalled connection must not keep the retry from the user for longer. */
const SIGN_OUT_TIMEOUT_MS = 15_000;

export type SignOutState = 'none' | 'pending' | 'unconfirmed';

/**
 * The signed-in user. The session itself is an HttpOnly cookie, so the user is never stored in the
 * browser, but restored from the server after a page reload.
 */
@Injectable({ providedIn: 'root' })
export class AuthSession {
  private readonly api = inject(ApiClient);
  /** Undefined until the server has been asked. */
  private readonly state = signal<User | null | undefined>(undefined);
  private restoring: Promise<User | null> | null = null;

  readonly user = computed(() => this.state() ?? null);

  private readonly signingOut = signal<SignOutState>(readMarker() ? 'unconfirmed' : 'none');
  readonly signOutState = this.signingOut.asReadonly();

  /**
   * Returns the current user, asking the server the first time. There is none while a sign-out is
   * unconfirmed, even if the server still has the session.
   *
   * @throws ApiError when the server cannot tell; a later call asks again
   */
  async restore(): Promise<User | null> {
    if (this.signingOut() !== 'none') return null;
    const known = this.state();
    if (known !== undefined) return known;
    this.restoring ??= this.fetchUser().finally(() => {
      this.restoring = null;
    });
    return this.restoring;
  }

  async signIn(username: string, password: string): Promise<void> {
    await this.refreshCsrfToken();
    this.state.set(await firstValueFrom(this.api.login(username, password)));
  }

  /**
   * Forgets the user at once, then ends the session on the server. A failure does not tell whether the
   * session ended, so the state stays unconfirmed until the user calls this again.
   */
  async signOut(): Promise<void> {
    if (this.signingOut() === 'pending') return;
    this.signingOut.set('pending');
    writeMarker(true);
    this.clear();
    try {
      await firstValueFrom(
        this.api.get('/auth/csrf').pipe(
          switchMap(() => this.api.logout()),
          timeout(SIGN_OUT_TIMEOUT_MS),
        ),
      );
    } catch (error) {
      // A 401 means that the session has already ended, which is the intended result.
      if (!(error instanceof ApiError && error.status === 401)) {
        this.signingOut.set('unconfirmed');
        return;
      }
    }
    writeMarker(false);
    this.signingOut.set('none');
  }

  /** Forgets the user, which also releases the engineering data that was loaded. */
  clear(): void {
    this.state.set(null);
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

function readMarker(): boolean {
  try {
    return sessionStorage.getItem(SIGN_OUT_KEY) !== null;
  } catch {
    return false; // Storage can be blocked. Then a reload asks the server again.
  }
}

function writeMarker(unconfirmed: boolean): void {
  try {
    if (unconfirmed) sessionStorage.setItem(SIGN_OUT_KEY, 'unconfirmed');
    else sessionStorage.removeItem(SIGN_OUT_KEY);
  } catch {
    // The state in memory still protects this page.
  }
}
