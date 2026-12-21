#!/usr/bin/env node
// hizuke（このリポジトリの実装）を bench の全入力に通し、判定と集計を走らせる。
// 生出力は artifacts/bench/raw/<main|extra>/hizuke.json（削除可能）に書き、
// 確定結果は bench/results/ に provenance 付きで置く。
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const resultsRoot = resolve(here, 'results')
const artifactsRoot = resolve(
  root,
  process.env.BENCH_ARTIFACTS || 'artifacts/bench',
)
const TODAY = '2026-12-17'
const TIMEZONE = 'Asia/Tokyo'
const SETS = ['main', 'extra', 'draft']

function ensureBuilt() {
  const result = spawnSync('pnpm', ['run', 'build'], {
    cwd: root,
    encoding: 'utf8',
  })
  if (result.status !== 0) {
    process.stdout.write(result.stdout ?? '')
    process.stderr.write(result.stderr ?? '')
    process.exit(result.status ?? 1)
  }
}

function parseCorpusText(text, source) {
  const lines = text.replace(/\r\n/g, '\n').split('\n').filter(Boolean)
  if (lines.length === 0) throw new Error(`${source}: 空の corpus`)
  const header = (lines.shift() ?? '').split('\t').map((cell) => cell.trim())
  for (const required of ['id', 'input', 'base', 'expected']) {
    if (!header.includes(required)) {
      throw new Error(`${source}:1: 見出しに ${required} が無い`)
    }
  }
  const seen = new Set()
  const rows = lines.map((line, index) => {
    const cells = line.split('\t')
    const row = {}
    header.forEach((name, cellIndex) => {
      row[name] = (cells[cellIndex] ?? '').replace(/\r$/, '')
    })
    if (!/^\d+$/.test(row.id)) {
      throw new Error(`${source}:${index + 2}: id が数値でない: ${row.id}`)
    }
    const id = Number(row.id)
    if (seen.has(id)) {
      throw new Error(`${source}:${index + 2}: id が重複: ${id}`)
    }
    seen.add(id)
    return row
  })
  return { header, rows }
}

function loadCorpus(name) {
  const path = resolve(here, 'corpus', `${name}.tsv`)
  return parseCorpusText(readFileSync(path, 'utf8'), path)
}

// data/policies.yaml の「ja・業務の表」が選んだ値で読む。
// 動作確認は tests/core/reading.test.ts と同じ文脈。
const BUSINESS_POLICY = {
  weekStart: 'locale',
  weekReckoning: 'mon',
  weekend: 'locale',
  calendar: 'gregory',
  today: 'device',
  yearWindow: 'fixed:1900..2100',
  monthOverflow: 'clamp',
  yearOmitted: { order: 'next-first', select: 'first' },
  bareNumber: ['day-of-month', 'day-offset'],
  nextWeek: ['start-of-next-week', 'plus-7-days'],
  nextWeekday: ['weekday-of-next-week', 'coming-weekday'],
  offsetAnchor: 'base',
  defaults: [
    'today',
    'offset:+1d',
    'offset:+2d',
    'start-of-next-week',
    'offset:+7d',
    'end-of-month',
  ],
  fuzzy: 'on',
  resolverReasons: ['unreadable'],
}

async function createReaderForLocale() {
  const { createDateReader } = await import(
    pathToFileURL(resolve(root, 'packages/hizuke/dist/index.js')).href
  )
  const { jaLocalePack } = await import(
    pathToFileURL(resolve(root, 'packages/locale-ja/dist/index.js')).href
  )
  // locale 列で束を選ぶ。S3 で束が増えたらここに足す。
  const packs = new Map([['ja-JP', jaLocalePack]])
  const readers = new Map()
  return (locale) => {
    const key = locale || 'ja-JP'
    const existing = readers.get(key)
    if (existing) return existing
    const pack = packs.get(key)
    if (!pack) {
      throw new Error(
        `locale ${key} の束が未登録（登録済み: ${[...packs.keys()].join(', ')}）`,
      )
    }
    const reader = createDateReader(pack)
    readers.set(key, reader)
    return reader
  }
}

function sha256File(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

function hashTree(dir) {
  const hash = createHash('sha256')
  const walk = (current) => {
    for (const name of readdirSync(current).sort()) {
      const path = join(current, name)
      if (statSync(path).isDirectory()) {
        walk(path)
      } else if (/\.(?:ts|js|json)$/.test(name)) {
        hash.update(relative(dir, path).split(sep).join('/'))
        hash.update('\0')
        hash.update(readFileSync(path))
        hash.update('\0')
      }
    }
  }
  if (existsSync(dir)) walk(dir)
  return hash.digest('hex')
}

function record(absPath) {
  const rel = relative(root, absPath).split(sep).join('/')
  return {
    path: rel,
    sha256: existsSync(absPath) ? sha256File(absPath) : null,
  }
}

function git(args) {
  const result = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
  })
  if (result.status !== 0) return null
  const value = (result.stdout ?? '').trim()
  return value.length > 0 ? value : null
}

