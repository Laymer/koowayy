import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Injectable } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AuthSession } from '../../core/auth/auth-session';
import { SceneListener, SceneViewer } from '../../rendering/scene-viewer';
import { FacilityViewers } from './facility-viewers';

const user = { id: 'u', username: 'viewer', roles: ['VIEWER'] };

/** Records what happens to a view, without a graphics device. */
class FakeViewer {
  phase = 'ready';
  readonly load = vi.fn(() => Promise.resolve());
  readonly refresh = vi.fn(() => Promise.resolve());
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
  protected override create(plantId: string, listener: SceneListener): SceneViewer {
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
  const open = (plantId: string) => viewers.show(plantId, container, page) as unknown as FakeViewer;
  const close = (viewer: FakeViewer) => {
    viewers.hide(viewer.plantId, viewer as unknown as SceneViewer);
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    created.length = 0;
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), TestViewers],
    });
    viewers = TestBed.inject(TestViewers);
    session = TestBed.inject(AuthSession);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows the facility that it has prepared', async () => {
    await signIn();
    await Promise.all([viewers.prepare('a'), viewers.prepare('a')]);
    expect(created).toHaveLength(1);
    const viewer = open('a');
    expect(viewer).toBe(created[0]);
    expect(viewer.load).toHaveBeenCalledOnce();
    expect(viewer.attach).toHaveBeenCalledWith(container);
    expect(viewer.listener).toBe(page);
    expect(viewer.refresh).not.toHaveBeenCalled();
    // It belongs to the page now, so no time limit applies any more.
    vi.advanceTimersByTime(3_600_000);
    expect(viewer.destroy).not.toHaveBeenCalled();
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
    const first = open('a');
    close(first);
    await viewers.prepare('b');
    const second = open('b');
    expect(first.destroy).toHaveBeenCalledOnce();
    close(second);
    await viewers.prepare('a', 'idle');
    expect(open('b')).toBe(second);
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
    expect(open('b')).toBe(created[1]);
  });

  it('keeps a closed facility and looks for changes when it is opened again', async () => {
    await signIn();
    const viewer = open('a');
    expect(viewer.load).toHaveBeenCalledOnce();
    close(viewer);
    expect(viewer.detach).toHaveBeenCalledOnce();
    expect(viewer.listener).not.toBe(page);

    expect(open('a')).toBe(viewer);
    expect(viewer.load).toHaveBeenCalledOnce();
    expect(viewer.refresh).toHaveBeenCalledOnce();
  });

  it('looks for changes when the preparation was long ago', async () => {
    await signIn();
    await viewers.prepare('a');
    vi.advanceTimersByTime(60_000);
    expect(open('a').refresh).toHaveBeenCalledOnce();
  });

  it('keeps only one facility, and only for a while', async () => {
    await signIn();
    const first = open('a');
    close(first);
    await viewers.prepare('b');
    expect(first.destroy).toHaveBeenCalledOnce();
    expect(created).toHaveLength(2);

    vi.advanceTimersByTime(3_600_000);
    expect(created[1]?.destroy).toHaveBeenCalledOnce();
    expect(open('b')).toBe(created[2]);
  });

  it('discards an incomplete viewer even while the user stays signed in', async () => {
    await signIn();
    const unfinished = open('a');
    unfinished.phase = 'loading';
    close(unfinished);
    expect(unfinished.destroy).toHaveBeenCalledOnce();
    expect(unfinished.detach).not.toHaveBeenCalled();
    expect(open('a')).not.toBe(unfinished);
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

    // The page is closed only after the session has ended.
    const shown = open('a');
    close(shown);
    expect(shown.destroy).toHaveBeenCalledOnce();
  });

  it('loads data for a guest only after signing in', async () => {
    await signIn(null);
    await viewers.prepare('a');
    const [viewer] = created;
    expect(viewer?.load).not.toHaveBeenCalled();

    vi.spyOn(session, 'restore').mockResolvedValue(user as never);
    await viewers.prepare('a');
    expect(created).toHaveLength(1);
    expect(viewer?.load).toHaveBeenCalledOnce();
  });

  it('loads a view that was prepared for a guest when its page opens', async () => {
    await signIn(null);
    await viewers.prepare('a');
    expect(open('a')).toBe(created[0]);
    expect(created[0]?.load).toHaveBeenCalledOnce();
  });
});
