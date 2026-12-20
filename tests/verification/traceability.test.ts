import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildTraceabilityReport,
  writeTraceabilityArtifacts,
} from './traceability.js'

const root = resolve(import.meta.dirname, '../..')

describe('verification traceability', () => {
  it('全 invariant がタグ付きテストを持ち、壊れた参照・未カバー policy（免除以外）が無い', () => {
    const report = buildTraceabilityReport({ root })
    const artifactsDir = resolve(root, 'artifacts/verification')
    const paths = writeTraceabilityArtifacts(report, artifactsDir)
    const summary = report.summary

    console.log(
      `[traceability] invariant ${summary.invariantsCovered}/${summary.invariantsTotal}・` +
        `decision ${summary.decisionsTested}/${summary.decisionsTotal}・` +
        `policy ${summary.policiesCovered}/${summary.policiesTotal}（免除 ${summary.policiesExempt}・未カバー ${summary.policiesUncovered}）・` +
        `gap ${summary.gapsTested}/${summary.gapsTotal}・壊れた参照 ${summary.brokenReferences}`,
    )
    console.log(
      `[traceability] 詳細: artifacts/verification/traceability.json / artifacts/verification/traceability.md`,
    )
    if (!report.ok) {
      if (summary.invariantsMissing.length > 0) {
        console.log(`[traceability] 未カバー invariant: ${summary.invariantsMissing.join(', ')}`)
      }
      const uncovered = report.policies.filter((policy) => policy.status === 'uncovered')
      if (uncovered.length > 0) {
        console.log(
          `[traceability] 未カバー policy: ${uncovered.map((policy) => policy.id).join(', ')}`,
        )
      }
      for (const broken of report.brokenReferences) {
        console.log(
          `[traceability] 壊れた参照 ${broken.tag} (${broken.file}:${broken.line}): ${broken.reason}`,
        )
      }
    }

    expect(existsSync(paths.jsonPath)).toBe(true)
    expect(existsSync(paths.markdownPath)).toBe(true)
    const saved = JSON.parse(readFileSync(paths.jsonPath, 'utf8')) as typeof report
    expect(saved.schema).toBe(1)
    expect(saved.summary).toEqual(summary)

    expect(report.brokenReferences).toEqual([])
    expect(summary.invariantsMissing).toEqual([])
    expect(report.policies.filter((policy) => policy.status === 'uncovered')).toEqual([])
    expect(report.ok).toBe(true)
  })
})
