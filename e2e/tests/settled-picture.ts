import { expect, type Locator } from '@playwright/test';

/**
 * Picture of a 3D view that has stopped changing. Damping moves the camera by less than a pixel at
 * the end, and the last frame has a higher resolution, so two equal pictures are not enough.
 */
export async function settledPicture(view: Locator): Promise<Buffer> {
  let latest = await view.screenshot();
  let repeats = 0;
  await expect
    .poll(
      async () => {
        const next = await view.screenshot();
        repeats = next.equals(latest) ? repeats + 1 : 0;
        latest = next;
        return repeats;
      },
      { message: 'the view should stop changing', intervals: [150], timeout: 30_000 },
    )
    .toBeGreaterThanOrEqual(3);
  return latest;
}
