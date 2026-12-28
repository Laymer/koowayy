import { firstValueFrom, fromEvent, Observable, takeUntil } from 'rxjs';
import { RequestPool } from '../../rendering/streaming/concurrency';

// Both inventories and any requests still unwinding from a previous viewer share this limit.
const requests = new RequestPool(4);

/** Subscribe only while the scene needs this request and a transport slot is available. */
export function sceneRequest<T>(load: () => Observable<T>, signal: AbortSignal): Promise<T> {
  return requests.run(
    () => firstValueFrom(load().pipe(takeUntil(fromEvent(signal, 'abort')))),
    signal,
  );
}
