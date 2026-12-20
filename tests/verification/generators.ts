/**
 * VE-1a の入力生成器。仕様（tests/acceptance/features/ と data/decisions.yaml・
 * data/policies.yaml）の語彙と境界から作る。production の実装は見ない。
 * fast-check 5.0.1 の ESM API だけを使う。
 */
import * as fc from 'fast-check'
import {
  addDays,
  daysInMonth,
  format,
  isValid,
  type IsoDate,
  type Weekday,
} from './oracle/calendar.js'

export type { IsoDate, Weekday }

// ── 日付 ──

const MIN_ISO: IsoDate = '1900-01-01'
const MAX_ISO: IsoDate = '2100-12-31'

const EDGE_DATES: readonly IsoDate[] = [
  '1900-01-01',
  '1900-02-28',
  '1900-03-01',
  '2000-02-29',
  '2024-02-29',
  '2026-01-31',
  '2026-02-28',
  '2026-12-31',
  '2027-01-01',
  '2096-02-29',
  '2100-02-28',
  '2100-03-01',
  '2100-12-31',
]

const LEAP_YEARS: number[] = []
for (let year = 1900; year <= 2100; year += 1) {
  if (isValid(year, 2, 29)) LEAP_YEARS.push(year)
}

const arbUniformIsoDate: fc.Arbitrary<IsoDate> = fc
  .integer({ min: 1900, max: 2100 })
  .chain((year) =>
    fc.integer({ min: 1, max: 12 }).chain((month) =>
      fc
        .integer({ min: 1, max: daysInMonth(year, month) })
        .map((day) => format(year, month, day)),
    ),
  )

const arbMonthEndDate: fc.Arbitrary<IsoDate> = fc
  .integer({ min: 1900, max: 2100 })
  .chain((year) =>
    fc
      .integer({ min: 1, max: 12 })
      .map((month) => format(year, month, daysInMonth(year, month))),
  )

const arbLeapDayDate: fc.Arbitrary<IsoDate> = fc
  .constantFrom(...LEAP_YEARS)
  .map((year) => format(year, 2, 29))

/** 1900〜2100 の実在する日付（`YYYY-MM-DD`）。境界・月末・うるう日を重み付けする。 */
export const arbIsoDate: fc.Arbitrary<IsoDate> = fc.oneof(
  { weight: 3, arbitrary: arbUniformIsoDate },
  { weight: 2, arbitrary: fc.constantFrom(...EDGE_DATES) },
  { weight: 2, arbitrary: arbMonthEndDate },
  { weight: 1, arbitrary: arbLeapDayDate },
)

export interface BaseAndToday {
  today: IsoDate
  base: IsoDate
}

const NEAR_DAY_DELTAS = [
  -400, -366, -365, -32, -31, -30, -29, -28, -8, -7, -2, -1, 0, 1, 2, 7, 8, 28, 29, 30, 31, 32, 365,
  366, 400,
] as const

function clampIsoRange(iso: IsoDate): IsoDate {
  if (iso < MIN_ISO) return MIN_ISO
  if (iso > MAX_ISO) return MAX_ISO
  return iso
}

const arbNearBaseAndToday: fc.Arbitrary<BaseAndToday> = fc
  .tuple(arbIsoDate, fc.constantFrom(...NEAR_DAY_DELTAS))
  .map(([today, delta]) => ({
    today,
    base: clampIsoRange(addDays(today, delta)),
  }))

const arbIndependentBaseAndToday: fc.Arbitrary<BaseAndToday> = fc
  .tuple(arbIsoDate, arbIsoDate)
  .map(([today, base]) => ({ today, base }))

/** 今日と基準日の組。同じ日・前後・月末/うるう年をまたぐ近い日・無関係な日を含む。 */
export const arbBaseAndToday: fc.Arbitrary<BaseAndToday> = fc.oneof(
  { weight: 4, arbitrary: arbIndependentBaseAndToday },
  { weight: 4, arbitrary: arbNearBaseAndToday },
  { weight: 2, arbitrary: arbIsoDate.map((today) => ({ today, base: today })) },
)

