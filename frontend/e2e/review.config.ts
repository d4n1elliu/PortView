import { defineConfig } from '@playwright/test'

// Keep the opt-in public review separate from the writable Docker suite.
export default defineConfig({
  testMatch: '**/public.review.ts',
  outputDir: '../playwright-report/public-review',
  timeout: 90_000,
  workers: 1,
  use: {
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    timezoneId: 'Australia/Sydney',
  },
})
