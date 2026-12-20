/**
 * 契約スイートの自己テスト用の fake reader。
 *
 * 実装（B1/B2）ではなく、契約の性質が通る形と、わざと壊したときに
 * 対応する性質が落ちることを確かめるための最小の参照実装。
 */
import type {
  DateCandidate,
  DateSuggestion,
  Policy,
  ResolvedPolicy,
  Weekday,
} from '../../../packages/hizuke/src/types.js'
import type { ReaderContext, ReaderUnderTest } from '../contracts.js'
import * as calendar from '../oracle/calendar.js'

type OracleWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7

const WEEKDAY_TO_NUMBER: Record<Weekday, OracleWeekday> = {
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
  sun: 7,
}

const KANJI_WEEKDAYS: Record<string, number> = {
  月: 1,
  火: 2,
  水: 3,
  木: 4,
  金: 5,
  土: 6,
  日: 7,
}

function weekReckoningNumber(value: ResolvedPolicy['weekReckoning']): OracleWeekday {
  if (value in WEEKDAY_TO_NUMBER) return WEEKDAY_TO_NUMBER[value as Weekday]
  return 1
}

function resolveWeekStart(value: Policy['weekStart'], locale: string): Weekday {
  if (value === undefined || value === 'locale') {
    return locale.startsWith('en-GB') ? 'mon' : 'sun'
  }
  if (value === 'iso') return 'mon'
  return value
}

function resolveWeekReckoning(
  value: Policy['weekReckoning'],
  weekStart: Weekday,
): Weekday {
  if (value === undefined || value === 'pack') return 'mon'
  if (value === 'iso') return 'mon'
  return value
}

function cloneYearWindow(
  value: Policy['yearWindow'],
): NonNullable<ResolvedPolicy['yearWindow']> {
  if (value === undefined) return 'fixed:1900..2100'
  if (value === 'fixed:1900..2100') return value
  return { relative: { ...value.relative } }
}

function resolvePolicy(context: ReaderContext): ResolvedPolicy {
  const policy = context.policy
  const locale = context.locale ?? 'ja-JP'
  const weekStart = resolveWeekStart(policy.weekStart, locale)
  const weekReckoning = resolveWeekReckoning(policy.weekReckoning, weekStart)
  const today: ResolvedPolicy['today'] =
    policy.today === undefined
      ? 'device'
      : typeof policy.today === 'object'
        ? { ...policy.today }
        : policy.today
  return {
    weekStart,
    weekReckoning,
    weekend:
      policy.weekend === undefined || policy.weekend === 'locale'
        ? ['sat', 'sun']
        : [...policy.weekend],
    calendar:
      policy.calendar === undefined || policy.calendar === 'locale'
        ? 'gregory'
        : policy.calendar,
    today,
    yearWindow: cloneYearWindow(policy.yearWindow),
    monthOverflow: policy.monthOverflow ?? 'clamp',
    yearOmitted: policy.yearOmitted
      ? { ...policy.yearOmitted }
      : { order: 'next-first', select: 'none' },
    bareNumber:
      policy.bareNumber === undefined
        ? ['day-of-month', 'day-offset']
        : [...policy.bareNumber],
    nextWeek:
      policy.nextWeek === undefined
        ? ['start-of-next-week', 'plus-7-days']
        : [...policy.nextWeek],
    nextWeekday:
      policy.nextWeekday === undefined
        ? ['weekday-of-next-week', 'coming-weekday']
        : [...policy.nextWeekday],
    offsetAnchor: policy.offsetAnchor ?? 'shift:base,relative:both',
    defaults:
      policy.defaults === undefined
        ? ['today', 'offset:+1d', 'start-of-next-week', 'offset:+7d']
        : [...policy.defaults],
    fuzzy: policy.fuzzy ?? 'on',
    resolverReasons:
      policy.resolverReasons === undefined
        ? ['unreadable']
        : [...policy.resolverReasons],
  }
}

function normalizeInput(input: string): string {
  let text = input.trim()
  text = text.replace(/[０-９]/g, (digit) =>
    String.fromCharCode(digit.charCodeAt(0) - 0xfee0),
  )
  text = text.replace(/／/g, '/').replace(/－/g, '-')
  text = text.trim()
  while (/(?:に|は|まで)$/.test(text)) {
    text = text.replace(/(?:に|は|まで)$/, '').trim()
  }
  return text
}

