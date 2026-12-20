import { describe, expect, it } from 'vitest'
import {
  addDays,
  addMonths,
  addMonthsClamped,
  addWeeks,
  addYears,
  daysInMonth,
  endOfMonth,
  formatDate,
  getWeekInfo,
  isValidDate,
  parseIso,
  startOfWeek,
  todayIsoDate,
  weekdayNumber,
  MAX_YEAR,
  MIN_YEAR,
} from '../packages/hizuke/src/calendar.js'
import { resolvePolicy } from '../packages/hizuke/src/policy.js'

interface TemporalPlainDate {
  readonly year: number
  readonly month: number
  readonly day: number
  readonly dayOfWeek: number
  add(
    duration: { days?: number; weeks?: number; months?: number; years?: number },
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
    throw new Error('Node 26 native Temporal is required for calendar cross-checks')
  }
  return TemporalApi.PlainDate.from(iso)
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

describe('層0 日付の値（パース・整形・存在しない日の拒否）', () => {
  it('正しい ISO 日付を往復し、両端の年を受け付ける [I-1]', () => {
    const samples = [
      '1900-01-01',
      '1900-02-28',
      '2000-02-29',
      '2024-02-29',
      '2026-12-17',
      '2100-12-31',
    ]
    for (const iso of samples) {
      const parsed = parseIso(iso)
      expect(parsed, iso).not.toBeNull()
      expect(formatDate(parsed!.year, parsed!.month, parsed!.day)).toBe(iso)
      expect(isValidDate(parsed!.year, parsed!.month, parsed!.day)).toBe(true)
    }
  })

  it('形の違う値・存在しない日・年の範囲外を拒否する [I-1]', () => {
    const invalid = [
      '',
      '2026-2-3',
      '2026/12/31',
      '2026-12-25T00:00:00',
      ' 2026-12-25',
      '2026-00-10',
      '2026-13-01',
      '2026-02-29',
      '2026-02-30',
      '1900-02-29',
      '2100-02-29',
      '1899-12-31',
      '2101-01-01',
      '0000-01-01',
      '9999-12-31',
      'abcd-ef-gh',
    ]
    for (const iso of invalid) {
      expect(parseIso(iso), iso).toBeNull()
    }
    expect(isValidDate(1899, 12, 31)).toBe(false)
    expect(isValidDate(2101, 1, 1)).toBe(false)
    expect(isValidDate(2024, 2, 29)).toBe(true)
    expect(isValidDate(2000, 2, 29)).toBe(true)
    expect(isValidDate(1900, 2, 29)).toBe(false)
    expect(isValidDate(2100, 2, 29)).toBe(false)
    expect(() => formatDate(2026, 2, 30)).toThrow(RangeError)
    expect(() => formatDate(1899, 12, 31)).toThrow(RangeError)
    expect(() => formatDate(2101, 1, 1)).toThrow(RangeError)
  })

  it('月の日数がうるう年（1900・2000・2100）と月末を正しく返す', () => {
    expect(daysInMonth(1900, 2)).toBe(28)
    expect(daysInMonth(2000, 2)).toBe(29)
    expect(daysInMonth(2100, 2)).toBe(28)
    expect(daysInMonth(2024, 2)).toBe(29)
    expect(daysInMonth(2026, 2)).toBe(28)
    expect(daysInMonth(2026, 4)).toBe(30)
    expect(daysInMonth(2026, 1)).toBe(31)
    expect(daysInMonth(2026, 12)).toBe(31)
    for (let year = MIN_YEAR; year <= MAX_YEAR; year += 1) {
      expect(daysInMonth(year, 2), String(year)).toBe(isLeapYear(year) ? 29 : 28)
    }
    expect(() => daysInMonth(2026, 0)).toThrow(RangeError)
    expect(() => daysInMonth(2026, 13)).toThrow(RangeError)
    expect(() => daysInMonth(MIN_YEAR - 1, 1)).toThrow(RangeError)
    expect(() => daysInMonth(MAX_YEAR + 1, 1)).toThrow(RangeError)
  })
})

describe('層0 曜日・日/週/月/年の加減算', () => {
  it('曜日を ISO 8601（月曜=1〜日曜=7）で返す', () => {
    expect(weekdayNumber('1900-01-01')).toBe(1)
    expect(weekdayNumber('2000-01-01')).toBe(6)
    expect(weekdayNumber('2024-02-29')).toBe(4)
    expect(weekdayNumber('2026-12-17')).toBe(4)
    expect(weekdayNumber('2026-12-20')).toBe(7)
    expect(() => weekdayNumber('2026-02-30')).toThrow(RangeError)
  })

  it('年跨ぎ・月末・うるう年をまたいで日と週を足し引きする', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
    expect(addDays('1900-02-28', 1)).toBe('1900-03-01')
    expect(addDays('2000-02-28', 1)).toBe('2000-02-29')
    expect(addDays('2000-02-29', 1)).toBe('2000-03-01')
    expect(addDays('2100-02-28', 1)).toBe('2100-03-01')
    expect(addDays('2024-02-29', -1)).toBe('2024-02-28')
    expect(addDays('2026-12-17', 0)).toBe('2026-12-17')
    expect(addWeeks('2026-12-17', 2)).toBe('2026-12-31')
    expect(addWeeks('2026-12-17', -2)).toBe('2026-12-03')
    expect(addWeeks('2026-12-31', 1)).toBe('2027-01-07')
    expect(addWeeks('1900-01-01', 0)).toBe('1900-01-01')
    expect(() => addDays('1899-12-31', 1)).toThrow(RangeError)
    expect(() => addDays('2100-12-31', 1)).toThrow(RangeError)
    expect(() => addDays('2026-12-17', 1.5)).toThrow(RangeError)
    expect(() => addWeeks('2100-12-31', 1)).toThrow(RangeError)
    expect(() => addWeeks('2026-12-17', 1.5)).toThrow(RangeError)
  })

  it('月を足し、月末へ寄せた印を返し、reject で存在しない日を拒否する', () => {
    expect(addMonthsClamped('2026-01-31', 1)).toEqual({ date: '2026-02-28', clamped: true })
    expect(addMonthsClamped('2024-01-31', 1)).toEqual({ date: '2024-02-29', clamped: true })
    expect(addMonthsClamped('2026-03-31', -1)).toEqual({ date: '2026-02-28', clamped: true })
    expect(addMonthsClamped('2026-01-15', 1)).toEqual({ date: '2026-02-15', clamped: false })
    expect(addMonthsClamped('2026-12-31', 2)).toEqual({ date: '2027-02-28', clamped: true })
    expect(addMonthsClamped('2026-01-31', -2)).toEqual({ date: '2025-11-30', clamped: true })
    expect(addMonthsClamped('2026-01-31', 0)).toEqual({ date: '2026-01-31', clamped: false })

    expect(() => addMonths('2026-01-31', 1, 'reject')).toThrow(RangeError)
    expect(addMonths('2026-01-15', 1, 'reject')).toEqual({
      date: '2026-02-15',
      clamped: false,
    })
  })

  it('年を足し、うるう日を月末へ寄せた印を返し、reject で拒否する', () => {
    expect(addYears('2024-02-29', 1)).toEqual({ date: '2025-02-28', clamped: true })
    expect(addYears('2024-02-29', 4)).toEqual({ date: '2028-02-29', clamped: false })
    expect(addYears('2024-02-29', -1)).toEqual({ date: '2023-02-28', clamped: true })
    expect(addYears('2026-12-17', 1)).toEqual({ date: '2027-12-17', clamped: false })
    expect(() => addYears('2024-02-29', 1, 'reject')).toThrow(RangeError)
    expect(() => addYears('2100-01-01', 1)).toThrow(RangeError)
    expect(() => addYears('2026-12-17', 0.5)).toThrow(RangeError)
  })

  it('週の初日と月末を返す', () => {
    expect(startOfWeek('2026-12-17', 1)).toBe('2026-12-14')
    expect(startOfWeek('2026-12-17', 7)).toBe('2026-12-13')
    expect(startOfWeek('2026-12-17', 4)).toBe('2026-12-17')
    expect(startOfWeek('2026-12-20', 1)).toBe('2026-12-14')
    expect(startOfWeek('2026-12-20', 7)).toBe('2026-12-20')
    expect(startOfWeek('2026-01-01', 1)).toBe('2025-12-29')
    expect(endOfMonth('2026-12-17')).toBe('2026-12-31')
    expect(endOfMonth('2026-01-31', 1)).toBe('2026-02-28')
    expect(endOfMonth('2024-01-31', 1)).toBe('2024-02-29')
    expect(() => startOfWeek('2026-12-17', 8)).toThrow(RangeError)
    expect(() => endOfMonth('1900-01-31', -1)).toThrow(RangeError)
  })
})

