/** 日本語の数字表記を解釈する純関数。 */
const KANJI_DIGITS: Record<string, number> = {
  〇: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
}

const KANJI_UNITS: Record<string, number> = {
  十: 10,
  百: 100,
  千: 1000,
}

const KANJI_NUMBER = '[〇一二三四五六七八九十百千]+'

/** 数字の並び。半角数字か漢数字。 */
export const NUMBER_PATTERN = `(?:[0-9]+|${KANJI_NUMBER})`

/** 漢数字だけの表記を数値にする。位取りが無い表記（二〇二六）は桁を並べる。 */
export function parseKanjiNumber(text: string): number | null {
  if (text.length === 0 || !new RegExp(`^${KANJI_NUMBER}$`).test(text)) {
    return null
  }
  if (!/[十百千]/.test(text)) {
    let value = 0
    for (const char of text) {
      const digit = KANJI_DIGITS[char]
      if (digit === undefined) return null
      value = value * 10 + digit
    }
    return value
  }
  let total = 0
  let current = 0
  for (const char of text) {
    const digit = KANJI_DIGITS[char]
    if (digit !== undefined) {
      current = digit
      continue
    }
    const unit = KANJI_UNITS[char]
    if (unit === undefined) return null
    total += (current === 0 ? 1 : current) * unit
    current = 0
  }
  return total + current
}

/** 半角数字または漢数字を数値にする。 */
export function parseNumber(text: string): number | null {
  if (/^[0-9]+$/.test(text)) return Number(text)
  return parseKanjiNumber(text)
}

/** 日付の単位の直前にある漢数字をアラビア数字に直す。一昨日などの語は変えない。 */
export function normalizeKanjiNumerals(text: string): string {
  const withUnits = text.replace(
    new RegExp(`(${KANJI_NUMBER})(?=(?:年|月|日|週間|か月|ヶ月|ヵ月|カ月))`, 'g'),
    (match) => {
      const value = parseKanjiNumber(match)
      return value === null ? match : String(value)
    },
  )
  if (new RegExp(`^${KANJI_NUMBER}$`).test(withUnits)) {
    const value = parseKanjiNumber(withUnits)
    return value === null ? withUnits : String(value)
  }
  return withUnits
}