function inYearWindow(iso: string, resolved: ResolvedPolicy, today: string): boolean {
  const parts = calendar.parseIso(iso)
  if (parts === null) return false
  const window = resolved.yearWindow
  if (window === 'fixed:1900..2100') {
    return parts.year >= 1900 && parts.year <= 2100
  }
  const todayYear = calendar.parseIso(today)?.year
  if (todayYear === undefined) return false
  return (
    parts.year >= todayYear + window.relative.from &&
    parts.year <= todayYear + window.relative.to
  )
}

function candidate(
  iso: string,
  kind: DateCandidate['kind'],
  label: string,
  note?: string,
): DateCandidate {
  return note === undefined ? { iso, kind, label } : { iso, kind, label, note }
}

function suggestion(
  status: DateSuggestion['status'],
  candidates: DateCandidate[],
  selected = -1,
): DateSuggestion {
  return { candidates, selected, status }
}

function dedupe(candidates: DateCandidate[]): DateCandidate[] {
  const seen = new Set<string>()
  const result: DateCandidate[] = []
  for (const item of candidates) {
    if (seen.has(item.iso)) continue
    seen.add(item.iso)
    result.push(item)
  }
  return result
}

function finish(
  readings: DateCandidate[],
  label: string,
  fallbackStatus: 'unreadable' | 'nonexistent' = 'unreadable',
): DateSuggestion {
  const candidates = dedupe(readings)
  if (candidates.length === 0) return suggestion(fallbackStatus, [])
  if (candidates.length === 1) return suggestion('decided', candidates, 0)
  return suggestion('ambiguous', candidates, -1)
}

function parseExactDate(
  year: number,
  month: number,
  day: number,
  label: string,
  resolved: ResolvedPolicy,
  today: string,
): DateSuggestion {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    !calendar.isValid(year, month, day)
  ) {
    return suggestion('nonexistent', [])
  }
  const iso = calendar.format(year, month, day)
  if (!inYearWindow(iso, resolved, today)) return suggestion('nonexistent', [])
  return suggestion('decided', [candidate(iso, 'exact', label)], 0)
}

function parseYearOmitted(
  month: number,
  day: number,
  label: string,
  resolved: ResolvedPolicy,
  today: string,
): DateSuggestion {
  if (
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > calendar.daysInMonth(2024, month)
  ) {
    return suggestion('nonexistent', [])
  }
  const todayParts = calendar.parseIso(today)
  if (todayParts === null) return suggestion('nonexistent', [])
  const currentYear = todayParts.year
  const thisYearIso = calendar.isValid(currentYear, month, day)
    ? calendar.format(currentYear, month, day)
    : null
  let comingYear = currentYear
  const limit = currentYear + 8
  let comingIso: string | null = null
  while (comingYear <= limit) {
    if (calendar.isValid(comingYear, month, day)) {
      const iso = calendar.format(comingYear, month, day)
      if (iso >= today) {
        comingIso = iso
        break
      }
    }
    comingYear += 1
  }
  if (comingIso === null) return suggestion('nonexistent', [])
  const thisYearCandidate =
    thisYearIso !== null && inYearWindow(thisYearIso, resolved, today)
      ? thisYearIso
      : null
  const comingCandidate = inYearWindow(comingIso, resolved, today) ? comingIso : null
  const ordered =
    resolved.yearOmitted.order === 'next-first'
      ? [comingCandidate, thisYearCandidate]
      : [thisYearCandidate, comingCandidate]
  const candidates = dedupe(
    ordered
      .filter((iso): iso is string => iso !== null)
      .map((iso) => candidate(iso, 'exact', label)),
  )
  if (candidates.length === 0) return suggestion('nonexistent', [])
  if (candidates.length === 1) return suggestion('decided', candidates, 0)
  if (resolved.yearOmitted.select === 'first') {
    return suggestion('decided', candidates, 0)
  }
  return suggestion('ambiguous', candidates, -1)
}

function nextDayOfMonth(
  amount: number,
  today: string,
  resolved: ResolvedPolicy,
): string | null {
  if (!Number.isInteger(amount) || amount < 1 || amount > 31) return null
  const parts = calendar.parseIso(today)
  if (parts === null) return null
  let year = parts.year
  let month = parts.month
  for (let step = 0; step < 48; step += 1) {
    if (amount <= calendar.daysInMonth(year, month)) {
      const iso = calendar.format(year, month, amount)
      if (iso >= today && inYearWindow(iso, resolved, today)) return iso
    }
    month += 1
    if (month > 12) {
      month = 1
      year += 1
    }
  }
  return null
}

