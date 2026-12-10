import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

// Unit and component tests (jsdom). End-to-end tests live in e2e/ and run with Playwright.
export default defineConfig({
  // JSX via esbuild's automatic runtime (the Vite React plugin targets Vite 8, not Vitest 3).
  esbuild: { jsx: 'automatic' },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.js'],
    include: ['src/**/*.test.{js,jsx}'],
    css: false,
  },
});
