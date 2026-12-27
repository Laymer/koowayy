const COLOR_BYTES = 4;
const DEPTH_BYTES = 4;

/** Estimates the drawing buffer: antialiased colour and depth, and the images shown on screen. */
export function drawingBufferBytes(width: number, height: number, samples: number): number {
  const antialiased = Math.max(samples, 1) * (COLOR_BYTES + DEPTH_BYTES);
  return width * height * (antialiased + 2 * COLOR_BYTES);
}
