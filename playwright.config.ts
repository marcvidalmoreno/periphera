import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end flows with the MockAgent only (no tokens). The tests start their
 * own server (port 4318, its own log in .periphera-e2e/) and their own Vite
 * (port 5174), so they never touch the data of a `pnpm dev` you have open.
 */
export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  expect: { timeout: 30_000 },
  fullyParallel: false, // the flows share one server and one log
  workers: 1,
  reporter: [['list']],
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: 'http://localhost:5174',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: [
    {
      command: 'pnpm --filter @periphera/server start',
      url: 'http://localhost:4318/api/health',
      env: { PERIPHERA_PORT: '4318', PERIPHERA_DATA_DIR: '.periphera-e2e' },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: 'pnpm --filter @periphera/web exec vite --port 5174',
      url: 'http://localhost:5174',
      env: { PERIPHERA_API: 'http://localhost:4318' },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
