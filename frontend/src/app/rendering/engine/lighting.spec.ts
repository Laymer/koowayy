import { Scene, WebGLCoordinateSystem, WebGLRenderer } from 'three';
import { createEnvironment, Lighting } from './lighting';

describe('Lighting', () => {
  it('counts the colour and depth textures of the shadow map', () => {
    const lighting = new Lighting(new Scene());
    expect(lighting.shadowBytes).toBe(2048 * 2048 * 8);
    lighting.dispose();
  });
});

describe('createEnvironment', () => {
  it('counts all faces and mip levels of the reflections', () => {
    // Three.js allocates the real target; only the drawing is replaced.
    const renderer = {
      coordinateSystem: WebGLCoordinateSystem,
      xr: { enabled: false },
      getClearColor: vi.fn(),
      getRenderTarget: () => null,
      getActiveCubeFace: () => 0,
      getActiveMipmapLevel: () => 0,
      setRenderTarget: vi.fn(),
      render: vi.fn(),
    };
    const environment = createEnvironment(renderer as unknown as WebGLRenderer);
    const pixelsPerFace = 256 ** 2 + 128 ** 2 + 64 ** 2 + 32 ** 2 + 16 ** 2 + 8 ** 2;
    expect(environment.bytes).toBe(pixelsPerFace * 6 * 8);
    environment.dispose();
  });
});
