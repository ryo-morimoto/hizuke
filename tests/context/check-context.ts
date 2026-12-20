/**
 * 正本・地図・削除可能領域の整合を検査する（CE-2）。
 *
 * 検査結果は違反ごとにファイルパスと直し方を持つ。コマンドの出力は要約に留め、
 * 詳細はテストの assertion で見せる。
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { parse } from 'yaml'

export interface ContextIssue {
  rule: string
  file: string
  message: string
  fix: string
}

const DELETABLE_DIRS = ['docs', '.agents', 'artifacts', 'spikes', 'scripts'] as const

const DATA_FILES = [
  'data/decisions.yaml',
  'data/policies.yaml',
  'data/revisit.yaml',
  'data/review.yaml',
  'data/criteria.yaml',
] as const

const README_FILES = ['README.md', 'examples/README.md'] as const

type Item = Record<string, unknown>

function issue(rule: string, file: string, message: string, fix: string): ContextIssue {
  return { rule, file, message, fix }
}

function isFile(path: string): boolean {
  return existsSync(path) && statSync(path).isFile()
}

function isDir(path: string): boolean {
  return existsSync(path) && statSync(path).isDirectory()
}

function asItems(value: unknown): Item[] {
  if (!Array.isArray(value)) return []
  return value.filter((v): v is Item => v !== null && typeof v === 'object' && !Array.isArray(v))
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function isMissing(value: unknown): boolean {
  return value === undefined || value === null || value === ''
}

function gitFiles(root: string, args: string[]): string[] | null {
  try {
    const out = execFileSync('git', args, { cwd: root, encoding: 'utf8' })
    return out
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0)
  } catch {
    return null
  }
}

function listPackages(root: string): string[] {
  const packagesDir = join(root, 'packages')
  if (!isDir(packagesDir)) return []
  return readdirSync(packagesDir)
    .filter((name) => isDir(join(packagesDir, name)))
    .sort()
}

function readYamlDocument(
  root: string,
  rel: string,
  issues: ContextIssue[],
): Record<string, unknown> | null {
  const path = join(root, rel)
  if (!isFile(path)) {
    issues.push(
      issue('data-missing', rel, '正本の YAML ファイルが無い', '正本のファイルを置く'),
    )
    return null
  }
  try {
    const parsed: unknown = parse(readFileSync(path, 'utf8'))
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      issues.push(
        issue('data-yaml', rel, 'YAML のトップレベルがオブジェクトではない', 'YAML の形を直す'),
      )
      return null
    }
    return parsed as Record<string, unknown>
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    issues.push(
      issue('data-yaml', rel, `YAML として読めない: ${detail}`, 'YAML の構文を直す'),
    )
    return null
  }
}

function checkDeletableDir(root: string, issues: ContextIssue[]): void {
  const tracked = gitFiles(root, ['ls-files', '--', ...DELETABLE_DIRS])
  if (tracked === null) {
    issues.push(
      issue(
        'deletable-git',
        '.',
        'git ls-files を実行できない',
        'git リポジトリの中で検査を走らせる',
      ),
    )
  } else {
    for (const rel of tracked) {
      issues.push(
        issue(
          'deletable-tracked',
          rel,
          '削除可能領域のファイルが git に追跡されている',
          '正本へ移すか削除して git rm する',
        ),
      )
    }
  }

  const ignorePath = join(root, '.gitignore')
  const ignore = isFile(ignorePath) ? readFileSync(ignorePath, 'utf8') : ''
  const ignoreLines = new Set(ignore.split(/\r?\n/).map((line) => line.trim()))
  for (const dir of DELETABLE_DIRS) {
    const entry = `/${dir}/`
    if (!ignoreLines.has(entry)) {
      issues.push(
        issue(
          'deletable-ignore',
          '.gitignore',
          `${entry} が無い`,
          `削除可能ディレクトリ ${entry} を .gitignore に足す`,
        ),
      )
    }
  }
}

function checkDurablePlaces(root: string, issues: ContextIssue[]): void {
  const requiredFiles = [
    'examples/README.md',
    'packages/hizuke/README.md',
    'packages/hizuke/src/types.ts',
  ]
  for (const rel of requiredFiles) {
    if (!isFile(join(root, rel))) {
      issues.push(
        issue('durable-place', rel, '正本・利用ガイドの置き場が無い', '移行先のファイルを置く'),
      )
    }
  }

  const featuresDir = join(root, 'tests/acceptance/features')
  if (!isDir(featuresDir)) {
    issues.push(
      issue(
        'durable-place',
        'tests/acceptance/features',
        '受け入れシナリオの置き場が無い',
        'Gherkin シナリオを移す',
      ),
    )
  } else {
    const features = readdirSync(featuresDir).filter((name) => name.endsWith('.feature'))
    if (features.length === 0) {
      issues.push(
        issue(
          'durable-place',
          'tests/acceptance/features',
          '受け入れシナリオの .feature が無い',
          'Gherkin シナリオを移す',
        ),
      )
    }
  }
}

function pointsIntoDeletable(target: string, fromFile: string, root: string): string | null {
  const clean = target.split('#')[0] ?? ''
  if (clean.length === 0) return null
  if (clean.startsWith('/') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(clean)) return null
  const resolved = resolve(dirname(join(root, fromFile)), clean)
  const rel = relative(root, resolved).split(sep).join('/')
  if (rel === 'docs' || rel.startsWith('docs/')) return 'docs/'
  if (rel === '.agents' || rel.startsWith('.agents/')) return '.agents/'
  return null
}

function checkReadmes(root: string, issues: ContextIssue[]): void {
  const agentsPath = join(root, 'AGENTS.md')
  if (!isFile(agentsPath)) {
    issues.push(
      issue('agents-missing', 'AGENTS.md', 'AGENTS.md が無い', 'エージェント向けの入口を置く'),
    )
  } else {
    const text = readFileSync(agentsPath, 'utf8')
    const lines = text.replace(/\n$/, '').split('\n')
    if (lines.length > 150) {
      issues.push(
        issue(
          'agents-too-long',
          'AGENTS.md',
          `AGENTS.md が ${lines.length} 行ある（上限 150 行）`,
          '詳細を正本のファイルへ移し、AGENTS.md は地図に絞る',
        ),
      )
    }
  }

  const files = new Set<string>(['AGENTS.md', ...README_FILES])
  for (const pkg of listPackages(root)) {
    files.add(`packages/${pkg}/README.md`)
  }

  for (const rel of [...files].sort()) {
    const file = join(root, rel)
    if (!isFile(file)) continue
    const text = readFileSync(file, 'utf8')
    const dir = dirname(file)

    for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
      const target = match[1]
      if (!target || /^(?:https?:|mailto:|#)/.test(target)) continue
      const clean = target.split('#')[0] ?? ''
      if (clean.length === 0) continue
      const forbidden = pointsIntoDeletable(target, rel, root)
      if (forbidden !== null) {
        issues.push(
          issue(
            'readme-canonical-pointer',
            rel,
            `削除可能領域 ${forbidden} を正本として指すリンクがある: ${target}`,
            '正本の場所へのリンクに置き換える',
          ),
        )
        continue
      }
      if (!existsSync(resolve(dir, clean))) {
        issues.push(
          issue(
            'readme-link',
            rel,
            `相対リンクの先が無い: ${target}`,
            'リンク先の正本か地図のパスを直す',
          ),
        )
      }
    }

    for (const match of text.matchAll(/`([^`\n]+)`/g)) {
      const token = (match[1] ?? '').trim()
      if (!token.includes('/') || token.includes('://') || /[<>*{}\s]/.test(token)) continue
      if (token.startsWith('/') || token.startsWith('@') || /^\d/.test(token)) continue
      const forbidden = pointsIntoDeletable(token, rel, root)
      if (forbidden !== null) {
        issues.push(
          issue(
            'readme-canonical-pointer',
            rel,
            `削除可能領域 ${forbidden} を正本として指すパスがある: ${token}`,
            '正本の場所への参照に置き換える',
          ),
        )
        continue
      }
      const atRoot = resolve(root, token)
      const atFile = resolve(dir, token)
      if (!existsSync(atRoot) && !existsSync(atFile)) {
        issues.push(
          issue(
            'readme-link',
            rel,
            `バッククォートされたリポジトリ内パスが無い: ${token}`,
            'パスを直すか、消えたファイルを正本へ移す',
          ),
        )
      }
    }
  }
}

function checkOldDocsReferences(root: string, issues: ContextIssue[]): void {
  const tracked = gitFiles(root, ['ls-files'])
  if (tracked === null) return
  const pattern = /docs\/(?:spec|design|research|README)\b/
  for (const rel of tracked) {
    if (rel === 'pnpm-lock.yaml') continue
    const path = join(root, rel)
    if (!isFile(path)) continue
    let text: string
    try {
      text = readFileSync(path, 'utf8')
    } catch {
      continue
    }
    if (!pattern.test(text)) continue
    issues.push(
      issue(
        'old-docs-reference',
        rel,
        '移行前の docs の正本を参照している',
        '正本の場所（data・packages・tests・README）を指す',
      ),
    )
  }
}

function collectIds(
  items: Item[],
  options: {
    rule: string
    file: string
    label: string
    pattern?: RegExp
    required: string[]
    issues: ContextIssue[]
  },
): Set<string> {
  const ids = new Set<string>()
  const { rule, file, label, pattern, required, issues } = options
  items.forEach((item, index) => {
    const id = asString(item.id)
    const at = `${label}[${index}]${id ? ` ${id}` : ''}`
    if (id === undefined) {
      issues.push(
        issue('data-required', file, `${at}: 必須フィールド id が無い`, 'id を付ける'),
      )
    } else {
      if (pattern && !pattern.test(id)) {
        issues.push(
          issue('data-id-format', file, `${at}: id の形式が違う（${pattern}）`, 'id の形式を揃える'),
        )
      }
      if (ids.has(id)) {
        issues.push(
          issue('data-id-duplicate', file, `${at}: id が重複している`, '一意な id にする'),
        )
      }
      ids.add(id)
    }
    for (const field of required) {
      if (isMissing(item[field])) {
        issues.push(
          issue('data-required', file, `${at}: 必須フィールド ${field} が無い`, `${field} を書く`),
        )
      }
    }
  })
  return ids
}

function checkIdReference(
  value: unknown,
  known: Set<string>,
  context: { file: string; at: string; field: string },
  issues: ContextIssue[],
): void {
  const ref = asString(value)
  if (ref === undefined) return
  if (!known.has(ref)) {
    issues.push(
      issue(
        'data-reference',
        context.file,
        `${context.at}: ${context.field} の参照先が無い: ${ref}`,
        '存在する ID を指すか、参照先の正本を足す',
      ),
    )
  }
}

function checkIdReferences(
  value: unknown,
  known: Set<string>,
  context: { file: string; at: string; field: string },
  issues: ContextIssue[],
): void {
  if (value === undefined) return
  const refs = Array.isArray(value) ? value : [value]
  for (const ref of refs) {
    checkIdReference(ref, known, context, issues)
  }
}

function checkCheckpointReference(
  value: unknown,
  context: { file: string; at: string; field: string },
  checkpoints: Set<string>,
  issues: ContextIssue[],
): void {
  if (value === undefined) return
  const refs = Array.isArray(value) ? value : [value]
  for (const ref of refs) {
    const text = asString(ref)
    if (text === undefined || !text.startsWith('CP-')) continue
    const head = text.split(':')[0] ?? text
    if (!checkpoints.has(head)) {
      issues.push(
        issue(
          'data-reference',
          context.file,
          `${context.at}: ${context.field} の CP-* 参照先が無い: ${head}`,
          'data/revisit.yaml の checkpoints に在る ID を指す',
        ),
      )
    }
  }
}

function checkData(root: string, issues: ContextIssue[]): void {
  const docs = new Map<string, Record<string, unknown> | null>()
  for (const rel of DATA_FILES) {
    const doc = readYamlDocument(root, rel, issues)
    if (doc !== null && doc.schema !== 1) {
      issues.push(
        issue('data-schema', rel, 'schema が 1 ではない', 'schema: 1 を書く'),
      )
    }
    docs.set(rel, doc)
  }

  const decisionsDoc = docs.get('data/decisions.yaml')
  const policiesDoc = docs.get('data/policies.yaml')
  const revisitDoc = docs.get('data/revisit.yaml')
  const reviewDoc = docs.get('data/review.yaml')
  const criteriaDoc = docs.get('data/criteria.yaml')

  const decisions = asItems(decisionsDoc?.decisions)
  const invariants = asItems(policiesDoc?.invariants)
  const policies = asItems(policiesDoc?.policies)
  const checkpoints = asItems(revisitDoc?.checkpoints)
  const milestones = asItems(revisitDoc?.milestones)
  const questions = asItems(revisitDoc?.questions)
  const reviewCriteria = asItems(reviewDoc?.criteria)
  const groups = asItems(criteriaDoc?.groups)
  const criteria = asItems(criteriaDoc?.criteria)

  const decisionIds = collectIds(decisions, {
    rule: 'data-decision',
    file: 'data/decisions.yaml',
    label: 'decisions',
    pattern: /^D-\d+$/,
    required: ['scope', 'area', 'status', 'decision'],
    issues,
  })
  const invariantIds = collectIds(invariants, {
    rule: 'data-invariant',
    file: 'data/policies.yaml',
    label: 'invariants',
    pattern: /^I-\d+$/,
    required: ['rule'],
    issues,
  })
  const policyIds = collectIds(policies, {
    rule: 'data-policy',
    file: 'data/policies.yaml',
    label: 'policies',
    required: ['question'],
    issues,
  })
  const checkpointIds = collectIds(checkpoints, {
    rule: 'data-checkpoint',
    file: 'data/revisit.yaml',
    label: 'checkpoints',
    pattern: /^CP-[A-Za-z0-9.]+$/,
    required: ['when', 'check'],
    issues,
  })
  collectIds(milestones, {
    rule: 'data-milestone',
    file: 'data/revisit.yaml',
    label: 'milestones',
    required: ['name', 'goal', 'done_when'],
    issues,
  })
  const questionIds = collectIds(questions, {
    rule: 'data-question',
    file: 'data/revisit.yaml',
    label: 'questions',
    pattern: /^Q-\d+$/,
    required: ['status', 'question'],
    issues,
  })
  collectIds(reviewCriteria, {
    rule: 'data-review-criterion',
    file: 'data/review.yaml',
    label: 'criteria',
    required: ['rating', 'evidence'],
    issues,
  })
  const groupIds = collectIds(groups, {
    rule: 'data-group',
    file: 'data/criteria.yaml',
    label: 'groups',
    required: ['title'],
    issues,
  })
  const criterionIds = collectIds(criteria, {
    rule: 'data-criterion',
    file: 'data/criteria.yaml',
    label: 'criteria',
    pattern: /^C-\d+$/,
    required: ['group', 'status', 'rule'],
    issues,
  })

  const gapItems: Item[] = []
  for (const criterion of reviewCriteria) {
    gapItems.push(...asItems(criterion.gaps))
  }
  const gapIds = collectIds(gapItems, {
    rule: 'data-gap',
    file: 'data/review.yaml',
    label: 'gaps',
    pattern: /^G-\d+$/,
    required: ['status', 'text'],
    issues,
  })

  const referenceIds = new Set<string>()
  const libraryNames = new Set<string>()
  const referencesPath = join(root, 'data/references.yaml')
  if (isFile(referencesPath)) {
    try {
      const doc = parse(readFileSync(referencesPath, 'utf8')) as Record<string, unknown>
      for (const item of asItems(doc.references)) {
        const id = asString(item.id)
        if (id) referenceIds.add(id)
      }
    } catch {
      // references.yaml は check 3 の必須対象ではないので、読めなければ参照照合だけ省く。
    }
  }
  const librariesPath = join(root, 'data/libraries.yaml')
  if (isFile(librariesPath)) {
    try {
      const doc = parse(readFileSync(librariesPath, 'utf8')) as Record<string, unknown>
      for (const item of asItems(doc.libraries)) {
        const name = asString(item.name)
        if (name) libraryNames.add(name)
      }
      for (const item of asItems(doc.ui_components)) {
        const name = asString(item.name)
        if (name) libraryNames.add(name)
      }
    } catch {
      // libraries.yaml も必須対象ではない。
    }
  }

  const validScopes = new Set(['invariant', 'policy', 'locale:ja', 'ui', 'project'])
  const validDecisionStatus = new Set(['decided', 'provisional', 'open', 'superseded'])
  decisions.forEach((decision, index) => {
    const id = asString(decision.id) ?? `#${index + 1}`
    const at = `decisions ${id}`
    const context = { file: 'data/decisions.yaml', at, field: 'ref' }
    checkIdReference(
      decision.ref,
      new Set([...invariantIds, ...policyIds]),
      context,
      issues,
    )
    checkIdReferences(decision.superseded_by, decisionIds, {
      ...context,
      field: 'superseded_by',
    }, issues)
    checkIdReferences(decision.replaces, decisionIds, {
      ...context,
      field: 'replaces',
    }, issues)
    checkCheckpointReference(decision.revisit_when, {
      ...context,
      field: 'revisit_when',
    }, checkpointIds, issues)
    checkCheckpointReference(decision.resolve_by, {
      ...context,
      field: 'resolve_by',
    }, checkpointIds, issues)
    const scope = asString(decision.scope)
    if (scope !== undefined && !validScopes.has(scope)) {
      issues.push(
        issue('data-enum', 'data/decisions.yaml', `${at}: scope が不正: ${scope}`, '既存の scope のどれかにする'),
      )
    }
    const status = asString(decision.status)
    if (status !== undefined && !validDecisionStatus.has(status)) {
      issues.push(
        issue('data-enum', 'data/decisions.yaml', `${at}: status が不正: ${status}`, '既存の status のどれかにする'),
      )
    }
  })

  invariants.forEach((invariant, index) => {
    const id = asString(invariant.id) ?? `#${index + 1}`
    checkIdReferences(invariant.decisions, decisionIds, {
      file: 'data/policies.yaml',
      at: `invariants ${id}`,
      field: 'decisions',
    }, issues)
  })

  policies.forEach((policy, index) => {
    const id = asString(policy.id) ?? `#${index + 1}`
    const context = { file: 'data/policies.yaml', at: `policies ${id}`, field: 'decisions' }
    checkIdReferences(policy.decisions, decisionIds, context, issues)
    checkIdReferences(policy.depends_on, policyIds, {
      ...context,
      field: 'depends_on',
    }, issues)
    asItems(policy.choices).forEach((choice, choiceIndex) => {
      checkIdReferences(choice.decisions, decisionIds, {
        ...context,
        at: `policies ${id}.choices[${choiceIndex}]`,
      }, issues)
    })
  })

  milestones.forEach((milestone, index) => {
    const id = asString(milestone.id) ?? `#${index + 1}`
    checkIdReferences(milestone.checkpoints, checkpointIds, {
      file: 'data/revisit.yaml',
      at: `milestones ${id}`,
      field: 'checkpoints',
    }, issues)
  })

  questions.forEach((question, index) => {
    const id = asString(question.id) ?? `#${index + 1}`
    const at = `questions ${id}`
    const context = { file: 'data/revisit.yaml', at, field: 'affects' }
    checkIdReference(question.policy, policyIds, {
      ...context,
      field: 'policy',
    }, issues)
    for (const ref of Array.isArray(question.affects) ? question.affects : []) {
      const text = asString(ref)
      if (text === undefined) continue
      if (text.startsWith('D-')) {
        checkIdReference(text, decisionIds, context, issues)
      } else if (text.startsWith('CP-')) {
        checkCheckpointReference(text, context, checkpointIds, issues)
      } else if (!policyIds.has(text)) {
        issues.push(
          issue(
            'data-reference',
            'data/revisit.yaml',
            `${at}: affects の参照先が無い: ${text}`,
            '存在する ID を指すか、参照先の正本を足す',
          ),
        )
      }
    }
  })

  reviewCriteria.forEach((criterion, index) => {
    const id = asString(criterion.id) ?? `#${index + 1}`
    const rating = asString(criterion.rating)
    if (rating !== undefined && !['strong', 'fair', 'weak'].includes(rating)) {
      issues.push(
        issue('data-enum', 'data/review.yaml', `criteria ${id}: rating が不正: ${rating}`, 'strong / fair / weak のどれかにする'),
      )
    }
    asItems(criterion.gaps).forEach((gap, gapIndex) => {
      const gapId = asString(gap.id) ?? `#${gapIndex + 1}`
      const status = asString(gap.status)
      if (status !== undefined && !['open', 'done'].includes(status)) {
        issues.push(
          issue('data-enum', 'data/review.yaml', `gaps ${gapId}: status が不正: ${status}`, 'open / done のどちらかにする'),
        )
      }
    })
  })

  criteria.forEach((criterion, index) => {
    const id = asString(criterion.id) ?? `#${index + 1}`
    const context = { file: 'data/criteria.yaml', at: `criteria ${id}`, field: 'group' }
    checkIdReference(criterion.group, groupIds, context, issues)
    checkIdReference(criterion.merged_into, criterionIds, {
      ...context,
      field: 'merged_into',
    }, issues)
    const status = asString(criterion.status)
    if (status !== undefined && !['draft', 'stated', 'merged'].includes(status)) {
      issues.push(
        issue('data-enum', 'data/criteria.yaml', `criteria ${id}: status が不正: ${status}`, 'draft / stated / merged のどれかにする'),
      )
    }
    const fromContext = { ...context, field: 'from' }
    for (const ref of Array.isArray(criterion.from) ? criterion.from : []) {
      const text = asString(ref)
      if (text === undefined) continue
      if (text.startsWith('policies.')) continue
      if (text.startsWith('D-')) {
        checkIdReference(text, decisionIds, fromContext, issues)
      } else if (text.startsWith('I-')) {
        checkIdReference(text, invariantIds, fromContext, issues)
      } else if (text.startsWith('C-')) {
        checkIdReference(text, criterionIds, fromContext, issues)
      } else if (text.startsWith('Q-')) {
        checkIdReference(text, questionIds, fromContext, issues)
      } else if (text.startsWith('G-')) {
        checkIdReference(text, gapIds, fromContext, issues)
      } else if (text.startsWith('CP-')) {
        checkCheckpointReference(text, fromContext, checkpointIds, issues)
      } else if (!policyIds.has(text) && !referenceIds.has(text) && !libraryNames.has(text)) {
        issues.push(
          issue(
            'data-reference',
            'data/criteria.yaml',
            `criteria ${id}: from の参照先が無い: ${text}`,
            '存在する ID を指すか、参照先の正本を足す',
          ),
        )
      }
    }
  })
}

function checkCanonicalDefinitions(root: string, issues: ContextIssue[]): void {
  const trackedMarkdown = (gitFiles(root, ['ls-files', '*.md']) ?? []).filter((f) => f.endsWith('.md'))
  const files = new Set<string>(['README.md', 'AGENTS.md', 'examples/README.md'])
  for (const pkg of listPackages(root)) files.add(`packages/${pkg}/README.md`)
  for (const rel of trackedMarkdown) files.add(rel)

  const definitionLine =
    /^\s*(?:-\s+)?(schema|decision|default_status|revisit_when|superseded_by|resolve_by)\s*:/
  for (const rel of [...files].sort()) {
    const path = join(root, rel)
    if (!isFile(path)) continue
    const lines = readFileSync(path, 'utf8').split(/\r?\n/)
    lines.forEach((line, index) => {
      const match = definitionLine.exec(line)
      if (match === null) return
      issues.push(
        issue(
          'canonical-definition',
          rel,
          `${rel}:${index + 1}: 正本用の YAML 定義行（${match[1]}:）が正本以外にある`,
          '決定は data/ の正本に書き、README では ID と正本の場所で参照する',
        ),
      )
    })
  }
}

function checkPackageScripts(root: string, issues: ContextIssue[]): void {
  const packagePath = join(root, 'package.json')
  if (!isFile(packagePath)) {
    issues.push(
      issue('package-json', 'package.json', 'root package.json が無い', 'root package.json を置く'),
    )
    return
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(packagePath, 'utf8'))
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    issues.push(
      issue('package-json', 'package.json', `package.json を JSON として読めない: ${detail}`, 'JSON の構文を直す'),
    )
    return
  }
  const scriptMap = (parsed as Item | null)?.scripts
  const entries: [string, unknown][] =
    scriptMap !== null && typeof scriptMap === 'object' && !Array.isArray(scriptMap)
      ? Object.entries(scriptMap as Record<string, unknown>)
      : []
  const scriptDirCall = /(?:^|[\s;&|()'"=])(?:\.\/)?scripts\//
  const expectedCheckContext = 'vitest run tests/context/check-context.test.ts'
  const checkContextScript = entries.find(([name]) => name === 'check:context')?.[1]
  if (checkContextScript !== expectedCheckContext) {
    issues.push(
      issue(
        'check-context-script',
        'package.json',
        `scripts.check:context が ${expectedCheckContext} ではない`,
        `scripts.check:context を "${expectedCheckContext}" にする`,
      ),
    )
  }
  for (const [name, value] of entries) {
    if (typeof value !== 'string') continue
    if (!scriptDirCall.test(value)) continue
    issues.push(
      issue(
        'scripts-dir-call',
        'package.json',
        `scripts.${name} が scripts/ 配下を呼んでいる: ${value}`,
        '恒久コードは tests/・bench/・packages/ に置く',
      ),
    )
  }
}

export function checkContext(root: string): ContextIssue[] {
  const issues: ContextIssue[] = []
  checkDeletableDir(root, issues)
  checkDurablePlaces(root, issues)
  checkReadmes(root, issues)
  checkOldDocsReferences(root, issues)
  checkData(root, issues)
  checkCanonicalDefinitions(root, issues)
  checkPackageScripts(root, issues)
  return issues
}

export function formatIssues(issues: ContextIssue[]): string {
  return issues
    .map((item) => `- [${item.rule}] ${item.file}: ${item.message}（直し方: ${item.fix}）`)
    .join('\n')
}
