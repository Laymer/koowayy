import { Injectable, signal } from '@angular/core';

/** Whether this browser can create the WebGL 2 context that the 3D views need. */
@Injectable({ providedIn: 'root' })
export class WebglSupport {
  private readonly state = signal<boolean | null>(null);
  /** Null until somebody has tried. */
  readonly available = this.state.asReadonly();

  /** A 3D view has created its context, which answers the question without another one. */
  confirm(): void {
    this.state.set(true);
  }

  /** Creates a context only to find out. This delays everything else that needs the graphics device. */
  check(): void {
    if (this.state() === null) this.state.set(canCreateContext());
  }
}

/** Browsers limit the number of contexts, so this one is released immediately. */
function canCreateContext(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl || gl.isContextLost()) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}
