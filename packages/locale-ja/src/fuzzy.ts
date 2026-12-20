import type { OffsetDirection, ParsedReading, Reading, ReadingUnit } from 'hizuke'
import { jaReadingLexicon } from './lexicon.js'
import { normalizeJapaneseDateText, toHiraganaReading } from './normalize.js'
import { NUMBER_PATTERN, parseNumber } from './number.js'

interface OffsetTemplate {
  readonly suffix: string
  readonly unit: ReadingUnit
  readonly direction: OffsetDirection
  readonly labelUnit: string
  readonly labelDirection: string
}

const OFFSET_UNITS: readonly {
  readonly reading: string
  readonly unit: ReadingUnit
  readonly label: string
}[] = [
  { reading: 'にち', unit: 'day', label: '日' },
  { reading: 'しゅうかん', unit: 'week', label: '週間' },
  { reading: 'かげつ', unit: 'month', label: 'か月' },
  { reading: 'ねん', unit: 'year', label: '年' },
]

const OFFSET_DIRECTIONS: readonly {
  readonly reading: string
  readonly direction: OffsetDirection
  readonly label: string
}[] = [
  { reading: 'ご', direction: 'after', label: '後' },
  { reading: 'まえ', direction: 'before', label: '前' },
  { reading: 'おくれ', direction: 'delay', label: '遅れ' },
  { reading: 'はやめ', direction: 'early', label: '早め' },
]

const OFFSET_TEMPLATES: readonly OffsetTemplate[] = OFFSET_UNITS.flatMap(
  (unit) =>
    OFFSET_DIRECTIONS.map((direction) => ({
      suffix: `${unit.reading}${direction.reading}`,
      unit: unit.unit,
      direction: direction.direction,
      labelUnit: unit.label,
      labelDirection: direction.label,
    })),
)

function thresholdFor(target: string): number {
  return Array.from(target).length <= 4 ? 1 : 2
}

/** ひらがなの編集距離（挿入・削除・置換）。 */
function hiraganaEditDistance(left: string, right: string): number {
  const a = Array.from(left)
  const b = Array.from(right)
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index)
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i]
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      current[j] = Math.min(
        previous[j]! + 1,
        current[j - 1]! + 1,
        previous[j - 1]! + cost,
      )
    }
    previous = current
  }
  return previous[b.length]!
}

interface NearCandidate {
  readonly distance: number
  readonly reading: Reading
  readonly label: string
}

function nearOffset(value: string): NearCandidate[] {
  const match = new RegExp(`^(${NUMBER_PATTERN})(.*)$`, 'u').exec(value)
  if (match === null) return []
  const amountText = match[1]!
  const amount = parseNumber(amountText)
  if (amount === null) return []
  const suffix = toHiraganaReading(match[2]!)
  if (suffix === '') return []
  const candidates: NearCandidate[] = []
  for (const template of OFFSET_TEMPLATES) {
    const distance = hiraganaEditDistance(suffix, template.suffix)
    if (distance > thresholdFor(template.suffix)) continue
    candidates.push({
      distance,
      reading: {
        op: 'offset',
        n: amount,
        unit: template.unit,
        direction: template.direction,
        anchor: 'today',
      },
      label: `${amountText}${template.labelUnit}${template.labelDirection}`,
    })
  }
  return candidates
}

function nearFixed(value: string): NearCandidate[] {
  const reading = toHiraganaReading(value)
  const candidates: NearCandidate[] = []
  for (const entry of jaReadingLexicon) {
    const distance = hiraganaEditDistance(reading, entry.hiragana)
    if (distance > thresholdFor(entry.hiragana)) continue
    candidates.push({
      distance,
      reading: entry.reading,
      label: entry.label,
    })
  }
  return candidates
}

function pickClosest(candidates: NearCandidate[]): ParsedReading[] {
  if (candidates.length === 0) return []
  const sorted = [...candidates].sort((a, b) => a.distance - b.distance)
  const bestDistance = sorted[0]!.distance
  return sorted
    .filter((candidate) => candidate.distance === bestDistance)
    .map((candidate) => ({
      reading: candidate.reading,
      label: candidate.label,
    }))
}

/**
 * 読めない入力に近い読みを、ひらがなに揃えた読みで比べて返す（D-031）。
 *
 * 数字を含む差分の読みでは、入力の数字を変えずに単位・向きだけを比べる
 * （D-032・I-3）。返す読みは候補として並べるだけで、選択中にはしない。
 */
export function nearJapaneseDateText(input: string): ParsedReading[] {
  const value = normalizeJapaneseDateText(input)
  if (value === '') return []

  if (value === '来月') {
    return [{ reading: { op: 'endOfMonth', months: 1 }, label: '来月月末' }]
  }

  return pickClosest([...nearFixed(value), ...nearOffset(value)])
}
