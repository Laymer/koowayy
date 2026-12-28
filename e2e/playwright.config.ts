import { defineConfig, devices } from '@playwright/test';

/** Set E2E_BASE_URL to test a running deployment instead of a local dev server. */
const externalBaseUrl = process.env['E2E_BASE_URL'];
const port = Number(process.env['E2E_PORT'] ?? 4273);
const baseURL = externalBaseUrl ?? `http://127.0.0.1:${port}`;
const hasPassword = Boolean(process.env['E2E_PASSWORD']);
const dependencies = hasPassword ? ['session'] : [];
const isCi = Boolean(process.env['CI']);
const stressTest = '**/integrated/stress.spec.ts';
const chromium = {
  ...devices['Desktop Chrome'],
  // Headless machines have no GPU, so WebGL 2 runs on SwiftShader.
  launchOptions: { args: ['--enable-unsafe-swiftshader'] },
};

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: isCi,
  retries: isCi ? 1 : 0,
  // CI draws WebGL in software on few cores, where the first 3D frame can take over five seconds.
  timeout: isCi ? 60_000 : 30_000,
  expect: { timeout: isCi ? 15_000 : 5_000 },
  // The HTML report and traces would contain the password and session of a real deployment.
  reporter: !isCi ? 'list' : hasPassword ? 'github' : [['github'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: hasPassword ? 'off' : 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    ...(hasPassword ? [{ name: 'session', testMatch: '**/session.setup.ts' }] : []),
    {
      name: 'chromium',
      testIgnore: ['**/visual/**', stressTest],
      dependencies,
      use: chromium,
    },
    {
      name: 'stress',
      testMatch: stressTest,
      dependencies,
      use: chromium,
    },
    // Fonts, drivers and versions change pictures, so run this only through visual.sh.
    {
      name: 'visual',
      dependencies,
      testMatch: '**/visual/*.spec.ts',
      snapshotPathTemplate: '{testDir}/visual/approved/{arg}{ext}',
      use: chromium,
    },
    {
      name: 'visual-million',
      dependencies,
      testMatch: '**/visual/million/*.spec.ts',
      snapshotPathTemplate: '{testDir}/visual/approved/{arg}{ext}',
      use: chromium,
    },
    // Signing in and the catalogue, also against a deployment. The 3D view is tested in Chromium.
    ...(['firefox', 'webkit'] as const).map((name) => ({
      name,
      dependencies,
      testMatch: ['**/auth.spec.ts', '**/catalogue.spec.ts'],
      use: { ...devices[name === 'firefox' ? 'Desktop Firefox' : 'Desktop Safari'] },
    })),
  ],
  ...(externalBaseUrl
    ? {}
    : {
        webServer: {
          command: `npm --prefix ../frontend start -- --host 127.0.0.1 --port ${port}`,
          url: baseURL,
          reuseExistingServer: false,
          timeout: 120_000,
        },
      }),
});
