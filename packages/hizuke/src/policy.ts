/**
 * 層 1 の policy の解決（C-03）。
 *
 * 各項目は data/policies.yaml の resolution に従い、
 * option → BCP 47 のタグ拡張 → CLDR → ロケールの束 → hizuke の既定の順に
 * 先に決まった値を採る。解決した実効値は新しい値として返し、入力の policy を変えない。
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

/**
 * data/policies.yaml の policies[].default を写した hizuke の既定（一般の既定）。
 *
 * option が未指定のときの最後の層。値の正本は data/policies.yaml で、
 * ずれは tests/policy/policy-type.test.ts が検査する。
 */
export const DEFAULT_POLICY: Required<Policy> = {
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
  defaults: ['today', 'offset:+1d', 'start-of-next-week', 'offset:+7d'],
  fuzzy: 'on',
  resolverReasons: ['unreadable'],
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
  // option があれば locale 拡張より優先する。option が未指定でも
  // BCP 47 の -u-ca- は hizuke の既定（gregory）より先に決まる（C-03）。
  if (value === 'gregory') return 'gregory'
  try {
    const resolved = new Intl.Locale(locale) as LocaleWithCalendar
    const calendar = resolved.calendar
    if (calendar !== undefined && calendar !== 'gregory' && calendar !== 'iso8601') {
      return 'locale'
    }
  } catch {
    // 不正なタグでも既定に落とす
  }
  return 'gregory'
}

function cloneYearWindow(
  value: Policy['yearWindow'],
): ResolvedPolicy['yearWindow'] {
  const resolved = value ?? DEFAULT_POLICY.yearWindow
  if (resolved === 'fixed:1900..2100') return resolved
  return { relative: { ...resolved.relative } }
}

function cloneToday(value: Policy['today']): ResolvedPolicy['today'] {
  const resolved = value ?? DEFAULT_POLICY.today
  if (typeof resolved === 'object') return { ...resolved }
  return resolved
}

function defaultLocale(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || 'en-US'
  } catch {
    return 'en-US'
  }
}

export function resolvePolicy(
  context: DateSuggestContext = {},
  pack?: LocalePack,
): ResolvedPolicy {
  const policy = context.policy ?? {}
  const locale = context.locale ?? pack?.locale ?? defaultLocale()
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

  // today は option と既定だけを使う。BCP 47 の -u-tz- は短い ID から
  // IANA 名への対応を Intl が公開せず、CLDR の表も写さない（C-07）ため、
  // 対応が確かめられない値で別のタイムゾーンを返さず既定に落とす。
  return {
    weekStart,
    weekReckoning,
    weekend,
    calendar: resolveCalendar(policy.calendar, locale),
    today: cloneToday(policy.today),
    yearWindow: cloneYearWindow(policy.yearWindow),
    monthOverflow: policy.monthOverflow ?? DEFAULT_POLICY.monthOverflow,
    yearOmitted: {
      ...(policy.yearOmitted ?? DEFAULT_POLICY.yearOmitted),
    },
    bareNumber: [...(policy.bareNumber ?? DEFAULT_POLICY.bareNumber)],
    nextWeek: [...(policy.nextWeek ?? DEFAULT_POLICY.nextWeek)],
    nextWeekday: [...(policy.nextWeekday ?? DEFAULT_POLICY.nextWeekday)],
    offsetAnchor: policy.offsetAnchor ?? DEFAULT_POLICY.offsetAnchor,
    defaults: [...(policy.defaults ?? DEFAULT_POLICY.defaults)],
    fuzzy: policy.fuzzy ?? DEFAULT_POLICY.fuzzy,
    resolverReasons: [
      ...(policy.resolverReasons ?? DEFAULT_POLICY.resolverReasons),
    ],
  }
}
