/**
 * 層 0 の暦の計算（グレゴリオ暦・ISO 8601）。
 * 依存を持たず、Temporal も使わない（D-118）。
 *
 * 日付の値は `YYYY-MM-DD` の文字列（D-115）。存在しない日付・形の違う値・
 * `data/policies.yaml` の `year-window` の既定の範囲外の年は受け付けない（I-1）。
 * 週情報は `Intl.Locale.prototype.getWeekInfo()` のメソッド形を使い、
 * 無い環境では黙って別の値に倒さない（D-133）。
 */

/** 受け付ける日の最小の年。正本は `data/policies.yaml` の `year-window`。 */
export const MIN_YEAR = 1900

/** 受け付ける日の最大の年。正本は `data/policies.yaml` の `year-window`。 */
export const MAX_YEAR = 2100

/** ISO 8601 の曜日。月曜=1、火曜=2、…、日曜=7。 */
export type WeekdayNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7

/** 月をまたいだときに、存在しない日をどう扱うか。policy `month-overflow` に対応する。 */
export type MonthOverflow = 'clamp' | 'reject'

export interface CalendarParts {
  year: number
  month: number
  day: number
}

export interface MonthAddResult {
  date: string
  clamped: boolean
}

export interface WeekInfo {
  readonly firstDay: WeekdayNumber
  readonly weekend: readonly WeekdayNumber[]
}

export interface TodayOptions {
  /** IANA の時差。省略すると端末の地方時（policy `today` の `device`）。 */
  readonly timeZone?: string
  /** 時計を差し替える。省略すると現在時刻。 */
  readonly now?: Date
}

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
}

function isSupportedYear(year: number): boolean {
  return Number.isInteger(year) && year >= MIN_YEAR && year <= MAX_YEAR
}

function isWeekdayNumber(value: unknown): value is WeekdayNumber {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 1 &&
    value <= 7
  )
}

function assertSupportedYear(year: number): void {
  if (!isSupportedYear(year)) {
    throw new RangeError(
      `year is outside ${MIN_YEAR}..${MAX_YEAR}: ${String(year)}`,
    )
  }
}

export function daysInMonth(year: number, month: number): number {
  assertSupportedYear(year)
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError(`invalid month: ${month}`)
  }
  if (month === 2 && isLeapYear(year)) return 29
  return MONTH_DAYS[month - 1]!
}

export function isValidDate(year: number, month: number, day: number): boolean {
  if (!isSupportedYear(year)) return false
  if (!Number.isInteger(month) || month < 1 || month > 12) return false
  if (!Number.isInteger(day) || day < 1) return false
  return day <= daysInMonth(year, month)
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0')
}

