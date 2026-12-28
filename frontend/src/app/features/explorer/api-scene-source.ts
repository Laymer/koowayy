import { ApiClient } from '../../core/http/api-client';
import { SceneSource } from '../../rendering/streaming/scene-source';
import { chunkRequests } from './chunk-requests';
import { sceneRequest } from './scene-request';

/** Loads the scene of one facility through the API. */
export function apiSceneSource(api: ApiClient, plantId: string): SceneSource {
  return {
    manifest: (signal) =>
      sceneRequest(() => api.get('/plants/{id}/scene', { path: { id: plantId } }), signal),
    model: (url, signal = new AbortController().signal) =>
      sceneRequest(() => api.download(url), signal),
    chunk: chunkRequests(api, plantId),
  };
}
