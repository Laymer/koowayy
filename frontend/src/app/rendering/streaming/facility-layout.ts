import type { SceneManifest } from '../../core/contracts/api';

/** In metres, aligning the Harbor intake with the eastern branch of Mátra's switchyard. */
export const CITY_OFFSET = [1649, 0, -196] as const;

export type SiteView = Pick<SceneManifest, 'camera' | 'bounds'>;

/** Optional local framing for the two inventories in one world. The API stays site-specific. */
export interface FacilityManifest extends SceneManifest {
  readonly sites?: { readonly station: SiteView; readonly city: SiteView };
}
