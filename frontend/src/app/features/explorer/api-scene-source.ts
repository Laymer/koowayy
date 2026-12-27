import { ApiClient } from '../../core/http/api-client';
import { ApiError } from '../../core/http/api-error';
import { SceneSource, StaleSceneError } from '../../rendering/streaming/scene-source';
import { sceneRequest } from './scene-request';

/** Loads the scene of one facility through the API. */
export function apiSceneSource(api: ApiClient, plantId: string): SceneSource {
  return {
    manifest: (signal) =>
      sceneRequest(() => api.get('/plants/{id}/scene', { path: { id: plantId } }), signal),
    model: (url, signal = new AbortController().signal) =>
      sceneRequest(() => api.download(url), signal),
    chunk: async (chunkId, revision, signal) => {
      try {
        return await sceneRequest(
          () =>
            api.get('/plants/{id}/scene/chunks/{chunkId}', {
              path: { id: plantId, chunkId },
              query: { revision },
            }),
          signal,
        );
      } catch (error) {
        throw error instanceof ApiError && error.status === 409 ? new StaleSceneError() : error;
      }
    },
  };
}
