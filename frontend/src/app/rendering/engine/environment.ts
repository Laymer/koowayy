import { Texture, WebGLCubeRenderTarget, WebGLRenderer } from 'three';
import { REFLECTIONS } from './reflections.generated';

/** Side of the sharpest level of the cube. Three.js derives the other levels from it. */
const SIZE = 256;
const LEVELS = 6;
/** Sharper levels are not stored, because no material of ours is smooth enough to show them. */
const FIRST_STORED_LEVEL = 2;
/** Smoothest surface that the stored levels can show. */
export const MIN_ROUGHNESS = 0.23;
const FACES = 6;
const BYTES_PER_PIXEL = 8;
const OPAQUE = 0x3c00; // 1 as a half precision number.
/** The stored numbers are rounded to multiples of this, which changes the brightness by 0.4 % at most. */
const STEP = 8;
const FIRST_CHARACTER = 35;

export interface EnvironmentMap {
  readonly texture: Texture;
  /** Estimated GPU memory. */
  readonly bytes: number;
  dispose(): void;
}

/**
 * Neutral reflections of a lit room. The picture was calculated in advance, see
 * e2e/bake-reflections.mjs. Calculating it in the browser took longer than loading a facility.
 */
export function createEnvironment(renderer: WebGLRenderer): EnvironmentMap {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const handle = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_CUBE_MAP, handle);
  gl.texStorage2D(gl.TEXTURE_CUBE_MAP, LEVELS, gl.RGBA16F, SIZE, SIZE);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  const pixels = toPixels(decodeReflections(REFLECTIONS));
  let offset = 0;
  for (let level = FIRST_STORED_LEVEL; level < LEVELS; level++) {
    const size = SIZE >> level;
    for (let face = 0; face < FACES; face++) {
      const target = gl.TEXTURE_CUBE_MAP_POSITIVE_X + face;
      const { RGBA, HALF_FLOAT } = gl;
      gl.texSubImage2D(target, level, 0, 0, size, size, RGBA, HALF_FLOAT, pixels, offset);
      offset += size * size * 4;
    }
  }
  renderer.resetState(); // Three.js does not know that another texture was bound.

  // The faces have the orientation of a picture that WebGL has drawn. Nothing is allocated here.
  const { texture } = new WebGLCubeRenderTarget(SIZE);
  texture.isPMREMTexture = true; // Already filtered for every roughness.
  texture.mipmaps = Array.from({ length: LEVELS }, (_, level) => ({
    data: new Uint8Array(),
    width: SIZE >> level,
    height: SIZE >> level,
  }));
  const properties = renderer.properties.get(texture) as { __webglTexture?: WebGLTexture };
  properties.__webglTexture = handle;
  return {
    texture,
    bytes: cubeBytes(),
    dispose: () => {
      renderer.properties.remove(texture);
      gl.deleteTexture(handle);
    },
  };
}

/**
 * Half precision numbers with one character per pixel. It is the difference to the value that the
 * neighbours suggest: left + above - diagonal, with 0 outside the face. The differences 0, -1, 1, -2, 2
 * follow each other from '#' on. Neighbours are similar, so the text compresses to half a byte per pixel.
 */
export function decodeReflections(text: string): Uint16Array {
  const values = new Uint16Array(text.length);
  let i = 0;
  for (let level = FIRST_STORED_LEVEL; level < LEVELS; level++) {
    const size = SIZE >> level;
    for (let pixel = 0; pixel < size * size * FACES; pixel++, i++) {
      const inRow = pixel % size > 0;
      const inColumn = pixel % (size * size) >= size;
      const left = inRow ? (values[i - 1] ?? 0) : 0;
      const above = inColumn ? (values[i - size] ?? 0) : 0;
      const diagonal = inRow && inColumn ? (values[i - size - 1] ?? 0) : 0;
      const code = text.charCodeAt(i) - FIRST_CHARACTER;
      const difference = code % 2 === 0 ? code / 2 : -(code + 1) / 2;
      values[i] = left + above - diagonal + difference * STEP;
    }
  }
  return values;
}

function toPixels(brightness: Uint16Array): Uint16Array {
  const pixels = new Uint16Array(brightness.length * 4);
  brightness.forEach((value, i) => {
    pixels.fill(value, i * 4, i * 4 + 3);
    pixels[i * 4 + 3] = OPAQUE;
  });
  return pixels;
}

function cubeBytes(): number {
  let bytes = 0;
  for (let level = 0; level < LEVELS; level++) {
    bytes += (SIZE >> level) ** 2 * FACES * BYTES_PER_PIXEL;
  }
  return bytes;
}
