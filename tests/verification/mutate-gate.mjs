#!/usr/bin/env node
// 実パッケージの mutation testing を走らせ、変異対象の有無とパッケージ別の break 閾値を確かめる。
// 実装がまだ無く変異対象が 0 件のときは、黙って成功にせず対象パッケージが無いと失敗する。

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { packageBreakThresholds } from '../../stryker.config.mjs'

const root = resolve(import.meta.dirname, '../..')
const reportPath = resolve(root, 'artifacts/verification/mutation.json')
const DETECTED = new Set(['Killed', 'Timeout', 'RuntimeError'])

rmSync(reportPath, { force: true })

const result = spawnSync(
  'pnpm',
  ['exec', 'stryker', 'run', 'stryker.config.mjs'],
  { cwd: root, stdio: 'inherit' },
)

if (result.error) {
  console.error(`mutate: Stryker を起動できない: ${result.error.message}`)
  process.exit(1)
}
if (result.status !== 0) {
  process.exit(result.status ?? 1)
}

if (!existsSync(reportPath)) {
  console.error('mutate: JSON レポート artifacts/verification/mutation.json が出ていない')
  process.exit(1)
}

const report = JSON.parse(readFileSync(reportPath, 'utf8'))
const files = report.files ?? {}
const totalMutants = Object.values(files).reduce(
  (count, file) => count + (file.mutants?.length ?? 0),
  0,
)

if (totalMutants === 0) {
  console.error(
    'mutate: 対象パッケージが無い（packages/hizuke/src と packages/locale-ja/src に変異できる実装がまだ無い）',
  )
  process.exit(1)
}

let failed = false
for (const [prefix, threshold] of Object.entries(packageBreakThresholds)) {
  const mutants = Object.entries(files)
    .filter(([file]) => file.startsWith(prefix))
    .flatMap(([, file]) => file.mutants ?? [])
  if (mutants.length === 0) continue
  const detected = mutants.filter((mutant) => DETECTED.has(mutant.status)).length
  const score = (detected / mutants.length) * 100
  console.log(
    `mutate: ${prefix} score ${score.toFixed(2)}% (${detected}/${mutants.length}, break ${threshold})`,
  )
  if (score < threshold) {
    console.error(
      `mutate: ${prefix} の mutation score ${score.toFixed(2)}% が break ${threshold}% を下回った`,
    )
    failed = true
  }
}

if (failed) process.exit(1)
