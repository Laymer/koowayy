import { DOCUMENT, effect, inject, Injectable } from '@angular/core';
import { AuthSession } from '../../core/auth/auth-session';
import { WebglSupport } from '../../core/configuration/webgl-support';
import { ApiClient } from '../../core/http/api-client';
import { Size } from '../../rendering/engine/viewer-engine';
import { SceneListener, SceneViewer } from '../../rendering/scene-viewer';
import { apiSceneSource } from './api-scene-source';

/** A view that nobody opens returns its graphics memory after this time. */
const KEEP_MS = 5 * 60_000;
/** A scene that was loaded longer ago may have changed on the server. */
const FRESH_MS = 30_000;
/** Space around the 3D view, in CSS pixels. A wrong value costs one resize when the page opens. */
const SIDE_PANEL = 272;
const BARS = 115;
const NARROW = 768;

interface KeptViewer {
  readonly plantId: string;
  readonly viewer: SceneViewer;
  readonly timer: ReturnType<typeof setTimeout>;
  /** Null while nobody is signed in, because a guest gets no data. */
  loadedAt: number | null;
}

/**
 * Keeps the 3D view of one facility ready while its page is not open. Creating the graphics context,
 * the shaders and the geometry takes far longer than showing them.
 */
@Injectable({ providedIn: 'root' })
export class FacilityViewers {
  private readonly api = inject(ApiClient);
  private readonly session = inject(AuthSession);
  private readonly support = inject(WebglSupport);
  private readonly root = inject(DOCUMENT).documentElement;
  private kept: KeptViewer | null = null;
  /** While a page is open, it owns the only viewer. */
  private showing = false;

  constructor() {
    let signedIn = false;
    effect(() => {
      // Engineering data must not outlive the session.
      if (signedIn && !this.session.user()) this.release();
      signedIn = this.session.user() !== null;
    });
  }

  /** Loads the overview of a facility in the background, for a guest only what needs no data. */
  async prepare(plantId: string, priority: 'idle' | 'chosen' = 'chosen'): Promise<void> {
    // A delayed import or the first card on a return to the list must not replace the user's choice.
    if (this.showing || (priority === 'idle' && this.kept)) return;
    if (this.kept?.plantId !== plantId) {
      this.release();
      this.keep(plantId, this.create(plantId, this.whileKept, this.expectedSize()), null);
    }
    const user = await this.session.restore().catch(() => null);
    const { kept } = this;
    if (!user || kept?.plantId !== plantId || kept.loadedAt !== null) return;
    kept.loadedAt = Date.now();
    await kept.viewer.load();
  }

  /** Shows a facility in a container, at once if it was prepared. Throws without WebGL. */
  show(plantId: string, container: HTMLElement, listener: SceneListener): SceneViewer {
    const { kept } = this;
    if (kept?.plantId !== plantId || kept.viewer.phase === 'failed') {
      this.release();
      const { clientWidth: width, clientHeight: height } = container;
      const viewer = this.create(plantId, listener, { width, height });
      viewer.attach(container);
      this.showing = true;
      void viewer.load();
      return viewer;
    }
    const { viewer, loadedAt, timer } = kept;
    clearTimeout(timer);
    this.kept = null;
    viewer.listen(listener);
    viewer.attach(container);
    this.showing = true;
    if (loadedAt === null) void viewer.load();
    else if (Date.now() - loadedAt > FRESH_MS) void viewer.refresh();
    return viewer;
  }

  /** Takes back a view whose page was closed. */
  hide(plantId: string, viewer: SceneViewer): void {
    this.showing = false;
    // Incomplete loads must not keep retrying while the view is off screen.
    if (viewer.phase !== 'ready' || !this.session.user()) {
      viewer.destroy();
      return;
    }
    viewer.listen(this.whileKept);
    viewer.detach();
    this.keep(plantId, viewer, 0);
  }

  release(): void {
    if (!this.kept) return;
    clearTimeout(this.kept.timer);
    this.kept.viewer.destroy();
    this.kept = null;
  }

  private readonly whileKept: SceneListener = {
    onStatus: () => undefined,
    onHover: () => undefined,
    onPin: () => undefined,
    onContextChange: () => {
      this.release();
    },
  };

  private keep(plantId: string, viewer: SceneViewer, loadedAt: number | null): void {
    this.release();
    const timer = setTimeout(() => {
      this.release();
    }, KEEP_MS);
    this.kept = { plantId, viewer, loadedAt, timer };
  }

  /** Replaced in tests, which have no graphics device. */
  protected create(plantId: string, listener: SceneListener, size: Size): SceneViewer {
    const style = getComputedStyle(this.root);
    const color = (name: string) => style.getPropertyValue(`--kw-color-${name}`).trim();
    try {
      const viewer = new SceneViewer(
        {
          source: apiSceneSource(this.api, plantId),
          backgroundColor: color('canvas'),
          highlightColors: { hover: color('primary'), selection: color('selection') },
          animate: !matchMedia('(prefers-reduced-motion: reduce)').matches,
          size,
        },
        listener,
      );
      this.support.confirm();
      return viewer;
    } catch (error) {
      this.support.check();
      throw error;
    }
  }

  private expectedSize(): Size {
    const { clientWidth, clientHeight } = this.root;
    const side = clientWidth < NARROW ? 0 : SIDE_PANEL;
    return { width: clientWidth - side, height: clientHeight - BARS };
  }
}
