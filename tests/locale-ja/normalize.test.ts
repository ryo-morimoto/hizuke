import { describe, expect, it } from 'vitest'
import {
  normalizeJapaneseDateText,
  toHiraganaReading,
} from '@hizuke/locale-ja'

describe('[D-124] 日本語の日付入力の正規化', () => {
  it('全角の数字と記号を半角に揃える', () => {
    expect(normalizeJapaneseDateText('２０２６／１２／２５')).toBe('2026/12/25')
    expect(normalizeJapaneseDateText('２０２６－１２－２５')).toBe('2026-12-25')
    expect(normalizeJapaneseDateText('２０２６年１２月２５日')).toBe(
      '2026年12月25日',
    )
  })

  it('前後の半角・全角の空白とタブを除き、日付の間の空白を詰める', () => {
    expect(normalizeJapaneseDateText('　 2026 / 12 / 25　')).toBe('2026/12/25')
    expect(normalizeJapaneseDateText('2026 年 12 月 25 日')).toBe(
      '2026年12月25日',
    )
    expect(normalizeJapaneseDateText('３\t日後に')).toBe('3日後')
    expect(normalizeJapaneseDateText('あした　に')).toBe('あした')
  })

  it('数字どうしの間の空白は残し、時刻つきの入力を 1 つの数字に混ぜない', () => {
    expect(normalizeJapaneseDateText('12/25 15時')).toBe('12/25 15時')
    expect(normalizeJapaneseDateText('  1 2  ')).toBe('1 2')
  })

  it('末尾の助詞（まで・に・は）を繰り返し除く', () => {
    expect(normalizeJapaneseDateText('明日に')).toBe('明日')
    expect(normalizeJapaneseDateText('明日は')).toBe('明日')
    expect(normalizeJapaneseDateText('明日まで')).toBe('明日')
    expect(normalizeJapaneseDateText('明日までに')).toBe('明日')
    expect(normalizeJapaneseDateText('明日には')).toBe('明日')
    expect(normalizeJapaneseDateText('25日に')).toBe('25日')
    expect(normalizeJapaneseDateText('に')).toBe('')
  })

  it('日付の単位の直前の漢数字をアラビア数字に直す', () => {
    expect(normalizeJapaneseDateText('三日後')).toBe('3日後')
    expect(normalizeJapaneseDateText('十二月二十五日')).toBe('12月25日')
    expect(normalizeJapaneseDateText('二〇二六年十二月二十五日')).toBe(
      '2026年12月25日',
    )
    expect(normalizeJapaneseDateText('二千二十六年十二月二十五日')).toBe(
      '2026年12月25日',
    )
    expect(normalizeJapaneseDateText('一か月後')).toBe('1か月後')
    expect(normalizeJapaneseDateText('二週間前')).toBe('2週間前')
    expect(normalizeJapaneseDateText('十二')).toBe('12')
  })

  it('日付の語の一部の漢字は数字に直さない', () => {
    expect(normalizeJapaneseDateText('一昨日')).toBe('一昨日')
    expect(normalizeJapaneseDateText('一昨日に')).toBe('一昨日')
  })

  it('正規化を繰り返しても同じ結果になる', () => {
    for (const input of [
      '２０２６／１２／２５',
      '３ 日後に',
      '二〇二六年十二月二十五日',
      '2026 年 12 月 25 日',
    ]) {
      const once = normalizeJapaneseDateText(input)
      expect(normalizeJapaneseDateText(once)).toBe(once)
    }
  })
})

describe('[D-031] ひらがなの読みに揃える', () => {
  it('カタカナと半角カタカナをひらがなにする', () => {
    expect(toHiraganaReading('アシタ')).toBe('あした')
    expect(toHiraganaReading('ｱｼﾀ')).toBe('あした')
    expect(toHiraganaReading('あした')).toBe('あした')
    expect(toHiraganaReading('明日アシタ')).toBe('明日あした')
  })
})
