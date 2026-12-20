import { describe, expect, it } from 'vitest'
import {
  addDays,
  addMonthsClamped,
  daysInMonth,
  format,
  isValid,
  parseIso,
  startOfWeek,
  weekday,
  type CalendarDate,
  type Weekday,
} from './calendar.js'

interface TemporalPlainDate {
  readonly year: number
  readonly month: number
  readonly day: number
  readonly dayOfWeek: number
  add(
    duration: { days?: number; months?: number },
    options?: { overflow?: 'constrain' | 'reject' },
  ): TemporalPlainDate
  toString(): string
}

interface TemporalNamespace {
  PlainDate: { from(input: string): TemporalPlainDate }
}

function temporalDate(iso: string): TemporalPlainDate {
  const TemporalApi = (globalThis as unknown as { Temporal?: TemporalNamespace }).Temporal
  if (TemporalApi === undefined) {
    throw new Error('Node 26.15.1 native Temporal is required for oracle cross-checks')
  }
  return TemporalApi.PlainDate.from(iso)
}

function isLeapYearOracle(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

describe('oracle calendar: parseIso / format / isValid', () => {
  it('正しい ISO 日付を往復できる', () => {
    const samples = ['1900-01-01', '1900-02-28', '2000-02-29', '2024-02-29', '2100-12-31']
    for (const iso of samples) {
      const parsed = parseIso(iso)
      expect(parsed).not.toBeNull()
      expect(format(parsed!)).toBe(iso)
      expect(isValid(iso)).toBe(true)
      expect(isValid(parsed!.year, parsed!.month, parsed!.day)).toBe(true)
      expect(format(parsed!.year, parsed!.month, parsed!.day)).toBe(iso)
    }
  })

  it('形の違う文字列と存在しない日付を拒否する', () => {
    const invalidStrings = [
      '',
      '2026-2-3',
      '2026/12/31',
      '2026-12-32',
      '2026-13-01',
      '2026-00-10',
      '2026-02-29',
      '2026-02-30',
      'abcd-ef-gh',
    ]
    for (const iso of invalidStrings) {
      expect(parseIso(iso), iso).toBeNull()
      expect(isValid(iso), iso).toBe(false)
    }
    expect(isValid(2026, 2, 29)).toBe(false)
    expect(isValid(2100, 2, 29)).toBe(false)
    expect(isValid(1900, 2, 29)).toBe(false)
    expect(isValid(2024, 2, 29)).toBe(true)
    expect(isValid(2000, 2, 29)).toBe(true)
    expect(() => format(2026, 2, 30)).toThrow(RangeError)
  })

  it('daysInMonth が閏年（1900/2000/2100）と月末を正しく返す', () => {
    expect(daysInMonth(1900, 2)).toBe(28)
    expect(daysInMonth(2000, 2)).toBe(29)
    expect(daysInMonth(2100, 2)).toBe(28)
    expect(daysInMonth(2024, 2)).toBe(29)
    expect(daysInMonth(2026, 2)).toBe(28)
    expect(daysInMonth(2026, 4)).toBe(30)
    expect(daysInMonth(2026, 1)).toBe(31)
    expect(daysInMonth(2026, 12)).toBe(31)
    for (let year = 1900; year <= 2100; year += 1) {
      expect(daysInMonth(year, 2), String(year)).toBe(isLeapYearOracle(year) ? 29 : 28)
    }
    expect(() => daysInMonth(2026, 0)).toThrow(RangeError)
    expect(() => daysInMonth(2026, 13)).toThrow(RangeError)
  })
})

describe('oracle calendar: weekday / addDays / addMonthsClamped / startOfWeek', () => {
  it('曜日を ISO 8601（月曜=1〜日曜=7）で返す', () => {
    expect(weekday('1900-01-01')).toBe(1)
    expect(weekday('2000-01-01')).toBe(6)
    expect(weekday('2024-02-29')).toBe(4)
    expect(weekday('2026-12-17')).toBe(4)
    expect(weekday({ year: 2026, month: 12, day: 17 } satisfies CalendarDate)).toBe(4)
  })

  it('年跨ぎ・月末・閏年をまたいで日数を足し引きする', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
    expect(addDays('1900-02-28', 1)).toBe('1900-03-01')
    expect(addDays('2000-02-28', 1)).toBe('2000-02-29')
    expect(addDays('2000-02-29', 1)).toBe('2000-03-01')
    expect(addDays('2100-02-28', 1)).toBe('2100-03-01')
    expect(addDays('2024-02-29', -1)).toBe('2024-02-28')
    expect(addDays('2026-12-17', 0)).toBe('2026-12-17')
  })

  it('addMonthsClamped が月末へ寄せたかどうかを返す', () => {
    expect(addMonthsClamped('2026-01-31', 1)).toEqual({ date: '2026-02-28', clamped: true })
    expect(addMonthsClamped('2024-01-31', 1)).toEqual({ date: '2024-02-29', clamped: true })
    expect(addMonthsClamped('2026-03-31', -1)).toEqual({ date: '2026-02-28', clamped: true })
    expect(addMonthsClamped('2026-01-15', 1)).toEqual({ date: '2026-02-15', clamped: false })
    expect(addMonthsClamped('2026-12-31', 2)).toEqual({ date: '2027-02-28', clamped: true })
    expect(addMonthsClamped('2026-01-31', -2)).toEqual({ date: '2025-11-30', clamped: true })
    expect(addMonthsClamped('2024-02-29', 12)).toEqual({ date: '2025-02-28', clamped: true })
    expect(addMonthsClamped('2024-02-29', -12)).toEqual({ date: '2023-02-28', clamped: true })
    expect(addMonthsClamped('2026-01-31', 0)).toEqual({ date: '2026-01-31', clamped: false })
  })

  it('startOfWeek が firstDay に合わせて週の初日を返す', () => {
    expect(startOfWeek('2026-12-17', 1)).toBe('2026-12-14')
    expect(startOfWeek('2026-12-17', 7)).toBe('2026-12-13')
    expect(startOfWeek('2026-12-17', 4)).toBe('2026-12-17')
    expect(startOfWeek('2026-12-20', 1)).toBe('2026-12-14')
    expect(startOfWeek('2026-12-20', 7)).toBe('2026-12-20')
    expect(startOfWeek('2026-01-01', 1)).toBe('2025-12-29')
    const firstDays: Weekday[] = [1, 2, 3, 4, 5, 6, 7]
    for (const firstDay of firstDays) {
      const start = startOfWeek('2026-12-17', firstDay)
      expect(weekday(start)).toBe(firstDay)
      expect(start <= '2026-12-17').toBe(true)
      expect(addDays(start, 6) >= '2026-12-17').toBe(true)
    }
    expect(() => startOfWeek('2026-12-17', 8 as Weekday)).toThrow(RangeError)
  })
})

