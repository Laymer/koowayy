import { Component, computed, effect, input, signal } from '@angular/core';
import { SceneViewer, ViewerDiagnostics } from '../../rendering/scene-viewer';
import { formatNumber } from '../../shared/format/format';

const REFRESH_MS = 500;
const NOT_MEASURED = '–';

/** Drawing speed and memory use of the 3D view. */
@Component({
  selector: 'kw-render-diagnostics',
  template: `
    <dl>
      @for (row of rows(); track row.label) {
        <div>
          <dt>{{ row.label }}</dt>
          <dd>{{ row.value }}</dd>
        </div>
      }
    </dl>
  `,
  styleUrl: './render-diagnostics.css',
})
export class RenderDiagnostics {
  readonly viewer = input.required<Pick<SceneViewer, 'diagnostics'>>();

  private readonly values = signal<ViewerDiagnostics | null>(null);

  protected readonly rows = computed(() => {
    const values = this.values();
    if (!values) return [];
    const { mean, p95 } = values.frameMs;
    const active = values.activity !== 'Idle';
    return [
      { label: 'Rendering', value: values.activity },
      {
        label: 'Frames per second',
        value: active && mean ? formatNumber(Math.round(1000 / mean)) : NOT_MEASURED,
      },
      { label: 'Frame time, p95', value: milliseconds(active ? p95 : null) },
      { label: 'Page work, p95', value: milliseconds(values.workP95Ms) },
      { label: 'Finding objects, p95', value: milliseconds(values.pickP95Ms) },
      { label: 'Draw calls', value: formatNumber(values.drawCalls) },
      { label: 'Triangles', value: formatNumber(values.triangles) },
      { label: 'Pixel ratio in motion', value: values.movingPixelRatio.toFixed(2) },
      { label: 'Parts in memory', value: formatNumber(values.parts) },
      { label: 'Chunks in memory', value: formatNumber(values.chunks) },
      {
        label: 'Graphics memory',
        value: `≈ ${formatNumber(Math.round(values.gpuBytes / 2 ** 20))} MiB`,
      },
    ];
  });

  constructor() {
    effect((onCleanup) => {
      const viewer = this.viewer();
      const read = () => {
        this.values.set(viewer.diagnostics);
      };
      read();
      const timer = setInterval(read, REFRESH_MS);
      onCleanup(() => {
        clearInterval(timer);
      });
    });
  }
}

function milliseconds(value: number | null): string {
  return value === null ? NOT_MEASURED : `${value.toFixed(1)} ms`;
}
