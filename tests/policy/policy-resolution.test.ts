import { describe, expect, it } from 'vitest'
import { createDateReader, resolvePolicy } from 'hizuke'
import { jaLocalePack } from '@hizuke/locale-ja'
import { loadBusinessPolicy } from '../acceptance/policy.js'
import type { LocalePack, Policy, Weekday } from '../../packages/hizuke/src/types.js'

const TODAY = '2026-12-17'
const BASE = '2026-12-15'

const jaReader = createDateReader(jaLocalePack)

function fakePack(locale: string, weekReckoning?: Weekday): LocalePack {
  return {
    locale,
    ...(weekReckoning === undefined ? {} : { weekReckoning }),
    parse: () => [],
  }
}

describe('policy の解決順（C-03: option > BCP 47 拡張 > CLDR > pack > 既定）', () => {
  it('[policy:week-start] 明示 option が BCP 47 の -u-fw- と CLDR より先に決まる', () => {
    expect(resolvePolicy({ locale: 'ja-JP' }).weekStart).toBe('sun')
    expect(resolvePolicy({ locale: 'ja-JP-u-fw-mon' }).weekStart).toBe('mon')
    expect(
      resolvePolicy({ locale: 'ja-JP-u-fw-mon', policy: { weekStart: 'sun' } }).weekStart,
    ).toBe('sun')
    expect(resolvePolicy({ locale: 'ja-JP', policy: { weekStart: 'iso' } }).weekStart).toBe(
      'mon',
    )
    expect(resolvePolicy({ locale: 'ja-JP', policy: { weekStart: 'thu' } }).weekStart).toBe(
      'thu',
    )
    expect(resolvePolicy({ locale: 'en-GB' }).weekStart).toBe('mon')
    expect(resolvePolicy({ locale: 'en-US' }).weekStart).toBe('sun')
  })

  it('[policy:week-reckoning] option → pack → week-start の順に決まる', () => {
    expect(jaReader.resolvePolicy({ locale: 'ja-JP' }).weekReckoning).toBe('mon')

    const packWithValue = createDateReader(fakePack('en-US', 'mon'))
    expect(packWithValue.resolvePolicy({ locale: 'en-US' }).weekReckoning).toBe('mon')

    const packWithoutValue = createDateReader(fakePack('en-US'))
    expect(packWithoutValue.resolvePolicy({ locale: 'en-US' }).weekReckoning).toBe('sun')
    expect(
      packWithoutValue.resolvePolicy({ locale: 'en-US-u-fw-mon' }).weekReckoning,
    ).toBe('mon')
    expect(
      packWithValue.resolvePolicy({
        locale: 'en-US',
        policy: { weekReckoning: 'sat' },
      }).weekReckoning,
    ).toBe('sat')
    expect(
      packWithValue.resolvePolicy({
        locale: 'en-US',
        policy: { weekReckoning: 'iso' },
      }).weekReckoning,
    ).toBe('mon')
  })

  it('[policy:weekend] 明示 option が CLDR の weekend より先に決まる', () => {
    expect(resolvePolicy({ locale: 'ja-JP' }).weekend).toEqual(['sat', 'sun'])
    expect(resolvePolicy({ locale: 'ar-EG' }).weekend).toEqual(['fri', 'sat'])
    expect(resolvePolicy({ locale: 'fa-IR' }).weekend).toEqual(['fri'])
    expect(
      resolvePolicy({ locale: 'ja-JP', policy: { weekend: ['mon'] } }).weekend,
    ).toEqual(['mon'])
    expect(
      resolvePolicy({ locale: 'ja-JP', policy: { weekend: 'locale' } }).weekend,
    ).toEqual(['sat', 'sun'])
  })

  it('[policy:calendar] 明示 option が BCP 47 の -u-ca- と既定より先に決まる', () => {
    expect(resolvePolicy({ locale: 'ja-JP' }).calendar).toBe('gregory')
    expect(resolvePolicy({ locale: 'ja-JP-u-ca-japanese' }).calendar).toBe('locale')
    expect(resolvePolicy({ locale: 'ja-JP-u-ca-gregory' }).calendar).toBe('gregory')
    expect(
      resolvePolicy({
        locale: 'ja-JP-u-ca-japanese',
        policy: { calendar: 'gregory' },
      }).calendar,
    ).toBe('gregory')
    expect(resolvePolicy({ locale: 'ja-JP', policy: { calendar: 'locale' } }).calendar).toBe(
      'gregory',
    )
  })

  it('[policy:today] option と既定（device）だけを使い、未対応の -u-tz- で別の地域の値にしない', () => {
    expect(resolvePolicy({ locale: 'ja-JP' }).today).toBe('device')
    expect(resolvePolicy({ locale: 'ja-JP', policy: { today: 'device' } }).today).toBe(
      'device',
    )
    // -u-tz- の短い ID を IANA 名と照合できないため、対応する地域の値にも
    // 別の地域を指す値にも倒さず既定に落とす。
    expect(resolvePolicy({ locale: 'ja-JP-u-tz-jptyo' }).today).toBe('device')
    expect(resolvePolicy({ locale: 'ja-JP-u-tz-usnyc' }).today).toBe('device')
    expect(
      resolvePolicy({
        locale: 'ja-JP-u-tz-jptyo',
        policy: { today: { timeZone: 'Asia/Tokyo' } },
      }).today,
    ).toEqual({ timeZone: 'Asia/Tokyo' })

    const datePolicy: Policy = { today: { date: '2026-12-20' } }
    const dateResolved = resolvePolicy({ locale: 'ja-JP', policy: datePolicy })
    expect(dateResolved.today).toEqual({ date: '2026-12-20' })
    expect(dateResolved.today).not.toBe(datePolicy.today)

    const zonePolicy: Policy = { today: { timeZone: 'Asia/Tokyo' } }
    const zoneResolved = resolvePolicy({ locale: 'ja-JP', policy: zonePolicy })
    expect(zoneResolved.today).toEqual({ timeZone: 'Asia/Tokyo' })
    expect(zoneResolved.today).not.toBe(zonePolicy.today)
  })
})

