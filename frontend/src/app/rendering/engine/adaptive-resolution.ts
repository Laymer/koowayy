const STEPS = [1, 0.8, 0.65, 0.5] as const;
/** Slower than about 40 frames per second. */
const SLOW_MS = 25;
/** About 55 frames per second or more. */
const FAST_MS = 18;
const SLOW_FRAMES = 10;
const FAST_FRAMES = 60;

/** Chooses a lower resolution for moving pictures if the device cannot draw them smoothly. */
export class AdaptiveResolution {
  private step = 0;
  private total = 0;
  private frames = 0;
  /** Doubles whenever a higher resolution was too slow, so that it is not tried over and over. */
  private patience = FAST_FRAMES;
  private raised = false;

  /** Part of the full resolution to use while the picture moves. */
  get scale(): number {
    return STEPS[this.step] ?? 1;
  }

  /** Reports the time between two frames of a movement. */
  add(intervalMs: number): void {
    this.total += intervalMs;
    this.frames++;
    const mean = this.total / this.frames;
    if (this.frames >= SLOW_FRAMES && mean > SLOW_MS) {
      if (this.raised) this.patience *= 2;
      this.change(Math.min(this.step + 1, STEPS.length - 1));
      this.raised = false;
    } else if (this.frames >= this.patience) {
      const raise = mean < FAST_MS && this.step > 0;
      this.change(raise ? this.step - 1 : this.step);
      this.raised = raise;
    }
  }

  private change(step: number): void {
    this.step = step;
    this.total = 0;
    this.frames = 0;
  }
}
