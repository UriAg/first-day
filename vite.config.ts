/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    // Each course's desktop (its simulator, worlds and content) is a lazy chunk of its own, loaded
    // when the course is opened (src/desktop/courseDesktops.ts). Docker's is the heavy one.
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
