import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AuthSession } from './auth-session';

describe('AuthSession', () => {
  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
  });

  it('gives up on a sign-out that gets no answer and does not repeat it', async () => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const session = TestBed.inject(AuthSession);
    const http = TestBed.inject(HttpTestingController);
    const done = session.signOut();
    http.expectOne('/api/v1/auth/csrf').flush({ headerName: 'X-XSRF-TOKEN', token: 't' });
    const logout = http.expectOne('/api/v1/auth/logout');

    await vi.advanceTimersByTimeAsync(14_999);
    expect(session.signOutState()).toBe('pending');
    await vi.advanceTimersByTimeAsync(1);
    await done;
    expect(session.signOutState()).toBe('unconfirmed');
    expect(logout.cancelled).toBe(true);
    await vi.advanceTimersByTimeAsync(60_000);
    http.verify();
  });
});
