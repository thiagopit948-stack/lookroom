import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(rootDir, './src'),
      'server-only': path.resolve(rootDir, './tests/mocks/server-only.ts'),
    },
  },
  test: {
    environment: 'node',
    include: [
      'tests/integration/lookroom2-dev-rls.real.test.ts',
      'tests/integration/sweep-ephemeral-only.test.ts',
    ],
    bail: 1,
    testTimeout: 20_000,
    hookTimeout: 25_000,
    teardownTimeout: 15_000,
  },
});
