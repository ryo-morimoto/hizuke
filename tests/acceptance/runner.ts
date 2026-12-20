/**
 * Gherkin シナリオを、差し込んだ AcceptanceTarget に対して 1 手順ずつ走らせる。
 * 失敗には仕様ファイル・行・例の行・入力・落ちた手順を必ず入れる。
 */
import type { DateSuggestion, Policy } from '../../packages/hizuke/src/types.js'
import type { ExpandedScenario, GherkinFeature, GherkinStep, SourceLocation } from './gherkin.js'
import { expandFeature } from './gherkin.js'
import { loadBusinessPolicy } from './policy.js'
import { createStepDefinitions, createWorld, type AcceptanceWorld, type StepDefinition } from './steps.js'
import type { AcceptanceTarget } from './target.js'

export interface ScenarioFailureContext {
  targetName: string
  featureName: string
  scenarioName: string
  scenarioFile: string
  scenarioLine: number
  exampleLine?: number
  exampleLabel?: string
  input: string | null
  fieldValue: string | null
  fieldObservation?: { candidateListVisible: boolean; focus: string }
  step: GherkinStep
  detail: string
}

export class AcceptanceScenarioError extends Error {
  readonly context: ScenarioFailureContext

  constructor(context: ScenarioFailureContext) {
    super(formatScenarioFailure(context))
    this.name = 'AcceptanceScenarioError'
    this.context = context
  }
}

function formatScenarioFailure(context: ScenarioFailureContext): string {
  const lines = [
    `受け入れシナリオが落ちた: ${context.featureName} / ${context.scenarioName}（実装: ${context.targetName}）`,
    `  仕様: ${context.scenarioFile}:${context.scenarioLine}`,
  ]
  if (context.exampleLine !== undefined) {
    lines.push(`  例の行: ${context.scenarioFile}:${context.exampleLine}${context.exampleLabel ? `（${context.exampleLabel}）` : ''}`)
  }
  if (context.input !== null) {
    lines.push(`  実行した入力: ${JSON.stringify(context.input)}`)
  } else {
    lines.push('  実行した入力: （まだ打っていない）')
  }
  if (context.fieldValue !== null) {
    lines.push(`  日付欄の値: ${context.fieldValue}`)
  }
  if (context.fieldObservation !== undefined) {
    lines.push(
      `  候補リスト: ${context.fieldObservation.candidateListVisible ? '出ている' : '出ていない'} / focus=${context.fieldObservation.focus}`,
    )
  }
  lines.push(
    `  落ちた手順: ${context.step.file}:${context.step.line} 「${context.step.keyword} ${context.step.text}」`,
  )
  lines.push(`  理由: ${context.detail}`)
  return lines.join('\n')
}

export interface RunScenarioOptions {
  policy?: Policy
  steps?: readonly StepDefinition[]
  today?: string
}

function findStepDefinition(steps: readonly StepDefinition[], text: string): { definition: StepDefinition; match: RegExpExecArray } | null {
  for (const definition of steps) {
    const match = definition.pattern.exec(text)
    if (match !== null) return { definition, match }
  }
  return null
}

/** 1 シナリオを実行し、失敗したら AcceptanceScenarioError を投げる。 */
export async function runScenario(
  scenario: ExpandedScenario,
  target: AcceptanceTarget,
  options: RunScenarioOptions = {},
): Promise<void> {
  const policy = options.policy ?? loadBusinessPolicy()
  const steps = options.steps ?? createStepDefinitions()
  const world: AcceptanceWorld = createWorld(target, policy, options.today ?? '2026-12-17')

  for (const step of scenario.steps) {
    const found = findStepDefinition(steps, step.text)
    if (found === null) {
      throw new AcceptanceScenarioError({
        targetName: target.name,
        featureName: scenario.featureName,
        scenarioName: scenario.scenarioName,
        scenarioFile: scenario.file,
        scenarioLine: scenario.line,
        ...(scenario.example === undefined
          ? {}
          : { exampleLine: scenario.example.line, exampleLabel: scenario.example.label }),
        input: world.input,
        fieldValue: world.fieldValue,
        ...(world.fieldObservation === null ? {} : { fieldObservation: { ...world.fieldObservation } }),
        step,
        detail: `手順の定義が無い: 「${step.text}」`,
      })
    }
    try {
      await found.definition.run(world, found.match)
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      throw new AcceptanceScenarioError({
        targetName: target.name,
        featureName: scenario.featureName,
        scenarioName: scenario.scenarioName,
        scenarioFile: scenario.file,
        scenarioLine: scenario.line,
        ...(scenario.example === undefined
          ? {}
          : { exampleLine: scenario.example.line, exampleLabel: scenario.example.label }),
        input: world.input,
        fieldValue: world.fieldValue,
        ...(world.fieldObservation === null ? {} : { fieldObservation: { ...world.fieldObservation } }),
        step,
        detail,
      })
    }
  }
}

/** フィーチャ 1 つ分の展開済みシナリオを全部実行し、失敗をまとめて返す。 */
export async function runFeature(
  feature: GherkinFeature,
  target: AcceptanceTarget,
  options: RunScenarioOptions = {},
): Promise<Array<{ scenario: ExpandedScenario; error: AcceptanceScenarioError | null }>> {
  const results: Array<{ scenario: ExpandedScenario; error: AcceptanceScenarioError | null }> = []
  for (const scenario of expandFeature(feature)) {
    try {
      await runScenario(scenario, target, options)
      results.push({ scenario, error: null })
    } catch (error) {
      if (!(error instanceof AcceptanceScenarioError)) throw error
      results.push({ scenario, error })
    }
  }
  return results
}

/** 確認用: 手順の定義に無い文を持つ Gherkin を作る（自己テストで使う）。 */
export function makeLocation(file: string, line: number): SourceLocation {
  return { file, line }
}

/** DateSuggestion の要約。テストの失敗表示を短く揃える。 */
export function summarizeSuggestion(suggestion: DateSuggestion): string {
  const candidates = suggestion.candidates
    .map((candidate) => `${candidate.iso}(${candidate.kind}${candidate.note ? `, ${candidate.note}` : ''})`)
    .join(', ')
  return `status=${suggestion.status}, selected=${suggestion.selected}, candidates=[${candidates}]`
}
