import { defineConfig } from 'vitest/config';

// The site's tests run in the site workflow, not in root `pnpm test`, so a docs-only change never waits on Astro.
export default defineConfig({
  test: { name: 'site', include: ['test/**/*.test.ts'] },
});