describe('resolvedPolicy（解決した実効値）', () => {
  it('全項目が data/policies.yaml の一般の既定で埋まる', () => {
    const resolved = jaReader.resolvePolicy({ locale: 'ja-JP' })
    expect(resolved).toEqual({
      weekStart: 'sun',
      weekReckoning: 'mon',
      weekend: ['sat', 'sun'],
      calendar: 'gregory',
      today: 'device',
      yearWindow: 'fixed:1900..2100',
      monthOverflow: 'clamp',
      yearOmitted: { order: 'next-first', select: 'none' },
      bareNumber: ['day-of-month', 'day-offset'],
      nextWeek: ['start-of-next-week', 'plus-7-days'],
      nextWeekday: ['weekday-of-next-week', 'coming-weekday'],
      offsetAnchor: 'shift:base,relative:both',
      defaults: ['today', 'offset:+1d', 'start-of-next-week', 'offset:+7d'],
      fuzzy: 'on',
      resolverReasons: ['unreadable'],
    })
    expect(jaReader.resolvePolicy({ locale: 'ja-JP' })).toEqual(
      resolvePolicy({ locale: 'ja-JP' }, jaLocalePack),
    )
  })

  it('明示 option が全項目で通り、入力の policy と既定値を変えない', () => {
    const policy: Policy = {
      weekStart: 'iso',
      weekReckoning: 'sat',
      weekend: ['fri', 'sat'],
      calendar: 'locale',
      today: { date: '2026-12-20' },
      yearWindow: { relative: { from: -5, to: 5 } },
      monthOverflow: 'reject',
      yearOmitted: { order: 'this-year-first', select: 'first' },
      bareNumber: ['day-offset'],
      nextWeek: ['plus-7-days'],
      nextWeekday: ['coming-weekday'],
      offsetAnchor: 'today',
      defaults: ['today'],
      fuzzy: 'off',
      resolverReasons: ['unreadable', 'ambiguous'],
    }
    const snapshot = JSON.stringify(policy)
    const resolved = jaReader.resolvePolicy({
      locale: 'ja-JP-u-ca-japanese',
      policy,
    })
    expect(resolved).toEqual({
      weekStart: 'mon',
      weekReckoning: 'sat',
      weekend: ['fri', 'sat'],
      calendar: 'locale',
      today: { date: '2026-12-20' },
      yearWindow: { relative: { from: -5, to: 5 } },
      monthOverflow: 'reject',
      yearOmitted: { order: 'this-year-first', select: 'first' },
      bareNumber: ['day-offset'],
      nextWeek: ['plus-7-days'],
      nextWeekday: ['coming-weekday'],
      offsetAnchor: 'today',
      defaults: ['today'],
      fuzzy: 'off',
      resolverReasons: ['unreadable', 'ambiguous'],
    })
    expect(JSON.stringify(policy)).toBe(snapshot)
    expect(resolved.weekend).not.toBe(policy.weekend)
    expect(resolved.yearWindow).not.toBe(policy.yearWindow)
    expect(resolved.today).not.toBe(policy.today)
    expect(resolved.yearOmitted).not.toBe(policy.yearOmitted)
    expect(resolved.bareNumber).not.toBe(policy.bareNumber)
    expect(resolved.nextWeek).not.toBe(policy.nextWeek)
    expect(resolved.nextWeekday).not.toBe(policy.nextWeekday)
    expect(resolved.defaults).not.toBe(policy.defaults)
    expect(resolved.resolverReasons).not.toBe(policy.resolverReasons)
  })

  it('返した配列を変えても次の解決に漏れない', () => {
    const first = jaReader.resolvePolicy({ locale: 'ja-JP' })
    first.bareNumber.push('day-offset')
    first.defaults.push('today')
    if (Array.isArray(first.weekend)) first.weekend.push('mon')
    const second = jaReader.resolvePolicy({ locale: 'ja-JP' })
    expect(second.bareNumber).toEqual(['day-of-month', 'day-offset'])
    expect(second.defaults).toEqual([
      'today',
      'offset:+1d',
      'start-of-next-week',
      'offset:+7d',
    ])
    expect(second.weekend).toEqual(['sat', 'sun'])
  })
})

