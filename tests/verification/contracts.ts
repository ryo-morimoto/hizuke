/**
 * hizuke core の実装非依存の契約スイート（VE-1b）。
 *
 * 性質は実装ではなく、data/decisions.yaml・data/policies.yaml・
 * tests/acceptance/features/ の仕様から導く。B1/B2 は実装を `ReaderUnderTest` に
 * 適合させて `runCoreContract(reader)` を呼ぶ。
 *
 * テスト名のタグ規約:
 *   [I-n] 不変条件（data/policies.yaml の invariants）
 *   [D-n] 決定（data/decisions.yaml）
 *   [policy:id] 人が決める点（data/policies.yaml の policies）
 *   [G-n] 評価で見つかった不足（data/review.yaml）
 * タグはテスト名に置き、tests/verification/traceability.ts が対応を集める。
 */
import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type {
  DateCandidate,
  DateSuggestion,
  Policy,
  ResolvedPolicy,
  Weekday,
} from '../../packages/hizuke/src/types.js'
import {
  BUSINESS_DEFAULTS,
  GENERAL_DEFAULTS,
  arbJapaneseInput,
  arbPolicy,
  arbSuggestContext,
  type SuggestContext,
  type TestPolicy,
} from './generators.js'
import * as calendar from './oracle/calendar.js'

export type Awaitable<T> = T | Promise<T>

/** 読み取りに渡す文脈。`today` と `base` は `YYYY-MM-DD`。 */
export interface ReaderContext {
  today: string
  base: string
  locale?: string
  policy: Policy
}

/**
 * 実装が満たすべき core の口。
 *
 * `suggest('', context)` は空の入力の決まった候補（policy `defaults`）を返す。
 * `resolvedPolicy` は option → locale → cldr → 既定の順で解決した実効値を返す。
 */
export interface ReaderUnderTest {
  suggest(input: string, context: ReaderContext): Awaitable<DateSuggestion>
  resolvedPolicy(context: ReaderContext): Awaitable<ResolvedPolicy>
}

export interface ContractCheckOptions {
  numRuns?: number
  seed?: number
}

export interface ContractCase {
  id: string
  title: string
  tags: readonly string[]
  check(reader: ReaderUnderTest, options?: ContractCheckOptions): Promise<void>
}

const DEFAULT_SEED = 20261220
const DEFAULT_NUM_RUNS = 60
const TODAY = '2026-12-17'
const JA_LOCALE = 'ja-JP'

const ISO_WEEKDAYS: readonly Weekday[] = [
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
  'sun',
]

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message)
}

function isoWeekday(value: number): Weekday {
  const day = ISO_WEEKDAYS[value - 1]
  if (day === undefined) throw new Error(`invalid ISO weekday: ${value}`)
  return day
}

/** VE-1a の TestPolicy（ISO 曜日の数値）を公開 API 型の Policy に写す。 */
export function toContractPolicy(policy: TestPolicy): Policy {
  return {
    weekStart:
      policy.weekStart === 'locale' || policy.weekStart === 'iso'
        ? policy.weekStart
        : isoWeekday(policy.weekStart),
    weekReckoning:
      policy.weekReckoning === 'pack' || policy.weekReckoning === 'iso'
        ? policy.weekReckoning
        : isoWeekday(policy.weekReckoning),
    weekend:
      policy.weekend === 'locale'
        ? 'locale'
        : policy.weekend.map((day) => isoWeekday(day)),
    calendar: policy.calendar,
    today: policy.today,
    yearWindow: policy.yearWindow,
    monthOverflow: policy.monthOverflow,
    yearOmitted: { ...policy.yearOmitted },
    bareNumber: [...policy.bareNumber],
    nextWeek: [...policy.nextWeek],
    nextWeekday: [...policy.nextWeekday],
    offsetAnchor: policy.offsetAnchor,
    defaults: [...policy.defaults],
    fuzzy: policy.fuzzy,
    resolverReasons: [...policy.resolverReasons],
  }
}

/** data/policies.yaml の一般の既定（option なし）。 */
export const GENERAL_POLICY: Policy = {
  weekStart: 'locale',
  weekReckoning: 'pack',
  weekend: 'locale',
  calendar: 'gregory',
  today: 'device',
  yearWindow: 'fixed:1900..2100',
  monthOverflow: 'clamp',
  yearOmitted: { order: 'next-first', select: 'none' },
  bareNumber: ['day-of-month', 'day-offset'],
  nextWeek: ['start-of-next-week', 'plus-7-days'],
  nextWeekday: ['weekday-of-next-week', 'coming-weekday'],
  offsetAnchor: 'shift:base,relative:both',
  defaults: [...GENERAL_DEFAULTS],
  fuzzy: 'on',
  resolverReasons: ['unreadable'],
}

