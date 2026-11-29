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
  // A local app served from localhost: one 1 MB bundle loads instantly, so splitting buys little.
  build: { chunkSizeWarningLimit: 1200 },
  test: {
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    css: false,
  },
});
