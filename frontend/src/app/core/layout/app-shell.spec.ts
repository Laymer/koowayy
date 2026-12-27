import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthSession } from '../auth/auth-session';
import { WebglSupport } from '../configuration/webgl-support';
import { AppShell } from './app-shell';

describe('AppShell', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('gives the viewer a second to confirm WebGL before checking support', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: AuthSession, useValue: { user: signal(null) } }],
    });
    const support = TestBed.inject(WebglSupport);
    const check = vi.spyOn(support, 'check');
    const create = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');
    const fixture = TestBed.createComponent(AppShell);
    fixture.detectChanges();

    vi.advanceTimersByTime(999);
    expect(check).not.toHaveBeenCalled();
    support.confirm();
    vi.advanceTimersByTime(1);
    expect(check).toHaveBeenCalledOnce();
    expect(create).not.toHaveBeenCalled();
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('footer')?.textContent).toContain(
      'WebGL 2 available',
    );
  });
});
