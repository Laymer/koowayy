import { Scene } from 'three';
import { Lighting } from './lighting';

describe('Lighting', () => {
  it('counts the colour and depth textures of the shadow map', () => {
    const lighting = new Lighting(new Scene());
    expect(lighting.shadowBytes).toBe(2048 * 2048 * 8);
    lighting.dispose();
  });
});
