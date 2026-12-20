/**
 * bench/corpus/main.tsv（35 件）と extra.tsv（12 件）の期待値を、
 * 受け入れテストの判定に変える。
 *
 * 期待値の対応:
 *   YYYY-MM-DD            → OK（その日を decided で先頭に選ぶ）
 *   AMBIGUOUS             → 読みが割れる（どの候補も選ばない）
 *   REJECT                → 存在しない日（候補なし・補正しない）
 *   NO_PARSE_OR_SUGGEST   → 読めない・近い候補だけ（選ばない）
 *
 * D-128 は、元号・時刻つき・期間・営業日を今は候補にしないと決めている。
 * その入力の bench の期待値（参照実装の理想値）は残しつつ、判定は D-128 の
 * 「候補にしない」で行う（expectedRaw に元の値を残す）。
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { DateSuggestion, Policy } from '../../packages/hizuke/src/types.js'
import { summarizeSuggestion } from './runner.js'
import { ACCEPTANCE_LOCALE, ACCEPTANCE_ROOT, ACCEPTANCE_TODAY } from './policy.js'
import type { AcceptanceTarget, Awaitable } from './target.js'

export type BenchSetName = 'main' | 'extra'

export type BenchExpectationKind =
  | 'ok'
  | 'ambiguous'
  | 'reject'
  | 'no-parse-or-suggest'
  | 'no-read'

export interface BenchExpectation {
  kind: BenchExpectationKind
  /** kind === 'ok' のときの期待日付。 */
  iso?: string
  /** 根拠にする決定・不変条件・policy のタグ。 */
  decisions: readonly string[]
}

export interface BenchCase {
  set: BenchSetName
  file: string
  line: number
  id: number
  input: string
  base: string
  expectedRaw: string
  note: string
  expectation: BenchExpectation
}

/** D-128 が「今は候補にしない」とした bench の入力。 */
const D128_UNSUPPORTED_IDS: ReadonlySet<number> = new Set([
  // main: 元号・期間・時刻つき・営業日
  31, 32, 33, 34, 35,
  // extra: 元号・時刻つき
  101, 102, 103, 104,
])

export class BenchExpectationError extends Error {
  readonly benchCase: BenchCase

  constructor(benchCase: BenchCase, detail: string) {
    super(formatBenchFailure(benchCase, detail))
    this.name = 'BenchExpectationError'
    this.benchCase = benchCase
  }
}

function expectationDescription(expectation: BenchExpectation): string {
  switch (expectation.kind) {
    case 'ok':
      return `OK ${expectation.iso ?? ''}（status=decided, selected=0, 先頭がその日）`
    case 'ambiguous':
      return 'AMBIGUOUS（どの候補も選択中にしない）'
    case 'reject':
      return 'REJECT（存在しない日: status=nonexistent, 候補なし）'
    case 'no-parse-or-suggest':
      return 'NO_PARSE_OR_SUGGEST（読めない・近い候補だけ、どの候補も選ばない）'
    case 'no-read':
      return 'D-128 により候補にしない（status=unreadable/nonexistent, 候補なし, selected=-1）'
  }
}

function formatBenchFailure(benchCase: BenchCase, detail: string): string {
  const lines = [
    `bench 期待値が落ちた: ${benchCase.set} #${benchCase.id} ${JSON.stringify(benchCase.input)}`,
    `  仕様: ${benchCase.file}:${benchCase.line}`,
    `  入力: ${JSON.stringify(benchCase.input)}（基準日 ${benchCase.base} / 今日 ${ACCEPTANCE_TODAY}）`,
    `  コーパスの期待: ${benchCase.expectedRaw}${benchCase.note.length > 0 ? `（${benchCase.note}）` : ''}`,
    `  判定の期待: ${expectationDescription(benchCase.expectation)} [${benchCase.expectation.decisions.join(' ')}]`,
    `  理由: ${detail}`,
  ]
  return lines.join('\n')
}

