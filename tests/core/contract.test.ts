import { createDateReader } from 'hizuke'
import { jaLocalePack } from '@hizuke/locale-ja'
import { describe, expect, it } from 'vitest'
import {
  runCoreContract,
  type ReaderUnderTest,
} from '../verification/contracts.js'

const reader = createDateReader(jaLocalePack)
const underTest: ReaderUnderTest = {
  suggest: (input, context) => reader.suggest(input, context),
  resolvedPolicy: (context) => reader.resolvePolicy(context),
}

runCoreContract(underTest)

describe('[D-132] 公開 API の入口', () => {
  it('createDateReader(pack) の suggest と resolvePolicy が層 2 の束と policy の文脈を受け取る', () => {
    expect(typeof reader.suggest).toBe('function')
    expect(typeof reader.resolvePolicy).toBe('function')
    const resolved = reader.resolvePolicy({
      locale: 'ja-JP',
      policy: { weekReckoning: 'mon', offsetAnchor: 'base' },
    })
    expect(resolved.weekReckoning).toBe('mon')
    expect(resolved.offsetAnchor).toBe('base')
    expect(reader.suggest('明日', { today: '2026-12-17' })).toMatchObject({
      status: 'decided',
      selected: 0,
      candidates: [{ iso: '2026-12-18' }],
    })
  })
})
