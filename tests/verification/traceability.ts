/**
 * 決定・不変条件・policy・評価の不足（G-*）とテストの対応を集める。
 *
 * タグ規約:
 *   [I-n]        data/policies.yaml の invariants
 *   [D-n]        data/decisions.yaml の decisions
 *   [policy:id]  data/policies.yaml の policies
 *   [G-n]        data/review.yaml の gaps
 *
 * 正本の値は写さず、ID とテストの場所だけを出力する。
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { parse } from 'yaml'

export interface TraceEntry {
  file: string
  line: number
  test: string
}

export interface BrokenReference {
  tag: string
  reason: string
  file: string
  line: number
}

export interface InvariantTrace {
  id: string
  rule: string
  covered: boolean
  tests: TraceEntry[]
}

export interface DecisionTrace {
  id: string
  tested: boolean
  tests: TraceEntry[]
}

export interface PolicyTrace {
  id: string
  question: string
  status: 'covered' | 'exempt' | 'uncovered'
  reason?: string
  tests: TraceEntry[]
}

export interface GapTrace {
  id: string
  text: string
  tested: boolean
  tests: TraceEntry[]
}

export interface TraceabilitySummary {
  invariantsTotal: number
  invariantsCovered: number
  invariantsMissing: string[]
  decisionsTotal: number
  decisionsTested: number
  policiesTotal: number
  policiesCovered: number
  policiesExempt: number
  policiesUncovered: number
  gapsTotal: number
  gapsTested: number
  brokenReferences: number
}

export interface TraceabilityReport {
  schema: 1
  ok: boolean
  summary: TraceabilitySummary
  invariants: InvariantTrace[]
  decisions: DecisionTrace[]
  policies: PolicyTrace[]
  gaps: GapTrace[]
  brokenReferences: BrokenReference[]
}

export interface BuildTraceabilityOptions {
  root: string
  dataDir?: string
  testsDir?: string
  exemptions?: Readonly<Record<string, string>>
}

/**
 * policy の未カバーを許す明示的なリスト。理由を必ず添える。
 * UI の policy は部品を出さないので、VE-3 の UI 契約で扱う（D-120）。
 */
export const POLICY_EXEMPTIONS: Readonly<Record<string, string>> = {
  'open-trigger': 'UI 層の policy。部品を出さないため VE-3 の UI 契約で扱う（D-120）',
  'pick-shortcut': 'UI 層の policy。部品を出さないため VE-3 の UI 契約で扱う（D-120）',
  'host-keys': 'UI 層の policy。部品を出さないため VE-3 の UI 契約で扱う（D-120）',
  'pass-enter-after-commit':
    'UI 層の policy。部品を出さないため VE-3 の UI 契約で扱う（D-120）',
  'unresolved-enter':
    'UI 層の policy。部品を出さないため VE-3 の UI 契約で扱う（D-120）',
}

interface DecisionsDoc {
  decisions?: { id?: string }[]
}

interface PoliciesDoc {
  invariants?: { id?: string; rule?: string }[]
  policies?: { id?: string; question?: string }[]
}

interface ReviewDoc {
  criteria?: { gaps?: { id?: string; text?: string }[] }[]
}

function loadYaml<T>(path: string): T {
  return parse(readFileSync(path, 'utf8')) as T
}

function listTestFiles(dir: string): string[] {
  if (!existsSync(dir)) return []
  const files: string[] = []
  const walk = (current: string): void => {
    for (const entry of readdirSync(current)) {
      const full = join(current, entry)
      const stat = statSync(full)
      if (stat.isDirectory()) {
        const rel = relative(dir, full).split(sep)
        if (rel.includes('fixtures') || rel.includes('__fixtures__')) continue
        walk(full)
        continue
      }
      if (!stat.isFile()) continue
      if (entry.endsWith('.d.ts')) continue
      if (!entry.endsWith('.ts')) continue
      if (entry.endsWith('.fixture.ts')) continue
      files.push(full)
    }
  }
  walk(dir)
  return files.sort()
}

/** 文字列リテラルを残したままコメントだけを空白に置き換える。 */
function stripComments(source: string): string {
  let result = ''
  let index = 0
  let quote: string | null = null
  while (index < source.length) {
    const char = source[index]!
    const next = source[index + 1]
    if (quote !== null) {
      result += char
      if (char === '\\') {
        if (next !== undefined) {
          result += next
          index += 2
          continue
        }
      } else if (char === quote) {
        quote = null
      }
      index += 1
      continue
    }
    if (char === '"' || char === "'" || char === '`') {
      quote = char
      result += char
      index += 1
      continue
    }
    if (char === '/' && next === '/') {
      while (index < source.length && source[index] !== '\n') {
        result += ' '
        index += 1
      }
      continue
    }
    if (char === '/' && next === '*') {
      result += '  '
      index += 2
      while (index < source.length) {
        if (source[index] === '*' && source[index + 1] === '/') {
          result += '  '
          index += 2
          break
        }
        result += source[index] === '\n' ? '\n' : ' '
        index += 1
      }
      continue
    }
    result += char
    index += 1
  }
  return result
}