// ── policy の値（data/policies.yaml の options / choices から） ──

export type WeekStartPolicy = 'locale' | 'iso' | Weekday
export type WeekReckoningPolicy = 'pack' | 'iso' | Weekday
export type WeekendPolicy = 'locale' | Weekday[]
export type CalendarPolicy = 'gregory' | 'locale'
export type TodayPolicy = 'device' | { date: IsoDate } | { timeZone: string }
export type YearWindowPolicy = 'fixed:1900..2100' | { relative: { from: number; to: number } }
export type MonthOverflowPolicy = 'clamp' | 'reject'
export type YearOmittedOrder = 'next-first' | 'this-year-first'
export type YearOmittedSelect = 'first' | 'none'
export interface YearOmittedPolicy {
  order: YearOmittedOrder
  select: YearOmittedSelect
}
export type BareNumberReading = 'day-of-month' | 'day-offset'
export type BareNumberPolicy = BareNumberReading[]
export type NextWeekReading = 'start-of-next-week' | 'plus-7-days'
export type NextWeekPolicy = NextWeekReading[]
export type NextWeekdayReading = 'weekday-of-next-week' | 'coming-weekday'
export type NextWeekdayPolicy = NextWeekdayReading[]
export type OffsetAnchorPolicy = 'base' | 'today' | 'shift:base,relative:both'
export type DefaultToken =
  | 'today'
  | 'offset:+1d'
  | 'offset:+2d'
  | 'start-of-next-week'
  | 'offset:+7d'
  | 'end-of-month'
export type DefaultsPolicy = DefaultToken[]
export type FuzzyPolicy = 'on' | 'off'
export type ResolverReason = 'unreadable' | 'ambiguous'
export type ResolverReasonsPolicy = ResolverReason[]

export const GENERAL_DEFAULTS: readonly DefaultToken[] = [
  'today',
  'offset:+1d',
  'start-of-next-week',
  'offset:+7d',
]

export const BUSINESS_DEFAULTS: readonly DefaultToken[] = [
  'today',
  'offset:+1d',
  'offset:+2d',
  'start-of-next-week',
  'offset:+7d',
  'end-of-month',
]

const DEFAULT_TOKENS: readonly DefaultToken[] = [
  'today',
  'offset:+1d',
  'offset:+2d',
  'start-of-next-week',
  'offset:+7d',
  'end-of-month',
]

export interface TestPolicy {
  weekStart: WeekStartPolicy
  weekReckoning: WeekReckoningPolicy
  weekend: WeekendPolicy
  calendar: CalendarPolicy
  today: TodayPolicy
  yearWindow: YearWindowPolicy
  monthOverflow: MonthOverflowPolicy
  yearOmitted: YearOmittedPolicy
  bareNumber: BareNumberPolicy
  nextWeek: NextWeekPolicy
  nextWeekday: NextWeekdayPolicy
  offsetAnchor: OffsetAnchorPolicy
  defaults: DefaultsPolicy
  fuzzy: FuzzyPolicy
  resolverReasons: ResolverReasonsPolicy
}

const ALL_WEEKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7]

export const arbWeekStart: fc.Arbitrary<WeekStartPolicy> = fc.constantFrom<WeekStartPolicy>(
  'locale',
  'iso',
  ...ALL_WEEKDAYS,
)

export const arbWeekReckoning: fc.Arbitrary<WeekReckoningPolicy> =
  fc.constantFrom<WeekReckoningPolicy>('pack', 'iso', ...ALL_WEEKDAYS)

const WEEKEND_CHOICES: readonly (readonly Weekday[])[] = [
  [6, 7],
  [5, 6],
  [5],
  [6],
  [7],
  [1, 7],
]

