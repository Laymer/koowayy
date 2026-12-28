import { firstValueFrom, fromEvent, Observable, takeUntil } from 'rxjs';
import { ApiClient } from '../../core/http/api-client';
import { ApiError } from '../../core/http/api-error';
import { SceneSource, StaleSceneError } from '../../rendering/streaming/scene-source';

/** Loads the scene of one facility through the API. */
export function apiSceneSource(api: ApiClient, plantId: string): SceneSource {
  return {
    manifest: (signal) => request(api.get('/plants/{id}/scene', { path: { id: plantId } }), signal),
    model: (url, signal) => request(api.download(url), signal),
    chunk: async (chunkId, revision, signal) => {
      try {
        return await request(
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

/** Rejects and cancels the HTTP request when the signal is aborted. */
function request<T>(response: Observable<T>, signal: AbortSignal): Promise<T> {
  signal.throwIfAborted();
  return firstValueFrom(response.pipe(takeUntil(fromEvent(signal, 'abort'))));
}
