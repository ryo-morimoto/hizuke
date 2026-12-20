/**
 * 層 0 の暦の計算（グレゴリオ暦・ISO 8601）。
 * 依存を持たず、Temporal も使わない（D-118）。
 */

export interface CalendarParts {
  year: number
  month: number
  day: number
}

const MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
}

export function daysInMonth(year: number, month: number): number {
  if (!Number.isInteger(year)) throw new RangeError(`invalid year: ${year}`)
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError(`invalid month: ${month}`)
  }
  if (month === 2 && isLeapYear(year)) return 29
  return MONTH_DAYS[month - 1]!
}

export function isValidDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || year < 0 || year > 9999) return false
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
export function weekdayNumber(iso: string): number {
  const parsed = parseIso(iso)
  if (parsed === null) throw new RangeError(`invalid date: ${iso}`)
  const days = daysFromCivil(parsed.year, parsed.month, parsed.day)
  return ((((days + 3) % 7) + 7) % 7) + 1
}

export function addDays(iso: string, delta: number): string {
  const parsed = parseIso(iso)
  if (parsed === null) throw new RangeError(`invalid date: ${iso}`)
  if (!Number.isInteger(delta)) throw new RangeError(`invalid day delta: ${delta}`)
  const result = civilFromDays(daysFromCivil(parsed.year, parsed.month, parsed.day) + delta)
  return formatDate(result.year, result.month, result.day)
}

export interface MonthAddResult {
  date: string
  clamped: boolean
}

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
    date: formatDate(targetYear, targetMonth, targetDay),
    clamped: targetDay !== parsed.day,
  }
}

export function startOfWeek(iso: string, firstDay: number): string {
  if (!Number.isInteger(firstDay) || firstDay < 1 || firstDay > 7) {
    throw new RangeError(`invalid firstDay: ${firstDay}`)
  }
  const current = weekdayNumber(iso)
  const offset = (current - firstDay + 7) % 7
  return addDays(iso, -offset)
}

export function endOfMonth(iso: string, deltaMonths = 0): string {
  const parsed = parseIso(iso)
  if (parsed === null) throw new RangeError(`invalid date: ${iso}`)
  const totalMonths = parsed.year * 12 + (parsed.month - 1) + deltaMonths
  const targetYear = Math.floor(totalMonths / 12)
  const targetMonth = ((totalMonths % 12) + 12) % 12 + 1
  return formatDate(targetYear, targetMonth, daysInMonth(targetYear, targetMonth))
}
