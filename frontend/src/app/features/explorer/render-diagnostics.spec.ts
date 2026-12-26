import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ViewerDiagnostics } from '../../rendering/scene-viewer';
import { RenderDiagnostics } from './render-diagnostics';

const STILL: ViewerDiagnostics = {
  frameMs: { mean: null, p95: null },
  workP95Ms: 1.26,
  pickP95Ms: null,
  drawCalls: 261,
  triangles: 961384,
  movingPixelRatio: 1,
  targetBytes: 0,
  chunks: 12,
  parts: 2945,
  gpuBytes: 100 * 2 ** 20,
};

const rows = ({ nativeElement }: ComponentFixture<unknown>) =>
  Object.fromEntries(
    Array.from((nativeElement as HTMLElement).querySelectorAll('dl > div'), (row) => [
      row.querySelector('dt')?.textContent,
      row.querySelector('dd')?.textContent,
    ]),
  ) as Record<string, string>;

describe('RenderDiagnostics', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows current values until it is closed', () => {
    const viewer = { diagnostics: STILL };
    const fixture = TestBed.createComponent(RenderDiagnostics);
    fixture.componentRef.setInput('viewer', viewer);
    fixture.detectChanges();
    expect(rows(fixture)).toMatchObject({
      'Frames per second': '–',
      'Page work, p95': '1.3 ms',
      'Draw calls': '261',
      'Graphics memory': '≈ 100 MiB',
    });

    viewer.diagnostics = { ...STILL, frameMs: { mean: 16.7, p95: 20 } };
    vi.advanceTimersByTime(500);
    fixture.detectChanges();
    expect(rows(fixture)).toMatchObject({
      'Frames per second': '60',
      'Frame time, p95': '20.0 ms',
    });

    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});
