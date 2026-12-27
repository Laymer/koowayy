import { SceneChunk } from '../../core/contracts/api';
import { ApiClient } from '../../core/http/api-client';
import { ApiError } from '../../core/http/api-error';
import { SceneSource, StaleSceneError } from '../../rendering/streaming/scene-source';
import { sceneRequest } from './scene-request';

interface Member {
  id: string;
  signal: AbortSignal;
  resolve: (chunk: SceneChunk) => void;
  reject: (error: unknown) => void;
}

/**
 * Each source owns one plant. Coalesce only the current turn of spatially prioritised
 * work, without waiting for another frame or starting work beyond the streamer's budget.
 */
export function chunkRequests(api: ApiClient, plantId: string): SceneSource['chunk'] {
  let pending: { revision: number; members: Member[] } | undefined;
  return (id, revision, signal) =>
    new Promise((resolve, reject) => {
      signal.throwIfAborted();
      if (
        pending?.revision !== revision ||
        pending.members.length === 4 ||
        pending.members.some((item) => item.id === id)
      ) {
        const batch = { revision, members: [] as Member[] };
        pending = batch;
        queueMicrotask(() => {
          if (pending === batch) pending = undefined;
          void send(api, plantId, revision, batch.members);
        });
      }
      pending.members.push({ id, signal, resolve, reject });
    });
}

async function send(api: ApiClient, plantId: string, revision: number, members: Member[]) {
  const controller = new AbortController();
  const active = members.filter(({ signal, reject }) => {
    if (signal.aborted) reject(signal.reason);
    return !signal.aborted;
  });
  const first = active[0];
  if (!first) return;

  // A camera move may discard only part of this batch. The remaining members
  // still need the same response, even if a sibling's task slot is reused.
  const listeners = active.map(({ signal, reject }) => {
    const cancel = () => {
      reject(signal.reason);
      if (active.every((item) => item.signal.aborted)) controller.abort();
    };
    signal.addEventListener('abort', cancel);
    return () => {
      signal.removeEventListener('abort', cancel);
    };
  });
  try {
    const ids = active.map(({ id }) => id);
    const chunks =
      ids.length === 1
        ? [
            await sceneRequest(
              () =>
                api.get('/plants/{id}/scene/chunks/{chunkId}', {
                  path: { id: plantId, chunkId: first.id },
                  query: { revision },
                }),
              controller.signal,
            ),
          ]
        : await sceneRequest(
            () =>
              api.get('/plants/{id}/scene/chunks', {
                path: { id: plantId },
                query: { revision, chunkId: ids },
              }),
            controller.signal,
          );

    if (chunks.some((chunk) => chunk.sceneRevision !== revision)) throw new StaleSceneError();
    if (
      chunks.length !== ids.length ||
      chunks.some((chunk, index) => chunk.plantId !== plantId || chunk.chunk.id !== ids[index])
    ) {
      throw new Error('The server returned a different set of scene chunks.');
    }
    chunks.forEach((chunk, index) => {
      active[index]?.resolve(chunk);
    });
  } catch (error) {
    const failure =
      error instanceof ApiError && error.status === 409 ? new StaleSceneError() : error;
    active.forEach(({ reject }) => {
      reject(failure);
    });
  } finally {
    listeners.forEach((remove) => {
      remove();
    });
  }
}
