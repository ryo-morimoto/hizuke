import { describe, expect, it } from 'vitest'
import { classify } from './subject.js'

describe('mutation fixture: weak', () => {
  it('5 は small', () => {
    expect(classify(5)).toBe('small')
  })
})
