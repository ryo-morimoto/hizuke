import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as fc from 'fast-check'
import * as calendar from './oracle/calendar.js'
import {
  BUSINESS_DEFAULTS,
  GENERAL_DEFAULTS,
  arbArbitraryInput,
  arbBaseAndToday,
  arbIsoDate,
  arbJapaneseInput,
  arbPolicy,
  arbSuggestContext,
  type TestPolicy,
} from './generators.js'

const SEED = 20261220

function sameArray(left: readonly unknown[], right: readonly unknown[]): boolean {
  return JSON.stringify(left) === JSON.stringify(right)
}

describe('verification kit: production からの独立', () => {
  it('oracle は何も import せず、Temporal も使わない', () => {
    const source = readFileSync(new URL('./oracle/calendar.ts', import.meta.url), 'utf8')
    expect(source).not.toMatch(/\bimport\b/)
    expect(source).not.toContain('Temporal')
    expect(source).not.toContain('hizuke')
  })

  it('generators は fast-check と oracle だけを import する', () => {
    const source = readFileSync(new URL('./generators.ts', import.meta.url), 'utf8')
    const specifiers = [...source.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)].map(
      (match) => match[1]!,
    )
    expect(specifiers.length).toBeGreaterThan(0)
    for (const specifier of specifiers) {
      expect(
        specifier === 'fast-check' || specifier.startsWith('./oracle/'),
        `unexpected import: ${specifier}`,
      ).toBe(true)
    }
    expect(source).not.toMatch(/@hizuke|packages\/hizuke|from ['"]hizuke['"]/)
  })

  it('VE-1b が import する oracle 関数と arbitrary の名前を公開している', async () => {
    const oracleExports: Record<string, unknown> = calendar
    for (const name of [
      'parseIso',
      'format',
      'addDays',
      'addMonthsClamped',
      'daysInMonth',
      'weekday',
      'isValid',
      'startOfWeek',
    ]) {
      expect(typeof oracleExports[name], name).toBe('function')
    }
    expect((await fc.sample(arbIsoDate, { numRuns: 1, seed: SEED }))[0]).toBeTypeOf('string')
    expect((await fc.sample(arbBaseAndToday, { numRuns: 1, seed: SEED }))[0]).toHaveProperty(
      'today',
    )
    expect((await fc.sample(arbPolicy, { numRuns: 1, seed: SEED }))[0]).toHaveProperty('weekStart')
    expect((await fc.sample(arbJapaneseInput, { numRuns: 1, seed: SEED }))[0]).toBeTypeOf('string')
    expect((await fc.sample(arbArbitraryInput, { numRuns: 1, seed: SEED }))[0]).toBeTypeOf(
      'string',
    )
    expect((await fc.sample(arbSuggestContext, { numRuns: 1, seed: SEED }))[0]).toHaveProperty(
      'policy',
    )
  })
})

describe('generator 品質: arbIsoDate', () => {
  it('1900〜2100 の実在する日付で、境界・うるう日・月末を十分に踏む', async () => {
    const dates = await fc.sample(arbIsoDate, { numRuns: 1200, seed: SEED })
    expect(dates).toHaveLength(1200)
    const parsed = dates.map((date) => {
      expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(calendar.isValid(date), date).toBe(true)
      const parts = calendar.parseIso(date)!
      expect(parts.year).toBeGreaterThanOrEqual(1900)
      expect(parts.year).toBeLessThanOrEqual(2100)
      expect(parts.month).toBeGreaterThanOrEqual(1)
      expect(parts.month).toBeLessThanOrEqual(12)
      expect(parts.day).toBeGreaterThanOrEqual(1)
      expect(parts.day).toBeLessThanOrEqual(calendar.daysInMonth(parts.year, parts.month))
      return { date, ...parts }
    })

    const leapDays = dates.filter((date) => date.endsWith('-02-29'))
    expect(leapDays.length).toBeGreaterThanOrEqual(20)
    expect(leapDays).toContain('2000-02-29')
    expect(leapDays).toContain('2024-02-29')

    const monthEnds = parsed.filter((parts) => {
      return parts.day === calendar.daysInMonth(parts.year, parts.month)
    })
    expect(monthEnds.length).toBeGreaterThanOrEqual(150)
    const monthEndKeys = new Set(
      monthEnds.map(
        (parts) => `${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`,
      ),
    )
    expect(monthEndKeys.has('01-31')).toBe(true)
    expect(monthEndKeys.has('02-28') || monthEndKeys.has('02-29')).toBe(true)
    expect(monthEndKeys.has('04-30')).toBe(true)
    expect(monthEndKeys.has('12-31')).toBe(true)

    expect(dates).toContain('1900-01-01')
    expect(dates).toContain('2100-12-31')
    expect(dates.some((date) => date.startsWith('1900-'))).toBe(true)
    expect(dates.some((date) => date.startsWith('2100-'))).toBe(true)
    expect(dates.some((date) => date.startsWith('1900-02-'))).toBe(true)
    expect(dates.some((date) => date.startsWith('2100-02-'))).toBe(true)
  })
})

describe('generator 品質: arbBaseAndToday / arbSuggestContext', () => {
  it('今日と基準日の前後・同日・境界を踏む', async () => {
    const pairs = await fc.sample(arbBaseAndToday, { numRuns: 800, seed: SEED })
    for (const pair of pairs) {
      expect(calendar.isValid(pair.today)).toBe(true)
      expect(calendar.isValid(pair.base)).toBe(true)
    }
    expect(pairs.some((pair) => pair.base === pair.today)).toBe(true)
    expect(pairs.some((pair) => pair.base < pair.today)).toBe(true)
    expect(pairs.some((pair) => pair.base > pair.today)).toBe(true)
    expect(pairs.some((pair) => pair.today === '1900-01-01')).toBe(true)
    expect(pairs.some((pair) => pair.today === '2100-12-31')).toBe(true)
    expect(pairs.some((pair) => pair.base.slice(0, 7) !== pair.today.slice(0, 7))).toBe(true)
  })

  it('arbSuggestContext が今日・基準日・policy を揃えて返す', async () => {
    const contexts = await fc.sample(arbSuggestContext, { numRuns: 200, seed: SEED })
    for (const context of contexts) {
      expect(calendar.isValid(context.today)).toBe(true)
      expect(calendar.isValid(context.base)).toBe(true)
      expect(context.policy).toHaveProperty('weekStart')
      expect(context.policy).toHaveProperty('defaults')
    }
    expect(new Set(contexts.map((context) => JSON.stringify(context.policy.weekStart))).size).toBeGreaterThan(1)
  })
})

describe('generator 品質: arbPolicy', () => {
  it('policy の全項目で全選択肢を十分に踏む', async () => {
    const policies = await fc.sample(arbPolicy, { numRuns: 1200, seed: SEED })
    expect(policies).toHaveLength(1200)
    const count = (predicate: (policy: TestPolicy) => boolean): number =>
      policies.filter(predicate).length
    const expectCovered = (
      label: string,
      predicate: (policy: TestPolicy) => boolean,
      minimum = 5,
    ): void => {
      expect(count(predicate), label).toBeGreaterThanOrEqual(minimum)
    }

    expectCovered('weekStart locale', (p) => p.weekStart === 'locale')
    expectCovered('weekStart iso', (p) => p.weekStart === 'iso')
    for (const day of [1, 2, 3, 4, 5, 6, 7] as const) {
      expectCovered(`weekStart ${day}`, (p) => p.weekStart === day)
    }

    expectCovered('weekReckoning pack', (p) => p.weekReckoning === 'pack')
    expectCovered('weekReckoning iso', (p) => p.weekReckoning === 'iso')
    for (const day of [1, 2, 3, 4, 5, 6, 7] as const) {
      expectCovered(`weekReckoning ${day}`, (p) => p.weekReckoning === day)
    }

    expectCovered('weekend locale', (p) => p.weekend === 'locale')
    for (const weekend of [[6, 7], [5, 6], [5], [6], [7], [1, 7]] as const) {
      expectCovered(`weekend ${weekend.join(',')}`, (p) =>
        Array.isArray(p.weekend) && sameArray(p.weekend, weekend),
      )
    }

    expectCovered('calendar gregory', (p) => p.calendar === 'gregory')
    expectCovered('calendar locale', (p) => p.calendar === 'locale')

    expectCovered('today device', (p) => p.today === 'device')
    expectCovered(
      'today date',
      (p) => typeof p.today === 'object' && 'date' in p.today && calendar.isValid(p.today.date),
    )
    for (const timeZone of ['Asia/Tokyo', 'UTC', 'America/New_York', 'Europe/London']) {
      expectCovered(
        `today timeZone ${timeZone}`,
        (p) => typeof p.today === 'object' && 'timeZone' in p.today && p.today.timeZone === timeZone,
      )
    }

    expectCovered('yearWindow fixed', (p) => p.yearWindow === 'fixed:1900..2100')
    expectCovered(
      'yearWindow relative',
      (p) =>
        typeof p.yearWindow === 'object' &&
        p.yearWindow.relative.from < 0 &&
        p.yearWindow.relative.to > 0,
    )

    expectCovered('monthOverflow clamp', (p) => p.monthOverflow === 'clamp')
    expectCovered('monthOverflow reject', (p) => p.monthOverflow === 'reject')

    for (const order of ['next-first', 'this-year-first'] as const) {
      for (const select of ['first', 'none'] as const) {
        expectCovered(`yearOmitted ${order}/${select}`, (p) =>
          p.yearOmitted.order === order && p.yearOmitted.select === select,
        )
      }
    }

    for (const readings of [
      [],
      ['day-of-month'],
      ['day-offset'],
      ['day-of-month', 'day-offset'],
      ['day-offset', 'day-of-month'],
    ] as const) {
      expectCovered(`bareNumber ${readings.join(',')}`, (p) =>
        sameArray(p.bareNumber, readings),
      )
    }

    for (const readings of [
      [],
      ['start-of-next-week'],
      ['plus-7-days'],
      ['start-of-next-week', 'plus-7-days'],
      ['plus-7-days', 'start-of-next-week'],
    ] as const) {
      expectCovered(`nextWeek ${readings.join(',')}`, (p) =>
        sameArray(p.nextWeek, readings),
      )
    }

    for (const readings of [
      [],
      ['weekday-of-next-week'],
      ['coming-weekday'],
      ['weekday-of-next-week', 'coming-weekday'],
      ['coming-weekday', 'weekday-of-next-week'],
    ] as const) {
      expectCovered(`nextWeekday ${readings.join(',')}`, (p) =>
        sameArray(p.nextWeekday, readings),
      )
    }

    for (const anchor of ['base', 'today', 'shift:base,relative:both'] as const) {
      expectCovered(`offsetAnchor ${anchor}`, (p) => p.offsetAnchor === anchor)
    }

    expectCovered('defaults general', (p) => sameArray(p.defaults, GENERAL_DEFAULTS))
    expectCovered('defaults business', (p) => sameArray(p.defaults, BUSINESS_DEFAULTS))
    expectCovered('defaults empty', (p) => p.defaults.length === 0)
    for (const token of [
      'today',
      'offset:+1d',
      'offset:+2d',
      'start-of-next-week',
      'offset:+7d',
      'end-of-month',
    ] as const) {
      expectCovered(`defaults token ${token}`, (p) => p.defaults.includes(token))
    }

    expectCovered('fuzzy on', (p) => p.fuzzy === 'on')
    expectCovered('fuzzy off', (p) => p.fuzzy === 'off')

    for (const reasons of [
      [],
      ['unreadable'],
      ['ambiguous'],
      ['unreadable', 'ambiguous'],
    ] as const) {
      expectCovered(`resolverReasons ${reasons.join(',')}`, (p) =>
        sameArray(p.resolverReasons, reasons),
      )
    }
  })
})

describe('generator 品質: arbJapaneseInput', () => {
  it('日本語の語彙・全角・漢数字・助詞・曖昧表現・境界を十分に踏む', async () => {
    const inputs = await fc.sample(arbJapaneseInput, { numRuns: 2500, seed: SEED })
    expect(inputs).toHaveLength(2500)
    for (const input of inputs) {
      expect(input.length).toBeGreaterThan(0)
    }
    const count = (pattern: RegExp): number =>
      inputs.filter((input) => pattern.test(input)).length
    const expectAtLeast = (label: string, pattern: RegExp, minimum: number): void => {
      expect(count(pattern), label).toBeGreaterThanOrEqual(minimum)
    }

    // 日の言い方・差分・週・月・年
    expectAtLeast(
      'day words',
      /^(今日|明日|あした|明後日|あさって|昨日|きのう|一昨日|おととい)/,
      80,
    )
    expectAtLeast('offset days', /日(後|遅れ|前|早め)/, 100)
    expectAtLeast('offset weeks', /週間(後|前|遅れ)/, 50)
    expectAtLeast('offset months', /(か月|ヶ月|ヵ月|カ月)(後|前)/, 50)
    expectAtLeast('offset years', /年(後|前)/, 20)

    // 週・曜日・週末・月末
    expectAtLeast('exact 来週', /^来週$/, 20)
    expectAtLeast('exact 再来週', /^再来週$/, 20)
    expectAtLeast('next weekday', /^次の[月火水木金土日]曜$/, 10)
    expectAtLeast('weekday of next week', /^来週の[月火水木金土日]曜/, 20)
    expectAtLeast('this weekend', /今週末/, 10)
    expectAtLeast('month end', /月末/, 80)

    // 月日の形・数字だけ
    expectAtLeast('M/D', /[0-9０-９]+[/／][0-9０-９]+/, 50)
    expectAtLeast('M月D日', /[0-9０-９一二三四五六七八九十]+月[0-9０-９一二三四五六七八九十]+日/, 50)
    expectAtLeast('bare number', /^[0-9０-９]+$/, 20)
    expectAtLeast('day of month', /^[0-9０-９一二三四五六七八九十]+日[には]?$/, 30)

    // 境界と表記ゆれ
    expectAtLeast('leap day', /(2月29日|2[/／]29|2024年2月29日|2024[/／]2[/／]29)/, 10)
    expectAtLeast('1900 boundary', /1900/, 3)
    expectAtLeast('2100 boundary', /2100/, 3)
    expectAtLeast('nonexistent date', /(2月30日|2[/／]30)/, 3)
    expectAtLeast('full-width', /[\uFF10-\uFF19\uFF0F]/, 30)
    expectAtLeast('kanji numerals', /[一二三四五六七八九十]+(日|週間|か月|ヶ月|ヵ月|カ月|年|月)/, 100)
    expectAtLeast('particles', /(に|は|まで)$/, 200)
  })
})

describe('generator 品質: arbArbitraryInput / seed 再現性 / fuzz', () => {
  it('任意文字列が空・制御文字・Unicode・長い文字列を含む', async () => {
    const strings = await fc.sample(arbArbitraryInput, { numRuns: 800, seed: SEED })
    expect(strings).toHaveLength(800)
    expect(strings.some((value) => value === '')).toBe(true)
    expect(strings.some((value) => /[\u0000-\u001F]/.test(value))).toBe(true)
    expect(strings.some((value) => /[\u0080-\uFFFF]/.test(value))).toBe(true)
    expect(strings.some((value) => value.length >= 30)).toBe(true)
    expect(new Set(strings).size).toBeGreaterThan(300)
  })

  it('同じ seed なら同じ列を返す', async () => {
    const cases: [string, fc.Arbitrary<unknown>, number][] = [
      ['arbIsoDate', arbIsoDate, 100],
      ['arbPolicy', arbPolicy, 100],
      ['arbJapaneseInput', arbJapaneseInput, 100],
      ['arbArbitraryInput', arbArbitraryInput, 100],
      ['arbSuggestContext', arbSuggestContext, 50],
    ]
    for (const [name, arbitrary, numRuns] of cases) {
      const first = await fc.sample(arbitrary, { numRuns, seed: 424242 })
      const second = await fc.sample(arbitrary, { numRuns, seed: 424242 })
      expect(second, name).toEqual(first)
    }
    const seedA = await fc.sample(arbJapaneseInput, { numRuns: 20, seed: 1 })
    const seedB = await fc.sample(arbJapaneseInput, { numRuns: 20, seed: 2 })
    expect(seedB).not.toEqual(seedA)
  })

  it('任意文字列入力で fast-check の fuzz が走る', async () => {
    await fc.assert(
      fc.property(arbArbitraryInput, (input) => {
        expect(typeof input).toBe('string')
        expect(input.length).toBeLessThanOrEqual(512)
        return true
      }),
      { seed: SEED, numRuns: 300 },
    )
  })
})
