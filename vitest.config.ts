import { defineConfig } from 'vitest/config'

export default defineConfig({
  ssr: {
    resolve: {
      conditions: ['@hizuke/source', 'module', 'node', 'development|production'],
    },
  },
  test: {
    include: ['tests/**/*.test.ts', 'packages/**/test/**/*.test.ts'],
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      '**/test-results/**',
      '**/playwright-report/**',
      '**/artifacts/**',
      'tests/ui/**',
      'tests/fixtures/**',
    ],
    clearMocks: true,
    watch: false,
  },
})
