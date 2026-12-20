/**
 * Gherkin シナリオの読み取り（日本語キーワード限定の小さな実装）。
 *
 * シナリオ・手順・例の行番号を必ず残し、失敗時にどの仕様行が落ちたかを示せるようにする。
 * 実行は runner.ts、手順の意味は steps.ts が持つ。
 */
import { readdirSync, readFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'

export interface SourceLocation {
  file: string
  line: number
}

export type StepKeyword = '前提' | 'もし' | 'ならば' | 'かつ' | 'しかし' | 'ただし'

export interface GherkinStep extends SourceLocation {
  keyword: StepKeyword
  text: string
}

export interface GherkinExampleRow extends SourceLocation {
  values: Readonly<Record<string, string>>
}

export interface GherkinScenario extends SourceLocation {
  kind: 'scenario' | 'outline'
  name: string
  steps: GherkinStep[]
  examples: GherkinExampleRow[]
}

export interface GherkinFeature extends SourceLocation {
  name: string
  background: GherkinStep[]
  scenarios: GherkinScenario[]
}

interface BuildingScenario extends GherkinScenario {
  exampleHeaders: string[] | null
  inExamples: boolean
}

export interface ExpandedScenario extends SourceLocation {
  featureName: string
  scenarioName: string
  kind: GherkinScenario['kind']
  steps: GherkinStep[]
  example?: { line: number; label: string; values: Readonly<Record<string, string>> }
}

export class GherkinError extends Error {
  readonly location: SourceLocation

  constructor(message: string, location: SourceLocation) {
    super(`${location.file}:${location.line}: ${message}`)
    this.name = 'GherkinError'
    this.location = location
  }
}

const STEP_KEYWORDS: readonly StepKeyword[] = ['前提', 'もし', 'ならば', 'かつ', 'しかし', 'ただし']

const STRUCTURE_PATTERN = /^(フィーチャ|機能|背景|シナリオアウトライン|シナリオテンプレート|シナリオ|例|事例)\s*[:：]\s*(.*)$/

function splitTableRow(row: string, location: SourceLocation): string[] {
  const trimmed = row.trim()
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) {
    throw new GherkinError(`表の行が | で始まり | で終わっていない: ${row}`, location)
  }
  return trimmed
    .slice(1, -1)
    .split('|')
    .map((cell) => cell.trim())
}

