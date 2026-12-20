import { normalizeKanjiNumerals } from './number.js'

/**
 * 日本語の日付入力を読む前に揃える（全角・半角・空白・漢数字・助詞）。
 *
 * 全角の数字・記号は NFKC で半角にし、前後の空白を除く。日本語の文字の間や
 * 数字と日本語の文字の間の空白は詰めるが、数字どうしの間の空白は残す
 * （「12/25 15」を 1 つの数字に混ぜない）。日付の単位の直前の漢数字は
 * アラビア数字に直し、末尾の助詞（まで・に・は）は繰り返し除く。
 */
export function normalizeJapaneseDateText(input: string): string {
  let text = input.normalize('NFKC').trim()
  text = text.replace(/\s+/gu, ' ')
  text = text.replace(/(?<=[^\x00-\x7F])\s+(?=[^\x00-\x7F])/gu, '')
  text = text.replace(/(?<=[^\x00-\x7F])\s+(?=[0-9A-Za-z])/gu, '')
  text = text.replace(/(?<=[0-9A-Za-z])\s+(?=[^\x00-\x7F])/gu, '')
  text = text.replace(/\s*([/-])\s*/gu, '$1')
  text = normalizeKanjiNumerals(text)
  while (/(?:まで|に|は)$/u.test(text)) {
    text = text.replace(/(?:まで|に|は)$/u, '').trim()
  }
  return text
}

/** ひらがなに揃えた読み。カタカナ（半角を含む）をひらがなにする。 */
export function toHiraganaReading(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\u30a1-\u30f6]/g, (char) =>
      String.fromCharCode(char.charCodeAt(0) - 0x60),
    )
}
