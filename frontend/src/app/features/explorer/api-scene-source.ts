import { firstValueFrom } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { SceneSource } from '../../rendering/streaming/scene-source';
import { chunkRequests } from './chunk-requests';
import { sceneRequest } from './scene-request';

/** Loads the scene of one facility through the API. */
export function apiSceneSource(api: ApiClient, plantId: string): SceneSource {
  return {
    manifest: (signal) =>
      sceneRequest(() => api.get('/plants/{id}/scene', { path: { id: plantId } }), signal),
    model: (url) => firstValueFrom(api.download(url)),
    chunk: chunkRequests(api, plantId),
  };
}
