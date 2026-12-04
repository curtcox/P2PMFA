import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['app/**/*.test.js', 'site/**/*.test.js', 'scripts/**/*.test.js', 'workers/**/*.test.js', 'tests/unit/**/*.test.js', 'guarded-line/**/*.test.js'],
  },
});
