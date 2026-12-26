import { defineConfig, devices } from '@playwright/test';

// Real browser + real backend (Postgres/Redis from `make infra`), on ports that
// don't collide with the dev servers. Run: npm run test:e2e
// E2E_WEB_PORT, E2E_API_PORT and E2E_KEEP_DATA let two runs work side by side on one machine
const API_PORT = Number(process.env.E2E_API_PORT ?? 8010);
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5180);

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts', // not *.spec/test.ts, which vitest would pick up
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  globalTeardown: './e2e/teardown.ts',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    channel: process.env.E2E_CHANNEL,
    timezoneId: 'Asia/Seoul',
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'mobile', use: { ...devices['Pixel 7'] } }],
  webServer: [
    {
      command: 'npm run start',
      cwd: '../backend',
      url: `http://localhost:${API_PORT}/api/healthchecker`,
      env: { PORT: String(API_PORT), GEMINI_API_KEY: '', VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '', NODE_CONFIG: JSON.stringify({ origin: `http://localhost:${WEB_PORT}` }) },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      url: `http://localhost:${WEB_PORT}`,
      env: { VITE_API_URL: `http://localhost:${API_PORT}` },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