describe('層0 今日の取得', () => {
  it('時差を指定してグレゴリオ暦の今日を返す', () => {
    const now = new Date('2026-12-17T15:30:00Z')
    expect(todayIsoDate({ now, timeZone: 'Asia/Tokyo' })).toBe('2026-12-18')
    expect(todayIsoDate({ now, timeZone: 'America/Los_Angeles' })).toBe('2026-12-17')
    expect(todayIsoDate({ now, timeZone: 'UTC' })).toBe('2026-12-17')
    expect(
      todayIsoDate({
        now: new Date('2026-12-31T15:00:00Z'),
        timeZone: 'Asia/Tokyo',
      }),
    ).toBe('2027-01-01')
  })

  it('既定は端末の地方時で、不正な日付・時差・年の範囲外を拒否する', () => {
    expect(parseIso(todayIsoDate())).not.toBeNull()
    expect(() => todayIsoDate({ now: new Date('invalid') })).toThrow(RangeError)
    expect(() =>
      todayIsoDate({ now: new Date('2026-12-17T00:00:00Z'), timeZone: 'Not/AZone' }),
    ).toThrow(RangeError)
    expect(() =>
      todayIsoDate({ now: new Date('1899-12-31T12:00:00Z'), timeZone: 'UTC' }),
    ).toThrow(RangeError)
  })
})

