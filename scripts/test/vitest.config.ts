import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['scripts/test/tests/**/*.test.ts'],
    root: new URL('../..', import.meta.url).pathname,
  },
});
