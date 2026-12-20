import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse } from 'yaml'

const root = resolve(import.meta.dirname, '../..')

const existsFile = (path: string): boolean =>
  existsSync(path) && statSync(path).isFile()

const existsDir = (path: string): boolean =>
  existsSync(path) && statSync(path).isDirectory()

const readmeFiles = [
  'README.md',
  'AGENTS.md',
  'packages/hizuke/README.md',
  'examples/README.md',
]

describe('context の整合（CE-3 の移行確認）', () => {
  it('削除可能領域は追跡されていない', () => {
    const out = execFileSync(
      'git',
      ['ls-files', '--', 'docs', '.agents', 'artifacts', 'spikes', 'scripts'],
      { cwd: root, encoding: 'utf8' },
    ).trim()
    expect(out, '削除可能領域に追跡ファイルがある').toBe('')
    const ignore = readFileSync(join(root, '.gitignore'), 'utf8')
    for (const dir of ['docs', '.agents', 'artifacts', 'spikes', 'scripts']) {
      expect(ignore).toContain(`/${dir}/`)
    }
  })

  it('正本の置き場がある', () => {
    expect(existsFile(join(root, 'AGENTS.md'))).toBe(true)
    expect(existsDir(join(root, 'tests/acceptance/features'))).toBe(true)
    expect(readdirSync(join(root, 'tests/acceptance/features')).filter((f) => f.endsWith('.feature')).length).toBeGreaterThanOrEqual(5)
    expect(existsFile(join(root, 'examples/README.md'))).toBe(true)
    expect(existsFile(join(root, 'packages/hizuke/README.md'))).toBe(true)
    expect(existsFile(join(root, 'packages/hizuke/src/types.ts'))).toBe(true)
  })

  it('README と AGENTS の相対リンク・パスが実在する', () => {
    const missing: string[] = []
    for (const rel of readmeFiles) {
      const file = join(root, rel)
      const text = readFileSync(file, 'utf8')
      const dir = dirname(file)
      for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
        const target = match[1]
        if (!target || /^(?:https?:|mailto:|#)/.test(target)) continue
        const clean = target.split('#')[0]
        if (!clean) continue
        if (!existsSync(resolve(dir, clean))) {
          missing.push(`${rel}: link ${target}`)
        }
      }
      for (const match of text.matchAll(/`([^`\n]+)`/g)) {
        const token = match[1]?.trim() ?? ''
        if (!token.includes('/') || token.includes('://') || /[<>*{}\s]/.test(token)) continue
        if (token.startsWith('/') || token.startsWith('@') || /^\d/.test(token)) continue
        const rootPath = resolve(root, token)
        const filePath = resolve(dir, token)
        if (!existsSync(rootPath) && !existsSync(filePath)) {
          missing.push(`${rel}: path ${token}`)
        }
      }
    }
    expect(missing).toEqual([])
  })

  it('AGENTS.md は 150 行以内', () => {
    const lines = readFileSync(join(root, 'AGENTS.md'), 'utf8').split('\n')
    expect(lines.length).toBeLessThanOrEqual(150)
  })

  it('docs の旧正本への参照が残っていない', () => {
    const files = execFileSync('git', ['ls-files'], {
      cwd: root,
      encoding: 'utf8',
    })
      .split('\n')
      .filter((f) => f && f !== 'pnpm-lock.yaml')
    const bad: string[] = []
    for (const rel of files) {
      const text = readFileSync(join(root, rel), 'utf8')
      if (/docs\/(?:spec|design|research|README)\b/.test(text)) bad.push(rel)
    }
    expect(bad).toEqual([])
  })

  it('data YAML が読め、ID が一意で必須の欄がある', () => {
    const decisions = parse(readFileSync(join(root, 'data/decisions.yaml'), 'utf8')) as {
      decisions: { id: string; scope: string; status: string; decision: string }[]
    }
    const ids = decisions.decisions.map((d) => d.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const d of decisions.decisions) {
      expect(d.id).toMatch(/^D-\d+$/)
      expect(d.scope).toBeTruthy()
      expect(d.status).toBeTruthy()
      expect(d.decision).toBeTruthy()
    }

    const policies = parse(readFileSync(join(root, 'data/policies.yaml'), 'utf8')) as {
      invariants: { id: string }[]
      policies: { id: string }[]
    }
    expect(policies.invariants.length).toBeGreaterThan(0)
    expect(policies.policies.length).toBeGreaterThan(0)
    const policyIds = [
      ...policies.invariants.map((x) => x.id),
      ...policies.policies.map((x) => x.id),
    ]
    expect(new Set(policyIds).size).toBe(policyIds.length)

    const references = parse(readFileSync(join(root, 'data/references.yaml'), 'utf8')) as {
      references: { id: string }[]
    }
    const refIds = references.references.map((r) => r.id)
    expect(new Set(refIds).size).toBe(refIds.length)

    for (const name of ['criteria', 'revisit', 'review', 'libraries']) {
      expect(() =>
        parse(readFileSync(join(root, `data/${name}.yaml`), 'utf8')),
      ).not.toThrow()
    }
  })
})
