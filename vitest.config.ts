import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/game.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/engine/game.ts', 'src/shared/projection.ts'],
      thresholds: { lines: 90, 'src/shared/projection.ts': { branches: 100 } },
    },
  },
});
