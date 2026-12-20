import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'
import { DEFAULT_POLICY } from '../../packages/hizuke/src/policy.js'
import type { Policy } from '../../packages/hizuke/src/types.js'

interface PolicyEntry {
  id?: string
  default?: unknown
}

interface PoliciesDocument {
  invariants?: Array<{ id?: string }>
  policies?: PolicyEntry[]
}

const root = resolve(import.meta.dirname, '../..')

const POLICY_ID_BY_KEY = {
  weekStart: 'week-start',
  weekReckoning: 'week-reckoning',
  weekend: 'weekend',
  calendar: 'calendar',
  today: 'today',
  yearWindow: 'year-window',
  monthOverflow: 'month-overflow',
  yearOmitted: 'year-omitted',
  bareNumber: 'bare-number',
  nextWeek: 'next-week',
  nextWeekday: 'next-weekday',
  offsetAnchor: 'offset-anchor',
  defaults: 'defaults',
  fuzzy: 'fuzzy',
  resolverReasons: 'resolver-reasons',
} as const satisfies Record<keyof Policy, string>

type PolicyKey = keyof Policy
type MappedKey = keyof typeof POLICY_ID_BY_KEY
const NO_EXTRA_KEY: Exclude<MappedKey, PolicyKey> extends never ? true : never = true
const NO_MISSING_KEY: Exclude<PolicyKey, MappedKey> extends never ? true : never = true

/** ui の policy。部品を出さないため hizuke の設定にしない（D-120、data/policies.yaml の見出し）。 */
const UI_POLICY_IDS = [
  'open-trigger',
  'pick-shortcut',
  'host-keys',
  'pass-enter-after-commit',
  'unresolved-enter',
] as const

function loadPolicies(): PoliciesDocument {
  const path = resolve(root, 'data/policies.yaml')
  const document: unknown = parse(readFileSync(path, 'utf8'))
  if (document === null || typeof document !== 'object' || Array.isArray(document)) {
    throw new Error(`${path}: YAML のトップレベルがオブジェクトではない`)
  }
  return document as PoliciesDocument
}

function entriesById(document: PoliciesDocument): Map<string, PolicyEntry> {
  const entries = document.policies ?? []
  return new Map(
    entries.map((entry) => {
      if (typeof entry.id !== 'string' || entry.id.length === 0) {
        throw new Error(`data/policies.yaml: id の無い policy がある: ${JSON.stringify(entry)}`)
      }
      return [entry.id, entry]
    }),
  )
}

function requireStringArray(value: unknown, where: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new Error(`${where}: 文字列の配列が無い: ${JSON.stringify(value)}`)
  }
  return [...value]
}

/** `readings:[a, b]` または `[a, b]` の記法を配列にする。 */
function parseNotationList(value: unknown, where: string): string[] {
  if (Array.isArray(value)) return requireStringArray(value, where)
  if (typeof value !== 'string') {
    throw new Error(`${where}: 配列の記法が読めない: ${JSON.stringify(value)}`)
  }
  const match = /^(?:readings:)?\[(.*)\]$/.exec(value.trim())
  if (match === null) {
    throw new Error(`${where}: 配列の記法が読めない: ${value}`)
  }
  const body = (match[1] ?? '').trim()
  if (body.length === 0) return []
  return body.split(',').map((item) => item.trim())
}

function parseYearOmitted(value: unknown, where: string): Policy['yearOmitted'] {
  const tokens = requireStringArray(value, where)
  let order: 'next-first' | 'this-year-first' | undefined
  let select: 'first' | 'none' | undefined
  for (const token of tokens) {
    if (token === 'order:next-first' || token === 'order:this-year-first') {
      order = token.slice('order:'.length) as 'next-first' | 'this-year-first'
    } else if (token === 'select:first' || token === 'select:none') {
      select = token.slice('select:'.length) as 'first' | 'none'
    } else {
      throw new Error(`${where}: year-omitted の値が読めない: ${token}`)
    }
  }
  if (order === undefined || select === undefined) {
    throw new Error(`${where}: year-omitted に order と select が無い: ${JSON.stringify(value)}`)
  }
  return { order, select }
}

/** data/policies.yaml の default の表記を、Policy の項目の値に写す。 */
function policyDefaultFromYaml(id: string, raw: unknown): unknown {
  const where = `data/policies.yaml の ${id}.default`
  switch (id) {
    case 'year-omitted':
      return parseYearOmitted(raw, where)
    case 'bare-number':
    case 'next-week':
    case 'next-weekday':
    case 'resolver-reasons':
      return parseNotationList(raw, where)
    case 'defaults':
      return requireStringArray(raw, where)
    default:
      return raw
  }
}

describe('data/policies.yaml と Policy 型の 1 対 1', () => {
  it('core の全 policy 項目が Policy のキーに現れ、余分なキーが無い', () => {
    expect(NO_EXTRA_KEY).toBe(true)
    expect(NO_MISSING_KEY).toBe(true)

    const document = loadPolicies()
    const entries = document.policies ?? []
    const yamlIds = entries.map((entry) => entry.id)
    expect(new Set(yamlIds).size).toBe(entries.length)

    const uiIds = new Set<string>(UI_POLICY_IDS)
    const mappedIds = Object.values(POLICY_ID_BY_KEY)
    const yamlCoreIds = [...entries]
      .map((entry) => entry.id)
      .filter((id): id is string => typeof id === 'string' && !uiIds.has(id))

    expect(mappedIds.filter((id) => uiIds.has(id))).toEqual([])
    expect([...mappedIds].sort()).toEqual([...yamlCoreIds].sort())

    for (const id of UI_POLICY_IDS) {
      expect(yamlIds).toContain(id)
    }
    expect(yamlCoreIds.length + UI_POLICY_IDS.length).toBe(entries.length)

    const invariantIds = (document.invariants ?? [])
      .map((invariant) => invariant.id)
      .filter((id): id is string => typeof id === 'string')
    const policyKeys = new Set<string>(mappedIds)
    expect(invariantIds.filter((id) => policyKeys.has(id))).toEqual([])
  })

  it('DEFAULT_POLICY が data/policies.yaml の policies[].default と一致する', () => {
    const byId = entriesById(loadPolicies())
    for (const [key, id] of Object.entries(POLICY_ID_BY_KEY) as Array<[PolicyKey, string]>) {
      const entry = byId.get(id)
      expect(entry, `data/policies.yaml に ${id} が無い`).toBeDefined()
      expect(entry?.default, `${id}.default が無い`).not.toBeUndefined()
      const expected = policyDefaultFromYaml(id, entry?.default)
      expect(DEFAULT_POLICY[key], `${id} の既定が data/policies.yaml とずれている`).toEqual(
        expected,
      )
    }
  })
})