const TAG_PATTERN = /\[((?:I|D|G)-[^\]\n]*|policy:[^\]\n]*)\]/g

function scanTests(
  testsDir: string,
  validIds: {
    invariants: Set<string>
    decisions: Set<string>
    gaps: Set<string>
    policies: Set<string>
  },
): {
  refs: Map<string, TraceEntry[]>
  broken: BrokenReference[]
} {
  const refs = new Map<string, TraceEntry[]>()
  const broken: BrokenReference[] = []
  for (const file of listTestFiles(testsDir)) {
    const rel = relative(testsDir, file).split(sep).join('/')
    const text = stripComments(readFileSync(file, 'utf8'))
    const lines = text.split('\n')
    for (const [index, line] of lines.entries()) {
      for (const match of line.matchAll(TAG_PATTERN)) {
        const inner = match[1]!
        const tag = `[${inner}]`
        let valid = false
        let reason = ''
        if (/^I-\d+$/.test(inner)) {
          valid = validIds.invariants.has(inner)
          if (!valid) reason = `未知の invariant: ${inner}`
        } else if (/^D-\d+$/.test(inner)) {
          valid = validIds.decisions.has(inner)
          if (!valid) reason = `未知の decision: ${inner}`
        } else if (/^G-\d+$/.test(inner)) {
          valid = validIds.gaps.has(inner)
          if (!valid) reason = `未知の gap: ${inner}`
        } else if (/^policy:[a-z0-9][a-z0-9-]*$/.test(inner)) {
          const id = inner.slice('policy:'.length)
          valid = validIds.policies.has(id)
          if (!valid) reason = `未知の policy: ${id}`
        } else {
          reason = `タグの形が壊れている: ${tag}`
        }
        if (!valid) {
          broken.push({ tag, reason, file: rel, line: index + 1 })
          continue
        }
        const list = refs.get(tag) ?? []
        list.push({ file: rel, line: index + 1, test: line.trim() })
        refs.set(tag, list)
      }
    }
  }
  return { refs, broken }
}

export function buildTraceabilityReport(
  options: BuildTraceabilityOptions,
): TraceabilityReport {
  const root = resolve(options.root)
  const dataDir = resolve(root, options.dataDir ?? 'data')
  const testsDir = resolve(root, options.testsDir ?? 'tests')
  const exemptions = options.exemptions ?? POLICY_EXEMPTIONS

  const decisionsDoc = loadYaml<DecisionsDoc>(join(dataDir, 'decisions.yaml'))
  const policiesDoc = loadYaml<PoliciesDoc>(join(dataDir, 'policies.yaml'))
  const reviewDoc = loadYaml<ReviewDoc>(join(dataDir, 'review.yaml'))

  const decisionIds = (decisionsDoc.decisions ?? [])
    .map((entry) => entry.id)
    .filter((id): id is string => typeof id === 'string')
  const invariants = (policiesDoc.invariants ?? [])
    .filter((entry): entry is { id: string; rule?: string } => typeof entry.id === 'string')
    .map((entry) => ({ id: entry.id, rule: entry.rule ?? '' }))
  const policies = (policiesDoc.policies ?? [])
    .filter((entry): entry is { id: string; question?: string } => typeof entry.id === 'string')
    .map((entry) => ({ id: entry.id, question: entry.question ?? '' }))
  const gaps = (reviewDoc.criteria ?? []).flatMap((criterion) =>
    (criterion.gaps ?? [])
      .filter((gap): gap is { id: string; text?: string } => typeof gap.id === 'string')
      .map((gap) => ({ id: gap.id, text: gap.text ?? '' })),
  )

  const validIds = {
    invariants: new Set(invariants.map((entry) => entry.id)),
    decisions: new Set(decisionIds),
    gaps: new Set(gaps.map((entry) => entry.id)),
    policies: new Set(policies.map((entry) => entry.id)),
  }
  const { refs, broken } = scanTests(testsDir, validIds)
  const testsFor = (tag: string): TraceEntry[] => refs.get(`[${tag}]`) ?? []

  const invariantTraces: InvariantTrace[] = invariants.map((invariant) => {
    const tests = testsFor(invariant.id)
    return {
      id: invariant.id,
      rule: invariant.rule,
      covered: tests.length > 0,
      tests,
    }
  })
  const decisionTraces: DecisionTrace[] = decisionIds.map((id) => {
    const tests = testsFor(id)
    return { id, tested: tests.length > 0, tests }
  })
  const policyTraces: PolicyTrace[] = policies.map((policy) => {
    const tests = testsFor(`policy:${policy.id}`)
    if (tests.length > 0) {
      return { id: policy.id, question: policy.question, status: 'covered', tests }
    }
    const reason = exemptions[policy.id]
    if (reason !== undefined) {
      return {
        id: policy.id,
        question: policy.question,
        status: 'exempt',
        reason,
        tests,
      }
    }
    return { id: policy.id, question: policy.question, status: 'uncovered', tests }
  })
  const gapTraces: GapTrace[] = gaps.map((gap) => {
    const tests = testsFor(gap.id)
    return { id: gap.id, text: gap.text, tested: tests.length > 0, tests }
  })

  const missingInvariants = invariantTraces
    .filter((invariant) => !invariant.covered)
    .map((invariant) => invariant.id)
  const uncoveredPolicies = policyTraces
    .filter((policy) => policy.status === 'uncovered')
    .map((policy) => policy.id)
  const summary: TraceabilitySummary = {
    invariantsTotal: invariantTraces.length,
    invariantsCovered: invariantTraces.filter((invariant) => invariant.covered).length,
    invariantsMissing: missingInvariants,
    decisionsTotal: decisionTraces.length,
    decisionsTested: decisionTraces.filter((decision) => decision.tested).length,
    policiesTotal: policyTraces.length,
    policiesCovered: policyTraces.filter((policy) => policy.status === 'covered').length,
    policiesExempt: policyTraces.filter((policy) => policy.status === 'exempt').length,
    policiesUncovered: uncoveredPolicies.length,
    gapsTotal: gapTraces.length,
    gapsTested: gapTraces.filter((gap) => gap.tested).length,
    brokenReferences: broken.length,
  }
  const ok =
    missingInvariants.length === 0 &&
    uncoveredPolicies.length === 0 &&
    broken.length === 0

  return {
    schema: 1,
    ok,
    summary,
    invariants: invariantTraces,
    decisions: decisionTraces,
    policies: policyTraces,
    gaps: gapTraces,
    brokenReferences: broken,
  }
}

