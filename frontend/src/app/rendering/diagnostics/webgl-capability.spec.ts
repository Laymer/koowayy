import { detectWebgl } from './webgl-capability';

function canvasReturning(getContext: () => unknown): () => HTMLCanvasElement {
  return () => ({ getContext }) as unknown as HTMLCanvasElement;
}

function fakeContext(contextLost = false) {
  const loseContext = vi.fn();
  const gl = {
    MAX_TEXTURE_SIZE: 1,
    MAX_SAMPLES: 2,
    isContextLost: () => contextLost,
    getParameter: (name: number) => (name === 1 ? 16384 : 8),
    getExtension: () => ({ loseContext }),
  };
  return { gl, loseContext };
}

describe('detectWebgl', () => {
  it('reports limits and releases the probe context', () => {
    const { gl, loseContext } = fakeContext();

    expect(detectWebgl(canvasReturning(() => gl))).toEqual({
      supported: true,
      maxTextureSize: 16384,
      maxSamples: 8,
    });
    expect(loseContext).toHaveBeenCalledOnce();
  });

  it('reports no support when the browser returns no context', () => {
    expect(detectWebgl(canvasReturning(() => null))).toEqual({ supported: false });
  });

  it('reports no support when the context is already lost', () => {
    expect(detectWebgl(canvasReturning(() => fakeContext(true).gl))).toEqual({ supported: false });
  });

  it('reports no support when context creation throws', () => {
    const throwing = canvasReturning(() => {
      throw new Error('blocked');
    });
    expect(detectWebgl(throwing)).toEqual({ supported: false });
  });
});
