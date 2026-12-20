/**
 * 受け入れテストの台を自己テストするための参照 fixture。
 *
 * 実装（B1/B2）の代わりではなく、Gherkin の手順と bench 47 件の期待値を
 * 台が実行できることを確かめる。実装を差し込むときは plug.ts だけを差し替える。
 */
import type {
  DateCandidate,
  DateSuggestion,
  Policy,
} from '../../../packages/hizuke/src/types.js'
import * as calendar from '../../verification/oracle/calendar.js'
import type { Weekday as OracleWeekday } from '../../verification/oracle/calendar.js'
import { createNormalReader } from '../../verification/fixtures/readers.js'
import type {
  AcceptanceContext,
  AcceptanceFieldMode,
  AcceptanceFieldObservation,
  AcceptanceFieldPremise,
  AcceptanceFieldSession,
  AcceptanceFieldScene,
  AcceptanceTarget,
  Awaitable,
} from '../target.js'
import type { ReaderContext } from '../../verification/contracts.js'

const DAY_WORDS: Readonly<Record<string, number>> = {
  月: 1,
  火: 2,
  水: 3,
  木: 4,
  金: 5,
  土: 6,
  日: 7,
}

const KANJI_DIGITS: Readonly<Record<string, number>> = {
  〇: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
}

function toIsoWeekday(value: NonNullable<Policy['weekReckoning']>): OracleWeekday {
  if (value === 'pack' || value === 'iso') return 1
  return (DAY_WORDS[value] ?? 1) as OracleWeekday
}

function normalizeBasic(input: string): string {
  return input
    .trim()
    .replace(/[０-９]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) - 0xfee0))
    .replace(/／/g, '/')
    .replace(/－/g, '-')
}

function stripParticles(text: string): string {
  let result = text.trim()
  while (/(?:に|は|まで)$/.test(result)) {
    result = result.replace(/(?:に|は|まで)$/, '').trim()
  }
  return result
}

function parseKanjiNumber(text: string): number | null {
  if (text.length === 0) return null
  const units: Record<string, number> = { 十: 10, 百: 100, 千: 1000 }
  let total = 0
  let section = 0
  let digit: number | null = null
  for (const char of text) {
    if (char in KANJI_DIGITS) {
      digit = KANJI_DIGITS[char]!
      continue
    }
    const unit = units[char]
    if (unit === undefined) return null
    const coefficient = digit === null ? 1 : digit
    section += coefficient * unit
    digit = null
  }
  if (digit !== null) section += digit
  total += section
  return total > 0 ? total : null
}

function targetMonth(today: string, deltaMonths: number): { year: number; month: number } | null {
  const parsed = calendar.parseIso(today)
  if (parsed === null) return null
  const total = parsed.year * 12 + (parsed.month - 1) + deltaMonths
  return {
    year: Math.floor(total / 12),
    month: ((total % 12) + 12) % 12 + 1,
  }
}

function candidate(iso: string, label: string): DateCandidate {
  return { iso, kind: 'exact', label }
}

function decided(iso: string, label: string): DateSuggestion {
  return { status: 'decided', selected: 0, candidates: [candidate(iso, label)] }
}

function ambiguous(candidates: DateCandidate[]): DateSuggestion {
  if (candidates.length === 0) return { status: 'unreadable', selected: -1, candidates: [] }
  if (candidates.length === 1) return { ...decided(candidates[0]!.iso, candidates[0]!.label), candidates }
  return { status: 'ambiguous', selected: -1, candidates }
}

function monthDelta(word: string): number | null {
  if (word === '今月') return 0
  if (word === '来月') return 1
  if (word === '再来月') return 2
  return null
}

function extensionSuggest(text: string, context: AcceptanceContext): DateSuggestion | null {
  const monthDay = /^(今月|来月|再来月)(\d{1,2})日$/.exec(text)
  if (monthDay !== null) {
    const delta = monthDelta(monthDay[1]!)
    const day = Number(monthDay[2])
    if (delta === null || !Number.isInteger(day) || day < 1) return null
    const month = targetMonth(context.today, delta)
    if (month === null) return null
    if (day > calendar.daysInMonth(month.year, month.month)) {
      return { status: 'nonexistent', selected: -1, candidates: [] }
    }
    return decided(calendar.format(month.year, month.month, day), text)
  }

  const monthEnd = /^(今月末|来月末|再来月末|月末)$/.exec(text)
  if (monthEnd !== null) {
    const word = monthEnd[1]!
    const delta = word === '来月末' ? 1 : word === '再来月末' ? 2 : 0
    const month = targetMonth(context.today, delta)
    if (month === null) return null
    return decided(
      calendar.format(month.year, month.month, calendar.daysInMonth(month.year, month.month)),
      text,
    )
  }

  if (text === '今週末' || text === '週末') {
    const firstDay = toIsoWeekday(context.policy.weekReckoning ?? 'pack')
    const weekStart = calendar.startOfWeek(context.today, firstDay)
    const startWeekday = calendar.weekday(weekStart)
    const weekendDays =
      context.policy.weekend === undefined || context.policy.weekend === 'locale'
        ? [6, 7]
        : [...new Set(context.policy.weekend.map((day) => DAY_WORDS[day]!))].sort((a, b) => a - b)
    const candidates = weekendDays.map((weekday) => {
      const offset = (weekday - startWeekday + 7) % 7
      return candidate(calendar.addDays(weekStart, offset), `${text}（${weekday}）`)
    })
    return ambiguous(candidates)
  }

  if (text === '再来週') {
    const firstDay = toIsoWeekday(context.policy.weekReckoning ?? 'pack')
    const weekStart = calendar.startOfWeek(context.today, firstDay)
    const fromWeek = calendar.addDays(weekStart, 14)
    const fromToday = calendar.addDays(context.today, 14)
    const candidates =
      fromWeek === fromToday
        ? [candidate(fromWeek, '再来週の初日')]
        : [candidate(fromWeek, '再来週の初日'), candidate(fromToday, '14日後')]
    return ambiguous(candidates)
  }

  return null
}

