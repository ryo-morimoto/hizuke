import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { cases, contractCases } from './cases.js'

interface DecisionsDoc {
  decisions: Array<{ id: string; status: string }>
}

interface PoliciesDoc {
  invariants: Array<{ id: string }>
  policies: Array<{ id: string }>
}

interface ReviewDoc {
  criteria: Array<{ gaps?: Array<{ id: string }> }>
}

const readYaml = <T>(path: string): T =>
  parse(readFileSync(new URL(`../../../${path}`, import.meta.url), 'utf8')) as T

const decisions = readYaml<DecisionsDoc>('data/decisions.yaml')
const policies = readYaml<PoliciesDoc>('data/policies.yaml')
const review = readYaml<ReviewDoc>('data/review.yaml')

const decisionIds = new Set(decisions.decisions.map((d) => d.id))
const supersededDecisionIds = new Set(
  decisions.decisions.filter((d) => d.status === 'superseded').map((d) => d.id),
)
const invariantIds = new Set(policies.invariants.map((i) => i.id))
const policyIds = new Set(policies.policies.map((p) => p.id))
const gapIds = new Set(
  review.criteria.flatMap((c) => (c.gaps ?? []).map((g) => g.id)),
)

const TAG_PATTERN = /^(?:D-\d{3}|G-\d{2}|I-\d+|policy:[a-z0-9-]+)$/