/** data/policies.yaml の ja・業務の表が選んだ値。 */
export const BUSINESS_POLICY: Policy = {
  ...GENERAL_POLICY,
  weekReckoning: 'mon',
  yearOmitted: { order: 'next-first', select: 'first' },
  offsetAnchor: 'base',
  defaults: [...BUSINESS_DEFAULTS],
}

function withPolicy(overrides: Policy): Policy {
  return { ...GENERAL_POLICY, ...overrides }
}

function makeContext(
  today: string,
  base: string = today,
  policy: Policy = GENERAL_POLICY,
): ReaderContext {
  return { today, base, locale: JA_LOCALE, policy }
}

function fromGenerator(context: SuggestContext): ReaderContext {
  return {
    today: context.today,
    base: context.base,
    locale: JA_LOCALE,
    policy: toContractPolicy(context.policy),
  }
}

function runOptions(options?: ContractCheckOptions): { numRuns: number; seed: number } {
  return {
    numRuns: options?.numRuns ?? DEFAULT_NUM_RUNS,
    seed: options?.seed ?? DEFAULT_SEED,
  }
}

function yearInWindow(year: number, context: ReaderContext): boolean {
  const window = context.policy.yearWindow ?? 'fixed:1900..2100'
  if (window === 'fixed:1900..2100') return year >= 1900 && year <= 2100
  const todayYear = calendar.parseIso(context.today)?.year
  if (todayYear === undefined) return false
  return (
    year >= todayYear + window.relative.from &&
    year <= todayYear + window.relative.to
  )
}

function assertCandidateShape(
  candidate: DateCandidate,
  context: ReaderContext,
  where: string,
): void {
  assert(
    /^\d{4}-\d{2}-\d{2}$/.test(candidate.iso),
    `${where}: iso の形式が違う: ${candidate.iso}`,
  )
  const parsed = calendar.parseIso(candidate.iso)
  assert(parsed !== null, `${where}: 存在しない候補 iso: ${candidate.iso}`)
  assert(
    yearInWindow(parsed.year, context),
    `${where}: 年の範囲外の候補: ${candidate.iso}`,
  )
  assert(
    ['exact', 'fuzzy', 'model'].includes(candidate.kind),
    `${where}: 未知の候補 kind: ${candidate.kind}`,
  )
  assert(
    typeof candidate.label === 'string' && candidate.label.length > 0,
    `${where}: label が空`,
  )
  if (candidate.kind === 'model') {
    assert(
      candidate.source !== undefined && candidate.source.model.length > 0,
      `${where}: model 候補に source.model が無い`,
    )
  }
}

/** 全 property が共有する候補の形・選択中と status の整合（I-1/I-2/I-5 の土台）。 */
function assertSuggestionShape(
  suggestion: DateSuggestion,
  context: ReaderContext,
  where: string,
): void {
  assert(Array.isArray(suggestion.candidates), `${where}: candidates が配列でない`)
  const statuses = [
    'decided',
    'ambiguous',
    'unreadable',
    'nonexistent',
    'empty',
  ]
  assert(statuses.includes(suggestion.status), `${where}: 未知の status: ${suggestion.status}`)
  const count = suggestion.candidates.length
  const selected = suggestion.selected
  assert(
    Number.isInteger(selected) && selected >= -1 && selected < count,
    `${where}: selected が範囲外: ${selected} (候補 ${count})`,
  )
  if (suggestion.status === 'decided') {
    assert(selected === 0, `${where}: decided なのに selected=${selected}`)
    assert(count >= 1, `${where}: decided なのに候補が無い`)
  } else if (suggestion.status === 'ambiguous') {
    assert(selected === -1, `${where}: ambiguous なのに selected=${selected}`)
    assert(count >= 2, `${where}: ambiguous なのに候補が ${count} 件`)
  } else {
    assert(selected === -1, `${where}: ${suggestion.status} なのに selected=${selected}`)
  }
  if (suggestion.status === 'nonexistent') {
    assert(count === 0, `${where}: nonexistent なのに候補がある`)
  }
  const seen = new Set<string>()
  for (const [index, candidate] of suggestion.candidates.entries()) {
    assertCandidateShape(candidate, context, `${where} candidates[${index}]`)
    assert(!seen.has(candidate.iso), `${where}: 候補 iso が重複: ${candidate.iso}`)
    seen.add(candidate.iso)
    if (candidate.kind === 'model') {
      assert(
        selected !== index,
        `${where}: decision モデルの候補が選択中になっている（I-5）`,
      )
    }
  }
  if (suggestion.candidates.some((candidate) => candidate.kind === 'model')) {
    assert(
      suggestion.status === 'unreadable' || suggestion.status === 'ambiguous',
      `${where}: model 候補があるのに status=${suggestion.status}`,
    )
    assert(selected === -1, `${where}: model 候補があるのに selected=${selected}`)
  }
}

function isoList(suggestion: DateSuggestion): string[] {
  return suggestion.candidates.map((candidate) => candidate.iso)
}