function lastDayOfMonthOffset(today: string, offsetMonths: number): string | null {
  const parts = calendar.parseIso(today)
  if (parts === null) return null
  const totalMonths = parts.year * 12 + (parts.month - 1) + offsetMonths
  const year = Math.floor(totalMonths / 12)
  const month = ((totalMonths % 12) + 12) % 12 + 1
  return calendar.format(year, month, calendar.daysInMonth(year, month))
}

const DAY_WORDS: Record<string, number> = {
  今日: 0,
  明日: 1,
  あした: 1,
  明後日: 2,
  あさって: 2,
  昨日: -1,
  きのう: -1,
  一昨日: -2,
  おととい: -2,
}

function suggestSync(input: string, context: ReaderContext): DateSuggestion {
  const resolved = resolvePolicy(context)
  const text = normalizeInput(input)

  if (text === '') {
    const candidates = dedupe(
      resolved.defaults
        .map((token): DateCandidate | null => {
          switch (token) {
            case 'today':
              return inYearWindow(context.today, resolved, context.today)
                ? candidate(context.today, 'exact', '今日')
                : null
            case 'offset:+1d': {
              const iso = calendar.addDays(context.today, 1)
              return inYearWindow(iso, resolved, context.today)
                ? candidate(iso, 'exact', '明日')
                : null
            }
            case 'offset:+2d': {
              const iso = calendar.addDays(context.today, 2)
              return inYearWindow(iso, resolved, context.today)
                ? candidate(iso, 'exact', '明後日')
                : null
            }
            case 'start-of-next-week': {
              const firstDay = weekReckoningNumber(resolved.weekReckoning)
              const start = calendar.startOfWeek(context.today, firstDay)
              const iso = calendar.addDays(start, 7)
              return inYearWindow(iso, resolved, context.today)
                ? candidate(iso, 'exact', '来週の初日')
                : null
            }
            case 'offset:+7d': {
              const iso = calendar.addDays(context.today, 7)
              return inYearWindow(iso, resolved, context.today)
                ? candidate(iso, 'exact', '1週間後')
                : null
            }
            case 'end-of-month': {
              const iso = lastDayOfMonthOffset(context.today, 0)
              return iso !== null && inYearWindow(iso, resolved, context.today)
                ? candidate(iso, 'exact', '今月末')
                : null
            }
            default:
              return null
          }
        })
        .filter((item): item is DateCandidate => item !== null),
    )
    return suggestion('empty', candidates, -1)
  }

  // ── 年つきの日付 ──
  {
    const match =
      /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text) ??
      /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(text) ??
      /^(\d{4})年(\d{1,2})月(\d{1,2})日$/.exec(text) ??
      /^(\d{4})(\d{2})(\d{2})$/.exec(text)
    if (match !== null) {
      return parseExactDate(
        Number(match[1]),
        Number(match[2]),
        Number(match[3]),
        text,
        resolved,
        context.today,
      )
    }
  }

  // ── 年を省いた月日 ──
  {
    const match =
      /^(\d{1,2})月(\d{1,2})日$/.exec(text) ??
      /^(\d{1,2})\/(\d{1,2})$/.exec(text)
    if (match !== null) {
      return parseYearOmitted(
        Number(match[1]),
        Number(match[2]),
        text,
        resolved,
        context.today,
      )
    }
  }

  // ── 今日・明日などの日 ──
  if (text in DAY_WORDS) {
    const iso = calendar.addDays(context.today, DAY_WORDS[text]!)
    if (!inYearWindow(iso, resolved, context.today)) {
      return suggestion('nonexistent', [])
    }
    return suggestion('decided', [candidate(iso, 'exact', text)], 0)
  }

  // ── N日後・N週間後・Nか月後・N年後と、遅れ・早め ──
  {
    const match = /^(\d+)(日|週間|か月|ヶ月|ヵ月|カ月|年)(後|前|遅れ|早め)$/.exec(text)
    if (match !== null) {
      const amount = Number(match[1])
      const unit = match[2]!
      const direction = match[3]!
      const sign = direction === '後' || direction === '遅れ' ? 1 : -1
      let anchors: string[]
      if (resolved.offsetAnchor === 'base') anchors = [context.base]
      else if (resolved.offsetAnchor === 'today') anchors = [context.today]
      else if (direction === '遅れ' || direction === '早め') anchors = [context.base]
      else anchors = [context.base, context.today]

      const candidates: DateCandidate[] = []
      for (const anchor of anchors) {
        let iso: string
        let note: string | undefined
        if (unit === '日' || unit === '週間') {
          const days = unit === '週間' ? amount * 7 : amount
          iso = calendar.addDays(anchor, sign * days)
        } else {
          const months = unit === '年' ? amount * 12 : amount
          const added = calendar.addMonthsClamped(anchor, sign * months)
          if (added.clamped && resolved.monthOverflow === 'reject') continue
          iso = added.date
          if (added.clamped) note = '月末に寄せた'
        }
        if (!inYearWindow(iso, resolved, context.today)) continue
        candidates.push(candidate(iso, 'exact', text, note))
      }
      return finish(candidates, text, 'nonexistent')
    }
  }

  // ── 週 ──
  {
    const firstDay = weekReckoningNumber(resolved.weekReckoning)
    const currentWeekStart = calendar.startOfWeek(context.today, firstDay)
    if (text === '来週') {
      if (resolved.nextWeek.length === 0) return suggestion('unreadable', [])
      const candidates: DateCandidate[] = []
      for (const reading of resolved.nextWeek) {
        const iso =
          reading === 'start-of-next-week'
            ? calendar.addDays(currentWeekStart, 7)
            : calendar.addDays(context.today, 7)
        if (inYearWindow(iso, resolved, context.today)) {
          candidates.push(candidate(iso, 'exact', text))
        }
      }
      return finish(candidates, text)
    }
    if (text === '再来週') {
      const iso = calendar.addDays(currentWeekStart, 14)
      return inYearWindow(iso, resolved, context.today)
        ? suggestion('decided', [candidate(iso, 'exact', text)], 0)
        : suggestion('nonexistent', [])
    }
    if (text === '先週') {
      const iso = calendar.addDays(currentWeekStart, -7)
      return inYearWindow(iso, resolved, context.today)
        ? suggestion('decided', [candidate(iso, 'exact', text)], 0)
        : suggestion('nonexistent', [])
    }
    if (text === '今週') {
      return inYearWindow(currentWeekStart, resolved, context.today)
        ? suggestion('decided', [candidate(currentWeekStart, 'exact', text)], 0)
        : suggestion('nonexistent', [])
    }
  }

  // ── 曜日 ──
  {
    const match = /^(来週の|次の|今週の|今週)?([月火水木金土日])曜日?$/.exec(text)
    if (match !== null) {
      const prefix = match[1] ?? ''
      const dayNumber = KANJI_WEEKDAYS[match[2]!]!
      const firstDay = weekReckoningNumber(resolved.weekReckoning)
      const currentWeekStart = calendar.startOfWeek(context.today, firstDay)
      const nextWeekday = calendar.addDays(currentWeekStart, 7 + dayNumber - 1)
      const todayWeekday = calendar.weekday(context.today)
      const comingWeekday = calendar.addDays(
        context.today,
        (dayNumber - todayWeekday + 7) % 7,
      )
      if (prefix === '次の') {
        if (resolved.nextWeekday.length === 0) return suggestion('unreadable', [])
        const candidates: DateCandidate[] = []
        for (const reading of resolved.nextWeekday) {
          const iso = reading === 'weekday-of-next-week' ? nextWeekday : comingWeekday
          if (inYearWindow(iso, resolved, context.today)) {
            candidates.push(candidate(iso, 'exact', text))
          }
        }
        return finish(candidates, text)
      }
      let iso: string
      if (prefix === '来週の') iso = nextWeekday
      else if (prefix === '今週の' || prefix === '今週') {
        iso = calendar.addDays(currentWeekStart, dayNumber - 1)
      } else iso = comingWeekday
      return inYearWindow(iso, resolved, context.today)
        ? suggestion('decided', [candidate(iso, 'exact', text)], 0)
        : suggestion('nonexistent', [])
    }
  }

  // ── 数字だけ ──
  {
    const match = /^(\d+)$/.exec(text)
    if (match !== null) {
      if (resolved.bareNumber.length === 0) return suggestion('unreadable', [])
      const amount = Number(match[1])
      const candidates: DateCandidate[] = []
      for (const reading of resolved.bareNumber) {
        if (reading === 'day-of-month') {
          const iso = nextDayOfMonth(amount, context.today, resolved)
          if (iso !== null) candidates.push(candidate(iso, 'exact', `${amount}日`))
        } else {
          const iso = calendar.addDays(context.today, amount)
          if (inYearWindow(iso, resolved, context.today)) {
            candidates.push(candidate(iso, 'exact', `${amount}日後`))
          }
        }
      }
      return finish(candidates, text)
    }
  }

  // ── N日（月日の日） ──
  {
    const match = /^(\d+)日$/.exec(text)
    if (match !== null) {
      const amount = Number(match[1])
      const iso = nextDayOfMonth(amount, context.today, resolved)
      if (iso === null) return suggestion('unreadable', [])
      return suggestion('decided', [candidate(iso, 'exact', `${amount}日`)], 0)
    }
  }

  // ── 近い候補（もしかして）: 数字は変えない ──
  {
    const match = /^(\d+)にちご$/.exec(text)
    if (match !== null) {
      const amount = Number(match[1])
      const iso = calendar.addDays(context.today, amount)
      if (!inYearWindow(iso, resolved, context.today)) {
        return suggestion('unreadable', [])
      }
      const near = candidate(iso, 'fuzzy', `${amount}日後`)
      return suggestion('unreadable', [near], -1)
    }
  }

  return suggestion('unreadable', [])
}