export const arbWeekend: fc.Arbitrary<WeekendPolicy> = fc.oneof(
  { weight: 2, arbitrary: fc.constant<WeekendPolicy>('locale') },
  {
    weight: 3,
    arbitrary: fc
      .constantFrom(...WEEKEND_CHOICES)
      .map((days): Weekday[] => [...days]),
  },
)

export const arbCalendar: fc.Arbitrary<CalendarPolicy> =
  fc.constantFrom<CalendarPolicy>('gregory', 'locale')

const TIME_ZONES = ['Asia/Tokyo', 'UTC', 'America/New_York', 'Europe/London'] as const

export const arbToday: fc.Arbitrary<TodayPolicy> = fc.oneof(
  { weight: 4, arbitrary: fc.constant<TodayPolicy>('device') },
  { weight: 2, arbitrary: arbIsoDate.map((date): TodayPolicy => ({ date })) },
  {
    weight: 2,
    arbitrary: fc
      .constantFrom(...TIME_ZONES)
      .map((timeZone): TodayPolicy => ({ timeZone })),
  },
)

export const arbYearWindow: fc.Arbitrary<YearWindowPolicy> = fc.oneof(
  { weight: 3, arbitrary: fc.constant<YearWindowPolicy>('fixed:1900..2100') },
  {
    weight: 2,
    arbitrary: fc
      .tuple(fc.integer({ min: -200, max: -1 }), fc.integer({ min: 1, max: 200 }))
      .map(([from, to]): YearWindowPolicy => ({ relative: { from, to } })),
  },
)

export const arbMonthOverflow: fc.Arbitrary<MonthOverflowPolicy> =
  fc.constantFrom<MonthOverflowPolicy>('clamp', 'reject')

export const arbYearOmitted: fc.Arbitrary<YearOmittedPolicy> = fc
  .tuple(
    fc.constantFrom<YearOmittedOrder>('next-first', 'this-year-first'),
    fc.constantFrom<YearOmittedSelect>('first', 'none'),
  )
  .map(([order, select]) => ({ order, select }))

const BARE_NUMBER_CHOICES: readonly (readonly BareNumberReading[])[] = [
  [],
  ['day-of-month'],
  ['day-offset'],
  ['day-of-month', 'day-offset'],
  ['day-offset', 'day-of-month'],
]

export const arbBareNumber: fc.Arbitrary<BareNumberPolicy> = fc
  .constantFrom(...BARE_NUMBER_CHOICES)
  .map((readings): BareNumberReading[] => [...readings])

const NEXT_WEEK_CHOICES: readonly (readonly NextWeekReading[])[] = [
  [],
  ['start-of-next-week'],
  ['plus-7-days'],
  ['start-of-next-week', 'plus-7-days'],
  ['plus-7-days', 'start-of-next-week'],
]

export const arbNextWeek: fc.Arbitrary<NextWeekPolicy> = fc
  .constantFrom(...NEXT_WEEK_CHOICES)
  .map((readings): NextWeekReading[] => [...readings])

const NEXT_WEEKDAY_CHOICES: readonly (readonly NextWeekdayReading[])[] = [
  [],
  ['weekday-of-next-week'],
  ['coming-weekday'],
  ['weekday-of-next-week', 'coming-weekday'],
  ['coming-weekday', 'weekday-of-next-week'],
]

export const arbNextWeekday: fc.Arbitrary<NextWeekdayPolicy> = fc
  .constantFrom(...NEXT_WEEKDAY_CHOICES)
  .map((readings): NextWeekdayReading[] => [...readings])

export const arbOffsetAnchor: fc.Arbitrary<OffsetAnchorPolicy> =
  fc.constantFrom<OffsetAnchorPolicy>('base', 'today', 'shift:base,relative:both')

const DEFAULTS_CHOICES: readonly (readonly DefaultToken[])[] = [
  GENERAL_DEFAULTS,
  BUSINESS_DEFAULTS,
  [],
  ['today'],
  ['today', 'offset:+1d'],
  ['today', 'offset:+1d', 'offset:+2d'],
  ['end-of-month'],
  ['start-of-next-week'],
]

