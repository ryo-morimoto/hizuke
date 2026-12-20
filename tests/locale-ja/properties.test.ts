import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { createDateReader } from 'hizuke'
import {
  jaLocalePack,
  nearJapaneseDateText,
  parseJapaneseDateText,
} from '@hizuke/locale-ja'
import { loadBusinessPolicy } from '../acceptance/policy.js'
import { toContractPolicy } from '../verification/contracts.js'
import * as oracle from '../verification/oracle/calendar.js'
import {
  arbJapaneseInput,
  arbSuggestContext,
  toFullWidth,
  toKanjiNumber,
} from '../verification/generators.js'

const SEED = 20261220
const TODAY = '2026-12-17'
const reader = createDateReader(jaLocalePack)
const BUSINESS_POLICY = loadBusinessPolicy()

function contextFromGenerated(generated: {
  today: string
  base: string
  policy: Parameters<typeof toContractPolicy>[0]
}) {
  return {
    today: generated.today,
    base: generated.base,
    locale: 'ja-JP',
    policy: toContractPolicy(generated.policy),
  }
}

function semanticSignature(suggestion: ReturnType<typeof reader.suggest>): string {
  return JSON.stringify({
    status: suggestion.status,
    selected: suggestion.selected,
    candidates: suggestion.candidates.map((candidate) => ({
      iso: candidate.iso,
      kind: candidate.kind,
      label: candidate.label,
      note: candidate.note ?? null,
    })),
  })
}

function toKatakana(text: string): string {
  return text.replace(/[\u3041-\u3096]/gu, (char) =>
    String.fromCharCode(char.charCodeAt(0) + 0x60),
  )
}

/** 仕様の数字の単位の直前だけを漢数字にした変種。変換できる箇所が無ければ null。 */
function toKanjiVariant(input: string): string | null {
  let changed = false
  const converted = input.replace(
    /[0-9]+(?=年|月|日|週間|か月|ヶ月|ヵ月|カ月)/gu,
    (match) => {
      const kanji = toKanjiNumber(Number(match))
      if (kanji === match) return match
      changed = true
      return kanji
    },
  )
  if (!changed && /^[0-9]+$/u.test(input)) {
    const kanji = toKanjiNumber(Number(input))
    if (kanji !== input) {
      changed = true
      return kanji
    }
  }
  return changed ? converted : null
}

describe('[D-124]〜[D-127] 日本語の表記ゆれは同じ読みとラベルになる', () => {
  it('[D-124] [D-125] [D-126] [D-127] 全角/半角・前後の空白・助詞の揺れは同じ読みと候補になる', async () => {
    await fc.assert(
      fc.property(
        fc.tuple(arbJapaneseInput, arbSuggestContext),
        ([input, generated]) => {
          const context = contextFromGenerated(generated)
          const baseParsed = parseJapaneseDateText(input)
          const baseSuggestion = reader.suggest(input, context)
          const variants = [
            toFullWidth(input),
            `  ${input}\u3000`,
            `${input}に`,
            `${input}は`,
            `${input}まで`,
          ]
          for (const variant of variants) {
            expect(
              parseJapaneseDateText(variant),
              `parse ${JSON.stringify(variant)}`,
            ).toEqual(baseParsed)
            expect(
              semanticSignature(reader.suggest(variant, context)),
              `suggest ${JSON.stringify(variant)}`,
            ).toBe(semanticSignature(baseSuggestion))
          }
        },
      ),
      { numRuns: 120, seed: SEED },
    )
  })

  it('[D-124] [D-125] [D-126] [D-127] 漢数字の揺れは同じ読みと候補になる（生成器の分布も確かめる）', async () => {
    const sampled = await fc.sample(arbJapaneseInput, {
      numRuns: 1200,
      seed: SEED,
    })
    const convertible = sampled.filter((input) => toKanjiVariant(input) !== null)
    expect(convertible.length).toBeGreaterThanOrEqual(300)

    await fc.assert(
      fc.property(arbJapaneseInput, (input) => {
        const variant = toKanjiVariant(input)
        if (variant === null) return
        expect(
          parseJapaneseDateText(variant),
          `${JSON.stringify(input)} -> ${JSON.stringify(variant)}`,
        ).toEqual(parseJapaneseDateText(input))
      }),
      { numRuns: 300, seed: SEED },
    )
  })

  it('[D-124] [D-125] [D-126] [D-127] 1〜31 の数字は、年月日・差分・日だけ・数字だけで漢数字と同値になる', async () => {
    await fc.assert(
      fc.property(fc.integer({ min: 1, max: 31 }), (amount) => {
        const arabic = String(amount)
        const kanji = toKanjiNumber(amount)
        const pairs: readonly [string, string][] = [
          [`${arabic}日`, `${kanji}日`],
          [`${arabic}日後`, `${kanji}日後`],
          [`${arabic}日遅れ`, `${kanji}日遅れ`],
          [`${arabic}週間前`, `${kanji}週間前`],
          [`${arabic}か月後`, `${kanji}か月後`],
          [`${arabic}年後`, `${kanji}年後`],
          [`${arabic}月12日`, `${kanji}月12日`],
          [arabic, kanji],
        ]
        for (const [canonical, variant] of pairs) {
          expect(
            parseJapaneseDateText(variant),
            `${canonical} / ${variant}`,
          ).toEqual(parseJapaneseDateText(canonical))
        }
      }),
      { numRuns: 60, seed: SEED },
    )
  })
})