export function formatDate(year: number, month: number, day: number): string {
  if (!isValidDate(year, month, day)) {
    throw new RangeError(`invalid Gregorian date: ${year}-${month}-${day}`)
  }
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`
}

export function parseIso(iso: string): CalendarParts | null {
  const match = ISO_DATE_PATTERN.exec(iso)
  if (match === null) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!isValidDate(year, month, day)) return null
  return { year, month, day }
}

function daysFromCivil(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year
  const era = Math.floor(y / 400)
  const yoe = y - era * 400
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy
  return era * 146097 + doe - 719468
}

function civilFromDays(daysSinceEpoch: number): CalendarParts {
  const z = daysSinceEpoch + 719468
  const era = Math.floor(z / 146097)
  const doe = z - era * 146097
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  )
  const y = yoe + era * 400
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100))
  const mp = Math.floor((5 * doy + 2) / 153)
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1
  const month = mp + (mp < 10 ? 3 : -9)
  return { year: y + (month <= 2 ? 1 : 0), month, day }
}

/** ISO 8601 の曜日。月曜=1、火曜=2、…、日曜=7。 */
export function weekdayNumber(iso: string): WeekdayNumber {
  const parsed = parseIso(iso)
  if (parsed === null) throw new RangeError(`invalid date: ${iso}`)
  const days = daysFromCivil(parsed.year, parsed.month, parsed.day)
  return ((((days + 3) % 7) + 7) % 7 + 1) as WeekdayNumber
}

export function addDays(iso: string, delta: number): string {
  const parsed = parseIso(iso)
  if (parsed === null) throw new RangeError(`invalid date: ${iso}`)
  if (!Number.isSafeInteger(delta)) {
    throw new RangeError(`invalid day delta: ${delta}`)
  }
  const result = civilFromDays(
    daysFromCivil(parsed.year, parsed.month, parsed.day) + delta,
  )
  return formatDate(result.year, result.month, result.day)
}

export function addWeeks(iso: string, deltaWeeks: number): string {
  const parsed = parseIso(iso)
  if (parsed === null) throw new RangeError(`invalid date: ${iso}`)
  if (
    !Number.isSafeInteger(deltaWeeks) ||
    !Number.isSafeInteger(deltaWeeks * 7)
  ) {
    throw new RangeError(`invalid week delta: ${deltaWeeks}`)
  }
  return addDays(iso, deltaWeeks * 7)
}

export function addMonths(
  iso: string,
  deltaMonths: number,
  overflow: MonthOverflow = 'clamp',
): MonthAddResult {
  const parsed = parseIso(iso)
  if (parsed === null) throw new RangeError(`invalid date: ${iso}`)
  if (!Number.isSafeInteger(deltaMonths)) {
    throw new RangeError(`invalid month delta: ${deltaMonths}`)
  }
  if (overflow !== 'clamp' && overflow !== 'reject') {
    throw new RangeError(`invalid month overflow: ${String(overflow)}`)
  }
  const totalMonths = parsed.year * 12 + (parsed.month - 1) + deltaMonths
  if (!Number.isSafeInteger(totalMonths)) {
    throw new RangeError(`month addition is out of range: ${iso} + ${deltaMonths}`)
  }
  const targetYear = Math.floor(totalMonths / 12)
  const targetMonth = ((totalMonths % 12) + 12) % 12 + 1
  assertSupportedYear(targetYear)
  const lastDay = daysInMonth(targetYear, targetMonth)
  if (parsed.day > lastDay) {
    if (overflow === 'reject') {
      throw new RangeError(
        `nonexistent date after adding months: ${iso} + ${deltaMonths}`,
      )
    }
    return {
      date: formatDate(targetYear, targetMonth, lastDay),
      clamped: true,
    }
  }
  return {
    date: formatDate(targetYear, targetMonth, parsed.day),
    clamped: false,
  }
}

/** 月を足し、元の日が対象の月に無ければ月末へ寄せる（`month-overflow: clamp`）。 */
export function addMonthsClamped(iso: string, deltaMonths: number): MonthAddResult {
  return addMonths(iso, deltaMonths, 'clamp')
}

export function addYears(
  iso: string,
  deltaYears: number,
  overflow: MonthOverflow = 'clamp',
): MonthAddResult {
  if (
    !Number.isSafeInteger(deltaYears) ||
    !Number.isSafeInteger(deltaYears * 12)
  ) {
    throw new RangeError(`invalid year delta: ${deltaYears}`)
  }
  return addMonths(iso, deltaYears * 12, overflow)
}

export function startOfWeek(iso: string, firstDay: number): string {
  if (!isWeekdayNumber(firstDay)) {
    throw new RangeError(`invalid firstDay: ${firstDay}`)
  }
  const current = weekdayNumber(iso)
  const offset = (current - firstDay + 7) % 7
  return addDays(iso, -offset)
}

export function endOfMonth(iso: string, deltaMonths = 0): string {
  const parsed = parseIso(iso)
  if (parsed === null) throw new RangeError(`invalid date: ${iso}`)
  if (!Number.isSafeInteger(deltaMonths)) {
    throw new RangeError(`invalid month delta: ${deltaMonths}`)
  }
  const totalMonths = parsed.year * 12 + (parsed.month - 1) + deltaMonths
  if (!Number.isSafeInteger(totalMonths)) {
    throw new RangeError(`month addition is out of range: ${iso} + ${deltaMonths}`)
  }
  const targetYear = Math.floor(totalMonths / 12)
  const targetMonth = ((totalMonths % 12) + 12) % 12 + 1
  assertSupportedYear(targetYear)
  return formatDate(targetYear, targetMonth, daysInMonth(targetYear, targetMonth))
}

/**
 * 今日の日付を `YYYY-MM-DD` で返す。
 * 時差を省略すると端末の地方時（policy `today` の `device`）。暦はグレゴリオ暦。
 */
export function todayIsoDate(options: TodayOptions = {}): string {
  const now = options.now ?? new Date()
  const time = now.getTime()
  if (!Number.isFinite(time)) throw new RangeError('invalid Date')

  const formatter = new Intl.DateTimeFormat('en-US', {
    calendar: 'gregory',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    ...(options.timeZone === undefined ? {} : { timeZone: options.timeZone }),
  })
  const parts = formatter.formatToParts(time)
  const get = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((part) => part.type === type)?.value)
  return formatDate(get('year'), get('month'), get('day'))
}

interface LocaleWeekInfo {
  firstDay: number
  weekend: number[]
}

interface LocaleWithWeekInfo extends Intl.Locale {
  getWeekInfo?: () => LocaleWeekInfo | undefined
}

/**
 * ロケールの週情報を返す。曜日は ISO 8601（月曜=1〜日曜=7）。
 *
 * `Intl.Locale.prototype.getWeekInfo()` のメソッド形が無い環境では
 * `undefined` を返し、黙って既定の曜日・週末に倒さない（D-133）。
 * 不正な BCP 47 タグは `RangeError` を投げる。
 */
export function getWeekInfo(locale: string): WeekInfo | undefined {
  const prototype = Intl.Locale.prototype as LocaleWithWeekInfo
  if (typeof prototype.getWeekInfo !== 'function') return undefined
  const resolved = new Intl.Locale(locale) as LocaleWithWeekInfo
  const info = resolved.getWeekInfo?.()
  if (
    info === undefined ||
    info === null ||
    !isWeekdayNumber(info.firstDay) ||
    !Array.isArray(info.weekend) ||
    !info.weekend.every(isWeekdayNumber)
  ) {
    return undefined
  }
  return { firstDay: info.firstDay, weekend: [...info.weekend] }
}