describe('層0 週情報と getWeekInfo が無い環境の扱い [D-133]', () => {
  it('ロケールと -u-fw- の週の初日・週末を ISO の曜日番号で返す', () => {
    expect(getWeekInfo('ja-JP')).toEqual({ firstDay: 7, weekend: [6, 7] })
    expect(getWeekInfo('ja-JP-u-fw-mon')).toEqual({ firstDay: 1, weekend: [6, 7] })
    expect(getWeekInfo('en-US')).toEqual({ firstDay: 7, weekend: [6, 7] })
    expect(getWeekInfo('en-GB')).toEqual({ firstDay: 1, weekend: [6, 7] })
    expect(getWeekInfo('ar-EG')).toEqual({ firstDay: 6, weekend: [5, 6] })
    expect(getWeekInfo('fa-IR')).toEqual({ firstDay: 6, weekend: [5] })
  })

  it('不正なタグは RangeError にする', () => {
    expect(() => getWeekInfo('not a locale')).toThrow(RangeError)
  })

  it('getWeekInfo が無い環境では undefined を返し、明示の週設定が無ければエラーにする', () => {
    const original = Object.getOwnPropertyDescriptor(
      Intl.Locale.prototype,
      'getWeekInfo',
    )
    try {
      Object.defineProperty(Intl.Locale.prototype, 'getWeekInfo', {
        value: undefined,
        configurable: true,
      })
      expect(getWeekInfo('ja-JP')).toBeUndefined()
      expect(() => resolvePolicy({ locale: 'ja-JP' })).toThrow(Error)
      const explicit = resolvePolicy({
        locale: 'ja-JP',
        policy: { weekStart: 'mon', weekend: ['sat', 'sun'] },
      })
      expect(explicit.weekStart).toBe('mon')
      expect(explicit.weekend).toEqual(['sat', 'sun'])
      expect(explicit.weekReckoning).toBe('mon')
    } finally {
      if (original === undefined) {
        delete (Intl.Locale.prototype as unknown as Record<string, unknown>).getWeekInfo
      } else {
        Object.defineProperty(Intl.Locale.prototype, 'getWeekInfo', original)
      }
    }
  })
})

