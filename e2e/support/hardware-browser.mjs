import { existsSync } from 'node:fs';
import { chromium } from '@playwright/test';

/** Opens a visible Chromium that draws with the graphics card. */
export function launchHardwareBrowser(environment, extraArgs = []) {
  // WSL offers the graphics card to X11 programs through Direct3D.
  const wslLibraries = '/usr/lib/wsl/lib';
  const wsl = existsSync(wslLibraries);
  return chromium.launch({
    headless: false,
    args: [
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      '--disable-software-rasterizer',
      ...(wsl ? ['--ozone-platform=x11', '--use-gl=angle', '--use-angle=gl'] : []),
      ...extraArgs,
    ],
    env: {
      ...environment,
      ...(wsl && {
        LD_LIBRARY_PATH: wslLibraries,
        GALLIUM_DRIVER: 'd3d12',
        MESA_D3D12_DEFAULT_ADAPTER_NAME: environment.MESA_D3D12_DEFAULT_ADAPTER_NAME ?? 'NVIDIA',
      }),
    },
  });
}
