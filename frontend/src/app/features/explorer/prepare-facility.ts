import { Injector } from '@angular/core';

/** Loads the explorer and the overview of a facility before its page is shown. */
export async function prepareFacility(
  injector: Injector,
  plantId: string,
  priority: 'idle' | 'chosen' = 'chosen',
): Promise<void> {
  try {
    const [{ FacilityViewers }] = await Promise.all([
      import('./facility-viewers'),
      import('./explorer-page'),
    ]);
    await injector.get(FacilityViewers).prepare(plantId, priority);
  } catch {
    // Opening the page tries again and reports the problem.
  }
}
