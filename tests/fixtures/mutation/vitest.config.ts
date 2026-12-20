import { defineConfig } from 'vitest/config'

const target = process.env.MUTATION_FIXTURE_TEST
if (target !== 'weak' && target !== 'strong') {
  throw new Error('MUTATION_FIXTURE_TEST=weak|strong を指定して実行する')
}

export default defineConfig({
  test: {
    include: [`tests/fixtures/mutation/${target}.test.ts`],
    watch: false,
  },
})