describe('文脈の差し替え（一般の既定 / ja・業務の表）', () => {
  it('[policy:year-omitted] [policy:offset-anchor] [policy:defaults] 文脈ごとに解決と結果が変わる', () => {
    const business = loadBusinessPolicy()
    const reader = createDateReader(jaLocalePack)
    const generalContext = {
      today: TODAY,
      base: BASE,
      locale: 'ja-JP',
      policy: {},
    }
    const businessContext = {
      today: TODAY,
      base: BASE,
      locale: 'ja-JP',
      policy: business,
    }

    const general = reader.resolvePolicy(generalContext)
    const businessResolved = reader.resolvePolicy(businessContext)
    expect(general.yearOmitted).toEqual({ order: 'next-first', select: 'none' })
    expect(businessResolved.yearOmitted).toEqual({ order: 'next-first', select: 'first' })
    expect(general.offsetAnchor).toBe('shift:base,relative:both')
    expect(businessResolved.offsetAnchor).toBe('base')
    expect(general.defaults).toEqual([
      'today',
      'offset:+1d',
      'start-of-next-week',
      'offset:+7d',
    ])
    expect(businessResolved.defaults).toEqual([
      'today',
      'offset:+1d',
      'offset:+2d',
      'start-of-next-week',
      'offset:+7d',
      'end-of-month',
    ])

    expect(reader.resolvePolicy(generalContext)).toEqual(general)

    expect(reader.suggest('1/12', generalContext)).toMatchObject({
      status: 'ambiguous',
      selected: -1,
    })
    expect(reader.suggest('1/12', businessContext)).toMatchObject({
      status: 'decided',
      selected: 0,
    })
    expect(reader.suggest('3日後', generalContext)).toMatchObject({
      status: 'ambiguous',
      selected: -1,
    })
    expect(reader.suggest('3日後', businessContext)).toMatchObject({
      status: 'decided',
      selected: 0,
    })

    expect(reader.suggest('今日', { today: '2026-12-17' }).candidates[0]?.iso).toBe(
      '2026-12-17',
    )
    expect(reader.suggest('今日', { today: '2026-12-20' }).candidates[0]?.iso).toBe(
      '2026-12-20',
    )
  })
})
