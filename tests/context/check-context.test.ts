import { execFileSync } from 'node:child_process'
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { afterAll, describe, expect, it } from 'vitest'
import { checkContext, formatIssues } from './check-context.js'

const root = resolve(import.meta.dirname, '../..')
const tempRoot = mkdtempSync(join(tmpdir(), 'hizuke-check-context-'))

afterAll(() => {
  rmSync(tempRoot, { recursive: true, force: true })
})

const baseFiles: Record<string, string> = {
  '.gitignore': [
    '/node_modules/',
    '/docs/',
    '/.agents/',
    '/artifacts/',
    '/spikes/',
    '/scripts/',
    '',
  ].join('\n'),
  'package.json': `${JSON.stringify(
    {
      name: 'hizuke-check-context-fixture',
      private: true,
      scripts: {
        'check:context': 'vitest run tests/context/check-context.test.ts',
      },
    },
    null,
    2,
  )}\n`,
  'README.md': [
    '# hizuke',
    '',
    '正本は [decisions](data/decisions.yaml)。',
    '',
  ].join('\n'),
  'AGENTS.md': [
    '# AGENTS.md',
    '',
    '- [振る舞いの決定](data/decisions.yaml)',
    '- `data/policies.yaml`',
    '- `README.md`',
    '',
  ].join('\n'),
  'packages/hizuke/README.md': [
    '# hizuke',
    '',
    '正本は [decisions](../../data/decisions.yaml)。',
    '',
  ].join('\n'),
  'packages/hizuke/src/types.ts': 'export {}\n',
  'examples/README.md': [
    '# 入力欄とのつなぎ',
    '',
    '正本は [decisions](../data/decisions.yaml)。',
    '',
  ].join('\n'),
  'data/decisions.yaml': [
    'schema: 1',
    'decisions:',
    '  - id: D-001',
    '    scope: policy',
    '    area: base-date',
    '    status: decided',
    '    date: 2026-12-20',
    '    decision: 基準日は今日',
    '    ref: week-start',
    '    revisit_when: [CP-impl]',
    '',
  ].join('\n'),
  'data/policies.yaml': [
    'schema: 1',
    'invariants:',
    '  - id: I-1',
    '    rule: 読み違えを通さない',
    '    decisions:',
    '      - D-001',
    'policies:',
    '  - id: week-start',
    '    question: 表示の週は何曜日に始まるか',
    '    choices:',
    '      - context: ja',
    '        value: locale',
    '        status: decided',
    '        date: 2026-12-20',
    '        decisions:',
    '          - D-001',
    '',
  ].join('\n'),
  'data/revisit.yaml': [
    'schema: 1',
    'checkpoints:',
    '  - { id: CP-impl, when: 実装を始めるとき, check: 動くもので確かめる }',
    'milestones:',
    '  - id: M-draft',
    '    name: draft release',
    '    goal: 動くものを作る',
    '    done_when: [動く]',
    '    checkpoints: [CP-impl]',
    'questions:',
    '  - id: Q-01',
    '    status: answered',
    '    date: 2026-12-20',
    '    answer: a',
    '    question: この既定でよいか',
    '    affects:',
    '      - D-001',
    '    policy: week-start',
    '',
  ].join('\n'),
  'data/review.yaml': [
    'schema: 1',
    'claim: 読み違えを通さない',
    'criteria:',
    '  - id: novelty',
    '    rating: strong',
    '    evidence: [比較した]',
    '    gaps:',
    '      - { id: G-01, status: open, text: 標本を増やす }',
    '',
  ].join('\n'),
  'data/criteria.yaml': [
    'schema: 1',
    'groups:',
    '  - { id: decidable, title: 決めること }',
    'criteria:',
    '  - id: C-01',
    '    group: decidable',
    '    status: draft',
    '    rule: 標準の口で決める',
    '    check: 標準に口があるか',
    '    because: 環境の設定がそのまま効く',
    '    from:',
    '      - D-001',
    '      - I-1',
    '      - week-start',
    '',
  ].join('\n'),
}

