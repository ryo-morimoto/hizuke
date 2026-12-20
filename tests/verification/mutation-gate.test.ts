import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

interface MutationReport {
  files: Record<string, { mutants: Array<{ status: string }> }>
}

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

function reportPath(mode: 'weak' | 'strong'): string {
  return join(root, 'artifacts', 'verification', `mutation-fixture-${mode}.json`)
}

function runFixture(mode: 'weak' | 'strong') {
  rmSync(reportPath(mode), { force: true })
  const result = spawnSync(
    'pnpm',
    ['exec', 'stryker', 'run', 'stryker.fixture.config.mjs'],
    {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, MUTATION_FIXTURE_TEST: mode },
      maxBuffer: 10 * 1024 * 1024,
    },
  )
  return {
    status: result.status,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
  }
}

function mutationScore(mode: 'weak' | 'strong'): number {
  const path = reportPath(mode)
  expect(existsSync(path), `${path} が無い`).toBe(true)
  const report = JSON.parse(readFileSync(path, 'utf8')) as MutationReport
  const mutants = Object.values(report.files).flatMap((file) => file.mutants)
  expect(mutants.length).toBeGreaterThan(0)
  const detected = mutants.filter((mutant) =>
    ['Killed', 'Timeout', 'RuntimeError'].includes(mutant.status),
  ).length
  return (detected / mutants.length) * 100
}

describe('mutation gate の自己テスト', () => {
  it('weak テストは break 閾値割れで非 0 になる', () => {
    const result = runFixture('weak')

    expect(result.status).not.toBe(0)
    expect(result.output).toMatch(/mutation score/i)
    const score = mutationScore('weak')
    expect(score).toBeLessThan(70)
  })

  it('strong テストは通る', () => {
    const result = runFixture('strong')

    expect(result.status, result.output).toBe(0)
    const score = mutationScore('strong')
    expect(score).toBeGreaterThanOrEqual(70)
  })
})
