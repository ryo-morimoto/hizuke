import { describe, expect, it } from 'vitest'
import { loadBenchCases, BenchExpectationError, runBenchCase } from './bench.js'
import { loadBusinessPolicy } from './policy.js'
import { createAcceptanceTarget } from './plug.js'
import {
  createEmptySuggestAcceptanceTarget,
  createFixtureAcceptanceTarget,
  createUnimplementedAcceptanceTarget,
} from './fixtures/fixture-target.js'
import type { DateSuggestion } from '../../packages/hizuke/src/types.js'
import type { AcceptanceTarget } from './target.js'
import { tagsForBenchKind } from './tags.js'

const policy = loadBusinessPolicy()
const benchCases = loadBenchCases()

function tagsForBenchCase(kind: string): string {
  return tagsForBenchKind(kind).join(' ')
}

function expectedLabel(rawExpected: string, kind: string): string {
  if (kind === 'no-read') return `D-128 no-read（コーパス ${rawExpected}）`
  return rawExpected
}

describe('bench main/extra 47 件の期待値', () => {
  const target = createAcceptanceTarget()

  it('main 35 件と extra 12 件の計 47 件を読み、4 種の期待値を持つ', () => {
    expect(benchCases.filter((item) => item.set === 'main')).toHaveLength(35)
    expect(benchCases.filter((item) => item.set === 'extra')).toHaveLength(12)
    expect(benchCases).toHaveLength(47)
    const rawKinds = new Set(benchCases.map((item) => item.expectedRaw))
    expect(rawKinds.has('AMBIGUOUS')).toBe(true)
    expect(rawKinds.has('REJECT')).toBe(true)
    expect(rawKinds.has('NO_PARSE_OR_SUGGEST')).toBe(true)
    expect(benchCases.some((item) => /^\d{4}-\d{2}-\d{2}$/.test(item.expectedRaw))).toBe(true)
  })

  for (const benchCase of benchCases) {
    const tags = tagsForBenchCase(benchCase.expectation.kind)
    it(
      `${tags} ${benchCase.set} #${benchCase.id} ${JSON.stringify(benchCase.input)} → ${expectedLabel(benchCase.expectedRaw, benchCase.expectation.kind)} (${benchCase.file}:${benchCase.line})`,
      async () => {
        await runBenchCase(benchCase, target, { policy })
      },
    )
  }

  it('未実装の target は、仕様行・入力・期待・理由が分かる失敗になる', async () => {
    const rejectCase = benchCases.find((item) => item.id === 27)
    expect(rejectCase).toBeDefined()
    let caught: unknown
    try {
      await runBenchCase(rejectCase!, createUnimplementedAcceptanceTarget(), { policy })
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(BenchExpectationError)
    const message = (caught as Error).message
    expect(message).toContain('bench/corpus/main.tsv:')
    expect(message).toContain('main #27')
    expect(message).toContain('2月30日')
    expect(message).toContain('コーパスの期待: REJECT')
    expect(message).toContain('未実装: suggest("2月30日")')
  })

  it('空の候補を返す未実装 target は、黙って通らず期待との差を出す', async () => {
    const okCase = benchCases.find((item) => item.set === 'main' && item.id === 1)
    expect(okCase).toBeDefined()
    let caught: unknown
    try {
      await runBenchCase(okCase!, createEmptySuggestAcceptanceTarget(), { policy })
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(BenchExpectationError)
    const message = (caught as Error).message
    expect(message).toContain('main #1')
    expect(message).toContain('コーパスの期待: 2026-12-18')
    expect(message).toContain('status が decided であるべき')
    expect(message).toContain('実際: status=unreadable')
  })

  it('正常な fixture は全部の bench ケースを通る', async () => {
    const fixture = createFixtureAcceptanceTarget()
    for (const benchCase of benchCases) {
      await expect(runBenchCase(benchCase, fixture, { policy })).resolves.toBeDefined()
    }
  })

  it('D-128 の入力は、コーパスの理想値ではなく今は候補にしない判定で走る', () => {
    const ids = benchCases
      .filter((item) => item.expectation.kind === 'no-read')
      .map((item) => item.id)
      .sort((a, b) => a - b)
    expect(ids).toEqual([31, 32, 33, 34, 35, 101, 102, 103, 104])
    for (const id of ids) {
      const item = benchCases.find((benchCase) => benchCase.id === id)!
      expect(item.expectation.decisions).toContain('[D-128]')
    }
  })

  it('壊れた fixture は OK 以外の判定も落とす（REJECT に候補を返す・NO_PARSE を選ぶ）', async () => {
    const fixture = createFixtureAcceptanceTarget()
    const broken: AcceptanceTarget = {
      name: 'broken',
      async suggest(input, context): Promise<DateSuggestion> {
        if (input === '2月30日') {
          return {
            status: 'decided',
            selected: 0,
            candidates: [{ iso: '2026-02-28', kind: 'exact', label: '2月30日' }],
          }
        }
        if (input === 'あすた') {
          return {
            status: 'decided',
            selected: 0,
            candidates: [{ iso: '2026-12-18', kind: 'fuzzy', label: '明日' }],
          }
        }
        return fixture.suggest(input, context)
      },
      openField: (premise) => fixture.openField(premise),
    }
    const rejectCase = benchCases.find((item) => item.id === 27)!
    const nearCase = benchCases.find((item) => item.id === 29)!
    await expect(runBenchCase(rejectCase, broken, { policy })).rejects.toThrow(BenchExpectationError)
    await expect(runBenchCase(nearCase, broken, { policy })).rejects.toThrow(BenchExpectationError)
  })
})
