import { describe, expect, it } from 'vitest'

describe('fixture [I-1] [I-2]', () => {
  it('valid [D-025] [policy:month-overflow] [G-14]', () => {
    expect(true).toBe(true)
  })
  it('broken [I-999] [D-9999] [G-999] [policy:no-such] [I-] [policy:]', () => {
    expect(true).toBe(true)
  })
})
