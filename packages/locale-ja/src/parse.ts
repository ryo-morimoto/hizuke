import type { ParsedReading, Reading } from 'hizuke'
import { findLexiconEntry, JA_WEEKDAY_KANJI } from './lexicon.js'
import { normalizeJapaneseDateText } from './normalize.js'
import { NUMBER_PATTERN, parseNumber } from './number.js'

function parsed(reading: Reading, label: string): ParsedReading[] {
  return [{ reading, label }]
}

const WEEKDAY_PREFIX =
  /^(来週の|来週|次の|今週の|今週)?([月火水木金土日])曜日?$/u

/**
 * 日本語の入力を中間表現の読みの並びに写す。
 *
 * 仕様の「読める入力」（D-124〜D-127）だけを読む。固定語は
 * `jaReadingLexicon`、数字を含む形と曜日の前の語は規則で写す。
 * 日付への解決・検証・policy の適用はここでは行わない。
 */
export function parseJapaneseDateText(input: string): ParsedReading[] {
  const value = normalizeJapaneseDateText(input)
  if (value === '') return []

  const fixed = findLexiconEntry(value)
  if (fixed !== undefined) return parsed(fixed.reading, fixed.label)

  // 年つきの日付（ISO・スラッシュ・日本語・数字 8 桁）
  {
    const match =
      /^(\d{4})-(\d{1,2})-(\d{1,2})$/u.exec(value) ??
      /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/u.exec(value) ??
      /^(\d{4})(\d{2})(\d{2})$/u.exec(value)
    if (match !== null) {
      return parsed(
        {
          op: 'date',
          y: Number(match[1]),
          m: Number(match[2]),
          d: Number(match[3]),
        },
        value,
      )
    }
    const japanese = /^(\d{4})年(.+?)月(.+?)日$/u.exec(value)
    if (japanese !== null) {
      const month = parseNumber(japanese[2]!)
      const day = parseNumber(japanese[3]!)
      if (month !== null && day !== null) {
        return parsed(
          { op: 'date', y: Number(japanese[1]), m: month, d: day },
          value,
        )
      }
    }
  }

  // 今月・来月・再来月の日
  {
    const match = /^(今月|来月|再来月)(.+?)日$/u.exec(value)
    if (match !== null) {
      const day = parseNumber(match[2]!)
      if (day !== null) {
        const months = match[1] === '今月' ? 0 : match[1] === '来月' ? 1 : 2
        return parsed(
          { op: 'monthDayOffset', months, d: day },
          value,
        )
      }
    }
  }

  // 年を省いた月日（1/12・1月12日）
  {
    const slash = /^([^/]+)\/([^/]+)$/u.exec(value)
    if (slash !== null) {
      const month = parseNumber(slash[1]!)
      const day = parseNumber(slash[2]!)
      if (month !== null && day !== null) {
        return parsed({ op: 'monthDay', m: month, d: day }, value)
      }
    }
    const japanese = /^(.+?)月(.+?)日$/u.exec(value)
    if (japanese !== null) {
      const month = parseNumber(japanese[1]!)
      const day = parseNumber(japanese[2]!)
      if (month !== null && day !== null) {
        return parsed({ op: 'monthDay', m: month, d: day }, value)
      }
    }
  }

  // 差分（3日後・4日遅れ・2週間前・1か月後・1年後）
  {
    const match = new RegExp(
      `^(${NUMBER_PATTERN})(日|週間|か月|ヶ月|ヵ月|カ月|年)(後|前|遅れ|早め)$`,
      'u',
    ).exec(value)
    if (match !== null) {
      const amount = parseNumber(match[1]!)
      if (amount !== null) {
        const unit =
          match[2] === '日'
            ? 'day'
            : match[2] === '週間'
              ? 'week'
              : match[2] === '年'
                ? 'year'
                : 'month'
        const direction =
          match[3] === '後'
            ? 'after'
            : match[3] === '前'
              ? 'before'
              : match[3] === '遅れ'
                ? 'delay'
                : 'early'
        return parsed(
          { op: 'offset', n: amount, unit, direction },
          value,
        )
      }
    }
  }

  // 曜日（来週の金曜・今週金曜・次の金曜・金曜）
  {
    const match = WEEKDAY_PREFIX.exec(value)
    if (match !== null) {
      const weekday = JA_WEEKDAY_KANJI[match[2]!]!
      const prefix = match[1] ?? ''
      if (prefix === '次の') {
        return parsed({ op: 'nextWeekday', weekday }, value)
      }
      const which =
        prefix === '来週の' || prefix === '来週'
          ? 'next-week'
          : prefix === '今週の' || prefix === '今週'
            ? 'this-week'
            : 'coming'
      return parsed({ op: 'weekday', weekday, which }, value)
    }
  }

  // 日だけ（12日・25日に）
  {
    const match = new RegExp(`^(${NUMBER_PATTERN})日$`, 'u').exec(value)
    if (match !== null) {
      const day = parseNumber(match[1]!)
      if (day !== null) return parsed({ op: 'dayOfMonth', d: day }, value)
    }
  }

  // 数字だけ（12）
  {
    const match = new RegExp(`^(${NUMBER_PATTERN})$`, 'u').exec(value)
    if (match !== null) {
      const amount = parseNumber(match[1]!)
      if (amount !== null) {
        return parsed({ op: 'bareNumber', n: amount }, value)
      }
    }
  }

  return []
}
