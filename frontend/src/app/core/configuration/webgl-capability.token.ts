import { InjectionToken } from '@angular/core';
import { detectWebgl, WebglCapability } from '../../rendering/diagnostics/webgl-capability';

/** WebGL capability of this browser, probed once on first use. */
export const WEBGL_CAPABILITY = new InjectionToken<WebglCapability>('WEBGL_CAPABILITY', {
  providedIn: 'root',
  factory: () => detectWebgl(),
});