describe('oracle calendar: Node 26.15.1 native Temporal とのクロスチェック', () => {
  it('全月の境界と代表日で weekday・addDays・addMonthsClamped が一致する', () => {
    const dates = new Set<string>()
    for (let year = 1900; year <= 2100; year += 1) {
      for (let month = 1; month <= 12; month += 1) {
        const lastDay = daysInMonth(year, month)
        dates.add(format(year, month, 1))
        dates.add(format(year, month, lastDay))
        dates.add(format(year, month, Math.min(15, lastDay)))
      }
    }
    // 決定論的な擬似乱数で月内の残りの日も混ぜる。
    let state = 0x9e3779b9
    const nextState = (): number => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return state
    }
    for (let index = 0; index < 400; index += 1) {
      const year = 1900 + (nextState() % 201)
      const month = 1 + (nextState() % 12)
      const day = 1 + (nextState() % daysInMonth(year, month))
      dates.add(format(year, month, day))
    }

    for (const iso of dates) {
      const temporal = temporalDate(iso)
      expect(weekday(iso), `weekday ${iso}`).toBe(temporal.dayOfWeek)
      expect(addDays(iso, 0), `addDays 0 ${iso}`).toBe(temporal.toString())
      expect(addDays(iso, 1), `addDays +1 ${iso}`).toBe(
        temporal.add({ days: 1 }, { overflow: 'reject' }).toString(),
      )
      expect(addDays(iso, -1), `addDays -1 ${iso}`).toBe(
        temporal.add({ days: -1 }, { overflow: 'reject' }).toString(),
      )
    }

    const monthEnds: string[] = []
    for (let year = 1900; year <= 2100; year += 1) {
      for (let month = 1; month <= 12; month += 1) {
        monthEnds.push(format(year, month, daysInMonth(year, month)))
      }
    }
    const deltas = [-25, -13, -2, -1, 0, 1, 2, 13, 25]
    for (const iso of monthEnds) {
      const parsed = parseIso(iso)!
      for (const months of deltas) {
        const result = addMonthsClamped(iso, months)
        const expected = temporalDate(iso)
          .add({ months }, { overflow: 'constrain' })
          .toString()
        expect(result.date, `addMonthsClamped ${iso} ${months}`).toBe(expected)
        const resultParsed = parseIso(result.date)!
        expect(result.clamped, `clamped ${iso} ${months}`).toBe(resultParsed.day !== parsed.day)
      }
    }
  })

  it('大きな日数の加算も Temporal と一致する', () => {
    const samples = ['1900-01-01', '2000-02-29', '2026-12-17', '2100-12-31']
    const deltas = [-73049, -366, -365, 0, 365, 366, 73048]
    for (const iso of samples) {
      const temporal = temporalDate(iso)
      for (const delta of deltas) {
        const target = addDays(iso, delta)
        if (target >= '1900-01-01' && target <= '2100-12-31') {
          expect(target, `${iso} + ${delta}`).toBe(
            temporal.add({ days: delta }, { overflow: 'reject' }).toString(),
          )
        }
      }
    }
  })
})
