import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // IndexedDB is scoped to the origin, so a different port would silently open an empty
    // database. Fail loudly instead of falling back to another port.
    port: 5173,
    strictPort: true,
  },
  preview: { port: 4173, strictPort: true },
  // Core app code stays near 1 MB. Public deck JSON is split by root and can produce a large,
  // intentionally lazy chunk; warn only if a generated root grows beyond roughly 8 MB.
  build: { chunkSizeWarningLimit: 8200 },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    css: false,
  },
});
