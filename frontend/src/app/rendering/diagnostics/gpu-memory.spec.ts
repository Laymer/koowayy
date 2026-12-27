import { drawingBufferBytes } from './gpu-memory';

describe('GPU memory', () => {
  it('includes antialiasing in the drawing buffer', () => {
    expect(drawingBufferBytes(100, 10, 0)).toBe(1000 * 16);
    expect(drawingBufferBytes(100, 10, 4)).toBe(1000 * 40);
  });
});
