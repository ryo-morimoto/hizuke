import type { Reading, Weekday } from 'hizuke'

/**
 * 日本語の固定語を中間表現（S1 の `Reading` 契約）へ写す表。
 *
 * `words` は正規化後の入力、`hiragana` は D-031 の近い候補の比較に使う
 * ひらがなの読み、`reading` は語の意味だけを表す（日付への解決は層 1）。
 * 数字を含む形（年月日・差分・日だけ・数字だけ・月の日）と、曜日の前に
 * 付く語（来週の・今週の・次の）は `parseJapaneseDateText` が規則で写す。
 */
export interface JaReadingLexiconEntry {
  readonly words: readonly string[]
  readonly hiragana: string
  readonly reading: Reading
  /** 近い候補として出すときの「何と読んだか」。 */
  readonly label: string
}

/** 日本語の曜日から `Weekday` への対応。 */
export const JA_WEEKDAY_KANJI: Readonly<Record<string, Weekday>> = {
  月: 'mon',
  火: 'tue',
  水: 'wed',
  木: 'thu',
  金: 'fri',
  土: 'sat',
  日: 'sun',
}

export const jaReadingLexicon: readonly JaReadingLexiconEntry[] = [
  {
    words: ['今日'],
    hiragana: 'きょう',
    reading: { op: 'day', offset: 0 },
    label: '今日',
  },
  {
    words: ['明日', 'あした'],
    hiragana: 'あした',
    reading: { op: 'day', offset: 1 },
    label: '明日',
  },
  {
    words: ['明後日', 'あさって'],
    hiragana: 'あさって',
    reading: { op: 'day', offset: 2 },
    label: '明後日',
  },
  {
    words: ['昨日', 'きのう'],
    hiragana: 'きのう',
    reading: { op: 'day', offset: -1 },
    label: '昨日',
  },
  {
    words: ['一昨日', 'おととい'],
    hiragana: 'おととい',
    reading: { op: 'day', offset: -2 },
    label: '一昨日',
  },
  {
    words: ['再来週'],
    hiragana: 'さらいしゅう',
    reading: { op: 'week', which: 'after-next' },
    label: '再来週',
  },
  {
    words: ['来週'],
    hiragana: 'らいしゅう',
    reading: { op: 'week', which: 'next' },
    label: '来週',
  },
  {
    words: ['先週'],
    hiragana: 'せんしゅう',
    reading: { op: 'week', which: 'last' },
    label: '先週',
  },
  {
    words: ['今週'],
    hiragana: 'こんしゅう',
    reading: { op: 'week', which: 'this' },
    label: '今週',
  },
  {
    words: ['月曜', '月曜日'],
    hiragana: 'げつようび',
    reading: { op: 'weekday', weekday: 'mon', which: 'coming' },
    label: '月曜日',
  },
  {
    words: ['火曜', '火曜日'],
    hiragana: 'かようび',
    reading: { op: 'weekday', weekday: 'tue', which: 'coming' },
    label: '火曜日',
  },
  {
    words: ['水曜', '水曜日'],
    hiragana: 'すいようび',
    reading: { op: 'weekday', weekday: 'wed', which: 'coming' },
    label: '水曜日',
  },
  {
    words: ['木曜', '木曜日'],
    hiragana: 'もくようび',
    reading: { op: 'weekday', weekday: 'thu', which: 'coming' },
    label: '木曜日',
  },
  {
    words: ['金曜', '金曜日'],
    hiragana: 'きんようび',
    reading: { op: 'weekday', weekday: 'fri', which: 'coming' },
    label: '金曜日',
  },
  {
    words: ['土曜', '土曜日'],
    hiragana: 'どようび',
    reading: { op: 'weekday', weekday: 'sat', which: 'coming' },
    label: '土曜日',
  },
  {
    words: ['日曜', '日曜日'],
    hiragana: 'にちようび',
    reading: { op: 'weekday', weekday: 'sun', which: 'coming' },
    label: '日曜日',
  },
  {
    words: ['今週末'],
    hiragana: 'こんしゅうまつ',
    reading: { op: 'weekend', which: 'this' },
    label: '今週末',
  },
  {
    words: ['来週末'],
    hiragana: 'らいしゅうまつ',
    reading: { op: 'weekend', which: 'next' },
    label: '来週末',
  },
  {
    words: ['週末'],
    hiragana: 'しゅうまつ',
    reading: { op: 'weekend', which: 'this' },
    label: '週末',
  },
  {
    words: ['再来月末'],
    hiragana: 'さらいげつまつ',
    reading: { op: 'endOfMonth', months: 2 },
    label: '再来月末',
  },
  {
    words: ['来月末'],
    hiragana: 'らいげつまつ',
    reading: { op: 'endOfMonth', months: 1 },
    label: '来月末',
  },
  {
    words: ['今月末'],
    hiragana: 'こんげつまつ',
    reading: { op: 'endOfMonth', months: 0 },
    label: '今月末',
  },
  {
    words: ['月末'],
    hiragana: 'げつまつ',
    reading: { op: 'endOfMonth', months: 0 },
    label: '月末',
  },
]

/** 正規化後の固定語から項目を引く。 */
export function findLexiconEntry(
  value: string,
): JaReadingLexiconEntry | undefined {
  return jaReadingLexicon.find((entry) => entry.words.includes(value))
}