export const arbDefaults: fc.Arbitrary<DefaultsPolicy> = fc.oneof(
  {
    weight: 5,
    arbitrary: fc
      .constantFrom(...DEFAULTS_CHOICES)
      .map((tokens): DefaultToken[] => [...tokens]),
  },
  {
    weight: 2,
    arbitrary: fc.uniqueArray(fc.constantFrom<DefaultToken>(...DEFAULT_TOKENS), {
      maxLength: DEFAULT_TOKENS.length,
    }),
  },
)

export const arbFuzzy: fc.Arbitrary<FuzzyPolicy> = fc.constantFrom<FuzzyPolicy>('on', 'off')

const RESOLVER_REASON_CHOICES: readonly (readonly ResolverReason[])[] = [
  [],
  ['unreadable'],
  ['ambiguous'],
  ['unreadable', 'ambiguous'],
]

export const arbResolverReasons: fc.Arbitrary<ResolverReasonsPolicy> = fc
  .constantFrom(...RESOLVER_REASON_CHOICES)
  .map((reasons): ResolverReason[] => [...reasons])

/** policy の全項目を独立に選ぶ。値は data/policies.yaml の options と既定・choices から取る。 */
export const arbPolicy: fc.Arbitrary<TestPolicy> = fc.record({
  weekStart: arbWeekStart,
  weekReckoning: arbWeekReckoning,
  weekend: arbWeekend,
  calendar: arbCalendar,
  today: arbToday,
  yearWindow: arbYearWindow,
  monthOverflow: arbMonthOverflow,
  yearOmitted: arbYearOmitted,
  bareNumber: arbBareNumber,
  nextWeek: arbNextWeek,
  nextWeekday: arbNextWeekday,
  offsetAnchor: arbOffsetAnchor,
  defaults: arbDefaults,
  fuzzy: arbFuzzy,
  resolverReasons: arbResolverReasons,
})

export interface SuggestContext {
  today: IsoDate
  base: IsoDate
  policy: TestPolicy
}

/** suggestDates に渡す文脈の一式（今日・基準日・policy）。 */
export const arbSuggestContext: fc.Arbitrary<SuggestContext> = fc
  .tuple(arbBaseAndToday, arbPolicy)
  .map(([dates, policy]) => ({ today: dates.today, base: dates.base, policy }))

// ── 日本語の入力テンプレート ──

type NumberStyle = 'arabic' | 'fullwidth' | 'kanji'

const KANJI_DIGITS = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'] as const

export function toFullWidth(value: string | number): string {
  return String(value)
    .replace(/[0-9]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) + 0xfee0))
    .replace(/-/g, '－')
    .replace(/\//g, '／')
}

export function toKanjiNumber(value: number): string {
  if (!Number.isInteger(value) || value < 0 || value > 9999) return String(value)
  if (value === 0) return '〇'
  const units = [1000, 100, 10] as const
  const unitLabels = ['千', '百', '十'] as const
  let rest = value
  let result = ''
  for (let index = 0; index < units.length; index += 1) {
    const unit = units[index]!
    const digit = Math.floor(rest / unit)
    rest %= unit
    if (digit > 0) {
      result += `${digit === 1 ? '' : KANJI_DIGITS[digit]!}${unitLabels[index]!}`
    }
  }
  if (rest > 0) result += KANJI_DIGITS[rest]!
  return result
}

function renderNumber(value: number, style: NumberStyle): string {
  if (style === 'fullwidth') return toFullWidth(value)
  if (style === 'kanji') return toKanjiNumber(value)
  return String(value)
}

const arbNumberStyle: fc.Arbitrary<NumberStyle> = fc.oneof(
  { weight: 5, arbitrary: fc.constant<NumberStyle>('arabic') },
  { weight: 2, arbitrary: fc.constant<NumberStyle>('fullwidth') },
  { weight: 3, arbitrary: fc.constant<NumberStyle>('kanji') },
)