function expectationFromCorpus(set: BenchSetName, id: number, expectedRaw: string): BenchExpectation {
  if (D128_UNSUPPORTED_IDS.has(id)) {
    return { kind: 'no-read', decisions: ['[D-128]'] }
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(expectedRaw)) {
    const decisionTags: string[] = ['[D-124]', '[G-40]']
    if (id === 11 || id === 13 || id === 32) decisionTags.push('[policy:year-omitted]')
    return { kind: 'ok', iso: expectedRaw, decisions: decisionTags }
  }
  if (expectedRaw === 'AMBIGUOUS') {
    return {
      kind: 'ambiguous',
      decisions: ['[I-2]', '[D-040]', '[D-041]', '[G-40]'],
    }
  }
  if (expectedRaw === 'REJECT') {
    return {
      kind: 'reject',
      decisions: ['[I-1]', '[D-026]', '[D-027]', '[G-40]'],
    }
  }
  if (expectedRaw === 'NO_PARSE_OR_SUGGEST') {
    return {
      kind: 'no-parse-or-suggest',
      decisions: ['[I-3]', '[D-030]', '[D-031]', '[D-032]', '[G-40]'],
    }
  }
  throw new Error(`${set} #${id}: 未知の bench 期待値: ${expectedRaw}`)
}

function parseCorpusFile(path: string, file: string, set: BenchSetName): BenchCase[] {
  const lines = readFileSync(path, 'utf8').split(/\r?\n/)
  const cases: BenchCase[] = []
  const header = lines[0]?.split('\t').map((cell) => cell.trim()) ?? []
  const expectedHeader = ['id', 'input', 'base', 'expected', 'note']
  if (header.length < expectedHeader.length || expectedHeader.some((name, index) => header[index] !== name)) {
    throw new Error(`${file}:1: 見出しが id input base expected note ではない: ${lines[0] ?? ''}`)
  }
  for (let index = 1; index < lines.length; index += 1) {
    const raw = lines[index] ?? ''
    if (raw.trim().length === 0) continue
    const line = index + 1
    const cells = raw.split('\t')
    if (cells.length < 4) {
      throw new Error(`${file}:${line}: 列が 4 つ未満: ${raw}`)
    }
    const [idText, input = '', baseText = '', expectedRaw = '', ...noteParts] = cells
    const id = Number(idText)
    if (!Number.isInteger(id) || id <= 0) {
      throw new Error(`${file}:${line}: id が数値でない: ${idText ?? ''}`)
    }
    const base = baseText.trim().length === 0 ? ACCEPTANCE_TODAY : baseText.trim()
    const note = noteParts.join('\t').trim()
    cases.push({
      set,
      file,
      line,
      id,
      input: input.replace(/\r$/, ''),
      base,
      expectedRaw: expectedRaw.trim(),
      note,
      expectation: expectationFromCorpus(set, id, expectedRaw.trim()),
    })
  }
  return cases
}

/** main と extra の 47 件を読む。 */
export function loadBenchCases(root: string = ACCEPTANCE_ROOT): BenchCase[] {
  const cases = [
    ...parseCorpusFile(resolve(root, 'bench/corpus/main.tsv'), 'bench/corpus/main.tsv', 'main'),
    ...parseCorpusFile(resolve(root, 'bench/corpus/extra.tsv'), 'bench/corpus/extra.tsv', 'extra'),
  ]
  const ids = new Set<number>()
  for (const item of cases) {
    if (ids.has(item.id)) throw new Error(`bench の id が重複: ${item.id}`)
    ids.add(item.id)
  }
  return cases
}

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function validateSuggestion(suggestion: DateSuggestion): void {
  assert(
    suggestion !== undefined && suggestion !== null,
    'suggest が結果を返さない（未実装の可能性）',
  )
  assert(
    Array.isArray(suggestion.candidates) &&
      Number.isInteger(suggestion.selected) &&
      typeof suggestion.status === 'string',
    `suggest の結果が DateSuggestion の形でない: ${JSON.stringify(suggestion)}`,
  )
}

