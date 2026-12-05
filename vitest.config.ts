import { defineConfig } from 'vitest/config';

// vitest: test/ only (e2e/ belongs to Playwright).
export default defineConfig({ test: { include: ['test/**/*.test.ts'] } });
