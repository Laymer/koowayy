// Calculates the reflections of the 3D view in a browser and writes them to the frontend. Run it only
// to change the reflections or after an update of Three.js that changes how it filters them.
// Usage: node bake-reflections.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const output = new URL(
  '../frontend/src/app/rendering/engine/reflections.generated.ts',
  import.meta.url,
);
const three = new URL('../frontend/node_modules/three/', import.meta.url);
/** Blurs the edges of the lamps a little, in radians. */
const BLUR = 0.04;
const FIRST_LEVEL = 2;
const LARGEST = 256;
const FACES = 6;
const STEP = 8;
const FIRST_CHARACTER = 35;
const PAGE = `<script type="importmap">{"imports":{
  "three":"/build/three.module.js","three/addons/":"/examples/jsm/"}}</script>`;

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage();
  await page.route('http://three.test/**', async (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: PAGE });
    const body = await readFile(new URL(`.${pathname}`, three));
    return route.fulfill({ contentType: 'text/javascript', body });
  });
  await page.goto('http://three.test/');
  const levels = await page.evaluate(
    async ([blur, first]) => {
      const { PMREMGenerator, WebGLRenderer } = await import('three');
      const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
      const renderer = new WebGLRenderer();
      const target = new PMREMGenerator(renderer).fromScene(new RoomEnvironment(), blur);
      const texture = renderer.properties.get(target.texture).__webglTexture;
      const gl = renderer.getContext();
      gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
      const values = [];
      for (let level = first; level < target.texture.mipmaps.length; level++) {
        const size = target.width >> level;
        for (let face = 0; face < 6; face++) {
          const side = gl.TEXTURE_CUBE_MAP_POSITIVE_X + face;
          gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, side, texture, level);
          const pixels = new Uint16Array(size * size * 4);
          gl.readPixels(0, 0, size, size, gl.RGBA, gl.HALF_FLOAT, pixels);
          values.push(...pixels);
        }
      }
      if (gl.getError() !== gl.NO_ERROR) throw new Error('Cannot read the reflections');
      return values;
    },
    [BLUR, FIRST_LEVEL],
  );

  const brightness = levels.filter((_, i) => i % 4 === 0);
  if (levels.some((value, i) => i % 4 !== 3 && value !== brightness[i >> 2])) {
    throw new Error('The reflections are not grey, so one number per pixel is not enough');
  }
  // One character per pixel, see decodeReflections() in environment.ts.
  const rounded = brightness.map((value) => Math.round(value / STEP));
  let text = '';
  for (const [i, { size, pixel }] of positions(rounded.length).entries()) {
    const inRow = pixel % size > 0;
    const inColumn = pixel % (size * size) >= size;
    const left = inRow ? rounded[i - 1] : 0;
    const above = inColumn ? rounded[i - size] : 0;
    const diagonal = inRow && inColumn ? rounded[i - size - 1] : 0;
    const difference = rounded[i] - (left + above - diagonal);
    const code = difference >= 0 ? 2 * difference : -2 * difference - 1;
    text += String.fromCharCode(FIRST_CHARACTER + code);
  }
  const literal = JSON.stringify(text).replace(
    /[^ -~]/g,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
  await writeFile(
    output,
    `// Written by e2e/bake-reflections.mjs.\n/** See decodeReflections() for the format. */\n` +
      `export const REFLECTIONS =\n  ${literal};\n`,
  );
} finally {
  await browser.close();
}

/** Size of the face and number in the level for every stored pixel. */
function positions(count) {
  const result = [];
  for (let size = LARGEST >> FIRST_LEVEL; result.length < count; size >>= 1) {
    for (let pixel = 0; pixel < size * size * FACES; pixel++) result.push({ size, pixel });
  }
  if (result.length !== count) throw new Error('Unexpected number of pixels');
  return result;
}
