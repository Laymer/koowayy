import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Bounds } from '../../core/contracts/api';
import { ScenePart } from '../../rendering/scene/instance-batch';
import { SceneHit } from '../../rendering/scene/scene-view';
import { SceneListener, SceneStatus, SceneViewer, Selection } from '../../rendering/scene-viewer';
import { formatNumber } from '../../shared/format/format';
import { FailureProbability } from '../../shared/failure-probability/failure-probability';
import { toError } from '../../shared/to-error';
import { RequestError } from '../../shared/request-error/request-error';
import { RenderDiagnostics } from './render-diagnostics';
import { FacilityViewers } from './facility-viewers';
import { EnergyFlow, hasGeneration } from './energy-flow';
import { NetworkSession } from './network-session';
import { EnergyNetworkPanel } from './energy-network-panel';

const LOADING: SceneStatus = { phase: 'loading', loadedParts: 0, totalParts: 0, failedParts: 0 };

/** 3D view of a facility with its tooltip, camera buttons and loading state. */
@Component({
  selector: 'kw-scene-viewport',
  providers: [NetworkSession],
  imports: [EnergyFlow, EnergyNetworkPanel, FailureProbability, RenderDiagnostics, RequestError],
  templateUrl: './scene-viewport.html',
  styleUrl: './scene-viewport.css',
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class SceneViewport {
  readonly plantId = input.required<string>();
  /** Pinned object. The camera moves to it unless the user pinned it in this view. */
  readonly selection = input<Selection | null>(null);
  /** Region to outline while the user points at it elsewhere. */
  readonly preview = input<Bounds | null>(null);

  /** The user pinned an object, or cleared the pin. */
  readonly pinned = output<SceneHit | null>();
  readonly statusChange = output<SceneStatus>();

  private readonly viewers = inject(FacilityViewers);
  private readonly network = inject(NetworkSession);
  private readonly container = viewChild.required<ElementRef<HTMLElement>>('container');
  protected readonly viewer = signal<SceneViewer | null>(null);

  private pinnedHere: string | null = null;

  protected readonly status = signal<SceneStatus>(LOADING);
  protected readonly generation = computed(() => {
    if (!this.status().totalParts) return [];
    const viewer = this.viewer();
    const metadata = viewer?.cityGrid ?? viewer?.energyFlow;
    return hasGeneration(metadata) ? [metadata] : [];
  });
  private readonly reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  protected readonly animateEnergy = signal(!this.reducedMotion.matches);
  protected readonly diagnosticsShown = signal(false);
  protected readonly contextLost = signal(false);
  protected readonly hovered = signal<SceneHit | null>(null);
  protected readonly pointer = signal({ x: 0, y: 0, left: false, above: false });
  protected readonly statusText = computed(() => {
    const { phase, loadedParts, totalParts, failedParts } = this.status();
    if (phase === 'failed') return 'Loading failed';
    const loaded =
      loadedParts === totalParts
        ? formatNumber(loadedParts)
        : `${formatNumber(loadedParts)} of ${formatNumber(totalParts)}`;
    if (phase === 'loading') return `Loading, ${loaded} parts shown…`;
    const failed = failedParts > 0 ? `, ${formatNumber(failedParts)} cannot be shown` : '';
    return `${loaded} parts shown${failed}`;
  });
  constructor() {
    // A new system preference supersedes this visit's energy-only override.
    const changed = () => {
      this.animateEnergy.set(!this.reducedMotion.matches);
    };
    this.reducedMotion.addEventListener('change', changed);
    inject(DestroyRef).onDestroy(() => {
      this.reducedMotion.removeEventListener('change', changed);
    });
    effect(() => {
      const viewer = this.viewer();
      if (viewer && this.generation().length && viewer.energyAnimation !== this.animateEnergy())
        viewer.setEnergyAnimation(this.animateEnergy());
    });
    let settledId: string | null = null; // Selection that needs no camera movement any more.
    effect((onCleanup) => {
      const plantId = this.plantId();
      this.network.enter(plantId);
      this.hovered.set(null);
      this.pinnedHere = null;
      settledId = null;
      const container = this.container().nativeElement;
      const viewer = untracked(() => this.openViewer(container, plantId));
      this.viewer.set(viewer);
      onCleanup(() => {
        this.viewer.set(null);
        if (viewer) this.viewers.hide(plantId, viewer);
      });
    });

    effect(() => {
      const viewer = this.viewer();
      const selection = this.selection();
      const overviewReady = this.status().totalParts > 0;
      if (!viewer) {
        settledId = null;
        return;
      }
      viewer.select(selection);
      if (!selection) {
        settledId = null;
        return;
      }
      if (selection.id === this.pinnedHere) {
        // Only this selection came from a click in the view. Choosing it again elsewhere moves.
        this.pinnedHere = null;
        settledId = selection.id;
      } else if (overviewReady && settledId !== selection.id && viewer.focusSelection()) {
        settledId = selection.id;
      }
    });
    effect(() => {
      this.viewer()?.preview(this.preview());
    });
    effect(() => {
      this.statusChange.emit(this.status());
    });
  }

  /** Loaded data of a part, or null. */
  findPart(id: string): ScenePart | null {
    return this.viewer()?.findPart(id) ?? null;
  }

  partsOf(assemblyId: string): readonly ScenePart[] {
    return this.viewer()?.partsOf(assemblyId) ?? [];
  }

  protected retry(): void {
    this.viewer()?.retry();
  }

  protected showOverview(): void {
    this.viewer()?.showOverview();
  }

  protected focusSelection(): void {
    this.viewer()?.focusSelection();
  }

  protected toggleDiagnostics(): void {
    this.diagnosticsShown.update((shown) => !shown);
  }

  protected onKeydown(event: KeyboardEvent): void {
    const { target } = event;
    const typing = target instanceof Element && target.closest('input, select, textarea') !== null;
    if (typing || event.ctrlKey || event.altKey || event.metaKey) return;
    switch (event.key) {
      case 'f':
      case 'F':
        this.focusSelection();
        break;
      case 'Home':
        this.showOverview();
        event.preventDefault(); // Otherwise the page scrolls to its start.
        break;
      case 'Escape':
        this.pinned.emit(null);
        break;
    }
  }

  private openViewer(container: HTMLElement, plantId: string): SceneViewer | null {
    this.status.set(LOADING);
    this.contextLost.set(false);
    try {
      return this.viewers.show(plantId, container, this.listenTo(container));
    } catch (error) {
      this.status.set({ ...LOADING, phase: 'failed', error: toError(error) });
      return null;
    }
  }

  private listenTo(container: HTMLElement): SceneListener {
    return {
      onStatus: (status) => {
        this.status.set(status);
      },
      onHover: (hit, position) => {
        this.hovered.set(hit);
        if (!hit || !position) return;
        // Keep the tooltip inside the view.
        this.pointer.set({
          x: position.x,
          y: position.y,
          left: position.x > container.clientWidth / 2,
          above: position.y > container.clientHeight / 2,
        });
      },
      onPin: (hit) => {
        this.pinnedHere = hit?.id ?? null;
        this.pinned.emit(hit);
      },
      onContextChange: (available) => {
        this.contextLost.set(!available);
      },
    };
  }
}
