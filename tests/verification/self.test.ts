import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  createCoreContractCases,
  type ReaderUnderTest,
} from './contracts.js'
import {
  createAmbiguousFirstReader,
  createClampNoNoteReader,
  createDigitMutatingReader,
  createInvalidDateCorrectionReader,
  createNormalReader,
  createStaleNondeterministicReader,
} from './fixtures/readers.js'
import { buildTraceabilityReport } from './traceability.js'

const fixturesRoot = resolve(import.meta.dirname, './fixtures/traceability')

describe('contract self-test: 正常な fake reader', () => {
  const normal = createNormalReader()
  for (const contractCase of createCoreContractCases(normal)) {
    it(`${contractCase.id} の性質を通る`, async () => {
      await contractCase.check(normal, { numRuns: 20 })
    })
  }
})

describe('contract self-test: 壊れた fake reader', () => {
  const brokenReaders: readonly [string, ReaderUnderTest, string][] = [
    ['曖昧なのに先頭を選択中にする', createAmbiguousFirstReader(), 'I-2'],
    ['近い候補で数字を変える', createDigitMutatingReader(), 'I-3'],
    ['clamp の note を消す', createClampNoNoteReader(), 'I-4'],
    ['呼ぶたびに結果が変わる', createStaleNondeterministicReader(), 'I-7'],
    ['存在しない日付を月末に補正する', createInvalidDateCorrectionReader(), 'I-1'],
  ]

  for (const [label, reader, expectedCaseId] of brokenReaders) {
    it(`${label} fake は ${expectedCaseId} で落ちる`, async () => {
      const contractCase = createCoreContractCases(reader).find(
        (item) => item.id === expectedCaseId,
      )
      expect(contractCase, `${expectedCaseId} の契約ケースが無い`).toBeDefined()
      await expect(
        contractCase!.check(reader, { numRuns: 10 }),
      ).rejects.toThrow()
    })
  }
})

describe('traceability self-test: fixture', () => {
  it('正常な fixture は通る', () => {
    const report = buildTraceabilityReport({ root: resolve(fixturesRoot, 'ok') })
    expect(report.brokenReferences).toEqual([])
    expect(report.summary.invariantsMissing).toEqual([])
    expect(report.policies.filter((policy) => policy.status === 'uncovered')).toEqual([])
    expect(report.ok).toBe(true)
    expect(report.summary.invariantsCovered).toBe(2)
  })

  it('欠落した invariant を検出する', () => {
    const report = buildTraceabilityReport({
      root: resolve(fixturesRoot, 'missing'),
    })
    expect(report.ok).toBe(false)
    expect(report.summary.invariantsMissing).toEqual(['I-2'])
  })

  it('壊れたタグ・未知の ID 参照を検出する', () => {
    const report = buildTraceabilityReport({
      root: resolve(fixturesRoot, 'broken'),
    })
    expect(report.ok).toBe(false)
    const tags = report.brokenReferences.map((item) => item.tag)
    const bracketed = (value: string): string => `[${value}]`
    expect(tags).toContain(bracketed('I-999'))
    expect(tags).toContain(bracketed('D-9999'))
    expect(tags).toContain(bracketed('G-999'))
    expect(tags).toContain(bracketed('policy:no-such'))
    expect(tags).toContain(bracketed('I-'))
    expect(tags).toContain(bracketed('policy:'))
    expect(report.brokenReferences.length).toBeGreaterThanOrEqual(6)
  })
})
