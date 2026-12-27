import { DestroyRef, DOCUMENT, effect, inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { forkJoin, map, Observable, of, tap } from 'rxjs';
import { loginUrl } from '../../core/auth/login-url';
import { Plant, User } from '../../core/contracts/api';
import { AuthSession } from '../../core/auth/auth-session';
import { WebglSupport } from '../../core/configuration/webgl-support';
import { ApiClient } from '../../core/http/api-client';
import { Size } from '../../rendering/engine/viewer-engine';
import { SceneListener, SceneViewer } from '../../rendering/scene-viewer';
import type { FacilityPair } from '../../shared/facilities';
import { combinedSource } from '../../rendering/streaming/combined-source';
import { apiSceneSource } from './api-scene-source';

/** A view that nobody opens returns its graphics memory after this time. */
const KEEP_MS = 5 * 60_000;
/** Space around the 3D view, in CSS pixels. A wrong value costs one resize when the page opens. */
const SIDE_PANEL = 272;
const BARS = 115;
const NARROW = 768;

interface KeptViewer {
  readonly plantId: string;
  readonly viewer: SceneViewer;
  readonly timer: ReturnType<typeof setTimeout>;
  readonly expiresAt: number;
  /** A guest can prepare shaders, but cannot load a scene. */
  owner: User | null;
  checked?: Plant;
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
  private showing: User | null = null;
  private readonly router = inject(Router);

  constructor() {
    effect(() => {
      const current = this.session.user();
      if (this.kept?.owner && this.kept.owner !== current) this.release();
    });

    const discard = () => {
      this.release();
    };
    window.addEventListener('memorypressure', discard);
    window.addEventListener('pagehide', discard);
    document.addEventListener('freeze', discard);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener('memorypressure', discard);
      window.removeEventListener('pagehide', discard);
      document.removeEventListener('freeze', discard);
      this.release();
    });
  }

  /** Reuse the page's protected plant read to check the revision of any prepared scene. */
  plant(plantId: string): Observable<Plant> {
    const id = plantId.toLowerCase();
    if (this.kept?.plantId !== id) this.release();
    const { kept } = this;
    const owner = this.session.user();
    // Only the initial deep link shares the route guard's fresh /auth/me. A card may
    // have loaded its scene before another tab switched accounts.
    const navigation = this.router.currentNavigation() ?? this.router.lastSuccessfulNavigation();
    const initial = navigation?.previousNavigation === null;
    return forkJoin({
      plant: this.api.get('/plants/{id}', { path: { id } }),
      user: kept && !initial ? this.api.get('/auth/me') : of(owner),
    }).pipe(
      map(({ plant, user }) => {
        if (!owner || this.session.user() !== owner || plant.id.toLowerCase() !== id)
          throw new Error('Facility or session changed');
        if (user?.id !== owner.id) {
          this.session.clear();
          void this.router.navigateByUrl(loginUrl(this.router, this.router.url, 'expired'));
          throw new Error('Account changed');
        }
        if (kept) kept.checked = plant;
        return plant;
      }),
      tap({
        error: () => {
          if (this.kept === kept) this.release();
        },
      }),
    );
  }

  /** Loads the overview of a facility in the background, for a guest only what needs no data. */
  async prepare(id: string, priority: 'idle' | 'chosen' = 'chosen'): Promise<void> {
    const plantId = id.toLowerCase();
    // A delayed import or the first card on a return to the list must not replace the user's choice.
    if (this.showing || (priority === 'idle' && this.kept)) return;
    if (this.kept?.plantId !== plantId) {
      this.release();
      this.keep(plantId, this.create(plantId, this.whileKept, this.expectedSize()), null);
    }
    const { kept } = this;
    const user = await this.session.restore().catch(() => null);
    if (!user || user !== this.session.user() || !kept || kept !== this.kept || kept.owner) return;
    kept.owner = user;
    await kept.viewer.load();
  }

  /** Use only the exact plant response that checked this scene. */
  show(plant: Plant, container: HTMLElement, listener: SceneListener, city?: Plant): SceneViewer {
    const { kept } = this;
    const owner = this.session.user();
    if (!owner) throw new Error('No active session');
    if (
      city ||
      kept?.plantId !== plant.id ||
      kept.viewer.phase === 'failed' ||
      Date.now() >= kept.expiresAt ||
      (kept.owner && (kept.owner !== owner || kept.checked !== plant)) ||
      (kept.viewer.sceneRevision !== null && kept.viewer.sceneRevision !== plant.sceneRevision)
    ) {
      this.release();
      const { clientWidth: width, clientHeight: height } = container;
      const viewer = this.create(plant.id, listener, { width, height }, city && { plant, city });
      viewer.attach(container, plant.sceneRevision);
      this.showing = owner;
      void viewer.load();
      return viewer;
    }
    const { viewer, timer } = kept;
    clearTimeout(timer);
    this.kept = null;
    viewer.listen(listener);
    viewer.attach(container, plant.sceneRevision);
    this.showing = owner;
    if (!kept.owner) void viewer.load();
    return viewer;
  }

  /** Drop incomplete scenes so no chunk requests keep running off the page. */
  hide(plantId: string, viewer: SceneViewer, paired = false): void {
    const owner = this.showing;
    this.showing = null;
    // A cached single-site revision cannot validate a second publication.
    if (paired || !viewer.canPause || !owner || this.session.user() !== owner) {
      viewer.destroy();
      return;
    }
    viewer.listen(this.whileKept);
    viewer.detach();
    this.keep(plantId, viewer, owner);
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

  private keep(plantId: string, viewer: SceneViewer, owner: User | null): void {
    this.release();
    const timer = setTimeout(() => {
      this.release();
    }, KEEP_MS);
    this.kept = {
      plantId,
      viewer,
      owner,
      timer,
      expiresAt: Date.now() + KEEP_MS,
    };
  }

  /** Replaced in tests, which have no graphics device. */
  protected create(
    plantId: string,
    listener: SceneListener,
    size: Size,
    pair?: FacilityPair,
  ): SceneViewer {
    const style = getComputedStyle(this.root);
    const color = (name: string) => style.getPropertyValue(`--kw-color-${name}`).trim();
    try {
      const source = apiSceneSource(this.api, plantId);
      const viewer = new SceneViewer(
        {
          source: pair
            ? combinedSource(source, apiSceneSource(this.api, pair.city.id), pair.plant, pair.city)
            : source,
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