function semanticSignature(suggestion: DateSuggestion): string {
  return JSON.stringify({
    status: suggestion.status,
    selected: suggestion.selected,
    candidates: suggestion.candidates.map((candidate) => ({
      iso: candidate.iso,
      kind: candidate.kind,
      note: candidate.note ?? null,
    })),
  })
}

function toFullWidth(text: string): string {
  return text
    .replace(/[0-9]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) + 0xfee0))
    .replace(/-/g, '－')
    .replace(/\//g, '／')
}

const shiftDayExpressions = [
  '今日',
  '明日',
  'あした',
  '明後日',
  'あさって',
  '昨日',
  'きのう',
  '一昨日',
  'おととい',
  '3日後',
  '4日遅れ',
  '2日前',
  '5日早め',
] as const

const shiftWeekExpressions = [
  '来週',
  '再来週',
  '先週',
  '来週の金曜',
  '次の金曜',
  '2週間後',
  '1週間前',
  '1か月後',
] as const

function buildCoreContractCases(reader: ReaderUnderTest): ContractCase[] {
  return [
    {
      id: 'I-7',
      title: '[I-7] 同じ入力と文脈なら同じ結果を返す',
      tags: ['[I-7]'],
      async check(_reader, options) {
        const { numRuns, seed } = runOptions(options)
        const context = makeContext(TODAY)
        expect(await reader.suggest('明日', context)).toEqual(
          await reader.suggest('明日', context),
        )
        expect(await reader.resolvedPolicy(context)).toEqual(
          await reader.resolvedPolicy(context),
        )
        await fc.assert(
          fc.property(
            fc.tuple(arbJapaneseInput, arbSuggestContext),
            async ([input, generated]) => {
              const ctx = fromGenerator(generated)
              const first = await reader.suggest(input, ctx)
              const second = await reader.suggest(input, ctx)
              expect(second).toEqual(first)
              const policyFirst = await reader.resolvedPolicy(ctx)
              const policySecond = await reader.resolvedPolicy(ctx)
              expect(policySecond).toEqual(policyFirst)
            },
          ),
          { numRuns, seed },
        )
      },
    },
    {
      id: 'I-1',
      title:
        '[I-1] 存在しない日付は nonexistent で候補なし・補正しない [D-026] [D-093] [policy:year-window] [G-16]',
      tags: ['[I-1]', '[D-026]', '[D-093]', '[policy:year-window]', '[G-16]'],
      async check(_reader, options) {
        const { numRuns, seed } = runOptions(options)
        const context = makeContext(TODAY)
        const nonexistent = [
          '2月30日',
          '2/30',
          '2026-02-30',
          '12月32日',
          '13月1日',
          '2026年2月29日',
          '2100年2月29日',
        ]
        for (const input of nonexistent) {
          const result = await reader.suggest(input, context)
          assert(
            result.status === 'nonexistent',
            `${input}: status が nonexistent でない: ${result.status}`,
          )
          assert(result.candidates.length === 0, `${input}: 候補が残っている`)
          assert(result.selected === -1, `${input}: selected が -1 でない`)
        }
        for (const input of ['1899-12-31', '2101-01-01']) {
          const result = await reader.suggest(input, context)
          assert(
            result.status === 'nonexistent' &&
              result.candidates.length === 0 &&
              result.selected === -1,
            `${input}: 年の範囲外を候補にした: ${JSON.stringify(result)}`,
          )
        }
        await fc.assert(
          fc.property(
            fc.tuple(arbJapaneseInput, arbSuggestContext),
            async ([input, generated]) => {
              const ctx = fromGenerator(generated)
              const result = await reader.suggest(input, ctx)
              assertSuggestionShape(result, ctx, `I-1 input=${JSON.stringify(input)}`)
            },
          ),
          { numRuns, seed },
        )
      },
    },
    {
      id: 'I-2',
      title:
        '[I-2] 曖昧・近い候補・既定候補は選択中にしない [D-040] [D-041] [G-14]',
      tags: ['[I-2]', '[D-040]', '[D-041]', '[G-14]'],
      async check(_reader, options) {
        const { numRuns, seed } = runOptions(options)
        const context = makeContext(TODAY)
        for (const input of ['12', '来週', '次の金曜']) {
          const result = await reader.suggest(input, context)
          assert(
            result.status === 'ambiguous',
            `${input}: status が ambiguous でない: ${result.status}`,
          )
          assert(result.selected === -1, `${input}: 曖昧なのに選択中がある`)
          assert(result.candidates.length >= 2, `${input}: 候補が 2 件未満`)
          assertSuggestionShape(result, context, `I-2 ${input}`)
        }
        const empty = await reader.suggest('', context)
        assert(empty.status === 'empty', `空入力の status が empty でない: ${empty.status}`)
        assert(empty.selected === -1, '既定候補が選択中になっている')
        assert(empty.candidates.length > 0, '既定候補が無い')
        assertSuggestionShape(empty, context, 'I-2 空入力')

        const near = await reader.suggest('3にちご', context)
        assert(near.status === 'unreadable', `近い候補の status が unreadable でない: ${near.status}`)
        assert(near.selected === -1, '近い候補が選択中になっている')
        assert(near.candidates.length > 0, '近い候補が無い')
        assertSuggestionShape(near, context, 'I-2 近い候補')

        await fc.assert(
          fc.property(
            fc.tuple(arbJapaneseInput, arbSuggestContext),
            async ([input, generated]) => {
              const ctx = fromGenerator(generated)
              const result = await reader.suggest(input, ctx)
              assertSuggestionShape(result, ctx, `I-2 input=${JSON.stringify(input)}`)
            },
          ),
          { numRuns, seed },
        )
      },
    },
    {
      id: 'I-3',
      title: '[I-3] 近い候補は数字を変えない [D-032] [policy:fuzzy]',
      tags: ['[I-3]', '[D-032]', '[policy:fuzzy]'],
      async check(_reader, options) {
        const { numRuns, seed } = runOptions(options)
        const context = makeContext(TODAY)
        await fc.assert(
          fc.property(fc.integer({ min: 1, max: 31 }), async (amount) => {
            for (const input of [`${amount}にちご`, `${toFullWidth(String(amount))}にちご`]) {
              const result = await reader.suggest(input, context)
              assert(
                result.status === 'unreadable',
                `${input}: status が unreadable でない: ${result.status}`,
              )
              assert(result.selected === -1, `${input}: 近い候補が選択中`)
              assert(result.candidates.length === 1, `${input}: 近い候補が 1 件でない`)
              const candidate = result.candidates[0]!
              assert(candidate.kind === 'fuzzy', `${input}: kind が fuzzy でない`)
              const expected = calendar.addDays(context.today, amount)
              assert(
                candidate.iso === expected,
                `${input}: 数字を直した候補 ${candidate.iso}（期待 ${expected}）`,
              )
              assert(
                candidate.label.includes(String(amount)),
                `${input}: label の数字が変わった: ${candidate.label}`,
              )
              assertSuggestionShape(result, context, `I-3 ${input}`)
            }
          }),
          { numRuns, seed },
        )
        const three = await reader.suggest('3にちご', context)
        assert(
          three.candidates.length === 1 &&
            three.candidates[0]!.iso === '2026-12-20',
          `3にちご が 4 日後になっている: ${JSON.stringify(three)}`,
        )
      },
    },
    {
      id: 'I-4',
      title:
        '[I-4] 月末に寄せた候補は印を出し、clamp と reject で変わる [D-025] [policy:month-overflow]',
      tags: ['[I-4]', '[D-025]', '[policy:month-overflow]'],
      async check(_reader, options) {
        const { numRuns, seed } = runOptions(options)
        const cases = [
          { base: '2026-01-31', input: '1か月後', target: '2026-02-28' },
          { base: '2024-01-31', input: '1か月後', target: '2024-02-29' },
          { base: '2026-03-31', input: '1か月後', target: '2026-04-30' },
          { base: '2026-05-31', input: '1か月後', target: '2026-06-30' },
        ]
        for (const { base, input, target } of cases) {
          const clampContext = makeContext(base, base, withPolicy({ monthOverflow: 'clamp' }))
          const clampResult = await reader.suggest(input, clampContext)
          assert(
            clampResult.status === 'decided' && clampResult.selected === 0,
            `${base} ${input}: clamp が decided でない`,
          )
          const clamped = clampResult.candidates[0]!
          assert(clamped.iso === target, `${base} ${input}: 月末 ${target} に寄せていない`)
          assert(
            typeof clamped.note === 'string' && clamped.note.length > 0,
            `${base} ${input}: 寄せた note が無い`,
          )
          assertSuggestionShape(clampResult, clampContext, `I-4 clamp ${base}`)

          const rejectContext = makeContext(base, base, withPolicy({ monthOverflow: 'reject' }))
          const rejectResult = await reader.suggest(input, rejectContext)
          assert(
            rejectResult.status === 'nonexistent',
            `${base} ${input}: reject が nonexistent でない: ${rejectResult.status}`,
          )
          assert(rejectResult.candidates.length === 0, `${base} ${input}: reject が候補を返した`)
          assert(rejectResult.selected === -1, `${base} ${input}: reject の selected が -1 でない`)
        }
        await fc.assert(
          fc.property(fc.constantFrom(...cases), async ({ base, input, target }) => {
            const context = makeContext(base, base, withPolicy({ monthOverflow: 'clamp' }))
            const result = await reader.suggest(input, context)
            assert(isoList(result).includes(target), `${base}: 月末 ${target} が無い`)
            const found = result.candidates.find((candidate) => candidate.iso === target)!
            assert(Boolean(found.note), `${base}: note が無い`)
          }),
          { numRuns, seed },
        )
      },
    },
    {
      id: 'D-104',
      title:
        '[D-104] 年を省いた月日は一般既定で選ばず、業務表は先頭を選ぶ [policy:year-omitted]',
      tags: ['[D-104]', '[policy:year-omitted]'],
      async check() {
        const context = makeContext(TODAY)
        const general = await reader.suggest('1/12', context)
        assert(general.status === 'ambiguous', `一般既定の status: ${general.status}`)
        assert(general.selected === -1, '一般既定で選択中がある')
        expect(isoList(general)).toEqual(['2027-01-12', '2026-01-12'])
        assertSuggestionShape(general, context, 'D-104 general')

        const business = await reader.suggest(
          '1/12',
          makeContext(TODAY, TODAY, BUSINESS_POLICY),
        )
        assert(business.status === 'decided', `業務表の status: ${business.status}`)
        assert(business.selected === 0, '業務表で先頭が選択中でない')
        expect(isoList(business)).toEqual(['2027-01-12', '2026-01-12'])
        expect(business.candidates).toEqual(general.candidates)

        const thisYearFirst = await reader.suggest(
          '1/12',
          makeContext(
            TODAY,
            TODAY,
            withPolicy({ yearOmitted: { order: 'this-year-first', select: 'none' } }),
          ),
        )
        expect(isoList(thisYearFirst)).toEqual(['2026-01-12', '2027-01-12'])
        assert(thisYearFirst.selected === -1, 'this-year-first/none で選択中がある')

        const selectFirst = await reader.suggest(
          '1/12',
          makeContext(
            TODAY,
            TODAY,
            withPolicy({ yearOmitted: { order: 'this-year-first', select: 'first' } }),
          ),
        )
        expect(isoList(selectFirst)).toEqual(isoList(thisYearFirst))
        assert(selectFirst.status === 'decided' && selectFirst.selected === 0, 'select:first が先頭を選ばない')
      },
    },
    {
      id: 'D-105',
      title:
        '[D-105] 数字だけは次に来るその日と N 日後の両方を出し、policy の並びで変わる [policy:bare-number]',
      tags: ['[D-105]', '[policy:bare-number]'],
      async check() {
        const context = makeContext(TODAY)
        const general = await reader.suggest('12', context)
        assert(general.status === 'ambiguous', `一般既定の status: ${general.status}`)
        assert(general.selected === -1, '一般既定の数字だけが選択中')
        expect(isoList(general)).toEqual(['2027-01-12', '2026-12-29'])
        assertSuggestionShape(general, context, 'D-105 general')

        const business = await reader.suggest(
          '12',
          makeContext(TODAY, TODAY, BUSINESS_POLICY),
        )
        expect(isoList(business)).toEqual(isoList(general))
        assert(business.selected === -1, '業務表の数字だけが選択中')

        const reversed = await reader.suggest(
          '12',
          makeContext(
            TODAY,
            TODAY,
            withPolicy({ bareNumber: ['day-offset', 'day-of-month'] }),
          ),
        )
        expect(isoList(reversed)).toEqual(['2026-12-29', '2027-01-12'])
        assert(reversed.status === 'ambiguous' && reversed.selected === -1, '逆順の読みが曖昧でない')

        const off = await reader.suggest(
          '12',
          makeContext(TODAY, TODAY, withPolicy({ bareNumber: [] })),
        )
        assert(
          off.status === 'unreadable' &&
            off.candidates.length === 0 &&
            off.selected === -1,
          `readings:[] が読めてしまう: ${JSON.stringify(off)}`,
        )
      },
    },
    {
      id: 'D-107',
      title:
        '[D-107] 後・前は一般既定で両方、業務表は設定日からだけ [policy:offset-anchor]',
      tags: ['[D-107]', '[policy:offset-anchor]'],
      async check() {
        const today = '2026-12-17'
        const base = '2026-12-15'
        const generalContext = makeContext(today, base)
        const businessContext = makeContext(today, base, BUSINESS_POLICY)

        const generalAfter = await reader.suggest('4日後', generalContext)
        assert(
          generalAfter.status === 'ambiguous' && generalAfter.selected === -1,
          '一般既定の 4日後 が曖昧でない',
        )
        expect(isoList(generalAfter)).toEqual(['2026-12-19', '2026-12-21'])

        const businessAfter = await reader.suggest('4日後', businessContext)
        assert(
          businessAfter.status === 'decided' && businessAfter.selected === 0,
          '業務表の 4日後 が decided でない',
        )
        expect(isoList(businessAfter)).toEqual(['2026-12-19'])

        for (const [label, context] of [
          ['general', generalContext],
          ['business', businessContext],
        ] as const) {
          const shifted = await reader.suggest('4日遅れ', context)
          assert(
            shifted.status === 'decided' && shifted.selected === 0,
            `${label} の 4日遅れ が decided でない`,
          )
          expect(isoList(shifted)).toEqual(['2026-12-19'])
        }

        const todayOnly = await reader.suggest(
          '4日後',
          makeContext(today, base, withPolicy({ offsetAnchor: 'today' })),
        )
        expect(isoList(todayOnly)).toEqual(['2026-12-21'])
        assert(todayOnly.selected === 0, 'anchor:today が decided でない')
      },
    },
    {
      id: 'D-106',
      title: '[D-106] 決まった候補は policy の並びで変わる [policy:defaults]',
      tags: ['[D-106]', '[policy:defaults]'],
      async check() {
        const context = makeContext(TODAY)
        const general = await reader.suggest('', context)
        assert(general.status === 'empty', `一般既定の空入力 status: ${general.status}`)
        assert(general.selected === -1, '一般既定の決まった候補が選択中')
        expect(isoList(general)).toEqual([
          '2026-12-17',
          '2026-12-18',
          '2026-12-21',
          '2026-12-24',
        ])
        assertSuggestionShape(general, context, 'D-106 general')

        const business = await reader.suggest(
          '',
          makeContext(TODAY, TODAY, BUSINESS_POLICY),
        )
        assert(business.status === 'empty' && business.selected === -1, '業務表の決まった候補が選択中')
        expect(isoList(business)).toEqual([
          '2026-12-17',
          '2026-12-18',
          '2026-12-19',
          '2026-12-21',
          '2026-12-24',
          '2026-12-31',
        ])
        assertSuggestionShape(business, makeContext(TODAY, TODAY, BUSINESS_POLICY), 'D-106 business')
      },
    },
    {
      id: 'D-023',
      title:
        '[D-023] 来週は翌週の初日と 7 日後を並べ、選ばない [policy:next-week]',
      tags: ['[D-023]', '[policy:next-week]'],
      async check() {
        const context = makeContext(TODAY)
        const result = await reader.suggest('来週', context)
        assert(result.status === 'ambiguous' && result.selected === -1, '来週 が曖昧でない')
        expect(isoList(result)).toEqual(['2026-12-21', '2026-12-24'])
        assertSuggestionShape(result, context, 'D-023')

        const reversed = await reader.suggest(
          '来週',
          makeContext(
            TODAY,
            TODAY,
            withPolicy({ nextWeek: ['plus-7-days', 'start-of-next-week'] }),
          ),
        )
        expect(isoList(reversed)).toEqual(['2026-12-24', '2026-12-21'])

        const off = await reader.suggest(
          '来週',
          makeContext(TODAY, TODAY, withPolicy({ nextWeek: [] })),
        )
        assert(
          off.status === 'unreadable' && off.candidates.length === 0,
          `next-week:[] が読めてしまう: ${JSON.stringify(off)}`,
        )
      },
    },
    {
      id: 'D-024',
      title:
        '[D-024] 次の金曜は翌週の金曜と次に来る金曜を並べ、選ばない [policy:next-weekday]',
      tags: ['[D-024]', '[policy:next-weekday]'],
      async check() {
        const context = makeContext(TODAY)
        const result = await reader.suggest('次の金曜', context)
        assert(result.status === 'ambiguous' && result.selected === -1, '次の金曜 が曖昧でない')
        expect(isoList(result)).toEqual(['2026-12-25', '2026-12-18'])
        assertSuggestionShape(result, context, 'D-024')

        const reversed = await reader.suggest(
          '次の金曜',
          makeContext(
            TODAY,
            TODAY,
            withPolicy({ nextWeekday: ['coming-weekday', 'weekday-of-next-week'] }),
          ),
        )
        expect(isoList(reversed)).toEqual(['2026-12-18', '2026-12-25'])

        const off = await reader.suggest(
          '次の金曜',
          makeContext(TODAY, TODAY, withPolicy({ nextWeekday: [] })),
        )
        assert(
          off.status === 'unreadable' && off.candidates.length === 0,
          `next-weekday:[] が読めてしまう: ${JSON.stringify(off)}`,
        )
      },
    },
    {
      id: 'I-5',
      title: '[I-5] decision モデルの候補は足すだけで選択中にしない',
      tags: ['[I-5]'],
      async check(_reader, options) {
        const { numRuns, seed } = runOptions(options)
        await fc.assert(
          fc.property(
            fc.tuple(arbJapaneseInput, arbSuggestContext),
            async ([input, generated]) => {
              const ctx = fromGenerator(generated)
              const result = await reader.suggest(input, ctx)
              for (const [index, candidate] of result.candidates.entries()) {
                if (candidate.kind === 'model') {
                  assert(result.selected !== index, `${input}: model 候補が選択中`)
                }
              }
            },
          ),
          { numRuns, seed },
        )
      },
    },
    {
      id: 'I-6',
      title: '[I-6] 読み取りと policy 解決はネットワークを呼ばない',
      tags: ['[I-6]'],
      async check(_reader, options) {
        const { numRuns, seed } = runOptions(options)
        const originalFetch = globalThis.fetch
        let calls = 0
        globalThis.fetch = (async () => {
          calls += 1
          throw new Error('contract: network is not allowed (I-6)')
        }) as typeof fetch
        try {
          await reader.suggest('明日', makeContext(TODAY))
          await reader.resolvedPolicy(makeContext(TODAY))
          await fc.assert(
            fc.property(
              fc.tuple(arbJapaneseInput, arbSuggestContext),
              async ([input, generated]) => {
                const ctx = fromGenerator(generated)
                await reader.suggest(input, ctx)
                await reader.resolvedPolicy(ctx)
              },
            ),
            { numRuns, seed },
          )
          assert(calls === 0, `I-6: fetch を ${calls} 回呼んだ`)
        } finally {
          globalThis.fetch = originalFetch
        }
      },
    },
    {
      id: 'metamorphic-equivalence',
      title:
        '全角/半角・空白・助詞で同じ候補を返す（メタモルフィック同値）',
      tags: [],
      async check(_reader, options) {
        const { numRuns, seed } = runOptions(options)
        const context = makeContext(TODAY)
        await fc.assert(
          fc.property(arbJapaneseInput, async (input) => {
            const base = semanticSignature(await reader.suggest(input, context))
            for (const variant of [
              toFullWidth(input),
              `  ${input}`,
              `${input}\u3000`,
              `\u3000 ${input}  `,
            ]) {
              const result = await reader.suggest(variant, context)
              expect(
                semanticSignature(result),
                `同値な入力 ${JSON.stringify(variant)} の結果が違う`,
              ).toBe(base)
            }
          }),
          { numRuns, seed },
        )

        const pairs: readonly (readonly [string, string])[] = [
          ['明日', '明日に'],
          ['明日', '明日は'],
          ['3日後', '3日後に'],
          ['3日後', '3日後まで'],
          ['来週', '来週に'],
          ['来週の金曜', '来週の金曜に'],
          ['1/12', '1/12に'],
        ]
        for (const [plain, withParticle] of pairs) {
          const a = semanticSignature(await reader.suggest(plain, context))
          const b = semanticSignature(await reader.suggest(withParticle, context))
          expect(b, `助詞つき ${withParticle} が ${plain} と同値でない`).toBe(a)
        }
      },
    },
    {
      id: 'metamorphic-shift',
      title:
        '今日・基準日を +k 日ずらすと、日・週・曜日の相対表現も +k 日ずれる',
      tags: [],
      async check(_reader) {
        const baseContext = makeContext('2026-12-17', '2026-12-15')

        const checkShift = async (
          expressions: readonly string[],
          shift: number,
        ): Promise<void> => {
          const shiftedContext = makeContext(
            calendar.addDays(baseContext.today, shift),
            calendar.addDays(baseContext.base, shift),
          )
          for (const expression of expressions) {
            const before = await reader.suggest(expression, baseContext)
            const after = await reader.suggest(expression, shiftedContext)
            expect(after.status, `${expression} (+${shift}日) の status`).toBe(
              before.status,
            )
            expect(after.selected, `${expression} (+${shift}日) の selected`).toBe(
              before.selected,
            )
            expect(
              isoList(after),
              `${expression} (+${shift}日) の候補が +${shift} 日ずれない`,
            ).toEqual(
              isoList(before).map((iso) => calendar.addDays(iso, shift)),
            )
          }
        }

        await checkShift(shiftDayExpressions, 5)
        await checkShift(shiftWeekExpressions, 7)
      },
    },
    {
      id: 'resolved-policy',
      title:
        '解決した policy は実効値と明示 option を返す [policy:week-start] [policy:week-reckoning] [policy:weekend] [policy:calendar] [policy:today] [policy:resolver-reasons]',
      tags: [
        '[policy:week-start]',
        '[policy:week-reckoning]',
        '[policy:weekend]',
        '[policy:calendar]',
        '[policy:today]',
        '[policy:resolver-reasons]',
      ],
      async check(_reader, options) {
        const { numRuns, seed } = runOptions(options)
        const emptyPolicy = {}
        const baseContext = makeContext(TODAY, TODAY, emptyPolicy)
        const resolved = await reader.resolvedPolicy(baseContext)
        const keys: (keyof ResolvedPolicy)[] = [
          'weekStart',
          'weekReckoning',
          'weekend',
          'calendar',
          'today',
          'yearWindow',
          'monthOverflow',
          'yearOmitted',
          'bareNumber',
          'nextWeek',
          'nextWeekday',
          'offsetAnchor',
          'defaults',
          'fuzzy',
          'resolverReasons',
        ]
        for (const key of keys) {
          assert(resolved[key] !== undefined, `resolvedPolicy.${key} が undefined`)
        }
        assert(
          resolved.weekStart !== 'locale' && resolved.weekStart !== 'iso',
          `weekStart が実効値でない: ${resolved.weekStart}`,
        )
        assert(
          resolved.weekReckoning !== 'pack' && resolved.weekReckoning !== 'iso',
          `weekReckoning が実効値でない: ${resolved.weekReckoning}`,
        )
        assert(Array.isArray(resolved.weekend), 'weekend が実効値の配列でない')
        expect(resolved.calendar).toBe('gregory')
        expect(resolved.today).toBe('device')
        expect(resolved.yearWindow).toBe('fixed:1900..2100')
        expect(resolved.monthOverflow).toBe('clamp')
        expect(resolved.yearOmitted).toEqual({ order: 'next-first', select: 'none' })
        expect(resolved.bareNumber).toEqual(['day-of-month', 'day-offset'])
        expect(resolved.nextWeek).toEqual(['start-of-next-week', 'plus-7-days'])
        expect(resolved.nextWeekday).toEqual(['weekday-of-next-week', 'coming-weekday'])
        expect(resolved.offsetAnchor).toBe('shift:base,relative:both')
        expect(resolved.defaults).toEqual([...GENERAL_DEFAULTS])
        expect(resolved.fuzzy).toBe('on')
        expect(resolved.resolverReasons).toEqual(['unreadable'])

        const explicitPolicy: Policy = {
          weekStart: 'iso',
          weekReckoning: 'sat',
          weekend: ['fri', 'sat'],
          calendar: 'locale',
          today: { date: '2026-12-20' },
          yearWindow: { relative: { from: -5, to: 5 } },
          monthOverflow: 'reject',
          yearOmitted: { order: 'this-year-first', select: 'first' },
          bareNumber: ['day-offset'],
          nextWeek: ['plus-7-days'],
          nextWeekday: ['coming-weekday'],
          offsetAnchor: 'today',
          defaults: ['today'],
          fuzzy: 'off',
          resolverReasons: ['unreadable', 'ambiguous'],
        }
        const explicitContext = makeContext(TODAY, TODAY, explicitPolicy)
        const explicitBefore = JSON.stringify(explicitPolicy)
        const explicit = await reader.resolvedPolicy(explicitContext)
        expect(JSON.stringify(explicitPolicy), 'resolvedPolicy が入力 policy を変えた').toBe(
          explicitBefore,
        )
        expect(explicit.weekStart).toBe('mon')
        expect(explicit.weekReckoning).toBe('sat')
        expect(explicit.weekend).toEqual(['fri', 'sat'])
        expect(explicit.today).toEqual({ date: '2026-12-20' })
        expect(explicit.yearWindow).toEqual({ relative: { from: -5, to: 5 } })
        expect(explicit.monthOverflow).toBe('reject')
        expect(explicit.yearOmitted).toEqual({ order: 'this-year-first', select: 'first' })
        expect(explicit.bareNumber).toEqual(['day-offset'])
        expect(explicit.nextWeek).toEqual(['plus-7-days'])
        expect(explicit.nextWeekday).toEqual(['coming-weekday'])
        expect(explicit.offsetAnchor).toBe('today')
        expect(explicit.defaults).toEqual(['today'])
        expect(explicit.fuzzy).toBe('off')
        expect(explicit.resolverReasons).toEqual(['unreadable', 'ambiguous'])
        expect(explicit.monthOverflow).not.toBe(resolved.monthOverflow)
        expect(explicit.fuzzy).not.toBe(resolved.fuzzy)
        expect(explicit.weekStart).not.toBe(resolved.weekStart)

        await fc.assert(
          fc.property(arbPolicy, async (testPolicy) => {
            const mapped = toContractPolicy(testPolicy)
            const ctx = makeContext(TODAY, TODAY, mapped)
            const result = await reader.resolvedPolicy(ctx)
            for (const key of keys) {
              assert(result[key] !== undefined, `生成 policy の ${key} が undefined`)
            }
            const direct: (keyof Policy)[] = [
              'monthOverflow',
              'bareNumber',
              'nextWeek',
              'nextWeekday',
              'defaults',
              'fuzzy',
              'resolverReasons',
              'yearWindow',
            ]
            for (const key of direct) {
              expect(result[key]).toEqual(mapped[key])
            }
          }),
          { numRuns, seed },
        )
      },
    },
  ]
}

export function createCoreContractCases(reader: ReaderUnderTest): ContractCase[] {
  return buildCoreContractCases(reader)
}

/** Vitest に core 契約のテストを登録する。B1/B2 の実装テストから 1 回呼ぶ。 */
export function runCoreContract(reader: ReaderUnderTest): void {
  const cases = createCoreContractCases(reader)
  describe('hizuke core contract', () => {
    for (const contractCase of cases) {
      it(contractCase.title, async () => {
        await contractCase.check(reader)
      })
    }
  })
}
