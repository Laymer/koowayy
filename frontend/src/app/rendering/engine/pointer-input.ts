import { Vector2 } from 'three';

const CLICK_TOLERANCE_PX = 4;

export interface PointerPosition {
  /** Pixels from the top left corner of the canvas. */
  readonly x: number;
  readonly y: number;
  /** Normalized device coordinates, from −1 to 1. */
  readonly ndc: Vector2;
}

export interface PointerListener {
  /** The hovering position changed, or hovering ended. */
  onHoverMove(): void;
  onClick(position: PointerPosition): void;
  /** Follows a single onClick(). The canvas may have moved since then. */
  onDoubleClick(): void;
}

/** Tells hovering and clicking apart from dragging the camera. */
export class PointerInput {
  private readonly listeners = new AbortController();
  private position: PointerPosition | null = null;
  private pressed: { readonly x: number; readonly y: number } | null = null;
  /** The button was released close to where it was pressed. */
  private still = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    listener: PointerListener,
  ) {
    const { signal } = this.listeners;
    canvas.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerType === 'touch') return; // Touch has no hover.
        this.position = this.locate(event);
        listener.onHoverMove();
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        this.pressed = { x: event.clientX, y: event.clientY };
        listener.onHoverMove();
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerup',
      (event) => {
        const { pressed } = this;
        this.pressed = null;
        this.still =
          pressed !== null &&
          Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) <= CLICK_TOLERANCE_PX;
        listener.onHoverMove();
      },
      { signal },
    );
    for (const type of ['pointerleave', 'pointercancel'] as const) {
      canvas.addEventListener(
        type,
        () => {
          this.position = null;
          this.pressed = null;
          listener.onHoverMove();
        },
        { signal },
      );
    }
    canvas.addEventListener(
      'click',
      (event) => {
        // The browser counts the clicks, because the time allowed between them is a system setting.
        if (this.still && event.detail < 2) listener.onClick(this.locate(event));
        listener.onHoverMove();
      },
      { signal },
    );
    canvas.addEventListener(
      'dblclick',
      () => {
        listener.onDoubleClick();
      },
      { signal },
    );
  }

  /** Where the pointer hovers. Null outside the canvas and while a button is pressed. */
  get hovering(): PointerPosition | null {
    return this.pressed ? null : this.position;
  }

  dispose(): void {
    this.listeners.abort();
  }

  private locate(event: MouseEvent): PointerPosition {
    const { left, top, width, height } = this.canvas.getBoundingClientRect();
    const x = event.clientX - left;
    const y = event.clientY - top;
    return { x, y, ndc: new Vector2((x / width) * 2 - 1, 1 - (y / height) * 2) };
  }
}
