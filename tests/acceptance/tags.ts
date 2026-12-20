/**
 * 受け入れテストが根拠にする正本のタグ。
 * タグは tests/verification/traceability.ts が拾い、wiring.test.ts が実在を確かめる。
 */
export const FEATURE_TAGS: Readonly<Record<string, readonly string[]>> = {
  'relative-date-from-today.feature': [
    '[D-002]',
    '[D-124]',
    '[D-125]',
    '[D-126]',
    '[D-127]',
  ],
  'reset-uses-configured-date.feature': [
    '[D-004]',
    '[D-107]',
    '[policy:offset-anchor]',
  ],
  'year-omitted-has-two-candidates.feature': [
    '[D-020]',
    '[D-042]',
    '[D-104]',
    '[policy:year-omitted]',
  ],
  'ambiguous-not-selected.feature': [
    '[I-2]',
    '[D-021]',
    '[D-023]',
    '[D-024]',
    '[D-040]',
    '[D-041]',
    '[D-105]',
    '[policy:bare-number]',
    '[policy:next-week]',
    '[policy:next-weekday]',
  ],
  'mode-open-trigger.feature': [
    '[D-001]',
    '[D-012]',
    '[D-013]',
    '[D-096]',
    '[D-097]',
    '[D-108]',
    '[policy:open-trigger]',
    '[policy:host-keys]',
  ],
}

export const BENCH_EXPECTATION_TAGS: Readonly<Record<string, readonly string[]>> = {
  ok: ['[D-124]', '[G-40]'],
  ambiguous: ['[I-2]', '[D-040]', '[D-041]', '[G-40]'],
  reject: ['[I-1]', '[D-026]', '[D-027]', '[G-40]'],
  'no-parse-or-suggest': ['[I-3]', '[D-030]', '[D-031]', '[D-032]', '[G-40]'],
  'no-read': ['[D-128]'],
}

export function tagsForFeatureFile(file: string): readonly string[] {
  return FEATURE_TAGS[file] ?? []
}

export function tagsForBenchKind(kind: string): readonly string[] {
  return BENCH_EXPECTATION_TAGS[kind] ?? []
}
