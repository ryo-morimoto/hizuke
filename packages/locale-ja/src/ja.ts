/**
 * 層 2 の日本語の束。
 *
 * 入力の正規化（空白・全角・助詞）と、語から中間表現（Reading）への写しだけを持つ。
 * 日付の解決・検証・policy の適用は hizuke（層 1）が行う。
 */
import type { LocalePack, ParsedReading, Reading, Weekday } from 'hizuke'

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

const NUMBER_PATTERN = '(?:[0-9]+|[〇一二三四五六七八九十百千]+)'

function normalize(input: string): string {
  let text = input.trim()
  text = text.replace(/[０-９]/g, (digit) =>
    String.fromCharCode(digit.charCodeAt(0) - 0xfee0),
  )
  text = text.replace(/／/g, '/').replace(/－/g, '-')
  text = text.trim()
  while (/(?:まで|に|は)$/.test(text)) {
    text = text.replace(/(?:まで|に|は)$/, '').trim()
  }
  return text
}

function parseNumber(text: string): number | null {
  if (/^[0-9]+$/.test(text)) return Number(text)
  if (!/^[〇一二三四五六七八九十百千]+$/.test(text)) return null
  let total = 0
  let current = 0
  let sawDigit = false
  for (const char of text) {
    const digit = KANJI_DIGITS[char]
    if (digit !== undefined) {
      current = digit
      sawDigit = true
      continue
    }
    const unit = KANJI_UNITS[char]
    if (unit === undefined) return null
    total += (current === 0 ? 1 : current) * unit
    current = 0
    sawDigit = true
  }
  if (!sawDigit) return null
  return total + current
}

function parsed(reading: Reading, label: string): ParsedReading[] {
  return [{ reading, label }]
}

const DAY_WORDS: Record<string, number> = {
  今日: 0,
  明日: 1,
  あした: 1,
  明後日: 2,
  あさって: 2,
  昨日: -1,
  きのう: -1,
  一昨日: -2,
  おととい: -2,
}

const KANJI_WEEKDAYS: Record<string, Weekday> = {
  月: 'mon',
  火: 'tue',
  水: 'wed',
  木: 'thu',
  金: 'fri',
  土: 'sat',
  日: 'sun',
}

function parse(text: string): ParsedReading[] {
  const value = normalize(text)
  if (value === '') return []

  // 年つきの日付（ISO・スラッシュ・日本語・数字 8 桁）
  {
    const match =
      /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value) ??
      /^(\d{4})\/(\d{1,2})\/(\d{1,2})$/.exec(value) ??
      /^(\d{4})(\d{2})(\d{2})$/.exec(value)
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
    const japanese = /^(\d{4})年(.+?)月(.+?)日$/.exec(value)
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
    const match = /^(今月|来月|再来月)(.+?)日$/.exec(value)
    if (match !== null) {
      const day = parseNumber(match[2]!)
      if (day !== null) {
        const months = match[1] === '今月' ? 0 : match[1] === '来月' ? 1 : 2
        return parsed({ op: 'monthDayOffset', months, d: day }, value)
      }
    }
  }

  // 年を省いた月日（1/12・1月12日）
  {
    const slash = /^([^/]+)\/([^/]+)$/.exec(value)
    if (slash !== null) {
      const month = parseNumber(slash[1]!)
      const day = parseNumber(slash[2]!)
      if (month !== null && day !== null) {
        return parsed({ op: 'monthDay', m: month, d: day }, value)
      }
    }
    const japanese = /^(.+?)月(.+?)日$/.exec(value)
    if (japanese !== null) {
      const month = parseNumber(japanese[1]!)
      const day = parseNumber(japanese[2]!)
      if (month !== null && day !== null) {
        return parsed({ op: 'monthDay', m: month, d: day }, value)
      }
    }
  }

  // 月末・週末
  {
    const match = /^(再来月末|来月末|今月末|月末)$/.exec(value)
    if (match !== null) {
      const months =
        match[1] === '来月末' ? 1 : match[1] === '再来月末' ? 2 : 0
      return parsed({ op: 'endOfMonth', months }, value)
    }
  }
  {
    const match = /^(今週末|来週末|週末)$/.exec(value)
    if (match !== null) {
      return parsed(
        { op: 'weekend', which: match[1] === '来週末' ? 'next' : 'this' },
        value,
      )
    }
  }

  // 日の言い方
  if (value in DAY_WORDS) {
    return parsed({ op: 'day', offset: DAY_WORDS[value]! }, value)
  }

  // 差分（3日後・4日遅れ・2週間前・1か月後・1年後）
  {
    const match = new RegExp(
      `^(${NUMBER_PATTERN})(日|週間|か月|ヶ月|ヵ月|カ月|年)(後|前|遅れ|早め)$`,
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

  // 週
  {
    const match = /^(再来週|来週|先週|今週)$/.exec(value)
    if (match !== null) {
      const which =
        match[1] === '再来週'
          ? 'after-next'
          : match[1] === '来週'
            ? 'next'
            : match[1] === '先週'
              ? 'last'
              : 'this'
      return parsed({ op: 'week', which }, value)
    }
  }

  // 曜日（来週の金曜・今週金曜・次の金曜・金曜）
  {
    const match = /^(来週の|次の|今週の|今週)?([月火水木金土日])曜日?$/.exec(
      value,
    )
    if (match !== null) {
      const weekday = KANJI_WEEKDAYS[match[2]!]!
      const prefix = match[1] ?? ''
      if (prefix === '次の') {
        return parsed({ op: 'nextWeekday', weekday }, value)
      }
      const which =
        prefix === '来週の'
          ? 'next-week'
          : prefix === '今週の' || prefix === '今週'
            ? 'this-week'
            : 'coming'
      return parsed({ op: 'weekday', weekday, which }, value)
    }
  }

  // 日だけ（12日・25日に）
  {
    const match = new RegExp(`^(${NUMBER_PATTERN})日$`).exec(value)
    if (match !== null) {
      const day = parseNumber(match[1]!)
      if (day !== null) return parsed({ op: 'dayOfMonth', d: day }, value)
    }
  }

  // 数字だけ（12）
  {
    const match = new RegExp(`^(${NUMBER_PATTERN})$`).exec(value)
    if (match !== null) {
      const amount = parseNumber(match[1]!)
      if (amount !== null) return parsed({ op: 'bareNumber', n: amount }, value)
    }
  }

  return []
}

function near(text: string): ParsedReading[] {
  const value = normalize(text)
  if (value === '') return []

  const numeric = new RegExp(`^(${NUMBER_PATTERN})にちご$`).exec(value)
  if (numeric !== null) {
    const amount = parseNumber(numeric[1]!)
    if (amount !== null) {
      return parsed(
        {
          op: 'offset',
          n: amount,
          unit: 'day',
          direction: 'after',
          anchor: 'today',
        },
        `${amount}日後`,
      )
    }
  }

  if (value === 'あすた') {
    return parsed({ op: 'day', offset: 1 }, '明日')
  }

  if (value === '来月') {
    return parsed({ op: 'endOfMonth', months: 1 }, '来月月末')
  }

  return []
}

const DEFAULT_LABELS: Record<string, string> = {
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
  parse,
  near,
  defaultLabel(token) {
    return DEFAULT_LABELS[token] ?? token
  },
}
