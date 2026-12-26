import { Vector2 } from 'three';

const CLICK_TOLERANCE_PX = 4;

export interface PointerPosition {
  /** Pixels from the top left corner of the canvas. */
  readonly x: number;
  readonly y: number;
  /** Normalized device coordinates, from −1 to 1. */
  readonly ndc: Vector2;
}

type ClientPosition = Pick<MouseEvent, 'clientX' | 'clientY'>;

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
  /** Position in the window, because the canvas can change its size under a still pointer. */
  private client: ClientPosition | null = null;
  private pressed: ClientPosition | null = null;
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
        this.client = { clientX: event.clientX, clientY: event.clientY };
        listener.onHoverMove();
      },
      { signal },
    );
    canvas.addEventListener(
      'pointerdown',
      (event) => {
        this.pressed = { clientX: event.clientX, clientY: event.clientY };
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
          Math.hypot(event.clientX - pressed.clientX, event.clientY - pressed.clientY) <=
            CLICK_TOLERANCE_PX;
        listener.onHoverMove();
      },
      { signal },
    );
    for (const type of ['pointerleave', 'pointercancel'] as const) {
      canvas.addEventListener(
        type,
        () => {
          this.reset();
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
    if (this.pressed || !this.client) return null;
    const position = this.locate(this.client);
    const { x, y } = position.ndc;
    return Math.abs(x) <= 1 && Math.abs(y) <= 1 ? position : null;
  }

  /** Forgets the pointer, for example because the canvas was taken out of the page. */
  reset(): void {
    this.client = null;
    this.pressed = null;
  }

  dispose(): void {
    this.listeners.abort();
  }

  private locate({ clientX, clientY }: ClientPosition): PointerPosition {
    const { left, top, width, height } = this.canvas.getBoundingClientRect();
    const x = clientX - left;
    const y = clientY - top;
    return { x, y, ndc: new Vector2((x / width) * 2 - 1, 1 - (y / height) * 2) };
  }
}