for (let i = 1; i <= 5; i += 1) {
  baseFiles[`tests/acceptance/features/f${i}.feature`] = [
    '# language: ja',
    `フィーチャ: シナリオ ${i}`,
    '  シナリオ: 動く',
    '    前提 候補がある',
    '',
  ].join('\n')
}

const templateDir = join(tempRoot, 'template')
mkdirSync(templateDir, { recursive: true })
for (const [rel, content] of Object.entries(baseFiles)) {
  const path = join(templateDir, rel)
  mkdirSync(resolve(path, '..'), { recursive: true })
  writeFileSync(path, content)
}

let fixtureCount = 0

function writeFixture(overrides: Record<string, string | null> = {}): string {
  fixtureCount += 1
  const dir = join(tempRoot, `repo-${fixtureCount}`)
  cpSync(templateDir, dir, { recursive: true })
  for (const [rel, content] of Object.entries(overrides)) {
    const path = join(dir, rel)
    if (content === null) {
      rmSync(path, { force: true })
    } else {
      mkdirSync(resolve(path, '..'), { recursive: true })
      writeFileSync(path, content)
    }
  }
  execFileSync('git', ['init', '-q'], { cwd: dir })
  execFileSync('git', ['add', '-A'], { cwd: dir })
  return dir
}

