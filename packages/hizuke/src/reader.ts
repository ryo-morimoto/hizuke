/**
 * 層 1 の縦切り（中間表現 → 解決 → 検証 → 候補）。
 *
 * ロケールの束（層 2）が返した Reading を、暦の計算・policy・不変条件で
 * 日付の候補に解決する。ネットワークは使わない（I-6）。
 */
import {
  addDays,
  addMonthsClamped,
  daysInMonth,
  endOfMonth,
  formatDate,
  isValidDate,
  MAX_YEAR,
  parseIso,
  startOfWeek,
  todayIsoDate,
  weekdayNumber,
} from './calendar.js'
import { resolvePolicy, weekdayToNumber } from './policy.js'
import type {
  DateCandidate,
  DateCandidateKind,
  DateReader,
  DateSuggestContext,
  DateSuggestion,
  DefaultToken,
  LocalePack,
  ParsedReading,
  Reading,
  ResolvedPolicy,
  SuggestionStatus,
} from './types.js'

interface ResolveContext {
  today: string
  base: string
  resolved: ResolvedPolicy
  pack: LocalePack
}

interface ReadingResult {
  candidates: DateCandidate[]
  invalidDate: boolean
  unreadable: boolean
  selectFirst: boolean
}

function emptyResult(flags: Partial<ReadingResult> = {}): ReadingResult {
  return {
    candidates: [],
    invalidDate: flags.invalidDate ?? false,
    unreadable: flags.unreadable ?? false,
    selectFirst: flags.selectFirst ?? false,
  }
}

function suggestion(
  status: SuggestionStatus,
  candidates: DateCandidate[],
  selected = -1,
): DateSuggestion {
  return { candidates, selected, status }
}

function makeCandidate(
  iso: string,
  kind: DateCandidateKind,
  label: string,
  note?: string,
): DateCandidate {
  return note === undefined ? { iso, kind, label } : { iso, kind, label, note }
}

function dedupe(candidates: DateCandidate[]): DateCandidate[] {
  const seen = new Set<string>()
  const result: DateCandidate[] = []
  for (const candidate of candidates) {
    if (seen.has(candidate.iso)) continue
    seen.add(candidate.iso)
    result.push(candidate)
  }
  return result
}

function inYearWindow(
  iso: string,
  resolved: ResolvedPolicy,
  today: string,
): boolean {
  const parts = parseIso(iso)
  if (parts === null) return false
  const window = resolved.yearWindow
  if (window === 'fixed:1900..2100') {
    return parts.year >= 1900 && parts.year <= 2100
  }
  const todayParts = parseIso(today)
  if (todayParts === null) return false
  return (
    parts.year >= todayParts.year + window.relative.from &&
    parts.year <= todayParts.year + window.relative.to
  )
}

function resolvedWeekReckoning(resolved: ResolvedPolicy): import('./types.js').Weekday {
  const value = resolved.weekReckoning
  if (value === 'iso') return 'mon'
  if (value === 'pack') return 'mon'
  return value
}

function resolvedWeekend(resolved: ResolvedPolicy): import('./types.js').Weekday[] {
  return Array.isArray(resolved.weekend) ? resolved.weekend : ['sat', 'sun']
}

