import { describe, expect, it } from 'vitest'
import * as hizuke from 'hizuke'
import * as localeJa from '@hizuke/locale-ja'

describe('toolchain', () => {
  it('日付コアの package を package 名で import できる', () => {
    expect(hizuke).toBeTypeOf('object')
  })

  it('日本語ロケールの package を package 名で import できる', () => {
    expect(localeJa).toBeTypeOf('object')
  })
})
