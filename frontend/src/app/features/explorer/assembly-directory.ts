import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { firstValueFrom } from 'rxjs';
import { Assembly } from '../../core/contracts/api';
import { ApiClient } from '../../core/http/api-client';

/** Assemblies of the open facility, loaded one level at a time and then kept. */
@Injectable()
export class AssemblyDirectory {
  private readonly api = inject(ApiClient);
  /** Closing the page cancels its requests. */
  private readonly page = inject(DestroyRef);
  private readonly children = new Map<string, Promise<readonly Assembly[]>>();
  private readonly assemblies = new Map<string, Promise<Assembly>>();

  /** Direct children of an assembly, or the systems of the facility for a null parent. */
  childrenOf(plantId: string, parentId: string | null): Promise<readonly Assembly[]> {
    return remember(this.children, `${plantId}/${parentId ?? ''}`, async () => {
      const children = await firstValueFrom(
        this.api
          .get('/plants/{id}/assemblies', {
            path: { id: plantId },
            query: parentId === null ? {} : { parentId },
          })
          .pipe(takeUntilDestroyed(this.page)),
      );
      for (const child of children) {
        this.assemblies.set(`${plantId}/${child.id}`, Promise.resolve(child));
      }
      return children;
    });
  }

  find(plantId: string, assemblyId: string): Promise<Assembly> {
    return remember(this.assemblies, `${plantId}/${assemblyId}`, () =>
      firstValueFrom(
        this.api
          .get('/plants/{id}/assemblies/{assemblyId}', { path: { id: plantId, assemblyId } })
          .pipe(takeUntilDestroyed(this.page)),
      ),
    );
  }

  /** The assembly and its ancestors, starting with the system. */
  async pathTo(plantId: string, assemblyId: string): Promise<readonly Assembly[]> {
    const path: Assembly[] = [];
    let next: string | null = assemblyId;
    while (next !== null) {
      const assembly = await this.find(plantId, next);
      path.unshift(assembly);
      next = assembly.parentAssemblyId;
    }
    return path;
  }
}

/** Shares a pending or successful request. A failed one can be repeated. */
function remember<T>(
  cache: Map<string, Promise<T>>,
  key: string,
  load: () => Promise<T>,
): Promise<T> {
  const cached = cache.get(key);
  if (cached) return cached;
  const pending = load();
  cache.set(key, pending);
  pending.catch(() => cache.delete(key));
  return pending;
}
