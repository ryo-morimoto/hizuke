/**
 * 層 2 の日本語の束。
 *
 * 入力の正規化（全角・半角・空白・漢数字・助詞）と、語から中間表現
 * （`Reading`）への写し、ひらがな読みでの近い候補だけを持つ。
 * 日付の解決・検証・policy の適用は hizuke（層 1）が行う（D-132）。
 */
import type { DefaultToken, LocalePack } from 'hizuke'
import { nearJapaneseDateText } from './fuzzy.js'
import { parseJapaneseDateText } from './parse.js'

const DEFAULT_LABELS: Record<DefaultToken, string> = {
  today: '今日',
  'offset:+1d': '明日',
  'offset:+2d': '明後日',
  'start-of-next-week': '来週の初日',
  'offset:+7d': '1週間後',
  'end-of-month': '今月末',
}

export const jaLocalePack: LocalePack = {
  locale: 'ja-JP',
  weekReckoning: 'mon',
  parse: parseJapaneseDateText,
  near: nearJapaneseDateText,
  defaultLabel(token) {
    return DEFAULT_LABELS[token]
  },
  bareNumberLabel(reading, option) {
    return option === 'day-of-month'
      ? `${reading.n}日`
      : `${reading.n}日後`
  },
  monthClampedNote() {
    return '月末に寄せた'
  },
}
