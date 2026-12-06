/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    // The course desktops (simulator, worlds, content) are one lazy chunk of about 1 MB; the
    // catalog, which shows first, is separate.
    chunkSizeWarningLimit: 1200,
  },
  test: {
    // Tests run in Node by default: the simulator and the engine do not touch the DOM.
    // UI tests declare `// @vitest-environment jsdom` at the top of the file.
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test/setup.ts'],
  },
});
