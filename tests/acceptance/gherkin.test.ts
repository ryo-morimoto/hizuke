import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  expandFeature,
  loadFeatureDir,
  parseGherkinFeature,
  type ExpandedScenario,
} from './gherkin.js'
import { createAcceptanceTarget } from './plug.js'
import { loadBusinessPolicy } from './policy.js'
import { AcceptanceScenarioError, runScenario } from './runner.js'
import { createFixtureAcceptanceTarget, createUnimplementedAcceptanceTarget } from './fixtures/fixture-target.js'
import type { DateSuggestion } from '../../packages/hizuke/src/types.js'
import type { AcceptanceTarget } from './target.js'
import { tagsForFeatureFile } from './tags.js'

const root = resolve(import.meta.dirname, '../..')
const featuresDir = resolve(root, 'tests/acceptance/features')

const features = loadFeatureDir(featuresDir, root)
const scenarios: ExpandedScenario[] = features.flatMap((feature) => expandFeature(feature))

function caseTitle(scenario: ExpandedScenario): string {
  const example = scenario.example === undefined ? '' : ` [${scenario.example.label}]`
  const tags = tagsForFeatureFile(scenario.file).join(' ')
  return `${tags.length > 0 ? `${tags} ` : ''}${scenario.file}:${scenario.line} ${scenario.featureName} / ${scenario.scenarioName}${example}`
}

describe('受け入れ Gherkin シナリオ', () => {
  const target = createAcceptanceTarget()
  const policy = loadBusinessPolicy()

  it('フィーチャ・シナリオ・例の行番号を残して読み、アウトラインを展開する', () => {
    expect(features.length).toBeGreaterThanOrEqual(5)
    expect(scenarios.length).toBeGreaterThanOrEqual(10)
    for (const scenario of scenarios) {
      expect(scenario.file).toMatch(/^tests\/acceptance\/features\/.+\.feature$/)
      expect(scenario.line).toBeGreaterThan(0)
      expect(scenario.steps.length).toBeGreaterThan(0)
      for (const step of scenario.steps) {
        expect(step.line).toBeGreaterThan(0)
      }
    }
    const outline = scenarios.find(
      (scenario) =>
        scenario.file === 'tests/acceptance/features/ambiguous-not-selected.feature' &&
        scenario.example?.values['入力'] === '12',
    )
    expect(outline, '12 の例が展開されていない').toBeDefined()
    expect(outline?.steps.some((step) => step.text.includes('「12」'))).toBe(true)
    expect(outline?.example?.line).toBeGreaterThan(0)
  })

  for (const scenario of scenarios) {
    it(caseTitle(scenario), async () => {
      await runScenario(scenario, target, { policy })
    })
  }

  it('失敗には仕様のファイル・行・入力・落ちた手順が入る', async () => {
    const relativeFeature = features.find((feature) =>
      feature.file.endsWith('/relative-date-from-today.feature'),
    )
    expect(relativeFeature).toBeDefined()
    const scenario = expandFeature(relativeFeature!).find(
      (item) => item.example?.values['入力'] === '明日',
    )
    expect(scenario).toBeDefined()

    const fixture = createFixtureAcceptanceTarget()
    const broken: AcceptanceTarget = {
      name: 'broken-fixture',
      async suggest(input, context): Promise<DateSuggestion> {
        if (input === '明日') {
          return {
            status: 'decided',
            selected: 0,
            candidates: [{ iso: '2026-12-19', kind: 'exact', label: '明日' }],
          }
        }
        return fixture.suggest(input, context)
      },
      openField: (premise) => fixture.openField(premise),
    }

    let caught: unknown
    try {
      await runScenario(scenario!, broken, { policy })
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(AcceptanceScenarioError)
    const message = (caught as Error).message
    expect(message).toContain('tests/acceptance/features/relative-date-from-today.feature:')
    expect(message).toContain('実行した入力: "明日"')
    expect(message).toContain('落ちた手順: tests/acceptance/features/relative-date-from-today.feature:')
    expect(message).toContain('「ならば 候補の先頭が「2026-12-18」になる」')
    expect(message).toContain('期待したが、実際は「2026-12-19」')
  })

  it('未実装の target では未実装と入力・仕様行が分かる失敗になる', async () => {
    const relativeFeature = features.find((feature) =>
      feature.file.endsWith('/relative-date-from-today.feature'),
    )
    const scenario = expandFeature(relativeFeature!).find(
      (item) => item.example?.values['入力'] === '明日',
    )
    let caught: unknown
    try {
      await runScenario(scenario!, createUnimplementedAcceptanceTarget(), { policy })
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(AcceptanceScenarioError)
    const message = (caught as Error).message
    expect(message).toContain('未実装: suggest("明日")')
    expect(message).toContain('relative-date-from-today.feature:')
    expect(message).toContain('実行した入力: "明日"')
  })

  it('手順の定義が無い文は、その仕様行と文を失敗に出す', async () => {
    const feature = parseGherkinFeature(
      [
        '# language: ja',
        'フィーチャ: 仮のフィーチャ',
        '  シナリオ: 未定義の手順',
        '    前提 まだ定義していない手順をする',
        '',
      ].join('\n'),
      'tests/acceptance/features/tmp.feature',
    )
    const scenario = expandFeature(feature)[0]!
    let caught: unknown
    try {
      await runScenario(scenario, createFixtureAcceptanceTarget(), { policy })
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(AcceptanceScenarioError)
    const message = (caught as Error).message
    expect(message).toContain('tests/acceptance/features/tmp.feature:4')
    expect(message).toContain('手順の定義が無い: 「まだ定義していない手順をする」')
  })
})
