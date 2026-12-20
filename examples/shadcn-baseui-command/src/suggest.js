import { createDateReader } from 'hizuke'
import { jaLocalePack } from '@hizuke/locale-ja'

/**
 * ja の束の既定ラベルを、この例の読みの週（月曜始まり）に合わせて補う。
 * 共有パッケージのラベルは変えず、例の policy で weekReckoning が mon のときだけ
 * 「来週の初日」を D-071 の言い方「来週の月曜」にする。
 */
const exampleLocalePack = {
  ...jaLocalePack,
  defaultLabel(token, resolved) {
    if (token === 'start-of-next-week' && resolved.weekReckoning === 'mon') return '来週の月曜'
    return jaLocalePack.defaultLabel?.(token, resolved) ?? token
  },
}

const reader = createDateReader(exampleLocalePack)

/**
 * data/policies.yaml の「ja・業務の表」（と ja）が選んだ値。
 * 例は業務の表の設定で読む（正本の決定は D-004・D-020・D-070・D-071・D-132）。
 */
const BUSINESS_POLICY = {
  weekStart: 'locale',
  weekReckoning: 'mon',
  weekend: 'locale',
  calendar: 'gregory',
  today: 'device',
  yearWindow: 'fixed:1900..2100',
  monthOverflow: 'clamp',
  yearOmitted: { order: 'next-first', select: 'first' },
  bareNumber: ['day-of-month', 'day-offset'],
  nextWeek: ['start-of-next-week', 'plus-7-days'],
  nextWeekday: ['weekday-of-next-week', 'coming-weekday'],
  offsetAnchor: 'base',
  defaults: [
    'today',
    'offset:+1d',
    'offset:+2d',
    'start-of-next-week',
    'offset:+7d',
    'end-of-month',
  ],
  fuzzy: 'on',
  resolverReasons: ['unreadable'],
}

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土']

export function todayIso(now = new Date()) {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export const TODAY = todayIso()

function weekdayLabel(iso) {
  const [year, month, day] = iso.split('-').map(Number)
  return WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]
}

/**
 * 候補 1 行の表示。読んだ言い方に、読み取った日付と曜日を添える
 * （examples/README.md の「core が渡すもの」）。
 */
function displayLabel(candidate) {
  const date = candidate.iso === candidate.label ? candidate.iso : `${candidate.label} ${candidate.iso}`
  const note = candidate.note ? `（${candidate.note}）` : ''
  return `${date}(${weekdayLabel(candidate.iso)})${note}`
}

/**
 * hizuke の読み取り結果を、既存の combobox に渡す形にする。
 * 読めない・存在しないときもカレンダーの行を残す（D-005・D-080）。
 */
export function suggest(input, { today = todayIso(), base } = {}) {
  const result = reader.suggest(input, {
    today,
    base,
    locale: 'ja-JP',
    policy: BUSINESS_POLICY,
  })
  const candidates = result.candidates.map((candidate) => ({
    id: candidate.iso,
    label: displayLabel(candidate),
    date: candidate.iso,
  }))
  if (
    result.status === 'unreadable' ||
    result.status === 'nonexistent' ||
    candidates.length === 0
  ) {
    candidates.push({ id: 'calendar', label: 'カレンダー', date: null })
  }
  return { status: result.status, selected: result.selected, candidates }
}

export function errorMessage(status) {
  return status === 'nonexistent'
    ? '存在しない日付です。日付を確かめてください。'
    : '日付として読めません。候補から選ぶか、書き直してください。'
}
