import { WebGLRenderer } from 'three';
import { createEnvironment, decodeReflections } from './environment';
import { REFLECTIONS } from './reflections.generated';

const STORED_SIZES = [64, 32, 16, 8];

function fakeRenderer() {
  const gl = {
    TEXTURE_CUBE_MAP_POSITIVE_X: 100,
    createTexture: () => 'reflections',
    bindTexture: vi.fn(),
    texStorage2D: vi.fn(),
    texParameteri: vi.fn(),
    texSubImage2D: vi.fn(),
    deleteTexture: vi.fn(),
  };
  const properties = new Map<unknown, object>();
  const renderer = {
    getContext: () => gl,
    resetState: vi.fn(),
    properties: {
      get: (key: unknown) => {
        const known = properties.get(key) ?? {};
        properties.set(key, known);
        return known;
      },
      remove: (key: unknown) => properties.delete(key),
    },
  };
  return { gl, properties, renderer: renderer as unknown as WebGLRenderer };
}

describe('createEnvironment', () => {
  it('fills every stored level of all six faces from the picture', () => {
    const { gl, renderer } = fakeRenderer();
    createEnvironment(renderer);
    const uploads = gl.texSubImage2D.mock.calls as number[][];
    expect(uploads).toHaveLength(STORED_SIZES.length * 6);
    expect(uploads.map(([, , , , width]) => width)).toEqual(
      STORED_SIZES.flatMap((size) => Array.from({ length: 6 }, () => size)),
    );
    const last = uploads.at(-1);
    const pixels = last?.[8] as unknown as Uint16Array;
    expect(Number(last?.[9]) + 8 * 8 * 4).toBe(pixels.length);
  });

  it('counts all faces and mip levels, and releases them', () => {
    const { gl, properties, renderer } = fakeRenderer();
    const environment = createEnvironment(renderer);
    const pixelsPerFace = [256, 128, ...STORED_SIZES].reduce((sum, size) => sum + size ** 2, 0);
    expect(environment.bytes).toBe(pixelsPerFace * 6 * 8);
    environment.dispose();
    expect(gl.deleteTexture).toHaveBeenCalledWith('reflections');
    expect(properties.size).toBe(0);
  });

  it('derives a pixel from its neighbours in the same face', () => {
    const [flat, plus1, minus1] = ['#', '%', '$'];
    const length = STORED_SIZES.reduce((sum, size) => sum + size ** 2 * 6, 0);
    const faceSize = 64 ** 2;
    // The first pixel of the first face, and one inside the second face.
    const text = plus1 + flat.repeat(faceSize - 1) + plus1 + flat.repeat(64) + minus1;
    const values = decodeReflections(text.padEnd(length, flat));
    expect(new Set(values.slice(0, faceSize))).toEqual(new Set([8]));
    // Everything to the right of and below the second change.
    const second = values.slice(faceSize, 2 * faceSize);
    expect(second.every((value, i) => value === (i % 64 > 0 && i >= 64 ? 0 : 8))).toBe(true);
    expect(new Set(values.slice(2 * faceSize))).toEqual(new Set([0]));
  });

  it('has one plausible brightness for every pixel', () => {
    const values = decodeReflections(REFLECTIONS);
    expect(values).toHaveLength(STORED_SIZES.reduce((sum, size) => sum + size ** 2 * 6, 0));
    // Half precision numbers from 0 to 64 have no sign and an exponent of at most 20.
    expect(values.every((value) => value > 0 && value >> 10 <= 20)).toBe(true);
  });
});