function markdownTests(tests: TraceEntry[]): string {
  if (tests.length === 0) return '—'
  return tests
    .slice(0, 8)
    .map((entry) => `${entry.file}:${entry.line}`)
    .join(', ')
}

export function renderTraceabilityMarkdown(report: TraceabilityReport): string {
  const summary = report.summary
  const lines: string[] = [
    '# verification traceability',
    '',
    `- 状態: ${report.ok ? 'ok' : 'NG'}`,
    `- invariant: ${summary.invariantsCovered}/${summary.invariantsTotal} カバー`,
    `- decision: ${summary.decisionsTested}/${summary.decisionsTotal} に対応テスト`,
    `- policy: ${summary.policiesCovered}/${summary.policiesTotal} カバー、${summary.policiesExempt} 免除、${summary.policiesUncovered} 未カバー`,
    `- gap (G-*): ${summary.gapsTested}/${summary.gapsTotal} に対応テスト`,
    `- 壊れた参照: ${summary.brokenReferences}`,
    '',
    '## 不変条件',
    '',
    '| ID | カバー | テスト |',
    '| -- | -- | -- |',
    ...report.invariants.map(
      (invariant) =>
        `| ${invariant.id} | ${invariant.covered ? 'yes' : 'NO'} | ${markdownTests(invariant.tests)} |`,
    ),
    '',
    '## policy',
    '',
    '| ID | 状態 | 理由 | テスト |',
    '| -- | -- | -- | -- |',
    ...report.policies.map(
      (policy) =>
        `| ${policy.id} | ${policy.status} | ${policy.reason ?? '—'} | ${markdownTests(policy.tests)} |`,
    ),
    '',
    '## 壊れた参照',
    '',
    ...(report.brokenReferences.length === 0
      ? ['なし']
      : report.brokenReferences.map(
          (item) => `- ${item.tag} (${item.file}:${item.line}): ${item.reason}`,
        )),
    '',
    '## 評価の不足（G-*）',
    '',
    '| ID | 対応テスト | テスト |',
    '| -- | -- | -- |',
    ...report.gaps.map(
      (gap) =>
        `| ${gap.id} | ${gap.tested ? 'yes' : 'no'} | ${markdownTests(gap.tests)} |`,
    ),
    '',
    '## 決定（D-*）との対応',
    '',
    '| ID | 対応テスト | テスト |',
    '| -- | -- | -- |',
    ...report.decisions.map(
      (decision) =>
        `| ${decision.id} | ${decision.tested ? 'yes' : 'no'} | ${markdownTests(decision.tests)} |`,
    ),
    '',
  ]
  return `${lines.join('\n')}`
}

export function writeTraceabilityArtifacts(
  report: TraceabilityReport,
  artifactsDir: string,
): { jsonPath: string; markdownPath: string } {
  const dir = resolve(artifactsDir)
  mkdirSync(dir, { recursive: true })
  const jsonPath = join(dir, 'traceability.json')
  const markdownPath = join(dir, 'traceability.md')
  writeFileSync(jsonPath, `${JSON.stringify(report, null, 2)}\n`)
  writeFileSync(markdownPath, renderTraceabilityMarkdown(report))
  return { jsonPath, markdownPath }
}
