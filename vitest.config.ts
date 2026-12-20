import { defineConfig } from 'vitest/config'

export default defineConfig({
  ssr: {
    resolve: {
      conditions: ['@hizuke/source', 'module', 'node', 'development|production'],
    },
  },
  test: {
    include: ['tests/**/*.test.ts', 'packages/**/test/**/*.test.ts'],
    clearMocks: true,
    watch: false,
  },
})