const arbParticle: fc.Arbitrary<string> = fc.oneof(
  { weight: 5, arbitrary: fc.constant('') },
  { weight: 2, arbitrary: fc.constant('に') },
  { weight: 1, arbitrary: fc.constant('は') },
)

const arbEndSuffix: fc.Arbitrary<string> = fc.oneof(
  { weight: 5, arbitrary: fc.constant('') },
  { weight: 2, arbitrary: fc.constant('に') },
  { weight: 2, arbitrary: fc.constant('まで') },
  { weight: 1, arbitrary: fc.constant('は') },
)

const WEEKDAY_KANJI = ['月', '火', '水', '木', '金', '土', '日'] as const

const arbDayWord: fc.Arbitrary<string> = fc
  .tuple(
    fc.constantFrom('今日', '明日', 'あした', '明後日', 'あさって', '昨日', 'きのう', '一昨日', 'おととい'),
    arbParticle,
  )
  .map(([word, particle]) => `${word}${particle}`)

const arbOffsetDays: fc.Arbitrary<string> = fc
  .tuple(
    fc.integer({ min: 1, max: 60 }),
    arbNumberStyle,
    fc.constantFrom('日後', '日遅れ', '日前', '日早め'),
    arbParticle,
  )
  .map(([amount, style, suffix, particle]) => `${renderNumber(amount, style)}${suffix}${particle}`)

const arbOffsetWeeks: fc.Arbitrary<string> = fc
  .tuple(
    fc.integer({ min: 1, max: 16 }),
    arbNumberStyle,
    fc.constantFrom('週間後', '週間前', '週間遅れ'),
    arbParticle,
  )
  .map(([amount, style, suffix, particle]) => `${renderNumber(amount, style)}${suffix}${particle}`)

const arbOffsetMonths: fc.Arbitrary<string> = fc
  .tuple(
    fc.integer({ min: 1, max: 24 }),
    arbNumberStyle,
    fc.constantFrom('か月後', 'か月前', 'ヶ月後', 'ヵ月後', 'カ月後'),
    arbParticle,
  )
  .map(([amount, style, suffix, particle]) => `${renderNumber(amount, style)}${suffix}${particle}`)

const arbOffsetYears: fc.Arbitrary<string> = fc
  .tuple(
    fc.integer({ min: 1, max: 10 }),
    arbNumberStyle,
    fc.constantFrom('年後', '年前'),
    arbParticle,
  )
  .map(([amount, style, suffix, particle]) => `${renderNumber(amount, style)}${suffix}${particle}`)

const arbWeekExpression: fc.Arbitrary<string> = fc
  .tuple(fc.constantFrom('来週', '再来週', '先週', '今週'), arbParticle)
  .map(([week, particle]) => `${week}${particle}`)

const arbWeekdayExpression: fc.Arbitrary<string> = fc
  .tuple(
    fc.constantFrom('来週の', '次の', '今週の', '今週', ''),
    fc.constantFrom(...WEEKDAY_KANJI),
    fc.constantFrom('曜', '曜日'),
    arbParticle,
  )
  .map(([prefix, day, suffix, particle]) => `${prefix}${day}${suffix}${particle}`)

const arbWeekendExpression: fc.Arbitrary<string> = fc
  .tuple(fc.constantFrom('今週末', '週末', '来週末'), arbEndSuffix)
  .map(([weekend, suffix]) => `${weekend}${suffix}`)

const arbMonthEndExpression: fc.Arbitrary<string> = fc
  .tuple(fc.constantFrom('月末', '来月末', '再来月末', '今月末'), arbEndSuffix)
  .map(([monthEnd, suffix]) => `${monthEnd}${suffix}`)

