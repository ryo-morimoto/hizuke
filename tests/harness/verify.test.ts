import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

interface LatestEvidence {
  schema: number
  runId: string
  startedAt: string
  durationMs: number
  git: { sha: string | null; branch: string | null }
  ok: boolean
  stages: Array<{
    name: string
    command: string
    status: 'passed' | 'failed' | 'skipped'
    exitCode: number | null
    durationMs: number
    logPath: string
  }>
}

interface FixtureStage {
  command: string
  args: string[]
  fix?: string
}

const here = dirname(fileURLToPath(import.meta.url))
const runnerSourcePath = join(here, 'verify-runner.mjs')
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

function makeWorkspace(): string {
  const root = mkdtempSync(join(tmpdir(), 'hizuke-verify-'))
  tempDirs.push(root)
  mkdirSync(join(root, 'tests', 'harness'), { recursive: true })
  copyFileSync(runnerSourcePath, join(root, 'tests', 'harness', 'verify-runner.mjs'))
  return root
}

function writeScript(root: string, filename: string, source: string): void {
  writeFileSync(join(root, filename), source)
}

function writeConfig(
  root: string,
  stages: Record<string, FixtureStage>,
  profiles: Record<string, string[]>,
): void {
  const body = [
    `export const stages = ${JSON.stringify(stages, null, 2)}`,
    `export const profiles = ${JSON.stringify(profiles, null, 2)}`,
    'export default { stages, profiles }',
    '',
  ].join('\n')
  writeFileSync(join(root, 'tests', 'harness', 'verify.config.mjs'), body)
}

function runRunner(root: string, profile?: string): { status: number | null; output: string } {
  const args = [join('tests', 'harness', 'verify-runner.mjs')]
  if (profile !== undefined) args.push(profile)
  const result = spawnSync(process.execPath, args, {
    cwd: root,
    encoding: 'utf8',
    env: process.env,
    maxBuffer: 10 * 1024 * 1024,
  })
  return {
    status: result.status,
    output: `${result.stdout ?? ''}${result.stderr ?? ''}`,
  }
}

function readLatest(root: string): LatestEvidence {
  return JSON.parse(readFileSync(join(root, 'artifacts', 'verify', 'latest.json'), 'utf8')) as LatestEvidence
}

