import { defineConfig, devices } from '@playwright/test';

// End-to-end tests. Playwright starts its own API (in-memory MongoDB) on :8101 and
// its own Vite on :5175, so it never touches your dev servers (:8000/:5173) or Atlas.
// Locally it uses the installed Microsoft Edge; in CI the bundled Chromium.
const CI = !!process.env.CI;
const API_PORT = 8101;
const APP_PORT = 5175;

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: CI ? 1 : 0,
  reporter: CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://localhost:${APP_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'desktop',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1360, height: 900 }, channel: CI ? undefined : (process.env.PW_CHANNEL ?? 'msedge') },
    },
  ],
  webServer: [
    {
      command: 'node ../server/scripts/e2e-server.js',
      url: `http://localhost:${API_PORT}/api/health`,
      env: { E2E_PORT: String(API_PORT), E2E_ORIGIN: `http://localhost:${APP_PORT}` },
      reuseExistingServer: false,
      timeout: 180_000, // first run downloads a MongoDB binary
      stdout: 'ignore',
    },
    {
      command: `npx vite --port ${APP_PORT} --strictPort --bypass-lock`,
      url: `http://localhost:${APP_PORT}`,
      env: { API_PROXY_TARGET: `http://localhost:${API_PORT}` },
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
