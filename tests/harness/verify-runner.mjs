#!/usr/bin/env node
// verify の stage を順に子プロセスで走らせ、全ログと latest.json を残す。
// 失敗したら非 0 で終わり、コンソールには要約・失敗箇所・直し方だけを出す。

import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import {
  closeSync,
  mkdirSync,
  openSync,
  readSync,
  renameSync,
  statSync,
  writeFileSync,
  writeSync,
} from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { performance } from 'node:perf_hooks'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const profileName = process.argv[2] ?? 'quick'
const configPath = resolve(root, 'tests/harness/verify.config.mjs')
const artifactsRoot = resolve(root, 'artifacts/verify')
const latestPath = join(artifactsRoot, 'latest.json')

function toRel(path) {
  return relative(root, path).split(sep).join('/')
}

function formatCommand(def) {
  const args = Array.isArray(def?.args) ? def.args : []
  return [def?.command, ...args].map(String).join(' ')
}

function logFileName(name) {
  const safe = String(name).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
  return `${safe}.log`
}

function createRunId(startedAt) {
  const compact = startedAt.replace(/[-:.]/g, '')
  return `${compact}-${process.pid}-${randomBytes(3).toString('hex')}`
}

function gitValue(args) {
  const result = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  })
  if (result.status !== 0 || typeof result.stdout !== 'string') return null
  const value = result.stdout.trim()
  return value.length > 0 ? value : null
}

function readGit() {
  return {
    sha: gitValue(['rev-parse', 'HEAD']),
    branch: gitValue(['rev-parse', '--abbrev-ref', 'HEAD']),
  }
}

function writeLatest(evidence) {
  mkdirSync(artifactsRoot, { recursive: true })
  const tmpPath = `${latestPath}.${process.pid}.tmp`
  writeFileSync(tmpPath, `${JSON.stringify(evidence, null, 2)}\n`)
  renameSync(tmpPath, latestPath)
}

function writeLog(runDir, name, text) {
  const logPath = join(runDir, logFileName(name))
  writeFileSync(logPath, text)
  return logPath
}

function writeFd(fd, text) {
  try {
    writeSync(fd, text)
  } catch {
    // ログを書けない場合も stage の成否判定は続ける
  }
}

function runStage(name, def, runDir) {
  const logPath = join(runDir, logFileName(name))
  const started = performance.now()
  const fd = openSync(logPath, 'w')
  const command = def.command
  const args = Array.isArray(def.args) ? def.args.map(String) : []

  return new Promise((resolvePromise) => {
    let settled = false
    const settle = (exitCode, spawnError) => {
      if (settled) return
      settled = true
      try {
        closeSync(fd)
      } catch {
        // すでに閉じている場合は無視する
      }
      const durationMs = Math.max(0, Math.round(performance.now() - started))
      resolvePromise({ logPath, exitCode, durationMs, spawnError: spawnError ?? null })
    }

    let child
    try {
      child = spawn(command, args, {
        cwd: root,
        env: process.env,
        stdio: ['ignore', fd, fd],
      })
    } catch (error) {
      writeFd(fd, `verify: stage "${name}" を起動できない: ${error.message}\n`)
      settle(null, error)
      return
    }

    child.once('error', (error) => {
      writeFd(fd, `verify: stage "${name}" を起動できない: ${error.message}\n`)
      settle(null, error)
    })

    child.once('exit', (code, signal) => {
      if (signal) {
        writeFd(fd, `\nverify: stage "${name}" が signal ${signal} で終了した\n`)
      }
      const error = signal ? new Error(`signal ${signal}`) : null
      settle(code ?? null, error)
    })
  })
}

function readTailLines(logPath) {
  try {
    const size = statSync(logPath).size
    if (size === 0) return []
    const length = Math.min(size, 16384)
    const buffer = Buffer.alloc(length)
    const fd = openSync(logPath, 'r')
    try {
      readSync(fd, buffer, 0, length, size - length)
    } finally {
      closeSync(fd)
    }
    const lines = buffer
      .toString('utf8')
      .split(/\r?\n/)
      .filter((line) => line.length > 0)
    const selected = []
    let totalChars = 0
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      const raw = lines[i] ?? ''
      const clipped = raw.length > 200 ? `${raw.slice(0, 200)}…` : raw
      if (selected.length > 0 && totalChars + clipped.length > 2000) break
      selected.unshift(clipped)
      totalChars += clipped.length
      if (selected.length >= 15) break
    }
    return selected
  } catch {
    return []
  }
}

function validateStageDef(name, def) {
  if (!def || typeof def !== 'object') {
    return `stage "${name}" が verify.config.mjs に定義されていない`
  }
  if (typeof def.command !== 'string' || def.command.length === 0) {
    return `stage "${name}" の command が空か文字列ではない`
  }
  if (def.args !== undefined && !Array.isArray(def.args)) {
    return `stage "${name}" の args が配列ではない`
  }
  return null
}

