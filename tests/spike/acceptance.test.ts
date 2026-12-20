import { createDateReader } from 'hizuke'
import { jaLocalePack } from '@hizuke/locale-ja'
import { describe, expect, it } from 'vitest'
import type { Policy } from 'hizuke'

const TODAY = '2026-12-17'
const reader = createDateReader(jaLocalePack)

/** data/policies.yaml の「ja・業務の表」が選んだ値。 */
const BUSINESS_POLICY: Policy = {
  weekReckoning: 'mon',
  yearOmitted: { order: 'next-first', select: 'first' },
  offsetAnchor: 'base',
  defaults: [
    'today',
    'offset:+1d',
    'offset:+2d',
    'start-of-next-week',
    'offset:+7d',
    'end-of-month',
  ],
}

function suggest(input: string, base = TODAY) {
  return reader.suggest(input, {
    today: TODAY,
    base,
    locale: 'ja-JP',
    policy: BUSINESS_POLICY,
  })
}

function isos(input: string, base = TODAY): string[] {
  return suggest(input, base).candidates.map((candidate) => candidate.iso)
}

describe('受け入れシナリオ（tests/acceptance/features の core）', () => {
  it('relative-date-from-today: 日本語の相対日付', () => {
    expect(isos('明日')[0]).toBe('2026-12-18')
    expect(isos('来月12日')[0]).toBe('2027-01-12')
  })

  it('reset-uses-configured-date: 差分は設定日から', () => {
    const result = suggest('4日遅れ', '2026-12-15')
    expect(result.candidates[0]?.iso).toBe('2026-12-19')
    expect(isos('4日遅れ', '2026-12-15')).not.toContain('2026-12-21')
  })

  it('ambiguous-not-selected: 割れる読みは選ばない', () => {
    expect(suggest('12')).toMatchObject({
      status: 'ambiguous',
      selected: -1,
    })
    expect(isos('12')).toEqual(['2027-01-12', '2026-12-29'])
    expect(isos('来週')).toEqual(['2026-12-21', '2026-12-24'])
    expect(isos('次の金曜')).toEqual(['2026-12-25', '2026-12-18'])
    expect(suggest('来週').selected).toBe(-1)
    expect(suggest('次の金曜').selected).toBe(-1)
  })

  it('year-omitted-has-two-candidates: 年を省いた月日', () => {
    const result = suggest('1/12')
    expect(result.status).toBe('decided')
    expect(result.selected).toBe(0)
    expect(isos('1/12')).toEqual(['2027-01-12', '2026-01-12'])
  })
})

describe('読める入力（README の表と D-124〜D-127）', () => {
  const cases: readonly [string, string[], string?][] = [
    // 年月日（D-124）
    ['2026-12-25', ['2026-12-25']],
    ['2026/12/25', ['2026-12-25']],
    ['2026年12月25日', ['2026-12-25']],
    ['20261225', ['2026-12-25']],
    ['２０２６／１２／２５', ['2026-12-25']],
    // 年を省いた月日・日だけ・月の日（D-125）
    ['1/12', ['2027-01-12', '2026-01-12']],
    ['1月12日', ['2027-01-12', '2026-01-12']],
    ['12日', ['2027-01-12']],
    ['25日に', ['2026-12-25']],
    ['来月12日', ['2027-01-12']],
    ['今月12日', ['2026-12-12']],
    ['再来月12日', ['2027-02-12']],
    // 日の言い方・差分（D-126）
    ['今日', ['2026-12-17']],
    ['明日', ['2026-12-18']],
    ['あした', ['2026-12-18']],
    ['明後日', ['2026-12-19']],
    ['昨日', ['2026-12-16']],
    ['一昨日', ['2026-12-15']],
    ['3日後', ['2026-12-20']],
    ['三日後', ['2026-12-20']],
    ['4日遅れ', ['2026-12-19'], '2026-12-15'],
    ['2週間前', ['2026-12-03']],
    ['1か月後', ['2027-01-17']],
    ['1年後', ['2027-12-17']],
    // 週・曜日・週末・月末（D-127）
    ['来週', ['2026-12-21', '2026-12-24']],
    ['再来週', ['2026-12-28', '2026-12-31']],
    ['金曜', ['2026-12-18']],
    ['来週の金曜', ['2026-12-25']],
    ['今週金曜', ['2026-12-18']],
    ['次の金曜', ['2026-12-25', '2026-12-18']],
    ['週末', ['2026-12-19', '2026-12-20']],
    ['今週末', ['2026-12-19', '2026-12-20']],
    ['来週末', ['2026-12-26', '2026-12-27']],
    ['月末', ['2026-12-31']],
    ['来月末', ['2027-01-31']],
    ['再来月末', ['2027-02-28']],
    // 数字だけ（D-021・D-105）
    ['12', ['2027-01-12', '2026-12-29']],
  ]

  for (const [input, expected, base] of cases) {
    it(`${input} は ${expected.join(', ')}`, () => {
      expect(isos(input, base ?? TODAY)).toEqual(expected)
    })
  }

  it('月末に寄せた差分は note を出す（I-4）', () => {
    const result = suggest('1か月後', '2027-01-31')
    expect(result.candidates[0]).toMatchObject({
      iso: '2027-02-28',
      note: '月末に寄せた',
    })
  })
})

describe('読まない入力（D-128）と近い候補', () => {
  for (const input of [
    '令和8年12月25日',
    '12/25 15時',
    '今週中',
    '3営業日後',
  ]) {
    it(`${input} は候補にしない`, () => {
      const result = suggest(input)
      expect(result.status).toBe('unreadable')
      expect(result.candidates).toEqual([])
      expect(result.selected).toBe(-1)
    })
  }

  it('あすた は 明日 を近い候補に出すが選ばない', () => {
    const result = suggest('あすた')
    expect(result.status).toBe('unreadable')
    expect(result.selected).toBe(-1)
    expect(result.candidates).toMatchObject([
      { iso: '2026-12-18', kind: 'fuzzy', label: '明日' },
    ])
  })

  it('3にちご は 3日後 を近い候補に出すが数字を直さない', () => {
    const result = suggest('3にちご')
    expect(result.status).toBe('unreadable')
    expect(result.selected).toBe(-1)
    expect(result.candidates[0]).toMatchObject({
      iso: '2026-12-20',
      kind: 'fuzzy',
    })
    expect(result.candidates[0]?.label).toContain('3')
  })
})