describe('層0 の計算を Node 26 の組み込み Temporal と突き合わせる', () => {
  it('全月の境界と代表日で曜日・日/週/月の加減算が一致する', () => {
    const dates = new Set<string>()
    for (let year = MIN_YEAR; year <= MAX_YEAR; year += 1) {
      for (let month = 1; month <= 12; month += 1) {
        const lastDay = daysInMonth(year, month)
        dates.add(formatDate(year, month, 1))
        dates.add(formatDate(year, month, lastDay))
        dates.add(formatDate(year, month, Math.min(15, lastDay)))
      }
    }
    let state = 0x9e3779b9
    const nextState = (): number => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      return state
    }
    for (let index = 0; index < 400; index += 1) {
      const year = MIN_YEAR + (nextState() % 201)
      const month = 1 + (nextState() % 12)
      const day = 1 + (nextState() % daysInMonth(year, month))
      dates.add(formatDate(year, month, day))
    }

    for (const iso of dates) {
      const temporal = temporalDate(iso)
      expect(weekdayNumber(iso), `weekday ${iso}`).toBe(temporal.dayOfWeek)
      const expectShift = (
        label: string,
        compute: () => string,
        expected: TemporalPlainDate,
      ): void => {
        const target = parseIso(expected.toString())
        if (target === null) {
          expect(compute, label).toThrow(RangeError)
        } else {
          expect(compute(), label).toBe(expected.toString())
        }
      }
      expect(addDays(iso, 0), `addDays 0 ${iso}`).toBe(temporal.toString())
      expectShift(`addDays +1 ${iso}`, () => addDays(iso, 1), temporal.add({ days: 1 }))
      expectShift(`addDays -1 ${iso}`, () => addDays(iso, -1), temporal.add({ days: -1 }))
      expectShift(`addWeeks +1 ${iso}`, () => addWeeks(iso, 1), temporal.add({ weeks: 1 }))
    }

    const monthEnds: string[] = []
    for (let year = MIN_YEAR; year <= MAX_YEAR; year += 1) {
      for (let month = 1; month <= 12; month += 1) {
        monthEnds.push(formatDate(year, month, daysInMonth(year, month)))
      }
    }
    const deltas = [-25, -13, -2, -1, 0, 1, 2, 13, 25]
    for (const iso of monthEnds) {
      const parsed = parseIso(iso)!
      for (const months of deltas) {
        const totalMonths = parsed.year * 12 + (parsed.month - 1) + months
        const targetYear = Math.floor(totalMonths / 12)
        if (targetYear < MIN_YEAR || targetYear > MAX_YEAR) {
          expect(() => addMonths(iso, months), `${iso} + ${months}`).toThrow(RangeError)
          continue
        }
        const result = addMonths(iso, months, 'clamp')
        const expected = temporalDate(iso)
          .add({ months }, { overflow: 'constrain' })
          .toString()
        expect(result.date, `addMonths clamp ${iso} ${months}`).toBe(expected)
        const targetMonth = ((totalMonths % 12) + 12) % 12 + 1
        const clamped = parsed.day > daysInMonth(targetYear, targetMonth)
        expect(result.clamped, `clamped ${iso} ${months}`).toBe(clamped)
        if (clamped) {
          expect(() => addMonths(iso, months, 'reject')).toThrow(RangeError)
          expect(() =>
            temporalDate(iso).add({ months }, { overflow: 'reject' }),
          ).toThrow(RangeError)
        } else {
          expect(addMonths(iso, months, 'reject')).toEqual({
            date: expected,
            clamped: false,
          })
        }
      }
    }
  })

  it('うるう日と年跨ぎの年加算・大きな日数の加算が Temporal と一致する', () => {
    for (const iso of ['2024-02-29', '2023-02-28', '2026-12-31', '2000-02-29']) {
      const temporal = temporalDate(iso)
      for (const years of [-4, -1, 0, 1, 4]) {
        const expected = temporal
          .add({ years }, { overflow: 'constrain' })
          .toString()
        expect(addYears(iso, years), `addYears ${iso} ${years}`).toEqual({
          date: expected,
          clamped: parseIso(expected)!.day !== parseIso(iso)!.day,
        })
      }
      for (const days of [-366, -365, 365, 366]) {
        expect(addDays(iso, days), `addDays ${iso} ${days}`).toBe(
          temporal.add({ days }, { overflow: 'reject' }).toString(),
        )
      }
    }
  })
})