function checkExpectationExpectation(suggestion: DateSuggestion, expectation: BenchExpectation): void {
  switch (expectation.kind) {
    case 'ok': {
      assert(
        suggestion.status === 'decided',
        `status が decided であるべき（期待 OK ${expectation.iso ?? ''}）だが、実際は ${suggestion.status}`,
      )
      assert(
        suggestion.candidates.length > 0,
        `候補が空（期待 OK ${expectation.iso ?? ''}）`,
      )
      const actual = suggestion.candidates[0]!.iso
      assert(
        actual === expectation.iso,
        `先頭の候補が ${expectation.iso ?? ''} であるべきだが、実際は ${actual}`,
      )
      assert(
        suggestion.selected === 0,
        `status=decided なら selected=0 であるべきだが、実際は ${suggestion.selected}`,
      )
      return
    }
    case 'ambiguous': {
      assert(
        suggestion.selected === -1,
        `AMBIGUOUS なのでどの候補も選ばないべき（selected=-1）だが、実際は selected=${suggestion.selected}`,
      )
      assert(
        suggestion.status !== 'decided',
        `AMBIGUOUS なのに status=decided で選んでいる`,
      )
      assert(
        suggestion.status !== 'empty',
        `空でない入力なのに status=empty を返した`,
      )
      if (suggestion.status === 'ambiguous') {
        assert(
          suggestion.candidates.length >= 2,
          `status=ambiguous なのに候補が ${suggestion.candidates.length} 件しかない`,
        )
      }
      return
    }
    case 'reject': {
      assert(
        suggestion.status === 'nonexistent',
        `存在しない日なので status=nonexistent であるべきだが、実際は ${suggestion.status}`,
      )
      assert(
        suggestion.candidates.length === 0,
        `存在しない日なので候補は空であるべきだが、実際は ${suggestion.candidates.length} 件`,
      )
      assert(
        suggestion.selected === -1,
        `存在しない日なので selected=-1 であるべきだが、実際は ${suggestion.selected}`,
      )
      return
    }
    case 'no-parse-or-suggest': {
      assert(
        suggestion.selected === -1,
        `NO_PARSE_OR_SUGGEST なので選ばないべき（selected=-1）だが、実際は selected=${suggestion.selected}`,
      )
      assert(
        suggestion.status === 'unreadable',
        `読めない入力なので status=unreadable であるべきだが、実際は ${suggestion.status}`,
      )
      assert(
        suggestion.candidates.every((candidate) => candidate.kind === 'fuzzy'),
        `近い候補以外の候補を出している: ${suggestion.candidates.map((candidate) => `${candidate.iso}(${candidate.kind})`).join(', ')}`,
      )
      return
    }
    case 'no-read': {
      assert(
        suggestion.status === 'unreadable' || suggestion.status === 'nonexistent',
        `D-128 では今は候補にしない。status は unreadable/nonexistent であるべきだが、実際は ${suggestion.status}`,
      )
      assert(
        suggestion.candidates.length === 0,
        `D-128 では候補にしない。候補が ${suggestion.candidates.length} 件出ている`,
      )
      assert(
        suggestion.selected === -1,
        `候補にしないので selected=-1 であるべきだが、実際は ${suggestion.selected}`,
      )
      return
    }
  }
}

export interface RunBenchCaseOptions {
  locale?: string
  policy: Policy
}

/** 1 件の bench 期待値を実行し、外れたら BenchExpectationError を投げる。 */
export async function runBenchCase(
  benchCase: BenchCase,
  target: AcceptanceTarget,
  options: RunBenchCaseOptions,
): Promise<DateSuggestion> {
  const context = {
    today: ACCEPTANCE_TODAY,
    base: benchCase.base,
    locale: options.locale ?? ACCEPTANCE_LOCALE,
    policy: options.policy,
  }
  let suggestion: DateSuggestion
  try {
    const pending: Awaitable<DateSuggestion> = target.suggest(benchCase.input, context)
    suggestion = await pending
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new BenchExpectationError(benchCase, `suggest が例外を投げた: ${detail}`)
  }
  try {
    validateSuggestion(suggestion)
    checkExpectationExpectation(suggestion, benchCase.expectation)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new BenchExpectationError(
      benchCase,
      `${detail}\n  実際: ${suggestion === undefined ? 'undefined' : summarizeSuggestion(suggestion)}`,
    )
  }
  return suggestion
}