function isFuzzySafeNoParse(suggestion: DateSuggestion): boolean {
  return (
    suggestion.selected === -1 &&
    suggestion.status === 'unreadable' &&
    suggestion.candidates.every((item) => item.kind === 'fuzzy')
  )
}

/** Gherkin と bench の値を通す参照 fixture（実装の代わりではない）。 */
export function createFixtureAcceptanceTarget(): AcceptanceTarget {
  const reader = createNormalReader()

  return {
    name: 'acceptance-fixture',
    suggest(input: string, context: AcceptanceContext): Awaitable<DateSuggestion> {
      const normalized = stripParticles(normalizeBasic(input))
      const kanjiOffset = /^([〇一二三四五六七八九十百千]+)(日|週間|か月|年)(後|前|遅れ|早め)$/.exec(
        normalized,
      )
      if (kanjiOffset !== null) {
        const amount = parseKanjiNumber(kanjiOffset[1]!)
        if (amount !== null) {
          const delegated = `${amount}${kanjiOffset[2]}${kanjiOffset[3]}`
          const readerContext: ReaderContext = { ...context, locale: context.locale }
          const delegatedResult = reader.suggest(delegated, readerContext)
          if (typeof delegatedResult === 'object' && delegatedResult !== null) return delegatedResult
          return { status: 'unreadable', selected: -1, candidates: [] }
        }
      }
      const extension = extensionSuggest(normalized, context)
      if (extension !== null) return extension
      const readerContext: ReaderContext = { ...context, locale: context.locale }
      const result = reader.suggest(input, readerContext)
      if (typeof result === 'object' && result !== null) return result
      return { status: 'unreadable', selected: -1, candidates: [] }
    },
    openField(premise: AcceptanceFieldPremise): AcceptanceFieldSession {
      return new FixtureFieldSession(premise)
    },
  }
}

class FixtureFieldSession implements AcceptanceFieldSession {
  private readonly scene: AcceptanceFieldScene
  private readonly mode: AcceptanceFieldMode
  private visible = false
  private focus = 'host'

  constructor(premise: AcceptanceFieldPremise) {
    this.scene = premise.scene
    this.mode = premise.mode
  }

  private openOnInput(): boolean {
    return this.mode === 'instant' || this.scene === 'table-cell'
  }

  focusField(): Awaitable<void> {
    this.focus = 'field'
    if (this.mode === 'instant') this.visible = true
  }

  tabIntoField(): Awaitable<void> {
    this.focus = 'field'
    if (this.mode === 'instant') this.visible = true
  }

  tabNext(): Awaitable<string> {
    this.visible = false
    this.focus = 'next-cell'
    return 'next-cell'
  }

  startTyping(): Awaitable<void> {
    this.focus = 'field'
    if (this.openOnInput()) this.visible = true
  }

  pressSpace(): Awaitable<void> {
    this.focus = 'field'
    if (this.openOnInput()) this.visible = true
  }

  observe(): Awaitable<AcceptanceFieldObservation> {
    return {
      candidateListVisible: this.visible,
      focus: this.focus,
    }
  }
}

/** 自己テスト用に、未実装の API を呼ぶと明確に落ちる target。 */
export function createUnimplementedAcceptanceTarget(): AcceptanceTarget {
  return {
    name: 'unimplemented',
    suggest(input: string): Awaitable<DateSuggestion> {
      throw new Error(`未実装: suggest(${JSON.stringify(input)}) がまだ実装に接続されていない`)
    },
    openField(premise: AcceptanceFieldPremise): AcceptanceFieldSession {
      throw new Error(`未実装: openField(${premise.scene}/${premise.mode}) がまだ実装に接続されていない`)
    },
  }
}

/** 自己テスト用: 常に空の候補を返す（黙って通さないことの確認）。 */
export function createEmptySuggestAcceptanceTarget(): AcceptanceTarget {
  const fixture = createFixtureAcceptanceTarget()
  return {
    name: 'empty-suggest',
    suggest(): Awaitable<DateSuggestion> {
      return { status: 'unreadable', selected: -1, candidates: [] }
    },
    openField: (premise) => fixture.openField(premise),
  }
}
