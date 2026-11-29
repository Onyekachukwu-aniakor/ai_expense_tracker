import { defineConfig } from 'vitest/config';

// API tests run against a throwaway in-memory MongoDB (mongodb-memory-server),
// never Atlas. Files run one at a time so they share that database safely.
export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: './test/globalSetup.js',
    setupFiles: ['./test/setup.js'],
    pool: 'forks',
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 180_000, // the first run downloads a MongoDB binary
  },
});
