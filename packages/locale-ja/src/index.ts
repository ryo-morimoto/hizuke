// 層 2 の日本語の束（D-132）。
// 正規化・語彙の写し・近い候補の純関数は層 1 からも呼べるように公開する。
export { jaLocalePack } from './ja.js'
export {
  normalizeJapaneseDateText,
  toHiraganaReading,
} from './normalize.js'
export { parseJapaneseDateText } from './parse.js'
export { nearJapaneseDateText } from './fuzzy.js'
export {
  JA_WEEKDAY_KANJI,
  findLexiconEntry,
  jaReadingLexicon,
  type JaReadingLexiconEntry,
} from './lexicon.js'