describe('context の整合（CE-2 check-context）', () => {
  it('現行リポジトリに違反が無く、2 秒以内に終わる', () => {
    const started = performance.now()
    const issues = checkContext(root)
    const elapsed = performance.now() - started
    console.log(`[check:context] ${issues.length} 件の違反・${elapsed.toFixed(1)}ms`)
    expect(issues, formatIssues(issues)).toEqual([])
    expect(elapsed).toBeLessThan(2000)
  })

  it('正常な fixture は違反 0 件', () => {
    const dir = writeFixture()
    const issues = checkContext(dir)
    expect(issues, formatIssues(issues)).toEqual([])
  })

  it('追跡された docs ファイルを検出する', () => {
    const dir = writeFixture()
    mkdirSync(join(dir, 'docs'), { recursive: true })
    writeFileSync(join(dir, 'docs/note.md'), '# memo\n')
    execFileSync('git', ['add', '-f', 'docs/note.md'], { cwd: dir })
    const issues = checkContext(dir)
    expect(
      issues.some((i) => i.rule === 'deletable-tracked' && i.file === 'docs/note.md'),
      formatIssues(issues),
    ).toBe(true)
  })

  it('未 ignore の削除可能領域を検出する', () => {
    const dir = writeFixture({
      '.gitignore': '/node_modules/\n/.agents/\n/artifacts/\n/spikes/\n/scripts/\n',
    })
    const issues = checkContext(dir)
    expect(
      issues.some((i) => i.rule === 'deletable-ignore' && i.message.includes('/docs/')),
      formatIssues(issues),
    ).toBe(true)
  })

  it('README のリンク切れとバッククォートのパス切れを検出する', () => {
    const dir = writeFixture({
      'README.md':
        '# hizuke\n\n[壊れたリンク](missing.md)\n\n`data/not-found.yaml` を参照する。\n',
    })
    const issues = checkContext(dir)
    expect(
      issues.filter((i) => i.rule === 'readme-link' && i.file === 'README.md').length,
      formatIssues(issues),
    ).toBeGreaterThanOrEqual(2)
  })

  it('README が docs や .agents を正本として指すのを検出する', () => {
    const dir = writeFixture({
      'AGENTS.md':
        '# AGENTS.md\n\n- [旧メモ](docs/note.md)\n- `.agents/plan.md` を見る\n',
    })
    const issues = checkContext(dir)
    expect(
      issues.filter((i) => i.rule === 'readme-canonical-pointer').length,
      formatIssues(issues),
    ).toBeGreaterThanOrEqual(2)
  })

  it('AGENTS.md が 150 行を超えるのを検出する', () => {
    const lines = ['# AGENTS.md', '']
    while (lines.length <= 151) lines.push(`- 行 ${lines.length + 1}`)
    const dir = writeFixture({ 'AGENTS.md': `${lines.join('\n')}\n` })
    const issues = checkContext(dir)
    expect(
      issues.some((i) => i.rule === 'agents-too-long' && i.file === 'AGENTS.md'),
      formatIssues(issues),
    ).toBe(true)
  })

  it('data YAML の ID 重複を検出する', () => {
    const decisions = readFileSync(join(templateDir, 'data/decisions.yaml'), 'utf8')
    const itemStart = decisions.indexOf('  - id:')
    const header = decisions.slice(0, itemStart)
    const item = decisions.slice(itemStart)
    const dir = writeFixture({
      'data/decisions.yaml': `${header}${item}${item}`,
    })
    const issues = checkContext(dir)
    expect(
      issues.some((i) => i.rule === 'data-id-duplicate' && i.file === 'data/decisions.yaml'),
      formatIssues(issues),
    ).toBe(true)
  })

  it('必須フィールドの欠落を検出する', () => {
    const decisions = readFileSync(join(templateDir, 'data/decisions.yaml'), 'utf8')
    const dir = writeFixture({
      'data/decisions.yaml': decisions.replace('    decision: 基準日は今日\n', ''),
    })
    const issues = checkContext(dir)
    expect(
      issues.some(
        (i) =>
          i.rule === 'data-required' &&
          i.file === 'data/decisions.yaml' &&
          i.message.includes('decision'),
      ),
      formatIssues(issues),
    ).toBe(true)
  })

  it('ID 参照と CP-* 参照の欠落を検出する', () => {
    const decisions = readFileSync(join(templateDir, 'data/decisions.yaml'), 'utf8')
    const dir = writeFixture({
      'data/decisions.yaml': decisions
        .replace('ref: week-start', 'ref: I-99')
        .replace('revisit_when: [CP-impl]', 'revisit_when: [CP-missing]'),
    })
    const issues = checkContext(dir)
    const refs = issues.filter((i) => i.rule === 'data-reference')
    expect(refs.length, formatIssues(issues)).toBeGreaterThanOrEqual(2)
    expect(refs.some((i) => i.message.includes('I-99'))).toBe(true)
    expect(refs.some((i) => i.message.includes('CP-missing'))).toBe(true)
  })

  it('正本以外の YAML 定義行を検出する（ID 参照は許可）', () => {
    const dir = writeFixture({
      'README.md':
        '# hizuke\n\nD-120 と I-1 を参照する。\n\nschema: 1\ndecision: ここに値を写す\n',
    })
    const issues = checkContext(dir)
    expect(
      issues.filter(
        (i) => i.rule === 'canonical-definition' && i.file === 'README.md',
      ).length,
      formatIssues(issues),
    ).toBeGreaterThanOrEqual(2)
  })

  it('package.json に check:context の入口が無いのを検出する', () => {
    const pkg = JSON.parse(
      readFileSync(join(templateDir, 'package.json'), 'utf8'),
    ) as { scripts: Record<string, string> }
    delete pkg.scripts['check:context']
    const dir = writeFixture({ 'package.json': `${JSON.stringify(pkg, null, 2)}\n` })
    const issues = checkContext(dir)
    expect(
      issues.some((i) => i.rule === 'check-context-script' && i.file === 'package.json'),
      formatIssues(issues),
    ).toBe(true)
  })

  it('root package.json scripts が scripts/ を呼ぶのを検出する', () => {
    const pkg = JSON.parse(
      readFileSync(join(templateDir, 'package.json'), 'utf8'),
    ) as { scripts: Record<string, string> }
    pkg.scripts.verify = 'node scripts/verify.mjs'
    const dir = writeFixture({ 'package.json': `${JSON.stringify(pkg, null, 2)}\n` })
    const issues = checkContext(dir)
    expect(
      issues.some((i) => i.rule === 'scripts-dir-call' && i.file === 'package.json'),
      formatIssues(issues),
    ).toBe(true)
  })
})
