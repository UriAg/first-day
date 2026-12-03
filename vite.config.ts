/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    // Por defecto los tests corren en Node: simulador y motor no tocan el DOM.
    // Los tests de UI declaran `// @vitest-environment jsdom` al principio del archivo.
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test/setup.ts'],
  },
});
