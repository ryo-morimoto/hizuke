// mutation ゲート自体を検証する fixture 用の Stryker 設定。
// MUTATION_FIXTURE_TEST=weak|strong で、走らせるテストを切り替える。

const mode = process.env.MUTATION_FIXTURE_TEST
if (mode !== 'weak' && mode !== 'strong') {
  throw new Error('MUTATION_FIXTURE_TEST=weak|strong を指定して実行する')
}

export default {
  // pnpm ではプラグインの自動検出が効かないため明示する。
  plugins: ['@stryker-mutator/vitest-runner'],
  testRunner: 'vitest',
  vitest: {
    configFile: 'tests/fixtures/mutation/vitest.config.ts',
    related: false,
  },
  mutate: ['tests/fixtures/mutation/subject.ts'],
  coverageAnalysis: 'perTest',
  reporters: ['clear-text', 'json'],
  jsonReporter: {
    fileName: `artifacts/verification/mutation-fixture-${mode}.json`,
  },
  thresholds: {
    high: 80,
    low: 70,
    break: 70,
  },
  timeoutMS: 5000,
  concurrency: 1,
  tempDirName: '.stryker-tmp-fixture',
  // weak の失敗でも sandbox を残さない。
  cleanTempDir: 'always',
}