describe('verify-runner', () => {
  it('profile の stage を順に走らせ、全ログと latest.json を残して 0 で終わる', () => {
    const root = makeWorkspace()
    writeScript(root, 'stage-alpha.mjs', "console.log('alpha-out')\nconsole.error('alpha-err')\n")
    writeScript(root, 'stage-beta.mjs', "console.log('beta-out')\n")
    writeConfig(
      root,
      {
        alpha: { command: process.execPath, args: ['stage-alpha.mjs'], fix: 'alpha を直す' },
        beta: { command: process.execPath, args: ['stage-beta.mjs'] },
      },
      { quick: ['alpha', 'beta'] },
    )

    const result = runRunner(root)

    expect(result.status).toBe(0)
    expect(result.output).toContain('verify quick: 成功')
    const latest = readLatest(root)
    expect(latest.schema).toBe(1)
    expect(latest.runId.length).toBeGreaterThan(0)
    expect(Number.isNaN(Date.parse(latest.startedAt))).toBe(false)
    expect(latest.durationMs).toBeGreaterThanOrEqual(0)
    expect(latest.git).toHaveProperty('sha')
    expect(latest.git).toHaveProperty('branch')
    expect(latest.ok).toBe(true)
    expect(latest.stages.map((stage) => stage.name)).toEqual(['alpha', 'beta'])
    for (const stage of latest.stages) {
      expect(stage.status).toBe('passed')
      expect(stage.exitCode).toBe(0)
      expect(stage.durationMs).toBeGreaterThanOrEqual(0)
      expect(stage.command).toContain('stage-')
      expect(stage.logPath).toBe(`artifacts/verify/${latest.runId}/${stage.name}.log`)
      expect(existsSync(join(root, stage.logPath))).toBe(true)
    }
    const alphaLog = readFileSync(join(root, latest.stages[0]!.logPath), 'utf8')
    expect(alphaLog).toContain('alpha-out')
    expect(alphaLog).toContain('alpha-err')
    const betaLog = readFileSync(join(root, latest.stages[1]!.logPath), 'utf8')
    expect(betaLog).toContain('beta-out')
  })

  it('失敗した stage で止まり、非 0 で終わり、残りを明示的に skipped にする', () => {
    const root = makeWorkspace()
    writeScript(root, 'ok.mjs', "console.log('ok')\n")
    writeScript(root, 'fail.mjs', "console.log('fail-detail')\nconsole.error('bad-thing')\nprocess.exit(3)\n")
    writeScript(root, 'never.mjs', "console.log('should-not-run')\n")
    writeConfig(
      root,
      {
        alpha: { command: process.execPath, args: ['ok.mjs'] },
        beta: { command: process.execPath, args: ['fail.mjs'], fix: 'beta の不具合を直す' },
        gamma: { command: process.execPath, args: ['never.mjs'] },
      },
      { quick: ['alpha', 'beta', 'gamma'] },
    )

    const result = runRunner(root, 'quick')

    expect(result.status).not.toBe(0)
    expect(result.output).toContain('verify quick: 失敗')
    expect(result.output).toContain('stage: beta')
    expect(result.output).toContain('bad-thing')
    expect(result.output).toContain('直し方: beta の不具合を直す')
    expect(result.output).toContain('ログ: artifacts/verify/')
    const latest = readLatest(root)
    expect(latest.ok).toBe(false)
    expect(latest.stages.map((stage) => stage.name)).toEqual(['alpha', 'beta', 'gamma'])
    expect(latest.stages.map((stage) => stage.status)).toEqual(['passed', 'failed', 'skipped'])
    expect(latest.stages[1]!.exitCode).toBe(3)
    expect(latest.stages[2]!.exitCode).toBeNull()
    const failedLog = readFileSync(join(root, latest.stages[1]!.logPath), 'utf8')
    expect(failedLog).toContain('fail-detail')
    const skippedLog = readFileSync(join(root, latest.stages[2]!.logPath), 'utf8')
    expect(skippedLog).toContain('前の stage の失敗')
  })

  it('定義されていない stage を黙って通さず、非 0 と証跡を残す', () => {
    const root = makeWorkspace()
    writeScript(root, 'ok.mjs', "console.log('ok')\n")
    writeConfig(
      root,
      {
        alpha: { command: process.execPath, args: ['ok.mjs'] },
        gamma: { command: process.execPath, args: ['ok.mjs'] },
      },
      { quick: ['alpha', 'missing', 'gamma'] },
    )

    const result = runRunner(root, 'quick')

    expect(result.status).not.toBe(0)
    expect(result.output).toContain('missing')
    expect(result.output).toContain('定義されていない')
    const latest = readLatest(root)
    expect(latest.ok).toBe(false)
    expect(latest.stages.map((stage) => stage.name)).toEqual(['alpha', 'missing', 'gamma'])
    expect(latest.stages.map((stage) => stage.status)).toEqual(['passed', 'failed', 'skipped'])
    expect(latest.stages[1]!.exitCode).toBeNull()
    expect(latest.stages[1]!.command).toBe('')
    const missingLog = readFileSync(join(root, latest.stages[1]!.logPath), 'utf8')
    expect(missingLog).toContain('定義されていない')
  })

  it('巨大ログは全量をファイルに残し、コンソールには要約だけを出す', () => {
    const root = makeWorkspace()
    const lines: string[] = []
    for (let i = 0; i < 4000; i += 1) {
      lines.push(`log-${String(i).padStart(4, '0')}-${'x'.repeat(40)}`)
    }
    writeScript(
      root,
      'huge.mjs',
      [
        "console.log('HUGE-START')",
        `console.log(${JSON.stringify(lines.join('\n'))})`,
        "console.log('HUGE-END')",
        'process.exit(7)',
        '',
      ].join('\n'),
    )
    writeConfig(
      root,
      { noisy: { command: process.execPath, args: ['huge.mjs'], fix: '巨大ログの原因を直す' } },
      { quick: ['noisy'] },
    )

    const result = runRunner(root, 'quick')

    expect(result.status).not.toBe(0)
    const latest = readLatest(root)
    const log = readFileSync(join(root, latest.stages[0]!.logPath), 'utf8')
    expect(log.length).toBeGreaterThan(150000)
    expect(log).toContain('HUGE-START')
    expect(log).toContain('HUGE-END')
    expect(result.output.length).toBeLessThan(6000)
    expect(result.output).toContain('verify quick: 失敗')
    expect(result.output).toContain('ログ: artifacts/verify/')
    expect(result.output).toContain('直し方: 巨大ログの原因を直す')
  })

  it('docs・.agents・artifacts・spikes・scripts を削除した一時 workspace でも動く', () => {
    const root = makeWorkspace()
    const deletable = ['docs', '.agents', 'artifacts', 'spikes', 'scripts']
    for (const dir of deletable) {
      mkdirSync(join(root, dir), { recursive: true })
      writeFileSync(join(root, dir, 'note.txt'), 'deletable\n')
    }
    writeScript(root, 'ok.mjs', "console.log('ok-after-delete')\n")
    writeConfig(
      root,
      { alpha: { command: process.execPath, args: ['ok.mjs'] } },
      { quick: ['alpha'] },
    )
    for (const dir of deletable) {
      rmSync(join(root, dir), { recursive: true, force: true })
      expect(existsSync(join(root, dir))).toBe(false)
    }

    const result = runRunner(root, 'quick')

    expect(result.status).toBe(0)
    const latest = readLatest(root)
    expect(latest.ok).toBe(true)
    expect(existsSync(join(root, 'artifacts', 'verify', 'latest.json'))).toBe(true)
  })

  it('verify.config.mjs が quick・ui・full の stage 順と定義を持つ', async () => {
    const configUrl = new URL('./verify.config.mjs', import.meta.url).href
    const loaded = (await import(/* @vite-ignore */ configUrl)) as {
      default?: { stages?: Record<string, FixtureStage>; profiles?: Record<string, string[]> }
      stages?: Record<string, FixtureStage>
      profiles?: Record<string, string[]>
    }
    const config = loaded.default ?? loaded
    expect(config.profiles).toBeDefined()
    expect(config.stages).toBeDefined()
    const profiles = config.profiles ?? {}
    const stages = config.stages ?? {}

    expect(profiles['quick']).toEqual(['check:context', 'typecheck', 'test'])
    expect(profiles['ui']).toEqual(['ui'])
    expect(profiles['full']).toEqual([
      'check:context',
      'typecheck',
      'test',
      'build',
      'check:trace',
      'mutate',
      'bench',
      'ui',
    ])
    for (const profile of ['quick', 'ui', 'full']) {
      for (const stageName of profiles[profile] ?? []) {
        expect(stages[stageName]).toBeDefined()
      }
    }
    expect(stages['ui']?.command).toBe('pnpm')
    expect(stages['ui']?.args).toEqual(['run', 'test:ui'])
  })

  it('stage 名に : が含まれてもログファイル名は安全な文字にする', () => {
    const root = makeWorkspace()
    writeScript(root, 'ok.mjs', "console.log('ok')\n")
    writeConfig(
      root,
      { 'check:context': { command: process.execPath, args: ['ok.mjs'] } },
      { quick: ['check:context'] },
    )

    const result = runRunner(root, 'quick')

    expect(result.status).toBe(0)
    const latest = readLatest(root)
    expect(latest.stages[0]!.name).toBe('check:context')
    expect(latest.stages[0]!.logPath).toBe(`artifacts/verify/${latest.runId}/check-context.log`)
    expect(existsSync(join(root, latest.stages[0]!.logPath))).toBe(true)
  })
})
