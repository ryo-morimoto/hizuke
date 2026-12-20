import { describe, expect, it } from 'vitest'
import {
  findLexiconEntry,
  jaReadingLexicon,
  parseJapaneseDateText,
} from '@hizuke/locale-ja'

function firstReading(input: string) {
  return parseJapaneseDateText(input)[0]?.reading
}

describe('[D-124]〜[D-127] 仕様の読める入力を中間表現へ写す', () => {
  it('年月日の例を date に写す', () => {
    for (const input of [
      '2026-12-25',
      '2026/12/25',
      '2026年12月25日',
      '20261225',
      '２０２６／１２／２５',
      '2026 年 12 月 25 日',
    ]) {
      expect(firstReading(input), input).toEqual({
        op: 'date',
        y: 2026,
        m: 12,
        d: 25,
      })
    }
  })

  it('年を省いた月日と月の日を monthDay・monthDayOffset に写す', () => {
    expect(firstReading('1/12')).toEqual({ op: 'monthDay', m: 1, d: 12 })
    expect(firstReading('1月12日')).toEqual({ op: 'monthDay', m: 1, d: 12 })
    expect(firstReading('来月12日')).toEqual({
      op: 'monthDayOffset',
      months: 1,
      d: 12,
    })
    expect(firstReading('今月12日')).toEqual({
      op: 'monthDayOffset',
      months: 0,
      d: 12,
    })
    expect(firstReading('再来月12日')).toEqual({
      op: 'monthDayOffset',
      months: 2,
      d: 12,
    })
  })

  it('日だけと数字だけを dayOfMonth・bareNumber に写す', () => {
    expect(firstReading('12日')).toEqual({ op: 'dayOfMonth', d: 12 })
    expect(firstReading('25日に')).toEqual({ op: 'dayOfMonth', d: 25 })
    expect(firstReading('十二日')).toEqual({ op: 'dayOfMonth', d: 12 })
    expect(firstReading('12')).toEqual({ op: 'bareNumber', n: 12 })
    expect(firstReading('十二')).toEqual({ op: 'bareNumber', n: 12 })
  })

  it('日の言い方を day に写す', () => {
    const days: readonly [string, number][] = [
      ['今日', 0],
      ['明日', 1],
      ['あした', 1],
      ['明後日', 2],
      ['あさって', 2],
      ['昨日', -1],
      ['きのう', -1],
      ['一昨日', -2],
      ['おととい', -2],
    ]
    for (const [input, offset] of days) {
      expect(firstReading(input), input).toEqual({ op: 'day', offset })
    }
  })

  it('差分を offset に写し、単位と向きを区別する', () => {
    expect(firstReading('3日後')).toEqual({
      op: 'offset',
      n: 3,
      unit: 'day',
      direction: 'after',
    })
    expect(firstReading('三日後')).toEqual({
      op: 'offset',
      n: 3,
      unit: 'day',
      direction: 'after',
    })
    expect(firstReading('4日遅れ')).toEqual({
      op: 'offset',
      n: 4,
      unit: 'day',
      direction: 'delay',
    })
    expect(firstReading('5日早め')).toEqual({
      op: 'offset',
      n: 5,
      unit: 'day',
      direction: 'early',
    })
    expect(firstReading('2週間前')).toEqual({
      op: 'offset',
      n: 2,
      unit: 'week',
      direction: 'before',
    })
    expect(firstReading('1か月後')).toEqual({
      op: 'offset',
      n: 1,
      unit: 'month',
      direction: 'after',
    })
    expect(firstReading('1年後')).toEqual({
      op: 'offset',
      n: 1,
      unit: 'year',
      direction: 'after',
    })
  })

  it('週・曜日・週末・月末を中間表現に写す', () => {
    expect(firstReading('来週')).toEqual({ op: 'week', which: 'next' })
    expect(firstReading('再来週')).toEqual({ op: 'week', which: 'after-next' })
    expect(firstReading('先週')).toEqual({ op: 'week', which: 'last' })
    expect(firstReading('今週')).toEqual({ op: 'week', which: 'this' })
    expect(firstReading('金曜')).toEqual({
      op: 'weekday',
      weekday: 'fri',
      which: 'coming',
    })
    expect(firstReading('来週の金曜')).toEqual({
      op: 'weekday',
      weekday: 'fri',
      which: 'next-week',
    })
    expect(firstReading('来週金曜')).toEqual({
      op: 'weekday',
      weekday: 'fri',
      which: 'next-week',
    })
    expect(firstReading('今週金曜')).toEqual({
      op: 'weekday',
      weekday: 'fri',
      which: 'this-week',
    })
    expect(firstReading('次の金曜')).toEqual({
      op: 'nextWeekday',
      weekday: 'fri',
    })
    expect(firstReading('週末')).toEqual({ op: 'weekend', which: 'this' })
    expect(firstReading('今週末')).toEqual({ op: 'weekend', which: 'this' })
    expect(firstReading('来週末')).toEqual({ op: 'weekend', which: 'next' })
    expect(firstReading('月末')).toEqual({ op: 'endOfMonth', months: 0 })
    expect(firstReading('今月末')).toEqual({ op: 'endOfMonth', months: 0 })
    expect(firstReading('来月末')).toEqual({ op: 'endOfMonth', months: 1 })
    expect(firstReading('再来月末')).toEqual({ op: 'endOfMonth', months: 2 })
  })

  it('空白・全角・助詞の揺れを同じ中間表現にする', () => {
    const pairs: readonly [string, string][] = [
      ['明日に', '明日'],
      ['明日は', '明日'],
      ['３ 日後に', '3日後'],
      ['２０２６／１２／２５', '2026-12-25'],
      ['来週 の 金曜', '来週の金曜'],
    ]
    for (const [variant, canonical] of pairs) {
      expect(
        parseJapaneseDateText(variant).map((item) => item.reading),
        variant,
      ).toEqual(parseJapaneseDateText(canonical).map((item) => item.reading))
    }
  })

  it('読まない入力（D-128）は中間表現に写さない', () => {
    for (const input of [
      '令和8年12月25日',
      '12/25 15時',
      '今週中',
      '3営業日後',
      '',
    ]) {
      expect(parseJapaneseDateText(input), input).toEqual([])
    }
  })
})

describe('語彙の表から中間表現を引く', () => {
  it('固定語の表の全項目が parse の結果と一致する', () => {
    for (const entry of jaReadingLexicon) {
      for (const word of entry.words) {
        expect(parseJapaneseDateText(word), word).toEqual([
          { reading: entry.reading, label: entry.label },
        ])
      }
    }
  })

  it('表の代表的な語を引ける', () => {
    expect(findLexiconEntry('明日')?.reading).toEqual({ op: 'day', offset: 1 })
    expect(findLexiconEntry('来週')?.reading).toEqual({
      op: 'week',
      which: 'next',
    })
    expect(findLexiconEntry('金曜')?.reading).toEqual({
      op: 'weekday',
      weekday: 'fri',
      which: 'coming',
    })
    expect(findLexiconEntry('月末')?.reading).toEqual({
      op: 'endOfMonth',
      months: 0,
    })
    expect(findLexiconEntry('存在しない語')).toBeUndefined()
  })
})