async function main() {
  let config
  try {
    const mod = await import(pathToFileURL(configPath).href)
    config = mod.default ?? mod
  } catch (error) {
    console.error(`verify: 設定を読めない: ${toRel(configPath)}`)
    console.error(`  ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 2
    return
  }

  const stagesConfig = config?.stages
  const profilesConfig = config?.profiles
  if (!stagesConfig || typeof stagesConfig !== 'object' || !profilesConfig || typeof profilesConfig !== 'object') {
    console.error(`verify: 設定の形が違う: ${toRel(configPath)} に stages と profiles が要る`)
    process.exitCode = 2
    return
  }

  const stageNames = profilesConfig[profileName]
  if (!Array.isArray(stageNames)) {
    const available = Object.keys(profilesConfig).join(', ')
    console.error(`verify: profile "${profileName}" はない（定義: ${available}）`)
    process.exitCode = 2
    return
  }

  const startedAt = new Date().toISOString()
  const startedPerf = performance.now()
  const runId = createRunId(startedAt)
  const runDir = join(artifactsRoot, runId)
  mkdirSync(runDir, { recursive: true })

  const git = readGit()
  const stageResults = []
  let failed = false
  let failure = null

  for (const name of stageNames) {
    if (failed) {
      const reason = '前の stage の失敗により実行しなかった'
      const def = stagesConfig[name]
      const logPath = writeLog(runDir, name, `verify: ${reason}\n`)
      stageResults.push({
        name,
        command: def ? formatCommand(def) : '',
        status: 'skipped',
        exitCode: null,
        durationMs: 0,
        logPath: toRel(logPath),
      })
      console.log(`skipped ${name}: ${reason}`)
      continue
    }

    const def = stagesConfig[name]
    const configError = validateStageDef(name, def)
    if (configError) {
      const logPath = writeLog(runDir, name, `verify: ${configError}\n`)
      const logRel = toRel(logPath)
      stageResults.push({
        name,
        command: def ? formatCommand(def) : '',
        status: 'failed',
        exitCode: null,
        durationMs: 0,
        logPath: logRel,
      })
      failed = true
      failure = {
        name,
        exitCode: null,
        logPath: logRel,
        fix: 'verify.config.mjs の profiles と stages の stage 名と定義を揃える',
        reason: configError,
      }
      console.log(`failed ${name}: ${configError}`)
      continue
    }

    const command = formatCommand(def)
    const result = await runStage(name, def, runDir)
    const passed = result.exitCode === 0 && !result.spawnError
    const logRel = toRel(result.logPath)
    stageResults.push({
      name,
      command,
      status: passed ? 'passed' : 'failed',
      exitCode: result.exitCode,
      durationMs: result.durationMs,
      logPath: logRel,
    })

    if (passed) {
      console.log(`passed ${name} (${result.durationMs}ms)`)
      continue
    }

    failed = true
    const exitLabel = result.exitCode === null ? '起動失敗' : `exit ${result.exitCode}`
    failure = {
      name,
      exitCode: result.exitCode,
      logPath: logRel,
      fix:
        typeof def.fix === 'string' && def.fix.length > 0
          ? def.fix
          : 'ログを確認して最初の失敗を直し、同じコマンドを再実行する',
      reason: result.spawnError ? result.spawnError.message : null,
    }
    console.log(`failed ${name} (${exitLabel}, ${result.durationMs}ms)`)
  }

  const durationMs = Math.max(0, Math.round(performance.now() - startedPerf))
  const evidence = {
    schema: 1,
    runId,
    startedAt,
    durationMs,
    git,
    ok: !failed,
    stages: stageResults,
  }
  writeLatest(evidence)

  if (failed && failure) {
    console.error('')
    console.error(`verify ${profileName}: 失敗（runId: ${runId}）`)
    console.error(`  stage: ${failure.name}`)
    console.error(`  終了コード: ${failure.exitCode ?? 'なし'}`)
    if (failure.reason) console.error(`  原因: ${failure.reason}`)
    console.error(`  ログ: ${failure.logPath}`)
    const tail = readTailLines(resolve(root, failure.logPath))
    if (tail.length > 0) {
      console.error('  ログ末尾:')
      for (const line of tail) console.error(`    ${line}`)
    }
    console.error(`  直し方: ${failure.fix}`)
    console.error(`  証跡: ${toRel(latestPath)}`)
    process.exitCode = 1
    return
  }

  console.log(`verify ${profileName}: 成功（${stageResults.length} stage, ${durationMs}ms）`)
  console.log(`  証跡: ${toRel(latestPath)}`)
}

main().catch((error) => {
  console.error(`verify: 実行中に失敗した: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
})
