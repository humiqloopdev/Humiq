// Pins the backend's own test setup, so vitest never picks up the frontend's config from the repo root.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { environment: 'node', include: ['src/**/*.test.ts'] },
});