const MONTH_DAY_EDGES: readonly string[] = [
  '2/29',
  '2月29日',
  '2/29に',
  '2月29日に',
  '1900/1/1',
  '1900年1月1日',
  '2100/12/31',
  '2100年12月31日',
  '2024/2/29',
  '2024年2月29日',
  '2024-02-29',
  '2026/1/31',
  '2026年1月31日',
  '2026/12/31',
  '2026年12月31日',
  '2/30',
  '2月30日',
]

const arbMonthDayParts = fc
  .integer({ min: 1, max: 12 })
  .chain((month) =>
    fc
      .integer({ min: 1, max: daysInMonth(2024, month) })
      .map((day) => ({ month, day })),
  )

const arbMonthDaySlash: fc.Arbitrary<string> = fc
  .tuple(
    arbMonthDayParts,
    fc.constantFrom<NumberStyle>('arabic', 'fullwidth'),
    arbParticle,
  )
  .map(
    ([{ month, day }, style, particle]) =>
      `${renderNumber(month, style)}/${renderNumber(day, style)}${particle}`,
  )

const arbMonthDayJapanese: fc.Arbitrary<string> = fc
  .tuple(arbMonthDayParts, arbNumberStyle, arbParticle)
  .map(
    ([{ month, day }, style, particle]) =>
      `${renderNumber(month, style)}月${renderNumber(day, style)}日${particle}`,
  )

const arbMonthDayExpression: fc.Arbitrary<string> = fc.oneof(
  { weight: 4, arbitrary: arbMonthDaySlash },
  { weight: 5, arbitrary: arbMonthDayJapanese },
  { weight: 4, arbitrary: fc.constantFrom(...MONTH_DAY_EDGES) },
)

const arbBareDigits: fc.Arbitrary<string> = fc
  .tuple(fc.integer({ min: 1, max: 31 }), arbNumberStyle)
  .map(([amount, style]) => renderNumber(amount, style))

const arbDayOfMonth: fc.Arbitrary<string> = fc
  .tuple(fc.integer({ min: 1, max: 31 }), arbNumberStyle, arbParticle)
  .map(([day, style, particle]) => `${renderNumber(day, style)}日${particle}`)

const arbBareNumberExpression: fc.Arbitrary<string> = fc.oneof(
  { weight: 3, arbitrary: arbBareDigits },
  { weight: 3, arbitrary: arbDayOfMonth },
)

/** 仕様にある日本語の入力テンプレート。全角・漢数字・助詞つき・曖昧表現・境界日を含む。 */
export const arbJapaneseInput: fc.Arbitrary<string> = fc.oneof(
  { weight: 2, arbitrary: arbDayWord },
  { weight: 3, arbitrary: arbOffsetDays },
  { weight: 2, arbitrary: arbOffsetWeeks },
  { weight: 2, arbitrary: arbOffsetMonths },
  { weight: 1, arbitrary: arbOffsetYears },
  { weight: 2, arbitrary: arbWeekExpression },
  { weight: 3, arbitrary: arbWeekdayExpression },
  { weight: 1, arbitrary: arbWeekendExpression },
  { weight: 2, arbitrary: arbMonthEndExpression },
  { weight: 4, arbitrary: arbMonthDayExpression },
  { weight: 2, arbitrary: arbBareNumberExpression },
)

/** 任意の文字列。fuzz 用に空・制御文字・Unicode を含む。 */
export const arbArbitraryInput: fc.Arbitrary<string> = fc.oneof(
  {
    weight: 6,
    arbitrary: fc.string({ unit: 'grapheme', minLength: 0, maxLength: 40 }),
  },
  {
    weight: 2,
    arbitrary: fc.string({ unit: 'binary-ascii', minLength: 0, maxLength: 20 }),
  },
  {
    weight: 2,
    arbitrary: fc.constantFrom(
      '',
      ' ',
      '　',
      '\n',
      '\t',
      '2月30日',
      '１２３',
      '1/12',
      '明日',
      '🚀',
      'a'.repeat(64),
    ),
  },
)
