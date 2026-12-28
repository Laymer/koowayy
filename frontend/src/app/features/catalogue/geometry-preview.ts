import {
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { Definition, Material } from '../../core/contracts/api';
import { ApiClient } from '../../core/http/api-client';
import { DefinitionPreview, DefinitionPreviewOptions } from '../../rendering/definition-preview';

/** Picture of a component in its catalogue material. Dragging turns it. */
@Component({
  selector: 'kw-geometry-preview',
  template: `
    <div
      #container
      class="canvas"
      role="img"
      [attr.aria-label]="'Preview of ' + (definition()?.name ?? 'the component')"
    ></div>
    @if (failed()) {
      <p class="kw-muted">The preview cannot be shown.</p>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: grid;
      place-items: center;
      height: 100%;
    }

    .canvas {
      position: absolute;
      inset: 0;
      cursor: grab;
    }

    p {
      position: relative;
    }
  `,
})
export class GeometryPreview {
  /** Null while the component is loading. */
  readonly definition = input.required<Definition | null>();
  readonly material = input<Material | null>(null);

  private readonly api = inject(ApiClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly container = viewChild.required<ElementRef<HTMLElement>>('container');
  private readonly preview = signal<DefinitionPreview | null>(null);
  protected readonly failed = signal(false);

  constructor() {
    effect((onCleanup) => {
      const container = this.container().nativeElement;
      const backgroundColor = getComputedStyle(container)
        .getPropertyValue('--kw-color-canvas')
        .trim();
      let preview: DefinitionPreview;
      try {
        preview = this.create(container, {
          backgroundColor,
          model: (url) =>
            firstValueFrom(this.api.download(url).pipe(takeUntilDestroyed(this.destroyRef))),
        });
      } catch {
        console.error('Cannot create the component preview. WebGL 2 may be unavailable.');
        this.failed.set(true);
        return;
      }
      this.preview.set(preview);
      onCleanup(() => {
        this.preview.set(null);
        preview.destroy();
      });
    });

    effect(() => {
      this.preview()?.setMaterial(this.material());
    });

    effect((onCleanup) => {
      const definition = this.definition();
      const preview = this.preview();
      if (!preview) return;
      this.failed.set(false);
      if (!definition) {
        preview.clear();
        return;
      }
      let current = true;
      onCleanup(() => {
        current = false;
      });
      preview.show(definition.geometry).catch(() => {
        if (!current) return;
        console.error('Cannot load or draw the geometry of the component preview.');
        this.failed.set(true);
      });
    });
  }

  /** Replaced in tests, which have no graphics device. */
  protected create(container: HTMLElement, options: DefinitionPreviewOptions): DefinitionPreview {
    return new DefinitionPreview(container, options);
  }
}
