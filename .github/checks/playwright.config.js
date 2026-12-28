import { defineConfig, devices } from '@playwright/test';
import { base } from './pages.js';

const project = (name, device, colorScheme = 'light') => ({ name, use: { ...devices[device], colorScheme } });

export default defineConfig({
  testMatch: ['site.spec.js', 'articles/*.spec.js'],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'line',
  use: { baseURL: base, trace: 'retain-on-failure' },
  webServer: { command: 'npm run serve', url: base, reuseExistingServer: !process.env.CI },
  projects: [
    project('chromium', 'Desktop Chrome'),
    project('chromium-dark', 'Desktop Chrome', 'dark'),
    project('firefox', 'Desktop Firefox'),
    project('webkit', 'Desktop Safari'),
    project('android', 'Pixel 7'),
    project('iphone', 'iPhone 15', 'dark'),
  ],
});
