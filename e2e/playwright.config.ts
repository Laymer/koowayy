import { defineConfig, devices } from '@playwright/test';

/** Set E2E_BASE_URL to test a running deployment instead of a local dev server. */
const externalBaseUrl = process.env['E2E_BASE_URL'];
const port = Number(process.env['E2E_PORT'] ?? 4273);
const baseURL = externalBaseUrl ?? `http://127.0.0.1:${port}`;
const isCi = Boolean(process.env['CI']);

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: isCi,
  retries: isCi ? 1 : 0,
  // CI draws WebGL in software on few cores, where the first 3D frame can take over five seconds.
  timeout: isCi ? 60_000 : 30_000,
  expect: { timeout: isCi ? 15_000 : 5_000 },
  reporter: isCi ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Headless machines have no GPU, so WebGL 2 runs on SwiftShader.
        launchOptions: { args: ['--enable-unsafe-swiftshader'] },
      },
    },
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
