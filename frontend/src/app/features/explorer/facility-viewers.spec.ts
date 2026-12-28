import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Injectable } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Navigation, provideRouter, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Plant } from '../../core/contracts/api';
import { AuthSession } from '../../core/auth/auth-session';
import { SceneListener, SceneViewer } from '../../rendering/scene-viewer';
import { FacilityViewers } from './facility-viewers';

const user = { id: 'u', username: 'viewer', roles: ['VIEWER'] };

/** Records what happens to a view, without a graphics device. */
class FakeViewer {
  phase = 'ready';
  get canPause() {
    return this.phase === 'ready';
  }
  readonly load = vi.fn(() => Promise.resolve());
  sceneRevision: number | null = 1;
  readonly attach = vi.fn();
  readonly detach = vi.fn();
  readonly destroy = vi.fn();

  constructor(
    readonly plantId: string,
    public listener: SceneListener,
  ) {}

  listen(listener: SceneListener): void {
    this.listener = listener;
  }
}

const created: FakeViewer[] = [];

@Injectable()
class TestViewers extends FacilityViewers {
  override create(plantId: string, listener: SceneListener): SceneViewer {
    const viewer = new FakeViewer(plantId, listener);
    created.push(viewer);
    return viewer as unknown as SceneViewer;
  }
}

