import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://127.0.0.1:18084',
    trace: 'retain-on-failure',
    channel: 'chrome',
    ...devices['Desktop Chrome'],
  },
});