/** 文字列を Gherkin フィーチャとして読む。file は失敗表示に使う。 */
export function parseGherkinFeature(source: string, file: string): GherkinFeature {
  const lines = source.replace(/^\uFEFF/, '').split(/\r?\n/)
  let featureName: string | null = null
  let featureLine = 0
  const background: GherkinStep[] = []
  const scenarios: BuildingScenario[] = []

  let current: BuildingScenario | null = null
  let inBackground = false

  const loc = (line: number): SourceLocation => ({ file, line })

  for (const [index, raw] of lines.entries()) {
    const line = index + 1
    const trimmed = raw.trim()
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue

    if (trimmed.startsWith('|')) {
      if (current === null || !current.inExamples) {
        throw new GherkinError('表の行が例の外にある', loc(line))
      }
      const cells = splitTableRow(trimmed, loc(line))
      if (current.exampleHeaders === null) {
        if (cells.length === 0) throw new GherkinError('例の見出し行が空', loc(line))
        const seen = new Set<string>()
        for (const header of cells) {
          if (header.length === 0) throw new GherkinError('例の列名が空', loc(line))
          if (seen.has(header)) throw new GherkinError(`例の列名が重複している: ${header}`, loc(line))
          seen.add(header)
        }
        current.exampleHeaders = cells
      } else {
        if (cells.length !== current.exampleHeaders.length) {
          throw new GherkinError(
            `例の列数が合わない（見出し ${current.exampleHeaders.length}、行 ${cells.length}）`,
            loc(line),
          )
        }
        const values: Record<string, string> = {}
        for (const [cellIndex, header] of current.exampleHeaders.entries()) {
          values[header] = cells[cellIndex] ?? ''
        }
        current.examples.push({ file, line, values })
      }
      continue
    }

    const structure = STRUCTURE_PATTERN.exec(trimmed)
    if (structure !== null) {
      const keyword = structure[1]!
      const name = (structure[2] ?? '').trim()
      if (current !== null) {
        current.inExamples = false
        current.exampleHeaders = null
      }
      switch (keyword) {
        case 'フィーチャ':
        case '機能': {
          if (featureName !== null) throw new GherkinError('フィーチャが複数ある', loc(line))
          if (name.length === 0) throw new GherkinError('フィーチャ名が空', loc(line))
          featureName = name
          featureLine = line
          break
        }
        case '背景': {
          if (featureName === null) throw new GherkinError('フィーチャの前に背景がある', loc(line))
          if (scenarios.length > 0) throw new GherkinError('背景がシナリオの後にある', loc(line))
          inBackground = true
          break
        }
        case 'シナリオアウトライン':
        case 'シナリオテンプレート':
        case 'シナリオ': {
          if (featureName === null) throw new GherkinError('フィーチャの前にシナリオがある', loc(line))
          if (name.length === 0) throw new GherkinError('シナリオ名が空', loc(line))
          inBackground = false
          current = {
            kind: keyword === 'シナリオ' ? 'scenario' : 'outline',
            name,
            file,
            line,
            steps: [],
            examples: [],
            exampleHeaders: null,
            inExamples: false,
          }
          scenarios.push(current)
          break
        }
        case '例':
        case '事例': {
          if (current === null || current.kind !== 'outline') {
            throw new GherkinError('例はシナリオアウトラインの下にだけ書ける', loc(line))
          }
          current.inExamples = true
          current.exampleHeaders = null
          break
        }
        default:
          throw new GherkinError(`未知の見出し: ${keyword}`, loc(line))
      }
      continue
    }

    if (trimmed.startsWith('@')) {
      // タグは今のフィーチャでは使わない。行としては読み飛ばす。
      continue
    }

    const stepKeyword = STEP_KEYWORDS.find((keyword) => trimmed.startsWith(`${keyword} `))
    if (stepKeyword !== undefined) {
      const text = trimmed.slice(stepKeyword.length).trim()
      if (text.length === 0) throw new GherkinError('手順の文が空', loc(line))
      if (current !== null && current.inExamples) {
        throw new GherkinError('例の表の後に手順がある', loc(line))
      }
      const step: GherkinStep = { file, line, keyword: stepKeyword, text }
      if (current === null || inBackground) {
        if (featureName === null) throw new GherkinError('フィーチャの前に手順がある', loc(line))
        background.push(step)
      } else {
        current.steps.push(step)
      }
      continue
    }

    throw new GherkinError(`解釈できない行: ${trimmed}`, loc(line))
  }

  if (featureName === null) {
    throw new GherkinError('フィーチャが無い', { file, line: 1 })
  }
  for (const scenario of scenarios) {
    if (scenario.kind === 'outline' && scenario.examples.length === 0) {
      throw new GherkinError(
        `シナリオアウトライン「${scenario.name}」に例が無い`,
        { file, line: scenario.line },
      )
    }
    if (scenario.kind === 'scenario' && scenario.examples.length > 0) {
      throw new GherkinError(`シナリオ「${scenario.name}」に例がある`, {
        file,
        line: scenario.line,
      })
    }
  }

  return {
    name: featureName,
    file,
    line: featureLine,
    background,
    scenarios: scenarios.map(({ exampleHeaders: _headers, inExamples: _inExamples, ...rest }) => rest),
  }
}

function substitutePlaceholders(text: string, values: Readonly<Record<string, string>>, location: SourceLocation): string {
  return text.replace(/<([^>]+)>/g, (_full, key: string) => {
    if (!(key in values)) {
      throw new GherkinError(`例の列に ${key} が無い`, location)
    }
    return values[key] ?? ''
  })
}

function exampleLabel(values: Readonly<Record<string, string>>): string {
  return Object.entries(values)
    .map(([key, value]) => `${key}=${value}`)
    .join(', ')
}

/** フィーチャと背景・例の展開を、実行できるシナリオの一覧にする。 */
export function expandFeature(feature: GherkinFeature): ExpandedScenario[] {
  const expanded: ExpandedScenario[] = []
  for (const scenario of feature.scenarios) {
    if (scenario.kind === 'scenario') {
      expanded.push({
        featureName: feature.name,
        scenarioName: scenario.name,
        kind: scenario.kind,
        file: scenario.file,
        line: scenario.line,
        steps: [...feature.background.map((step) => ({ ...step })), ...scenario.steps.map((step) => ({ ...step }))],
      })
      continue
    }
    for (const example of scenario.examples) {
      const location: SourceLocation = { file: example.file, line: example.line }
      const steps = [...feature.background, ...scenario.steps].map((step) => ({
        ...step,
        text: substitutePlaceholders(step.text, example.values, location),
      }))
      expanded.push({
        featureName: feature.name,
        scenarioName: scenario.name,
        kind: scenario.kind,
        file: scenario.file,
        line: scenario.line,
        steps,
        example: {
          line: example.line,
          label: exampleLabel(example.values),
          values: example.values,
        },
      })
    }
  }
  return expanded
}

export function loadFeatureFile(path: string, root?: string): GherkinFeature {
  const file = root === undefined ? path : relative(root, path).split('\\').join('/')
  return parseGherkinFeature(readFileSync(path, 'utf8'), file)
}

/** ディレクトリ直下の .feature をファイル名順に読む。 */
export function loadFeatureDir(dir: string, root: string): GherkinFeature[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith('.feature'))
    .sort()
    .map((name) => loadFeatureFile(resolve(dir, name), root))
}