describe('FacilityViewers', () => {
  const container = document.createElement('div');
  const page: SceneListener = {
    onStatus: () => undefined,
    onHover: () => undefined,
    onPin: () => undefined,
    onContextChange: () => undefined,
  };
  let viewers: TestViewers;
  let session: AuthSession;

  const signIn = async (answer: typeof user | null = user) => {
    const known = session.restore();
    const request = TestBed.inject(HttpTestingController).expectOne('/api/v1/auth/me');
    if (answer) request.flush(answer);
    else request.flush(null, { status: 401, statusText: 'Unauthorized' });
    await known;
    TestBed.tick();
  };
  const plant = (id: string, sceneRevision = 1) => ({ id, sceneRevision }) as Plant;
  const show = (entry: Plant) => viewers.show(entry, container, page) as unknown as FakeViewer;
  const open = (id: string) => show(plant(id));
  const pending = () => firstValueFrom(viewers.plant('a'));
  const check = () => TestBed.inject(HttpTestingController).expectOne('/api/v1/auth/me');
  const metadata = () => TestBed.inject(HttpTestingController).expectOne('/api/v1/plants/a');
  const validate = async (revision = 1, id = 'a') => {
    const next = firstValueFrom(viewers.plant(id));
    TestBed.inject(HttpTestingController)
      .expectOne('/api/v1/plants/' + id)
      .flush(plant(id, revision));
    check().flush(user);
    return next;
  };
  const close = (viewer: FakeViewer) => {
    viewers.hide(viewer.plantId, viewer as unknown as SceneViewer);
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    created.length = 0;
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), TestViewers],
    });
    viewers = TestBed.inject(TestViewers);
    session = TestBed.inject(AuthSession);
  });

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    vi.useRealTimers();
  });

  it('shows the facility that it has prepared', async () => {
    await signIn();
    await Promise.all([viewers.prepare('a'), viewers.prepare('a')]);
    expect(created).toHaveLength(1);
    const viewer = show(await validate());
    expect(viewer).toBe(created[0]);
    expect(viewer.load).toHaveBeenCalledOnce();
    expect(viewer.attach).toHaveBeenCalledWith(container, 1);
    expect(viewer.listener).toBe(page);
    expect(viewer.attach).toHaveBeenCalledOnce();
    // It belongs to the page now, so no time limit applies any more.
    vi.advanceTimersByTime(3_600_000);
    expect(viewer.destroy).not.toHaveBeenCalled();
  });

  it('never substitutes a one-site view for the pair or caches the pair as one site', async () => {
    await signIn();
    await viewers.prepare('a');
    const station = await validate();
    const create = vi.spyOn(viewers, 'create');
    const pair = viewers.show(station, container, page, plant('harbor', 5));
    expect(created[0]?.destroy).toHaveBeenCalledOnce();
    expect(pair).toBe(created[1]);
    expect(create).toHaveBeenCalledWith('a', page, expect.anything(), {
      plant: station,
      city: plant('harbor', 5),
    });
    expect(created[1]?.load).toHaveBeenCalledOnce();
    viewers.hide('a', pair, true);
    expect(created[1]?.destroy).toHaveBeenCalledOnce();
    expect(created[1]?.detach).not.toHaveBeenCalled();
    expect(open('a')).toBe(created[2]);
  });

  it('prepares nothing while the page of the facility is already open', async () => {
    await signIn();
    open('a');
    await viewers.prepare('a');
    await viewers.prepare('b');
    expect(created).toHaveLength(1);
  });

  it('keeps the previous choice on returning to a list with another facility first', async () => {
    await signIn();
    await viewers.prepare('a', 'idle');
    const first = show(await validate());
    close(first);
    await viewers.prepare('b');
    const second = show(await validate(1, 'b'));
    expect(first.destroy).toHaveBeenCalledOnce();
    close(second);
    await viewers.prepare('a', 'idle');
    const next = firstValueFrom(viewers.plant('b'));
    check().flush(user);
    TestBed.inject(HttpTestingController).expectOne('/api/v1/plants/b').flush(plant('b'));
    expect(show(await next)).toBe(second);
    expect(second.destroy).not.toHaveBeenCalled();
    expect(created).toHaveLength(2);
  });

  it('loads only the last choice when a session check is pending', async () => {
    const first = viewers.prepare('a', 'idle');
    const second = viewers.prepare('b');
    await signIn();
    await Promise.all([first, second]);
    expect(created[0]?.destroy).toHaveBeenCalledOnce();
    expect(created[0]?.load).not.toHaveBeenCalled();
    expect(created[1]?.load).toHaveBeenCalledOnce();
    expect(show(await validate(1, 'b'))).toBe(created[1]);
  });

  it('waits for the account and protected plant read before showing the same scene', async () => {
    await signIn();
    const viewer = open('a');
    close(viewer);
    expect(viewer.detach).toHaveBeenCalledOnce();
    expect(viewer.listener).not.toBe(page);
    const next = pending().then(show);
    metadata().flush(plant('a'));
    await Promise.resolve();
    expect(viewer.attach).toHaveBeenCalledOnce();
    check().flush(user);
    expect(await next).toBe(viewer);
    expect(viewer.attach).toHaveBeenCalledTimes(2);
    expect(viewer.load).toHaveBeenCalledOnce();
  });

  it('rejects a matching but unchecked plant object', async () => {
    await signIn();
    const viewer = open('a');
    close(viewer);
    await validate();
    expect(open('a')).not.toBe(viewer);
    expect(viewer.destroy).toHaveBeenCalledOnce();
  });

  it('discards the previous scene when the published revision changed', async () => {
    await signIn();
    const viewer = open('a');
    close(viewer);
    const next = show(await validate(2));
    expect(next).not.toBe(viewer);
    expect(next.load).toHaveBeenCalledOnce();
    expect(viewer.attach).toHaveBeenCalledOnce();
    expect(viewer.destroy).toHaveBeenCalledOnce();
  });

  it('uses the initial deep link identity check without repeating it', async () => {
    await signIn();
    vi.spyOn(TestBed.inject(Router), 'currentNavigation').mockReturnValue({
      previousNavigation: null,
    } as Navigation);
    await viewers.prepare('a');
    const next = pending();
    metadata().flush(plant('a', 2));
    const replacement = show(await next);
    expect(replacement).not.toBe(created[0]);
    expect(created[0]?.destroy).toHaveBeenCalledOnce();
    expect(created[0]?.attach).not.toHaveBeenCalled();
  });

  it('rejects a plant with a different identity and destroys its prepared viewer', async () => {
    await signIn();
    await viewers.prepare('a');
    const next = pending();
    check().flush(user);
    metadata().flush(plant('b'));
    await expect(next).rejects.toThrow('Facility or session changed');
    expect(created[0]?.destroy).toHaveBeenCalledOnce();
  });

  it('destroys a paused viewer on a failed check and cancels the other read', async () => {
    await signIn();
    const viewer = open('a');
    close(viewer);
    const next = pending();
    const request = metadata();
    check().flush(null, { status: 503, statusText: 'Unavailable' });
    await expect(next).rejects.toMatchObject({ status: 503 });
    expect(request.cancelled).toBe(true);
    expect(viewer.destroy).toHaveBeenCalledOnce();
  });

  it('forgets the current account and returns to login when the cookie has changed users', async () => {
    await signIn();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const viewer = open('a');
    close(viewer);
    const next = pending();
    check().flush({ ...user, id: 'other' });
    metadata().flush(plant('a'));
    await expect(next).rejects.toThrow('Account changed');
    expect(navigate).toHaveBeenCalledOnce();
    expect(session.user()).toBeNull();
    expect(viewer.destroy).toHaveBeenCalledOnce();
  });

  it('discards a card prepared for a different account before the first visit', async () => {
    await signIn();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    await viewers.prepare('a', 'idle');
    const next = pending().then(show);
    metadata().flush(plant('a'));
    check().flush({ ...user, id: 'other' });
    await expect(next).rejects.toThrow('Account changed');
    expect(navigate).toHaveBeenCalledOnce();
    expect(session.user()).toBeNull();
    expect(created[0]?.attach).not.toHaveBeenCalled();
    expect(created[0]?.destroy).toHaveBeenCalledOnce();
  });

  it('rejects a matching but unchecked card preparation', async () => {
    await signIn();
    await viewers.prepare('a');
    await validate();
    expect(open('a')).not.toBe(created[0]);
    expect(created[0]?.destroy).toHaveBeenCalledOnce();
  });

  it('accepts a canonical plant response to an uppercase UUID deep link', async () => {
    await signIn();
    const id = 'd90db2e2-a8db-4caa-a922-b3fd35fdb500';
    vi.spyOn(TestBed.inject(Router), 'currentNavigation').mockReturnValue({
      previousNavigation: null,
    } as Navigation);
    await viewers.prepare(id.toUpperCase());
    const next = firstValueFrom(viewers.plant(id.toUpperCase()));
    TestBed.inject(HttpTestingController)
      .expectOne('/api/v1/plants/' + id)
      .flush(plant(id));
    expect(show(await next)).toBe(created[0]);
  });

  it('never restores a checked scene after sign-out', async () => {
    await signIn();
    const viewer = open('a');
    close(viewer);
    const next = pending();
    session.clear();
    TestBed.tick();
    check().flush(user);
    metadata().flush(plant('a'));
    await expect(next).rejects.toThrow('Facility or session changed');
    expect(() => open('a')).toThrow('No active session');
    expect(viewer.destroy).toHaveBeenCalledOnce();
  });

  it('leaves a new preparation alone if an old request fails', async () => {
    await signIn();
    close(open('a'));
    const next = pending();
    await viewers.prepare('b');
    check().flush(user);
    metadata().flush(null, { status: 404, statusText: 'Unknown' });
    await expect(next).rejects.toMatchObject({ status: 404 });
    expect(show(await validate(1, 'b'))).toBe(created[1]);
  });

  it('releases the old facility on a direct switch', async () => {
    await signIn();
    const previous = open('b');
    close(previous);
    const next = pending();
    expect(previous.destroy).toHaveBeenCalledOnce();
    metadata().flush(plant('a'));
    expect(show(await next).plantId).toBe('a');
  });

  it('checks the deadline even when a background tab delayed the timeout', async () => {
    await signIn();
    const viewer = open('a');
    close(viewer);
    const entry = await validate();
    vi.setSystemTime(Date.now() + 300000);
    expect(show(entry)).not.toBe(viewer);
    expect(viewer.destroy).toHaveBeenCalledOnce();
  });

  it.each(['memorypressure', 'pagehide', 'freeze'])(
    'drops idle graphics resources on %s',
    async (name) => {
      await signIn();
      const viewer = open('a');
      close(viewer);
      (name === 'freeze' ? document : window).dispatchEvent(new Event(name));
      expect(viewer.destroy).toHaveBeenCalledOnce();
      expect(open('a')).not.toBe(viewer);
    },
  );

  it('discards a viewer closed before it finished loading', async () => {
    await signIn();
    const viewer = open('a');
    viewer.phase = 'loading';
    close(viewer);
    expect(viewer.destroy).toHaveBeenCalledOnce();
    expect(viewer.detach).not.toHaveBeenCalled();
  });

  it('keeps only one facility, and only for a while', async () => {
    await signIn();
    const first = open('a');
    close(first);
    await viewers.prepare('b');
    expect(first.destroy).toHaveBeenCalledOnce();
    expect(created).toHaveLength(2);

    vi.advanceTimersByTime(299_999);
    expect(created[1]?.destroy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(created[1]?.destroy).toHaveBeenCalledOnce();
    expect(open('b')).toBe(created[2]);
  });

  it('replaces a view that has failed', async () => {
    await signIn();
    const failed = open('a');
    failed.phase = 'failed';
    close(failed);
    expect(failed.destroy).toHaveBeenCalledOnce();

    await viewers.prepare('a');
    const [, prepared] = created;
    if (prepared) prepared.phase = 'failed';
    expect(open('a')).toBe(created[2]);
    expect(prepared?.destroy).toHaveBeenCalledOnce();
  });

  it('gives up a kept view that lost its graphics context', async () => {
    await signIn();
    const viewer = open('a');
    close(viewer);
    viewer.listener.onContextChange(false);
    expect(viewer.destroy).toHaveBeenCalledOnce();
    expect(open('a')).not.toBe(viewer);
  });

  it('forgets all data when the session ends', async () => {
    await signIn();
    const kept = open('a');
    close(kept);
    session.clear();
    TestBed.tick();
    expect(kept.destroy).toHaveBeenCalledOnce();
  });

  it('discards a viewer closed after the session ended', async () => {
    await signIn();
    const shown = open('a');
    session.clear();
    close(shown);
    expect(shown.destroy).toHaveBeenCalledOnce();
  });

  it('does not start a deferred load after the user signed out', async () => {
    await signIn();
    const waiting = viewers.prepare('a');
    session.clear();
    await waiting;
    TestBed.tick();
    expect(created[0]?.load).not.toHaveBeenCalled();
  });

  it('loads data for a guest only after signing in', async () => {
    await signIn(null);
    await viewers.prepare('a');
    const [viewer] = created;
    expect(viewer?.load).not.toHaveBeenCalled();

    vi.spyOn(session, 'user').mockReturnValue(user as never);
    vi.spyOn(session, 'restore').mockResolvedValue(user as never);
    await viewers.prepare('a');
    expect(created).toHaveLength(1);
    expect(viewer?.load).toHaveBeenCalledOnce();
  });

  it('loads a view that was prepared for a guest when its page opens', async () => {
    await signIn(null);
    await viewers.prepare('a');
    vi.spyOn(session, 'user').mockReturnValue(user as never);
    expect(open('a')).toBe(created[0]);
    expect(created[0]?.load).toHaveBeenCalledOnce();
  });
});
