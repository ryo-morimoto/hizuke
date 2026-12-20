#!/usr/bin/env node
// hizuke（このリポジトリの実装）を bench の 47 件（main 35 + extra 12）に通し、
// 参照実装と同じ形の生出力を results/raw/<main|extra>/ours.json に書く。
// 判定と集計は runners/judge.py・runners/metrics.py に任せる。
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '..')
const TODAY = '2026-12-17'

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

function loadCorpus(name) {
  const path = resolve(here, 'corpus', `${name}.tsv`)
  const lines = readFileSync(path, 'utf8').split('\n').filter(Boolean)
  lines.shift()
  return lines.map((line) => {
    const [id, input, base, expected, note] = line.split('\t')
    return {
      id: Number(id),
      input,
      base: base || '',
      expected,
      note: note || '',
    }
  })
}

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

async function main() {
  ensureBuilt()
  const { createDateReader } = await import(
    pathToFileURL(resolve(root, 'packages/hizuke/dist/index.js')).href
  )
  const { jaLocalePack } = await import(
    pathToFileURL(resolve(root, 'packages/locale-ja/dist/index.js')).href
  )
  const reader = createDateReader(jaLocalePack)

  for (const name of ['main', 'extra']) {
    const rows = loadCorpus(name)
    const out = rows.map((row) => {
      const suggestion = reader.suggest(row.input, {
        today: TODAY,
        base: row.base || TODAY,
        locale: 'ja-JP',
        policy: BUSINESS_POLICY,
      })
      return {
        id: row.id,
        kind: 'suggest',
        selected: suggestion.selected,
        candidates: suggestion.candidates,
      }
    })
    const outDir = resolve(here, 'results', 'raw', name)
    mkdirSync(outDir, { recursive: true })
    writeFileSync(
      resolve(outDir, 'ours.json'),
      `${JSON.stringify(out, null, 1)}\n`,
    )
  }

  const judge = spawnSync('python3', ['runners/judge.py'], {
    cwd: here,
    stdio: 'inherit',
  })
  if (judge.status !== 0) process.exit(judge.status ?? 1)
  const metrics = spawnSync('python3', ['runners/metrics.py'], {
    cwd: here,
    stdio: 'inherit',
  })
  if (metrics.status !== 0) process.exit(metrics.status ?? 1)
  const test = spawnSync('python3', ['runners/test_metrics.py'], {
    cwd: here,
    stdio: 'inherit',
  })
  if (test.status !== 0) process.exit(test.status ?? 1)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
