/**
 * 層 1 の policy の解決（option → locale → cldr → pack/default）。
 * 解決した実効値を新しい値として返し、入力の policy を変えない。
 */
import { getWeekInfo } from './calendar.js'
import type {
  DateSuggestContext,
  LocalePack,
  Policy,
  ResolvedPolicy,
  Weekday,
} from './types.js'

const WEEKDAYS_BY_NUMBER: readonly Weekday[] = [
  'mon',
  'tue',
  'wed',
  'thu',
  'fri',
  'sat',
  'sun',
]

const NUMBER_BY_WEEKDAY: Record<Weekday, number> = {
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
  sun: 7,
}

/** ISO 8601 の曜日（月曜=1〜日曜=7）を Weekday に写す。 */
export function weekdayFromNumber(value: number): Weekday {
  const day = WEEKDAYS_BY_NUMBER[value - 1]
  if (day === undefined) throw new RangeError(`invalid weekday number: ${value}`)
  return day
}

/** Weekday を ISO 8601 の曜日（月曜=1〜日曜=7）に写す。 */
export function weekdayToNumber(value: Weekday): number {
  return NUMBER_BY_WEEKDAY[value]
}

interface LocaleWithCalendar extends Intl.Locale {
  calendar?: string
}

function localeWeekInfo(locale: string): {
  firstDay: number
  weekend: number[]
} {
  const info = getWeekInfo(locale)
  if (info === undefined) {
    throw new Error(
      `Intl.Locale.getWeekInfo() is not available; pass weekStart and weekend explicitly (locale: ${locale})`,
    )
  }
  return { firstDay: info.firstDay, weekend: [...info.weekend] }
}

function resolveCalendar(value: Policy['calendar'], locale: string): 'gregory' | 'locale' {
  if (value === undefined || value === 'gregory') return 'gregory'
  const resolved = new Intl.Locale(locale) as LocaleWithCalendar
  const calendar = resolved.calendar
  if (calendar === undefined || calendar === 'gregory' || calendar === 'iso8601') {
    return 'gregory'
  }
  return 'locale'
}

function cloneYearWindow(
  value: Policy['yearWindow'],
): ResolvedPolicy['yearWindow'] {
  if (value === undefined) return 'fixed:1900..2100'
  if (value === 'fixed:1900..2100') return value
  return { relative: { ...value.relative } }
}

function cloneToday(value: Policy['today']): ResolvedPolicy['today'] {
  if (value === undefined) return 'device'
  if (typeof value === 'object') return { ...value }
  return value
}

export function resolvePolicy(
  context: DateSuggestContext = {},
  pack?: LocalePack,
): ResolvedPolicy {
  const policy = context.policy ?? {}
  const locale = context.locale ?? pack?.locale ?? 'ja-JP'
  const needsWeekInfo =
    policy.weekStart === undefined ||
    policy.weekStart === 'locale' ||
    policy.weekend === undefined ||
    policy.weekend === 'locale'
  const info = needsWeekInfo ? localeWeekInfo(locale) : undefined

  const weekStart: Weekday =
    policy.weekStart === undefined || policy.weekStart === 'locale'
      ? weekdayFromNumber(info!.firstDay)
      : policy.weekStart === 'iso'
        ? 'mon'
        : policy.weekStart

  const weekReckoning: Weekday =
    policy.weekReckoning === undefined || policy.weekReckoning === 'pack'
      ? (pack?.weekReckoning ?? weekStart)
      : policy.weekReckoning === 'iso'
        ? 'mon'
        : policy.weekReckoning

  const weekend: Weekday[] =
    policy.weekend === undefined || policy.weekend === 'locale'
      ? info!.weekend.map((day) => weekdayFromNumber(day))
      : [...policy.weekend]

  return {
    weekStart,
    weekReckoning,
    weekend,
    calendar: resolveCalendar(policy.calendar, locale),
    today: cloneToday(policy.today),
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
