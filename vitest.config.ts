import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // The suite never calls a real provider — it drives the pipeline through
    // the mock adapters so it stays free, fast and deterministic.
    env: {
      VISION_PROVIDER: 'mock',
      LLM_PROVIDER: 'mock',
      IMAGE_PROVIDER: 'mock',
      LOG_LEVEL: 'error',
    },
  },
});