describe('UI 契約ケース表', () => {
  it('VE-3b が読む入口を公開する', () => {
    expect(cases).toBe(contractCases)
    expect(contractCases.length).toBeGreaterThan(0)
  })

  it('id が一意で、全ケースに id・area・タグ・前提・操作・期待がある', () => {
    const ids = new Set<string>()
    for (const c of contractCases) {
      expect(c.id, 'id は空でない').toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      expect(ids.has(c.id), `id が重複: ${c.id}`).toBe(false)
      ids.add(c.id)

      expect(['mode', 'keys', 'commit', 'ime', 'leave', 'calendar', 'accessibility']).toContain(c.area)
      expect(c.tags.length, `タグが無い: ${c.id}`).toBeGreaterThan(0)
      for (const tag of c.tags) {
        expect(tag, `タグの形: ${c.id} ${tag}`).toMatch(TAG_PATTERN)
      }

      expect(c.premise.scene).toMatch(/^(table-cell|form-field)$/)
      expect(c.premise.surface).toMatch(/^(closed|candidate-list|calendar-dialog)$/)
      expect(typeof c.premise.input).toBe('string')
      expect(c.premise.today).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(c.premise.baseDate === null || /^\d{4}-\d{2}-\d{2}$/.test(c.premise.baseDate)).toBe(true)
      expect(c.premise.selectedIndex === null || Number.isInteger(c.premise.selectedIndex)).toBe(true)
      expect(c.operation.length).toBeGreaterThan(0)

      expect(c.expected.surface).toMatch(/^(closed|candidate-list|calendar-dialog)$/)
      expect(Array.isArray(c.expected.hostReceived)).toBe(true)
      expect(c.expected.focus).toMatch(/^(field|calendar-day|table-next-row|host)$/)
      expect(c.expected.value === null || /^\d{4}-\d{2}-\d{2}$/.test(c.expected.value)).toBe(true)
      expect(c.expected.error.kind).toMatch(/^(none|red-text)$/)
      expect(c.expected.announcement === null || typeof c.expected.announcement === 'string').toBe(true)
    }
  })

  it('タグは正本に実在し、廃止された決定を指さない', () => {
    for (const c of contractCases) {
      for (const tag of c.tags) {
        if (tag.startsWith('D-')) {
          expect(decisionIds.has(tag), `${c.id}: ${tag} が data/decisions.yaml に無い`).toBe(true)
          expect(supersededDecisionIds.has(tag), `${c.id}: ${tag} は superseded`).toBe(false)
        } else if (tag.startsWith('G-')) {
          expect(gapIds.has(tag), `${c.id}: ${tag} が data/review.yaml に無い`).toBe(true)
        } else if (tag.startsWith('I-')) {
          expect(invariantIds.has(tag), `${c.id}: ${tag} が data/policies.yaml に無い`).toBe(true)
        } else if (tag.startsWith('policy:')) {
          const id = tag.slice('policy:'.length)
          expect(policyIds.has(id), `${c.id}: policy:${id} が data/policies.yaml に無い`).toBe(true)
        }
      }
    }
  })

  it('仕様の状態・場面・分類を網羅する', () => {
    const areas = new Set(contractCases.map((c) => c.area))
    expect([...areas].sort()).toEqual([
      'accessibility',
      'calendar',
      'commit',
      'ime',
      'keys',
      'leave',
      'mode',
    ])

    const surfaces = new Set(contractCases.map((c) => c.premise.surface))
    expect([...surfaces].sort()).toEqual(['calendar-dialog', 'candidate-list', 'closed'])
    const expectedSurfaces = new Set(contractCases.map((c) => c.expected.surface))
    expect([...expectedSurfaces].sort()).toEqual(['calendar-dialog', 'candidate-list', 'closed'])

    const scenes = new Set(contractCases.map((c) => c.premise.scene))
    expect([...scenes].sort()).toEqual(['form-field', 'table-cell'])
  })

  it('キー・IME・カレンダー・離脱・ARIA の決定と不足を網羅する', () => {
    const tags = new Set(contractCases.flatMap((c) => c.tags))
    const required = [
      // 閉じている・開いている・確定・離脱・キー
      'D-012',
      'D-013',
      'D-050',
      'D-051',
      'D-052',
      'D-053',
      'D-060',
      'D-061',
      'D-063',
      'D-080',
      'D-081',
      'D-082',
      'D-097',
      'D-108',
      'D-112',
      // 正本の policy
      'policy:open-trigger',
      'policy:host-keys',
      'policy:pass-enter-after-commit',
      'policy:unresolved-enter',
      'policy:pick-shortcut',
      // 正本の review が挙げた UI の不足
      'G-10',
      'G-11',
      'G-12',
      'G-13',
      'G-15',
    ]
    for (const tag of required) {
      expect(tags.has(tag as never), `ケース表に ${tag} の根拠が無い`).toBe(true)
    }
  })

  it('IME の composition と keyCode 229 のケースを持つ', () => {
    const hasKey = (predicate: (keyCode: number | undefined, composing: boolean | undefined) => boolean) =>
      contractCases.some((c) =>
        c.operation.some(
          (op) =>
            (op.type === 'key' || op.type === 'type') &&
            predicate(op.keyCode, op.isComposing),
        ),
      )
    expect(hasKey((_keyCode, composing) => composing === true)).toBe(true)
    expect(hasKey((keyCode) => keyCode === 229)).toBe(true)
  })

  it('Alt+1〜9 の 1 打選択を全部持ち、欄に留まる', () => {
    const digits = new Set<string>()
    for (const c of contractCases) {
      for (const op of c.operation) {
        if (op.type === 'key' && op.altKey === true && /^[1-9]$/.test(op.key)) {
          digits.add(op.key)
          expect(c.expected.focus, `${c.id}: 欄に留まる`).toBe('field')
          expect(c.expected.hostReceived, `${c.id}: 外へ渡さない`).toEqual([])
        }
      }
    }
    expect([...digits].sort()).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9'])
  })

  it('カレンダーの APG Date Picker Dialog のキーを全部持つ', () => {
    const calendarKeys = new Set(
      contractCases
        .filter((c) => c.premise.surface === 'calendar-dialog')
        .flatMap((c) =>
          c.operation
            .filter((op) => op.type === 'key')
            .map((op) => `${op.shiftKey === true ? 'Shift+' : ''}${op.key}`),
        ),
    )
    for (const key of [
      'ArrowLeft',
      'ArrowRight',
      'ArrowUp',
      'ArrowDown',
      'Home',
      'End',
      'PageUp',
      'PageDown',
      'Shift+PageUp',
      'Shift+PageDown',
      'Enter',
      ' ',
      'Escape',
    ]) {
      expect(calendarKeys.has(key), `カレンダーのキーが無い: ${key}`).toBe(true)
    }
  })

  it('期待値に実装依存の DOM 構造や見た目を持ち込まない', () => {
    const allowedExpectationKeys = new Set([
      'surface',
      'hostReceived',
      'focus',
      'value',
      'inputText',
      'selectedIndex',
      'error',
      'announcement',
      'calendarFocusDate',
      'candidates',
      'candidateTextIncludesDate',
      'aria',
      'stateConveyedBeyondColorOrPosition',
      'layoutStable',
    ])
    for (const c of contractCases) {
      for (const key of Object.keys(c.expected)) {
        expect(allowedExpectationKeys.has(key), `${c.id}: 未知の期待値 ${key}`).toBe(true)
      }
    }
  })
})
