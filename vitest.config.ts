import { defineConfig } from 'vitest/config';

// One Vitest run covers every package. Each package keeps its tests next to
// the code (src/**/*.test.ts) so a reader finds the spec beside the logic.
export default defineConfig({
  test: {
    projects: ['packages/core', 'apps/server'],
  },
});
