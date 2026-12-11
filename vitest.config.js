import { defineConfig } from 'vitest/config';

// Unit tests of the plot helpers in src/js (jsdom, since uPlot needs a window).
export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.js'],
    setupFiles: ['tests/setup.js'],
  },
});
