export type WebglCapability =
  | { readonly supported: true; readonly maxTextureSize: number; readonly maxSamples: number }
  | { readonly supported: false };

/**
 * Checks whether the browser can create the WebGL 2 context that the renderer requires.
 *
 * Browsers limit the number of live contexts, so the probe context is released immediately.
 */
export function detectWebgl(
  createCanvas: () => HTMLCanvasElement = () => document.createElement('canvas'),
): WebglCapability {
  let gl: WebGL2RenderingContext | null;
  try {
    gl = createCanvas().getContext('webgl2');
  } catch {
    return { supported: false };
  }
  if (!gl || gl.isContextLost()) {
    return { supported: false };
  }

  const capability: WebglCapability = {
    supported: true,
    maxTextureSize: Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)),
    maxSamples: Number(gl.getParameter(gl.MAX_SAMPLES)),
  };
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return capability;
}
