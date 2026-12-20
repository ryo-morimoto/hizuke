import { createDateReader } from 'hizuke'
import type { LocalePack } from 'hizuke'
import { describe, expect, it } from 'vitest'

const TODAY = '2026-12-17'
const JAPANESE = /[\u3040-\u30ff\u3400-\u9fff]/u

const englishPack: LocalePack = {
  locale: 'en-US',
  weekReckoning: 'sun',
  parse(input) {
    if (input === '12') {
      return [{ reading: { op: 'bareNumber', n: 12 }, label: '12' }]
    }
    if (input === '1 month later') {
      return [
        {
          reading: {
            op: 'offset',
            n: 1,
            unit: 'month',
            direction: 'after',
          },
          label: '1 month later',
        },
      ]
    }
    return []
  },
  defaultLabel(token) {
    const labels = {
      today: 'today',
      'offset:+1d': 'tomorrow',
      'offset:+2d': 'in 2 days',
      'start-of-next-week': 'next week',
      'offset:+7d': 'in 7 days',
      'end-of-month': 'end of month',
    } as const
    return labels[token]
  },
  bareNumberLabel(reading, option) {
    return option === 'day-of-month'
      ? `${reading.n}th`
      : `in ${reading.n} days`
  },
  monthClampedNote() {
    return 'clamped to month end'
  },
}

/** label の口を持たない束。core が日本語の文言を自前で作らないことを確かめる。 */
const barePack: LocalePack = {
  locale: 'en-US',
  weekReckoning: 'sun',
  parse(input) {
    if (input === '12') {
      return [{ reading: { op: 'bareNumber', n: 12 }, label: '12' }]
    }
    if (input === '1 month later') {
      return [
        {
          reading: {
            op: 'offset',
            n: 1,
            unit: 'month',
            direction: 'after',
          },
          label: '1 month later',
        },
      ]
    }
    return []
  },
}

describe('core はロケール非依存のまま別の束で使える（D-132）', () => {
  it('[D-132] 決まった候補・数字だけ・寄せた印の文言を束から受け取る', () => {
    const reader = createDateReader(englishPack)

    const defaults = reader.suggest('', { today: TODAY })
    expect(defaults.candidates.map((candidate) => candidate.label)).toEqual([
      'today',
      'tomorrow',
      'next week',
      'in 7 days',
    ])

    const bare = reader.suggest('12', {
      today: TODAY,
      policy: { bareNumber: ['day-of-month', 'day-offset'] },
    })
    expect(bare.status).toBe('ambiguous')
    expect(bare.candidates.map((candidate) => candidate.label)).toEqual([
      '12th',
      'in 12 days',
    ])

    const clamped = reader.suggest('1 month later', {
      today: '2026-01-31',
      policy: { offsetAnchor: 'today', monthOverflow: 'clamp' },
    })
    expect(clamped.candidates[0]).toMatchObject({
      iso: '2026-02-28',
      note: 'clamped to month end',
    })
  })

  it('[D-132] label の口を持たない束でも日本語の文言を自前で作らず、文脈の locale も束から取る', () => {
    const reader = createDateReader(barePack)
    const resolved = reader.resolvePolicy({})
    expect(resolved.weekStart).toBe('sun')
    expect(resolved.weekReckoning).toBe('sun')

    const defaults = reader.suggest('', { today: TODAY })
    for (const candidate of defaults.candidates) {
      expect(candidate.label).not.toMatch(JAPANESE)
    }

    const bare = reader.suggest('12', {
      today: TODAY,
      policy: { bareNumber: ['day-of-month', 'day-offset'] },
    })
    expect(bare.candidates.map((candidate) => candidate.label)).toEqual([
      '12',
      '12',
    ])

    const clamped = reader.suggest('1 month later', {
      today: '2026-01-31',
      policy: { offsetAnchor: 'today', monthOverflow: 'clamp' },
    })
    expect(clamped.candidates[0]?.note).toBe('clamped')
    expect(clamped.candidates[0]?.label).not.toMatch(JAPANESE)
  })
})