function readGitStart() {
  const status = spawnSync('git', ['status', '--porcelain', '--untracked-files=no'], {
    cwd: root,
    encoding: 'utf8',
  })
  return {
    branch: git(['rev-parse', '--abbrev-ref', 'HEAD']),
    commit: git(['rev-parse', 'HEAD']),
    dirty: status.status === 0 ? (status.stdout ?? '').trim().length > 0 : null,
  }
}

function pythonVersion() {
  const result = spawnSync('python3', ['--version'], { encoding: 'utf8' })
  const text = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim()
  return text.length > 0 ? text : null
}

function writeProvenance(gitStart) {
  const rawFiles = SETS.map((name) =>
    resolve(artifactsRoot, 'raw', name, 'hizuke.json'),
  )
  const artifactFiles = [
    ...rawFiles,
    resolve(artifactsRoot, 'matrix.md'),
    resolve(artifactsRoot, 'draft-matrix.md'),
    resolve(artifactsRoot, 'summary.json'),
    resolve(artifactsRoot, 'metrics.md'),
  ]
  const outputFiles = [
    resolve(resultsRoot, 'main.tsv'),
    resolve(resultsRoot, 'extra.tsv'),
    resolve(resultsRoot, 'draft.tsv'),
    resolve(resultsRoot, 'matrix.md'),
    resolve(resultsRoot, 'metrics.md'),
  ]
  const provenance = {
    schema: 1,
    generatedAt: new Date().toISOString(),
    command: 'pnpm bench',
    today: TODAY,
    timezone: TIMEZONE,
    git: gitStart,
    environment: {
      node: process.version,
      python: pythonVersion(),
      platform: process.platform,
      arch: process.arch,
    },
    corpus: Object.fromEntries(
      SETS.map((name) => [
        name,
        record(resolve(here, 'corpus', `${name}.tsv`)),
      ]),
    ),
    runners: {
      runner: record(fileURLToPath(import.meta.url)),
      judge: record(resolve(here, 'runners', 'judge.py')),
      metrics: record(resolve(here, 'runners', 'metrics.py')),
      tests: record(resolve(here, 'runners', 'test_metrics.py')),
    },
    hizuke: {
      source: hashTree(resolve(root, 'packages/hizuke/src')),
      localeJaSource: hashTree(resolve(root, 'packages/locale-ja/src')),
      build: [
        record(resolve(root, 'packages/hizuke/dist/index.js')),
        record(resolve(root, 'packages/locale-ja/dist/index.js')),
      ],
    },
    artifacts: artifactFiles.map(record),
    outputs: outputFiles.map(record),
  }
  writeFileSync(
    resolve(resultsRoot, 'provenance.json'),
    `${JSON.stringify(provenance, null, 2)}\n`,
  )
}

async function main() {
  const gitStart = readGitStart()
  ensureBuilt()
  const readerForLocale = await createReaderForLocale()

  for (const name of SETS) {
    const { rows } = loadCorpus(name)
    const out = rows.map((row) => {
      const locale = row.locale?.trim() || 'ja-JP'
      const base = row.base || TODAY
      const today = row.today?.trim() || TODAY
      const suggestion = readerForLocale(locale).suggest(row.input, {
        today,
        base,
        locale,
        policy: BUSINESS_POLICY,
      })
      return {
        ...row,
        id: Number(row.id),
        base,
        today,
        locale,
        kind: 'suggest',
        status: suggestion.status,
        selected: suggestion.selected,
        candidates: suggestion.candidates,
      }
    })
    const outDir = resolve(artifactsRoot, 'raw', name)
    mkdirSync(outDir, { recursive: true })
    writeFileSync(
      resolve(outDir, 'hizuke.json'),
      `${JSON.stringify(out, null, 1)}\n`,
    )
  }

  const env = {
    ...process.env,
    TZ: TIMEZONE,
    BENCH_ARTIFACTS: artifactsRoot,
  }
  const judge = spawnSync('python3', ['runners/judge.py'], {
    cwd: here,
    env,
    stdio: 'inherit',
  })
  if (judge.status !== 0) process.exit(judge.status ?? 1)
  const metrics = spawnSync('python3', ['runners/metrics.py'], {
    cwd: here,
    env,
    stdio: 'inherit',
  })
  if (metrics.status !== 0) process.exit(metrics.status ?? 1)
  const tests = spawnSync('python3', ['runners/test_metrics.py'], {
    cwd: here,
    env,
    encoding: 'utf8',
  })
  if (tests.status !== 0) {
    process.stdout.write(tests.stdout ?? '')
    process.stderr.write(tests.stderr ?? '')
    process.exit(tests.status ?? 1)
  }
  console.log('[bench] test_metrics: OK')

  writeProvenance(gitStart)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
