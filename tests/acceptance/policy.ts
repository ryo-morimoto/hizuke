/**
 * 受け入れテストが使う policy を data/policies.yaml の選択から読む。
 *
 * Gherkin のシナリオは「ja・業務の表」が選んだ値で読む（CE-3 が移した仕様の前提）。
 * 期待値をテスト側に写さず、正本の choices から引く。
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parse } from 'yaml'
import type { Policy, Weekday } from '../../packages/hizuke/src/types.js'

export const ACCEPTANCE_ROOT = resolve(import.meta.dirname, '../..')
export const ACCEPTANCE_LOCALE = 'ja-JP'
export const ACCEPTANCE_TODAY = '2026-12-17'

/** 仕様のシナリオが前提にする現場（data/policies.yaml の choices.context）。 */
export const ACCEPTANCE_CONTEXT = 'ja・業務の表'

interface PolicyChoice {
  context?: string
  value?: unknown
  status?: string
}

interface PolicyEntry {
  id?: string
  default?: unknown
  choices?: PolicyChoice[]
}

interface PoliciesDocument {
  policies?: PolicyEntry[]
}

const WEEKDAYS = new Set<Weekday>(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function readPolicies(root: string): PolicyEntry[] {
  const path = resolve(root, 'data/policies.yaml')
  const doc = parse(readFileSync(path, 'utf8')) as PoliciesDocument
  if (!Array.isArray(doc.policies)) {
    throw new Error(`${path}: policies が配列でない`)
  }
  return doc.policies
}

function findPolicy(entries: readonly PolicyEntry[], id: string): PolicyEntry {
  const found = entries.find((entry) => entry.id === id)
  if (!found) throw new Error(`data/policies.yaml に policy ${id} が無い`)
  return found
}

/**
 * policy の値を選ぶ。現場（ja・業務の表）→ 言語（ja）→ 既定の順に探す。
 * 選択が無い policy は既定を使う。
 */
function pickValue(entries: readonly PolicyEntry[], id: string): unknown {
  const policy = findPolicy(entries, id)
  const choices = Array.isArray(policy.choices) ? policy.choices : []
  for (const context of [ACCEPTANCE_CONTEXT, 'ja']) {
    const choice = choices.find(
      (item) => item.context === context && (item.status === undefined || item.status === 'decided'),
    )
    if (choice !== undefined) return choice.value
  }
  return policy.default
}

function requireString(value: unknown, where: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`${where}: 文字列の値が無い: ${JSON.stringify(value)}`)
  }
  return value
}

function requireStringArray(value: unknown, where: string): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new Error(`${where}: 文字列の配列が無い: ${JSON.stringify(value)}`)
  }
  return [...value] as string[]
}

/** `readings:[a, b]` や `[a, b]` の記法を配列にする。 */
function parseListNotation(value: unknown, prefix: string, where: string): string[] {
  if (Array.isArray(value)) return requireStringArray(value, where)
  const text = requireString(value, where).trim()
  const opened = prefix.length > 0 ? `^${prefix}:\\[(.*)\\]$` : '^\\[(.*)\\]$'
  const match = new RegExp(opened).exec(text)
  if (!match) throw new Error(`${where}: 配列の記法が読めない: ${text}`)
  const body = (match[1] ?? '').trim()
  if (body.length === 0) return []
  return body.split(',').map((item) => item.trim())
}

function parseWeekday(value: string, where: string): Weekday {
  if (!WEEKDAYS.has(value as Weekday)) {
    throw new Error(`${where}: 曜日が読めない: ${value}`)
  }
  return value as Weekday
}

function parseWeekStart(value: unknown, where: string): NonNullable<Policy['weekStart']> {
  const text = requireString(value, where)
  if (text === 'locale' || text === 'iso') return text
  return parseWeekday(text, where)
}

function parseWeekReckoning(value: unknown, where: string): NonNullable<Policy['weekReckoning']> {
  const text = requireString(value, where)
  if (text === 'pack' || text === 'iso') return text
  return parseWeekday(text, where)
}

function parseYearOmitted(value: unknown, where: string): NonNullable<Policy['yearOmitted']> {
  const tokens = requireStringArray(value, where)
  let order: NonNullable<Policy['yearOmitted']>['order'] | undefined
  let select: NonNullable<Policy['yearOmitted']>['select'] | undefined
  for (const token of tokens) {
    if (token === 'order:next-first' || token === 'order:this-year-first') {
      order = token.slice('order:'.length) as NonNullable<Policy['yearOmitted']>['order']
    } else if (token === 'select:first' || token === 'select:none') {
      select = token.slice('select:'.length) as NonNullable<Policy['yearOmitted']>['select']
    } else {
      throw new Error(`${where}: year-omitted の値が読めない: ${token}`)
    }
  }
  if (order === undefined || select === undefined) {
    throw new Error(`${where}: year-omitted に order と select が揃っていない: ${JSON.stringify(tokens)}`)
  }
  return { order, select }
}

function parseBareNumber(value: unknown, where: string): NonNullable<Policy['bareNumber']> {
  const items = parseListNotation(value, 'readings', where)
  const result: NonNullable<Policy['bareNumber']> = []
  for (const item of items) {
    if (item !== 'day-of-month' && item !== 'day-offset') {
      throw new Error(`${where}: bare-number の値が読めない: ${item}`)
    }
    result.push(item)
  }
  return result
}

function parseNextWeek(value: unknown, where: string): NonNullable<Policy['nextWeek']> {
  const items = parseListNotation(value, 'readings', where)
  const result: NonNullable<Policy['nextWeek']> = []
  for (const item of items) {
    if (item !== 'start-of-next-week' && item !== 'plus-7-days') {
      throw new Error(`${where}: next-week の値が読めない: ${item}`)
    }
    result.push(item)
  }
  return result
}

