import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Stryker の sandbox でも workspace のパッケージを sandbox 内の src に解決する。
// node_modules の workspace symlink は元のリポジトリを指すため、条件だけに任せると
// 変異させた写しではなく元のソースを読み、perTest のカバレッジが 0 になる。
const root = fileURLToPath(new URL('.', import.meta.url))

export default defineConfig({
  resolve: {
    alias: {
      hizuke: `${root}packages/hizuke/src/index.ts`,
      '@hizuke/locale-ja': `${root}packages/locale-ja/src/index.ts`,
    },
  },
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
