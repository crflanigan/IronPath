import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

/**
 * Regenerates the README's screenshots: `npm run screenshots`.
 *
 * Kept out of the test suite on purpose. These assert nothing and write
 * into docs/images, so they run when the README needs fresh pictures and
 * never on a pull request. Same production build and server as the tests.
 */
export default defineConfig({
  ...base,
  testDir: './scripts/screenshots',
  fullyParallel: true,
  retries: 0,
  reporter: 'list',
  projects: [
    {
      name: 'phone',
      // An iPhone-sized screen, in Chromium, so it runs wherever the tests do.
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        // No count-ups or confetti caught halfway.
        contextOptions: { reducedMotion: 'reduce' },
      },
    },
  ],
});