export function createNormalReader(): ReaderUnderTest {
  return {
    suggest(input, context) {
      return suggestSync(input, context)
    },
    resolvedPolicy(context) {
      return resolvePolicy(context)
    },
  }
}

function mapSuggestions(
  base: ReaderUnderTest,
  transform: (
    result: DateSuggestion,
    input: string,
    context: ReaderContext,
  ) => DateSuggestion,
): ReaderUnderTest {
  return {
    async suggest(input, context) {
      return transform(await base.suggest(input, context), input, context)
    },
    async resolvedPolicy(context) {
      return base.resolvedPolicy(context)
    },
  }
}

/** 曖昧なのに先頭を選択中にしてしまう壊れた reader。 */
export function createAmbiguousFirstReader(): ReaderUnderTest {
  return mapSuggestions(createNormalReader(), (result) =>
    result.status === 'ambiguous' ? { ...result, selected: 0 } : result,
  )
}

/** 近い候補で 3 を 4 に直してしまう壊れた reader。 */
export function createDigitMutatingReader(): ReaderUnderTest {
  return mapSuggestions(createNormalReader(), (result, input, context) => {
    const normalized = normalizeInput(input)
    if (/^(\d+)にちご$/.test(normalized)) {
      const amount = Number(/^(\d+)にちご$/.exec(normalized)![1])
      if (amount === 3) {
        return {
          ...result,
          candidates: [
            {
              iso: calendar.addDays(context.today, 4),
              kind: 'fuzzy' as const,
              label: '4日後',
            },
          ],
        }
      }
    }
    return result
  })
}

