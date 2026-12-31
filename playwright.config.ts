import { defineConfig, devices } from '@playwright/test';
import { API_PORT, APP_PORT, PUBLISHABLE_KEY, WORKERS } from './e2e/config';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  workers: WORKERS,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { ...devices['Desktop Chrome'], baseURL: `http://localhost:${APP_PORT}`, trace: 'retain-on-failure', timezoneId: 'Europe/London', locale: 'en-GB' },
  webServer: [
    { command: 'node e2e/stack.ts', url: `http://localhost:${API_PORT}/rest/v1/state?select=slug`, reuseExistingServer: false, stdout: 'pipe', timeout: 60_000 },
    {
      command: `npx next build && npx next start -p ${APP_PORT}`,
      url: `http://localhost:${APP_PORT}/new-years-eve`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: { NEXT_PUBLIC_SUPABASE_URL: `http://localhost:${API_PORT}`, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY },
    },
  ],
});
