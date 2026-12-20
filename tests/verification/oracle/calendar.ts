/**
 * Production の実装から独立したグレゴリオ暦のオラクル。
 * 日付は `YYYY-MM-DD` の文字列で扱い、曜日は ISO 8601 に合わせて月曜=1〜日曜=7 とする。
 * 日付の加算は Howard Hinnant の days-from-civil / civil-from-days の式で行い、
 * 月の日数は表と閏年の規則から求める。
 */

export type IsoDate = string

/** ISO 8601 の曜日。月曜=1、火曜=2、…、日曜=7。 */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7

export interface CalendarDate {
  year: number
  month: number
  day: number
}

export interface MonthAddResult {
  date: IsoDate
  clamped: boolean
}

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
}

function isValidParts(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || year < 0 || year > 9999) return false
  if (!Number.isInteger(month) || month < 1 || month > 12) return false
  if (!Number.isInteger(day) || day < 1) return false
  return day <= daysInMonth(year, month)
}

function pad(value: number, width: number): string {
  return String(value).padStart(width, '0')
}

function daysFromCivil(year: number, month: number, day: number): number {
  const y = month <= 2 ? year - 1 : year
  const era = Math.floor(y / 400)
  const yoe = y - era * 400
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy
  return era * 146097 + doe - 719468
}

function civilFromDays(daysSinceEpoch: number): CalendarDate {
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

/** `YYYY-MM-DD` を年・月・日に分ける。存在しない日付や形の違う文字列は null。 */
export function parseIso(iso: string): CalendarDate | null {
  const match = ISO_DATE_PATTERN.exec(iso)
  if (match === null) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!isValidParts(year, month, day)) return null
  return { year, month, day }
}

/** 年・月・日を `YYYY-MM-DD` にする。存在しない日付なら RangeError。 */
export function format(date: CalendarDate): string
export function format(year: number, month: number, day: number): string
export function format(dateOrYear: CalendarDate | number, month?: number, day?: number): string {
  let year: number
  let m: number
  let d: number
  if (typeof dateOrYear === 'number') {
    if (month === undefined || day === undefined) {
      throw new TypeError('format(year, month, day) requires all three arguments')
    }
    year = dateOrYear
    m = month
    d = day
  } else {
    year = dateOrYear.year
    m = dateOrYear.month
    d = dateOrYear.day
  }
  if (!isValidParts(year, m, d)) {
    throw new RangeError(`invalid Gregorian date: ${year}-${m}-${d}`)
  }
  return `${pad(year, 4)}-${pad(m, 2)}-${pad(d, 2)}`
}

/** `YYYY-MM-DD` または (year, month, day) が実在するグレゴリオ暦の日付か。 */
export function isValid(iso: string): boolean
export function isValid(year: number, month: number, day: number): boolean
export function isValid(value: string | number, month?: number, day?: number): boolean {
  if (typeof value === 'string') return parseIso(value) !== null
  if (month === undefined || day === undefined) return false
  return isValidParts(value, month, day)
}

/** 指定した年・月の日数。month は 1〜12。 */
export function daysInMonth(year: number, month: number): number {
  if (!Number.isInteger(year)) throw new RangeError(`invalid year: ${year}`)
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError(`invalid month: ${month}`)
  }
  if (month === 2 && isLeapYear(year)) return 29
  return MONTH_DAYS[month - 1]!
}

/** ISO 8601 の曜日（月曜=1〜日曜=7）。 */
export function weekday(date: string | CalendarDate): Weekday {
  const parsed = typeof date === 'string' ? parseIso(date) : date
  if (parsed === null || !isValidParts(parsed.year, parsed.month, parsed.day)) {
    throw new RangeError(`invalid date: ${String(date)}`)
  }
  const days = daysFromCivil(parsed.year, parsed.month, parsed.day)
  // 1970-01-01 は木曜日（4）。負の日数でも 1〜7 に収める。
  return ((((days + 3) % 7) + 7) % 7 + 1) as Weekday
}

/** 日付に日数を足す。負の値で戻る。 */
export function addDays(iso: string, delta: number): IsoDate {
  const parsed = parseIso(iso)
  if (parsed === null) throw new RangeError(`invalid date: ${iso}`)
  if (!Number.isInteger(delta)) throw new RangeError(`invalid day delta: ${delta}`)
  const result = civilFromDays(daysFromCivil(parsed.year, parsed.month, parsed.day) + delta)
  return format(result.year, result.month, result.day)
}

/**
 * 月を足し、元の日が対象の月に無ければ月末へ寄せる。
 * 寄せたときは clamped: true。月をまたいで日付を保てたときは false。
 */
export function addMonthsClamped(iso: string, deltaMonths: number): MonthAddResult {
  const parsed = parseIso(iso)
  if (parsed === null) throw new RangeError(`invalid date: ${iso}`)
  if (!Number.isInteger(deltaMonths)) {
    throw new RangeError(`invalid month delta: ${deltaMonths}`)
  }
  const totalMonths = parsed.year * 12 + (parsed.month - 1) + deltaMonths
  const targetYear = Math.floor(totalMonths / 12)
  const targetMonth = ((totalMonths % 12) + 12) % 12 + 1
  if (targetYear < 0 || targetYear > 9999) {
    throw new RangeError(`month addition is outside 0000..9999: ${iso} + ${deltaMonths}`)
  }
  const lastDay = daysInMonth(targetYear, targetMonth)
  const targetDay = Math.min(parsed.day, lastDay)
  return {
    date: format(targetYear, targetMonth, targetDay),
    clamped: targetDay !== parsed.day,
  }
}

/** firstDay を週の初めとする、その週の初日の日付。firstDay は月曜=1〜日曜=7。 */
export function startOfWeek(iso: string, firstDay: Weekday): IsoDate {
  if (!Number.isInteger(firstDay) || firstDay < 1 || firstDay > 7) {
    throw new RangeError(`invalid firstDay: ${firstDay}`)
  }
  const current = weekday(iso)
  const offset = (current - firstDay + 7) % 7
  return addDays(iso, -offset)
}
