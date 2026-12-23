/// <reference types="vitest" />

import path from 'path';
import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  publicDir: 'public',
  test: {
    watch: false,
    globals: true,
    include: ['./tests/**/*.test.ts'],
    setupFiles: ['./tests/setup.ts'],
    clearMocks: true,
    browser: {
      instances: [{ browser: 'chromium' }],
      provider: playwright(),
      enabled: true,
      headless: true,
      screenshotFailures: false,
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
      '@tests': path.resolve(import.meta.dirname, './tests'),
    },
  },
});