function parseNextWeekday(value: unknown, where: string): NonNullable<Policy['nextWeekday']> {
  const items = parseListNotation(value, 'readings', where)
  const result: NonNullable<Policy['nextWeekday']> = []
  for (const item of items) {
    if (item !== 'weekday-of-next-week' && item !== 'coming-weekday') {
      throw new Error(`${where}: next-weekday の値が読めない: ${item}`)
    }
    result.push(item)
  }
  return result
}

function parseDefaults(value: unknown, where: string): NonNullable<Policy['defaults']> {
  const items = requireStringArray(value, where)
  const allowed = new Set<string>([
    'today',
    'offset:+1d',
    'offset:+2d',
    'start-of-next-week',
    'offset:+7d',
    'end-of-month',
  ])
  for (const item of items) {
    if (!allowed.has(item)) throw new Error(`${where}: defaults の値が読めない: ${item}`)
  }
  return items as NonNullable<Policy['defaults']>
}

function parseOffsetAnchor(value: unknown, where: string): NonNullable<Policy['offsetAnchor']> {
  const text = requireString(value, where)
  if (text !== 'base' && text !== 'today' && text !== 'shift:base,relative:both') {
    throw new Error(`${where}: offset-anchor の値が読めない: ${text}`)
  }
  return text
}

function parseResolverReasons(value: unknown, where: string): NonNullable<Policy['resolverReasons']> {
  const items = parseListNotation(value, '', where)
  const result: NonNullable<Policy['resolverReasons']> = []
  for (const item of items) {
    if (item !== 'unreadable' && item !== 'ambiguous') {
      throw new Error(`${where}: resolver-reasons の値が読めない: ${item}`)
    }
    result.push(item)
  }
  return result
}

/**
 * data/policies.yaml の ja・業務の表（無ければ ja、無ければ既定）から
 * 受け入れテスト用の Policy を作る。
 *
 * calendar の ja の選択は暦プラグイン（D-092）で、公開 Policy 型の値ではない。
 * 元号は D-128 で今は候補にしないため、ここでは既定の gregory を使う。
 */
export function loadBusinessPolicy(root: string = ACCEPTANCE_ROOT): Policy {
  const entries = readPolicies(root)
  const where = (id: string): string => `data/policies.yaml の ${id}`
  const calendar = pickValue(entries, 'calendar')
  if (typeof calendar === 'string' && calendar.startsWith('plugin:')) {
    // 暦プラグインは公開 Policy の値にまだ無い（D-092・D-128）。
  } else if (calendar !== undefined && calendar !== 'gregory' && calendar !== 'locale') {
    throw new Error(`${where('calendar')}: 想定外の暦: ${String(calendar)}`)
  }

  const today = pickValue(entries, 'today')
  if (today !== 'device' && !isRecord(today)) {
    throw new Error(`${where('today')}: 想定外の値: ${JSON.stringify(today)}`)
  }

  const weekendValue = pickValue(entries, 'weekend')
  let weekend: Policy['weekend']
  if (weekendValue === 'locale') {
    weekend = 'locale'
  } else {
    const list = requireStringArray(weekendValue, where('weekend'))
    weekend = list.map((item) => parseWeekday(item, where('weekend')))
  }

  const yearWindowValue = pickValue(entries, 'year-window')
  let yearWindow: Policy['yearWindow']
  if (yearWindowValue === 'fixed:1900..2100') {
    yearWindow = 'fixed:1900..2100'
  } else if (isRecord(yearWindowValue) && isRecord(yearWindowValue.relative)) {
    const from = yearWindowValue.relative.from
    const to = yearWindowValue.relative.to
    if (typeof from !== 'number' || typeof to !== 'number') {
      throw new Error(`${where('year-window')}: relative の from/to が数値でない`)
    }
    yearWindow = { relative: { from, to } }
  } else {
    throw new Error(`${where('year-window')}: 想定外の値: ${JSON.stringify(yearWindowValue)}`)
  }

  const monthOverflow = requireString(pickValue(entries, 'month-overflow'), where('month-overflow'))
  if (monthOverflow !== 'clamp' && monthOverflow !== 'reject') {
    throw new Error(`${where('month-overflow')}: 想定外の値: ${monthOverflow}`)
  }

  const fuzzy = requireString(pickValue(entries, 'fuzzy'), where('fuzzy'))
  if (fuzzy !== 'on' && fuzzy !== 'off') {
    throw new Error(`${where('fuzzy')}: 想定外の値: ${fuzzy}`)
  }

  return {
    weekStart: parseWeekStart(pickValue(entries, 'week-start'), where('week-start')),
    weekReckoning: parseWeekReckoning(pickValue(entries, 'week-reckoning'), where('week-reckoning')),
    weekend,
    calendar: 'gregory',
    today: today as NonNullable<Policy['today']>,
    yearWindow,
    monthOverflow,
    yearOmitted: parseYearOmitted(pickValue(entries, 'year-omitted'), where('year-omitted')),
    bareNumber: parseBareNumber(pickValue(entries, 'bare-number'), where('bare-number')),
    nextWeek: parseNextWeek(pickValue(entries, 'next-week'), where('next-week')),
    nextWeekday: parseNextWeekday(pickValue(entries, 'next-weekday'), where('next-weekday')),
    offsetAnchor: parseOffsetAnchor(pickValue(entries, 'offset-anchor'), where('offset-anchor')),
    defaults: parseDefaults(pickValue(entries, 'defaults'), where('defaults')),
    fuzzy,
    resolverReasons: parseResolverReasons(
      pickValue(entries, 'resolver-reasons'),
      where('resolver-reasons'),
    ),
  }
}
