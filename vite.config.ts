/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { sandboxed } from './src/simulators/typescript/judge/vite-plugin.ts';

/**
 * Built courses that are not published yet can be played everywhere but in production: on a
 * branch's Vercel preview, locally and in CI. On Vercel, only a build that says it is a preview.
 */
const preview = process.env.VERCEL ? process.env.VERCEL_ENV === 'preview' : true;

export default defineConfig({
  define: { 'import.meta.env.VITE_PREVIEW': JSON.stringify(preview ? 'on' : '') },
  plugins: [react(), sandboxed()],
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