function nextDayOfMonth(
  amount: number,
  today: string,
  resolved: ResolvedPolicy,
): string | null {
  if (!Number.isInteger(amount) || amount < 1 || amount > 31) return null
  const parts = parseIso(today)
  if (parts === null) return null
  let year = parts.year
  let month = parts.month
  for (let step = 0; step < 60; step += 1) {
    if (year > MAX_YEAR) break
    if (amount <= daysInMonth(year, month)) {
      const iso = formatDate(year, month, amount)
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

function resolveDate(
  reading: Extract<Reading, { op: 'date' }>,
  label: string,
  kind: DateCandidateKind,
  context: ResolveContext,
): ReadingResult {
  const { y, m, d } = reading
  if (!isValidDate(y, m, d)) return emptyResult({ invalidDate: true })
  const iso = formatDate(y, m, d)
  if (!inYearWindow(iso, context.resolved, context.today)) {
    return emptyResult({ invalidDate: true })
  }
  return { ...emptyResult(), candidates: [makeCandidate(iso, kind, label)] }
}

function resolveMonthDay(
  reading: Extract<Reading, { op: 'monthDay' }>,
  label: string,
  kind: DateCandidateKind,
  context: ResolveContext,
): ReadingResult {
  const { m, d } = reading
  if (
    !Number.isInteger(m) ||
    !Number.isInteger(d) ||
    m < 1 ||
    m > 12 ||
    d < 1 ||
    d > daysInMonth(2024, m)
  ) {
    return emptyResult({ invalidDate: true })
  }
  const todayParts = parseIso(context.today)
  if (todayParts === null) return emptyResult({ invalidDate: true })
  const currentYear = todayParts.year
  const thisYearIso = isValidDate(currentYear, m, d)
    ? formatDate(currentYear, m, d)
    : null
  let comingIso: string | null = null
  for (let year = currentYear; year <= currentYear + 8; year += 1) {
    if (!isValidDate(year, m, d)) continue
    const iso = formatDate(year, m, d)
    if (iso >= context.today) {
      comingIso = iso
      break
    }
  }
  if (comingIso === null) return emptyResult({ invalidDate: true })
  const thisCandidate =
    thisYearIso !== null &&
    inYearWindow(thisYearIso, context.resolved, context.today)
      ? thisYearIso
      : null
  const comingCandidate = inYearWindow(
    comingIso,
    context.resolved,
    context.today,
  )
    ? comingIso
    : null
  const ordered =
    context.resolved.yearOmitted.order === 'next-first'
      ? [comingCandidate, thisCandidate]
      : [thisCandidate, comingCandidate]
  const candidates = dedupe(
    ordered
      .filter((iso): iso is string => iso !== null)
      .map((iso) => makeCandidate(iso, kind, label)),
  )
  if (candidates.length === 0) return emptyResult({ invalidDate: true })
  if (
    candidates.length > 1 &&
    context.resolved.yearOmitted.select === 'first'
  ) {
    return { ...emptyResult(), candidates, selectFirst: true }
  }
  return { ...emptyResult(), candidates }
}

function resolveDayOfMonth(
  reading: Extract<Reading, { op: 'dayOfMonth' }>,
  label: string,
  kind: DateCandidateKind,
  context: ResolveContext,
): ReadingResult {
  const iso = nextDayOfMonth(reading.d, context.today, context.resolved)
  if (iso === null) return emptyResult({ invalidDate: true })
  return { ...emptyResult(), candidates: [makeCandidate(iso, kind, label)] }
}

function resolveMonthDayOffset(
  reading: Extract<Reading, { op: 'monthDayOffset' }>,
  label: string,
  kind: DateCandidateKind,
  context: ResolveContext,
): ReadingResult {
  const todayParts = parseIso(context.today)
  if (todayParts === null) return emptyResult({ invalidDate: true })
  const totalMonths =
    todayParts.year * 12 + (todayParts.month - 1) + reading.months
  const targetYear = Math.floor(totalMonths / 12)
  const targetMonth = ((totalMonths % 12) + 12) % 12 + 1
  if (!isValidDate(targetYear, targetMonth, reading.d)) {
    return emptyResult({ invalidDate: true })
  }
  const iso = formatDate(targetYear, targetMonth, reading.d)
  if (!inYearWindow(iso, context.resolved, context.today)) {
    return emptyResult({ invalidDate: true })
  }
  return { ...emptyResult(), candidates: [makeCandidate(iso, kind, label)] }
}

function resolveDay(
  reading: Extract<Reading, { op: 'day' }>,
  label: string,
  kind: DateCandidateKind,
  context: ResolveContext,
): ReadingResult {
  let iso: string
  try {
    iso = addDays(context.today, reading.offset)
  } catch {
    return emptyResult({ invalidDate: true })
  }
  if (!inYearWindow(iso, context.resolved, context.today)) {
    return emptyResult({ invalidDate: true })
  }
  return { ...emptyResult(), candidates: [makeCandidate(iso, kind, label)] }
}

function resolveOffset(
  reading: Extract<Reading, { op: 'offset' }>,
  label: string,
  kind: DateCandidateKind,
  context: ResolveContext,
): ReadingResult {
  const { n, unit, direction } = reading
  if (!Number.isInteger(n) || n < 0) return emptyResult({ unreadable: true })
  const sign = direction === 'after' || direction === 'delay' ? 1 : -1
  let anchors: string[]
  if (reading.anchor === 'today') {
    anchors = [context.today]
  } else if (context.resolved.offsetAnchor === 'base') {
    anchors = [context.base]
  } else if (context.resolved.offsetAnchor === 'today') {
    anchors = [context.today]
  } else if (direction === 'delay' || direction === 'early') {
    anchors = [context.base]
  } else {
    anchors = [context.base, context.today]
  }

  const candidates: DateCandidate[] = []
  let rejected = false
  let outOfWindow = false
  for (const anchor of anchors) {
    let iso: string
    let note: string | undefined
    try {
      if (unit === 'day' || unit === 'week') {
        const days = unit === 'week' ? n * 7 : n
        iso = addDays(anchor, sign * days)
      } else {
        const months = unit === 'year' ? n * 12 : n
        const added = addMonthsClamped(anchor, sign * months)
        if (added.clamped) {
          if (context.resolved.monthOverflow === 'reject') {
            rejected = true
            continue
          }
          note = '月末に寄せた'
        }
        iso = added.date
      }
    } catch {
      outOfWindow = true
      continue
    }
    if (!inYearWindow(iso, context.resolved, context.today)) {
      outOfWindow = true
      continue
    }
    candidates.push(makeCandidate(iso, kind, label, note))
  }
  const unique = dedupe(candidates)
  if (unique.length === 0) {
    if (rejected || outOfWindow) return emptyResult({ invalidDate: true })
    return emptyResult({ unreadable: true })
  }
  return { ...emptyResult(), candidates: unique }
}

function resolveWeek(
  reading: Extract<Reading, { op: 'week' }>,
  label: string,
  kind: DateCandidateKind,
  context: ResolveContext,
): ReadingResult {
  const firstDay = weekdayToNumber(resolvedWeekReckoning(context.resolved))
  let currentWeekStart: string
  try {
    currentWeekStart = startOfWeek(context.today, firstDay)
  } catch {
    return emptyResult({ invalidDate: true })
  }
  if (reading.which === 'last' || reading.which === 'this') {
    let iso: string
    try {
      iso = addDays(currentWeekStart, reading.which === 'last' ? -7 : 0)
    } catch {
      return emptyResult({ invalidDate: true })
    }
    if (!inYearWindow(iso, context.resolved, context.today)) {
      return emptyResult({ invalidDate: true })
    }
    return { ...emptyResult(), candidates: [makeCandidate(iso, kind, label)] }
  }
  if (context.resolved.nextWeek.length === 0) {
    return emptyResult({ unreadable: true })
  }
  const shift = reading.which === 'next' ? 7 : 14
  const candidates: DateCandidate[] = []
  for (const option of context.resolved.nextWeek) {
    let iso: string
    try {
      iso =
        option === 'start-of-next-week'
          ? addDays(currentWeekStart, shift)
          : addDays(context.today, shift)
    } catch {
      continue
    }
    if (inYearWindow(iso, context.resolved, context.today)) {
      candidates.push(makeCandidate(iso, kind, label))
    }
  }
  const unique = dedupe(candidates)
  if (unique.length === 0) return emptyResult({ invalidDate: true })
  return { ...emptyResult(), candidates: unique }
}

function resolveWeekday(
  reading: Extract<Reading, { op: 'weekday' }>,
  label: string,
  kind: DateCandidateKind,
  context: ResolveContext,
): ReadingResult {
  const firstDay = weekdayToNumber(resolvedWeekReckoning(context.resolved))
  const dayNumber = weekdayToNumber(reading.weekday)
  let iso: string
  try {
    if (reading.which === 'coming') {
      const todayWeekday = weekdayNumber(context.today)
      iso = addDays(context.today, (dayNumber - todayWeekday + 7) % 7)
    } else {
      const currentWeekStart = startOfWeek(context.today, firstDay)
      if (reading.which === 'this-week') {
        iso = addDays(currentWeekStart, (dayNumber - firstDay + 7) % 7)
      } else {
        iso = addDays(
          currentWeekStart,
          7 + ((dayNumber - firstDay + 7) % 7),
        )
      }
    }
  } catch {
    return emptyResult({ invalidDate: true })
  }
  if (!inYearWindow(iso, context.resolved, context.today)) {
    return emptyResult({ invalidDate: true })
  }
  return { ...emptyResult(), candidates: [makeCandidate(iso, kind, label)] }
}

function resolveNextWeekday(
  reading: Extract<Reading, { op: 'nextWeekday' }>,
  label: string,
  kind: DateCandidateKind,
  context: ResolveContext,
): ReadingResult {
  if (context.resolved.nextWeekday.length === 0) {
    return emptyResult({ unreadable: true })
  }
  const firstDay = weekdayToNumber(resolvedWeekReckoning(context.resolved))
  const dayNumber = weekdayToNumber(reading.weekday)
  let nextWeekday: string
  let comingWeekday: string
  try {
    const currentWeekStart = startOfWeek(context.today, firstDay)
    nextWeekday = addDays(
      currentWeekStart,
      7 + ((dayNumber - firstDay + 7) % 7),
    )
    const todayWeekday = weekdayNumber(context.today)
    comingWeekday = addDays(
      context.today,
      (dayNumber - todayWeekday + 7) % 7,
    )
  } catch {
    return emptyResult({ invalidDate: true })
  }
  const candidates: DateCandidate[] = []
  for (const option of context.resolved.nextWeekday) {
    const iso =
      option === 'weekday-of-next-week' ? nextWeekday : comingWeekday
    if (inYearWindow(iso, context.resolved, context.today)) {
      candidates.push(makeCandidate(iso, kind, label))
    }
  }
  const unique = dedupe(candidates)
  if (unique.length === 0) return emptyResult({ invalidDate: true })
  return { ...emptyResult(), candidates: unique }
}

function resolveBareNumber(
  reading: Extract<Reading, { op: 'bareNumber' }>,
  kind: DateCandidateKind,
  context: ResolveContext,
): ReadingResult {
  if (context.resolved.bareNumber.length === 0) {
    return emptyResult({ unreadable: true })
  }
  const { n } = reading
  if (!Number.isInteger(n) || n < 0) return emptyResult({ unreadable: true })
  const candidates: DateCandidate[] = []
  for (const option of context.resolved.bareNumber) {
    if (option === 'day-of-month') {
      const iso = nextDayOfMonth(n, context.today, context.resolved)
      if (iso !== null) {
        candidates.push(makeCandidate(iso, kind, `${n}日`))
      }
    } else {
      let iso: string
      try {
        iso = addDays(context.today, n)
      } catch {
        continue
      }
      if (inYearWindow(iso, context.resolved, context.today)) {
        candidates.push(makeCandidate(iso, kind, `${n}日後`))
      }
    }
  }
  const unique = dedupe(candidates)
  if (unique.length === 0) return emptyResult({ unreadable: true })
  return { ...emptyResult(), candidates: unique }
}

function resolveEndOfMonth(
  reading: Extract<Reading, { op: 'endOfMonth' }>,
  label: string,
  kind: DateCandidateKind,
  context: ResolveContext,
): ReadingResult {
  let iso: string
  try {
    iso = endOfMonth(context.today, reading.months)
  } catch {
    return emptyResult({ invalidDate: true })
  }
  if (!inYearWindow(iso, context.resolved, context.today)) {
    return emptyResult({ invalidDate: true })
  }
  return { ...emptyResult(), candidates: [makeCandidate(iso, kind, label)] }
}

function resolveWeekend(
  reading: Extract<Reading, { op: 'weekend' }>,
  label: string,
  kind: DateCandidateKind,
  context: ResolveContext,
): ReadingResult {
  const firstDay = weekdayToNumber(resolvedWeekReckoning(context.resolved))
  let weekStart: string
  try {
    const currentWeekStart = startOfWeek(context.today, firstDay)
    weekStart = addDays(currentWeekStart, reading.which === 'next' ? 7 : 0)
  } catch {
    return emptyResult({ invalidDate: true })
  }
  const candidates: DateCandidate[] = []
  for (const weekday of resolvedWeekend(context.resolved)) {
    const dayNumber = weekdayToNumber(weekday)
    let iso: string
    try {
      iso = addDays(weekStart, (dayNumber - firstDay + 7) % 7)
    } catch {
      continue
    }
    if (inYearWindow(iso, context.resolved, context.today)) {
      candidates.push(makeCandidate(iso, kind, label))
    }
  }
  const unique = dedupe(candidates).sort((a, b) => a.iso.localeCompare(b.iso))
  if (unique.length === 0) return emptyResult({ invalidDate: true })
  return { ...emptyResult(), candidates: unique }
}

function resolveReading(
  parsed: ParsedReading,
  kind: DateCandidateKind,
  context: ResolveContext,
): ReadingResult {
  const { reading, label } = parsed
  switch (reading.op) {
    case 'date':
      return resolveDate(reading, label, kind, context)
    case 'monthDay':
      return resolveMonthDay(reading, label, kind, context)
    case 'dayOfMonth':
      return resolveDayOfMonth(reading, label, kind, context)
    case 'monthDayOffset':
      return resolveMonthDayOffset(reading, label, kind, context)
    case 'day':
      return resolveDay(reading, label, kind, context)
    case 'offset':
      return resolveOffset(reading, label, kind, context)
    case 'week':
      return resolveWeek(reading, label, kind, context)
    case 'weekday':
      return resolveWeekday(reading, label, kind, context)
    case 'nextWeekday':
      return resolveNextWeekday(reading, label, kind, context)
    case 'bareNumber':
      return resolveBareNumber(reading, kind, context)
    case 'endOfMonth':
      return resolveEndOfMonth(reading, label, kind, context)
    case 'weekend':
      return resolveWeekend(reading, label, kind, context)
  }
}

function resolveToday(
  context: DateSuggestContext,
  resolved: ResolvedPolicy,
): string {
  if (context.today !== undefined) return context.today
  const today = resolved.today
  if (today === 'device') return todayIsoDate()
  if ('date' in today) return today.date
  return todayIsoDate({ timeZone: today.timeZone })
}

function defaultLabel(token: DefaultToken): string {
  switch (token) {
    case 'today':
      return '今日'
    case 'offset:+1d':
      return '明日'
    case 'offset:+2d':
      return '明後日'
    case 'start-of-next-week':
      return '来週の初日'
    case 'offset:+7d':
      return '1週間後'
    case 'end-of-month':
      return '今月末'
  }
}

function suggestDefaults(context: ResolveContext): DateSuggestion {
  const firstDay = weekdayToNumber(resolvedWeekReckoning(context.resolved))
  const candidates = dedupe(
    context.resolved.defaults
      .map((token): DateCandidate | null => {
        let iso: string
        try {
          switch (token) {
            case 'today':
              iso = context.today
              break
            case 'offset:+1d':
              iso = addDays(context.today, 1)
              break
            case 'offset:+2d':
              iso = addDays(context.today, 2)
              break
            case 'start-of-next-week':
              iso = addDays(startOfWeek(context.today, firstDay), 7)
              break
            case 'offset:+7d':
              iso = addDays(context.today, 7)
              break
            case 'end-of-month':
              iso = endOfMonth(context.today, 0)
              break
          }
        } catch {
          return null
        }
        if (!inYearWindow(iso, context.resolved, context.today)) return null
        const label =
          context.pack.defaultLabel?.(token, context.resolved) ??
          defaultLabel(token)
        return makeCandidate(iso, 'exact', label)
      })
      .filter((item): item is DateCandidate => item !== null),
  )
  return suggestion('empty', candidates, -1)
}

export function createDateReader(pack: LocalePack): DateReader {
  return {
    resolvePolicy(context = {}): ResolvedPolicy {
      return resolvePolicy(context, pack)
    },
    suggest(input: string, context = {}): DateSuggestion {
      const resolved = resolvePolicy(context, pack)
      const today = resolveToday(context, resolved)
      const base = context.base ?? today
      const resolveContext: ResolveContext = { today, base, resolved, pack }

      if (input.trim() === '') return suggestDefaults(resolveContext)

      const parsed = pack.parse(input)
      if (parsed.length === 0) {
        if (resolved.fuzzy === 'on' && pack.near !== undefined) {
          const near = pack.near(input)
          const candidates: DateCandidate[] = []
          for (const item of near) {
            const result = resolveReading(item, 'fuzzy', resolveContext)
            candidates.push(...result.candidates)
          }
          const unique = dedupe(candidates)
          if (unique.length > 0) {
            return suggestion('unreadable', unique, -1)
          }
        }
        return suggestion('unreadable', [], -1)
      }

      const candidates: DateCandidate[] = []
      let anyInvalid = false
      let anyUnreadable = false
      let selectFirst = false
      for (const item of parsed) {
        const result = resolveReading(item, 'exact', resolveContext)
        candidates.push(...result.candidates)
        if (result.invalidDate) anyInvalid = true
        if (result.unreadable) anyUnreadable = true
        if (result.selectFirst) selectFirst = true
      }
      const unique = dedupe(candidates)
      if (unique.length === 0) {
        if (anyInvalid) return suggestion('nonexistent', [], -1)
        if (anyUnreadable) return suggestion('unreadable', [], -1)
        return suggestion('unreadable', [], -1)
      }
      if (unique.length === 1) return suggestion('decided', unique, 0)
      if (selectFirst) return suggestion('decided', unique, 0)
      return suggestion('ambiguous', unique, -1)
    },
  }
}
