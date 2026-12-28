import { SceneChunk, SceneManifest } from '../../core/contracts/api';

/** Delivers one facility's scene. Implementations reject when the signal is aborted. */
export interface SceneSource {
  manifest(signal: AbortSignal): Promise<SceneManifest>;
  /** Downloads a model file from the address in a catalogue definition. */
  model(url: string, signal?: AbortSignal): Promise<ArrayBuffer>;
  chunk(chunkId: string, revision: number, signal: AbortSignal): Promise<SceneChunk>;
}

/** The scene changed on the server, so its manifest must be loaded again. */
export class StaleSceneError extends Error {
  constructor() {
    super('The scene has a newer revision');
  }
}
