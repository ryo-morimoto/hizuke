import { describe, expect, it } from 'vitest'
import { classify, sumEven } from './subject.js'

describe('mutation fixture: strong', () => {
  it('符号と 10 の境界で分類する', () => {
    expect(classify(-1)).toBe('negative')
    expect(classify(0)).toBe('zero')
    expect(classify(1)).toBe('small')
    expect(classify(9)).toBe('small')
    expect(classify(10)).toBe('large')
  })

  it('空なら 0', () => {
    expect(sumEven([])).toBe(0)
  })

  it('奇数だけなら 0', () => {
    expect(sumEven([1, 3])).toBe(0)
  })

  it('偶数だけを足し、奇数を混ぜても影響を受けない', () => {
    expect(sumEven([2, 4])).toBe(6)
    expect(sumEven([1, 2, 3, 4, 5])).toBe(6)
  })
})