/** 月末に寄せたのに note を消す壊れた reader。 */
export function createClampNoNoteReader(): ReaderUnderTest {
  return mapSuggestions(createNormalReader(), (result) => ({
    ...result,
    candidates: result.candidates.map(({ note: _note, ...rest }) => rest),
  }))
}

/** 同じ入力でも呼ぶたびに結果が変わる壊れた reader。 */
export function createStaleNondeterministicReader(): ReaderUnderTest {
  const base = createNormalReader()
  let call = 0
  return {
    async suggest(input, context) {
      call += 1
      const result = await base.suggest(input, context)
      const marker = call % 2 === 0 ? '✓' : '✗'
      return {
        ...result,
        candidates: result.candidates.map((item) => ({
          ...item,
          label: `${item.label}${marker}`,
        })),
      }
    },
    async resolvedPolicy(context) {
      call += 1
      return base.resolvedPolicy(context)
    },
  }
}

/** 存在しない日付を月末に補正してしまう壊れた reader。 */
export function createInvalidDateCorrectionReader(): ReaderUnderTest {
  return mapSuggestions(createNormalReader(), (result, input) => {
    const normalized = normalizeInput(input)
    if (normalized === '2月30日' || normalized === '2026-02-30' || normalized === '2/30') {
      return {
        candidates: [{ iso: '2026-02-28', kind: 'exact', label: normalized }],
        selected: 0,
        status: 'decided',
      }
    }
    return result
  })
}
