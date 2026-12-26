import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ApiClient } from '../../core/http/api-client';
import { SceneHit } from '../../rendering/scene/scene-view';
import { SceneStatus, SceneViewer, toError } from '../../rendering/scene-viewer';
import { formatNumber } from '../../shared/format/format';
import { FailureProbability } from '../../shared/failure-probability/failure-probability';
import { RequestError } from '../../shared/request-error/request-error';
import { apiSceneSource } from './api-scene-source';

const LOADING: SceneStatus = { phase: 'loading', loadedParts: 0, totalParts: 0, failedParts: 0 };

/** 3D view of a facility with its tooltip, camera buttons and loading state. */
@Component({
  selector: 'kw-scene-viewport',
  imports: [FailureProbability, RequestError],
  templateUrl: './scene-viewport.html',
  styleUrl: './scene-viewport.css',
  host: { '(document:keydown)': 'onKeydown($event)' },
})
export class SceneViewport {
  readonly plantId = input.required<string>();
  /** Pinned part. The camera moves to it unless the user pinned it in this view. */
  readonly partId = input<string | null>(null);

  /** The user pinned a part, or cleared the pin. */
  readonly pinned = output<string | null>();
  /** The pinned object once it is loaded. */
  readonly selectionChange = output<SceneHit | null>();

  private readonly api = inject(ApiClient);
  private readonly container = viewChild.required<ElementRef<HTMLElement>>('container');
  private readonly viewer = signal<SceneViewer | null>(null);

  protected readonly status = signal<SceneStatus>(LOADING);
  protected readonly contextLost = signal(false);
  protected readonly hovered = signal<SceneHit | null>(null);
  protected readonly pointer = signal({ x: 0, y: 0, left: false, above: false });
  protected readonly statusText = computed(() => {
    const { phase, loadedParts, totalParts, failedParts } = this.status();
    if (phase === 'failed') return 'Loading failed';
    if (phase === 'loading') {
      return `Loading ${formatNumber(loadedParts)} of ${formatNumber(totalParts)} parts…`;
    }
    const failed = failedParts > 0 ? `, ${formatNumber(failedParts)} cannot be shown` : '';
    return `${formatNumber(loadedParts)} parts loaded${failed}`;
  });
  /** The requested part does not exist in the loaded scene. */
  protected readonly partMissing = signal(false);

  constructor() {
    effect((onCleanup) => {
      const plantId = this.plantId();
      const container = this.container().nativeElement;
      const viewer = untracked(() => this.createViewer(container, plantId));
      this.viewer.set(viewer);
      void viewer?.load();
      onCleanup(() => {
        this.viewer.set(null);
        viewer?.destroy();
      });
    });

    effect(() => {
      const viewer = this.viewer();
      const partId = this.partId();
      const { phase } = this.status();
      if (!viewer) return;
      const alreadySelected = viewer.selection?.id === partId;
      const found = viewer.selectPart(partId);
      this.partMissing.set(!found && phase === 'ready');
      this.selectionChange.emit(viewer.selection);
      if (found && partId && !alreadySelected) viewer.focusSelection();
    });
  }

  protected retry(): void {
    void this.viewer()?.load();
  }

  protected showOverview(): void {
    this.viewer()?.showOverview();
  }

  protected focusSelection(): void {
    this.viewer()?.focusSelection();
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

  private createViewer(container: HTMLElement, plantId: string): SceneViewer | null {
    this.status.set(LOADING);
    this.contextLost.set(false);
    const style = getComputedStyle(container);
    const color = (name: string) => style.getPropertyValue(`--kw-color-${name}`).trim();
    try {
      return new SceneViewer(container, {
        source: apiSceneSource(this.api, plantId),
        backgroundColor: color('canvas'),
        highlightColors: { hover: color('primary'), selection: color('selection') },
        animate: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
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
          this.pinned.emit(hit?.kind === 'part' ? hit.id : null);
        },
        onContextChange: (available) => {
          this.contextLost.set(!available);
        },
      });
    } catch (error) {
      this.status.set({ ...LOADING, phase: 'failed', error: toError(error) });
      return null;
    }
  }
}
