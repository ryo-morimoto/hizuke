import { describe, expect, it } from 'vitest'
import { jaLocalePack, nearJapaneseDateText } from '@hizuke/locale-ja'

describe('[D-031] ひらがな読みでの近い候補', () => {
  it('あすた を 明日 の近い候補にする', () => {
    expect(nearJapaneseDateText('あすた')).toEqual([
      { reading: { op: 'day', offset: 1 }, label: '明日' },
    ])
  })

  it('カタカナと助詞つきの入力もひらがなに揃えて比べる', () => {
    expect(nearJapaneseDateText('アスタ')).toEqual(nearJapaneseDateText('あすた'))
    expect(nearJapaneseDateText('あすたに')).toEqual(
      nearJapaneseDateText('あすた'),
    )
    expect(nearJapaneseDateText('きょう')).toEqual([
      { reading: { op: 'day', offset: 0 }, label: '今日' },
    ])
  })

  it('語の読みの近い候補を返し、最も近いものだけを残す', () => {
    expect(nearJapaneseDateText('らいしゅ')).toEqual([
      { reading: { op: 'week', which: 'next' }, label: '来週' },
    ])
    expect(nearJapaneseDateText('きんよび')).toEqual([
      {
        reading: { op: 'weekday', weekday: 'fri', which: 'coming' },
        label: '金曜日',
      },
    ])
  })

  it('読まない入力と空の入力には近い候補を作らない', () => {
    for (const input of ['令和8年12月25日', '12/25 15時', '3営業日後', 'に', '']) {
      expect(nearJapaneseDateText(input), input).toEqual([])
    }
  })

  it('束の near は同じ近い候補を返す', () => {
    expect(jaLocalePack.near?.('あすた')).toEqual(
      nearJapaneseDateText('あすた'),
    )
  })
})

describe('[D-032] 近い候補は数字を直さない', () => {
  it('3にちご を 3日後 にする', () => {
    expect(nearJapaneseDateText('3にちご')).toEqual([
      {
        reading: {
          op: 'offset',
          n: 3,
          unit: 'day',
          direction: 'after',
          anchor: 'today',
        },
        label: '3日後',
      },
    ])
  })

  it('入力の数字を別の数字に置き換えない', () => {
    for (const amount of [1, 2, 3, 4, 9, 31]) {
      const result = nearJapaneseDateText(`${amount}にちご`)
      expect(result, `${amount}にちご`).toEqual([
        {
          reading: {
            op: 'offset',
            n: amount,
            unit: 'day',
            direction: 'after',
            anchor: 'today',
          },
          label: `${amount}日後`,
        },
      ])
      expect(result[0]?.label).toContain(String(amount))
    }
  })

  it('全角数字も同じ数として扱い、数字はそのまま保つ', () => {
    expect(nearJapaneseDateText('４にちご')).toEqual([
      {
        reading: {
          op: 'offset',
          n: 4,
          unit: 'day',
          direction: 'after',
          anchor: 'today',
        },
        label: '4日後',
      },
    ])
  })

  it('読みの誤りは直すが数字は変えない', () => {
    const result = nearJapaneseDateText('3にちこ')
    expect(result).toHaveLength(1)
    expect(result[0]?.label).toBe('3日後')
    expect(result[0]?.reading).toEqual({
      op: 'offset',
      n: 3,
      unit: 'day',
      direction: 'after',
      anchor: 'today',
    })
  })

  it('日・週間・か月・年の単位と向きをひらがな読みから写す', () => {
    const cases: readonly [string, string, number, string, string][] = [
      ['2しゅうかんご', 'week', 2, 'after', '2週間後'],
      ['1かげつまえ', 'month', 1, 'before', '1か月前'],
      ['5ねんご', 'year', 5, 'after', '5年後'],
      ['4にちおくれ', 'day', 4, 'delay', '4日遅れ'],
      ['5にちはやめ', 'day', 5, 'early', '5日早め'],
    ]
    for (const [input, unit, n, direction, label] of cases) {
      expect(nearJapaneseDateText(input), input).toEqual([
        {
          reading: { op: 'offset', n, unit, direction, anchor: 'today' },
          label,
        },
      ])
    }
  })

  it('来月 は 来月月末 の近い候補にする', () => {
    expect(nearJapaneseDateText('来月')).toEqual([
      { reading: { op: 'endOfMonth', months: 1 }, label: '来月月末' },
    ])
  })
})