describe('[I-3] [D-032] [D-031] [policy:fuzzy] 近い候補は数字を変えず、ひらがな読みで比べる', () => {
  const suffixCases: readonly {
    readonly suffix: string
    readonly unit: 'day' | 'week' | 'month' | 'year'
    readonly direction: 'after' | 'before' | 'delay' | 'early'
    readonly labelSuffix: string
  }[] = [
    { suffix: 'にちこ', unit: 'day', direction: 'after', labelSuffix: '日後' },
    { suffix: 'にちまえ', unit: 'day', direction: 'before', labelSuffix: '日前' },
    { suffix: 'にちおくれ', unit: 'day', direction: 'delay', labelSuffix: '日遅れ' },
    { suffix: 'しゅうかんこ', unit: 'week', direction: 'after', labelSuffix: '週間後' },
    { suffix: 'かげつまえ', unit: 'month', direction: 'before', labelSuffix: 'か月前' },
    { suffix: 'ねんご', unit: 'year', direction: 'after', labelSuffix: '年後' },
  ]

  function expectedIso(
    amount: number,
    unit: string,
    direction: string,
  ): string {
    const sign = direction === 'after' || direction === 'delay' ? 1 : -1
    if (unit === 'day') return oracle.addDays(TODAY, sign * amount)
    if (unit === 'week') return oracle.addDays(TODAY, sign * amount * 7)
    if (unit === 'month') {
      return oracle.addMonthsClamped(TODAY, sign * amount).date
    }
    return oracle.addMonthsClamped(TODAY, sign * amount * 12).date
  }

  it('[I-3] [D-032] [D-031] [policy:fuzzy] 数字の部分を変えず、全角・カタカナでも同じ近い候補を返す', async () => {
    await fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 31 }),
        fc.constantFrom(...suffixCases),
        (amount, item) => {
          const input = `${amount}${item.suffix}`
          const expected = {
            reading: {
              op: 'offset',
              n: amount,
              unit: item.unit,
              direction: item.direction,
              anchor: 'today',
            },
            label: `${amount}${item.labelSuffix}`,
          } as const
          const near = nearJapaneseDateText(input)
          expect(near, input).toContainEqual(expected)
          for (const candidate of near) {
            expect(candidate.label, input).toContain(String(amount))
            if (candidate.reading.op === 'offset') {
              expect(candidate.reading.n, input).toBe(amount)
            }
          }

          for (const variant of [
            toFullWidth(input),
            `${amount}${toKatakana(item.suffix)}`,
          ]) {
            expect(nearJapaneseDateText(variant), variant).toEqual(near)
          }

          const suggestion = reader.suggest(input, {
            today: TODAY,
            base: TODAY,
            locale: 'ja-JP',
            policy: BUSINESS_POLICY,
          })
          expect(suggestion.status, input).toBe('unreadable')
          expect(suggestion.selected, input).toBe(-1)
          const candidate = suggestion.candidates.find(
            (item) => item.label === expected.label,
          )
          expect(candidate, input).toMatchObject({
            iso: expectedIso(amount, item.unit, item.direction),
            kind: 'fuzzy',
            label: expected.label,
          })
          for (const item of suggestion.candidates) {
            expect(item.label, input).toContain(String(amount))
          }
        },
      ),
      { numRuns: 120, seed: SEED },
    )
  })
})
