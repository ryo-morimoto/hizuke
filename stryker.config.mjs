// 実パッケージの mutation testing ゲート。
// mutate 対象はテストと型だけのファイルを除いた実装ファイル。
// thresholds は Stryker 全体に効く。locale-ja は初期 break 60 で開始する
// （実装がまだ薄く、テストの整備に合わせて引き上げる。下げるなら理由と issue 記録が要る）。
// パッケージ別の break は tests/verification/mutate-gate.mjs が JSON レポートから検査する。

import { availableParallelism } from 'node:os'

export const packageBreakThresholds = {
  'packages/hizuke/': 70,
  'packages/locale-ja/': 60,
}

export default {
  // pnpm ではプラグインの自動検出が効かないため明示する。
  plugins: ['@stryker-mutator/vitest-runner'],
  testRunner: 'vitest',
  vitest: {
    configFile: 'vitest.config.ts',
    related: false,
  },
  mutate: [
    'packages/hizuke/src/**/*.ts',
    '!packages/hizuke/src/**/*.test.ts',
    '!packages/hizuke/src/**/*.spec.ts',
    '!packages/hizuke/src/types.ts',
    'packages/locale-ja/src/**/*.ts',
    '!packages/locale-ja/src/**/*.test.ts',
    '!packages/locale-ja/src/**/*.spec.ts',
  ],
  coverageAnalysis: 'perTest',
  reporters: ['clear-text', 'progress', 'json'],
  jsonReporter: {
    fileName: 'artifacts/verification/mutation.json',
  },
  thresholds: {
    high: 80,
    low: 70,
    break: 70,
  },
  timeoutMS: 10000,
  concurrency: Math.max(1, Math.min(4, availableParallelism())),
  // break 割れで失敗しても sandbox を残さない。
  cleanTempDir: 'always',
}
